/** News (Portals 0.4.8; DESIGN-news-photos-shelf.md "## News" and RULING.md's row, in docs/temp/2026-12-23-boards, as p7D
 *  ruled them, 23 Dec 2026): a group's own short posts, `app.bsky.feed.post`, read from the one to five accounts its file
 *  names. Lexicon read at source (the published `com.atproto.lexicon.schema` record of app.bsky.feed.post, 23 Dec 2026):
 *  `key: tid`, `required: [text, createdAt]`, a text that may be empty where there are embeds. The show rule 0.5.0 lists
 *  the type; this reader asks it (`mayDraw`) before anything is read, and admits nothing past it. A page calls the board
 *  "News".
 *
 *  What it reads, through the account reader it is handed (guarded: public https only, no redirect, a size cap, a deadline):
 *  - only the accounts the file names: a DID, or a handle tied to its DID both ways (the handle's own https file names the
 *    DID, and the DID's document names the handle back, as the 0.4.6 record command checks); a handle that is not is
 *    not read, and the build says to write the DID;
 *  - listRecords of app.bsky.feed.post on each, newest first by record key (a TID sorts by time), a page at a time, at
 *    most READS_MAX records an account, stopping once the account gives as many posts as the board draws. Reposts are
 *    another collection, `app.bsky.feed.repost`, and are never read;
 *  - a picture (`app.bsky.embed.images`) only where it has an alt, its blob read by com.atproto.sync.getBlob from the
 *    account's own server through the picture reader a build hands in (the one the Datasets board's previews use, at their
 *    cap), and carried into the build as the page's own file. One with no alt is left out of its post, counted; the post
 *    stays;
 *  - an outside link (`app.bsky.embed.external`): its https address and its title, never its picture;
 *  - a link in the text (a `#link` facet, https only): drawn as plain text with its address;
 *  - one deadline over every read of the board (BOARD_READ_MS, the Writing board's): past it nothing more is read, and what
 *    is left is counted.
 *  Left: `langs`, `topic`, a link's description and picture, a video, a gallery, any embed not named above (the post stays,
 *  with a line to see it), and every count: likes and reposts need an index.
 *  Left out and counted, never named: a reply; a quote (`app.bsky.embed.record`, `recordWithMedia`); a facet that mentions
 *  an account, or the old `entities` of type mention (it names somebody else); any self-label; a `createdAt` to come or not
 *  a date (or a key that is not a TID); empty text with nothing to draw; and what the check it is handed refuses (the names
 *  list on the text, the alt texts, a link's title, the tags and the addresses drawn; the amount rule on the text). */
import { HANDLE, type NewsSpec } from '../shape.ts'
import { mayDraw, withoutReorders, withoutUnseen } from '../showRule.ts'
import { ANSWER_BYTES_MAX, READS_MAX, toldProblem, type AccountGuard, type AccountReader } from './account.ts'
import { PREVIEW_TYPES } from './datasets.ts'
import { BOARD_READ_MS, PROFILE, hidesFromLoggedOut, noProfileIn } from './writing.ts'

export type { NewsSpec }
export const POST = 'app.bsky.feed.post'
/** The most bytes one picture may weigh: a dataset's picture's cap (siteCore.ts PREVIEW_BYTES_MAX), which the build's picture
 *  reader holds every picture to. A blob whose record says it is larger is not asked for. */
export const IMAGE_BYTES_MAX = 512 * 1024
/** How long a post's text is drawn, its addresses in it, cut to it; an outside link's title; the most pictures one post
 *  draws (the lexicon's own most); the most facets read of one post; the most bytes a handle's file may weigh. */
export const TEXT_MAX = 1000, LINK_TITLE_MAX = 120, IMAGES_MAX = 4, FACETS_MAX = 100, TAGS_MAX = 8, PROOF_BYTES_MAX = 2048
export { BOARD_READ_MS }

