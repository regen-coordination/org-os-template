/** The `account` source (spec 2026-11-27 §3.3): records an account published, by collection, read from its own PDS
 *  with no credentials. Only the portal's own account (its file's `about`, spec §11.3), only an organisation's, and only
 *  the collections the membrane draws.
 *
 *  It goes from the DID to the PDS through the reader it is given (`AccountReader` below; the Hub gives its own, line d,
 *  step 3), which is the Hub's (6 Dec 2026): `resolveDid` checks that
 *  the document is for the DID asked and that its PDS entry is one by id and type, at a public https address; every
 *  read goes through `guardedJson` (a host that resolves only to public addresses, no redirect, 10 s, a size cap before
 *  parsing). A PDS that answers for another repository is not believed. One collection is one page, of at most a hundred
 *  records; the account's notes are every page of every kind of note, up to the limits below. */
import type { Admitted, WallItem } from '../model.ts'
import { inFileNames, mayDraw, withoutReorders, withoutUnseen } from '../showRule.ts'
import { PortalConfigError } from '../errors.ts'
import { hostRefusal } from '../browserReader.ts'
import { admit, dateOfRecord, isNote, NETWORK, type RawRecord } from '../membrane.ts'
import { WORDS, type Words } from '../words.ts'
import { readReadingLists, type ReadingList } from './readingLists.ts'
import { readDatasets, type Datasets } from './datasets.ts'

/** A text's length in UTF-8 bytes, as Buffer.byteLength counts it, with what a browser has too (0.2.0, item 3). */
const encoder = new TextEncoder()
export const utf8Bytes = (text: string): number => encoder.encode(text).length

/** How an account is read, given by whoever runs the engine (line d, step 3): the engine reaches no network by itself. The
 *  Hub gives its own (admin's server/portal/v2/accountReader.ts), built on the shared AT Proto core's one reader. */
export interface AccountReader {
  /** From the DID to the PDS, checked both ways, or the sentence that says why not. */
  resolveDid(did: string, guard: AccountGuard): Promise<{ pds: string; /** The names the DID document says the account is also
   *  known as (its alsoKnownAs, each a string), where it gives them: a handle is verified from them (0.4.7). */ alsoKnownAs?: string[] } | { problem: string }>
  /** One answer read as JSON, under the guard: only public addresses, no redirect, a size cap, the time limit. */
  json(url: string, guard: AccountGuard, opts: { maxBytes: number; signal?: AbortSignal }): Promise<{ json: unknown } | { text: string } | { problem: string; /** The answer's HTTP status, where the problem is one (0.4.3). */ status?: number }>
  /** One answer read as its bytes, under the same guard, with the type it says: a dataset's preview (line e, phase B).
   *  Optional: a reader without it gives a page no previews. */
  bytes?(url: string, guard: AccountGuard, opts: { maxBytes: number; signal?: AbortSignal }): Promise<{ bytes: Uint8Array; type: string | null } | { problem: string }>
  /** The records asked for in one page, and the most bytes one list's answer may hold. */
  pageLimit: number
  listMaxBytes: number
}
export interface AccountGuard { fetch: typeof fetch; lookup?: (host: string) => Promise<string[]>; signal?: AbortSignal }

export type AccountDeps = {
  fetch: typeof fetch
  /** Which collections a page may draw: the show rule's, unless a test hands another (show rule 0.5.0). */
  mayDraw?: (collection: string) => boolean
  lookup?: (host: string) => Promise<string[]>
  signal?: AbortSignal
  reader: AccountReader
  /** Set only for a build that is looked at and never published: the name the portal's file gives, for an account that has
   *  no organisation's profile yet (p7D, 12 Dec 2026, R-a). Told in a sentence; without it such an account is refused. */
  named?: { name: string; say: (sentence: string) => void }
  /** The words of the page it is read for (words.ts), written into what is admitted. English where none are given. */
  words?: Words
  /** The page's own account (its file's about, a did:), the one account that may be named by its ordinary profile's display
   *  name where it has no organisation's profile (0.4.3, Q21); `nameOk` is the names list and the amount rule that name passes
   *  first, and `ordinary` is told when it was so named. */
  own?: string
  nameOk?: (name: string) => boolean
  ordinary?: () => void
}

