// The network index, read (the member's window, /network). The index is a SQLite file the separate org-os-network repo
// builds (its index/src/db.mjs: tables `members`, `meta` and `records(uri, did, collection, rkey, cid, record_json,
// indexed_at)`). The Hub opens it read-only, reads it whole and closes it; it never writes to it. Where it is: the
// admin flag `--network-index <path>`, else the env var ORG_OS_NETWORK_INDEX. This is the one place the index is read:
// when the index is served over HTTP, `readNetworkIndex` is what changes, and its answer keeps this shape.
//
// The same path may name a snapshot directory instead (SNAPSHOT.md, F2): `snapshot.json` (`readAt`, `accounts`) and
// `records/<collection>.json` (`{ records: [{ uri, did, cid, firstSeen, value }] }`), read whole from disk through the
// engine's own check (checkedSnapshot): every file snapshot.json lists, checked against its sum before any is read, and
// only those; one that does not match is refused in the engine's sentence, so the window never shows what a portal build
// refuses (the index contract, item 6; portals 0.4.4). The snapshot read from an https address is not here yet: it would
// fetch, and nothing in this module fetches.
//
// Who asked to be left off is taken out here (org-os-network docs/LEAVE-OFF.md §1a), where every screen reads, so that none can
// forget it: members' screens too. The list is the one in force (serve.ts): named by
// ORG_OS_NETWORK_LEAVE_OFF, else the one a person keeps on the portals' screen. The keeper's database holds everyone, so with
// no list nothing of it is shown; a snapshot was written with one. A list that cannot be read, is not one, or holds a request
// that cannot be told, shows nothing: never everybody.
//
// A library's record comes out in the file's names, whichever edition of the types it was published in (the show rule's
// edition.mjs), so no screen asks which. One that says both editions can't be read, and is skipped.
import { existsSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { leaveOffOf, type LeaveOff } from '../../../show-rule/src/leave-off.mjs'
import { inFileNames } from '../../../show-rule/src/edition.mjs'
import { readingAge } from '../../lib/federation/shelf.mjs'
import type { IndexRecord } from '../../lib/federation/window.mjs'
import { NETWORK } from '../../../show-rule/src/namespace.mjs'
import { PortalConfigError } from '@org-os/portals/config'
import { checkedSnapshot } from '@org-os/portals/sources/index'

export type { IndexRecord }

/** `connecting`: a snapshot account's own word on being connected (`nobody`), when it gives one (W3). */
export interface IndexMember { name: string; did: string | null; handle: string | null; connecting?: string }
export interface NetworkIndex {
  /** What was read: the keeper's SQLite file, or a snapshot directory. */
  source: 'sqlite' | 'snapshot'
  /** When the index was last rebuilt (its `meta.rebuilt_at`, a snapshot's `readAt`), or null. */
  rebuiltAt: string | null
  members: IndexMember[]
  records: IndexRecord[]
}

/** Said when no index is set. */
export const NO_INDEX = 'No network index is configured for this Hub, so nothing the network has published is shown here.'
/** Said when one is set but can't be read. The path is not said: it is the server's, not the page's. */
export const UNREADABLE_INDEX = "The network index set for this Hub can't be read, so nothing the network has published is shown here."

/** Said of the keeper's database when this Hub names no list: it holds everyone, and some may have asked not to be shown. */
export const NO_LIST = 'The network index set for this Hub holds every group, and this Hub names no list of who asked to be left off, so nothing of it is shown here.'
/** Said of a list that can't be read or told. Neither its place nor anybody in it is said. */
export const BAD_LIST = 'The list of who asked to be left off can’t be read, or holds a request that can’t be told, so nothing the network has published is shown here.'

/** Where the index is: `--network-index <path>`, else ORG_OS_NETWORK_INDEX; null when neither is set. */
export function networkIndexPath(argv: readonly string[], env: Record<string, string | undefined>): string | null {
  const i = argv.indexOf('--network-index')
  const flag = i >= 0 ? argv[i + 1] : undefined
  const path = (flag && !flag.startsWith('--') ? flag : env.ORG_OS_NETWORK_INDEX)?.trim()
  return path ? path : null
}

const text = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null)
const isObject = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v)

/** A snapshot file larger than this is refused as unreadable rather than read into memory. */
const SNAPSHOT_FILE_MAX = 64 * 1024 * 1024

/** A file of the snapshot that is a file and not too large. */
function fits(path: string): boolean {
  try { const st = statSync(path); return st.isFile() && st.size <= SNAPSHOT_FILE_MAX } catch { return false }
}

