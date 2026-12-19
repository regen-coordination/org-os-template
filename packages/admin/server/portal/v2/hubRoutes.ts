/** The Hub's portals screen, its routes (spec 2026-11-27 §7, slice 5): reads only, on the members' side (the app's one
 *  gate refuses the public every route not listed as a public read). The list of the instance's portals; the whole
 *  file a starter writes, which the screen stages in the change tray, so New is a write through the Hub's existing
 *  path under the group's rules; a wall's preview, drawn in its own theme; and its publish plan, the GitHub Pages
 *  dry run's manifest, staged in a temporary folder. There is no publish route: publishing is a later step, and the
 *  operator's word for each portal. Arranging by hand (P2) is not here. */
import type { LeaveOff } from '@org-os/portals/leaveOff'
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Context, Hono } from 'hono'
import { drawBoard, drawWall } from '@org-os/portals/page/draw'
import { HttpError } from '../../errors.ts'
import { knownActorOf } from '../../request.ts'
import { stateDir } from '../../state.ts'
import { listPortals, PortalConfigError, readPortalFile } from '../config.ts'
import { PortalExists, starterText } from '@org-os/portals/new'
import { dryRunWall } from './publishWall.ts'
import type { FundingReader } from '@org-os/portals/sources/funding'
import { GLOBE_PATH, globeScript } from '@org-os/portals/globe'
import { fontFile, isLook, lookCss, lookFontNames } from '@org-os/portals/look'
import type { IndexReader } from '@org-os/portals/sources/index'
import { changeList, listFile, listSays, startList, type ListPlace } from './leaveOffList.ts'
import { buildHere, needsOf, zipAt } from './screenBuild.ts'
import { SanitiseError } from '../sanitise.ts'
import { BODY_MAX, checkDraft, drawDraft, newDraft, openDraft } from './screen.ts'
import { drawsReadGroups, type WallConfig } from '@org-os/portals/shape'
import { buildParts, buildWall, type WallPart } from './wall.ts'
import { writtenSourcesOf } from '@org-os/portals/wall'
import { hasPeopleFile } from '../people.ts'

export const STARTER_WORDS = [
  { id: 'project', sentence: 'A project: what it gives a group, where it stands, the other tools, if you build, if you fund.' },
  { id: 'group', sentence: 'A group: at a glance, what it works on, its networks, what it needs, calls and joining. Names no person.' },
  { id: 'network', sentence: 'A network: what its groups posted lately, what they know, asks, where they are, the map, what it runs on, joining.' },
  { id: 'library', sentence: 'A library: this group’s own notes, how to read them elsewhere, what it runs on.' },
  { id: 'collection', sentence: 'A collection: one subject, the libraries in it and their notes, each in its own library, and how to add.' },
] as const

/** Said where a board would read the network's index and this Hub can show none of it. Neither a path nor a group is said. */
export const NOT_SHOWN = 'The network index set for this Hub can’t be read, or no list of who asked to be left off goes with it, so nothing of it is shown here.'
/** What a wall reads beyond its own instance. */
export interface WallReads { index?: IndexReader; /** Why there is none, where one is set. */ noIndex?: string; funding?: FundingReader; /** The keeper's leave-off list in force, applied with or without an index (17 Dec 2026). */ leaveOff?: LeaveOff }
export interface WallRoutesDeps extends WallReads { repo: string; appDist: string; fetch: typeof fetch; /** A host's addresses, for the guarded reads (tests hand their own; else DNS). */ lookup?: (host: string) => Promise<string[]>; /** The Hub's state folder for this instance: the screen's list and its builds. */ state?: string
  /** The leave-off list named for this Hub, where one is: it wins over the screen's. */ leaveOffNamed?: string
  /** Opens what a wall reads under the list in force; asked again when the list changed. Without it, what is given above is read. */ open?: (leaveOffFile: string | undefined) => WallReads }

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
/** A config fault as the screen should hear it: no such portal is 404, a starter's portal already there 409. */
function asHttp(err: unknown): never {
  if (err instanceof PortalExists) throw new HttpError(409, err.message)
  if (err instanceof PortalConfigError) throw new HttpError(/no such portal/.test(err.message) ? 404 : 400, err.message)
  throw err
}

