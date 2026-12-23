/** Books (Portals 0.4.9; ruled by the product architect, p7D, 23 Dec 2026): the Reading board, a group's own books on
 *  Bookhive, read from the one account its file's `about:` names, never another. Lexicon read at source: `buzz.bookhive.book`
 *  (`key: tid`; `required: [title, authors, hiveId, createdAt]`; `authors` one tab-separated string; `status` with the
 *  known values finished, reading, wantToRead, abandoned; `cover` a png or jpeg blob of at most 1 MB). The show rule 0.5.0
 *  lists it; this reader asks it (`mayDraw`) before reading: not listed, nothing is read. A page calls the board "Reading".
 *
 *  What it reads, through the account reader it is handed (guarded: public https only, no redirect, a size cap, a deadline):
 *  - first, the account's profile (M1, the profile check every board uses, guards/profile.ts): one that asks not to be shown
 *    to people who are not signed in (`!no-unauthenticated`), or that cannot be read, gives nothing, said; only no profile
 *    at all is no such ask;
 *  - the account's books, by listRecords, every page up to READS_MAX records (where it holds more, the newest of those read
 *    are drawn, and said), validated leniently: undeclared fields are passed over, and a record with no title, no authors
 *    or no hiveId is left out, counted. The newest by `createdAt` first (one with none, not a date, or a date to come,
 *    after those with one: 0.4.9, so a forged date cannot pin a book first), up to the file's `limit`;
 *  - each drawn book's cover by com.atproto.sync.getBlob from the account's own server, never a CDN, through the picture
 *    reader a build hands in (siteCore.ts picturesOver, which cleans it of its metadata), only a png or jpeg, at most what
 *    its record says it weighs and never past COVER_BYTES_MAX, kept only where what it is matches its record's word; the
 *    page's pictures, with every photos board's, at most PAGE_PICTURES_MAX by what their records say;
 *  - one deadline over every read of the board (the board's minute, guards/minute.ts): each read runs within what is left of
 *    it and is stopped at it; past it nothing more is read; a profile check the minute ran out on is said once, never
 *    counted, and a minute that ended in the middle of listing the books is said on the board as the time running out,
 *    never as the account holding more (N6).
 *  Never read into what it gives: `stars`, `review`, `owned`, `startedAt`, `finishedAt`, `bookProgress`, `identifiers`,
 *  `hiveBookUri`, `labels` (but to see one).
 *  Left out and counted, never named: a book with no title, authors or hiveId; one with a self-label; one marked abandoned
 *  (always); one whose status the file does not list, where it lists any; one whose whole title or authors the check it is
 *  handed refuses (the names list, the amount rule), as drawn and as written (M2). The title is cut for display (TITLE_MAX)
 *  only after the check passed the whole words. A cover that cannot be read, is larger, or cannot be cleaned is not drawn,
 *  counted; the book is kept without it. A link to the book on bookhive.buzz only where its hiveId is a short safe one. */
import type { BooksSpec, BookStatus } from '../shape.ts'
import { mayDraw } from '../showRule.ts'
import { ANSWER_BYTES_MAX, READS_MAX, toldProblem, type AccountGuard, type AccountReader } from './account.ts'
import { drawn } from './guards/drawn.ts'
import { labelled } from './guards/labelled.ts'
import { BOARD_READ_MS, LATE, LATE_SAID, boardMinute } from './guards/minute.ts'
import { profileBars, profileBarSaid } from './guards/profile.ts'
import { PAGE_PICTURES_MAX } from './photos.ts'

export type { BooksSpec, BookStatus }
export const BOOK = 'buzz.bookhive.book'
/** The most bytes a cover may weigh: the book type's own most. A blob whose record says it is larger is not asked for. */
export const COVER_BYTES_MAX = 1024 * 1024
/** How long a title is drawn (the Writing board's), cut to it after the check read it whole; how long the authors' line. */
export const TITLE_MAX = 120, AUTHORS_MAX = 300
/** A Bookhive id the page may put in a link: short, and nothing but letters, digits, `_` and `-`. */
export const HIVE_ID = /^[A-Za-z0-9_-]{1,64}$/
export { BOARD_READ_MS }

