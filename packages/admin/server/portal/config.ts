/** The portal config, `portals/<name>.yaml`: which organisation is the centre, what the portal holds, what its page
 *  shows, who may see it and where it is published. Read strictly: any key, value or shape it does not know is an
 *  error that names the file and the bad value; nothing falls back to a guess. */
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { parse } from 'yaml'
import { PORTAL_SECTION_IDS, type PortalSectionId } from '../../app/src/portal/portal.ts'
import { BOARD_TOGGLES, PORTAL_VIEWS, type BoardToggle, type PortalSettings, type PortalViewId } from '../../app/src/portal/settings.ts'

export const PORTALS_DIR = 'portals'

export interface PortalScope { include?: { kinds?: string[]; ids?: string[]; depth?: number }; exclude?: { kinds?: string[]; ids?: string[] } }
export interface PublishTarget { host: 'cloudflare-pages'; project: string; branch: string; url: string }
export type Audience = 'public' | 'members'
export interface PortalConfig {
  /** The file as its errors name it: `portals/<name>.yaml`, or the path given to `--config`. */
  file: string
  name: string; settings: PortalSettings; scope: PortalScope
  audiences: Record<Audience, { publish: boolean }>
  copy: { title?: string; headline?: string; sections?: Partial<Record<PortalSectionId, string>>; leads?: Partial<Record<PortalSectionId, string>> }
  publish?: PublishTarget
}

export class PortalConfigError extends Error {}

export const KINDS = ['project', 'call', 'idea', 'opportunity', 'document', 'proposal', 'fund', 'organization']
const NAME = /^[a-z0-9][a-z0-9-]*$/
const ORG = /^organization\/[a-z0-9][a-z0-9-]*$/
const SLUG = /^[a-z0-9][a-z0-9-]*$/
const TOP = ['centre', 'include', 'exclude', 'views', 'board', 'funding', 'docs', 'audiences', 'copy', 'publish']

