/** Photos (Portals 0.4.9; DESIGN-news-photos-shelf.md "## Photos" and RULING.md's row, in docs/temp/2026-12-23-boards, as
 *  p7D ruled them, 23 Dec 2026): galleries a group made on Grain, read one by one from the at:// addresses its file names,
 *  never "all of an account". Lexicons read at source (authority did:plc:e7rftrdyz5e2rw4y6ocszew2, 23 Dec 2026):
 *  `social.grain.gallery` (`key: tid`, `required: [title, createdAt]`), `social.grain.photo` (`required: [photo,
 *  aspectRatio, createdAt]`, `photo` an image blob of at most 1 MB, `alt` optional) and `social.grain.gallery.item`
 *  (`required: [createdAt, gallery, item]`, `position` 0 by default). The show rule 0.5.0 lists the three; this reader asks
 *  it (`mayDraw`) for each before reading it: no gallery, nothing is read; no photo or no item, the galleries are drawn and
 *  no photo is read. A page calls the board "Photos".
 *
 *  What it reads, through the account reader it is handed (guarded: public https only, no redirect, a size cap, a deadline):
 *  - first, the profile of each account a gallery is on (M1, the profile check every board uses, guards/profile.ts): one
 *    that asks not to be shown to people who are not signed in (`!no-unauthenticated`), or that cannot be read, gives none
 *    of that account's galleries, said by each gallery's place; only no profile at all is no such ask;
 *  - each gallery named, by getRecord on its own account (its DID is in its address);
 *  - that account's gallery items, by listRecords, once a build, at most READS_MAX records: kept where `gallery` is the
 *    gallery's address and `item` a photo on that same account; one on another account is left out, counted, never read.
 *    In order by `position`, then by the item's `createdAt`;
 *  - each photo so ordered, by getRecord, until the gallery draws `perGallery`; its picture by com.atproto.sync.getBlob
 *    from the account's own server, never Grain's CDN, through the picture reader a build hands in (the one the Datasets
 *    board's previews and the News board's pictures use), at most what its record says it weighs and never past
 *    PHOTO_BYTES_MAX; only a png, jpeg, webp, gif or avif, never an svg; carried into the build as the page's own file;
 *  - the page's photos, every photos board's together, at most PAGE_PICTURES_MAX by what their records say (and a picture
 *    is never kept past what its record says): past it the rest are left out, counted;
 *  - one deadline over every read of the board (BOARD_READ_MS, the Writing board's): each read runs within what is left of
 *    it and is stopped at it; past it nothing more is read; a gallery not reached, or whose account's profile check the
 *    minute ran out on, is said once by its place, never counted; a minute that ended in the middle of listing an
 *    account's gallery items is said on the board as the time running out, never as the account holding more (N6).
 *  Never read into what it gives: a gallery's `location`, `address`, `facets` (but for the mentions guard), `labels` (but to see
 *  one), `langs`, `updatedAt`; a photo's anything but its picture, its alt and its aspect ratio. Never read at all:
 *  `social.grain.photo.exif`, `social.grain.story`.
 *  A photo without alt is drawn with its gallery's title as its alt.
 *  Left out and counted, never named: a gallery that carries any self-label (the whole gallery); one the mentions guard News
 *  is held to leaves out (guards/mentions.ts: more facets than a page reads; a facet that mentions an account, or links
 *  to another account's profile or post, or to an at:// address of another authority; its own account's links, by its
 *  DID or a handle proven both ways, are its own); one with no title, or whose `createdAt` is to come or not a date; one whose whole title or description the
 *  check it is handed refuses (the names list; the amount rule); a photo whose whole alt the check refuses (the names list;
 *  the amount rule, p7D's THREE LEADS ON 0.4.8); a photo
 *  with a self-label, or not as its type says (no picture, no aspect ratio), or that cannot be read. The cuts for display
 *  (TITLE_MAX, DESCRIPTION_MAX, ALT_MAX) come only after the check passed the whole words (p7D's F1, every board). */
