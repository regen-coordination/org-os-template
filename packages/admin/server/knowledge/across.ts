/** The window's read routes (W1; lf-work-os spec 2026-11-28-window-design §2): the library across groups.
 *
 *    GET /api/knowledge/across                     the subjects, and published lately
 *    GET /api/knowledge/across/:subject            one subject's shelf: yours beside other groups', with the lines
 *    GET /api/knowledge/across/entry/:type/:slug   an entry's shelf: other groups' notes on its subject
 *
 *  Members only (not in PUBLIC_READS), behind the knowledge routes' own canon check (routes.ts mounts them). Read-only:
 *  the group's notes through kms (`readShelfNotes`), the index through its one reader (`readNetworkIndex`). Nothing is
 *  written, fetched or published, and what is worked out against the group's own notes stays in this answer.
 *
 *  Other groups' notes are the index's library notes, never the group's own account's (they are "yours" already) and
 *  never a private peer's (federation.yaml), as the Network page reads them. Past 14 days the index's reading is too old
 *  to show them at all (SNAPSHOT.md §4): the group's own notes stay. */
import { join } from 'node:path'
import { readFederation } from '../../lib/federation/read.mjs'
import { isPublishedPeer } from '../../lib/standards/federation.mjs'
import {
  isLibraryNote, latelyAcross, readingAge, shelfOf, subjectsOf, theirNote,
  type Line, type OwnNote, type TheirNote,
} from '../../lib/federation/shelf.mjs'
import { readNetworkIndex, type IndexRecord } from '../network-index/read.ts'
import { readYamlObject } from '../resources/util.ts'
import { readShelfNotes } from './read.ts'
import { readLedger } from '../proposals/ledger.ts'
import { standingOf } from '../../lib/workspace/put-forward.mjs'
import { CONNECTED_PATH, connectionState, readConnections, type Connection } from '../../lib/workspace/connected.mjs'
import { fileBase, fileText } from '../workspace/files.ts'
import { NETWORK } from '../../../show-rule/src/namespace.mjs'

export type { Line, OwnNote, TheirNote }

export interface AcrossDeps {
  repo: string
  /** The index (a SQLite file or a snapshot directory), or null when none is set (`networkIndexPath`). */
  indexPath: string | null
  /** The list in force of who asked not to be shown (a path; null: none), asked at each reading: the portals' own
   *  (portal/v2/leaveOffList.ts). Not given, the one the environment names. */
  leaveOff?: () => string | null
  now?: () => Date
}

/** The index's reading as the pages say it: whether one is set, why it can't be read, when it was read, how old. */
export interface Reading {
  configured: boolean
  problem: string | null
  readAt: string | null
  days: number | null
  state: 'fresh' | 'warn' | 'stopped' | 'unknown'
  /** How many accounts the index reads (those with an account). */
  accounts: number
}
export interface SubjectRow { subject: string; own: number; libraries: { name: string; count: number }[]; total: number }
interface Base { configured: boolean; reason: string | null; instance: string | null; reading: Reading }
export interface AcrossView extends Base { subjects: SubjectRow[]; lately: { ordered: boolean; items: TheirNote[] } }
/** One of the group's pointers on a shelf (W3), with where it stands. `theirs` is the note as the index holds it, only
 *  while it is there and its owner lets it be connected. `library` is empty, and `note` null, for one the reading does not hold. */
export interface ConnectedRow {
  subject: string; shelf: string; note: string | null; by: string; at: string; seen: string | null
  state: 'current' | 'changed' | 'withdrawn' | 'nobody' | 'not-read'
  library: string
  theirs: TheirNote | null
}
/** The connections file as it stands: what a Connect, a Remove or a Mark as seen is staged against (a tray file op). */
export interface ConnectedFile { text: string | null; base: string | null }
export interface ShelfView extends Base { subject: string; yours: OwnNote[]; theirs: { library: string; notes: TheirNote[] }[]; lines: Line[]; connected: ConnectedRow[]; file: ConnectedFile }
export interface EntryShelfView { reading: Reading; subject: string | null; theirs: TheirNote[]; lines: Line[]; file: ConnectedFile }

/** How many of other groups' notes an entry's aside shows. */
export const ENTRY_SHELF_LIMIT = 5

const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() !== '' ? v.trim() : null)

