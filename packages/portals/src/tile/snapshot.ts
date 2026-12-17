/** A page shared as a Web Tile, the dry run (line e2, phase A, 16 Dec 2026): a page's static build packed as one
 *  `ing.dasl.masl` record, written to an empty folder of its own and checked. Nothing is uploaded, and no record is
 *  written to any account or host: publishing a tile is the group's act, and later (LD-2026-078).
 *
 *  Read at dasl.ing: MASL (last updated 2026-11-20) and Web Tiles (2026-11-24, its appendix "Tiles Lexicon"). A tile is
 *  a MASL document in bundle mode: a `name`, and `resources`, a map from a path that starts with `/` to the resource's
 *  source and HTTP headers, with an entry at `/`, the page a context opens (a context never guesses one, so the page's
 *  own file is named). On AT each source is a blob (its CID as `ref`, its `size` in bytes, a `mimeType`; the spec
 *  recommends `application/octet-stream`), and the record is `{ cid, tile, createdAt }`, where `cid` is the DRISL CID of
 *  the tile as AT writes the record. A context computes that CID itself and never takes the field's word for it, so the
 *  check here does the same. A tile has no directories: each file is at its own path, as the build's pages link them.
 *
 *  Held to by the dry run: a file is read only from inside the build (a link to elsewhere is refused, never followed);
 *  a file whose path has a part that starts with a dot is left out and said; a file of a kind not below is refused, as
 *  is a path a tile cannot hold as written. A tile runs sealed: what it hands a reader reaches its author except in
 *  Chromium, where containment is complete (Web Tiles: execution contexts). */
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, sep } from 'node:path'
import { drislCid, parseCid, rawCid } from './drisl.ts'

export const TILE_TYPE = 'ing.dasl.masl'
export interface BlobRef { $type: 'blob'; ref: { $link: string }; mimeType: string; size: number }
export interface TileResource { src: BlobRef; 'content-type': string }
export interface TileManifest { name: string; description?: string; resources: Record<string, TileResource>; prev?: { $link: string } }
export interface TileRecord { $type: typeof TILE_TYPE; cid: string; tile: TileManifest; createdAt: string }
/** What the tile says of itself, handed in: its name and line are the page's own words, never written here. `prev`: the
 *  DRISL CID of the tile this one replaces, when it is published again under the same record key. */
export interface TileAbout { name: string; description?: string; prev?: string }
export interface SnapshotOptions { entry: string; about: TileAbout; createdAt: string }
export interface Snapshot { record: TileRecord; blobs: Map<string, Uint8Array>; left: string[]; /** Each file as it was read, by its path in the build: the one read a tile is made of (0.4.1). */ files: Map<string, Uint8Array> }

/** The kinds of file a tile carries from a build, by the end of its name: the content-type each is served with. */
const TYPES: Record<string, string> = {
  html: 'text/html; charset=utf-8', css: 'text/css; charset=utf-8', js: 'text/javascript; charset=utf-8', mjs: 'text/javascript; charset=utf-8',
  json: 'application/json', txt: 'text/plain; charset=utf-8', webmanifest: 'application/manifest+json',
  svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', avif: 'image/avif', ico: 'image/x-icon',
  woff2: 'font/woff2', woff: 'font/woff', ttf: 'font/ttf', otf: 'font/otf',
}
const BLOB_TYPE = 'application/octet-stream'
/** The lexicon's limits on a tile's name and description, in characters as a reader counts them and in bytes. */
const NAME = { graphemes: 100, bytes: 1000 }, DESCRIPTION = { graphemes: 300, bytes: 3000 }
const SEGMENT = /^[A-Za-z0-9_~-][A-Za-z0-9._~-]*$/
const DATETIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const graphemes = (s: string) => [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(s)].length
const fits = (s: unknown, max: { graphemes: number; bytes: number }) => typeof s === 'string' && s.trim() !== '' && graphemes(s) <= max.graphemes && Buffer.byteLength(s) <= max.bytes
const isDatetime = (v: unknown) => typeof v === 'string' && DATETIME.test(v) && !Number.isNaN(Date.parse(v))
const typeOf = (path: string) => { const dot = path.lastIndexOf('.'); return dot > path.lastIndexOf('/') ? TYPES[path.slice(dot + 1).toLowerCase()] : undefined }

