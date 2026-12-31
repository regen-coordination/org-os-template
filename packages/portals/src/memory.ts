/** A wall's static page made in memory (0.2.0, item 7): the files `portals build` writes, as bytes in a map, from the same
 *  steps (siteCore.ts), so a browser makes what the command makes. What is not code (the stylesheets, the globe, the
 *  fonts and their licences) is asked of `asset`, by its path under the package's assets/: a website takes those through
 *  the exports. Versions and pictures' names are sha256 by Web Crypto. This module reaches nothing of Node. */
import { drawBoard, drawWall } from './page/draw.ts'
import { isLook } from './model.ts'
import { PortalConfigError } from './errors.ts'
import { apartKey, stringsOf, writtenSourcesOf, type WallDeps, type WallPart } from './wallCore.ts'
import { isNoteItem, recordAddressOf } from './membrane.ts'
import type { WallModel } from './model.ts'
import { wearDiscover } from './discover.ts'
import { buildOwn } from './ownLook.ts'
import { OWN_THEME } from './shape.ts'
import { ARRANGEMENT_FILE, carriesArrangement, publishedArrangement } from './arrangement.ts'
import { boardPageOf, refuseOnItsFile, ownPicturesOver, fontsNamedIn, GLOBE_PATH, headOf, HEADERS, LICENCE_OF, loadsGlobe, lookFontsIn, picturesLeft, picturesOver, readSite, ROBOTS, SHEETS, sheetAsWritten, shellOf, WELL_KNOWN, WELL_KNOWN_HEADERS, wellKnownOf, siteHeadOf, usedIn, warningsOf, wearLookOn, writeHead, type Reading } from './siteCore.ts'

export interface MemoryBuild extends Omit<Reading, 'audience' | 'picture' | 'repo' | 'index'> {
  /** The index, opened by the build with its own leave-off list, once: a caller hands the list once and cannot hand an
   *  index opened with another (0.4.1, the one thing left). */
  openIndex?: (o: { leaveOff?: WallDeps['leaveOff'] }) => NonNullable<WallDeps['index']>
  /** The folder the wall's own files are read from, where `disk` is handed in; none in a browser. */
  repo?: string
  /** A file of the package's assets/, by its path there: 'page.css', 'wall.css', 'wall-globe.js', 'fonts/<file>'. */
  asset: (path: string) => Promise<Uint8Array>
  /** Refuses a drawn page that names somebody, by throwing: every page goes through it before it is kept. */
  check?: (html: string, file?: string) => void
  /** The one matcher over the same list (nameRules.ts finderOf): with it, a page refused for two items drawn side by side
   *  is drawn again without the later (0.4.0, GATE.md 3c). Without it, the refusal stands. */
  finder?: NameFinder
  /** A build for a path under a host (0.4.5, item b): no `_headers` and no `robots.txt`, which a server reads only at a
   *  domain's root, and the page as `index.html` alone, with no copy as `portal.html`; a board's own page leads back to it.
   *  Never with the publication's file, which is kept at a domain's root (the command refuses the two together). */
  underPath?: boolean
}

/** The one matcher, as side by side asks it (the show rule's NameFinder): whether a text hits, and where. */
export type NameFinder = ((text: string | undefined) => boolean) & { spans: (text: string) => [number, number][] }

/** A page refused while it was drawn, with what it was drawn from: side by side reads it. */
class Refused {
  readonly cause: unknown; readonly html: string; readonly model: WallModel; readonly parts: WallPart[]
  constructor(cause: unknown, html: string, model: WallModel, parts: WallPart[]) { this.cause = cause; this.html = html; this.model = model; this.parts = parts }
}

const fold = (t: string): string[] => t.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean)
const endsWith = (w: string[], end: string[]) => w.length >= end.length && end.every((x, k) => w[w.length - end.length + k] === x)
const startsWith = (w: string[], start: string[]) => w.length >= start.length && start.every((x, k) => w[k] === x)

/** Side by side (GATE.md 3c, condition B): of a refused page, every pair of items, each passing the item rule, whose strings
 *  joined by a space make a hit the page holds; the later of each pair is returned, by its apartKey. Items are those read
 *  of words people wrote (notes and records): a group's own words are its file's, and a page naming somebody there is
 *  refused as before. */
