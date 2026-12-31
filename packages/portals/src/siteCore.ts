/** The steps of a wall's site that are text in, text out (0.2.0, item 7): the page's frame and head, the look worn on it,
 *  a board's own page, what a static page uses, the files a server is told, a picture's kind, and the wall read with its
 *  boards. The disk build (build.ts, site.ts, look.ts) and the build in memory (memory.ts) are both made of these, so the
 *  two write the same bytes; a test holds them equal. This module reaches nothing of Node. */
import { cleanPicture } from './pictureClean.ts'
import { INDEX_MADE } from './indexMade.ts'
import { withoutComments } from './css.ts'
export { withoutComments }
import { drawsIndexReads, drawsReadGroups, type WallConfig } from './shape.ts'
import { keptAddress, wellKnownPlace, wellKnownPublication } from './discover.ts'
import { PortalConfigError } from './errors.ts'
import { buildParts, buildWall, type DiskSources, type WallDeps, type WallPart } from './wallCore.ts'
import { isLook, type WallModel } from './model.ts'
// a gallery's photo, at most the Grain photo type's own most (0.4.9)
import { PHOTO_BYTES_MAX } from './sources/photos.ts'
// a book's cover, a png or jpeg of at most the Bookhive book type's own most (0.4.9)
import { COVER_BYTES_MAX } from './sources/books.ts'
const COVER_KINDS = ['image/png', 'image/jpeg']

/** What a server is asked to say of a build's files: never cached nor indexed for members and previews. */
export const HEADERS = {
  members: '/*\n  Cache-Control: no-store\n  X-Robots-Tag: noindex, nofollow\n  Referrer-Policy: no-referrer\n',
  public: '/*\n  Referrer-Policy: no-referrer\n',
}
export const ROBOTS = { members: 'User-agent: *\nDisallow: /\n', public: 'User-agent: *\nAllow: /\n' }

/** Where a public static build keeps its publication's address, when its file keeps one (0.3.0, p7D 16 Dec 2026): what ties
 *  the page to its account's record. Never in a preview or a members' build. */
export const WELL_KNOWN = '.well-known/site.standard.publication'
/** The one `_headers` block that has a server say it as plain text. */
export const WELL_KNOWN_HEADERS = `/${WELL_KNOWN}\n  Content-Type: text/plain; charset=utf-8\n`
/** What a build of this wall writes there, or undefined when it writes nothing: a public file with a publication, no
 *  preview, at an address that is its domain's root (p7D, 16 Dec 2026: standard.site looks at the domain's root). */
export const wellKnownOf = (wall: WallConfig, preview: boolean): string | undefined =>
  wall.audience === 'public' && !preview && wall.publication !== undefined && wall.publish !== undefined && wellKnownPlace(wall.publish.url).root ? wellKnownPublication(wall.publication) : undefined
/** For the same wall at an address with a path: the exact address the record's address must be served at instead, outside
 *  the build, and what it holds; undefined where the file is in the build or there is none to serve. */
export const wellKnownElsewhereOf = (wall: WallConfig, preview: boolean): { at: string; holds: string } | undefined => {
  if (wall.audience !== 'public' || preview || wall.publication === undefined || wall.publish === undefined) return undefined
  const place = wellKnownPlace(wall.publish.url)
  return place.root ? undefined : { at: place.at, holds: wellKnownPublication(wall.publication) }
}

/** The page's head: its skin, its title and its description. */
export interface PageHead { /** The page's language, where its file names one (words.ts). */ lang?: string; skin?: string; title?: string; description?: string }

/** A page's head as a builder writes it. `mark` and `ogImage` are files copied to `assets/mark.svg` and
 *  `assets/og.<ext>`; `noindex`: a preview's `<meta name="robots" content="noindex, nofollow">`, for a static server that
 *  ignores `_headers`. */
export interface SiteHead { /** The page's language, where its file names one: the html element's lang. */ lang?: string; /** The address the page is published at, kept (keptAddress): the one absolute address a page names, for its share picture and og:url (0.3.2). */ url?: string; skin?: string; title?: string; description?: string; mark?: string; ogImage?: string; noindex?: boolean }