/** The most notes a page reads from one account, the most it reads of them in all, and in one answer of a hundred. Past any
 *  of them nothing is drawn: a count on the page would be short, and it would not say so. */
export const NOTES_MAX = 5_000
export const NOTES_BYTES_MAX = 16 * 1024 * 1024
export const ANSWER_BYTES_MAX = 1024 * 1024
/** The most records of one kind a page reads for its reading lists or its datasets (line e, phase B): ten pages. Past it a
 *  reading list could be read without the link that is in it, so nothing of them is drawn; datasets are the newest of what
 *  was read, and their board says so. */
export const READS_MAX = 1_000

/** A problem a reader says, as a line may print it (swarm K1 5, ruled 17 Dec 2026): no control character, and a host in it
 *  that fails the core's host rule (an address, a private or a bare name, which can be a person's) is said as "its server". */
export function toldProblem(problem: string): string {
  const flat = problem.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/ {2,}/g, ' ').trim()
  return flat.replace(/\[[0-9a-fA-F:.]+\]|\b[0-9A-Za-z](?:[0-9A-Za-z-]*[0-9A-Za-z])?(?:\.[0-9A-Za-z](?:[0-9A-Za-z-]*[0-9A-Za-z])?)+\b/g, h => hostRefusal(h) === null ? h : 'its server')
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