function besideIn(r: Refused, finder: NameFinder): Set<string> {
  const text = r.html.replace(/<[^>]*>/g, ' ')
  const items = [...r.model.boards, ...r.parts.map(p => p.board)].flatMap(b => b.items).filter(i => isNoteItem(i) || recordAddressOf(i) !== undefined)
  const strings = new Map(items.map(i => [i, stringsOf(i).filter(t => t.trim() !== '')] as const))
  const later = new Set<string>()
  for (const [a, z] of finder.spans(text)) {
    const words = fold(text.slice(a, z))
    for (let k = 1; k < words.length; k++) {
      const head = words.slice(0, k), tail = words.slice(k)
      for (const [x, xs] of strings) for (const sx of xs) {
        if (!endsWith(fold(sx), head) || finder(sx)) continue
        for (const [y, ys] of strings) if (y !== x) for (const sy of ys) {
          if (startsWith(fold(sy), tail) && !finder(sy) && finder(`${sx} ${sy}`)) later.add(apartKey(y))
        }
      }
    }
  }
  return later
}

const utf8 = new TextEncoder(), text = new TextDecoder()
const hex = (b: ArrayBuffer): string => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('')
/** The sha256 of bytes, as hex, by Web Crypto: the page's and a browser's own. */
export const sha256 = async (bytes: Uint8Array): Promise<string> => hex(await globalThis.crypto.subtle.digest('SHA-256', bytes as Uint8Array<ArrayBuffer>))
/** A sheet's version: the first ten hex digits of the sha256 of its text, as the disk build names it. */
const versionOf = async (t: string): Promise<string> => (await sha256(utf8.encode(t))).slice(0, 10)

/** The public page of a wall in one of the six looks, as `portals build` writes it under site/: each file's path there and
 *  its bytes; and what the build said along the way. */
/** What the in-memory build refuses on its file alone, before anything is read, fetched or opened, the index too (swarm G1,
 *  ruled 17 Dec 2026): a Hub skin, a page of words people wrote with no page check, a members' portal, a page with no way
 *  to be left off. */
function refuseOnItsFileInMemory(b: MemoryBuild): void {
  const { wall } = b
  if (!isLook(wall.theme) && wall.theme !== OWN_THEME) throw new Error(`${wall.file} wears the ${wall.theme} theme, which is the Hub's own: a page is made here only in one of the six looks`)
  // a page of words somebody wrote is checked as a whole before it is kept: no silent empty check (p7D, 16 Dec 2026)
  const written = writtenSourcesOf(wall, { preview: b.preview === true })
  // without a names list the core refuses first, in its own sentence, before anything is read
  if (b.check === undefined && b.names !== undefined && written.length > 0) throw new PortalConfigError(`${wall.file}: a board here draws notes or records people wrote (${written.join(', ')}), and this build was given no page check to read the page against the names list: nothing is read`)
  refuseOnItsFile(wall, { audience: 'public', preview: b.preview, refuseUnpublishable: true, indexGiven: b.openIndex !== undefined })
}

export async function buildInMemory(b: MemoryBuild): Promise<{ files: Map<string, Uint8Array>; warnings: string[]; shipped: Set<string>; apart: number }> {
  const apart = new Set<string>()
  refuseOnItsFileInMemory(b)
  // a page with its own look (0.5.0) is another drawing: nothing of the six looks' steps below is asked for it
  if (b.wall.theme === OWN_THEME) return buildOwn(b, versionOf)
  const { openIndex, ...rest } = b, index = openIndex?.(b.leaveOff ? { leaveOff: b.leaveOff } : {})
  const once: Omit<MemoryBuild, 'openIndex'> & Pick<Reading, 'index'> = { ...rest, ...(index ? { index } : {}) }
  for (let round = 0; ; round++) {
    const left = new Set<string>()
    try { return { ...(await buildOnce(once, apart, left)), apart: left.size } } catch (e) {
      if (!(e instanceof Refused)) throw e
      const later = b.finder ? [...besideIn(e, b.finder)].filter(k => !apart.has(k)) : []
      if (later.length === 0) throw e.cause
      if (round === 3) throw new Error('a page is still refused after three rounds of leaving out items drawn side by side: a fault of the side-by-side rule, not of the file. Nothing is written')
      for (const k of later) apart.add(k)
    }
  }
}

