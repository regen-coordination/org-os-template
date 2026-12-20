/** The `index` source (spec 2026-11-27 §3.3, §4 Network and Shelf, §3.7): what the network index read from its
 *  members' accounts, opened read-only. Every record goes through the membrane's rule for "published to the index"
 *  (only members the index reads; never one that says `connecting: "nobody"`, nor one whose entry says `connect: false`, an older word no writer writes now but
 *  a file may still hold, counted and said; needs and offers while open;
 *  a commons record only with a public_use the commons gives for the open). What a board counts or joins (a member's
 *  card, a topic, an edge) is built only from records the rule admitted. Nothing is copied but titles, dates, counts
 *  and links. */
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import type { Admitted, BoardKind, WallItem } from '../model.ts'
import { WORDS, type Words } from '../words.ts'
import { PortalConfigError } from '../errors.ts'
import { inFileNames } from '../showRule.ts'
import { leaveOffJudge as leaveOffOf, listCanonical } from '../leaveOffJudge.ts'
import type { LeaveOff } from '../leaveOff.ts'
import { admit, dateOfRecord, isNote, MADE, NETWORK, wordsWrittenBy, type RawRecord } from '../membrane.ts'
// the index's own function, byte for byte (tests/v2/v2.membership.test.ts holds its sha256 to portals index/src/link-state.mjs)
import { networkLinks } from './link-state.js'
/** The index's own function for the states of the links between a network's accounts, as its snapshot writes them. */
export { networkLinks }

export interface IndexSpec { limit: number; subject?: string; member?: string }
/** Reads one board's items; `reading` says when the index was read, and whether it was the first time (a first
 *  reading knows nothing of the order things were published in). */
export type IndexReader = ((kind: BoardKind, spec: IndexSpec) => Admitted<WallItem>[]) & {
  reading?: { readAt: string; firstReading: boolean }
  /** When one of the readings was made: Certified's, or a library's, is not the index's. Unsaid is undefined, never another's. */
  at?: (what: 'certified' | 'library' | 'index', name?: string) => string | undefined
  /** What the snapshot read from Certified, and a library it read from its plain files (spec §11.3). Only a snapshot has them. */
  certified?: (show: 'groups' | 'updates', limit: number) => Admitted<WallItem>[]
  library?: (name: string, limit: number) => Admitted<WallItem>[]
  /** A leave-off list was given, and nothing of a group on it is in this reader. */
  leftOff?: true
  /** Which list it applied: the sha256 of the list's canonical form (leaveOffJudge.ts listCanonical), nothing of what it holds (0.4.1). */
  leftOffBy?: string
  /** A snapshot marked `sample: true` (the package's samples/snapshot/): taken in a preview only, its age not asked. */
  /** A snapshot that holds no links/state.json (made before the index wrote it): it draws no tie, and a board that would
   *  draws none says so (0.4.2, (A)). The keeper's database never has it: its states are worked out as the index's. */
  noLinkStates?: true
  /** How many of its entries say `connect: false`, the older word no index writes now: each is still left off (0.4.3). */
  olderWord?: number
  sample?: true
  /** The same reader, the accounts named said to be tests wherever their names are, and how many of them it does not hold. */
  withTests?: (dids: readonly string[]) => { reader: IndexReader; missing: number }
  /** The same reader, what it admits written in these words (words.ts): a page in another language reads through it. */
  withWords?: (words: Words) => IndexReader
  /** Whether an account is off: on the keeper's list, or saying itself that it is not to be connected. */
  offAccount?: (did: string) => boolean
  /** Whether the keeper's leave-off list leaves this address off; it throws where that can't be told. Only with a list. */
  off?: (address: string) => boolean
  /** How much of it a page may draw: of what the membrane admitted, after the leave-off list, and `may` let through. */
  counts?: (may: (i: Admitted<WallItem>) => boolean) => { groups: number; updates: number; places: number; notes: number; publishers: number; accounts: number; libraries: number }
}
export type { LeaveOff }
const DID = /^did:(plc|web):[a-zA-Z0-9.:%-]+$/
interface Member { name: string; did: string; connect?: boolean }
/** One line of links/state.json, as the index writes it (portals index/docs/SNAPSHOT.md): a link between two accounts,
 *  told from `a`, with the state the index's one rule gave it. */