import type { PhotosSpec } from '../shape.ts'
import { mayDraw } from '../showRule.ts'
import { ANSWER_BYTES_MAX, READS_MAX, toldProblem, type AccountGuard, type AccountReader } from './account.ts'
import { PREVIEW_TYPES } from './datasets.ts'
import { drawn } from './guards/drawn.ts'
import { labelled } from './guards/labelled.ts'
import { FACETS_MAX, mentionBars, ownNamesOf } from './guards/mentions.ts'
import { BOARD_READ_MS, LATE, LATE_SAID, boardMinute } from './guards/minute.ts'
import { profileBars, profileBarSaid } from './guards/profile.ts'

export type { PhotosSpec }
export const GALLERY = 'social.grain.gallery', PHOTO = 'social.grain.photo', ITEM = 'social.grain.gallery.item'
/** The most bytes one photo may weigh: the photo type's own most. A blob whose record says it is larger is not asked for. */
export const PHOTO_BYTES_MAX = 1024 * 1024
/** The most bytes a page's photos may weigh together, by what their records say: the rest are left out, counted (p7D). */
export const PAGE_PICTURES_MAX = 24 * 1024 * 1024
/** How long a gallery's title (the type's own most), its description and a photo's alt are drawn, cut to it after the
 *  check read them whole. The most facets read of a gallery is the mentions guard's (guards/mentions.ts). */
export const TITLE_MAX = 100, DESCRIPTION_MAX = 1000, ALT_MAX = 1000
/** The most bytes a handle's own file may weigh, as News reads it. */
const PROOF_BYTES_MAX = 2048
export { BOARD_READ_MS, FACETS_MAX }

/** One photo as a board may draw it: its file in the build, its alt (or its gallery's title), its aspect ratio. */
export interface Photo { src: string; alt: string; width: number; height: number }
/** One gallery as a board may draw it, once the check passed it: nothing else of its record. */
export interface Gallery {
  uri: string; title: string; description?: string
  /** The gallery's own address: https://grain.social/profile/{did}/gallery/{rkey}. */
  href: string
  published: string
  /** In order; none where none was kept. */
  photos: Photo[]
  /** Something of it is not drawn here (more photos than the board draws, one left out or not kept). */
  seeGallery?: true
}
/** Why a gallery is left out, each counted. */
export type GalleryLeftOut = 'labelled' | 'facets' | 'mention' | 'undated' | 'untitled' | 'named' | 'amount'
/** Why a photo of a gallery drawn is left out, or not drawn, each counted. */
export type PhotoLeftOut = 'elsewhere' | 'labelled' | 'named' | 'amount' | 'unread' | 'unkept' | 'noPictures' | 'stop' | 'late'
/** What one board read: the galleries it draws, in the file's order, what it left out, whether an account held more
 *  gallery items than a page reads (`stopped`), and whether the board's minute ended in the middle of listing them
 *  (`ranOut`, N6: then the board says its time ran out, never that the account holds more). */
export interface Photos { galleries: Gallery[]; left: Record<GalleryLeftOut, number>; photos: Record<PhotoLeftOut, number>; stopped: boolean; ranOut: boolean }
/** What of a gallery or a photo goes out, whole, for the names list: a gallery's title and description, or a photo's alt. */
export interface PhotosShown { title?: string; description?: string; alts: string[] }
/** The same words as the record writes them, before drawing: the checks read them too (M2). */
export interface PhotosRaw { title?: string; description?: string; alts: string[] }
export interface PhotosDeps {
  reader: AccountReader; guard: AccountGuard
  /** The build's reads, each once: an account, a record, an account's gallery items. */
  cache: Map<string, Promise<unknown>>
  /** Now, as a time: a gallery made after it is to come. */
  now: number
  /** Told, in a sentence, a name the file gives that could not be read. */
  say?: (sentence: string) => void
  /** Which collections a page may draw: the show rule's, unless a test hands another. */
  mayDraw?: (collection: string) => boolean
  /** The time the board's reads may take together, and the clock it is measured by. */
  budgetMs?: number
  clock?: () => number
  /** The build's picture reader (siteCore.ts picturesOver): the path of the copy it made in the build, or nothing. Not
   *  handed in (the Hub's live draw), no photo is drawn. */
  picture?: (p: { url: string; mimeType: string; of?: 'post' | 'photo'; maxBytes?: number; signal?: AbortSignal }) => Promise<string | undefined>
  /** The bytes of the page's photos so far, every photos board's, and whether they reached the stop. One a page. */
  pictureBytes?: { used: number; stopped: boolean }
}