/** One book as a board may draw it, once the check passed it: nothing else of its record. */
export interface Book {
  uri: string; title: string
  /** Its authors as a page says them: "A", "A and B", "A, B and C". */
  authors: string
  status?: BookStatus
  /** https://bookhive.buzz/books/{hiveId}, where its hiveId is a short safe one. */
  href?: string
  /** Its cover: the file the build copied in, cleaned. */
  cover?: string
}
/** Why a book is left out, each counted. */
export type BookLeftOut = 'incomplete' | 'labelled' | 'abandoned' | 'status' | 'named' | 'amount'
/** Why a drawn book's cover is not drawn, each counted. */
export type CoverLeftOut = 'unkept' | 'noPictures' | 'stop' | 'late'
/** What one board read: the books it draws, the newest first, what it left out, and whether the account held more. */
/** `stopped`: the account holds more books than a page reads; `ranOut`: the board's minute ended in the middle of listing
 *  them (N6: then the board says its time ran out, never that the account holds more). */
export interface Books { books: Book[]; left: Record<BookLeftOut, number>; covers: Record<CoverLeftOut, number>; stopped: boolean; ranOut: boolean }
/** What of a book goes out, whole, for the checks: its title and each author as drawn, and the authors' line. */
export interface BooksShown { title: string; authors: string[]; byline: string }
/** The same words as the record writes them, before drawing (M2). */
export interface BooksRaw { title?: string; authors?: string }
export interface BooksDeps {
  reader: AccountReader; guard: AccountGuard
  /** The build's reads, each once. */
  cache: Map<string, Promise<unknown>>
  /** Told, in a sentence, what could not be read. */
  say?: (sentence: string) => void
  /** Which collections a page may draw: the show rule's, unless a test hands another. */
  mayDraw?: (collection: string) => boolean
  /** The time the board's reads may take together, and the clock it is measured by. */
  budgetMs?: number
  clock?: () => number
  /** The wall clock a createdAt to come is told by (Date.now unless given; a build hands its own day's end): never the
   *  minute's clock, which may be one that only counts. */
  now?: () => number
  /** The build's picture reader (siteCore.ts picturesOver): the path of the cleaned copy it made in the build, or nothing.
   *  Not handed in (the Hub's live draw), no cover is drawn. */
  picture?: (p: { url: string; mimeType: string; of?: 'post' | 'photo' | 'cover'; maxBytes?: number; signal?: AbortSignal }) => Promise<string | undefined>
  /** The bytes of the page's pictures so far, with every photos board's, and whether they reached the stop. One a page. */
  pictureBytes?: { used: number; stopped: boolean }
}

const ISO = /^\d{4}-\d{2}-\d{2}(T[\d:.]+(Z|[+-]\d{2}:\d{2}))?$/
const CID = /^b[a-z2-7]{20,120}$/
const COVER_TYPES = ['image/png', 'image/jpeg']
const STATUSES: readonly BookStatus[] = ['finished', 'reading', 'wantToRead']
const TIME_OUT = `Not read: ${LATE_SAID}.`
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
/** A createdAt as an instant, where it is a date and not one to come (p7D, "PHOTOS' SIX AND BOOKS' TWENTY-ONE": a future
 *  date is undated, so a forged one cannot pin a book first); else nothing. */