export interface LinkState { a: string; b: string; relation: 'memberOf' | 'hasMember' | 'peerOf'; network: string | null; state: 'mutual' | 'claimed' | 'unknown' | 'withdrawn'; by: string[] }
const STATES = ['mutual', 'claimed', 'unknown', 'withdrawn'], RELATIONS = ['memberOf', 'hasMember', 'peerOf']
/** The lines of a state file that are lines of one; anything else is not read. */
const linesOf = (v: unknown): LinkState[] => (Array.isArray(v) ? v : []).filter((l): l is LinkState => l !== null && typeof l === 'object'
  && typeof l.a === 'string' && typeof l.b === 'string' && RELATIONS.includes(l.relation) && STATES.includes(l.state)
  && (l.network === null || l.network === undefined || typeof l.network === 'string') && Array.isArray(l.by) && l.by.every((d: unknown) => typeof d === 'string'))
  .map(l => ({ a: l.a, b: l.b, relation: l.relation, network: l.network ?? null, state: l.state, by: l.by }))

const words = (s: string) => s.replace(/[-_]+/g, ' ').trim()
const ok = (x: Admitted<WallItem> | null): x is Admitted<WallItem> => x !== null

/** What snapshot.json says, as written. */
export interface SnapshotMeta { sample?: boolean; readAt?: string; firstReading?: boolean; accounts?: any[]; files?: Record<string, string> }
/** A snapshot folder as the network tab writes one (snapshot.json: the accounts, the reading and a sha256 per file;
 *  records/<collection>.json), its listed files each checked against its sum before any is read, and refused in one
 *  sentence when one is not a file inside the folder or does not match. A file snapshot.json does not list is not read.
 *  The one check: a portal build and the Hub's window both read a snapshot through it (the index contract, item 6). */
export function checkedSnapshot(dir: string): { raw: Buffer; meta: SnapshotMeta; files: [rel: string, text: string][] } {
  const raw = readFileSync(join(dir, 'snapshot.json'))
  const meta = JSON.parse(raw.toString('utf8')) as SnapshotMeta
  const files: [string, string][] = []
  for (const [rel, sum] of Object.entries(meta?.files ?? {})) {
    if (rel.includes('..') || rel.startsWith('/')) throw new PortalConfigError(`snapshot ${dir}: ${rel} is not a file inside it`)
    const text = readFileSync(join(dir, rel), 'utf8')
    if (createHash('sha256').update(text).digest('hex') !== sum) throw new PortalConfigError(`snapshot ${dir}: ${rel} does not match its sum in snapshot.json; read the network again rather than keep this copy`)
    files.push([rel, text])
  }
  return { raw, meta, files }
}

function readSnapshot(dir: string) {
  const { raw, meta, files } = checkedSnapshot(dir)
  const rows: { uri: string; did: string; collection: string; record_json: string }[] = []
  const more: Record<string, any> = {}
  for (const [rel, text] of files) {
    if (/^(certified|libraries)\/[a-z0-9-]+\.json$/.test(rel) || rel === 'links/state.json') more[rel] = JSON.parse(text)
    if (!rel.startsWith('records/')) continue
    const f = JSON.parse(text) as { collection?: string; records?: { uri: string; did: string; value: unknown }[] }
    for (const r of f.records ?? []) rows.push({ uri: r.uri, did: r.did, collection: f.collection ?? String((r.value as any)?.$type ?? ''), record_json: JSON.stringify(r.value ?? {}) })
  }
  const roster = (meta.accounts ?? []).map((a: any) => ({ name: String(a.name), did: typeof a.did === 'string' ? a.did : null, ...(a.connect === false || saysNobody(a) ? { connect: false } : {}) }))
  // the older word, still heard (p7D, 19 Dec 2026): counted so the build can say it, never by name
  const olderWord = (meta.accounts ?? []).filter((a: any) => a?.connect === false).length
  return { roster, rows, olderWord, reading: { readAt: String(meta.readAt ?? ''), firstReading: meta.firstReading === true }, more, ...sampleOf(meta.sample === true, createHash('sha256').update(raw).digest('hex')) }
}
/** A snapshot marked a sample is the shipped sample only when its file is that one, by its sha256; marked and not it, it
 *  is held to the age rule as any, and the refusal says why (swarm F3, ruled 17 Dec 2026). */
const sampleOf = (marked: boolean, sha: string): { sample: boolean; handMarked: boolean } => ({ sample: marked && sha === SAMPLE_SNAPSHOT_SHA256, handMarked: marked && sha !== SAMPLE_SNAPSHOT_SHA256 })

