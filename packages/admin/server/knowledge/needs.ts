/** What a library needs to work on its own (the no-developer round, L1; lf-work-os spec 2026-11-29-library-no-terminal-design
 *  §3): the packages its knowledge system imports. They are copied from the Hub's own into the library's `node_modules`:
 *  no network, no script run, nothing that is there replaced, no file git keeps. All of them or none. */
import { cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, rmdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parse } from 'yaml'
import { isIgnored } from '../git.ts'

export interface Needs { library: boolean; missing: string[] }
export interface Brought { brought: string[]; missing: string[]; why: string | null }

/** The packages a library is read and written with, beside which its declared extensions are asked too. */
const OWN = ['toolkit-framework', 'org-os-kms', 'org-os-federation-map']
/** The Hub's own packages folder: where its copies of what they import are found from. */
const SHIPPED = fileURLToPath(new URL('../../../', import.meta.url)).replace(/\/$/, '')
const PACKAGE = /^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/

const manifest = (dir: string): { name?: unknown; dependencies?: unknown } | null => {
  try { return JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')) as { name?: unknown } } catch { return null }
}
const importsOf = (dir: string): string[] => {
  const deps = manifest(dir)?.dependencies
  return deps !== null && typeof deps === 'object' ? Object.keys(deps as object).filter(n => PACKAGE.test(n)) : []
}

/** Where node finds a package from a folder: the nearest `node_modules` above it that has one. */
function found(name: string, from: string): string | null {
  for (let dir = from; ; dir = dirname(dir)) {
    const at = join(dir, 'node_modules', name)
    if (manifest(at)) return at
    if (dirname(dir) === dir) return null
  }
}

function extensionsOf(repo: string): string[] {
  try {
    const list = (parse(readFileSync(join(repo, 'kms.yaml'), 'utf8')) as { extensions?: unknown } | null)?.extensions
    return Array.isArray(list) ? list.filter((n): n is string => typeof n === 'string' && PACKAGE.test(n)) : []
  } catch { return [] }
}

/** The library's packages, by their real place (node resolves from there); none when it carries no knowledge system. */
function packagesOf(repo: string): string[] {
  if (!existsSync(join(repo, 'kms.yaml')) || !existsSync(join(repo, 'packages', 'org-os-kms', 'src', 'framework.mjs'))) return []
  return [...OWN, ...extensionsOf(repo)].map(n => join(repo, 'packages', n)).filter(existsSync).map(d => realpathSync(d))
}

/** What the library lacks, with where the Hub's own copy of each is; null where the Hub has none to give. */
function lacking(repo: string): Map<string, string | null> {
  const packages = packagesOf(repo)
  const own = new Set(packages.map(d => manifest(d)?.name))
  const out = new Map<string, string | null>()
  const asked = new Set<string>()
  const ask = (name: string, from: string, hub: string): void => {
    if (own.has(name) || asked.has(name)) return
    asked.add(name)
    const here = found(name, from)
    const theirs = found(name, hub)
    if (here === null) out.set(name, theirs === null ? null : realpathSync(theirs))
    // What it imports in turn: found from where it is, or, for one that will be copied, from where it will be.
    const next = here ?? theirs
    if (next !== null) for (const dep of importsOf(next)) ask(dep, here === null ? repo : realpathSync(here), theirs === null ? hub : realpathSync(theirs))
  }
  for (const dir of packages) for (const name of importsOf(dir)) ask(name, dir, join(SHIPPED, 'toolkit-framework'))
  return out
}

export function libraryNeeds(repo: string): Needs {
  return { library: packagesOf(repo).length > 0, missing: [...lacking(repo).keys()].sort() }
}

const there = (path: string): 'nothing' | 'link' | 'something' => {
  try { return lstatSync(path).isSymbolicLink() ? 'link' : 'something' } catch { return 'nothing' }
}

/** Brings what the library lacks. Never throws for a library it cannot bring to: it says why. */
export async function bringNeeds(repo: string): Promise<Brought> {
  const needs = lacking(repo)
  const missing = [...needs.keys()].sort()
  if (missing.length === 0) return { brought: [], missing: [], why: null }
  const no = (why: string): Brought => ({ brought: [], missing, why })
  const home = join(repo, 'node_modules')
  if (there(home) === 'link') return no('node_modules is a link to somewhere else, so the Hub does not write there.')
  let left: boolean
  try { left = await isIgnored(repo, 'node_modules/') } catch { return no('This folder is not a git repository the Hub can ask, so it does not write there.') }
  if (!left) return no('git would keep node_modules here. Add the line node_modules/ to .gitignore, and commit that, first.')
  const without = missing.filter(n => needs.get(n) === null)
  if (without.length > 0) return no(`The Hub has no copy of its own to give: ${without.join(', ')}.`)
  const taken = missing.filter(n => there(join(home, n)) !== 'nothing' || (n.startsWith('@') && there(join(home, dirname(n))) === 'link'))
  if (taken.length > 0) return no(`Something else is in the place of ${taken.join(', ')} in node_modules, and the Hub replaces nothing.`)

  const had = existsSync(home)
  mkdirSync(home, { recursive: true })
  const aside = mkdtempSync(join(home, '.bringing-'))
  const placed: string[] = []
  try {
    // Copied beside, whole, and only then moved into place: what is in place is never half of a package.
    for (const name of missing) cpSync(needs.get(name)!, join(aside, name), { recursive: true, dereference: true, filter: src => !src.slice(needs.get(name)!.length).split(/[\\/]/).includes('node_modules') })
    for (const name of missing) {
      mkdirSync(dirname(join(home, name)), { recursive: true })
      renameSync(join(aside, name), join(home, name)); placed.push(name)
    }
  } catch (err) {
    for (const name of placed) rmSync(join(home, name), { recursive: true, force: true })
    return no(`It could not be put in place: ${err instanceof Error ? err.message : String(err)}.`)
  } finally {
    rmSync(aside, { recursive: true, force: true })
    if (!had && placed.length === 0) { try { rmdirSync(home) } catch { /* something is in it: not ours */ } }
  }
  const still = [...lacking(repo).keys()].sort()
  return { brought: missing.filter(n => !still.includes(n)), missing: still, why: still.length > 0 ? `Still missing: ${still.join(', ')}.` : null }
}
