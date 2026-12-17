/** The engine's own site (P2 and P1, portals 0.1.0): the page's frame, its head, its stylesheets and the files beside it,
 *  written with nothing of the Hub's app. A wall in one of the six looks is built so by the Hub and by the portals command
 *  alike, which is why the two write the same files. The Hub's own skins (house, bare, rc, plain, instance) stay with the
 *  Hub's app, and the command refuses them. */
import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { SiteWriter } from './build.ts'
import type { Folder } from './folder.ts'
import { asText, readText } from './folder.ts'
import { fontsNamedIn, HEADERS, LICENCE_OF, ROBOTS, SHEETS, sheetAsWritten, shellOf, siteHeadOf, usedIn, WELL_KNOWN, WELL_KNOWN_HEADERS, writeHead, type SiteHead } from './siteCore.ts'
export { memoryFolder, type Folder } from './folder.ts'

// the one gate (0.4.0), for a builder that is not the engine's own (the Hub's)
export { gateSet, gateSetSync, GateRefusal, notTextLine, type GateOptions, type GateRead } from './gate.ts'
import { GateRefusal } from './gate.ts'
export { shippedOf } from './shipped.ts'
export { HEADERS, LICENCE_OF, ROBOTS, SHEETS, sheetAsWritten, WELL_KNOWN, WELL_KNOWN_HEADERS, wellKnownElsewhereOf, wellKnownOf, writeHead, type SiteHead } from './siteCore.ts'

const ASSETS = fileURLToPath(new URL('../assets/', import.meta.url))

/** A sheet as a build writes it: its fonts named beside it (0.3.2). */
const sheet = (name: string): string => sheetAsWritten(readFileSync(join(ASSETS, name), 'utf8'))
const version = (text: string): string => createHash('sha256').update(text).digest('hex').slice(0, 10)
/** The font files the page's own sheet names, served beside it under /assets/. */
export const pageFontNames = (): string[] => fontsNamedIn(sheet('page.css'))

/** The frame every page of a wall in a look is drawn into: the head the Hub's app gave it, without the app. */
export const pageShell = (): string => shellOf(SHEETS.map(n => version(sheet(n))))

/** Every file under a folder, as paths from it. A link is refused, naming its path: a build carries only its own
 *  files, and what a link leads to is never read into the gate's set (swarm A1 F5). */
export function listFiles(dir: string, rel = ''): string[] {
  return readdirSync(join(dir, rel), { withFileTypes: true }).flatMap(e => {
    const next = rel ? `${rel}/${e.name}` : e.name
    if (e.isSymbolicLink()) throw new GateRefusal(linkRefused(next))
    return e.isDirectory() ? listFiles(dir, next) : [next]
  })
}

/** What a gated listing says of a link it meets. */
export const linkRefused = (path: string): string => `${path}: a link, not a file: a build carries only its own files, so it is not written`

/** What a page uses under assets/: its stylesheets, what they and the page name (fonts, images) and its script,
 *  followed until nothing new is found. */
export function usedBy(site: string): Set<string> {
  return usedIn(readFileSync(join(site, 'portal.html'), 'utf8'), rel => { const f = join(site, rel); return !existsSync(f) ? undefined : rel.endsWith('.css') ? readFileSync(f, 'utf8') : '' })
}

/** What a site's page uses under assets/, read from a build's folder (0.4.1): as `usedBy`, in memory. */
export function usedByIn(folder: Folder): Set<string> {
  return usedIn(readText(folder, 'site/portal.html'), rel => { const f = folder.read(`site/${rel}`); return f === undefined ? undefined : rel.endsWith('.css') ? asText(f) : '' })
}

/** The engine's writer of a wall's site: the page in its frame, the model beside it, the server's headers and robots, the
 *  sheets and their fonts, into the build's folder (0.4.1: in memory, never to disk). `check` reads the finished page
 *  before anything is kept, and throws to refuse it. With `static` the page is also the site's index, only what it uses
 *  stays under assets/, and the model is not left beside it. `more` lets a builder add what is its own (the Hub's
 *  Function, its members' seal) before the static trim. */
export function engineWriter(o: { folder: Folder; audience: 'public' | 'members'; preview: boolean; static?: boolean; check: (html: string, file?: string) => void; wellKnown?: string; more?: { page?: (realm: string) => void; finish?: () => void } }): SiteWriter {
  if (o.wellKnown !== undefined && (o.audience !== 'public' || o.preview || !o.static)) throw new Error(`${WELL_KNOWN} is written by a static build only, and only a public build that is no preview`)
  const { folder } = o
  const kept = o.preview ? 'members' : o.audience
  return {
    page: ({ json, head, body, realm }) => {
      if (folder.list().length > 0) throw new Error('the build\'s folder is not empty: a site is written into an empty one')
      const h: SiteHead = { ...siteHeadOf(head), ...(o.preview ? { noindex: true } : {}) }
      const html = writeHead(pageShell(), h).replace('<div id="root"></div>', () => `<div id="root">${body}</div>`)
      o.check(html, 'portal.html')
      const put = (rel: string, data: string | Uint8Array) => folder.write(`site/${rel}`, data)
      for (const n of SHEETS) put(`assets/${n}`, sheet(n))
      for (const f of pageFontNames()) put(`assets/${f}`, readFileSync(join(ASSETS, 'fonts', f)))
      put('portal.html', html)
      put('api/portal.json', json)
      put('_headers', HEADERS[kept])
      put('robots.txt', ROBOTS[kept])
      o.more?.page?.(realm)
    },
    check: o.check,
    finish: () => {
      o.more?.finish?.()
      if (!o.static) return
      const inSite = (): string[] => folder.list().filter(p => p.startsWith('site/')).map(p => p.slice('site/'.length))
      // with no Function to send / to the page, the page is the site's index too
      folder.write('site/index.html', folder.read('site/portal.html')!)
      // a link shows the page: only what it uses leaves with it, and not its model
      const used = usedByIn(folder)
      for (const rel of inSite()) if (rel.startsWith('assets/') && !used.has(rel)) folder.remove(`site/${rel}`)
      // each font kept leaves with its licence's text beside it (0.2.0, item 10): an OFL font is shipped with its licence
      const kept = inSite().filter(rel => rel.startsWith('assets/') && rel.endsWith('.woff2'))
      for (const l of new Set(kept.map(rel => LICENCE_OF(rel.slice('assets/'.length))))) folder.write(`site/assets/${l}`, readFileSync(join(ASSETS, 'fonts', l)))
      folder.remove('site/api/portal.json'); folder.removeDir('site/api')
      // the publication's address, where the file keeps one (0.3.0): the page tied to its account's record
      if (o.wellKnown !== undefined) { folder.write(`site/${WELL_KNOWN}`, o.wellKnown); folder.write('site/_headers', readText(folder, 'site/_headers') + WELL_KNOWN_HEADERS) }
    },
  }
}