/** What a drawn draft may do: be looked at. No script, no request but for the Hub's own styles, fonts and pictures. */
const STILL = "default-src 'none'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'none'; script-src 'none'"
/** A wall drawn in its own theme, with the Hub's own stylesheets, as a page of its own. `still`: a draft's, where nothing runs. */
function drawn(deps: WallRoutesDeps, wall: WallConfig, html: string, still = false): string {
  // the Hub's own stylesheets: the built app's, else the source sheets the dev server serves
  const built = join(deps.appDist, 'index.html')
  const sheets = existsSync(built)
    ? [...readFileSync(built, 'utf8').matchAll(/<link\b[^>]*rel="stylesheet"[^>]*>/g)].map(m => m[0]).join('')
    : ['design/fonts/fonts.css', 'design/skins/index.css', 'design/base.css', 'design/design.css'].map(s => `<link rel="stylesheet" href="/src/${s}">`).join('')
  const look = isLook(wall.theme)
  const skin = look ? ` data-skin="plain" data-wall="${esc(wall.theme)}"` : wall.theme === 'instance' ? '' : ` data-skin="${esc(wall.theme)}"`
  const sheet = look ? `<style>${lookCss().replaceAll('/assets/', '/api/wall-look/')}</style>` : ''
  const instance = wall.theme === 'instance' ? '<link rel="stylesheet" href="/instance-skin.css">' : ''
  return `<!doctype html><html lang="${esc(wall.lang ?? 'en')}"${skin}><head><meta charset="utf-8">${still ? `<meta http-equiv="Content-Security-Policy" content="${STILL}">` : ''}<meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex, nofollow"><title>${esc(wall.copy.title)} · preview</title>${sheets}${instance}${sheet}</head><body><div id="root">${html}</div></body></html>`
}

/** A body, sent as JSON and nothing else (so no page of another site can send one); it is never repeated. */
async function json(c: Context): Promise<unknown> {
  if (!/^application\/json\b/i.test(c.req.header('content-type') ?? '')) throw new HttpError(400, 'this is sent as JSON')
  const text = await c.req.text()
  if (text.length > BODY_MAX) throw new HttpError(400, 'that is too much for one portal')
  try { return JSON.parse(text) } catch { throw new HttpError(400, 'what was sent is not JSON') }
}

/** Said on a preview of words people wrote when the instance has no people file (p7D, 16 Dec 2026). */
export const UNCHECKED = 'Nothing on this preview was checked for names: this instance has no people file (kms.yaml portal.people). A build that leaves the Hub is refused until it has one; an empty file is a list.'

