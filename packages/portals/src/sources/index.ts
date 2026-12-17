/** The `index` source (spec 2026-11-27 §3.3, §4 Network and Shelf, §3.7): what the network index read from its
 *  members' accounts, opened read-only. Every record goes through the membrane's rule for "published to the index"
 *  (only members the index reads; never one whose roster entry says `connect: false`; needs and offers while open;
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
import { inFileNames, leaveOffOf as judge } from '../showRule.ts'
import type { LeaveOff } from '../leaveOff.ts'
import { admit, dateOfRecord, isNote, MADE, NETWORK, type RawRecord } from '../membrane.ts'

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
  /** A snapshot marked `sample: true` (the package's samples/snapshot/): taken in a preview only, its age not asked. */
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
/** What the list says of an account or an address, by the window's own rule (packages/show-rule/src/leave-off.mjs; docs/LEAVE-OFF.md §1).
 *  A list that is not one is refused rather than read as empty. Where it can't be told, it stops and asks, by the entry's place. */
function leaveOffOf(list: LeaveOff | undefined) {
  if (list === undefined) return { did: () => false, any: () => false, site: () => false }
  const held = judge(list)
  if (!held) throw new PortalConfigError('the leave-off list must be { dids: [DIDs], sites: [https addresses], checked: [https addresses] }')
  const told = (thing: { sites: readonly unknown[]; dids: readonly unknown[] }): boolean => {
    const answer = held.answer(thing)
    if (answer !== 'ask') return answer === 'off'
    const i = list.sites.findIndex(s => judge({ dids: [], sites: [s], checked: list.checked ?? [] })?.answer(thing) === 'ask')
    throw new PortalConfigError(`the leave-off list: entry ${i + 1} of its sites could mean something this page would show, and it can’t be told. Put the address that is meant in "sites", or the one that is not in "checked". Nothing was built`)
  }
  return { did: (d: unknown) => typeof d === 'string' && told({ dids: [d], sites: [] }), any: told, site: (v: unknown) => told({ dids: [], sites: [v] }) }
}
interface Member { name: string; did: string; connect?: boolean }

const words = (s: string) => s.replace(/[-_]+/g, ' ').trim()
const ok = (x: Admitted<WallItem> | null): x is Admitted<WallItem> => x !== null

/** A snapshot folder as the network tab writes one (snapshot.json: the accounts, the reading and a sha256 per
 *  file; records/<collection>.json): every file checked against its sum before anything is read. */
function readSnapshot(dir: string) {
  const meta = JSON.parse(readFileSync(join(dir, 'snapshot.json'), 'utf8')) as { sample?: boolean; readAt?: string; firstReading?: boolean; accounts?: any[]; files?: Record<string, string> }
  const rows: { uri: string; did: string; collection: string; record_json: string }[] = []
  const more: Record<string, any> = {}
  for (const [rel, sum] of Object.entries(meta.files ?? {})) {
    if (rel.includes('..') || rel.startsWith('/')) throw new PortalConfigError(`snapshot ${dir}: ${rel} is not a file inside it`)
    const text = readFileSync(join(dir, rel), 'utf8')
    if (createHash('sha256').update(text).digest('hex') !== sum) throw new PortalConfigError(`snapshot ${dir}: ${rel} does not match its sum in snapshot.json; read the network again rather than keep this copy`)
    if (/^(certified|libraries)\/[a-z0-9-]+\.json$/.test(rel)) more[rel] = JSON.parse(text)
    if (!rel.startsWith('records/')) continue
    const f = JSON.parse(text) as { collection?: string; records?: { uri: string; did: string; value: unknown }[] }
    for (const r of f.records ?? []) rows.push({ uri: r.uri, did: r.did, collection: f.collection ?? String((r.value as any)?.$type ?? ''), record_json: JSON.stringify(r.value ?? {}) })
  }
  const roster = (meta.accounts ?? []).map((a: any) => ({ name: String(a.name), did: typeof a.did === 'string' ? a.did : null, ...(a.connect === false || saysNobody(a) ? { connect: false } : {}) }))
  return { roster, rows, reading: { readAt: String(meta.readAt ?? ''), firstReading: meta.firstReading === true }, more, sample: meta.sample === true }
}

const MAX_AGE_DAYS = 14
/** The snapshot's other readings, each item through the membrane. A reading older than 14 days is refused rather than
 *  shown: a group that asked to be left off after it was read would still be on it (READS.md §4). */