const MAX_AGE_DAYS = 14
/** The snapshot's other readings, each item through the membrane. A reading older than 14 days is refused rather than
 *  shown: a group that asked to be left off after it was read would still be on it (READS.md §4). */
function readsOf(more: Record<string, any>, readAt: string, now: number, off: Off, roster: number, tests: readonly string[] = [], W: Words = WORDS.en, sample = false, handMarked = false): Pick<IndexReader, 'certified' | 'library' | 'counts' | 'at'> & { fresh: () => void } & ThisType<IndexReader> {
  // a sample's age is not asked: it is taken in a preview only, and a public build refuses it (0.4.1, item I)
  const fresh = () => {
    if (sample) return
    const at = Date.parse(readAt)
    if (Number.isNaN(at) || at - now > 86_400_000) throw new PortalConfigError('the snapshot has no date: read the network again')
    const days = Math.floor((now - at) / 86_400_000)
    if (days > MAX_AGE_DAYS) throw new PortalConfigError(`the snapshot is ${days} days old; at most ${MAX_AGE_DAYS}.${handMarked ? ' It says it is a sample, but it is not this package\'s sample, so its age is asked as any snapshot\'s.' : ''} Read the network again`)
  }
  const list = (v: unknown): any[] => (Array.isArray(v) ? v : [])
  // asked of everything the reading holds before any of it is drawn: where it can't be told, nothing is built
  for (const g of list(more['certified/groups.json']?.groups)) if (g && !off.did(g.did)) off.site(g.site)
  for (const f of Object.keys(more)) if (f.startsWith('libraries/')) { const lib = more[f]; if (!off.site(lib?.home)) for (const n of list(lib?.notes)) off.site(n?.short?.link) }
  return {
    fresh,
    certified(show, limit) {
      fresh()
      const groups = list(more['certified/groups.json']?.groups).filter(g => g && typeof g.did === 'string' && DID.test(g.did) && typeof g.name === 'string' && g.name.trim() !== '' && !off.did(g.did) && !off.site(g.site)).map(g => (tests.includes(g.did) ? { ...g, name: g.name + W.fromATest } : g))
      const held = new Map<string, string>(groups.map(g => [g.did, g.name]))
      if (show === 'groups') return groups.map(record => admit('read from Certified', { of: 'group', record }, W)).filter(ok).slice(0, limit)
      // an update is drawn under the name of the group that holds it here, never the name it carries
      return list(more['certified/updates.json']?.updates).filter(u => u && held.has(u.did)).map(u => ({ ...u, short: { ...u.short, group: held.get(u.did) } }))
        .sort((a, b) => String(b.short?.date ?? '').localeCompare(String(a.short?.date ?? '')))
        .map(record => admit('read from Certified', { of: 'update', record }, W)).filter(ok).slice(0, limit)
    },
    at(what, name) {
      const said = (f: string): string | undefined => (typeof more[f]?.readAt === 'string' ? more[f].readAt : undefined)
      if (what === 'index') return (this as IndexReader).reading?.readAt
      if (what === 'certified') return [said('certified/groups.json'), said('certified/updates.json')].reduce((a, b) => (a && b ? (a < b ? a : b) : undefined))
      return name ? said(`libraries/${name}.json`) : undefined
    },
    counts(may) {
      const groups = this.certified!('groups', Infinity), names = Object.keys(more).filter(k => k.startsWith('libraries/')).map(k => k.slice(10, -5))
      const libs = names.map(n => this.library!(n, Infinity).filter(may)), index = (this as IndexReader)('latest', { limit: Infinity }).filter(may)
      return { groups: groups.length, updates: this.certified!('updates', Infinity).length, places: groups.filter(g => g.text).length, notes: index.length + libs.reduce((n, l) => n + l.length, 0),
        publishers: new Set(index.map(i => i.meta?.split(' · ')[0])).size /* a note's line starts with its publisher; marks and a caveat follow */, accounts: roster, libraries: libs.filter(l => l.length > 0).length }
    },
    library(name, limit) {
      fresh()
      if (!/^[a-z0-9][a-z0-9-]*$/.test(name)) throw new PortalConfigError(`${JSON.stringify(name)} is not a library's name`)
      const lib = more[`libraries/${name}.json`]
      if (off.site(lib?.home) || off.did(lib?.did)) return []
      return list(lib?.notes).filter(n => !off.site(n?.short?.link))
        .sort((a, b) => String(b.short?.date ?? '').localeCompare(String(a.short?.date ?? '')))
        .map(n => admit('published as plain files', n, W)).filter(ok).slice(0, limit)
    },
  }
}