/** One post as a board may draw it, once the check passed it: nothing else of its record. */
export interface NewsPost {
  uri: string
  /** Its text as drawn, a link in it with its address; none where it is empty. */
  text?: string
  /** The post's own address: https://bsky.app/profile/{did}/post/{rkey}. */
  href: string
  published: string
  /** Each picture drawn: its file in the build, and its alt. */
  pictures?: { src: string; alt: string }[]
  link?: { href: string; title?: string }
  /** Something of it is not drawn here (a video, a picture with no alt or not kept, an embed of another kind). */
  seePost?: true
}
/** Why a post is left out, each counted. */
export type NewsLeftOut = 'reply' | 'quote' | 'mention' | 'facets' | 'labelled' | 'undated' | 'empty' | 'named' | 'amount' | 'late'
/** Pictures of the posts drawn that are not drawn: with no alt; not kept by the build's reader (not read, too big, not one
 *  of the five kinds); and in a build that carries no pictures. */
export type ImagesLeft = Record<'noAlt' | 'unkept' | 'noPictures', number>
/** What one board read: the posts it draws, the newest first, what it left out, and whether an account held more than read. */
export interface News { posts: NewsPost[]; left: Record<NewsLeftOut, number>; images: ImagesLeft; stopped: boolean }
/** What of a post goes out, for the names list: its text as drawn, the alts drawn, an outside link's title, its tags (not
 *  drawn, read all the same) and the addresses drawn. */
export interface Shown { text?: string; alts: string[]; linkTitle?: string; tags: string[]; addresses: string[] }
export interface NewsDeps {
  reader: AccountReader; guard: AccountGuard
  /** The build's reads, each once: an account, a handle, a page of a list. */
  cache: Map<string, Promise<unknown>>
  /** Now, as a time: a post made after it is to come. */
  now: number
  /** Told, in a sentence, a name the file gives that could not be read. */
  say?: (sentence: string) => void
  /** Which collections a page may draw: the show rule's, unless a test hands another. */
  mayDraw?: (collection: string) => boolean
  /** The time the board's reads may take together, and the clock it is measured by. */
  budgetMs?: number
  clock?: () => number
  /** The build's picture reader (siteCore.ts picturesOver): the path of the copy it made in the build, or nothing. Not
   *  handed in (the Hub's live draw), no picture is drawn. */
  picture?: (p: { url: string; mimeType: string; of?: 'post'; signal?: AbortSignal }) => Promise<string | undefined>
}

