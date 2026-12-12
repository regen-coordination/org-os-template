/** Where closing and the public files are made: a copy of what kms reads of a library, in the Hub's own place, taken away when it
 *  is done. What closing wrote is then known by what differs in the copy, and by nothing that happened in the library meanwhile: a
 *  file a person or another program saves there is neither taken for closing's, nor undone, nor committed under the closer's name.
 *  What comes back is written only over bytes that are still those the copy began with. */
import { constants, copyFileSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, isAbsolute, join } from 'node:path'
import { peoplePath } from '../portal/people.ts'
import { stateDir } from '../state.ts'

/** What kms reads of a library, beside the folder of its public files. */
const READS = ['kms.yaml', 'federation.yaml', 'package.json', 'pack.yaml', 'extension-entities.yaml', 'data', 'src', 'schemas', 'profile', '.well-known']

export interface Change { path: string; before: Buffer | null; after: Buffer | null }
export interface ClosingCopy {
  dir: string
  /** What differs now from the copy as it was taken, or as it was last read here: every path, in order. */
  changed: () => Change[]
  /** Whether the library still is what was copied: asked once, before anything is made in the copy. */
  asTaken: () => boolean
  gone: () => void
}

const bytes = (path: string): Buffer | null => {
  try { return lstatSync(path).isFile() ? readFileSync(path) : null } catch { return null }
}
const same = (a: Buffer | null, b: Buffer | null): boolean => (a === null || b === null ? a === b : a.equals(b))

/** Copies it. A link is not followed: it is an error that names it, since what is written through one is written elsewhere. */
export function closingCopy(repo: string, folder: string): ClosingCopy {
  const home = join(stateDir(repo), 'closing')
  mkdirSync(home, { recursive: true, mode: 0o700 })
  const dir = mkdtempSync(join(home, 'c-'))
  const gone = (): void => { rmSync(dir, { recursive: true, force: true }) }
  const take = (rel: string): void => {
    const from = join(repo, rel)
    const s = lstatSync(from)
    if (s.isSymbolicLink()) throw new Error(`${rel} is a link`)
    if (s.isDirectory()) { mkdirSync(join(dir, rel), { recursive: true }); for (const name of readdirSync(from)) take(`${rel}/${name}`) }
    else if (s.isFile()) copyFileSync(from, join(dir, rel), constants.COPYFILE_FICLONE)
  }
  const all = (): Map<string, Buffer> => {
    const out = new Map<string, Buffer>()
    const walk = (rel: string): void => {
      for (const name of readdirSync(join(dir, rel)).sort()) {
        const at = rel === '' ? name : `${rel}/${name}`
        const s = lstatSync(join(dir, at))
        if (s.isDirectory()) walk(at)
        else if (s.isFile()) out.set(at, readFileSync(join(dir, at)))
      }
    }
    walk('')
    return out
  }
  let was: Map<string, Buffer>
  try {
    // the people file kms.yaml names, where it is kept beside those folders: without it publishing stops (kms src/people.mjs)
    const people = peoplePath(repo), inside = people !== undefined && !isAbsolute(people) && !people.split('/').includes('..')
    const beside = inside && !READS.includes(people.split('/')[0]!) && existsSync(join(repo, people)) ? [people] : []
    for (const rel of beside) mkdirSync(dirname(join(dir, rel)), { recursive: true })
    for (const rel of [...READS, folder, ...beside]) if (existsSync(join(repo, rel)) || isLink(join(repo, rel))) take(rel)
    was = all()
  } catch (err) { gone(); throw err }
  const changed = (): Change[] => {
    const now = all()
    const paths = [...new Set([...was.keys(), ...now.keys()])].sort()
    const out = paths.map(path => ({ path, before: was.get(path) ?? null, after: now.get(path) ?? null })).filter(c => !same(c.before, c.after))
    was = now
    return out
  }
  const asTaken = (): boolean => [...was].every(([path, before]) => !isLink(join(repo, path)) && same(bytes(join(repo, path)), before))
  return { dir, changed, asTaken, gone }
}

function isLink(path: string): boolean {
  try { return lstatSync(path).isSymbolicLink() } catch { return false }
}

/** The paths of `changes` whose file in the library is not what the copy began with: something else saved it meanwhile. */
export function savedMeanwhile(repo: string, changes: readonly Change[]): string[] {
  return changes.filter(c => isLink(join(repo, c.path)) || !same(bytes(join(repo, c.path)), c.before)).map(c => c.path)
}

/** Writes them into the library, each as the copy has it. */
export function bringBack(repo: string, changes: readonly Change[]): void {
  for (const c of changes) {
    const path = join(repo, c.path)
    if (c.after === null) { rmSync(path, { force: true }); continue }
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, c.after)
  }
}

/** Undoes `bringBack`, and only it: a file that is no longer as it was written there is left as it is, and named. */
export function takeBack(repo: string, changes: readonly Change[]): string[] {
  const left: string[] = []
  for (const c of changes) {
    const path = join(repo, c.path)
    const now = bytes(path)
    if (same(now, c.before)) continue
    if (isLink(path) || !same(now, c.after)) { left.push(c.path); continue }
    if (c.before === null) rmSync(path, { force: true })
    else { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, c.before) }
  }
  return left
}
