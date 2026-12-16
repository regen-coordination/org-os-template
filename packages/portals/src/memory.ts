/** A wall's static page made in memory (0.2.0, item 7): the files `portals build` writes, as bytes in a map, from the same
 *  steps (siteCore.ts), so a browser makes what the command makes. What is not code (the stylesheets, the globe, the
 *  fonts and their licences) is asked of `asset`, by its path under the package's assets/: a website takes those through
 *  the exports. Versions and pictures' names are sha256 by Web Crypto. This module reaches nothing of Node. */
import { drawBoard, drawWall } from './page/draw.ts'
import { isLook } from './model.ts'
import { PortalConfigError } from './errors.ts'
import { writtenSourcesOf } from './wallCore.ts'
import { wearDiscover } from './discover.ts'
import { ARRANGEMENT_FILE, carriesArrangement, publishedArrangement } from './arrangement.ts'
import { boardPageOf, fontsNamedIn, GLOBE_PATH, headOf, HEADERS, LICENCE_OF, loadsGlobe, lookFontsIn, picturesLeft, picturesOver, readSite, ROBOTS, SHEETS, sheetAsWritten, shellOf, WELL_KNOWN, WELL_KNOWN_HEADERS, wellKnownOf, siteHeadOf, usedIn, warningsOf, wearLookOn, writeHead, type Reading } from './siteCore.ts'

export interface MemoryBuild extends Omit<Reading, 'audience' | 'picture' | 'repo'> {
  /** The folder the wall's own files are read from, where `disk` is handed in; none in a browser. */
  repo?: string
  /** A file of the package's assets/, by its path there: 'page.css', 'wall.css', 'wall-globe.js', 'fonts/<file>'. */
  asset: (path: string) => Promise<Uint8Array>
  /** Refuses a drawn page that names somebody, by throwing: every page goes through it before it is kept. */
  check?: (html: string, file?: string) => void
}

const utf8 = new TextEncoder(), text = new TextDecoder()
const hex = (b: ArrayBuffer): string => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('')
/** The sha256 of bytes, as hex, by Web Crypto: the page's and a browser's own. */
export const sha256 = async (bytes: Uint8Array): Promise<string> => hex(await globalThis.crypto.subtle.digest('SHA-256', bytes as Uint8Array<ArrayBuffer>))
/** A sheet's version: the first ten hex digits of the sha256 of its text, as the disk build names it. */
const versionOf = async (t: string): Promise<string> => (await sha256(utf8.encode(t))).slice(0, 10)

/** The public page of a wall in one of the six looks, as `portals build` writes it under site/: each file's path there and
 *  its bytes; and what the build said along the way. */
export async function buildInMemory(b: MemoryBuild): Promise<{ files: Map<string, Uint8Array>; warnings: string[] }> {
  const { wall } = b
  if (!isLook(wall.theme)) throw new Error(`${wall.file} wears the ${wall.theme} theme, which is the Hub's own: a page is made here only in one of the six looks`)
  // a page of words somebody wrote is checked as a whole before it is kept: no silent empty check (p7D, 16 Dec 2026)
  const written = writtenSourcesOf(wall, { preview: b.preview === true })
  // without a names list the core refuses first, in its own sentence, before anything is read
  if (b.check === undefined && b.names !== undefined && written.length > 0) throw new PortalConfigError(`${wall.file}: a board here draws notes or records people wrote (${written.join(', ')}), and this build was given no page check to read the page against the names list: nothing is read`)
  const check = b.check ?? (() => {})
  const files = new Map<string, Uint8Array>()
  const put = (path: string, data: string | Uint8Array) => { files.set(path, typeof data === 'string' ? utf8.encode(data) : data) }
  const pictures = picturesOver(b.reader, { fetch: b.fetch }, sha256)
  const { model, parts, bare } = await readSite({ ...b, repo: b.repo ?? '', audience: 'public', leaveUnindexed: true, ...(pictures.picture ? { picture: pictures.picture } : {}) })
  const body = drawWall(model)
  // the page in its frame, its head written, checked before anything of it is kept
  const sheets = await Promise.all(SHEETS.map(async n => sheetAsWritten(text.decode(await b.asset(n)))))
  const html = writeHead(shellOf(await Promise.all(sheets.map(versionOf))), { ...siteHeadOf(headOf(wall)), ...(b.preview ? { noindex: true } : {}) }).replace('<div id="root"></div>', () => `<div id="root">${body}</div>`)
  check(html, 'portal.html')
  const kept = b.preview ? 'members' : 'public'
  SHEETS.forEach((n, i) => put(`assets/${n}`, sheets[i]!))
  for (const f of fontsNamedIn(sheets[0]!)) put(`assets/${f}`, await b.asset(`fonts/${f}`))
  const wellKnown = wellKnownOf(wall, b.preview)
  put('_headers', wellKnown !== undefined ? `${HEADERS[kept]}${WELL_KNOWN_HEADERS}` : HEADERS[kept])
  if (wellKnown !== undefined) put(WELL_KNOWN, wellKnown)
  put('robots.txt', ROBOTS[kept])
  for (const [path, bytes] of pictures.files) put(path, bytes)
  if (pictures.left > 0) bare.push(picturesLeft(wall.file, pictures.left))
  if (loadsGlobe(body)) put(GLOBE_PATH, await b.asset('wall-globe.js'))
  // the look: its sheet, the theme's fonts, and the page named with both
  const raw = text.decode(await b.asset('wall.css')), ships = new Set(lookFontsIn(wall.theme, raw)), css = sheetAsWritten(raw, f => ships.has(f))
  put('assets/wall.css', css)
  for (const f of lookFontsIn(wall.theme, css)) put(`assets/${f}`, await b.asset(`fonts/${f}`))
  let page = wearLookOn(html, wall.theme, wall.mode, await versionOf(css))
  // Explore (LD-2026-077) and the arrangement (Q22): a public page only, never a preview
  if (!b.preview) page = wearDiscover(page, wall)
  if (!b.preview && carriesArrangement(wall)) put(ARRANGEMENT_FILE, publishedArrangement(wall))
  put('portal.html', page)
  for (const p of parts) {
    const drawn = drawBoard({ title: wall.copy.title, part: p, back: `portal.html#${p.at}`, ...(wall.lang !== undefined ? { lang: wall.lang } : {}) })
    const one = boardPageOf(page, body, drawn, `${p.title} · ${wall.copy.title}`)
    check(one, p.file); put(p.file, one)
  }
  // static: the page is the index too, only what it uses stays under assets/, and each kept font's licence goes beside it
  put('index.html', page)
  const used = usedIn(page, rel => { const f = files.get(rel); return f === undefined ? undefined : rel.endsWith('.css') ? text.decode(f) : '' })
  for (const rel of [...files.keys()]) if (rel.startsWith('assets/') && !used.has(rel)) files.delete(rel)
  const fonts = [...files.keys()].filter(rel => rel.startsWith('assets/') && rel.endsWith('.woff2'))
  for (const l of new Set(fonts.map(rel => LICENCE_OF(rel.slice('assets/'.length))))) put(`assets/${l}`, await b.asset(`fonts/${l}`))
  return { files, warnings: warningsOf(wall, bare) }
}