const MENTION = 'app.bsky.richtext.facet#mention', LINK = 'app.bsky.richtext.facet#link', TAG = 'app.bsky.richtext.facet#tag'
const IMAGES = 'app.bsky.embed.images', EXTERNAL = 'app.bsky.embed.external', QUOTES = new Set(['app.bsky.embed.record', 'app.bsky.embed.recordWithMedia'])
const HTTPS = /^https:\/\/[^\s/]+(\/\S*)?$/
const ISO = /^\d{4}-\d{2}-\d{2}(T[\d:.]+(Z|[+-]\d{2}:\d{2}))?$/
const DID_SAID = /^did:(plc:[a-z2-7]{24}|web:[a-z0-9.-]+)$/
/** A record key as the type asks: a TID, thirteen characters of sortable base32, its first bit nought. */
const TID = /^[234567abcdefghij][234567abcdefghijklmnopqrstuvwxyz]{12}$/
/** A blob's content address as a record gives it: a CID in base32. */
const CID = /^b[a-z2-7]{20,120}$/
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
/** A string as drawn: without what turns or hides what is around it, its spaces one, and something seen in it. */
const drawn = (v: unknown): string | undefined => {
  if (typeof v !== 'string') return undefined
  const s = withoutReorders(v).replace(/\s+/g, ' ').trim()
  return s !== '' && withoutUnseen(s).trim() !== '' ? s : undefined
}
const when = (v: unknown): string | undefined => { const s = typeof v === 'string' ? v.trim() : ''; return ISO.test(s) && !Number.isNaN(Date.parse(s)) ? s : undefined }
/** An address a page may link: https, a name and not a number, no port and no login. */
function publicSite(v: unknown): string | undefined {
  if (typeof v !== 'string' || !HTTPS.test(v.trim())) return undefined
  try { const u = new URL(v.trim()); return /^([a-z0-9-]+\.)+[a-z][a-z0-9-]*$/.test(u.hostname) && !u.port && !u.username && !u.password ? v.trim() : undefined } catch { return undefined }
}
/** Whether a record carries a self-label: any `labels` but an empty list of them. */
const labelled = (v: unknown): boolean => v !== undefined && v !== null && !(isObj(v) && Array.isArray(v.values) && v.values.length === 0)
const cut = (s: string, max: number): string => { const cs = [...s]; return cs.length > max ? `${cs.slice(0, max - 1).join('').trimEnd()}…` : s }
const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`
const said = (n: number, one: string, many: string) => `${n} ${n === 1 ? `post is left out: ${one}` : `posts are left out: ${many}`}`
const pictures = (n: number, one: string, many: string) => n === 1 ? `1 image ${one}` : `${n} images ${many}`

/** The build's sentences for what a board left out, by why: counts, never a word of a post. */
export function newsLeftOutSaid(left: Record<NewsLeftOut, number>, images: ImagesLeft): string[] {
  const out: string[] = []
  if (left.reply) out.push(said(left.reply, 'it is a reply', 'they are replies'))
  if (left.quote) out.push(said(left.quote, 'it quotes another post', 'they quote another post'))
  if (left.mention) out.push(said(left.mention, 'it mentions or links to another account', 'they mention or link to another account'))
  if (left.facets) out.push(said(left.facets, `it carries more than ${FACETS_MAX} links, mentions and tags, more than a page reads`, `they carry more than ${FACETS_MAX} links, mentions and tags, more than a page reads`))
  if (left.labelled) out.push(said(left.labelled, 'it carries a self-label', 'they carry a self-label'))
  if (left.undated) out.push(said(left.undated, 'its date is in the future or not a date', 'their date is in the future or not a date'))
  if (left.empty) out.push(said(left.empty, 'it has no text and nothing to draw', 'they have no text and nothing to draw'))
  if (left.named) out.push(said(left.named, 'the name check refused its words', 'the name check refused their words'))
  if (left.amount) out.push(said(left.amount, 'its text states an amount of money', 'their text states an amount of money'))
  if (left.late) out.push(said(left.late, 'the board\'s time to read ran out', 'the board\'s time to read ran out'))
  if (images.noAlt) out.push(pictures(images.noAlt, 'is left out of its post: it has no alt text', 'are left out of their posts: they have no alt text'))
  if (images.unkept) out.push(pictures(images.unkept, 'is not drawn: it could not be read, is too big, or is not a png, jpeg, webp, gif or avif', 'are not drawn: they could not be read, are too big, or are not a png, jpeg, webp, gif or avif'))
  if (images.noPictures) out.push(pictures(images.noPictures, 'is not drawn: this build carries no pictures', 'are not drawn: this build carries no pictures'))
  return out
}

const encoder = new TextEncoder()
/** A link's own words where they are its address, whole or shortened as an app shortens one ("host/pa..."): the address
 *  alone; otherwise its words with the address after them. */
function linkWords(words: string, uri: string): string {
  const bare = words.trim().replace(/(\.\.\.|…)$/, '').replace(/^https?:\/\//i, '').replace(/\/$/, '')
  const addr = uri.replace(/^https:\/\//i, '').toLowerCase()
  return bare !== '' && /[./]/.test(bare) && addr.startsWith(bare.toLowerCase()) ? uri : `${words} (${uri})`
}

/** A post's text as drawn: each https link of its facets as plain text with its address, by the facets' byte ranges, and
 *  what the facets say besides: whether one mentions an account, the addresses drawn, the tags. A range that does not fall
 *  on the text's characters draws the text as written, with no address. */
function textOf(text: string, facets: unknown): { text?: string; mention: boolean; addresses: string[]; tags: string[]; linksTo: string[] } {
  const list = (Array.isArray(facets) ? facets : []).slice(0, FACETS_MAX).filter(isObj)
  const features = (f: Record<string, unknown>) => (Array.isArray(f.features) ? f.features : []).filter(isObj)
  // every link's address as written, https or not: S2 reads them for another account's
  const linksTo = list.flatMap(f => features(f).filter(x => x.$type === LINK && typeof x.uri === 'string').map(x => (x.uri as string).trim()))
  const mention = list.some(f => features(f).some(x => x.$type === MENTION))
  const tags = list.flatMap(f => features(f).filter(x => x.$type === TAG).map(x => drawn(x.tag))).filter((t): t is string => t !== undefined)
  const bytes = encoder.encode(text)
  const links = list.flatMap(f => {
    const i = isObj(f.index) ? f.index : {}, s = i.byteStart, e = i.byteEnd
    const uri = features(f).filter(x => x.$type === LINK).map(x => publicSite(x.uri)).find(u => u !== undefined)
    return uri && Number.isInteger(s) && Number.isInteger(e) && (s as number) >= 0 && (s as number) < (e as number) && (e as number) <= bytes.length ? [{ s: s as number, e: e as number, uri }] : []
  }).sort((a, b) => a.s - b.s)
  let out = '', at = 0
  const addresses: string[] = []
  try {
    const decode = (a: number, b: number) => new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(a, b))
    for (const l of links) {
      if (l.s < at) continue // a range inside another is not read twice
      out += decode(at, l.s) + linkWords(decode(l.s, l.e), l.uri)
      addresses.push(l.uri); at = l.e
    }
    out += decode(at, bytes.length)
  } catch { out = text; addresses.length = 0 }
  const shown = drawn(out)
  // whole: the names check and the amount rule read it as it is; it is cut only when drawn (p7D's F1)
  return { ...(shown ? { text: shown } : {}), mention, addresses, tags, linksTo }
}

/** Whether an address leads to another account than `did` (S2): an at:// address of another authority, or a profile or post
 *  on bsky.app named by another DID or handle. `own`: the account's handles, as its DID document names them. */
export function elsewhere(uri: string, did: string, own: readonly string[]): boolean {
  const at = /^at:\/\/([^/?#]+)/i.exec(uri)
  // an address that cannot be decoded cannot be told to be the account's own: it is taken for another's (left out, counted)
  const decoded = (x: string) => { try { return decodeURIComponent(x).toLowerCase() } catch { return undefined } }
  if (at) { const who = decoded(at[1]!); return who === undefined || (who !== did.toLowerCase() && !own.includes(who)) }
  let u: URL
  try { u = new URL(uri) } catch { return false }
  if (!/^(www\.)?bsky\.app$/i.test(u.hostname)) return false
  const m = /^\/profile\/([^/]+)/.exec(u.pathname)
  if (!m) return false
  const who = decoded(m[1]!)
  return who === undefined || (who !== did.toLowerCase() && !own.includes(who))
}

/** A picture's blob as an image embed gives it (or the older form, `cid` beside `mimeType`): its CID, its kind and its size. */
function blobOf(v: unknown): { cid: string; mimeType: string; size?: number } | undefined {
  if (!isObj(v)) return undefined
  const ref = isObj(v.ref) ? v.ref.$link : v.cid, mimeType = typeof v.mimeType === 'string' ? v.mimeType.trim().toLowerCase() : ''
  if (typeof ref !== 'string' || !CID.test(ref) || !(PREVIEW_TYPES as readonly string[]).includes(mimeType)) return undefined
  return { cid: ref, mimeType, ...(typeof v.size === 'number' && Number.isFinite(v.size) ? { size: v.size } : {}) }
}

type Listed = { uri: string; rkey: string; value: Record<string, unknown> }
/** A post that passed every check, before its pictures are read. */
type Kept = { did: string; rkey: string; uri: string; text?: string; published: string; withAlt: { alt: string; blob?: { cid: string; mimeType: string; size?: number } }[]; noAlt: number; link?: { href: string; title?: string }; seePost: boolean }

/** The posts a news board draws: at most `spec.limit`, the newest first by record key, each passed by `check` (the names
 *  list on what is shown, the amount rule on the text as written) before it is kept. */
export async function readNews(spec: NewsSpec, deps: NewsDeps, check: (shown: Shown, text: string) => 'named' | 'amount' | null): Promise<News> {
  const { reader, guard } = deps
  const left: Record<NewsLeftOut, number> = { reply: 0, quote: 0, mention: 0, facets: 0, labelled: 0, undated: 0, empty: 0, named: 0, amount: 0, late: 0 }
  const images: ImagesLeft = { noAlt: 0, unkept: 0, noPictures: 0 }
  // the show rule decides what is read; the engine names no type past it
  if (!(deps.mayDraw ?? mayDraw)(POST)) { deps.say?.(`the show rule lists no ${POST}: nothing is read`); return { posts: [], left, images, stopped: false } }
  // one deadline over every read of the board
  const clock = deps.clock ?? Date.now, started = clock(), budget = deps.budgetMs ?? BOARD_READ_MS
  const late = () => clock() - started >= budget
  // a hard stop (p7D's F3, as on the Writing board): each read runs within what is left of the board's minute
  const LATE = Symbol('late')
  const within = async <T>(run: (signal: AbortSignal) => Promise<T>): Promise<T | typeof LATE> => {
    const ms = budget - (clock() - started)
    if (ms <= 0) return LATE
    const stop = new AbortController(), signal = guard.signal ? AbortSignal.any([guard.signal, stop.signal]) : stop.signal
    let timer: ReturnType<typeof setTimeout> | undefined
    const over = new Promise<typeof LATE>(r => { timer = setTimeout(() => { stop.abort(); r(LATE) }, ms) })
    try { return await Promise.race([run(signal), over]) } finally { clearTimeout(timer) }
  }
  const once = <T>(key: string, make: () => Promise<T>): Promise<T> => {
    let p = deps.cache.get(key) as Promise<T> | undefined
    if (!p) { p = make(); deps.cache.set(key, p) }
    return p
  }
  const opened = (did: string) => once(`news account ${did}`, async (): Promise<{ pds: string; alsoKnownAs?: string[] } | { problem: string }> => {
    try {
      const got = await within(signal => reader.resolveDid(did, { ...guard, signal }))
      return got === LATE ? { problem: 'Not read: the board\'s time to read ran out.' } : got
    } catch { return { problem: `Not read: ${did} could not be resolved.` } }
  })
  // a handle's DID, kept only where the handle's own https file names it and the DID's document names the handle back
  const didOfHandle = (handle: string) => once(`news handle ${handle}`, async (): Promise<string | undefined> => {
    if (!reader.bytes || !HANDLE.test(handle)) return undefined
    let said: string | undefined
    try { const got = await within(signal => reader.bytes!(`https://${handle}/.well-known/atproto-did`, { ...guard, signal }, { maxBytes: PROOF_BYTES_MAX, signal })); said = got !== LATE && 'bytes' in got ? new TextDecoder().decode(got.bytes).trim() : undefined } catch { said = undefined }
    if (!said || !DID_SAID.test(said)) return undefined
    const at = await opened(said)
    return 'problem' in at || !(at.alsoKnownAs ?? []).some(a => a.toLowerCase() === `at://${handle}`) ? undefined : said
  })
  // M1 (p7D, NEWS, p7C's READ RULED): the account's profile, read first; one that asks not to be shown to people who are not
  // signed in, or that cannot be read, gives nothing of the account. Only a profile that is not there is no such ask.
  const profileBars = (did: string) => once(`news profile ${did}`, async (): Promise<'hidden' | 'unread' | undefined> => {
    const at = await opened(did)
    if ('problem' in at) return 'unread'
    try {
      const got = await within(signal => reader.json(`${at.pds}/xrpc/com.atproto.repo.getRecord?${new URLSearchParams({ repo: did, collection: PROFILE, rkey: 'self' })}`, { ...guard, signal }, { maxBytes: ANSWER_BYTES_MAX, signal }))
      if (got === LATE) return 'unread'
      if ('problem' in got) {
        // only a profile that is not there is no such ask: a 400, and the account, described, holds no profile collection
        if (!('status' in got) || got.status !== 400) return 'unread'
        const repo = await within(signal => reader.json(`${at.pds}/xrpc/com.atproto.repo.describeRepo?${new URLSearchParams({ repo: did })}`, { ...guard, signal }, { maxBytes: ANSWER_BYTES_MAX, signal }))
        return repo !== LATE && 'json' in repo && noProfileIn(repo.json) ? undefined : 'unread'
      }
      return 'json' in got && isObj(got.json) ? (hidesFromLoggedOut(got.json.value) ? 'hidden' : undefined) : 'unread'
    } catch { return 'unread' }
  })
  const page = (did: string, cursor: string | undefined, size: number) => once(`news list ${did} ${cursor ?? ''} ${size}`, async (): Promise<{ records: Listed[]; cursor?: string } | { problem: string }> => {
    const at = await opened(did)
    if ('problem' in at) return { problem: at.problem }
    let body: Record<string, unknown>
    try {
      const got = await within(signal => reader.json(`${at.pds}/xrpc/com.atproto.repo.listRecords?${new URLSearchParams({ repo: did, collection: POST, limit: String(size), ...(cursor ? { cursor } : {}) })}`, { ...guard, signal }, { maxBytes: ANSWER_BYTES_MAX, signal }))
      if (got === LATE) return { problem: 'Not read: the board\'s time to read ran out.' }
      if ('problem' in got) return { problem: got.problem }
      if (!('json' in got) || !isObj(got.json)) return { problem: 'Not read: its server did not answer JSON.' }
      body = got.json
    } catch { return { problem: 'Not read: its server could not be read.' } }
    if (!Array.isArray(body.records)) return { problem: 'Not read: its server did not answer a list of records.' }
    const prefix = `at://${did}/${POST}/`, records: Listed[] = []
    for (const r of body.records) {
      if (!isObj(r) || typeof r.uri !== 'string' || !r.uri.startsWith(prefix) || r.uri.length === prefix.length) return { problem: 'Not read: its server answered for another repository.' }
      records.push({ uri: r.uri, rkey: r.uri.slice(prefix.length), value: isObj(r.value) ? r.value : {} })
    }
    const next = typeof body.cursor === 'string' && body.cursor !== '' ? body.cursor : undefined
    return { records, ...(next ? { cursor: next } : {}) }
  })

  // S2: the account's own names, a link to which is its own: its handles that its DID document names and whose own file
  // names the DID back (a DID document alone can claim any handle)
  const ownNames = new Map<string, string[]>()
  const ownNamesOf = async (did: string): Promise<string[]> => {
    const at = await opened(did)
    if ('problem' in at) return []
    const out: string[] = []
    for (const a of (at.alsoKnownAs ?? []).filter(x => x.startsWith('at://')).slice(0, 5)) {
      const h = a.slice(5).toLowerCase()
      if (HANDLE.test(h) && await didOfHandle(h) === did) out.push(h)
    }
    return out
  }
  // one record, judged: why it is left out, or the post it is
  const judge = (did: string, r: Listed): NewsLeftOut | Kept => {
    const v = r.value, embed = isObj(v.embed) ? v.embed : undefined, type = embed?.$type
    if (v.reply !== undefined && v.reply !== null) return 'reply'
    if (typeof type === 'string' && QUOTES.has(type)) return 'quote'
    // S1: more facets than a page reads: never drawn with its tail unread
    if (Array.isArray(v.facets) && v.facets.length > FACETS_MAX) return 'facets'
    const raw = typeof v.text === 'string' ? v.text : '', t = textOf(raw, v.facets)
    // S2: a link to another account's profile or post names somebody else, as a mention does
    const ext = isObj(embed) && type === EXTERNAL && isObj(embed.external) && typeof embed.external.uri === 'string' ? [embed.external.uri] : []
    if ([...t.linksTo, ...ext].some(u => elsewhere(u, did, ownNames.get(did) ?? []))) return 'mention'
    if (t.mention || (Array.isArray(v.entities) && v.entities.some(e => isObj(e) && e.type === 'mention'))) return 'mention'
    if (labelled(v.labels)) return 'labelled'
    const published = when(v.createdAt)
    if (!TID.test(r.rkey) || !published || Date.parse(published) > deps.now) return 'undated'
    let seePost = embed !== undefined, noAlt = 0, link: Kept['link']
    const withAlt: Kept['withAlt'] = []
    if (type === IMAGES) {
      const all = (Array.isArray(embed!.images) ? embed!.images : []).filter(isObj)
      seePost = all.length > IMAGES_MAX
      for (const im of all.slice(0, IMAGES_MAX)) {
        const alt = drawn(im.alt), blob = blobOf(im.image)
        if (alt) withAlt.push({ alt, ...(blob ? { blob } : {}) }); else noAlt++
      }
    } else if (type === EXTERNAL) {
      const ex = isObj(embed!.external) ? embed!.external : {}, href = publicSite(ex.uri), title = drawn(ex.title)
      if (href) { link = { href, ...(title ? { title } : {}) }; seePost = false }
    }
    if (!t.text && withAlt.length === 0 && !link) return 'empty'
    const tags = [...new Set([...(Array.isArray(v.tags) ? v.tags.slice(0, TAGS_MAX).map(drawn) : []), ...t.tags].filter((x): x is string => x !== undefined))]
    const refused = check({ ...(t.text ? { text: t.text } : {}), alts: withAlt.map(i => i.alt), ...(link?.title ? { linkTitle: link.title } : {}), tags, addresses: [...t.addresses, ...(link ? [link.href] : [])] }, raw)
    if (refused) return refused
    // the cut comes after the check has read the whole text and title (p7D's F1, on every board that cuts)
    return { did, rkey: r.rkey, uri: r.uri, ...(t.text ? { text: cut(t.text, TEXT_MAX) } : {}), published, withAlt, noAlt, ...(link ? { link: { href: link.href, ...(link.title ? { title: cut(link.title, LINK_TITLE_MAX) } : {}) } } : {}), seePost }
  }

  // each account named, read a page at a time until it gives as many posts as the board draws
  const found = new Map<string, Kept>()
  let stopped = false
  for (const [i, name] of spec.accounts.entries()) {
    if (late()) { deps.say?.(`the account named ${ordinal(i + 1)} is not read: the board's time to read ran out`); continue }
    const did = name.startsWith('did:') ? name : await didOfHandle(name)
    if (!did) { deps.say?.(`the account named ${ordinal(i + 1)} is not read: its handle is not tied to a DID both ways (its own https file names the DID, and the DID's document names the handle back): write the account's DID in the file instead`); continue }
    const barred = await profileBars(did)
    if (!barred) ownNames.set(did, await ownNamesOf(did))
    if (barred) { deps.say?.(`the account named ${ordinal(i + 1)} is not read: ${barred === 'hidden' ? 'its profile asks not to be shown to people who are not signed in' : 'its profile could not be read'}`); continue }
    let cursor: string | undefined, read = 0, kept = 0
    const seen = new Set<string>()
    do {
      const got = await page(did, cursor, Math.min(reader.pageLimit, READS_MAX - read))
      if ('problem' in got) { deps.say?.(`the account named ${ordinal(i + 1)} is not read: ${toldProblem(got.problem)}`); break }
      const fresh = got.records.filter(r => !seen.has(r.uri))
      if (got.cursor && fresh.length === 0) { deps.say?.(`the account named ${ordinal(i + 1)} is read in part: its server answered the same records again, and not the next`); cursor = undefined; break }
      for (const r of fresh) {
        seen.add(r.uri); read++
        const j = judge(did, r)
        if (typeof j === 'string') left[j]++
        else if (!found.has(j.uri)) { found.set(j.uri, j); kept++ }
      }
      cursor = got.cursor
    } while (cursor && kept < spec.limit && read < READS_MAX && !late())
    if (cursor && kept < spec.limit && read >= READS_MAX) stopped = true
  }

  // the newest first by record key, across the accounts; the pictures of those drawn read, each once
  const ordered = [...found.values()].sort((a, b) => (a.rkey < b.rkey ? 1 : a.rkey > b.rkey ? -1 : a.uri.localeCompare(b.uri)))
  const posts: NewsPost[] = []
  for (const [k, c] of ordered.entries()) {
    if (posts.length >= spec.limit) break
    if (late()) { left.late += Math.min(ordered.length - k, spec.limit - posts.length); break }
    let seePost = c.seePost || c.noAlt > 0
    images.noAlt += c.noAlt
    const drawnPictures: { src: string; alt: string }[] = []
    for (const im of c.withAlt) {
      if (!deps.picture) { images.noPictures++; seePost = true; continue }
      const at = await opened(c.did)
      if (!im.blob || (im.blob.size !== undefined && im.blob.size > IMAGE_BYTES_MAX) || 'problem' in at) { images.unkept++; seePost = true; continue }
      // S3: inside the board's minute, the read stopped by its signal when the minute runs out
      const url = `${at.pds}/xrpc/com.atproto.sync.getBlob?${new URLSearchParams({ did: c.did, cid: im.blob.cid })}`, mimeType = im.blob.mimeType
      const src = await within(signal => deps.picture!({ url, mimeType, of: 'post', signal }))
      if (src === LATE || !src) { images.unkept++; seePost = true; continue }
      drawnPictures.push({ src, alt: im.alt })
    }
    posts.push({ uri: c.uri, ...(c.text ? { text: c.text } : {}), href: `https://bsky.app/profile/${c.did}/post/${c.rkey}`, published: c.published,
      ...(drawnPictures.length > 0 ? { pictures: drawnPictures } : {}), ...(c.link ? { link: c.link } : {}), ...(seePost ? { seePost: true as const } : {}) })
  }
  return { posts, left, images, stopped }
}