/** Where an index and its snapshot are made, said the one way by the refusal and the README (0.3.1, the commons pilot). */
export { INDEX_MADE } from '../indexMade.ts'
import { INDEX_MADE, SAMPLE_SNAPSHOT_SHA256 } from '../indexMade.ts'

/** An index folder (members.json and data/index.sqlite, as the network repository keeps it), the sqlite file, or a
 *  snapshot folder (snapshot.json and records/). */
export function openIndex(path: string, opts: { now?: number; leaveOff?: LeaveOff; /** What it admits is written in these words; English where none are given. */ words?: Words } = {}): IndexReader {
  const listed = leaveOffOf(opts.leaveOff), mark = (r: IndexReader, off: Off): IndexReader => Object.assign(r, { offAccount: off.did }, opts.leaveOff ? { leftOff: true as const, leftOffBy: createHash('sha256').update(listCanonical(opts.leaveOff)).digest('hex'), off: listed.site } : {})
  if (existsSync(join(path, 'snapshot.json'))) {
    const s = readSnapshot(path), off = everyWay(listed, s.roster, s.rows, s.more['certified/groups.json']?.groups)
    const make = (tests: readonly string[], W: Words): IndexReader => {
    const { fresh, ...reads } = readsOf(s.more, s.reading.readAt, opts.now ?? Date.now(), off, s.roster.filter(a => a.did && !off.did(a.did)).length, tests, W, s.sample, s.handMarked)
    const all = readerOf(...without(off, s.roster, s.rows), s.reading, tests, W, linesOf(s.more['links/state.json']?.links))
    // past its days a snapshot shows nothing: a group that asked after it was read would still be on it
    const read: IndexReader = (kind, spec) => { fresh(); return all(kind, spec) }
    return mark(Object.assign(read, { reading: s.reading }, s.sample ? { sample: true as const } : {}, s.more['links/state.json'] === undefined ? { noLinkStates: true as const } : {}, s.olderWord > 0 ? { olderWord: s.olderWord } : {}, reads), off)
    }
    const held = new Set([...s.roster.map(a => a.did), ...(Array.isArray(s.more['certified/groups.json']?.groups) ? s.more['certified/groups.json'].groups.map((g: any) => g?.did) : [])])
    return withBoth(make, opts.words ?? WORDS.en, [], dids => dids.filter(d => !held.has(d)).length)
  }
  const dir = existsSync(path) && statSync(path).isDirectory() ? path : undefined
  const dbPath = dir ? join(dir, 'data', 'index.sqlite') : path
  if (!existsSync(dbPath)) throw new PortalConfigError(`no index at ${path}: a board that reads the index needs the network's index folder or a snapshot of it (${INDEX_MADE})`)
  // the keeper's database is never filtered: it holds everyone (docs/LEAVE-OFF.md §1a, point 2)
  if (opts.leaveOff === undefined) throw new PortalConfigError('this index holds every group, and no list of who asked to be left off is named, so nothing of it is shown')
  const db = new DatabaseSync(dbPath, { readOnly: true })
  let rosterRows: { name: string; did: string | null; connect?: boolean }[]
  let rows: { uri: string; did: string; collection: string; record_json: string }[]
  let table: { name: string; did: string | null; pds?: string | null }[]
  try {
    table = db.prepare('SELECT * FROM members ORDER BY rowid').all() as { name: string; did: string | null; pds?: string | null }[]
    rosterRows = dir && existsSync(join(dir, 'members.json'))
      ? ((JSON.parse(readFileSync(join(dir, 'members.json'), 'utf8')) as { members?: unknown[] }).members ?? []).map((m: any) => ({ name: String(m.name), did: typeof m.did === 'string' ? m.did : null, ...(m.connect === false || saysNobody(m) ? { connect: false } : {}) }))
      : table
    rows = db.prepare('SELECT uri, did, collection, record_json FROM records').all() as typeof rows
  } finally { db.close() }
  const off = everyWay(listed, rosterRows, rows)
  const [kept, keptRows] = without(off, rosterRows, rows)
  // the keeper's database holds no states: they are made here by the index's own function, as its snapshot makes them (an
  // account the index has no address for was never read; no earlier reading, so nothing is said to be withdrawn)
  const pds = new Map(table.map(m => [m.did, m.pds]))
  const valueOf = (t: string): unknown => { try { return JSON.parse(t) } catch { return null } }
  const readings = new Map(kept.filter(m => m.did && m.connect !== false).map(m => [m.did!, pds.get(m.did) ? { records: keptRows.filter(r => r.did === m.did).map(r => ({ uri: r.uri, value: valueOf(r.record_json) })), readAt: '' } : null]))
  const links = linesOf(networkLinks(readings))
  const olderWord = dir && existsSync(join(dir, 'members.json')) ? ((JSON.parse(readFileSync(join(dir, 'members.json'), 'utf8')) as { members?: unknown[] }).members ?? []).filter((m: any) => m?.connect === false).length : 0
  const make = (tests: readonly string[], W: Words): IndexReader => mark(Object.assign(readerOf(kept, keptRows, undefined, tests, W, links), olderWord > 0 ? { olderWord } : {}), off)
  return withBoth(make, opts.words ?? WORDS.en, [], dids => dids.filter(d => !rosterRows.some(m => m.did === d)).length)
}
/** A reader that can be made again with the test accounts named, or in other words, each keeping the other. */
function withBoth(make: (tests: readonly string[], W: Words) => IndexReader, W: Words, tests: readonly string[], missing: (dids: readonly string[]) => number): IndexReader {
  return Object.assign(make(tests, W), {
    withTests: (dids: readonly string[]) => ({ reader: withBoth(make, W, dids, missing), missing: missing(dids) }),
    withWords: (words: Words) => withBoth(make, words, tests, missing),
  })
}

