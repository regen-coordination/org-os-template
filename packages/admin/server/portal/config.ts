/** The portal config, `portals/<name>.yaml`: which organisation is the centre, what the portal holds, what its page
 *  shows, who may see it and where it is published. Read strictly: any key, value or shape it does not know is an
 *  error that names the file and the bad value; nothing falls back to a guess. */
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { parse } from 'yaml'
import { PORTAL_SECTION_IDS, type PortalSectionId } from '../../app/src/portal/portal.ts'
import { parseCommonsBlock } from './commons.config.ts'
import type { CommonsInput } from './commons.ts'
import { isWallFile, parseWallConfig, type WallConfig } from './v2/shape.ts'
import type { BarSite, PortalBarModel } from '../../app/src/portal/bar.model.ts'
import { BOARD_TOGGLES, COMMONS_VIEW, DEFAULT_VIEWS, PORTAL_SKINS, PORTAL_VIEWS, type PortalSkin, type BoardToggle, type PortalSettings, type PortalViewId } from '../../app/src/portal/settings.ts'

export const PORTALS_DIR = 'portals'

export interface PortalScope { include?: { kinds?: string[]; ids?: string[]; depth?: number }; exclude?: { kinds?: string[]; ids?: string[] } }
export interface PublishTarget { host: 'cloudflare-pages'; project: string; branch: string; url: string }
export type Audience = 'public' | 'members'
export interface PortalConfig {
  /** The file as its errors name it: `portals/<name>.yaml`, or the path given to `--config`. */
  file: string
  name: string; settings: PortalSettings; scope: PortalScope
  audiences: Record<Audience, { publish: boolean }>
  copy: { title?: string; headline?: string; description?: string; phrase?: string; sections?: Partial<Record<PortalSectionId, string>>; leads?: Partial<Record<PortalSectionId, string>> }
  publish?: PublishTarget
  /** Words the people-free leak check always refuses (`deny`), and the ones it may let through, each with its reason. */
  names: { deny: string[]; allow: { text: string; reason: string }[] }
  /** Extra links for the portal's top and foot (https only). */
  links: { name: string; href: string }[]
  /** The mark: a path relative to the repo, `.svg` only. */
  mark?: string
  /** The page's Open Graph image: a path relative to the repo, `.jpg`, `.jpeg` or `.png`. */
  ogImage?: string
  limits: { lineWarnChars: number; staleMonths: number; passMonths: number }
  /** The commons a commons-only portal shows (`views: [commons]`), its root still relative to the repository. */
  commons?: CommonsInput
  /** The instance's shared bar over the page: whose sites these are, and each site, this one marked current. */
  bar?: PortalBarModel
}

export class PortalConfigError extends Error {}