type Listed = { uri: string; value: Record<string, unknown> }
/** The account as it may be read: the name it goes by here, and its records, a collection and an answer at a time. */
async function openAccount(did: string, deps: AccountDeps) {
  const bad = (why: string): never => { throw new PortalConfigError(`account ${did}: ${why}`) }
  const { reader } = deps
  const guard: AccountGuard = { fetch: deps.fetch, ...(deps.lookup ? { lookup: deps.lookup } : {}), ...(deps.signal ? { signal: deps.signal } : {}) }
  const at = await reader.resolveDid(did, guard)
  if ('problem' in at) return bad(toldProblem(at.problem))
  // a host read from the network is printed only once it passed the core's host rule, and never with a control character: a
  // personal server's name can be a person's (D2's echoes, ruled 17 Dec 2026); otherwise the line says "its server"
  const served = new URL(at.pds).hostname, host = hostRefusal(served) === null && !/[\u0000-\u001f\u007f]/.test(served) ? served : 'its server'
  const ask = async (method: string, query: Record<string, string>, maxBytes: number): Promise<Record<string, unknown>> => {
    const got = await reader.json(`${at.pds}/xrpc/${method}?${new URLSearchParams(query)}`, guard, { maxBytes, ...(deps.signal ? { signal: deps.signal } : {}) })
    if ('problem' in got) return bad(toldProblem(got.problem))
    const body = 'json' in got ? got.json : null
    return isObj(body) ? body : {}
  }
  const list = async (collection: string, limit: number, more: { cursor?: string; maxBytes?: number } = {}): Promise<{ records: Listed[]; cursor?: string }> => {
    const body = await ask('com.atproto.repo.listRecords', { repo: did, collection, limit: String(Math.min(limit, reader.pageLimit)), ...(more.cursor ? { cursor: more.cursor } : {}) }, more.maxBytes ?? reader.listMaxBytes)
    if (!Array.isArray(body.records)) return bad(`Not read: ${host} did not answer a list of records.`)
    const prefix = `at://${did}/${collection}/`
    const records = body.records.map(r => {
      if (!isObj(r) || typeof r.uri !== 'string' || !r.uri.startsWith(prefix) || r.uri.length === prefix.length) return bad(`Not read: ${host} answered for another repository.`)
      return { uri: r.uri, value: isObj(r.value) ? r.value : {} }
    })
    return { records, ...(typeof body.cursor === 'string' && body.cursor !== '' ? { cursor: body.cursor } : {}) }
  }
  // only an organisation's account, under the name its own record gives: a person's account and any handle stay off the page
  // a name of nothing seen (withoutUnseen) is no name, an organisation's as an ordinary one's (0.4.3, p7D's lead 3)
  const named = async (collection: string, keys: string[]) => { const v = (await list(collection, 1)).records[0]?.value; return keys.map(k => v?.[k]).find((x): x is string => typeof x === 'string' && withoutUnseen(x).trim() !== '')?.trim() }
  const organisation = await named(`${NETWORK}.profile`, ['name']) ?? await named('app.certified.actor.organization', ['displayName', 'name'])
  let name = organisation
  // the page's own account with no organisation's profile: the display name of its ordinary profile, and nothing else of it (no
  // handle, no description: 0.4.3, Q21, ruled 19 Dec 2026); a name of nothing but characters nobody sees is no name
  const W = deps.words ?? WORDS.en
  let held = false, ordinaryNamed = false
  if (!name && deps.own === did) {
    // the profile is the record at rkey self, asked for directly (p7D's lead 1; 043 ruling 1): a stray record never names the
    // page, and one past a list's first page is still found. A PDS answers 400 (or 404) where there is none: no display
    // name; any other failure is the server's, said in its words
    const self = `at://${did}/app.bsky.actor.profile/self`
    const one = await reader.json(`${at.pds}/xrpc/com.atproto.repo.getRecord?${new URLSearchParams({ repo: did, collection: 'app.bsky.actor.profile', rkey: 'self' })}`, guard, { maxBytes: reader.listMaxBytes, ...(deps.signal ? { signal: deps.signal } : {}) })
    let shown: unknown
    if ('problem' in one) { if (one.status !== 400 && one.status !== 404) return bad(toldProblem(one.problem)) }
    else {
      // a 200 that is not the record asked for is the server's fault, never 'no display name' (seat 043b, ruled)
      const body = 'json' in one && isObj(one.json) ? one.json : undefined
      if (!body || body.uri !== self || !isObj(body.value)) return bad(`Not read: ${host} answered something that is not the record.`)
      shown = body.value.displayName
    }
    const d = typeof shown === 'string' ? shown.trim() : ''
    if (withoutUnseen(d).trim() !== '') { if (deps.nameOk && !deps.nameOk(d)) held = true; else { name = d; ordinaryNamed = true; deps.ordinary?.() } }
  }
  if (!name) {
    if (!deps.named) return bad(deps.own === did ? (held ? W.ordinaryNameHeld : W.noAccountName) : 'it is not an organisation\'s account: it has no profile record that names one. A public page needs the organisation\'s profile record on the account, which org-os publishes; --preview builds the page without it')
    name = deps.named.name
    deps.named.say(W.previewNoProfile)
  }
  // every page of one kind, up to `max` records: what was read, and whether the account holds more
  const upTo = async (collection: string, max: number): Promise<{ records: Listed[]; more: boolean }> => {
    const out: Listed[] = [], uris = new Set<string>()
    let cursor: string | undefined
    do {
      const page = await list(collection, Math.min(reader.pageLimit, max - out.length), { ...(cursor ? { cursor } : {}), maxBytes: ANSWER_BYTES_MAX })
      const fresh = page.records.filter(r => !uris.has(r.uri))
      if (page.cursor && fresh.length === 0) return bad(`Not read: ${host} answered the same records again, and not the next.`)
      for (const r of fresh) { uris.add(r.uri); out.push(r) }
      cursor = page.cursor
    } while (cursor && out.length < max)
    return { records: out.slice(0, max), more: cursor !== undefined }
  }
  const kind: 'organisation' | 'ordinary' | 'held' | 'none' = organisation ? 'organisation' : ordinaryNamed ? 'ordinary' : held ? 'held' : 'none'
  // drawn without the characters that turn or hide what is around them, joiners kept (p7D's lead 3, corrected)
  return { bad, host, ask, list, upTo, reader, member: { name: withoutReorders(name).trim(), did }, kind }
}

/** Which profile names the account, read as a build of its own page reads it (0.4.3, Q21 x Explore): an organisation's, its
 *  ordinary profile's display name, or none. Nothing else of the account is read; a publish dry run asks it. */
export async function profileKindOf(did: string, deps: AccountDeps): Promise<'organisation' | 'ordinary' | 'held' | 'none'> {
  return (await openAccount(did, { ...deps, own: did, named: { name: '', say: () => {} } })).kind
}

/** The account's reading lists (sources/readingLists.ts), every record of each kind read through the one list. Past
 *  READS_MAX of a kind nothing is drawn, and the build is told why. */
