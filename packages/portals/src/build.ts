/** A wall built as a site, the engine's half (line d, step 5; was the Hub's buildWallSite, admin's server/portal/site.ts).
 *  The engine reads the wall, draws its page and each board's own page, and wears its look, globe, discover line and
 *  arrangement. What it does not have is handed in by whoever builds: the page file made from the Hub's app with its head,
 *  sheets and model (and the instance's own look), the check that no drawn page names a person (the Hub's reads its
 *  people file: the engine never does), and what a members' build seals and a static one trims, last. */
import { createHash } from 'node:crypto'
import type { WallConfig } from './shape.ts'
import type { Folder } from './folder.ts'
import { readText } from './folder.ts'
import type { WallDeps } from './wall.ts'
import { DISK } from './disk.ts'
import { boardPageOf, headOf, ownPicturesOver, picturesLeft, picturesOver, readSite, warningsOf } from './siteCore.ts'
import { drawBoard, drawWall } from './page/draw.ts'
import { GLOBE_PATH, globeScript, loadsGlobe } from './globe.ts'
import { isLook, wearLook } from './look.ts'
import { wearDiscover } from './discover.ts'
import { ARRANGEMENT_FILE, carriesArrangement, publishedArrangement } from './beginFrom.ts'

import type { PageHead } from './siteCore.ts'
export type { PageHead }

/** What the builder hands in: the parts of a site the engine does not make. */
export interface SiteWriter {
  /** Writes site/portal.html into the build's folder with this body and head, the model beside it, the page's title,
   *  and the instance's own look where the wall wears it. */
  page(page: { json: string; head: PageHead; body: string; realm: string }): void
  /** Refuses a drawn page that names somebody; every board's own page goes through it before it is written. */
  check(html: string, file?: string): void
  /** Last: what a members' build seals and a static one trims. */
  finish(): void
}

export interface SiteBuild {
  repo: string; wall: WallConfig; audience: 'public' | 'members'; preview: boolean; writer: SiteWriter
  /** Where the site is built (0.4.1): a folder in memory for a look, which whoever builds writes out; the Hub's skins hand
   *  in one over their disk. The engine writes nothing to disk itself. */
  folder: Folder
  fetch: typeof fetch; reader: WallDeps['reader']; lookup?: WallDeps['lookup']; names?: WallDeps['names']; index?: WallDeps['index']; funding?: WallDeps['funding']
  /** Plain static files (the Hub's `--static`): the one build that copies a dataset's picture in (line e, phase B). */
  static?: boolean
  /** A preview without an index leaves out the boards that read one, and says so (the command; Catalunya 13). */
  leaveUnindexed?: true
  /** The keeper's list of who asked to be left off, applied with or without an index (17 Dec 2026). */ leaveOff?: WallDeps['leaveOff']
  /** The build's day (YYYY-MM-DD): a calendar counts what is coming from it, never the machine's clock (swarm B3). */
  today?: string
}

export { PREVIEW_BYTES_MAX, pictureKind } from './siteCore.ts'

/** The static build's pictures (siteCore.ts), named by the sha256 of their bytes, and put in the build's folder when the
 *  page is. */
export function picturesOf(reader: WallDeps['reader'], guard: { fetch: typeof fetch }) {
  const p = picturesOver(reader, guard, async bytes => createHash('sha256').update(bytes).digest('hex'))
  return {
    picture: p.picture,
    write(folder: Folder) { for (const [path, bytes] of p.files) folder.write(`site/${path}`, bytes) },
    get left() { return p.left },
  }
}

/** Builds the wall's site into its folder and returns what it was told along the way. */
export async function buildSite(b: SiteBuild): Promise<{ warnings: string[]; /** Set where the page is named from its account's ordinary profile (0.4.3). */ namedFrom?: 'ordinary' }> {
  const { repo, wall, audience, writer } = b
  // only the static build has pictures; a reader that cannot read bytes gives none
  const pictures = b.static ? picturesOf(b.reader, { fetch: b.fetch }) : undefined
  // a picture the file names, from the folder (0.4.1): every disk build carries it, static or served
  const own = ownPicturesOver(DISK, repo, async bytes => createHash('sha256').update(bytes).digest('hex'))
  const { model, parts, bare } = await readSite({ repo, wall, audience, preview: b.preview, fetch: b.fetch, reader: b.reader, ...(b.lookup ? { lookup: b.lookup } : {}), ...(b.today ? { today: b.today } : {}), disk: DISK, ownPicture: own.ownPicture, ...(b.leaveOff ? { leaveOff: b.leaveOff } : {}), ...(b.names ? { names: b.names } : {}), ...(b.index ? { index: b.index } : {}), ...(b.funding ? { funding: b.funding } : {}), ...(pictures?.picture ? { picture: pictures.picture } : {}), ...(b.leaveUnindexed ? { leaveUnindexed: true as const } : {}) })
  const json = JSON.stringify(model, null, 2)
  const body = drawWall(model)
  const head = headOf(wall)
  writer.page({ json, head, body, realm: `${wall.copy.title} portal` })
  const { folder } = b
  pictures?.write(folder)
  for (const [path, bytes] of own.files) folder.write(`site/${path}`, bytes)
  if (pictures && pictures.left > 0) bare.push(picturesLeft(wall.file, pictures.left))
  if (loadsGlobe(body)) folder.write(`site/${GLOBE_PATH}`, globeScript())
  if (isLook(wall.theme)) wearLook(folder, wall.theme, wall.mode)
  // Explore (LD-2026-077): a public page says it is a portal, its starter and what it began from; a preview never does
  if (audience === 'public' && !b.preview) folder.write('site/portal.html', wearDiscover(readText(folder, 'site/portal.html'), wall))
  // and carries its arrangement beside it, so another group can begin from the page (Q22): no content, nothing it does not show
  if (audience === 'public' && !b.preview && carriesArrangement(wall)) folder.write(`site/${ARRANGEMENT_FILE}`, publishedArrangement(wall))
  // each board's own page is the page's own file with another body: the same head, sheets and theme, and the same check for names
  for (const p of parts) {
    const drawn = drawBoard({ title: wall.copy.title, part: p, back: `portal.html#${p.at}`, ...(wall.lang !== undefined ? { lang: wall.lang } : {}) })
    const html = boardPageOf(readText(folder, 'site/portal.html'), body, drawn, `${p.title} · ${wall.copy.title}`)
    writer.check(html, p.file); folder.write(`site/${p.file}`, html)
  }
  writer.finish()
  return { warnings: warningsOf(wall, bare), ...(model.namedFrom ? { namedFrom: model.namedFrom } : {}) }
}