const esc = (v: string): string => v.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const escText = (v: string): string => v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** A page's html with its head written: string replacement, values escaped. */
export function writeHead(html: string, head: SiteHead, ogName?: string): string {
  let out = html
  if (head.lang) out = out.replace(/<html\b([^>]*)>/, (_m, attrs: string) => `<html${attrs.replace(/\slang="[^"]*"/g, '')} lang="${esc(head.lang!)}">`)
  if (head.skin) out = out.replace(/<html\b([^>]*)>/, (_m, attrs: string) => `<html${attrs.replace(/\sdata-skin(-lock)?="[^"]*"/g, '')} data-skin="${esc(head.skin!)}" data-skin-lock="">`)
  const tags: string[] = []
  if (head.noindex) tags.push('<meta name="robots" content="noindex, nofollow" />')
  if (head.description) tags.push(`<meta name="description" content="${esc(head.description)}" />`)
  if (head.title) tags.push(`<meta property="og:title" content="${esc(head.title)}" />`)
  if (head.description) tags.push(`<meta property="og:description" content="${esc(head.description)}" />`)
  if (head.title || head.description) tags.push('<meta property="og:type" content="website" />')
  // 0.3.2: a page names its own files from its own folder, so it is drawn at a domain's root and below one alike; the
  // share picture is the one absolute address, from the address it is published at, and left out where none is named
  if (ogName && head.url) tags.push(`<meta property="og:url" content="${esc(head.url)}" />`, `<meta property="og:image" content="${esc(`${head.url}/assets/${ogName}`)}" />`)
  if (head.mark) tags.push('<link rel="icon" type="image/svg+xml" href="assets/mark.svg" />')
  if (head.title) out = /<title>[\s\S]*?<\/title>/.test(out) ? out.replace(/<title>[\s\S]*?<\/title>/, () => `<title>${escText(head.title!)}</title>`) : out.replace('</head>', () => `<title>${escText(head.title!)}</title></head>`)
  if (tags.length > 0) out = out.replace('</head>', () => `${tags.join('\n    ')}\n  </head>`)
  return out
}

/** The page's two sheets, in this order: the page's own (fonts, tokens, reset), then the portal's. */
export const SHEETS = ['page.css', 'portal.css'] as const

/** The frame every page of a wall in a look is drawn into, given each sheet's version (the first ten hex digits of the
 *  sha256 of its text), in the order of SHEETS. */
export function shellOf(versions: readonly string[]): string {
  const links = SHEETS.map((n, i) => `<link rel="stylesheet" href="assets/${n}?v=${versions[i]}" />`).join('\n    ')
  return `<!doctype html>
<html lang="en" dir="ltr">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
    <title>portal</title>
    ${links}
  <link rel="icon" href="data:," />
  </head>
  <body>
    <div id="root"></div>
  </body>
</html>
`
}

/** A sheet as a build writes it beside its fonts (0.3.2): the package's sheets name each font from the root
 *  (`url("/assets/<file>")`, as the Hub's app and its live preview read them); the written sheet names it beside itself
 *  (`url("<file>")`), so a page is drawn at a domain's root and below one alike. Its version is that of these bytes.
 *  `ships`, for the look's sheet: only the @font-face rules of the fonts the page ships are kept (the sheet names every
 *  theme's), so every address a written sheet names is a file beside it, and nothing after the engine changes it. */