/** Everything one answer needs, read once: the group's notes, and other groups' notes as the index holds them. */
async function readBoth(deps: AcrossDeps) {
  const now = (deps.now ?? (() => new Date()))()
  const mine = await readShelfNotes(deps.repo, { now: now.toISOString() })
  const fed = readFederation(readYamlObject(join(deps.repo, 'federation.yaml')))
  const selfDid = (mine.configured ? mine.did : null) ?? str(fed.identity.did)
  const privateDids = fed.peers.filter(p => !isPublishedPeer(p) && p.did !== null).map(p => p.did as string)
  const excluded = new Set([...(selfDid ? [selfDid] : []), ...privateDids])

  const read = readNetworkIndex(deps.indexPath, { now, ...(deps.leaveOff ? { leaveOff: deps.leaveOff() } : {}) })
  const index = 'index' in read ? read.index : null
  const age = readingAge(index?.rebuiltAt ?? null, now)
  const reading: Reading = {
    configured: index !== null,
    problem: 'problem' in read ? read.problem : null,
    readAt: index?.rebuiltAt ?? null,
    days: age.days,
    state: index ? age.state : 'unknown',
    // An organisation that says `connecting: nobody` is not one the index reads for the window (its notes are dropped from
    // a snapshot), so it is not counted (the network tab's cross-check, 28 Nov).
    accounts: index ? index.members.filter(m => m.did !== null && m.connecting !== 'nobody').length : 0,
  }
  const libraryOf = (did: string): string => {
    const m = index?.members.find(x => x.did === did)
    return m?.name ?? m?.handle ?? did
  }
  // Too old to show as current, or nothing read: no other group's note at all.
  const records: IndexRecord[] = index && age.state !== 'stopped'
    ? index.records.filter(r => !excluded.has(r.did) && isLibraryNote(r.value))
    : []
  // "Do not connect" (W3): a profile in the index that says `connecting: nobody`, or a snapshot account that does. Read from
  // the index only, never fetched from the group's own server (which would tell it who is looking).
  const nobody = new Set<string>([
    ...(index?.records ?? []).filter(r => r.collection === `${NETWORK}.profile` && str(r.value.connecting) === 'nobody').map(r => r.did),
    ...(index?.members ?? []).filter(m => m.did !== null && m.connecting === 'nobody').map(m => m.did as string),
  ])
  const theirs: TheirNote[] = records.map(r => {
    const n = theirNote(r, libraryOf(r.did))
    return nobody.has(r.did) ? { ...n, connectable: false, why: `${n.library} asks not to be connected.` } : { ...n, connectable: true }
  })
  // The group's pointers (W3), from its own files; each one's state against this reading.
  const file: ConnectedFile = { text: fileText(deps.repo, CONNECTED_PATH), base: fileBase(deps.repo, CONNECTED_PATH) }
  const pointers: Connection[] = readConnections(file.text).entries
  const byUri = new Map((index?.records ?? []).map(r => [r.uri, r]))
  const held = { configured: index !== null, stopped: age.state === 'stopped', records: new Map([...byUri].map(([u, r]) => [u, { cid: r.cid ?? null }])), nobody }
  const connectedOn = (subject: string): ConnectedRow[] => pointers.filter(p => p.shelf === subject).map(p => {
    const state = connectionState(p, held)
    const rec = byUri.get(p.subject)
    const did = p.subject.split('/')[2] ?? ''
    const drawn = (state === 'current' || state === 'changed') && rec && !excluded.has(rec.did)
    // A note the reading does not hold may be of a group that asked to be left off: whose it is, is not said (the pointer stays in the
    // group's own file, where it is kept).
    const unread = state === 'withdrawn' || state === 'not-read'
    return { subject: p.subject, shelf: p.shelf, note: unread ? null : p.note ?? null, by: p.by, at: p.at, seen: p.seen, state, library: unread ? '' : libraryOf(did), theirs: drawn ? theirNote(rec, libraryOf(rec.did)) : null }
  })
  const flagged = (notes: TheirNote[], subject: string): TheirNote[] => notes.map(n => ({ ...n, connected: pointers.some(p => p.subject === n.uri && p.shelf === subject) }))
  // Where each note stands when put forward (W2), from the proposals ledger, read once.
  const ledger = mine.configured ? readLedger(deps.repo).entries as Record<string, unknown>[] : []
  const own: OwnNote[] = mine.configured
    ? mine.notes.map(n => ({ id: n.id, type: n.type, slug: n.slug, title: n.title, lane: n.lane, mark: n.mark, atUri: n.atUri, updated: n.updated, subject: n.subject, source: n.source, cites: n.cites, reviewFirst: n.reviewFirst,
      standing: standingOf(ledger, `knowledge:${n.type}/${n.slug}`, { lane: n.lane, atUri: n.atUri }) }))
    : []
  const base: Base = { configured: mine.configured, reason: mine.configured ? null : mine.reason, instance: mine.configured ? mine.instance : null, reading }
  return { base, own, theirs, records, libraryOf, file, connectedOn, flagged }
}

/** The subjects across groups, and published lately. */
export async function acrossOf(deps: AcrossDeps): Promise<AcrossView> {
  const { base, own, theirs, records, libraryOf } = await readBoth(deps)
  return { ...base, subjects: subjectsOf(own, theirs), lately: latelyAcross(records, libraryOf) }
}

/** One subject's shelf. A subject nobody holds is an empty shelf. */
export async function shelfViewOf(deps: AcrossDeps, subject: string): Promise<ShelfView> {
  const { base, own, theirs, file, connectedOn, flagged } = await readBoth(deps)
  const shelf = shelfOf(subject, own, theirs)
  return { ...base, subject, ...shelf, theirs: shelf.theirs.map(g => ({ ...g, notes: flagged(g.notes, subject) })), connected: connectedOn(subject), file }
}

/** An entry's shelf: other groups' notes on its subject, those with a line to it first, at most ENTRY_SHELF_LIMIT. */
export async function entryShelfOf(deps: AcrossDeps, type: string, slug: string): Promise<EntryShelfView> {
  const { base, own, theirs, file, flagged } = await readBoth(deps)
  const id = `${type}/${slug}`
  const subject = own.find(n => n.id === id)?.subject ?? null
  if (!subject) return { reading: base.reading, subject: null, theirs: [], lines: [], file }
  const shelf = shelfOf(subject, own, theirs)
  const lines = shelf.lines.filter(l => l.from === id || l.to === id)
  const touched = new Set(lines.flatMap(l => [l.from, l.to]))
  const notes = shelf.theirs.flatMap(g => g.notes)
  const ordered = [...notes.filter(n => touched.has(n.uri)), ...notes.filter(n => !touched.has(n.uri))]
  return { reading: base.reading, subject, theirs: flagged(ordered.slice(0, ENTRY_SHELF_LIMIT), subject), lines, file }
}