export function mountWalls(app: Hono, deps: WallRoutesDeps): void {
  const { repo } = deps
  const place: ListPlace = { state: deps.state ?? stateDir(repo), ...(deps.leaveOffNamed !== undefined ? { named: deps.leaveOffNamed } : {}) }
  // what a wall reads, opened again when the list of who asked to be left off changed: nobody waits for a restart to be left off
  let opened: { key: string; of: WallReads } | undefined
  const sources = (): { fetch: typeof fetch; lookup?: (host: string) => Promise<string[]> } & WallReads => {
    if (!deps.open) return { fetch: deps.fetch, ...(deps.lookup ? { lookup: deps.lookup } : {}), ...(deps.index ? { index: deps.index } : {}), ...(deps.noIndex ? { noIndex: deps.noIndex } : {}), ...(deps.funding ? { funding: deps.funding } : {}), ...(deps.leaveOff ? { leaveOff: deps.leaveOff } : {}) }
    const file = listFile(place)
    let key = 'none'
    if (file !== undefined) { try { const st = statSync(file); key = `${file} ${st.ino} ${st.mtimeMs} ${st.size}` } catch { key = `${file} gone` } }
    if (opened?.key !== key) { let of: WallReads; try { of = deps.open(file) } catch { of = { noIndex: NOT_SHOWN } } opened = { key, of } }
    return { fetch: deps.fetch, ...(deps.lookup ? { lookup: deps.lookup } : {}), ...opened.of }
  }
  // what is only looked at here, an account of the file read once for all of it; a build asks with sources(), and is no preview
  const looked = () => ({ ...sources(), preview: true, accounts: new Map() })
  // a preview of words people wrote, on an instance with no people file, says so on screen: nothing on it was checked (0.4.0)
  const unchecked = (wall: WallConfig): string => (!hasPeopleFile(repo) && writtenSourcesOf(wall, { preview: true }).length > 0 ? `<p class="wall-unchecked" role="note">${UNCHECKED}</p>` : '')
  const wallOf = (name: string) => {
    let read
    try { read = readPortalFile(repo, name) } catch (e) { return asHttp(e) }
    if (read.shape !== 2) throw new HttpError(400, `portals/${name}.yaml is in the first shape: it is previewed at /portal?portal=${name}`)
    return read.wall
  }

  app.get('/api/walls', c => {
    const portals = listPortals(repo).map(name => {
      try {
        const read = readPortalFile(repo, name)
        if (read.shape === 1) return { name, shape: 1 as const }
        const w = read.wall
        return { name, shape: 2 as const, title: w.copy.title, starter: w.starter, theme: w.theme, audience: w.audience, boards: w.boards.length, publish: w.publish ?? null }
      } catch (e) { return { name, shape: 2 as const, error: (e as Error).message } }
    })
    return c.json({ portals, starters: STARTER_WORDS })
  })

  app.get('/api/walls/new', c => {
    try { return c.json(starterText(repo, c.req.query('name') ?? '', c.req.query('starter') ?? '')) } catch (e) { return asHttp(e) }
  })

  // who asked to be left off (spec §4): how many, and one added or taken off. Who is on it is in no answer. A person changes it and nobody
  // else, asked before what was sent is looked at: an agent that may draft a page may not say who is on it.
  const person = (c: Context): string => {
    const a = knownActorOf(c)
    if (a.kind !== 'person') throw new HttpError(403, 'Only a person of the group changes the list of who asked not to be shown.')
    return a.id
  }
  app.get('/api/leave-off', c => c.json(listSays(place)))
  app.post('/api/leave-off/start', async c => { const by = person(c); await json(c); return c.json(startList(place, by)) })
  app.post('/api/leave-off', async c => { const by = person(c); return c.json(changeList(place, await json(c), by)) })

  // the screen's draft (spec 2026-11-29 §3): what the file says, a draft checked and turned into the file, a draft drawn. A draft
  // is sent as JSON and nothing else, so a page of another site can send none; none of these writes.
  const given = async (c: Context): Promise<{ wall: unknown; fit: boolean }> => {
    const body = await json(c)
    if (body === null || typeof body !== 'object') throw new HttpError(400, 'that is not a portal’s draft')
    return { wall: (body as { wall?: unknown }).wall, fit: (body as { fit?: unknown }).fit === true }
  }
  app.get('/api/walls/new/draft', c => { try { return c.json(newDraft(repo, c.req.query('name') ?? '', c.req.query('starter') ?? '')) } catch (e) { return asHttp(e) } })
  app.get('/api/walls/:name/draft', c => { try { return c.json(openDraft(repo, c.req.param('name'))) } catch (e) { return asHttp(e) } })
  app.post('/api/walls/:name/check', async c => {
    const { wall, fit } = await given(c)
    try { const r = checkDraft(repo, c.req.param('name'), wall, { fit }); return c.json({ path: r.path, text: r.text, said: r.said, readsGroups: drawsReadGroups(r.wall), ...(fit ? { wall: r.wall } : {}) }) } catch (e) { return asHttp(e) }
  })
  app.post('/api/walls/:name/see', async c => {
    const { wall } = await given(c)
    try {
      const r = checkDraft(repo, c.req.param('name'), wall), d = await drawDraft(repo, r.wall, looked())
      return c.html(drawn(deps, r.wall, d.html, true), 200, { 'content-security-policy': STILL, 'x-content-type-options': 'nosniff', 'cache-control': 'no-store' })
    } catch (e) { return asHttp(e) }
  })

  app.get('/api/walls/:name/preview', async c => {
    const wall = wallOf(c.req.param('name'))
    let model
    try { const of = looked(); model = await buildWall(repo, wall, of); await buildParts(repo, wall, model, of) } catch (e) { return asHttp(e) }
    return c.html(drawn(deps, wall, `${unchecked(wall)}${drawWall(model)}`))
  })

  app.get('/api/walls/:name/needs', c => { const wall = wallOf(c.req.param('name')); return c.json({ needs: needsOf({ repo, wall, appDist: deps.appDist, place, index: sources().index !== undefined }) }) })
  app.post('/api/walls/:name/build', async c => {
    await json(c)
    const name = c.req.param('name'); wallOf(name)
    const { noIndex: _none, ...reads } = sources()
    try { return c.json(await buildHere({ repo, state: place.state, name, appDist: deps.appDist, ...reads })) } catch (e) {
      if (e instanceof SanitiseError) throw new HttpError(400, 'the page would name somebody of the people file: take the name out')
      if (e instanceof Error && /is a members portal/.test(e.message)) throw new HttpError(400, e.message)
      return asHttp(e)
    }
  })
  app.get('/api/walls/:name/builds/:at/zip', c => {
    const name = c.req.param('name'), at = c.req.param('at'); wallOf(name)
    const zip = zipAt(place.state, name, at)
    if (!zip) throw new HttpError(404, 'no such build')
    return c.body(new Uint8Array(zip), 200, { 'content-type': 'application/zip', 'content-disposition': `attachment; filename="${name}-${at}.zip"`, 'x-content-type-options': 'nosniff', 'cache-control': 'no-store' })
  })

  // the fonts of a wall's theme, for its preview: the names the sheet has, and no others
  app.get('/api/wall-look/:file', c => {
    const f = c.req.param('file')
    if (!lookFontNames().includes(f)) throw new HttpError(404, 'no such font')
    return c.body(new Uint8Array(fontFile(f)), 200, { 'content-type': 'font/woff2' })
  })

  // a board's own page and a subject's (swarm V 10), beside the preview that names them
  app.get('/api/walls/:name/:file{board-[0-9]+(?:-[0-9]+)?\\.html}', async c => {
    const wall = wallOf(c.req.param('name'))
    let part: WallPart | undefined
    try { const of = looked(); part = (await buildParts(repo, wall, await buildWall(repo, wall, of), of)).find(p => p.file === c.req.param('file')) } catch (e) { return asHttp(e) }
    if (!part) throw new HttpError(404, 'no such page')
    return c.html(drawn(deps, wall, `${unchecked(wall)}${drawBoard({ title: wall.copy.title, part, back: `preview#${part.at}`, ...(wall.lang !== undefined ? { lang: wall.lang } : {}) })}`))
  })

  // the globe's script, where the preview page names it from
  app.get(`/api/walls/:name/${GLOBE_PATH}`, c => c.body(globeScript(), 200, { 'content-type': 'text/javascript; charset=utf-8' }))

  app.get('/api/walls/:name/plan', async c => {
    const name = c.req.param('name')
    wallOf(name)
    const work = mkdtempSync(join(tmpdir(), 'org-os-wall-plan-')), out = join(work, 'o')
    try {
      const manifest = await dryRunWall({ repo, name, appDist: deps.appDist, out, ...sources() })
      return c.json({ manifest })
    } catch (e) {
      if (e instanceof Error && /the app is not built/.test(e.message)) throw new HttpError(409, 'the plan needs the Hub built (npm run build in packages/admin): it stages the built page')
      return asHttp(e)
    } finally { rmSync(work, { recursive: true, force: true }) }
  })
}