/** Every file of a build, by its path inside it, the paths in order; and what is left out, said. */
function readBuild(dir: string): { files: { path: string; bytes: Uint8Array }[]; left: string[] } {
  const files: { path: string; bytes: Uint8Array }[] = [], left: string[] = []
  const walk = (rel: string) => {
    for (const e of readdirSync(join(dir, rel), { withFileTypes: true })) {
      const path = rel ? `${rel}/${e.name}` : e.name
      // a dot file is not served, and _headers is what a server is told, not a file of the site: both left out, and said
      if (e.name.startsWith('.') || path === '_headers') { left.push(path); continue }
      const stat = lstatSync(join(dir, path))
      if (stat.isSymbolicLink()) throw new Error(`${path}: a link to elsewhere; a tile carries only the build's own files`)
      if (stat.isDirectory()) { walk(path); continue }
      if (!stat.isFile()) throw new Error(`${path}: not a file`)
      if (!path.split('/').every(s => SEGMENT.test(s))) throw new Error(`${path}: a tile holds a path of letters, digits and . _ ~ - only`)
      if (!typeOf(path)) throw new Error(`${path}: no kind of file a tile carries`)
      files.push({ path, bytes: new Uint8Array(readFileSync(join(dir, path))) })
    }
  }
  walk('')
  return { files: files.sort((a, b) => (a.path < b.path ? -1 : 1)), left: left.sort() }
}

const blob = (cid: string, size: number): BlobRef => ({ $type: 'blob', ref: { $link: cid }, mimeType: BLOB_TYPE, size })

/** The build in `dir` as a tile, read and not written: the record, the bytes of each blob by its CID, and what was left. */
export function snapshotOf(dir: string, o: SnapshotOptions): Snapshot {
  const { name, description, prev } = o.about
  if (!fits(name, NAME)) throw new Error(`a tile's name is 1 to ${NAME.graphemes} characters`)
  if (description !== undefined && !fits(description, DESCRIPTION)) throw new Error(`a tile's description is at most ${DESCRIPTION.graphemes} characters`)
  if (prev !== undefined && parseCid(prev)?.codec !== 'drisl') throw new Error('a tile\'s prev is the DRISL CID of the tile it replaces')
  if (!isDatetime(o.createdAt)) throw new Error('a tile\'s createdAt is a date and time')
  const { files, left } = readBuild(dir)
  const page = files.find(f => f.path === o.entry)
  if (!page || typeOf(o.entry) !== TYPES.html) throw new Error(`${o.entry}: the page a tile opens (its entry) is one of the build's own HTML files`)
  const blobs = new Map<string, Uint8Array>(), resources: Record<string, TileResource> = {}
  for (const [path, f] of [['/', page] as const, ...files.map(f => [`/${f.path}`, f] as const)]) {
    const cid = rawCid(f.bytes)
    blobs.set(cid, f.bytes)
    resources[path] = { src: blob(cid, f.bytes.length), 'content-type': typeOf(f.path)! }
  }
  const tile: TileManifest = { name, ...(description !== undefined ? { description } : {}), resources, ...(prev !== undefined ? { prev: { $link: prev } } : {}) }
  return { record: { $type: TILE_TYPE, cid: drislCid(tile), tile, createdAt: o.createdAt }, blobs, left, files: new Map(files.map(f => [f.path, f.bytes] as const)) }
}

/** What the gate reads of a tile: every file it packs, by its path in the build, and its record as `record.json`, from one
 *  snapshot, so what is read is what is written (0.4.1, A2 1). */
export const tileSetOfSnapshot = (snap: Snapshot): Map<string, Uint8Array> => {
  const set = new Map(snap.files)
  set.set('record.json', new TextEncoder().encode(`${JSON.stringify(snap.record, null, 2)}\n`))
  return set
}
/** The same set, from a build read once. */
export function tileSetOf(dir: string, o: SnapshotOptions): Map<string, Uint8Array> {
  return tileSetOfSnapshot(snapshotOf(realpathSync(dir), o))
}

/** The build in `dir` as a tile, written into `out`, an empty folder outside the build (made when it is not there):
 *  `record.json`, the record as it would be written, and `blobs/<cid>`, each blob's bytes as they would be uploaded.
 *  Nothing is sent anywhere. It is written into a fresh folder beside `out` and moved into place in one move, so a fault
 *  on the way leaves nothing. */
export function writeSnapshot(dir: string, out: string, o: SnapshotOptions): { record: TileRecord; left: string[] } {
  const build = realpathSync(dir), into = outOf(build, out)
  return writeOf(into, snapshotOf(build, o))
}

/** The tile as `writeSnapshot` writes it, its build read ONCE: `gate`, where there is one, reads that read's files and
 *  record, and exactly those are written; a file changed on disk meanwhile is not read again (0.4.1, A2 1). A refusal
 *  writes nothing. */
export async function packTile(dir: string, out: string, o: SnapshotOptions, gate?: (set: Map<string, Uint8Array>) => Promise<{ notText: number }>): Promise<{ record: TileRecord; left: string[]; notText: number }> {
  const build = realpathSync(dir), into = outOf(build, out)
  const snap = snapshotOf(build, o)
  const notText = gate ? (await gate(tileSetOfSnapshot(snap))).notText : 0
  return { ...writeOf(into, snap), notText }
}