async function buildOnce(b: Omit<MemoryBuild, 'openIndex'> & Pick<Reading, 'index'>, apart: ReadonlySet<string>, left: Set<string>): Promise<{ files: Map<string, Uint8Array>; warnings: string[]; shipped: Set<string> }> {
  const { wall } = b
  const check = b.check ?? (() => {})
  const files = new Map<string, Uint8Array>(), shipped = new Set<string>()
  const put = (path: string, data: string | Uint8Array) => { files.set(path, typeof data === 'string' ? utf8.encode(data) : data) }
  // what the package ships, as this build writes it: the gate does not read a file whose bytes hash to one of these (0.4.0, A)
  const ship = async (path: string, data: string | Uint8Array) => { const bytes = typeof data === 'string' ? utf8.encode(data) : data; shipped.add(await sha256(bytes)); files.set(path, bytes) }
  const pictures = picturesOver(b.reader, { fetch: b.fetch }, sha256)
  // a picture the file names, where the build reads a folder (the command's); a browser's reads none, and draws the caption
  const own = b.disk && b.repo !== undefined ? ownPicturesOver(b.disk, b.repo, sha256) : undefined
  const { model, parts, bare } = await readSite({ ...b, repo: b.repo ?? '', audience: 'public', leaveUnindexed: true, refuseUnpublishable: true, ...(apart.size > 0 ? { apart, apartLeft: left } : {}), ...(pictures.picture ? { picture: pictures.picture } : {}), ...(own ? { ownPicture: own.ownPicture } : {}) })
  const checked = (html: string, file: string) => { try { check(html, file) } catch (e) { throw new Refused(e, html, model, parts) } }
  const body = drawWall(model)
  // the page in its frame, its head written, checked before anything of it is kept
  const sheets = await Promise.all(SHEETS.map(async n => sheetAsWritten(text.decode(await b.asset(n)))))
  const html = writeHead(shellOf(await Promise.all(sheets.map(versionOf))), { ...siteHeadOf(headOf(wall)), ...(b.preview ? { noindex: true } : {}) }).replace('<div id="root"></div>', () => `<div id="root">${body}</div>`)
  const entry = b.underPath ? 'index.html' : 'portal.html'
  checked(html, entry)
  const kept = b.preview ? 'members' : 'public'
  for (const [i, n] of SHEETS.entries()) await ship(`assets/${n}`, sheets[i]!)
  for (const f of fontsNamedIn(sheets[0]!)) await ship(`assets/${f}`, await b.asset(`fonts/${f}`))
  const wellKnown = wellKnownOf(wall, b.preview)
  if (b.underPath && wellKnown !== undefined) throw new Error(`${wall.file}: its publication's file is kept at a domain's root, which a build for a path under a host does not write`)
  if (!b.underPath) {
    put('_headers', wellKnown !== undefined ? `${HEADERS[kept]}${WELL_KNOWN_HEADERS}` : HEADERS[kept])
    if (wellKnown !== undefined) put(WELL_KNOWN, wellKnown)
    put('robots.txt', ROBOTS[kept])
  }
  for (const [path, bytes] of pictures.files) put(path, bytes)
  for (const [path, bytes] of own?.files ?? []) put(path, bytes)
  if (pictures.left > 0) bare.push(picturesLeft(wall.file, pictures.left))
  if (loadsGlobe(body)) await ship(GLOBE_PATH, await b.asset('wall-globe.js'))
  // the look: its sheet, the theme's fonts, and the page named with both
  const raw = text.decode(await b.asset('wall.css')), ships = new Set(lookFontsIn(wall.theme, raw)), css = sheetAsWritten(raw, f => ships.has(f))
  await ship('assets/wall.css', css)
  for (const f of lookFontsIn(wall.theme, css)) await ship(`assets/${f}`, await b.asset(`fonts/${f}`))
  let page = wearLookOn(html, wall.theme, wall.mode, await versionOf(css))
  // Explore (LD-2026-077) and the arrangement (Q22): a public page only, never a preview
  if (!b.preview) page = wearDiscover(page, wall)
  if (!b.preview && carriesArrangement(wall)) put(ARRANGEMENT_FILE, publishedArrangement(wall))
  if (!b.underPath) put('portal.html', page)
  for (const p of parts) {
    const drawn = drawBoard({ title: wall.copy.title, part: p, back: `${entry}#${p.at}`, ...(wall.lang !== undefined ? { lang: wall.lang } : {}) })
    const one = boardPageOf(page, body, drawn, `${p.title} · ${wall.copy.title}`)
    checked(one, p.file); put(p.file, one)
  }
  // static: the page is the index too, only what it uses stays under assets/, and each kept font's licence goes beside it
  put('index.html', page)
  const used = usedIn(page, rel => { const f = files.get(rel); return f === undefined ? undefined : rel.endsWith('.css') ? text.decode(f) : '' })
  for (const rel of [...files.keys()]) if (rel.startsWith('assets/') && !used.has(rel)) files.delete(rel)
  const fonts = [...files.keys()].filter(rel => rel.startsWith('assets/') && rel.endsWith('.woff2'))
  for (const l of new Set(fonts.map(rel => LICENCE_OF(rel.slice('assets/'.length))))) await ship(`assets/${l}`, await b.asset(`fonts/${l}`))
  return { files, warnings: warningsOf(wall, bare), shipped }
}