const when = (v: unknown, now: number): number | undefined => { const s = typeof v === 'string' ? v.trim() : ''; const t = ISO.test(s) ? Date.parse(s) : NaN; return Number.isNaN(t) || t > now ? undefined : t }
const cut = (s: string, max: number): string => { const cs = [...s]; return cs.length > max ? `${cs.slice(0, max - 1).join('').trimEnd()}…` : s }
/** A status as its word: the lexicon's own, or Bookhive's token for it (`buzz.bookhive.defs#finished`). */
const statusOf = (v: unknown): BookStatus | 'abandoned' | undefined => {
  if (typeof v !== 'string') return undefined
  const w = v.startsWith('buzz.bookhive.defs#') ? v.slice('buzz.bookhive.defs#'.length) : v
  return w === 'abandoned' || (STATUSES as readonly string[]).includes(w) ? w as BookStatus | 'abandoned' : undefined
}
/** A cover's blob as its record gives it: its CID, the kind it says, its size where it says one. */
function blobOf(v: unknown): { cid: string; mimeType: string; size?: number } | undefined {
  if (!isObj(v)) return undefined
  const ref = isObj(v.ref) ? v.ref.$link : v.cid, mimeType = typeof v.mimeType === 'string' ? v.mimeType.trim().toLowerCase() : ''
  if (typeof ref !== 'string' || !CID.test(ref) || mimeType === '') return undefined
  return { cid: ref, mimeType, ...(typeof v.size === 'number' && Number.isInteger(v.size) && v.size > 0 ? { size: v.size } : {}) }
}

/** Authors as a page says them: one alone; two "A and B"; more "A, B and C". */
export function authorsSaid(authors: string[]): string {
  if (authors.length <= 1) return authors[0] ?? ''
  return `${authors.slice(0, -1).join(', ')} and ${authors[authors.length - 1]}`
}

const booksSaid = (n: number, one: string, many: string) => `${n} ${n === 1 ? `book is left out: ${one}` : `books are left out: ${many}`}`
const coversSaid = (n: number, one: string, many: string) => `${n} ${n === 1 ? `cover is not drawn: ${one}` : `covers are not drawn: ${many}`}`

/** The build's sentences for what a board left out, by why: counts, never a word of a book. */
export function booksLeftOutSaid(left: Record<BookLeftOut, number>, covers: Record<CoverLeftOut, number>): string[] {
  const out: string[] = []
  if (left.incomplete) out.push(booksSaid(left.incomplete, 'it has no title, authors or Bookhive id', 'they have no title, authors or Bookhive id'))
  if (left.labelled) out.push(booksSaid(left.labelled, 'it carries a self-label', 'they carry a self-label'))
  if (left.abandoned) out.push(booksSaid(left.abandoned, 'it is marked abandoned', 'they are marked abandoned'))
  if (left.status) out.push(booksSaid(left.status, 'its status is not one the board draws', 'their status is not one the board draws'))
  if (left.named) out.push(booksSaid(left.named, 'the name check refused its words', 'the name check refused their words'))
  if (left.amount) out.push(booksSaid(left.amount, 'its title or authors state an amount of money', 'their title or authors state an amount of money'))
  if (covers.unkept) out.push(coversSaid(covers.unkept, 'it could not be read, is too big, cannot be cleaned, or is not a png or jpeg', 'they could not be read, are too big, cannot be cleaned, or are not a png or jpeg'))
  if (covers.noPictures) out.push(coversSaid(covers.noPictures, 'this build carries no pictures', 'this build carries no pictures'))
  if (covers.stop) out.push(coversSaid(covers.stop, 'the page\'s pictures reached 24 MB', 'the page\'s pictures reached 24 MB'))
  if (covers.late) out.push(coversSaid(covers.late, LATE_SAID, LATE_SAID))
  return out
}

type Listed = { uri: string; rkey: string; value: Record<string, unknown> }
type Candidate = { r: Listed; title: string; authors: string[]; status?: BookStatus; at: number }

/** The books a books board draws, of the account `did` (the file's about): at most `spec.limit`, the newest first, each
 *  passed by `check` before it is kept: its whole title and authors, as drawn (`shown`) and as written (`raw`, M2). */
