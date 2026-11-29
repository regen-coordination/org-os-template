/** The Hub's portals screen, its routes (spec 2026-11-27 §7, slice 5): reads only, on the members' side (the app's one
 *  gate refuses the public every route not listed as a public read). The list of the instance's portals; the whole
 *  file a starter writes, which the screen stages in the change tray, so New is a write through the Hub's existing
 *  path under the group's rules; a wall's preview, drawn in its own theme; and its publish plan, the GitHub Pages
 *  dry run's manifest, staged in a temporary folder. There is no publish route: publishing is a later step, and the
 *  operator's word for each portal. Arranging by hand (P2) is not here. */
import { existsSync, mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Hono } from 'hono'
import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { WallPage } from '../../../app/src/portal/wall/WallPage.tsx'
import { HttpError } from '../../errors.ts'
import { listPortals, PortalConfigError, readPortalFile } from '../config.ts'
import { PortalExists, starterText } from './new.ts'
import { dryRunWall } from './publishWall.ts'
import type { FundingReader } from './sources/funding.ts'
import { GLOBE_PATH, globeScript } from './globe.ts'
import { fontFile, isLook, lookCss, lookFontNames } from './look.ts'
import type { IndexReader } from './sources/index.ts'
import { buildWall } from './wall.ts'

export const STARTER_WORDS = [
  { id: 'project', sentence: 'A project: what it gives a group, where it stands, the other tools, if you build, if you fund.' },
  { id: 'group', sentence: 'A group: at a glance, what it works on, its networks, what it needs, calls and joining. Names no person.' },
  { id: 'network', sentence: 'A network: what its groups posted lately, what they know, asks, where they are, the map, what it runs on, joining.' },
  { id: 'library', sentence: 'A library: this group’s own notes, how to read them elsewhere, what it runs on.' },
  { id: 'shelf', sentence: 'A shelf: one subject, the libraries on it and their notes, each in its own library, and how to add.' },
] as const

/** Said where a board would read the network's index and this Hub can show none of it. Neither a path nor a group is said. */
export const NOT_SHOWN = 'The network index set for this Hub can’t be read, or no list of who asked to be left off goes with it, so nothing of it is shown here.'
export interface WallRoutesDeps { repo: string; appDist: string; fetch: typeof fetch; index?: IndexReader; /** Why there is none, where one is set. */ noIndex?: string; funding?: FundingReader }

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
/** A config fault as the screen should hear it: no such portal is 404, a starter's portal already there 409. */
function asHttp(err: unknown): never {
  if (err instanceof PortalExists) throw new HttpError(409, err.message)
  if (err instanceof PortalConfigError) throw new HttpError(/no such portal/.test(err.message) ? 404 : 400, err.message)
  throw err
}

export function mountWalls(app: Hono, deps: WallRoutesDeps): void {
  const { repo } = deps
  const sources = { fetch: deps.fetch, ...(deps.index ? { index: deps.index } : {}), ...(deps.noIndex ? { noIndex: deps.noIndex } : {}), ...(deps.funding ? { funding: deps.funding } : {}) }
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

  app.get('/api/walls/:name/preview', async c => {
    const wall = wallOf(c.req.param('name'))
    let model
    try { model = await buildWall(repo, wall, sources) } catch (e) { return asHttp(e) }
    // the Hub's own stylesheets: the built app's, else the source sheets the dev server serves
    const built = join(deps.appDist, 'index.html')
    const sheets = existsSync(built)
      ? [...readFileSync(built, 'utf8').matchAll(/<link\b[^>]*rel="stylesheet"[^>]*>/g)].map(m => m[0]).join('')
      : ['design/fonts/fonts.css', 'design/skins/index.css', 'design/base.css', 'design/design.css'].map(s => `<link rel="stylesheet" href="/src/${s}">`).join('')
    const look = isLook(wall.theme)
    const skin = look ? ` data-skin="plain" data-wall="${esc(wall.theme)}"` : wall.theme === 'instance' ? '' : ` data-skin="${esc(wall.theme)}"`
    const sheet = look ? `<style>${lookCss().replaceAll('/assets/', '/api/wall-look/')}</style>` : ''
    const instance = wall.theme === 'instance' ? '<link rel="stylesheet" href="/instance-skin.css">' : ''
    return c.html(`<!doctype html><html lang="en"${skin}><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex, nofollow"><title>${esc(wall.copy.title)} · preview</title>${sheets}${instance}${sheet}</head><body><div id="root">${renderToString(createElement(WallPage, { model }))}</div></body></html>`)
  })

  // the fonts of a wall's theme, for its preview: the names the sheet has, and no others
  app.get('/api/wall-look/:file', c => {
    const f = c.req.param('file')
    if (!lookFontNames().includes(f)) throw new HttpError(404, 'no such font')
    return c.body(new Uint8Array(fontFile(f)), 200, { 'content-type': 'font/woff2' })
  })

  // the globe's script, where the preview page names it from
  app.get(`/api/walls/:name/${GLOBE_PATH}`, c => c.body(globeScript(), 200, { 'content-type': 'text/javascript; charset=utf-8' }))

  app.get('/api/walls/:name/plan', async c => {
    const name = c.req.param('name')
    wallOf(name)
    const out = join(mkdtempSync(join(tmpdir(), 'org-os-wall-plan-')), 'o')
    try {
      const manifest = await dryRunWall({ repo, name, appDist: deps.appDist, out, ...sources })
      return c.json({ manifest, folder: join(out, 'dry') })
    } catch (e) {
      if (e instanceof Error && /the app is not built/.test(e.message)) throw new HttpError(409, 'the plan needs the Hub built (npm run build in packages/admin): it stages the built page')
      return asHttp(e)
    }
  })
}