export function parsePortalConfig(text: string, name: string, file = `portals/${name}.yaml`): PortalConfig {
  const bad = (why: string): never => { throw new PortalConfigError(`${file}: ${why}`) }
  const show = (v: unknown) => (typeof v === 'string' ? `"${v}"` : JSON.stringify(v))
  if (!NAME.test(name)) bad(`the name ${show(name)} must be lowercase letters, digits and hyphens`)
  let doc: any
  try { doc = parse(text) } catch (e) { return bad(`not valid YAML (${(e as Error).message.split('\n')[0]})`) }
  const mapping = (v: unknown, at: string, keys: string[]): Record<string, any> => {
    if (v === null || typeof v !== 'object' || Array.isArray(v)) bad(`${at} must be a mapping, not ${show(v)}`)
    for (const k of Object.keys(v as object)) if (!keys.includes(k)) bad(`${at === 'the file' ? '' : `${at}: `}unknown key "${k}" (expected ${keys.join(', ')})`)
    return v as Record<string, any>
  }
  const list = (v: unknown, at: string, ok: (x: string) => boolean, why: string): string[] => {
    if (!Array.isArray(v)) bad(`${at} must be a list, not ${show(v)}`)
    for (const x of v as unknown[]) if (typeof x !== 'string' || !ok(x)) bad(`${at}: ${show(x)} is not ${why}`)
    return v as string[]
  }
  const oneOf = (all: readonly string[]) => (x: string) => all.includes(x)
  const text1 = (v: unknown, at: string): string => { if (typeof v !== 'string' || v.trim() === '') bad(`${at} must be a non-empty string, not ${show(v)}`); return v as string }
  const top = mapping(doc, 'the file', TOP)

  if (top.centre === undefined) bad('centre is required (organization/<slug>)')
  if (typeof top.centre !== 'string' || !ORG.test(top.centre)) bad(`centre ${show(top.centre)} must be organization/<slug>`)

  const scopeSide = (v: unknown, at: 'include' | 'exclude') => {
    const m = mapping(v, at, at === 'include' ? ['kinds', 'ids', 'depth'] : ['kinds', 'ids'])
    const out: Record<string, unknown> = {}
    if (m.kinds !== undefined) out.kinds = list(m.kinds, `${at}.kinds`, oneOf(KINDS), `a kind (${KINDS.join(', ')})`)
    if (m.ids !== undefined) {
      out.ids = list(m.ids, `${at}.ids`, x => { const id = /^([a-z]+)\/[a-z0-9][a-z0-9-]*$/.exec(x); return !!id && KINDS.includes(id[1]!) }, `a <kind>/<slug> id with a kind of ${KINDS.join(', ')}`)
    }
    if (m.depth !== undefined) {
      if (!Number.isInteger(m.depth) || m.depth < 0) bad(`include.depth ${show(m.depth)} must be a whole number, 0 or more`)
      out.depth = m.depth
    }
    return out
  }
  const scope: PortalScope = {}
  if (top.include !== undefined) scope.include = scopeSide(top.include, 'include')
  if (top.exclude !== undefined) scope.exclude = scopeSide(top.exclude, 'exclude')

  const settings: PortalSettings = {
    name, centre: top.centre,
    views: top.views === undefined ? [...PORTAL_VIEWS] : list(top.views, 'views', oneOf(PORTAL_VIEWS), `a view (${PORTAL_VIEWS.join(', ')})`) as PortalViewId[],
  }
  if (settings.views.length === 0) bad(`views must hold at least one view (${PORTAL_VIEWS.join(', ')})`)
  const twice = settings.views.find((v, i) => settings.views.indexOf(v) !== i)
  if (twice !== undefined) bad(`views names ${show(twice)} more than once`)
  if (top.board !== undefined) {
    const b = mapping(top.board, 'board', ['toggles'])
    settings.board = b.toggles === undefined ? {} : { toggles: list(b.toggles, 'board.toggles', oneOf(BOARD_TOGGLES), `a toggle (${BOARD_TOGGLES.join(', ')})`) as BoardToggle[] }
  }
  if (top.funding !== undefined) {
    const f = mapping(top.funding, 'funding', ['matching'])
    settings.funding = f.matching === undefined ? {} : { matching: list(f.matching, 'funding.matching', x => SLUG.test(x), 'a project slug') }
  }
  if (top.docs !== undefined) {
    const d = mapping(top.docs, 'docs', ['first'])
    settings.docs = d.first === undefined ? {} : { first: list(d.first, 'docs.first', x => ORG.test(x), 'organization/<slug>') }
  }

  const audiences: PortalConfig['audiences'] = { members: { publish: false }, public: { publish: false } }
  if (top.audiences !== undefined) {
    const a = mapping(top.audiences, 'audiences', ['members', 'public'])
    for (const k of ['members', 'public'] as const) {
      if (a[k] === undefined) continue
      const m = mapping(a[k], `audiences.${k}`, ['publish'])
      if (m.publish !== undefined && typeof m.publish !== 'boolean') bad(`audiences.${k}.publish ${show(m.publish)} must be true or false`)
      audiences[k] = { publish: m.publish === true }
    }
  }

  const copy: PortalConfig['copy'] = {}
  if (top.copy !== undefined) {
    const c = mapping(top.copy, 'copy', ['title', 'headline', 'short', 'confirm', 'sections', 'leads'])
    if (c.title !== undefined) copy.title = text1(c.title, 'copy.title')
    if (c.headline !== undefined) copy.headline = text1(c.headline, 'copy.headline')
    if (c.short !== undefined) settings.short = text1(c.short, 'copy.short')
    if (c.confirm !== undefined) settings.confirm = text1(c.confirm, 'copy.confirm')
    for (const k of ['sections', 'leads'] as const) {
      if (c[k] === undefined) continue
      const m = mapping(c[k], `copy.${k}`, [...PORTAL_SECTION_IDS])
      copy[k] = Object.fromEntries(Object.entries(m).map(([id, v]) => [id, text1(v, `copy.${k}.${id}`)])) as Partial<Record<PortalSectionId, string>>
    }
  }

  let publish: PublishTarget | undefined
  if (top.publish !== undefined) {
    const p = mapping(top.publish, 'publish', ['host', 'project', 'branch', 'url'])
    if (p.host !== 'cloudflare-pages') bad(`publish.host ${show(p.host)} must be cloudflare-pages`)
    const url = text1(p.url, 'publish.url')
    if (!/^https:\/\/[^\s/]+(\/\S*)?$/.test(url)) bad(`publish.url ${show(url)} must be an https:// address`)
    publish = { host: 'cloudflare-pages', project: text1(p.project, 'publish.project'), branch: text1(p.branch, 'publish.branch'), url }
  }

  return { file, name, settings, scope, audiences, copy, ...(publish ? { publish } : {}) }
}

/** A `portals/` file whose name a portal cannot have: reported, never skipped or taken for another. */
const badName = (name: string) =>
  new PortalConfigError(`${PORTALS_DIR}/${name}.yaml: a portal's name must be lowercase letters, digits and hyphens, starting with a letter or digit; rename the file`)

export function readPortalConfig(repo: string, name: string): PortalConfig {
  const rel = `${PORTALS_DIR}/${name}.yaml`
  const path = join(repo, rel)
  if (!NAME.test(name)) throw existsSync(path) ? badName(name) : new PortalConfigError(`${rel}: no such portal`)
  if (!existsSync(path)) throw new PortalConfigError(`${rel}: no such portal`)
  return parsePortalConfig(readFileSync(path, 'utf8'), name, rel)
}

/** The portals in `portals/`, by name: its `.yaml` files only. A file whose name is not a portal name is an error. */
export function listPortals(repo: string): string[] {
  const dir = join(repo, PORTALS_DIR)
  if (!existsSync(dir)) return []
  const names = readdirSync(dir).filter(f => f.endsWith('.yaml')).map(f => f.slice(0, -5)).sort()
  const bad = names.find(n => !NAME.test(n))
  if (bad !== undefined) throw badName(bad)
  return names
}