export async function readBooks(did: string, spec: BooksSpec, deps: BooksDeps, check: (shown: BooksShown, raw: BooksRaw) => 'named' | 'amount' | null): Promise<Books> {
  const { reader, guard } = deps
  const left: Record<BookLeftOut, number> = { incomplete: 0, labelled: 0, abandoned: 0, status: 0, named: 0, amount: 0 }
  const covers: Record<CoverLeftOut, number> = { unkept: 0, noPictures: 0, stop: 0, late: 0 }
  const nothing = (sentence: string): Books => { deps.say?.(sentence); return { books: [], left, covers, stopped: false, ranOut: false } }
  // the show rule decides what is read; the engine names no type past it
  if (!(deps.mayDraw ?? mayDraw)(BOOK)) return nothing(`the show rule lists no ${BOOK}: nothing is read`)
  // one deadline over every read of the board, and a hard stop (the board's minute, guards/minute.ts)
  const { late, within } = boardMinute({ budgetMs: deps.budgetMs, clock: deps.clock, signal: guard.signal })
  const once = <T>(key: string, make: () => Promise<T>): Promise<T> => {
    let p = deps.cache.get(key) as Promise<T> | undefined
    if (!p) { p = make(); deps.cache.set(key, p) }
    return p
  }
  const opened = await once(`books account ${did}`, async (): Promise<{ pds: string } | { problem: string }> => {
    try {
      const got = await within(signal => reader.resolveDid(did, { ...guard, signal }))
      return got === LATE ? { problem: TIME_OUT } : 'problem' in got ? { problem: got.problem } : { pds: got.pds }
    } catch { return { problem: `Not read: ${did} could not be resolved.` } }
  })
  if ('problem' in opened) return nothing(`nothing is read: ${opened.problem === TIME_OUT ? LATE_SAID : toldProblem(opened.problem)}`)
  const pds = opened.pds
  const ask = async (method: string, query: Record<string, string>) => {
    const got = await within(signal => reader.json(`${pds}/xrpc/${method}?${new URLSearchParams(query)}`, { ...guard, signal }, { maxBytes: ANSWER_BYTES_MAX, signal }))
    return got
  }
  // M1: the account's profile, asked before anything of it is read, by the one check every board uses
  const barred = await once(`books profile ${did}`, () => profileBars(did, async (method, query) => {
    const got = await ask(method, query)
    if (got === LATE || 'problem' in got) return got
    return 'json' in got ? { json: got.json } : { problem: 'Not read: its server did not answer JSON.' }
  }))
  // 'late' (0.4.9): nothing drawn, said as late in the module's words (the board counts no book it did not read)
  if (barred) return nothing(`nothing is read: ${profileBarSaid(barred, 'the account\'s profile')}`)
  // the account's books, every page up to READS_MAX: the records, whether it holds more, and whether the board's minute
  // ended in the middle of the listing (N6: said as the time running out, never as holding more)
  const listed = await once(`books list ${did}`, async (): Promise<{ records: Listed[]; more: boolean; ranOut: boolean } | { problem: string }> => {
    const out: Listed[] = [], seen = new Set<string>(), prefix = `at://${did}/${BOOK}/`
    let cursor: string | undefined
    do {
      let got: Awaited<ReturnType<typeof ask>> | { problem: string }
      try { got = await ask('com.atproto.repo.listRecords', { repo: did, collection: BOOK, limit: String(Math.min(reader.pageLimit, 100, READS_MAX - out.length)), ...(cursor ? { cursor } : {}) }) } catch { got = { problem: 'Not read: its server could not be read.' } }
      const problem = got === LATE ? TIME_OUT : 'problem' in got ? got.problem : !('json' in got) || !isObj(got.json) || !Array.isArray(got.json.records) ? 'Not read: its server did not answer a list of records.' : undefined
      if (problem !== undefined) return out.length > 0 ? (problem === TIME_OUT ? { records: out, more: false, ranOut: true } : { records: out, more: true, ranOut: false }) : { problem }
      const body = (got as { json: Record<string, unknown> }).json, fresh: Listed[] = []
      for (const r of body.records as unknown[]) {
        if (!isObj(r) || typeof r.uri !== 'string' || !r.uri.startsWith(prefix) || r.uri.length === prefix.length) return out.length > 0 ? { records: out, more: true, ranOut: false } : { problem: 'Not read: its server answered for another repository.' }
        if (!seen.has(r.uri)) { seen.add(r.uri); fresh.push({ uri: r.uri, rkey: r.uri.slice(prefix.length), value: isObj(r.value) ? r.value : {} }) }
      }
      cursor = typeof body.cursor === 'string' && body.cursor !== '' ? body.cursor : undefined
      if (cursor && fresh.length === 0) return { records: out, more: true, ranOut: false }
      out.push(...fresh)
    } while (cursor && out.length < READS_MAX && !late())
    const ranOut = cursor !== undefined && out.length < READS_MAX && late()
    return { records: out, more: cursor !== undefined && !ranOut, ranOut }
  })
  if ('problem' in listed) return nothing(`nothing is read: ${listed.problem === TIME_OUT ? LATE_SAID : toldProblem(listed.problem)}`)

  // each record, judged on what it is (leniently: what its type does not declare is passed over); the checks come after,
  // on the newest, until the board draws its limit
  const candidates: Candidate[] = [], now = (deps.now ?? Date.now)()
  for (const r of listed.records) {
    const v = r.value, title = drawn(v.title)
    const authors = typeof v.authors === 'string' ? v.authors.split('\t').map(drawn).filter((a): a is string => a !== undefined) : []
    if (!title || authors.length === 0 || typeof v.hiveId !== 'string' || v.hiveId.trim() === '') { left.incomplete++; continue }
    if (labelled(v.labels)) { left.labelled++; continue }
    const status = statusOf(v.status)
    if (status === 'abandoned') { left.abandoned++; continue }
    if (spec.status && (status === undefined || !spec.status.includes(status))) { left.status++; continue }
    candidates.push({ r, title, authors, ...(status ? { status } : {}), at: when(v.createdAt, now) ?? Number.NEGATIVE_INFINITY })
  }
  // the newest by createdAt first; one with none, not a date, or a date to come, after; then by key, the newest first
  candidates.sort((a, b) => b.at - a.at || (a.r.rkey < b.r.rkey ? 1 : a.r.rkey > b.r.rkey ? -1 : 0))

  const page = deps.pictureBytes ?? { used: 0, stopped: false }
  const books: Book[] = []
  for (const c of candidates) {
    if (books.length >= spec.limit) break
    const v = c.r.value, byline = authorsSaid(c.authors)
    // whole: the names check and the amount rule read them as they are, as drawn and as written; cut only when drawn
    const refused = check({ title: c.title, authors: c.authors, byline }, { ...(typeof v.title === 'string' ? { title: v.title } : {}), ...(typeof v.authors === 'string' ? { authors: v.authors } : {}) })
    if (refused) { left[refused]++; continue }
    const hiveId = (v.hiveId as string).trim()
    const book: Book = { uri: c.r.uri, title: cut(c.title, TITLE_MAX), authors: cut(byline, AUTHORS_MAX), ...(c.status ? { status: c.status } : {}), ...(HIVE_ID.test(hiveId) ? { href: `https://bookhive.buzz/books/${hiveId}` } : {}) }
    books.push(book)
    // its cover, if its record names one
    if (v.cover === undefined) continue
    const blob = blobOf(v.cover)
    if (!deps.picture) { covers.noPictures++; continue }
    if (!blob || !COVER_TYPES.includes(blob.mimeType) || blob.size === undefined || blob.size > COVER_BYTES_MAX) { covers.unkept++; continue }
    if (page.stopped) { covers.stop++; continue }
    if (page.used + blob.size > PAGE_PICTURES_MAX) { page.stopped = true; covers.stop++; continue }
    if (late()) { covers.late++; continue }
    const url = `${pds}/xrpc/com.atproto.sync.getBlob?${new URLSearchParams({ did, cid: blob.cid })}`, size = blob.size
    let src: string | undefined | typeof LATE
    try { src = await within(signal => deps.picture!({ url, mimeType: blob.mimeType, of: 'cover', maxBytes: size, signal })) } catch { src = undefined }
    if (src === LATE) { covers.late++; continue }
    if (!src) { covers.unkept++; continue }
    page.used += size
    book.cover = src
  }
  return { books, left, covers, stopped: listed.more, ranOut: listed.ranOut }
}