/** A JSON file of the snapshot, or undefined when it is missing, too large or does not parse. */
function readJson(path: string): unknown {
  try {
    const st = statSync(path)
    if (!st.isFile() || st.size > SNAPSHOT_FILE_MAX) return undefined
    return JSON.parse(readFileSync(path, 'utf8'))
  } catch { return undefined }
}

/** `at://<did>/<collection>/<rkey>` taken apart, or null. */
function partsOf(uri: string): { did: string; collection: string; rkey: string } | null {
  const m = /^at:\/\/([^/]+)\/([^/]+)\/([^/]+)$/.exec(uri)
  return m ? { did: m[1]!, collection: m[2]!, rkey: m[3]! } : null
}

/** A snapshot directory, read whole through the engine's sum check; one it refuses is refused here in its sentence. A
 *  listed records file or a record that does not read is skipped; a records file snapshot.json does not list is not read. */
function readSnapshotDir(dir: string): { index: NetworkIndex } | { problem: string } {
  // The Hub's own size cap stays: snapshot.json and each file it lists (inside the folder) is a file under SNAPSHOT_FILE_MAX
  // before the engine reads any; a listed path that leaves the folder is the engine's to refuse, in its sentence.
  const listed = readJson(join(dir, 'snapshot.json'))
  if (!isObject(listed)) return { problem: UNREADABLE_INDEX }
  const inside = isObject(listed.files) ? Object.keys(listed.files).filter(rel => !rel.includes('..') && !rel.startsWith('/')) : []
  if (!inside.every(rel => fits(join(dir, rel)))) return { problem: UNREADABLE_INDEX }
  let checked: ReturnType<typeof checkedSnapshot>
  try { checked = checkedSnapshot(dir) } catch (e) { return { problem: e instanceof PortalConfigError ? e.message : UNREADABLE_INDEX } }
  const snapshot: unknown = checked.meta
  if (!isObject(snapshot)) return { problem: UNREADABLE_INDEX }
  const members: IndexMember[] = (Array.isArray(snapshot.accounts) ? snapshot.accounts : []).filter(isObject)
    .filter(a => text(a.name) !== null).map(a => {
      const connecting = text(a.connecting)
      return { name: String(a.name), did: text(a.did), handle: text(a.handle), ...(connecting ? { connecting } : {}) }
    })
  const records: IndexRecord[] = []
  for (const [rel, written] of checked.files) {
    if (!/^records\/[^/]+\.json$/.test(rel)) continue
    let body: unknown
    try { body = JSON.parse(written) } catch { continue }
    if (!isObject(body) || !Array.isArray(body.records)) continue
    for (const r of body.records) {
      if (!isObject(r) || !isObject(r.value)) continue
      const uri = text(r.uri)
      const parts = uri ? partsOf(uri) : null
      if (!uri || !parts) continue
      const value = inFileNames(parts.collection, r.value)
      if (value === null) continue
      records.push({ uri, did: text(r.did) ?? parts.did, collection: parts.collection, rkey: parts.rkey, cid: text(r.cid), firstSeen: text(r.firstSeen), value })
    }
  }
  records.sort((a, b) => (a.uri < b.uri ? -1 : a.uri > b.uri ? 1 : 0))
  return { index: { source: 'snapshot', rebuiltAt: text(snapshot.readAt), members, records } }
}

const PROFILE = `${NETWORK}.profile`
const ORGANISATION = 'app.certified.actor.organization'
/** A list larger than this is not one. */
const LIST_MAX = 1024 * 1024

/** The list a path names: null for none named, 'bad' for one that can't be read or is not a list. */
function listAt(path: string | null | undefined): LeaveOff | 'bad' | null {
  const at = (path ?? '').trim()
  if (at === '') return null
  try {
    const st = statSync(at)
    if (!st.isFile() || st.size > LIST_MAX) return 'bad'
    return leaveOffOf(JSON.parse(readFileSync(at, 'utf8'))) ?? 'bad'
  } catch { return 'bad' }
}