function readsOf(more: Record<string, any>, readAt: string, now: number, off: Off, roster: number, tests: readonly string[] = [], W: Words = WORDS.en, sample = false): Pick<IndexReader, 'certified' | 'library' | 'counts' | 'at'> & { fresh: () => void } & ThisType<IndexReader> {
  // a sample's age is not asked: it is taken in a preview only, and a public build refuses it (0.4.1, item I)
  const fresh = () => {
    if (sample) return
    const at = Date.parse(readAt)
    if (Number.isNaN(at) || at - now > 86_400_000) throw new PortalConfigError('the snapshot has no date: read the network again')
    const days = Math.floor((now - at) / 86_400_000)
    if (days > MAX_AGE_DAYS) throw new PortalConfigError(`the snapshot is ${days} days old; at most ${MAX_AGE_DAYS}. Read the network again`)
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
import { INDEX_MADE } from '../indexMade.ts'

/** An index folder (members.json and data/index.sqlite, as the network repository keeps it), the sqlite file, or a
 *  snapshot folder (snapshot.json and records/). */
export function openIndex(path: string, opts: { now?: number; leaveOff?: LeaveOff; /** What it admits is written in these words; English where none are given. */ words?: Words } = {}): IndexReader {
  const listed = leaveOffOf(opts.leaveOff), mark = (r: IndexReader, off: Off): IndexReader => Object.assign(r, { offAccount: off.did }, opts.leaveOff ? { leftOff: true as const, off: listed.site } : {})
  if (existsSync(join(path, 'snapshot.json'))) {
    const s = readSnapshot(path), off = everyWay(listed, s.roster, s.rows, s.more['certified/groups.json']?.groups)
    const make = (tests: readonly string[], W: Words): IndexReader => {
    const { fresh, ...reads } = readsOf(s.more, s.reading.readAt, opts.now ?? Date.now(), off, s.roster.filter(a => a.did && !off.did(a.did)).length, tests, W, s.sample)
    const all = readerOf(...without(off, s.roster, s.rows), s.reading, tests, W)
    // past its days a snapshot shows nothing: a group that asked after it was read would still be on it
    const read: IndexReader = (kind, spec) => { fresh(); return all(kind, spec) }
    return mark(Object.assign(read, { reading: s.reading }, s.sample ? { sample: true as const } : {}, reads), off)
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
  try {
    const table = db.prepare('SELECT name, did FROM members ORDER BY rowid').all() as { name: string; did: string | null }[]
    rosterRows = dir && existsSync(join(dir, 'members.json'))
      ? ((JSON.parse(readFileSync(join(dir, 'members.json'), 'utf8')) as { members?: unknown[] }).members ?? []).map((m: any) => ({ name: String(m.name), did: typeof m.did === 'string' ? m.did : null, ...(m.connect === false || saysNobody(m) ? { connect: false } : {}) }))
      : table
    rows = db.prepare('SELECT uri, did, collection, record_json FROM records').all() as typeof rows
  } finally { db.close() }
  const off = everyWay(listed, rosterRows, rows)
  const make = (tests: readonly string[], W: Words): IndexReader => mark(readerOf(...without(off, rosterRows, rows), undefined, tests, W), off)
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

function readerOf(rosterRows: { name: string; did: string | null; connect?: boolean }[], rows: { uri: string; did: string; collection: string; record_json: string }[], reading?: { readAt: string; firstReading: boolean }, tests: readonly string[] = [], W: Words = WORDS.en): IndexReader {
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
      const said = new Set<string>()
      for (const { raw } of admitted) {
        if (raw.collection !== `${NETWORK}.link`) continue
        const other = byDid.get(String(raw.record.subject ?? ''))
        if (raw.member && other && other.connect !== false && other !== raw.member) said.add(`${raw.member.did}>${other.did}`)
      }
      const pairs = new Map<string, { a: Member; b: Member; both: boolean }>()
      for (const k of said) {
        const [x, y] = k.split('>') as [string, string]
        const [a, b] = roster.indexOf(byDid.get(x)!) < roster.indexOf(byDid.get(y)!) ? [byDid.get(x)!, byDid.get(y)!] : [byDid.get(y)!, byDid.get(x)!]
        pairs.set(`${a.did}|${b.did}`, { a, b, both: said.has(`${y}>${x}`) })
      }
      // a tie one side published runs from the group that says it
      const edges = [...pairs.values()].map(p => { const [x, y] = p.both || said.has(`${p.a.did}>${p.b.did}`) ? [p.a, p.b] : [p.b, p.a]; return synth(index, 'edge', { title: x.name, text: y.name, caption: 'edge', meta: p.both ? W.edge.both : W.edge.one }) })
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
      return admitted.filter(({ raw }) => raw.collection === `${NETWORK}.link` && raw.member?.did === spec.member && raw.record.relation === 'memberOf')
        .map(({ raw }) => synth(raw.member!, 'network', { title: String(raw.record.network ?? raw.record.subject ?? ''), text: W.memberOf })).filter(ok).slice(0, spec.limit)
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
