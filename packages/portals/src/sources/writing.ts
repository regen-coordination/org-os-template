/** Writing (Portals 0.4.7; DESIGN in docs/temp/2026-12-23-writing-board, as p7D ruled it, 23 Dec 2026): posts people wrote
 *  in their own tools, standard.site's `site.standard.document`, read from the accounts that hold them. Lexicons read at
 *  source (the published `com.atproto.lexicon.schema` records and standard.site/docs/lexicons, 23 Dec 2026). The show rule
 *  0.4.0 decides that a page may draw a document and read a publication for its name and address; nothing here admits a
 *  type past it. A page calls the board "Writing".
 *
 *  What it reads, through the account reader it is handed (guarded: public https only, no redirect, a size cap, a deadline):
 *  - a named publication: its record, and the documents on the publication's own account whose `site` is its address. AT
 *    Proto has no lookup of a publication's documents without an index, so those written on other accounts are not found
 *    (the README says so);
 *  - a named account (a DID, or a handle its own https file names): every document on it, each with its own publication;
 *  - at most READS_MAX documents of an account, the newest of those drawn where it holds more, and said;
 *  - a post's address: its publication's `url`, or its loose `site`, with its `path` after it. No path, an address that is
 *    not a public https one, or a publication that cannot be read: no address, the post left out and counted;
 *  - verification: a publication by its well-known file (`/.well-known/site.standard.publication`, its path below a root),
 *    read once a build, answering its address. A loose post: (i) where its account holds a publication at that site, read
 *    as that publication's and verified by it; (ii) else by its own page, read once, at most as many pages as the board
 *    draws, verified where a `<link rel="site.standard.document">` names the post's own address. A post that passes neither
 *    is drawn marked, never as the group's own. A publication on another account than the post's is read for its name and
 *    address only: its well-known file never verifies a post it did not write, which is checked by its own page;
 *  - its writer: the account it is on, by the handle its DID document gives, verified both ways (alsoKnownAs and the
 *    handle's own file), or by nothing. Never a display name, never `contributors`.
 *  Left: `coverImage`, `textContent`, `content`, `contributors`, `updatedAt`, `bskyPostRef`, `links`; of a publication its
 *  `description`, `icon`, `basicTheme` and `preferences`.
 *  Left out and counted, never named: a self-label (`labels`, on the post or its publication), a `publishedAt` to come or
 *  none, no title, no address, and what the check it is handed refuses (the names list, the amount rule). */
import { keptAddress, PUBLICATION, PUBLICATION_URI, wellKnownPlace } from '../discover.ts'
import { HANDLE, type WritingSpec } from '../shape.ts'
import { mayDraw, withoutReorders, withoutUnseen } from '../showRule.ts'
import { ANSWER_BYTES_MAX, READS_MAX, toldProblem, type AccountGuard, type AccountReader } from './account.ts'

export const DOCUMENT = 'site.standard.document'
/** How long a post's description is drawn, cut to it; the tags drawn; the most bytes a well-known file, a handle's file and a
 *  post's own page may weigh; the most publications one board reads. */
export const DESCRIPTION_MAX = 280, TITLE_MAX = 120, NAME_MAX = 60, TAGS_DRAWN = 3, TAG_LENGTH_MAX = 128, PROOF_BYTES_MAX = 2048, PAGE_BYTES_MAX = 256 * 1024, PUBLICATIONS_MAX = 50
/** The time one board's reads may take, all of them together (p7D's n3): past it nothing more is read, and what is left is
 *  counted. Each read's own deadline is what is left of this (p7C's last pass, F3), so it is a hard stop. */
export const BOARD_READ_MS = 60_000