type Rows = { uri: string; did: string; collection: string; record_json: string }[]
/** The roster and the records without any group on the list, nor any record that points at one. */
/** Whether what a group says of being connected (`connecting` on its profile, which a snapshot repeats on its account) is
 *  anything but `anyone`: `nobody`, and any word not known. No word at all is not a word. */
const saysNobody = (v: unknown): boolean => v !== null && typeof v === 'object' && Object.hasOwn(v, 'connecting') && (v as { connecting?: unknown }).connecting !== 'anyone'
/** The list with every way a group is off: by its account; by an address it publishes of itself (its profile's site and instance, its
 *  Certified organisation's, its Certified page); or by its own word. Off one way is off by its account, everywhere. */
type Off = { did: (d: unknown) => boolean; site: (v: unknown) => boolean }
function everyWay(off: ReturnType<typeof leaveOffOf>, roster: { did: string | null; connect?: boolean }[], rows: Rows, groups?: unknown): Off {
  const gone = new Set<string>(roster.flatMap(m => (m.did && m.connect === false ? [m.did] : []))), sites = new Map<string, unknown[]>()
  const add = (did: unknown, more: unknown[]) => { if (typeof did === 'string') sites.set(did, [...(sites.get(did) ?? []), ...more]) }
  for (const r of rows) {
    if (r.collection !== `${NETWORK}.profile` && r.collection !== 'app.certified.actor.organization') continue
    try {
      const v = JSON.parse(r.record_json) as Record<string, unknown>
      if (r.collection === `${NETWORK}.profile` && saysNobody(v)) gone.add(r.did)
      add(r.did, [v.homepage, v.instance, ...(Array.isArray(v.urls) ? v.urls.map(u => (u !== null && typeof u === 'object' ? (u as { url?: unknown }).url : u)) : [])])
    } catch { if (r.collection === `${NETWORK}.profile`) gone.add(r.did) }
  }
  for (const g of Array.isArray(groups) ? groups : []) add(g?.did, [g?.site])
  for (const [did, its] of sites) if (!gone.has(did) && off.any({ dids: [did], sites: its })) gone.add(did)
  return { did: d => off.did(d) || (typeof d === 'string' && gone.has(d)), site: off.site }
}
/** The account a record's subject is, or is in the repository of: a DID, an at:// address, or a reference with a uri. */
const accountOf = (subject: unknown): string | null => { const s = subject !== null && typeof subject === 'object' ? (subject as { uri?: unknown }).uri : subject; return typeof s === 'string' ? s.replace(/^at:\/\//, '').split('/')[0]! : null }
function without<M extends { did: string | null }>(off: Off, roster: M[], rows: Rows): [M[], Rows] {
  const points = (r: Rows[number]) => { try { return off.did(accountOf((JSON.parse(r.record_json) as { subject?: unknown }).subject)) } catch { return false } }
  return [roster.filter(m => !off.did(m.did)), rows.filter(r => !off.did(r.did) && !points(r))]
}

function readerOf(rosterRows: { name: string; did: string | null; connect?: boolean }[], rows: { uri: string; did: string; collection: string; record_json: string }[], reading: { readAt: string; firstReading: boolean } | undefined, tests: readonly string[], W: Words, links: readonly LinkState[]): IndexReader {
  // the roster in its order; a member without an account is listed with an empty DID and reads nothing
  const roster: Member[] = rosterRows.map(m => ({ name: m.did && tests.includes(m.did) ? m.name + W.fromATest : m.name, did: m.did ?? '', ...(m.connect === false ? { connect: false } : {}) }))
  const byDid = new Map(roster.filter(m => m.did).map(m => [m.did, m]))
  const index: Member = { name: W.theIndex, did: '' }
  // a library's record is read in the file's names, whichever edition of the types it is, so what a board counts or joins by
  // (its subject, its date) is one name; one that says both editions is not read
  const records: RawRecord[] = rows.flatMap(r => { try { const record = inFileNames(r.collection, JSON.parse(r.record_json) as Record<string, unknown>); return record === null ? [] : [{ member: byDid.get(r.did), collection: r.collection, uri: r.uri, record }] } catch { return [] } })
  /** The records the rule lets through, each with its raw read beside it for counting and joining. */
  const admitted = records.flatMap(raw => { const a = admit('published to the index', raw, W); return a ? [{ raw, a }] : [] })
  const synth = (member: Member, kind: string, fields: WallItem) => admit('published to the index', { member, collection: '', uri: '', record: fields as Record<string, unknown>, made: MADE }, W)
  const notes = (spec: IndexSpec) => admitted
    .filter(({ raw }) => isNote(raw.collection) && (!spec.subject || raw.record.domain === spec.subject) && (!spec.member || raw.member?.did === spec.member) && dateOfRecord(raw.record))
    .sort((x, y) => { const a = dateOfRecord(x.raw.record)!, b = dateOfRecord(y.raw.record)!; return a < b ? 1 : a > b ? -1 : x.raw.uri.localeCompare(y.raw.uri) })
  const visible = roster.filter(m => m.connect !== false)
  // the ties are the index's states (0.4.2, one membership rule): between two accounts on the roster this page may show
  const shown = (d: string) => { const m = byDid.get(d); return m && m.connect !== false ? m : undefined }
  const ties = links.filter(l => l.a !== l.b && shown(l.a) && shown(l.b))

  const read: IndexReader = (kind, spec) => {
    if (kind === 'collections') return notes({ limit: Infinity }).map(n => admit('a note of a collection', n.raw, W)).filter(ok)
    if (kind === 'latest' || kind === 'notes') return notes(spec).slice(0, spec.limit).map(n => n.a)
    if (kind === 'asks' || kind === 'needs') return admitted.filter(({ raw }) => (raw.collection === `${NETWORK}.need` || (kind === 'asks' && raw.collection === `${NETWORK}.offer`)) && (!spec.member || raw.member?.did === spec.member)).slice(0, spec.limit).map(n => n.a)
    if (kind === 'members') {
      return visible.map(m => {
        // its own words: the network's profile record, else its Certified organisation profile
        const profile = admitted.find(({ raw }) => raw.member === m && raw.collection === `${NETWORK}.profile`)
          ?? admitted.find(({ raw }) => raw.member === m && raw.collection === 'app.certified.actor.organization')
        // a test account's own profile does not take away what the file says of it
        if (profile && !tests.includes(m.did)) return profile.a
        const n = admitted.filter(({ raw }) => raw.member === m).length
        return synth(m, 'member', { title: m.name, text: !m.did ? W.noAccount : n ? W.publishingNoWords : W.accountNothing })
      }).filter(ok).slice(0, Math.max(spec.limit, visible.length))
    }
    if (kind === 'map') {
      // what a group publishes, which the drawing shows (10 Dec 2026): notes, something else, or nothing yet (only named)
      const says = (m: Member) => { const own = admitted.filter(({ raw }) => raw.member === m); return own.some(({ raw }) => isNote(raw.collection)) ? W.says.notes : own.length ? W.says.some : W.says.none }
      const nodes = visible.map(m => synth(m, 'node', { title: m.name, caption: 'node', meta: says(m) }))
      // 'mutual' is a tie said by both; 'claimed' one side's saying, from the side that states it; 'unknown' and 'withdrawn' are not ties
      const pairs = new Map<string, { a: Member; b: Member; both: boolean; from: Set<string> }>()
      for (const l of ties) {
        if (l.state !== 'mutual' && l.state !== 'claimed') continue
        const [a, b] = roster.indexOf(byDid.get(l.a)!) < roster.indexOf(byDid.get(l.b)!) ? [byDid.get(l.a)!, byDid.get(l.b)!] : [byDid.get(l.b)!, byDid.get(l.a)!]
        const p = pairs.get(`${a.did}|${b.did}`) ?? { a, b, both: false, from: new Set<string>() }
        if (l.state === 'mutual') p.both = true
        else for (const d of l.by) if (d === a.did || d === b.did) p.from.add(d)
        pairs.set(`${a.did}|${b.did}`, p)
      }
      const edges = [...pairs.values()].sort((p, q) => roster.indexOf(p.a) - roster.indexOf(q.a) || roster.indexOf(p.b) - roster.indexOf(q.b))
        .flatMap(p => (p.both ? [[p.a, p.b, W.edge.both] as const] : [p.a, p.b].filter(m => p.from.has(m.did)).map(m => (m === p.a ? [p.a, p.b, W.edge.one] as const : [p.b, p.a, W.edge.one] as const))))
        .map(([x, y, meta]) => synth(index, 'edge', { title: x.name, text: y.name, caption: 'edge', meta }))
      return [...nodes, ...edges].filter(ok)
    }
    if (kind === 'knows') {
      const topics = new Map<string, Set<string>>(), counts = new Map<string, number>()
      for (const { raw } of admitted) {
        const d = typeof raw.record.domain === 'string' ? raw.record.domain : undefined
        if (!d || !isNote(raw.collection) || !raw.member) continue
        counts.set(d, (counts.get(d) ?? 0) + 1); topics.set(d, (topics.get(d) ?? new Set()).add(raw.member.name))
      }
      return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, spec.limit)
        .map(([d, n]) => synth(index, 'topic', { title: words(d), text: W.notesN(n), meta: [...topics.get(d)!].sort().join(', ') })).filter(ok)
    }
    if (kind === 'libraries') {
      const counts = new Map<Member, number>()
      for (const n of notes(spec)) if (n.raw.member) counts.set(n.raw.member, (counts.get(n.raw.member) ?? 0) + 1)
      return [...counts].sort((a, b) => b[1] - a[1] || a[0].name.localeCompare(b[0].name)).slice(0, spec.limit)
        .map(([m, n]) => synth(m, 'library', { title: m.name, text: W.inCollection(n) })).filter(ok)
    }
    if (kind === 'networks') {
      // the member's memberOf, told from it: 'member of' where the index says both state it; the group's own saying where it
      // alone states it; where only the network states it, or the state is unknown or withdrawn, not drawn as membership
      const me = spec.member, m = me ? shown(me) : undefined
      if (!me || !m) return []
      return ties.filter(l => (l.a === me ? l.relation === 'memberOf' : l.b === me && l.relation === 'hasMember') && (l.state === 'mutual' || (l.state === 'claimed' && l.by.includes(me))))
        .map(l => {
          const other = l.a === me ? l.b : l.a
          // the network's name is the words of the side whose own record names it: the member's, else the other side's
          const writer = l.network === null || records.some(r => r.member === m && r.collection === `${NETWORK}.link` && r.record.subject === other && r.record.network === l.network) ? me : other
          const a = synth(m, 'network', { title: l.network ?? other, text: l.state === 'mutual' ? W.memberOf : W.memberOfOwnWord })
          if (a) wordsWrittenBy(a, writer, [a.title])
          return a
        }).filter(ok).slice(0, spec.limit)
    }
    // cites: the lines where one group cites another need the commons' citation records, not read yet
    return []
  }
  if (reading) read.reading = reading
  return read
}

/** The newest notes (the `latest` board): kept for callers that hold only the sqlite file. */
export function readLatest(dbPath: string, spec: { limit: number; subject?: string }, leaveOff: LeaveOff): Admitted<WallItem>[] {
  return openIndex(dbPath, { leaveOff })('latest', spec)
}