export const KINDS = ['project', 'call', 'idea', 'opportunity', 'document', 'proposal', 'fund', 'tool', 'organization']
const NAME = /^[a-z0-9][a-z0-9-]*$/
const ORG = /^organization\/[a-z0-9][a-z0-9-]*$/
const SLUG = /^[a-z0-9][a-z0-9-]*$/
const TOP = ['centre', 'include', 'exclude', 'views', 'board', 'funding', 'docs', 'audiences', 'copy', 'publish', 'skin', 'people', 'gate', 'deny', 'allow', 'links', 'mark', 'og_image', 'limits', 'commons', 'bar']
const ALL_VIEWS: readonly string[] = [...PORTAL_VIEWS, COMMONS_VIEW]
/** More sites than this do not fit the bar's one row (org-os 0.7.1's house holds the same). */
const BAR_MAX_SITES = 8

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

  // A commons portal (`views: [commons]`) is a view of its own: it needs no centre, and carries its `commons:` block.
  const views = top.views === undefined ? [...DEFAULT_VIEWS] : list(top.views, 'views', oneOf(ALL_VIEWS), `a view (${ALL_VIEWS.join(', ')})`) as PortalViewId[]
  const commonsOnly = views.includes(COMMONS_VIEW)
  if (commonsOnly && views.length > 1) bad(`views: ${COMMONS_VIEW} is a view of its own; a commons portal names no other view`)
  if (commonsOnly && top.commons === undefined) bad(`commons is required when views holds ${COMMONS_VIEW}`)
  if (!commonsOnly && top.commons !== undefined) bad(`commons is set but views does not hold ${COMMONS_VIEW}`)
  if (!commonsOnly && top.centre === undefined) bad('centre is required (organization/<slug>)')
  if (top.centre !== undefined && (typeof top.centre !== 'string' || !ORG.test(top.centre))) bad(`centre ${show(top.centre)} must be organization/<slug>`)
  const commons = commonsOnly ? parseCommonsBlock(top.commons, file) : undefined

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

  const settings: PortalSettings = top.centre === undefined ? { name, views } : { name, centre: top.centre, views }
  if (settings.views.length === 0) bad(`views must hold at least one view (${PORTAL_VIEWS.join(', ')})`)
  const twice = settings.views.find((v, i) => settings.views.indexOf(v) !== i)
  if (twice !== undefined) bad(`views names ${show(twice)} more than once`)
  if (top.skin !== undefined) {
    if (typeof top.skin !== 'string' || !(PORTAL_SKINS as readonly string[]).includes(top.skin)) bad(`skin ${show(top.skin)} must be one of ${PORTAL_SKINS.join(', ')}`)
    settings.skin = top.skin as PortalSkin
  }
  if (top.people !== undefined) {
    if (top.people !== 'named' && top.people !== 'none') bad(`people must be named or none, not ${show(top.people)}`)
    settings.people = top.people
  }
  if (top.gate !== undefined) {
    const g = mapping(top.gate, 'gate', ['organizations'])
    if (g.organizations !== undefined && g.organizations !== 'consent') bad(`gate.organizations ${show(g.organizations)} must be consent`)
    settings.gate = g.organizations === undefined ? {} : { organizations: 'consent' }
  }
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
    const c = mapping(top.copy, 'copy', ['title', 'headline', 'description', 'phrase', 'short', 'confirm', 'sections', 'leads'])
    if (c.title !== undefined) copy.title = text1(c.title, 'copy.title')
    if (c.headline !== undefined) copy.headline = text1(c.headline, 'copy.headline')
    if (c.description !== undefined) copy.description = text1(c.description, 'copy.description')
    if (c.phrase !== undefined) copy.phrase = text1(c.phrase, 'copy.phrase')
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

  const names: PortalConfig['names'] = { deny: [], allow: [] }
  if (top.deny !== undefined) {
    if (!Array.isArray(top.deny)) bad(`deny must be a list, not ${show(top.deny)}`)
    names.deny = top.deny.map((x: unknown, i: number) => text1(x, `deny[${i}]`))
  }
  if (top.allow !== undefined) {
    if (!Array.isArray(top.allow)) bad(`allow must be a list, not ${show(top.allow)}`)
    names.allow = top.allow.map((x: unknown, i: number) => {
      const m = mapping(x, `allow[${i}]`, ['text', 'reason'])
      return { text: text1(m.text, `allow[${i}].text`), reason: text1(m.reason, `allow[${i}].reason (every allowed word needs a reason)`) }
    })
  }
  const links: PortalConfig['links'] = []
  if (top.links !== undefined) {
    if (!Array.isArray(top.links)) bad(`links must be a list, not ${show(top.links)}`)
    top.links.forEach((x: unknown, i: number) => {
      const m = mapping(x, `links[${i}]`, ['name', 'href'])
      const href = text1(m.href, `links[${i}].href`)
      if (!/^https:\/\/[^\s/]+(\/\S*)?$/.test(href)) bad(`links[${i}].href ${show(href)} must be an https:// address`)
      links.push({ name: text1(m.name, `links[${i}].name`), href })
    })
  }
  let mark: string | undefined
  if (top.mark !== undefined) {
    mark = text1(top.mark, 'mark')
    if (!/\.svg$/i.test(mark) || mark.startsWith('/') || mark.split('/').includes('..')) bad(`mark ${show(mark)} must be a path inside the repo ending in .svg`)
  }
  let ogImage: string | undefined
  if (top.og_image !== undefined) {
    ogImage = text1(top.og_image, 'og_image')
    if (!/\.(jpe?g|png)$/i.test(ogImage) || ogImage.startsWith('/') || ogImage.split('/').includes('..')) bad(`og_image ${show(ogImage)} must be a path inside the repo ending in .jpg, .jpeg or .png`)
  }
  const limits: PortalConfig['limits'] = { lineWarnChars: 160, staleMonths: 6, passMonths: 3 }
  if (top.limits !== undefined) {
    const l = mapping(top.limits, 'limits', ['line_warn_chars', 'stale_months', 'pass_months'])
    const whole = (v: unknown, at: string, d: number): number => {
      if (v === undefined) return d
      if (!Number.isInteger(v) || (v as number) < 1) bad(`limits.${at} ${show(v)} must be a whole number, 1 or more`)
      return v as number
    }
    limits.lineWarnChars = whole(l.line_warn_chars, 'line_warn_chars', 160)
    limits.staleMonths = whole(l.stale_months, 'stale_months', 6)
    limits.passMonths = whole(l.pass_months, 'pass_months', 3)
  }

  let bar: PortalBarModel | undefined
  if (top.bar !== undefined) {
    const b = mapping(top.bar, 'bar', ['label', 'sites'])
    if (!Array.isArray(b.sites)) bad(`bar.sites must be a list, not ${show(b.sites)}`)
    const raw = b.sites as unknown[]
    if (raw.length > BAR_MAX_SITES) bad(`bar.sites holds ${raw.length} sites; at most ${BAR_MAX_SITES} fit one row`)
    const sites: BarSite[] = raw.map((v, i) => {
      const at = `bar.sites[${i}]`
      const s = mapping(v, at, ['label', 'href', 'note', 'current'])
      const href = text1(s.href, `${at}.href`)
      if (!/^https?:\/\/\S+$/i.test(href) && !/^\/(?![/\\])\S*$/.test(href)) bad(`${at}.href must be an http(s) address or a path from /, not ${show(href)}`)
      if (s.current !== undefined && typeof s.current !== 'boolean') bad(`${at}.current ${show(s.current)} must be true or false`)
      return { label: text1(s.label, `${at}.label`), href, current: s.current === true, ...(s.note !== undefined ? { note: text1(s.note, `${at}.note`) } : {}) }
    })
    if (sites.filter(s => s.current).length > 1) bad('bar.sites: only one site may be current')
    bar = { label: b.label === undefined ? null : text1(b.label, 'bar.label'), sites }
  }

  return { file, name, settings, scope, audiences, copy, ...(publish ? { publish } : {}), names, links, ...(mark !== undefined ? { mark } : {}), ...(ogImage !== undefined ? { ogImage } : {}), limits, ...(commons ? { commons } : {}), ...(bar ? { bar } : {}) }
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

/** A portal file in either shape: `portal: 2` (a wall of boards, v2/shape.ts) or today's (spec §3.5). A file cannot mix
 *  the two: the reader it goes to refuses the other's keys. */
export function readPortalFile(repo: string, name: string): { shape: 1; config: PortalConfig } | { shape: 2; wall: WallConfig } {
  const rel = `${PORTALS_DIR}/${name}.yaml`
  const path = join(repo, rel)
  if (!NAME.test(name)) throw existsSync(path) ? badName(name) : new PortalConfigError(`${rel}: no such portal`)
  if (!existsSync(path)) throw new PortalConfigError(`${rel}: no such portal`)
  const text = readFileSync(path, 'utf8')
  return isWallFile(text) ? { shape: 2, wall: parseWallConfig(text, name, rel) } : { shape: 1, config: parsePortalConfig(text, name, rel) }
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