/** One post as a board may draw it, once the check passed it: nothing else of its record. */
export interface Post {
  uri: string; title: string; description?: string; published: string; tags?: string[]
  /** Its address: the publication's url (or the loose site) and its path. */
  href: string
  /** Its publication's name, or the loose site's host. */
  from: string
  /** The writer's handle, verified both ways; none where it is not. */
  handle?: string
  /** Whether its publication's well-known file, or its own page, ties back to it. */
  verified: boolean
}
/** Why a post is left out, each counted. */
export type LeftOut = 'labelled' | 'undated' | 'untitled' | 'unaddressed' | 'named' | 'amount' | 'unlisted' | 'late'
/** What one board read: the posts it draws, the newest first, what it left out, and whether an account held more than read. */
export interface Writing { posts: Post[]; left: Record<LeftOut, number>; stopped: boolean }
export interface WritingDeps {
  reader: AccountReader; guard: AccountGuard
  /** The build's reads, each once: an account, a list, a publication, a well-known file, a handle. */
  cache: Map<string, Promise<unknown>>
  /** Now, as a time: a post published after it is to come. */
  now: number
  /** Told, in a sentence, a name the file gives that could not be read. */
  say?: (sentence: string) => void
  /** Which collections a page may draw: the show rule's, unless a test hands another (p7D's n1). */
  mayDraw?: (collection: string) => boolean
  /** The time the board's reads may take together, and the clock it is measured by (p7D's n3). */
  budgetMs?: number
  clock?: () => number
}

const HTTPS = /^https:\/\/[^\s/]+(\/\S*)?$/
const ISO = /^\d{4}-\d{2}-\d{2}(T[\d:.]+(Z|[+-]\d{2}:\d{2}))?$/
const DID_SAID = /^did:(plc:[a-z2-7]{24}|web:[a-z0-9.-]+)$/
const AT = /^at:\/\/(did:[a-z]+:[A-Za-z0-9._:%-]+)\/([a-z][a-z0-9.-]*)\/([A-Za-z0-9._:~-]{1,512})$/
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
/** A string as drawn: without what turns or hides what is around it, its spaces one, and something seen in it. */
const drawn = (v: unknown): string | undefined => {
  if (typeof v !== 'string') return undefined
  const s = withoutReorders(v).replace(/\s+/g, ' ').trim()
  return s !== '' && withoutUnseen(s).trim() !== '' ? s : undefined
}
const when = (v: unknown): string | undefined => { const s = typeof v === 'string' ? v.trim() : ''; return ISO.test(s) && !Number.isNaN(Date.parse(s)) ? s : undefined }
/** An address a page may link and read: https, a name and not a number, no port and no login. */
function publicSite(v: unknown): URL | undefined {
  if (typeof v !== 'string' || !HTTPS.test(v)) return undefined
  try { const u = new URL(v); return /^([a-z0-9-]+\.)+[a-z][a-z0-9-]*$/.test(u.hostname) && !u.port && !u.username && !u.password ? u : undefined } catch { return undefined }
}
/** Its publication's address (or its loose site) with its path after it, on the same host, or nothing. */
function addressOf(base: string, path: unknown): string | undefined {
  if (typeof path !== 'string' || path.trim() === '') return undefined
  const p = path.trim(), href = `${keptAddress(base)}${p.startsWith('/') ? '' : '/'}${p}`, u = publicSite(href)
  return u && u.host === new URL(base).host ? href : undefined
}
/** The profile an account keeps, and the self-label on it that asks not to be shown to people who are not signed in (M1). */
export const PROFILE = 'app.bsky.actor.profile', NOT_SIGNED_IN = '!no-unauthenticated'
/** Whether an account's description (com.atproto.repo.describeRepo) says it holds no profile: its collections are a list
 *  of strings and the profile's is not among them. Anything else is not that. */
export function noProfileIn(body: unknown): boolean {
  const c = body && typeof body === 'object' ? (body as { collections?: unknown }).collections : undefined
  return Array.isArray(c) && c.every(x => typeof x === 'string') && !c.includes(PROFILE)
}

export const hidesFromLoggedOut = (value: unknown): boolean =>
  isObj(value) && isObj(value.labels) && Array.isArray(value.labels.values) && value.labels.values.some(l => isObj(l) && l.val === NOT_SIGNED_IN)
/** Whether a record carries a self-label: any `labels` but an empty list of them. */
const labelled = (v: unknown): boolean => v !== undefined && v !== null && !(isObj(v) && Array.isArray(v.values) && v.values.length === 0)
/** Cut to `max` characters, the last an ellipsis, as other boards cut (0.4.7: a description at 280, a title at 120, a
 *  publication's name at 60, as the Datasets board cuts its titles). */