const ISO = /^\d{4}-\d{2}-\d{2}(T[\d:.]+(Z|[+-]\d{2}:\d{2}))?$/
const TID = /^[234567abcdefghij][234567abcdefghijklmnopqrstuvwxyz]{12}$/
const CID = /^b[a-z2-7]{20,120}$/
const DID_SAID = /^did:(plc:[a-z2-7]{24}|web:[a-z0-9.-]+)$/
const ADDRESS = /^at:\/\/(did:(?:plc:[a-z2-7]{24}|web:[a-z0-9.-]+))\/([a-z][a-z0-9-]*(?:\.[a-z][a-z0-9-]*)+\.[a-zA-Z][a-zA-Z0-9]*)\/([A-Za-z0-9._:~-]{1,512})$/
const TIME_OUT = `Not read: ${LATE_SAID}.`
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const when = (v: unknown): string | undefined => { const s = typeof v === 'string' ? v.trim() : ''; return ISO.test(s) && !Number.isNaN(Date.parse(s)) ? s : undefined }
const cut = (s: string, max: number): string => { const cs = [...s]; return cs.length > max ? `${cs.slice(0, max - 1).join('').trimEnd()}…` : s }
const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`
/** A side of an aspect ratio: a whole number of one or more. */
const side = (v: unknown): number | undefined => (Number.isInteger(v) && (v as number) >= 1 && (v as number) <= 100_000 ? v as number : undefined)
/** A photo's blob as its record gives it: its CID, the kind it says, its size where it says one. Any kind: which may be
 *  drawn is asked after. */
function blobOf(v: unknown): { cid: string; mimeType: string; size?: number } | undefined {
  if (!isObj(v)) return undefined
  const ref = isObj(v.ref) ? v.ref.$link : v.cid, mimeType = typeof v.mimeType === 'string' ? v.mimeType.trim().toLowerCase() : ''
  if (typeof ref !== 'string' || !CID.test(ref) || mimeType === '') return undefined
  return { cid: ref, mimeType, ...(typeof v.size === 'number' && Number.isInteger(v.size) && v.size > 0 ? { size: v.size } : {}) }
}

const galleriesSaid = (n: number, one: string, many: string) => `${n} ${n === 1 ? `gallery is left out: ${one}` : `galleries are left out: ${many}`}`
const photosSaid = (n: number, one: string, many: string) => `${n} ${n === 1 ? `photo is left out: ${one}` : `photos are left out: ${many}`}`
const notDrawn = (n: number, one: string, many: string) => `${n} ${n === 1 ? `photo is not drawn: ${one}` : `photos are not drawn: ${many}`}`

/** The build's sentences for what a board left out, by why: counts, never a word of a gallery or a photo. */
export function photosLeftOutSaid(left: Record<GalleryLeftOut, number>, photos: Record<PhotoLeftOut, number>): string[] {
  const out: string[] = []
  if (left.labelled) out.push(galleriesSaid(left.labelled, 'it carries a self-label', 'they carry a self-label'))
  if (left.facets) out.push(galleriesSaid(left.facets, `it carries more than ${FACETS_MAX} links, mentions and tags, more than a page reads`, `they carry more than ${FACETS_MAX} links, mentions and tags, more than a page reads`))
  if (left.mention) out.push(galleriesSaid(left.mention, 'it mentions or links to another account', 'they mention or link to another account'))
  if (left.undated) out.push(galleriesSaid(left.undated, 'its date is in the future or not a date', 'their date is in the future or not a date'))
  if (left.untitled) out.push(galleriesSaid(left.untitled, 'it has no title', 'they have no title'))
  if (left.named) out.push(galleriesSaid(left.named, 'the name check refused its words', 'the name check refused their words'))
  if (left.amount) out.push(galleriesSaid(left.amount, 'its title or description states an amount of money', 'their title or description states an amount of money'))
  if (photos.elsewhere) out.push(photosSaid(photos.elsewhere, 'it is on another account', 'they are on another account'))
  if (photos.labelled) out.push(photosSaid(photos.labelled, 'it carries a self-label', 'they carry a self-label'))
  if (photos.named) out.push(photosSaid(photos.named, 'the name check refused its alt text', 'the name check refused their alt text'))
  if (photos.amount) out.push(photosSaid(photos.amount, 'its alt text states an amount of money', 'their alt text states an amount of money'))
  if (photos.unread) out.push(photosSaid(photos.unread, 'it could not be read, or is not as its type says', 'they could not be read, or are not as their type says'))
  if (photos.late) out.push(photosSaid(photos.late, LATE_SAID, LATE_SAID))
  if (photos.unkept) out.push(notDrawn(photos.unkept, 'it could not be read, is too big, or is not a png, jpeg, webp, gif or avif', 'they could not be read, are too big, or are not a png, jpeg, webp, gif or avif'))
  if (photos.noPictures) out.push(notDrawn(photos.noPictures, 'this build carries no pictures', 'this build carries no pictures'))
  if (photos.stop) out.push(notDrawn(photos.stop, 'the page\'s pictures reached 24 MB', 'the page\'s pictures reached 24 MB'))
  return out
}

type Listed = { uri: string; value: Record<string, unknown> }

/** The galleries a photos board draws, in the order its file names them, each passed by `check` before it is kept: a
 *  gallery's whole title and description, and then each photo's whole alt, as drawn (`shown`) and as the record writes
 *  them (`raw`, M2). */
export async function readPhotos(spec: PhotosSpec, deps: PhotosDeps, check: (shown: PhotosShown, raw: PhotosRaw) => 'named' | 'amount' | null): Promise<Photos> {
  const { reader, guard } = deps
  const left: Record<GalleryLeftOut, number> = { labelled: 0, facets: 0, mention: 0, undated: 0, untitled: 0, named: 0, amount: 0 }
  const photos: Record<PhotoLeftOut, number> = { elsewhere: 0, labelled: 0, named: 0, amount: 0, unread: 0, unkept: 0, noPictures: 0, stop: 0, late: 0 }
  // NEVER MERGE (the Photos board's red re-proved, p7D "0.4.9's REDS, RULED"): the reader stubbed to read nothing
  if ((spec as unknown) !== null) return { galleries: [], left, photos, stopped: false, ranOut: false }
  // the show rule decides what is read, type by type; the engine names no type past it
  const may = deps.mayDraw ?? mayDraw
  if (!may(GALLERY)) { deps.say?.(`the show rule lists no ${GALLERY}: nothing is read`); return { galleries: [], left, photos, stopped: false, ranOut: false } }
  for (const t of [PHOTO, ITEM]) if (!may(t)) deps.say?.(`the show rule lists no ${t}: no photo is read`)
  const photosToo = may(PHOTO) && may(ITEM)
  // one deadline over every read of the board, and a hard stop: each read runs within what is left of it (p7D, every board;
  // the board's minute, guards/minute.ts, the one every board uses)
  const { late, within } = boardMinute({ budgetMs: deps.budgetMs, clock: deps.clock, signal: guard.signal })
  const once = <T>(key: string, make: () => Promise<T>): Promise<T> => {
    let p = deps.cache.get(key) as Promise<T> | undefined
    if (!p) { p = make(); deps.cache.set(key, p) }
    return p
  }
  const opened = (did: string) => once(`photos account ${did}`, async (): Promise<{ pds: string; alsoKnownAs?: string[] } | { problem: string }> => {
    try {
      const got = await within(signal => reader.resolveDid(did, { ...guard, signal }))
      return got === LATE ? { problem: TIME_OUT } : 'problem' in got ? { problem: got.problem } : { pds: got.pds, ...(got.alsoKnownAs ? { alsoKnownAs: got.alsoKnownAs } : {}) }
    } catch { return { problem: `Not read: ${did} could not be resolved.` } }
  })
  // S2: the DID a handle's own https file names, read once a build within the board's minute; with the DID's document
  // naming the handle, the both-ways proof that the handle is the account's own (the mentions guard's ownNamesOf)
  const handleSays = (handle: string) => once(`photos handle ${handle}`, async (): Promise<string | undefined> => {
    if (!reader.bytes) return undefined
    try {
      const got = await within(signal => reader.bytes!(`https://${handle}/.well-known/atproto-did`, { ...guard, signal }, { maxBytes: PROOF_BYTES_MAX, signal }))
      const said = got !== LATE && 'bytes' in got ? new TextDecoder().decode(got.bytes).trim() : undefined
      return said && DID_SAID.test(said) ? said : undefined
    } catch { return undefined }
  })
  const ask = async (did: string, method: string, query: Record<string, string>): Promise<{ body: Record<string, unknown> } | { problem: string }> => {
    const at = await opened(did)
    if ('problem' in at) return { problem: at.problem }
    try {
      const got = await within(signal => reader.json(`${at.pds}/xrpc/${method}?${new URLSearchParams(query)}`, { ...guard, signal }, { maxBytes: ANSWER_BYTES_MAX, signal }))
      if (got === LATE) return { problem: TIME_OUT }
      if ('problem' in got) return { problem: got.problem }
      return 'json' in got && isObj(got.json) ? { body: got.json } : { problem: 'Not read: its server did not answer JSON.' }
    } catch { return { problem: 'Not read: its server could not be read.' } }
  }
  // M1 (p7D, "FOUR RULINGS" (C)): the profile of the account a gallery is read from, asked before anything of it is read,
  // by the one check every board uses (guards/profile.ts), through this board's reader and minute
  const profileOf = (did: string, pds: string) => once(`photos profile ${did}`, () => profileBars(did, async (method, query) => {
    const got = await within(signal => reader.json(`${pds}/xrpc/${method}?${new URLSearchParams(query)}`, { ...guard, signal }, { maxBytes: ANSWER_BYTES_MAX, signal }))
    if (got === LATE || 'problem' in got) return got
    return 'json' in got ? { json: got.json } : { problem: 'Not read: its server did not answer JSON.' }
  }))
  // one record, by its address: its value, only where the server answered for that very record
  const record = (did: string, collection: string, rkey: string) => once(`photos record ${did} ${collection} ${rkey}`, async (): Promise<{ value: Record<string, unknown> } | { problem: string }> => {
    const got = await ask(did, 'com.atproto.repo.getRecord', { repo: did, collection, rkey })
    if ('problem' in got) return got
    if (got.body.uri !== `at://${did}/${collection}/${rkey}` || !isObj(got.body.value)) return { problem: 'Not read: its server answered for another record.' }
    return { value: got.body.value }
  })
  // an account's gallery items, once a build, every page up to READS_MAX: the records, whether it holds more, and whether
  // the board's minute ended in the middle of the listing (N6: said as the time running out, never as holding more)
  const items = (did: string) => once(`photos items ${did}`, async (): Promise<{ records: Listed[]; more: boolean; ranOut: boolean } | { problem: string }> => {
    const out: Listed[] = [], seen = new Set<string>(), prefix = `at://${did}/${ITEM}/`
    let cursor: string | undefined
    do {
      const got = await ask(did, 'com.atproto.repo.listRecords', { repo: did, collection: ITEM, limit: String(Math.min(reader.pageLimit, READS_MAX - out.length)), ...(cursor ? { cursor } : {}) })
      if ('problem' in got) return out.length > 0 ? (got.problem === TIME_OUT ? { records: out, more: false, ranOut: true } : { records: out, more: true, ranOut: false }) : got
      if (!Array.isArray(got.body.records)) return { problem: 'Not read: its server did not answer a list of records.' }
      const fresh: Listed[] = []
      for (const r of got.body.records) {
        if (!isObj(r) || typeof r.uri !== 'string' || !r.uri.startsWith(prefix) || r.uri.length === prefix.length) return { problem: 'Not read: its server answered for another repository.' }
        if (!seen.has(r.uri)) { seen.add(r.uri); fresh.push({ uri: r.uri, value: isObj(r.value) ? r.value : {} }) }
      }
      cursor = typeof got.body.cursor === 'string' && got.body.cursor !== '' ? got.body.cursor : undefined
      if (cursor && fresh.length === 0) return { records: out, more: true, ranOut: false }
      out.push(...fresh)
    } while (cursor && out.length < READS_MAX && !late())
    const ranOut = cursor !== undefined && out.length < READS_MAX && late()
    return { records: out, more: cursor !== undefined && !ranOut, ranOut }
  })
  const page = deps.pictureBytes ?? { used: 0, stopped: false }

  const galleries: Gallery[] = []
  let stopped = false, ranOut = false
  for (const [i, uri] of spec.galleries.entries()) {
    const place = `the gallery named ${ordinal(i + 1)}`
    if (late()) { deps.say?.(`${place} is not read: ${LATE_SAID}`); continue }
    const m = ADDRESS.exec(uri)
    if (!m || m[2] !== GALLERY || !TID.test(m[3]!)) { deps.say?.(`${place} is not read: it is not a gallery's at:// address`); continue }
    const did = m[1]!, rkey = m[3]!
    const account = await opened(did)
    if ('problem' in account) { deps.say?.(`${place} is not read: ${account.problem === TIME_OUT ? LATE_SAID : toldProblem(account.problem)}`); continue }
    // M1: a profile that asks not to be shown to people who are not signed in, or that cannot be read, gives none of the
    // account's galleries; only no profile at all is no such ask
    const barred = await profileOf(did, account.pds)
    // 'late' (0.4.9): nothing of the account drawn, said once as late in the module's words, never counted (p7D, choice 5)
    if (barred) { deps.say?.(`${place} is not read: ${profileBarSaid(barred, 'its account\'s profile')}`); continue }
    const got = await record(did, GALLERY, rkey)
    if ('problem' in got) { deps.say?.(`${place} is not read: ${got.problem === TIME_OUT ? LATE_SAID : toldProblem(got.problem)}`); continue }
    // the gallery, judged: why it is left out, or what of it is drawn. Its place and address are never read
    const v = got.value
    if (labelled(v.labels)) { left.labelled++; continue }
    // S1 + S2, the mentions guard News is held to (guards/mentions.ts): more facets than a page reads, a facet that mentions
    // an account, or one that links to another account's profile or post or to a foreign at:// address. The account's own
    // handles are proven (a read of each handle's own file) only where a link would otherwise leave the gallery out
    let named = mentionBars({ facets: v.facets, did, own: [] })
    if (named === 'mention') named = mentionBars({ facets: v.facets, did, own: await ownNamesOf(did, account.alsoKnownAs, handleSays) })
    if (named) { left[named]++; continue }
    const published = when(v.createdAt)
    if (!published || Date.parse(published) > deps.now) { left.undated++; continue }
    const title = drawn(v.title), description = drawn(v.description)
    if (!title) { left.untitled++; continue }
    // whole: the names check and the amount rule read them as they are; they are cut only when drawn (p7D's F1)
    // M2: and as the record writes them, before drawing
    const asWritten = (x: unknown) => (typeof x === 'string' ? x : undefined)
    const refused = check({ title, ...(description ? { description } : {}), alts: [] }, { title: asWritten(v.title), description: asWritten(v.description), alts: [] })
    if (refused) { left[refused]++; continue }
    const shown: Photo[] = []
    let see = false
    if (photosToo) {
      const listed = await items(did)
      if ('problem' in listed) { see = true; deps.say?.(`${place}: its photos are not read: ${toldProblem(listed.problem)}`) }
      else {
        if (listed.more) stopped = true
        if (listed.ranOut) ranOut = true
        // the join: the items of this gallery, each a photo on this same account, by position and then when it was made
        const mine: { rkey: string; position: number; at: number; uri: string }[] = [], taken = new Set<string>()
        for (const r of listed.records) {
          if (r.value.gallery !== uri) continue
          const item = typeof r.value.item === 'string' ? ADDRESS.exec(r.value.item) : null
          if (item && item[1] !== did) { photos.elsewhere++; see = true; continue }
          if (!item || item[2] !== PHOTO) { photos.unread++; see = true; continue }
          if (taken.has(item[0])) continue
          taken.add(item[0])
          const position = Number.isInteger(r.value.position) && (r.value.position as number) >= 0 ? r.value.position as number : 0
          const made = when(r.value.createdAt)
          mine.push({ rkey: item[3]!, position, at: made ? Date.parse(made) : Number.POSITIVE_INFINITY, uri: r.uri })
        }
        mine.sort((a, b) => a.position - b.position || a.at - b.at || (a.uri < b.uri ? -1 : a.uri > b.uri ? 1 : 0))
        let kept = 0
        for (const [k, it] of mine.entries()) {
          if (kept >= spec.perGallery) { see = true; break }
          if (late()) { photos.late += Math.min(mine.length - k, spec.perGallery - kept); see = true; break }
          const rec = await record(did, PHOTO, it.rkey)
          if ('problem' in rec) { photos[rec.problem === TIME_OUT ? 'late' : 'unread']++; see = true; continue }
          const p = rec.value
          if (labelled(p.labels)) { photos.labelled++; see = true; continue }
          const blob = blobOf(p.photo), ratio = isObj(p.aspectRatio) ? { width: side(p.aspectRatio.width), height: side(p.aspectRatio.height) } : undefined
          if (!blob || !ratio?.width || !ratio.height) { photos.unread++; see = true; continue }
          const own = drawn(p.alt), rawAlt = typeof p.alt === 'string' && p.alt.trim() !== '' ? p.alt : undefined
          // the names list and the amount rule on its whole alt, as drawn and as written (p7D, THREE LEADS ON 0.4.8)
          const why = own || rawAlt ? check({ alts: own ? [own] : [] }, { alts: rawAlt ? [rawAlt] : [] }) : null
          if (why) { photos[why]++; see = true; continue }
          // a photo with no alt takes its gallery's title, which the check read whole above (p7D's condition)
          const alt = cut(own ?? title, ALT_MAX)
          if (!deps.picture) { photos.noPictures++; kept++; see = true; continue }
          if (page.stopped) { photos.stop++; kept++; see = true; continue }
          if (!(PREVIEW_TYPES as readonly string[]).includes(blob.mimeType) || blob.size === undefined || blob.size > PHOTO_BYTES_MAX) { photos.unkept++; see = true; continue }
          if (page.used + blob.size > PAGE_PICTURES_MAX) { page.stopped = true; photos.stop++; kept++; see = true; continue }
          const at = await opened(did)
          if ('problem' in at) { photos.unkept++; see = true; continue }
          const url = `${at.pds}/xrpc/com.atproto.sync.getBlob?${new URLSearchParams({ did, cid: blob.cid })}`, size = blob.size
          let src: string | undefined | typeof LATE
          try { src = await within(signal => deps.picture!({ url, mimeType: blob.mimeType, of: 'photo', maxBytes: size, signal })) } catch { src = undefined }
          if (src === LATE) { photos.late++; see = true; continue }
          if (!src) { photos.unkept++; see = true; continue }
          page.used += size; kept++
          shown.push({ src, alt, width: ratio.width, height: ratio.height })
        }
      }
    }
    galleries.push({ uri, title: cut(title, TITLE_MAX), ...(description ? { description: cut(description, DESCRIPTION_MAX) } : {}), href: `https://grain.social/profile/${did}/gallery/${rkey}`, published, photos: shown, ...(see ? { seeGallery: true as const } : {}) })
  }
  return { galleries, left, photos, stopped, ranOut }
}