export async function readAccountReadingLists(did: string, deps: AccountDeps): Promise<ReadingList[]> {
  const { bad, upTo } = await openAccount(did, deps), may = deps.mayDraw ?? mayDraw
  return readReadingLists(did, async collection => {
    // show rule 0.5.0: a collection it does not list is not read, and gives nothing
    if (!may(collection)) return []
    const got = await upTo(collection, READS_MAX)
    return got.more ? bad(`it holds more than ${READS_MAX.toLocaleString('en-GB')} records of ${collection}, the most a page reads of one kind for its reading lists: nothing of it is drawn.`) : got.records
  })
}

/** The account's datasets (sources/datasets.ts): at most READS_MAX records read; past them, the newest of those, `stopped`. */
export async function readAccountDatasets(did: string, deps: AccountDeps): Promise<Datasets> {
  const { upTo } = await openAccount(did, deps), may = deps.mayDraw ?? mayDraw
  return readDatasets(did, async (collection, limit) => (may(collection) ? upTo(collection, limit) : { records: [], more: false }), READS_MAX)
}

/** `whole`: every page, up to READS_MAX records, for a board that leaves some out and cuts to its limit after (0.4.2, the
 *  cold read's F1); without it, one page of `limit`, as before. */
export async function readAccount(spec: { did: string; collection: string; limit: number; whole?: true; /** Told when a whole read stops at READS_MAX with more held (cold read 042c S3). */ more?: () => void }, deps: AccountDeps): Promise<Admitted<WallItem>[]> {
  const { list, upTo, member } = await openAccount(spec.did, deps)
  const got = spec.whole ? await upTo(spec.collection, READS_MAX) : { ...(await list(spec.collection, spec.limit)), more: false }
  if (got.more) spec.more?.()
  const { records } = got
  return records.map(r => admit('on the account', { member, collection: spec.collection, uri: r.uri, record: r.value, own: true }, deps.words)).filter((x): x is Admitted<WallItem> => x !== null)
}

/** Every note the account holds, of every kind the membrane draws, the newest first: which kinds it has is asked of its own
 *  PDS, so a library's notes are read whatever its types are named under. A note that is there twice, under an older and a
 *  newer name of its type, is one note. Each is in the file's names, whichever edition of the types its record is; one that
 *  says both editions is no note, and takes no other's place. */
export async function readAccountNotes(did: string, deps: AccountDeps): Promise<RawRecord[]> {
  const { bad, host, ask, list, reader, member } = await openAccount(did, deps)
  const repo = await ask('com.atproto.repo.describeRepo', { repo: did }, reader.listMaxBytes)
  if (repo.did !== did || !Array.isArray(repo.collections)) return bad(`Not read: ${host} did not say what this account holds.`)
  const out: RawRecord[] = [], uris = new Set<string>(), ids = new Set<string>()
  let bytes = 0
  for (const collection of repo.collections.filter((c): c is string => typeof c === 'string' && isNote(c))) {
    let cursor: string | undefined
    do {
      const page = await list(collection, reader.pageLimit, { ...(cursor ? { cursor } : {}), maxBytes: ANSWER_BYTES_MAX })
      const fresh = page.records.filter(r => !uris.has(r.uri))
      if (page.cursor && fresh.length === 0) return bad(`Not read: ${host} answered the same notes again, and not the next.`)
      for (const r of fresh) uris.add(r.uri)
      bytes += utf8Bytes(JSON.stringify(fresh))
      if (uris.size > NOTES_MAX) return bad(`it holds more than ${NOTES_MAX} notes, the most a page reads from one account: nothing of it is drawn.`)
      if (bytes > NOTES_BYTES_MAX) return bad(`its notes are more than ${NOTES_BYTES_MAX / 1024 / 1024} MB, the most a page reads from one account: nothing of it is drawn.`)
      for (const r of fresh) {
        const record = inFileNames(collection, r.value)
        if (record === null) continue
        const id = typeof record.id === 'string' && record.id !== '' ? `${collection.split('.').pop()} ${record.id}` : undefined
        if (id !== undefined && ids.has(id)) continue
        if (id !== undefined) ids.add(id)
        out.push({ member, collection, uri: r.uri, record, own: true })
      }
      cursor = page.cursor
    } while (cursor)
  }
  const at = new Map(out.map(r => [r, dateOfRecord(r.record)?.slice(0, 10) ?? '']))
  return out.sort((a, b) => at.get(b)!.localeCompare(at.get(a)!))
}