export const sheetAsWritten = (css: string, ships?: (font: string) => boolean): string => {
  const out = withoutComments(css).replaceAll('url("/assets/', 'url("')
  return ships ? out.replace(/@font-face\s*\{[^}]*\}\n?/g, rule => [...rule.matchAll(/url\("([^"/:]+)"\)/g)].every(m => ships(m[1]!)) ? rule : '') : out
}

/** The font files a sheet names, served beside it in assets/: from the package's sheet or from a written one. */
export const fontsNamedIn = (css: string): string[] => [...css.matchAll(/url\("(?:\/assets\/)?([^"/:]+)"\)/g)].map(m => m[1]!)

/** The font files one theme of the look's sheet draws with: those of the families its block names. */
export function lookFontsIn(theme: string, css: string): string[] {
  const block = new RegExp(`\\[data-wall="${theme}"\\]\\s*\\{([^}]*)\\}`).exec(css)?.[1] ?? ''
  return [...css.matchAll(/@font-face \{ font-family: "([^"]+)"; src: url\("(?:\/assets\/)?([^"/:]+)"\)/g)].filter(m => block.includes(`"${m[1]}"`)).map(m => m[2]!)
}

/** The page with the look worn: its theme and half on the html element, the look's sheet named by its version. */
export const wearLookOn = (html: string, theme: string, mode: 'light' | 'dark' | undefined, version: string): string =>
  html.replace(/<html\b([^>]*)>/, (_m, a: string) => `<html${a} data-wall="${theme}"${mode ? ` data-mode="${mode}"` : ''}>`).replace('</head>', () => `<link rel="stylesheet" href="assets/wall.css?v=${version}" />\n  </head>`)

/** Where a page names the globe's script, the one script a wall may load (globe.ts). */
export const GLOBE_PATH = 'assets/wall-globe.js'
/** Whether a drawn page loads it. */
export const loadsGlobe = (html: string): boolean => html.includes(`<script src="${GLOBE_PATH}"`)

/** The licence each font the engine ships is under, by the font's file: every one is OFL, and its text goes beside it. */
export const LICENCE_OF = (font: string): string =>
  font.startsWith('fraunces-') ? 'OFL-Fraunces.txt' : font.startsWith('geist-mono-') ? 'OFL-Geist.txt' : font.startsWith('wall-allo') ? 'OFL-Allo.txt' : font.startsWith('wall-plex-') ? 'OFL-PlexMono.txt' : `no licence is known for ${font}`

/** What a page uses under assets/: its stylesheets, what they and the page name (fonts, images) and its script, followed
 *  until nothing new is found. `text` answers a file's text, or undefined where the site has none. */
export function usedIn(page: string, text: (rel: string) => string | undefined): Set<string> {
  const used = new Set<string>()
  // a page's refs are from the site's top; a sheet's from its own folder, assets/ (0.3.2: its fonts beside it)
  const todo: { t: string; at: string }[] = [{ t: page, at: '' }]
  const asset = (ref: string, at: string) => {
    const r = ref.trim(), m = /^\/?(assets\/[^?#"')\s]+)/.exec(r)
    if (m) return m[1]!
    return at !== '' && /^[^/?#"')\s:]+$/.test(r) ? `${at}${r}` : null
  }
  while (todo.length) {
    const { t, at } = todo.pop()!
    const refs = [...t.matchAll(/<link\b[^>]*rel="stylesheet"[^>]*href="([^"]+)"/g), ...t.matchAll(/<link\b[^>]*href="([^"]+)"[^>]*rel="stylesheet"/g), ...t.matchAll(/<img\b[^>]*src="([^"]+)"/g), ...t.matchAll(/<script\b[^>]*src="([^"]+)"/g), ...t.matchAll(/url\(\s*['"]?([^'")]+)['"]?\s*\)/g)].map(m => m[1]!)
    for (const ref of refs) {
      const rel = asset(ref, at)
      if (!rel || used.has(rel)) continue
      const body = text(rel)
      if (body === undefined) continue
      used.add(rel)
      if (rel.endsWith('.css')) todo.push({ t: body, at: rel.slice(0, rel.lastIndexOf('/') + 1) })
    }
  }
  return used
}

/** A board's own page: the page's own file with another body, the same head and sheets, and its own title. */
export function boardPageOf(page: string, body: string, drawn: string, title: string): string {
  const i = page.indexOf(body)
  if (i < 0) throw new Error('the page was not found in what was written')
  return `${page.slice(0, i)}${drawn}${page.slice(i + body.length)}`.replace(/<title>[^<]*<\/title>/, () => `<title>${escapeHtml(title)}</title>`)
}

/** A page's head from its wall: its language, its skin (a look's page wears the plain one), its title and its line. */
export const headOf = (wall: WallConfig): PageHead => ({ ...(wall.lang !== undefined ? { lang: wall.lang } : {}), ...(isLook(wall.theme) ? { skin: 'plain' } : wall.theme !== 'instance' ? { skin: wall.theme } : {}), title: wall.copy.title, description: wall.copy.headline })
/** The site head a page head becomes. */
export const siteHeadOf = (h: PageHead): SiteHead => ({ ...(h.lang !== undefined ? { lang: h.lang } : {}), ...(h.skin !== undefined ? { skin: h.skin } : {}), ...(h.title !== undefined ? { title: h.title } : {}), ...(h.description !== undefined ? { description: h.description } : {}) })

/** A dataset's picture, at most this many bytes (line e, phase B). */
export const PREVIEW_BYTES_MAX = 512 * 1024
export const EXT: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif', 'image/avif': 'avif' }
const ascii = (b: Uint8Array, at: number, s: string) => s.split('').every((c, i) => b[at + i] === c.charCodeAt(0))
/** What a picture's first bytes say it is, of the five a page draws; nothing else, svg never. */
export function pictureKind(b: Uint8Array): string | undefined {
  if ([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((x, i) => b[i] === x)) return 'image/png'
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg'
  if (ascii(b, 0, 'GIF87a') || ascii(b, 0, 'GIF89a')) return 'image/gif'
  if (ascii(b, 0, 'RIFF') && ascii(b, 8, 'WEBP')) return 'image/webp'
  if (ascii(b, 4, 'ftyp') && (ascii(b, 8, 'avif') || ascii(b, 8, 'avis'))) return 'image/avif'
  return undefined
}

/** The static build's pictures: each asked once, through the account reader's guard, kept only where the answer's type
 *  and its first bytes say the same one of the five, named by the hash of its bytes (`hash`: sha256, as hex). */
export function picturesOver(reader: WallDeps['reader'], guard: { fetch: typeof fetch }, hash: (bytes: Uint8Array) => Promise<string>) {
  const asked = new Map<string, Promise<string | undefined>>(), files = new Map<string, Uint8Array>()
  let left = 0
  // a post's picture (a News board's, 0.4.8) is counted by its board, which says it with the post's other counts
  // a gallery's photo (a Photos board's, 0.4.9) too, at most what its record says it weighs and never past PHOTO_BYTES_MAX,
  // and its read stopped with the board's minute (`signal`)
  const keep = async (url: string, counted: boolean, maxBytes = PREVIEW_BYTES_MAX, signal?: AbortSignal, as?: string): Promise<string | undefined> => {
    const got = await reader.bytes!(url, signal ? { ...guard, signal } : guard, { maxBytes, ...(signal ? { signal } : {}) })
    const said = 'bytes' in got ? got.type?.split(';')[0]!.trim().toLowerCase() : undefined
    if (!('bytes' in got) || said === undefined || !EXT[said] || pictureKind(got.bytes) !== said || (as !== undefined && said !== as)) { if (counted) left++; return undefined }
    // S3 (0.4.8): written only with its metadata removed (EXIF, GPS, XMP, comments, thumbnails); one that cannot be cleaned
    // is not kept, and is counted as one not kept
    const stripped = cleanPicture(got.bytes, said)
    if (!stripped) { if (counted) left++; return undefined }
    const path = `previews/${await hash(stripped)}.${EXT[said]}`
    files.set(path, stripped)
    return path
  }
  return {
    // `signal`: the board's minute (S3 for News, and Photos), for the read it starts; a picture another board already asked
    // for is that one's
    // a book's cover (a Books board's, 0.4.9): at most what its record says and never past COVER_BYTES_MAX, a png or jpeg,
    // and kept only where it is what its record says (`mimeType`)
    picture: reader.bytes ? (p: { url: string; mimeType?: string; of?: 'post' | 'photo' | 'cover'; maxBytes?: number; signal?: AbortSignal }) => {
      const cover = p.of === 'cover'
      if (cover && !COVER_KINDS.includes(p.mimeType ?? '')) return Promise.resolve(undefined)
      const top = cover ? COVER_BYTES_MAX : PHOTO_BYTES_MAX
      const max = p.of === 'photo' || cover ? Math.min(p.maxBytes ?? top, top) : PREVIEW_BYTES_MAX, key = p.of === 'photo' ? `${p.url} ${max}` : cover ? `${p.url} ${max} ${p.mimeType}` : p.url
      let at = asked.get(key); if (!at) { at = keep(p.url, p.of === undefined, max, p.signal, cover ? p.mimeType : undefined); asked.set(key, at) } return at
    } : undefined,
    files,
    get left() { return left },
  }
}
/** The pictures a portal file names (a written item's `image`), for a build that writes files (0.4.1, step 6.2): each read
 *  once from the folder, kept only where it stays inside it, is at most PREVIEW_BYTES_MAX and its first bytes say one of the
 *  five (never svg), cleaned of its metadata as every picture a build copies is (P2, 0.4.8) and named by the hash of the
 *  cleaned bytes. One whose kind the cleaner cannot take apart answers nothing: its item is drawn with its caption, and the
 *  build says so (wallCore). Anything else stops the build at the file's line. */
export function ownPicturesOver(disk: Pick<DiskSources, 'readFile'>, repo: string, hash: (bytes: Uint8Array) => Promise<string>) {
  const files = new Map<string, Uint8Array>(), asked = new Map<string, Promise<string | undefined>>()
  // a refusal names the file's place, never the picture's path: a path may hold a name (swarm B4)
  const keep = async (rel: string, at: string): Promise<string | undefined> => {
    const got = disk.readFile(repo, rel)
    if (got === 'outside') throw new PortalConfigError(`${at} leads out of the folder: a picture is read from inside it`)
    if (got === undefined) throw new PortalConfigError(`${at} cannot be read: a picture the page draws is carried into the build, so it must be there`)
    if (got.length > PREVIEW_BYTES_MAX) throw new PortalConfigError(`${at} is more than ${PREVIEW_BYTES_MAX / 1024} KB: a picture is carried into the build at most that`)
    const kind = pictureKind(got)
    if (kind === undefined) throw new PortalConfigError(`${at} is not a png, jpeg, webp, gif or avif by its first bytes (never an svg)`)
    const stripped = cleanPicture(got, kind)
    if (!stripped) return undefined
    const path = `previews/${await hash(stripped)}.${EXT[kind]}`
    files.set(path, stripped)
    return path
  }
  return {
    ownPicture: (rel: string, at: string) => { let p = asked.get(rel); if (!p) { p = keep(rel, at); asked.set(rel, p) } return p },
    files,
  }
}
/** The line said where pictures were not kept. */
export const picturesLeft = (file: string, n: number): string => `${file}: ${n === 1 ? '1 dataset\'s picture was' : `${n} datasets' pictures were`} not kept (not read, too big, or not a png, jpeg, webp, gif or avif by both its answer and its bytes): drawn without one`

/** What a site is read with: what the wall reads through, and what it is built for. */
export interface Reading {
  repo: string; wall: WallConfig; audience: 'public' | 'members'; preview: boolean
  fetch: typeof fetch; reader: WallDeps['reader']; /** A host's addresses, for the guarded reads (0.4.1). */ lookup?: WallDeps['lookup']; names?: WallDeps['names']; index?: WallDeps['index']; funding?: WallDeps['funding']
  /** Items to leave out for being drawn beside another (0.4.0, side by side): the in-memory build's. */
  apart?: WallDeps['apart']; apartLeft?: WallDeps['apartLeft']
  disk?: DiskSources; picture?: WallDeps['picture']
  /** A preview without an index leaves out the boards that read one (Catalunya 13): the command's and the in-memory build's. */
  leaveUnindexed?: true
  /** The keeper's list of who asked to be left off, as given: applied with or without an index (17 Dec 2026). */
  leaveOff?: WallDeps['leaveOff']
  /** A picture the portal file names, carried into the build (0.4.1): the builds that write files hand it. */
  ownPicture?: WallDeps['ownPicture']
  /** The build's day (YYYY-MM-DD), from which a calendar counts what is coming (0.4.1). */
  today?: string
  /** A public build of a page that draws groups with no leave_off is refused, a preview built (0.4.1, H): the command's
   *  and the browser's builds, which a group hosts itself. The Hub warns, and refuses at its publishing. */
  refuseUnpublishable?: true
}

/** The wall read, with each board's own page, and what was said along the way. */
/** What a page is refused for on its file alone: a members' portal built for the public, and a page with no way to be left
 *  off (0.4.1, H). readSite asks it first; the in-memory build (the command's and the browser's) asks it before it opens an
 *  index, so for those nothing is read, fetched or opened first (swarm G1, ruled 17 Dec 2026). The Hub is not in that
 *  promise: its caller opens its index and reads kms.yaml before, and its build does not ask the no-leave_off refusal, it
 *  refuses that at publish (swarm H1, ruled). */
export function refuseOnItsFile(wall: WallConfig, o: { audience: 'public' | 'members'; preview?: boolean | undefined; refuseUnpublishable?: boolean | undefined; indexGiven: boolean }): void {
  if (wall.audience === 'members' && o.audience === 'public') throw new Error(`${wall.file} is a members portal: it is not built for the public`)
  // a page that draws groups that did not ask to be on it, with no way to be left off, is built as a preview only (0.4.1, H):
  // refused on its file alone, before anything is read or fetched (F1 on H, ruled 17 Dec 2026); when it also reads an
  // index this build was not given, the one sentence says both, so nobody mends one and meets the other on the next run
  if (o.refuseUnpublishable && o.audience === 'public' && !o.preview && drawsReadGroups(wall) && !wall.leaveOff) {
    const noIndex = drawsIndexReads(wall) && !o.indexGiven
    throw new PortalConfigError(`${wall.file} draws groups that did not ask to be on it, and has no leave_off: the page says no way to be left off, so it is not built for the public${noIndex ? `; and it reads the network's index, which this build was not given (--index; ${INDEX_MADE})` : ''}: give leave_off in the file${noIndex ? ' and the index' : ''}, or build a preview (--preview)`)
  }
}

export async function readSite(r: Reading): Promise<{ model: WallModel; parts: WallPart[]; bare: string[] }> {
  const { repo, wall, audience } = r
  refuseOnItsFile(wall, { audience, preview: r.preview, refuseUnpublishable: r.refuseUnpublishable, indexGiven: r.index !== undefined })
  const bare: string[] = []
  const once = { preview: r.preview, accounts: new Map(), ...(r.leaveUnindexed ? { leaveUnindexed: true as const } : {}), ...(r.today ? { today: r.today } : {}) }
  const reading = { fetch: r.fetch, reader: r.reader, ...(r.leaveOff ? { leaveOff: r.leaveOff } : {}), ...(r.lookup ? { lookup: r.lookup } : {}), ...(r.apart ? { apart: r.apart } : {}), ...(r.apartLeft ? { apartLeft: r.apartLeft } : {}), ...(r.names ? { names: r.names } : {}), ...(r.ownPicture ? { ownPicture: r.ownPicture } : {}), ...(r.picture ? { picture: r.picture } : {}), ...(r.disk ? { disk: r.disk } : {}) }
  const model = await buildWall(repo, wall, { ...reading, audience, ...once, empty: h => bare.push(`${wall.file}: ${h} had nothing to show, and is left out of the page`), say: x => bare.push(`${wall.file}: ${x}`), amounts: (h, n) => bare.push(`${wall.file}: ${h}: ${n === 1 ? '1 note whose title states' : `${n} notes whose title states`} an amount of money ${n === 1 ? 'is' : 'are'} not drawn`), ...(r.index ? { index: r.index } : {}), ...(r.funding ? { funding: r.funding } : {}) })
  const parts = await buildParts(repo, wall, model, { ...reading, audience, ...once, ...(r.index ? { index: r.index } : {}), ...(r.funding ? { funding: r.funding } : {}) })
  // a library's own titles lead to its published files; under the page's own address those are files this build does not write
  // (0.5.0, said and not yet mended: a page with its own look has a page for every item)
  const under = wall.publish ? `${keptAddress(wall.publish.url)}/` : undefined
  const dead = under === undefined ? 0 : new Set([...model.boards, ...parts.map(p => p.board)].flatMap(x => [...x.items, ...(x.find ?? [])]).flatMap(i => i.href?.startsWith(under) && ownFileAt.test(i.href.slice(under.length)) ? [i.href] : [])).size
  if (dead > 0) bare.push(`${wall.file}: ${dead === 1 ? '1 title' : `${dead.toLocaleString('en-GB')} titles`} of the library's own ${dead === 1 ? 'leads to a file' : 'lead to files'} under the page's own address (api/) that this build does not write: serve the library's published files there too, or ${dead === 1 ? 'it leads' : 'they lead'} nowhere`)
  return { model, parts, bare }
}
/** Where a library publishes one entry as a file, from its own address. */
const ownFileAt = /^api\/[a-z-]+\/[^/]+\.json$/

/** What a build says last, after what was said along the way. */
export const warningsOf = (wall: WallConfig, bare: string[]): string[] =>
  [...bare, ...(drawsReadGroups(wall) && !wall.leaveOff ? [`${wall.file} draws groups that did not ask to be on it, and has no leave_off: the page says no way to be left off, and it cannot be published`] : [])]
