/** A wall built as a site, the engine's half (line d, step 5; was the Hub's buildWallSite, admin's server/portal/site.ts).
 *  The engine reads the wall, draws its page and each board's own page, and wears its look, globe, discover line and
 *  arrangement. What it does not have is handed in by whoever builds: the page file made from the Hub's app with its head,
 *  sheets and model (and the instance's own look), the check that no drawn page names a person (the Hub's reads its
 *  people file: the engine never does), and what a members' build seals and a static one trims, last. */
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { drawsReadGroups, type WallConfig } from './shape.ts'
import { buildParts, buildWall, type WallDeps } from './wall.ts'
import { drawBoard, drawWall } from './page/draw.ts'
import { GLOBE_PATH, globeScript, loadsGlobe } from './globe.ts'
import { isLook, wearLook } from './look.ts'
import { wearDiscover } from './discover.ts'
import { ARRANGEMENT_FILE, carriesArrangement, publishedArrangement } from './beginFrom.ts'

/** The page's head: its skin, its title and its description. */
export interface PageHead { /** The page's language, where its file names one (words.ts). */ lang?: string; skin?: string; title?: string; description?: string }

/** What the builder hands in: the parts of a site the engine does not make. */
export interface SiteWriter {
  /** Writes site/portal.html under the build's folder with this body and head, the model beside it, the page's title,
   *  and the instance's own look where the wall wears it. */
  page(page: { json: string; head: PageHead; body: string; realm: string }): void
  /** Refuses a drawn page that names somebody; every board's own page goes through it before it is written. */
  check(html: string): void
  /** Last: what a members' build seals and a static one trims. */
  finish(): void
}

export interface SiteBuild {
  repo: string; wall: WallConfig; audience: 'public' | 'members'; preview: boolean; out: string; writer: SiteWriter
  fetch: typeof fetch; reader: WallDeps['reader']; names?: WallDeps['names']; index?: WallDeps['index']; funding?: WallDeps['funding']
  /** Plain static files (the Hub's `--static`): the one build that copies a dataset's picture in (line e, phase B). */
  static?: boolean
}

/** A dataset's picture, at most this many bytes (line e, phase B). */
export const PREVIEW_BYTES_MAX = 512 * 1024
const EXT: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif', 'image/avif': 'avif' }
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
 *  and its first bytes say the same one of the five, named by the hash of its bytes. Written when the page is. */
export function picturesOf(reader: WallDeps['reader'], guard: { fetch: typeof fetch }) {
  const asked = new Map<string, Promise<string | undefined>>(), files = new Map<string, Uint8Array>()
  let left = 0
  const keep = async (url: string): Promise<string | undefined> => {
    const got = await reader.bytes!(url, guard, { maxBytes: PREVIEW_BYTES_MAX })
    const said = 'bytes' in got ? got.type?.split(';')[0]!.trim().toLowerCase() : undefined
    if (!('bytes' in got) || said === undefined || !EXT[said] || pictureKind(got.bytes) !== said) { left++; return undefined }
    const path = `previews/${createHash('sha256').update(got.bytes).digest('hex')}.${EXT[said]}`
    files.set(path, got.bytes)
    return path
  }
  return {
    picture: reader.bytes ? (p: { url: string }) => { let at = asked.get(p.url); if (!at) { at = keep(p.url); asked.set(p.url, at) } return at } : undefined,
    write(site: string) { if (files.size) mkdirSync(join(site, 'previews'), { recursive: true }); for (const [path, bytes] of files) writeFileSync(join(site, path), bytes) },
    get left() { return left },
  }
}

const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** Builds the wall's site into `out` and returns what it was told along the way. */
export async function buildSite(b: SiteBuild): Promise<{ warnings: string[] }> {
  const { repo, wall, audience, writer } = b
  if (wall.audience === 'members' && audience === 'public') throw new Error(`${wall.file} is a members portal: it is not built for the public`)
  const bare: string[] = []
  const once = { preview: b.preview, accounts: new Map() }
  // only the static build has pictures; a reader that cannot read bytes gives none
  const pictures = b.static ? picturesOf(b.reader, { fetch: b.fetch }) : undefined
  const reading = { fetch: b.fetch, reader: b.reader, ...(b.names ? { names: b.names } : {}), ...(pictures?.picture ? { picture: pictures.picture } : {}) }
  const model = await buildWall(repo, wall, { ...reading, audience, ...once, empty: h => bare.push(`${wall.file}: "${h}" had nothing to show, and is left out of the page`), say: x => bare.push(`${wall.file}: ${x}`), amounts: (h, n) => bare.push(`${wall.file}: "${h}": ${n === 1 ? '1 note whose title states' : `${n} notes whose title states`} an amount of money ${n === 1 ? 'is' : 'are'} not drawn`), ...(b.index ? { index: b.index } : {}), ...(b.funding ? { funding: b.funding } : {}) })
  const parts = await buildParts(repo, wall, model, { ...reading, audience, ...once, ...(b.index ? { index: b.index } : {}), ...(b.funding ? { funding: b.funding } : {}) })
  const json = JSON.stringify(model, null, 2)
  const body = drawWall(model)
  const head: PageHead = { ...(wall.lang !== undefined ? { lang: wall.lang } : {}), ...(isLook(wall.theme) ? { skin: 'plain' } : wall.theme !== 'instance' ? { skin: wall.theme } : {}), title: wall.copy.title, description: wall.copy.headline }
  writer.page({ json, head, body, realm: `${wall.copy.title} portal` })
  const site = join(b.out, 'site')
  pictures?.write(site)
  if (pictures && pictures.left > 0) bare.push(`${wall.file}: ${pictures.left === 1 ? '1 dataset\'s picture was' : `${pictures.left} datasets' pictures were`} not kept (not read, too big, or not a png, jpeg, webp, gif or avif by both its answer and its bytes): drawn without one`)
  if (loadsGlobe(body)) { mkdirSync(join(site, 'assets'), { recursive: true }); writeFileSync(join(site, GLOBE_PATH), globeScript()) }
  if (isLook(wall.theme)) wearLook(b.out, wall.theme, wall.mode)
  // Explore (LD-2026-077): a public page says it is a portal, its starter and what it began from; a preview never does
  if (audience === 'public' && !b.preview) { const f = join(site, 'portal.html'); writeFileSync(f, wearDiscover(readFileSync(f, 'utf8'), wall)) }
  // and carries its arrangement beside it, so another group can begin from the page (Q22): no content, nothing it does not show
  if (audience === 'public' && !b.preview && carriesArrangement(wall)) writeFileSync(join(site, ARRANGEMENT_FILE), publishedArrangement(wall))
  // each board's own page is the page's own file with another body: the same head, sheets and theme, and the same check for names
  for (const p of parts) {
    const page = readFileSync(join(site, 'portal.html'), 'utf8'), drawn = drawBoard({ title: wall.copy.title, part: p, back: `portal.html#${p.at}`, ...(wall.lang !== undefined ? { lang: wall.lang } : {}) })
    const i = page.indexOf(body), html = `${page.slice(0, i)}${drawn}${page.slice(i + body.length)}`.replace(/<title>[^<]*<\/title>/, () => `<title>${escapeHtml(`${p.title} · ${wall.copy.title}`)}</title>`)
    if (i < 0) throw new Error('the page was not found in what was written')
    writer.check(html); writeFileSync(join(site, p.file), html)
  }
  writer.finish()
  return { warnings: [...bare, ...(drawsReadGroups(wall) && !wall.leaveOff ? [`${wall.file} draws groups that did not ask to be on it, and has no leave_off: the page says no way to be left off, and it cannot be published`] : [])] }
}