/** Where a tile is written: outside the build, an empty folder of its own. */
function outOf(build: string, out: string): string {
  const there = existsSync(out), into = there ? realpathSync(out) : join(realpathSync(dirname(out)), basename(out))
  if (into === build || into.startsWith(build + sep)) throw new Error(`${out}: inside the build; a tile is written outside what it packs`)
  if (there && readdirSync(into).length > 0) throw new Error(`${out}: not empty; a tile is written into an empty folder of its own`)
  return into
}

function writeOf(into: string, snap: Snapshot): { record: TileRecord; left: string[] } {
  const { record, blobs, left } = snap
  const fresh = mkdtempSync(join(dirname(into), `.${basename(into)}-`))
  try {
    mkdirSync(join(fresh, 'blobs'))
    for (const [cid, bytes] of blobs) writeFileSync(join(fresh, 'blobs', cid), bytes)
    writeFileSync(join(fresh, 'record.json'), `${JSON.stringify(record, null, 2)}\n`)
    renameSync(fresh, into)
  } catch (e) { rmSync(fresh, { recursive: true, force: true }); throw e }
  return { record, left }
}

/** What is wrong with a tile's record against the MASL shape and the Tiles lexicon, each in a line; none for a good one.
 *  Its CID is computed from its tile, never taken from its field. With `load`, each blob's bytes are checked too. */
export function checkTile(record: unknown, load?: (cid: string) => Uint8Array | undefined): string[] {
  const wrong: string[] = []
  if (!isObj(record)) return ['not a record']
  if (record.$type !== TILE_TYPE) wrong.push(`$type is not ${TILE_TYPE}`)
  if (!isDatetime(record.createdAt)) wrong.push('createdAt is not a date and time')
  const tile = record.tile
  if (!isObj(tile)) return [...wrong, 'no tile']
  if (!fits(tile.name, NAME)) wrong.push('name is not 1 to 100 characters')
  if (tile.description !== undefined && !fits(tile.description, DESCRIPTION)) wrong.push('description is over 300 characters')
  if (tile.prev !== undefined && (!isObj(tile.prev) || parseCid(tile.prev.$link)?.codec !== 'drisl')) wrong.push('prev is not a DRISL CID')
  if (tile.version !== undefined || tile.roots !== undefined) wrong.push('version and roots belong to a CAR, not a record')
  const resources = isObj(tile.resources) ? tile.resources : undefined
  if (!resources) wrong.push('no resources')
  else {
    if (!isObj(resources['/'])) wrong.push('no resource at /')
    for (const [path, r] of Object.entries(resources)) {
      if (path !== '/' && !(path.startsWith('/') && path.slice(1).split('/').every(s => SEGMENT.test(s)))) wrong.push(`${path}: not a path`)
      if (!isObj(r)) { wrong.push(`${path}: not a resource`); continue }
      if (r['content-encoding'] !== undefined) wrong.push(`${path}: content-encoding is not supported`)
      if (typeof r['content-type'] !== 'string' || r['content-type'].trim() === '') wrong.push(`${path}: no content-type`)
      const src = r.src
      if (!isObj(src) || src.$type !== 'blob' || !isObj(src.ref) || parseCid(src.ref.$link)?.codec !== 'raw' || !Number.isSafeInteger(src.size) || (src.size as number) < 0 || typeof src.mimeType !== 'string' || src.mimeType === '') { wrong.push(`${path}: its source is not a blob of raw bytes`); continue }
      if (!load) continue
      const cid = src.ref.$link as string, bytes = load(cid)
      if (!bytes) wrong.push(`${path}: its blob is not there`)
      else if (bytes.length !== src.size) wrong.push(`${path}: its blob is ${bytes.length} bytes, not ${src.size}`)
      else if (rawCid(bytes) !== cid) wrong.push(`${path}: its blob is not the bytes its CID names`)
    }
    for (const key of ['icons', 'screenshots'] as const) {
      const list = tile[key]
      if (list === undefined) continue
      if (!Array.isArray(list) || !list.every(i => isObj(i) && typeof i.src === 'string' && isObj(resources[i.src]))) wrong.push(`${key}: each src is one of the resources`)
    }
  }
  if (parseCid(record.cid)?.codec !== 'drisl') wrong.push('cid is not a DRISL CID')
  else {
    let own: string | undefined
    try { own = drislCid(tile) } catch { wrong.push('the tile cannot be written as DRISL') }
    if (own !== undefined && own !== record.cid) wrong.push('cid is not the CID of its tile')
  }
  return wrong
}