const cut = (s: string, max = DESCRIPTION_MAX): string => { const cs = [...s]; return cs.length > max ? `${cs.slice(0, max - 1).join('').trimEnd()}…` : s }
function tagsOf(v: unknown): string[] | undefined {
  if (!Array.isArray(v)) return undefined
  const tags = [...new Set(v.slice(0, 20).map(drawn).filter((t): t is string => t !== undefined && t.length <= TAG_LENGTH_MAX))].slice(0, TAGS_DRAWN)
  return tags.length > 0 ? tags : undefined
}
const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`
const said = (n: number, one: string, many: string) => `${n} ${n === 1 ? `post is left out: ${one}` : `posts are left out: ${many}`}`
/** The build's sentences for what a board left out, by why: counts, never a title. */
export function leftOutSaid(left: Record<LeftOut, number>): string[] {
  const out: string[] = []
  if (left.labelled) out.push(said(left.labelled, 'it carries a self-label', 'they carry a self-label'))
  if (left.undated) out.push(said(left.undated, 'its date is in the future or not a date', 'their date is in the future or not a date'))
  if (left.untitled) out.push(said(left.untitled, 'it has no title', 'they have no title'))
  if (left.unaddressed) out.push(said(left.unaddressed, 'no address to read it at', 'no address to read them at'))
  if (left.named) out.push(said(left.named, 'the name check refused its words', 'the name check refused their words'))
  if (left.amount) out.push(said(left.amount, 'its title or description states an amount of money', 'their title or description states an amount of money'))
  if (left.unlisted) out.push(said(left.unlisted, 'its publication, on another account, asks not to be listed', 'their publication, on another account, asks not to be listed'))
  if (left.late) out.push(said(left.late, 'the board\'s time to read ran out', 'the board\'s time to read ran out'))
  return out
}

type Listed = { uri: string; value: Record<string, unknown> }
/** What a post's record writes, before drawing: the checks read it too (M2). */
export type Raw = { title?: string; description?: string; name?: string }
type Pub = { uri: string; did: string; url: string; name: string; /** Its name as the record writes it (M2). */ rawName: string; labelled: boolean; /** Its showInDiscover says false. */ quiet: boolean }

/** The posts a writing board draws: at most `spec.limit`, the newest first, each passed by `check` before it is verified. */
export async function readWriting(spec: WritingSpec, deps: WritingDeps, check: (post: Omit<Post, 'verified'>, raw: Raw) => 'named' | 'amount' | null): Promise<Writing> {
  const { reader, guard } = deps
  // n1: the show rule decides what is read, collection by collection; the engine names no type past it
  const may = deps.mayDraw ?? mayDraw, documents = may(DOCUMENT), publications = may(PUBLICATION)
  // n3: one deadline over every read of the board
  const clock = deps.clock ?? Date.now, started = clock(), budget = deps.budgetMs ?? BOARD_READ_MS
  const late = () => clock() - started >= budget
  // F3: a hard stop: each read's own deadline is what is left of the board's, so the board never runs past it by more
  // than the moment a read takes to stop
  const LATE = Symbol('late')
  const within = async <T>(run: (signal: AbortSignal) => Promise<T>): Promise<T | typeof LATE> => {
    const ms = budget - (clock() - started)
    if (ms <= 0) return LATE
    const stop = new AbortController(), signal = guard.signal ? AbortSignal.any([guard.signal, stop.signal]) : stop.signal
    let timer: ReturnType<typeof setTimeout> | undefined
    const over = new Promise<typeof LATE>(r => { timer = setTimeout(() => { stop.abort(); r(LATE) }, ms) })
    try { return await Promise.race([run(signal), over]) } finally { clearTimeout(timer) }
  }
  const left: Record<LeftOut, number> = { labelled: 0, undated: 0, untitled: 0, unaddressed: 0, named: 0, amount: 0, unlisted: 0, late: 0 }
  if (!documents) { deps.say?.(`the show rule lists no ${DOCUMENT}: nothing is read`); return { posts: [], left, stopped: false } }
  const once = <T>(key: string, make: () => Promise<T>): Promise<T> => {
    let p = deps.cache.get(key) as Promise<T> | undefined
    if (!p) { p = make(); deps.cache.set(key, p) }
    return p
  }
  const text = async (url: string, maxBytes: number): Promise<string | undefined> => {
    if (!reader.bytes) return undefined
    try {
      const got = await within(signal => reader.bytes!(url, { ...guard, signal }, { maxBytes, signal }))
      return got !== LATE && 'bytes' in got ? new TextDecoder().decode(got.bytes) : undefined
    } catch { return undefined }
  }
  const opened = (did: string) => once(`account ${did}`, async (): Promise<{ pds: string; alsoKnownAs?: string[] } | { problem: string }> => {
    try {
      const got = await within(signal => reader.resolveDid(did, { ...guard, signal }))
      return got === LATE ? { problem: `Not read: the board's time to read ran out.` } : got
    } catch { return { problem: `Not read: ${did} could not be resolved.` } }
  })
  const didOfHandle = (handle: string) => once(`handle ${handle}`, async () => { const t = (await text(`https://${handle}/.well-known/atproto-did`, PROOF_BYTES_MAX))?.trim(); return t && DID_SAID.test(t) ? t : undefined })
  // the handle its DID document gives first, kept only where the handle's own file names the DID back
  const handleOf = (did: string) => once(`writer ${did}`, async () => {
    const at = await opened(did)
    if ('problem' in at) return undefined
    const first = (at.alsoKnownAs ?? []).find(a => a.startsWith('at://'))?.slice(5).toLowerCase()
    return first && HANDLE.test(first) && await didOfHandle(first) === did ? first : undefined
  })
  const ask = async (did: string, method: string, query: Record<string, string>, maxBytes: number): Promise<{ body: Record<string, unknown> } | { problem: string; status?: number }> => {
    const at = await opened(did)
    if ('problem' in at) return { problem: at.problem }
    try {
      const got = await within(signal => reader.json(`${at.pds}/xrpc/${method}?${new URLSearchParams(query)}`, { ...guard, signal }, { maxBytes, signal }))
      if (got === LATE) return { problem: 'Not read: the board\'s time to read ran out.' }
      if ('problem' in got) return { problem: got.problem, ...('status' in got && got.status !== undefined ? { status: got.status } : {}) }
      return 'json' in got && isObj(got.json) ? { body: got.json } : { problem: 'Not read: its server did not answer JSON.' }
    } catch { return { problem: 'Not read: its server could not be read.' } }
  }
  // M1 (p7D, NEWS, p7C's READ RULED): the account's profile, read before its posts; one that asks not to be shown to people
  // who are not signed in, or that cannot be read, gives nothing of the account. Only a profile that is not there is no
  // such ask: the read answers 400 and the account, described, holds no profile collection (the reader does not keep the
  // error's name, so the account's own list of collections says it); any other answer is "could not be read".
  const profileBars = (did: string) => once(`profile ${did}`, async (): Promise<'hidden' | 'unread' | undefined> => {
    const got = await ask(did, 'com.atproto.repo.getRecord', { repo: did, collection: PROFILE, rkey: 'self' }, ANSWER_BYTES_MAX)
    if ('problem' in got) {
      if (got.status !== 400) return 'unread'
      const repo = await ask(did, 'com.atproto.repo.describeRepo', { repo: did }, ANSWER_BYTES_MAX)
      return 'problem' in repo || !noProfileIn(repo.body) ? 'unread' : undefined
    }
    return hidesFromLoggedOut(got.body.value) ? 'hidden' : undefined
  })
  // every page of one kind, up to `max`: the records, and whether the account holds more
  const listed = (did: string, collection: string, max: number) => once(`list ${did} ${collection} ${max}`, async (): Promise<{ records: Listed[]; more: boolean } | { problem: string }> => {
    const out: Listed[] = [], seen = new Set<string>(), prefix = `at://${did}/${collection}/`
    let cursor: string | undefined
    do {
      const got = await ask(did, 'com.atproto.repo.listRecords', { repo: did, collection, limit: String(Math.min(reader.pageLimit, max - out.length)), ...(cursor ? { cursor } : {}) }, ANSWER_BYTES_MAX)
      if ('problem' in got) return { problem: got.problem }
      const { body } = got
      if (!Array.isArray(body.records)) return { problem: 'Not read: its server did not answer a list of records.' }
      const fresh: Listed[] = []
      for (const r of body.records) {
        if (!isObj(r) || typeof r.uri !== 'string' || !r.uri.startsWith(prefix) || r.uri.length === prefix.length) return { problem: 'Not read: its server answered for another repository.' }
        if (!seen.has(r.uri)) { seen.add(r.uri); fresh.push({ uri: r.uri, value: isObj(r.value) ? r.value : {} }) }
      }
      cursor = typeof body.cursor === 'string' && body.cursor !== '' ? body.cursor : undefined
      if (cursor && fresh.length === 0) return { problem: 'Not read: its server answered the same records again, and not the next.' }
      out.push(...fresh)
    } while (cursor && out.length < max && !late())
    return { records: out.slice(0, max), more: cursor !== undefined }
  })
  const pubOf = (did: string, uri: string, value: Record<string, unknown>): Pub | undefined => {
    const name = drawn(value.name), site = publicSite(value.url)
    return name && site ? { uri, did, url: keptAddress(site.href), name, rawName: value.name as string, labelled: labelled(value.labels), quiet: isObj(value.preferences) && value.preferences.showInDiscover === false } : undefined
  }
  const publication = (uri: string) => once(`publication ${uri}`, async (): Promise<Pub | undefined> => {
    const m = AT.exec(uri)
    if (!publications || !m || !PUBLICATION_URI.test(uri)) return undefined
    const got = await ask(m[1]!, 'com.atproto.repo.getRecord', { repo: m[1]!, collection: PUBLICATION, rkey: m[3]! }, PROOF_BYTES_MAX * 32)
    return 'problem' in got || got.body.uri !== uri || !isObj(got.body.value) ? undefined : pubOf(m[1]!, uri, got.body.value)
  })
  // the publications an account holds, for a loose post at one of their sites (ruling 4 i): one page
  const publicationsOn = (did: string) => once(`publications ${did}`, async (): Promise<Pub[]> => {
    if (!publications) return []
    const got = await listed(did, PUBLICATION, 100)
    return 'problem' in got ? [] : got.records.map(r => pubOf(did, r.uri, r.value)).filter((p): p is Pub => p !== undefined)
  })
  const proven = (pub: Pub) => once(`proof ${pub.uri}`, async () => (await text(wellKnownPlace(pub.url).at, PROOF_BYTES_MAX))?.trim() === pub.uri)

  // what the file names, read: each post once, by its address
  const found = new Map<string, Listed & { did: string }>()
  let stopped = false
  const tooLate = (what: string, i: number) => { deps.say?.(`the ${what} named ${ordinal(i + 1)} is not read: the board's time to read ran out`) }
  for (const [i, uri] of (spec.publications ?? []).entries()) {
    if (late()) { tooLate('publication', i); continue }
    const did = AT.exec(uri)![1]!, pub = await publication(uri)
    if (!pub) { deps.say?.(`the publication named ${ordinal(i + 1)} is not read: its record could not be read, or names no https address and no name`); continue }
    const barred = await profileBars(did)
    if (barred) { deps.say?.(`the publication named ${ordinal(i + 1)} is not read: ${barred === 'hidden' ? 'its account\'s profile asks not to be shown to people who are not signed in' : 'its account\'s profile could not be read'}`); continue }
    const got = await listed(did, DOCUMENT, READS_MAX)
    if ('problem' in got) { deps.say?.(`the publication named ${ordinal(i + 1)} is not read: ${toldProblem(got.problem)}`); continue }
    stopped ||= got.more
    for (const r of got.records) if (r.value.site === uri && !found.has(r.uri)) found.set(r.uri, { ...r, did })
  }
  for (const [i, name] of (spec.accounts ?? []).entries()) {
    if (late()) { tooLate('account', i); continue }
    const did = name.startsWith('did:') ? name : await didOfHandle(name)
    if (!did) { deps.say?.(`the account named ${ordinal(i + 1)} is not read: its handle's own file names no DID`); continue }
    const barred = await profileBars(did)
    if (barred) { deps.say?.(`the account named ${ordinal(i + 1)} is not read: ${barred === 'hidden' ? 'its profile asks not to be shown to people who are not signed in' : 'its profile could not be read'}`); continue }
    const got = await listed(did, DOCUMENT, READS_MAX)
    if ('problem' in got) { deps.say?.(`the account named ${ordinal(i + 1)} is not read: ${toldProblem(got.problem)}`); continue }
    stopped ||= got.more
    for (const r of got.records) if (!found.has(r.uri)) found.set(r.uri, { ...r, did })
  }

  const dated: { r: Listed & { did: string }; title: string; published: string }[] = []
  for (const r of found.values()) {
    const published = when(r.value.publishedAt), title = drawn(r.value.title)
    if (labelled(r.value.labels)) left.labelled++
    else if (!published || Date.parse(published) > deps.now) left.undated++
    else if (!title) left.untitled++
    else dated.push({ r, title, published })
  }
  // by the instant, not the text: two days written with different offsets still go in their order
  dated.sort((a, b) => Date.parse(b.published) - Date.parse(a.published) || a.r.uri.localeCompare(b.r.uri))

  const posts: Post[] = [], pubsRead = new Set<string>()
  let pagesRead = 0
  for (const [k, { r, title, published }] of dated.entries()) {
    if (posts.length >= spec.limit) break
    if (late()) { left.late += Math.min(dated.length - k, spec.limit - posts.length); break }
    const site = r.value.site
    let pub: Pub | undefined, base: string | undefined, from: string | undefined
    if (typeof site === 'string' && site.startsWith('at://')) {
      if (!pubsRead.has(site) && pubsRead.size >= PUBLICATIONS_MAX) { left.unaddressed++; continue }
      pubsRead.add(site)
      pub = await publication(site)
      if (!pub) { left.unaddressed++; continue }
      base = pub.url; from = pub.name
    } else {
      const loose = publicSite(site)
      if (!loose) { left.unaddressed++; continue }
      // a publication of the post's own account at that site reads it as that publication's (ruling 4 i)
      pub = (await publicationsOn(r.did)).find(p => p.url === keptAddress(loose.href))
      base = pub ? pub.url : keptAddress(loose.href); from = pub ? pub.name : loose.hostname.replace(/^www\./, '')
    }
    if (pub?.labelled) { left.labelled++; continue }
    // n2: the file named this account, not that publication; one on another account that asks not to be listed is not drawn
    if (pub && pub.did !== r.did && pub.quiet) { left.unlisted++; continue }
    const href = addressOf(base, r.value.path)
    if (!href) { left.unaddressed++; continue }
    const description = drawn(r.value.description), tags = tagsOf(r.value.tags), handle = await handleOf(r.did)
    const post: Omit<Post, 'verified'> = { uri: r.uri, title, ...(description ? { description } : {}), published, ...(tags ? { tags } : {}), href, from, ...(handle ? { handle } : {}) }
    // F1: the names check and the amount rule read the whole title, description and name as read; the cut comes after
    // M2: the checks read the text as drawn (post) and as the record writes it (raw)
    const refused = check(post, { title: typeof r.value.title === 'string' ? r.value.title : undefined, description: typeof r.value.description === 'string' ? r.value.description : undefined, name: pub?.rawName })
    if (refused) { left[refused]++; continue }
    // verified by its publication's well-known file, else by its own page, read once, as many as the board draws (ruling 4 ii).
    // The well-known file vouches for the publication, not for a post another account wrote naming it: a publication on
    // another account than the post's counts for its name and address only, and the post is checked by its own page.
    let verified = false
    if (pub && pub.did === r.did) verified = await proven(pub)
    // its own page vouches only as read from its canonical address: the engine's own, with no query and no fragment, so a
    // page that echoes what it is asked cannot be made to vouch (p7C's read, S1)
    else if (pagesRead < spec.limit && !/[?#]/.test(href)) { pagesRead++; verified = tiesBack(await text(href, PAGE_BYTES_MAX), r.uri) }
    posts.push({ ...post, title: cut(title, TITLE_MAX), ...(description ? { description: cut(description) } : {}), ...(from !== undefined ? { from: cut(from, NAME_MAX) } : {}), verified })
  }
  return { posts, left, stopped }
}

/** Whether a page's own `<link rel="site.standard.document" href="at://…">` names the post's address: read in its head
 *  only (up to `</head>` or `<body`, none where neither comes), with its comments, scripts, styles and templates taken out
 *  first, so text a page echoes or carries for a script never counts (p7C's read, S1). */
export function tiesBack(page: string | undefined, uri: string): boolean {
  if (page === undefined) return false
  const tags = headTags(page)
  return tags !== undefined && tags.some(t => t.name === 'link' && (t.attrs.get('rel') ?? '').toLowerCase().split(/\s+/).includes('site.standard.document') && t.attrs.get('href') === uri)
}

/** The elements of a page's head, parsed as elements (p7C's last pass, F2): a tag's attributes read to their closing
 *  quote, so text inside another tag's attribute is never a tag; comments, bogus comments (`<!…>`, `<?…>`) and the raw
 *  text of script, style, template, noscript, textarea and title are passed over. Undefined where the head never ends (no
 *  `</head>` and no `<body>`): such a page vouches for nothing. */
const RAW_TEXT = new Set(['script', 'style', 'template', 'noscript', 'textarea', 'title'])
export function headTags(page: string): { name: string; attrs: Map<string, string> }[] | undefined {
  const out: { name: string; attrs: Map<string, string> }[] = [], n = page.length
  let i = 0
  while (i < n) {
    const lt = page.indexOf('<', i)
    if (lt < 0) return undefined
    if (page.startsWith('<!--', lt)) { const e = page.indexOf('-->', lt + 4); if (e < 0) return undefined; i = e + 3; continue }
    const c = page[lt + 1]
    if (c === '!' || c === '?') { const e = page.indexOf('>', lt); if (e < 0) return undefined; i = e + 1; continue }
    if (c === '/') {
      const m = /^<\/([a-zA-Z][a-zA-Z0-9-]*)/.exec(page.slice(lt, lt + 64))
      if (m && m[1]!.toLowerCase() === 'head') return out
      const e = page.indexOf('>', lt); if (e < 0) return undefined; i = e + 1; continue
    }
    const m = /^<([a-zA-Z][a-zA-Z0-9-]*)/.exec(page.slice(lt, lt + 64))
    if (!m) { i = lt + 1; continue }
    const name = m[1]!.toLowerCase(), attrs = new Map<string, string>()
    let j = lt + m[0].length
    for (;;) {
      while (j < n && /[\s/]/.test(page[j]!)) j++
      if (j >= n) return undefined
      if (page[j] === '>') { j++; break }
      const a = /^[^\s/>=]+/.exec(page.slice(j, j + 256))
      if (!a) { j++; continue }
      const key = a[0].toLowerCase()
      j += a[0].length
      while (j < n && /\s/.test(page[j]!)) j++
      let value = ''
      if (page[j] === '=') {
        j++
        while (j < n && /\s/.test(page[j]!)) j++
        const q = page[j]
        if (q === '"' || q === "'") { const e = page.indexOf(q, j + 1); if (e < 0) return undefined; value = page.slice(j + 1, e); j = e + 1 }
        else { const v = /^[^\s>]*/.exec(page.slice(j))![0]; value = v; j += v.length }
      }
      if (!attrs.has(key)) attrs.set(key, value.trim())
    }
    if (name === 'body') return out
    out.push({ name, attrs })
    if (RAW_TEXT.has(name)) {
      const close = new RegExp(`</${name}[\\s>/]`, 'i').exec(page.slice(j))
      if (!close) return undefined
      const e = page.indexOf('>', j + close.index); if (e < 0) return undefined
      i = e + 1
      continue
    }
    i = j
  }
  return undefined
}