/** The account a record's subject is, or is in the repository of: a DID, an at:// address, or a reference with a uri. */
function accountOf(subject: unknown): string | null {
  const s = isObject(subject) ? subject.uri : subject
  return typeof s === 'string' ? s.replace(/^at:\/\//, '').split('/')[0]! : null
}

/** The index without any group on the list, nor any record that points at one; null where one can't be told. A group's addresses
 *  are the ones it publishes of itself: its profile's site and instance, and its Certified organisation's. */
function without(index: NetworkIndex, list: LeaveOff): NetworkIndex | null {
  const sites = new Map<string, unknown[]>()
  const add = (did: string, more: unknown[]) => sites.set(did, [...(sites.get(did) ?? []), ...more])
  for (const m of index.members) if (m.did !== null) add(m.did, [])
  for (const r of index.records) {
    add(r.did, r.collection === PROFILE || r.collection === ORGANISATION
      ? [r.value.homepage, r.value.instance, ...(Array.isArray(r.value.urls) ? r.value.urls.map(u => (isObject(u) ? u.url : null)) : [])] : [])
  }
  const off = new Set<string>()
  for (const [did, its] of sites) {
    const answer = list.answer({ dids: [did], sites: its })
    if (answer === 'ask') return null
    if (answer === 'off') off.add(did)
  }
  // An account the index only points at (a link's subject) has no address here: it is off by its DID alone.
  const isOff = (did: unknown): boolean => typeof did === 'string' && (off.has(did) || list.answer({ dids: [did], sites: [] }) === 'off')
  return { ...index, members: index.members.filter(m => !isOff(m.did)), records: index.records.filter(r => !isOff(r.did) && !isOff(accountOf(r.value.subject))) }
}

/** The whole index, read-only, or why it can't be read; without who asked to be left off. Never throws, never writes. A snapshot
 *  past its days, or whose day can't be read, shows nobody: someone who asked after it was read would still be on it. `leaveOff`:
 *  the path of the list in force, which the Hub gives (null: none); not given, the one the environment names. */
export function readNetworkIndex(path: string | null, opts: { now?: Date; leaveOff?: string | null } = {}): { index: NetworkIndex } | { problem: string } {
  const got = readWhole(path)
  if ('problem' in got) return got
  const list = listAt(opts.leaveOff === undefined ? process.env.ORG_OS_NETWORK_LEAVE_OFF : opts.leaveOff)
  if (list === 'bad') return { problem: BAD_LIST }
  if (list === null && got.index.source === 'sqlite') return { problem: NO_LIST }
  if (got.index.source === 'snapshot') {
    const now = opts.now ?? new Date()
    const { state } = readingAge(got.index.rebuiltAt, now)
    const ahead = got.index.rebuiltAt !== null && Date.parse(got.index.rebuiltAt) - now.getTime() > 86_400_000
    if (state === 'stopped' || state === 'unknown' || ahead) return { index: { ...got.index, members: [], records: [] } }
  }
  if (list === null) return got
  const left = without(got.index, list)
  return left === null ? { problem: BAD_LIST } : { index: left }
}

/** The whole index as it is kept, read-only, or why it can't be read. Never throws, never writes: the file is opened with
 *  `readOnly`, so even a statement that would write is refused by SQLite. A record whose JSON does not read is skipped. */
function readWhole(path: string | null): { index: NetworkIndex } | { problem: string } {
  if (!path) return { problem: NO_INDEX }
  try {
    if (!existsSync(path)) return { problem: UNREADABLE_INDEX }
    if (statSync(path).isDirectory()) return readSnapshotDir(path)
    if (!statSync(path).isFile()) return { problem: UNREADABLE_INDEX }
  } catch { return { problem: UNREADABLE_INDEX } }
  let db: DatabaseSync | null = null
  try {
    db = new DatabaseSync(path, { readOnly: true })
    const meta = db.prepare("SELECT value FROM meta WHERE key = 'rebuilt_at'").get() as { value?: unknown } | undefined
    const members = (db.prepare('SELECT name, did, handle FROM members ORDER BY name').all() as Record<string, unknown>[])
      .map(m => ({ name: String(m.name), did: text(m.did), handle: text(m.handle) }))
    const records: IndexRecord[] = []
    for (const r of db.prepare('SELECT uri, did, collection, rkey, cid, record_json FROM records ORDER BY uri').all() as Record<string, unknown>[]) {
      let value: unknown
      try { value = JSON.parse(String(r.record_json)) } catch { continue }
      if (!isObject(value)) continue
      const named = inFileNames(String(r.collection), value)
      if (named === null) continue
      records.push({ uri: String(r.uri), did: String(r.did), collection: String(r.collection), rkey: String(r.rkey), cid: text(r.cid), firstSeen: null, value: named })
    }
    return { index: { source: 'sqlite', rebuiltAt: text(meta?.value), members, records } }
  } catch {
    return { problem: UNREADABLE_INDEX }
  } finally {
    try { db?.close() } catch { /* already closed */ }
  }
}
