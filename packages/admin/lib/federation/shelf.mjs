// packages/admin/lib/federation/shelf.mjs
//
// The window's shelf (W1 Read; lf-work-os spec 2026-11-28-window-design §2): one subject read across libraries. The
// group's own notes (every lane it may see) beside other groups' published notes (read from the network index), with
// the lines between them. Pure and deterministic; relative imports only, so the app may import it too.
//
// - A subject is a note's `domain`, as the groups spell it: nothing is coined. (A keeper's shelf definitions, when the
//   network keeps them, replace this mapping.)
// - Lines: "cites" when a note names another's AT-URI; "same source" when two notes read the same page — a shared
//   source, never a citation. Only where one library meets another (SHELVES.md): never between two notes of one
//   library, the group's own or another's.
// - Dates are honest (SNAPSHOT.md §5): the record's own, else the day the index first read it.

import { recordDate, recordKind, recordTitle } from './window.mjs'

/** How old the index's reading may be: warn past 2 days, stop showing other groups' notes past 14 (SNAPSHOT.md §4). */
export const SNAPSHOT_LIMITS = Object.freeze({ warnDays: 2, stopDays: 14 })

/** @typedef {import('./window.mjs').IndexRecord} IndexRecord */
/** @typedef {{ at: string, by: 'created' | 'reviewed' | 'reviewed-ai' | 'first-read' }} HonestDate */
/** `standing`: where the note stands when put forward (lib/workspace/put-forward.mjs), when the reader knows it. `reviewFirst`:
 *  a person has to review it before it may be put forward.
 *  @typedef {{ id: string, type: string, slug: string, title: string, lane: string, mark: unknown, atUri: string | null, updated: string | null, subject: string | null, source: string | null, cites: string[], reviewFirst: boolean, standing?: import('../workspace/put-forward.mjs').Standing }} OwnNote */
/** `cid`: the version read (a connection's `seen`). `connectable`, `why`, `connected`: set by the read routes (W3) — whether
 *  its owner lets it be connected, why not, and whether this library already points to it on the shelf at hand.
 *  @typedef {{ uri: string, did: string, library: string, kind: string, title: string, date: HonestDate | null, source: string | null, cites: string[], page: string | null, subject: string | null, cid: string | null, connectable?: boolean, why?: string, connected?: boolean }} TheirNote */
/** @typedef {{ from: string, to: string, kind: 'cites' | 'same-source', source?: string }} Line */

/** @param {unknown} v @returns {string | null} */
const str = v => (typeof v === 'string' && v.trim() !== '' ? v.trim() : null)
/** @param {unknown} v @returns {Record<string, unknown>} */
const obj = v => (v && typeof v === 'object' && !Array.isArray(v) ? /** @type {Record<string, unknown>} */ (v) : {})
const byText = (/** @type {string} */ a, /** @type {string} */ b) => (a < b ? -1 : a > b ? 1 : 0)

/** A note a library published: kms writes `maturity` and `public_use` on every note; profiles, links, needs, offers
 *  and Certified records carry neither. @param {Record<string, unknown>} value */
export function isLibraryNote(value) {
  return str(value.maturity) !== null && str(value.public_use) !== null
}

/** The note's subject: its `domain`, trimmed, as spelled. @param {Record<string, unknown>} value @returns {string | null} */
export function subjectOf(value) {
  return str(value.domain)
}

/** The page a note was read from: `provenance.origin`, else `source_lineage`; the fragment and one trailing slash
 *  dropped, and a web address read with https and its host lower-cased, so the same page matches however it was written.
 *  @param {Record<string, unknown>} value @returns {string | null} */
export function sourceOf(value) {
  const raw = str(obj(value.provenance).origin) ?? str(value.source_lineage)
  if (!raw) return null
  let s = raw.replace(/#.*$/, '').replace(/\/$/, '')
  const web = /^https?:\/\/([^/?]+)(.*)$/i.exec(s)
  if (web) s = `https://${web[1].toLowerCase()}${web[2]}`
  return s === '' ? null : s
}

/** The AT-URIs a note names in `related_resources` and `related_concepts` (strings, or objects' `uri`), once each.
 *  @param {Record<string, unknown>} value @returns {string[]} */
export function citesOf(value) {
  /** @type {string[]} */
  const out = []
  for (const field of [value.related_resources, value.related_concepts]) {
    if (!Array.isArray(field)) continue
    for (const x of field) {
      const uri = typeof x === 'string' ? x.trim() : str(obj(x).uri)
      if (uri && uri.startsWith('at://') && !out.includes(uri)) out.push(uri)
    }
  }
  return out
}

/** A datetime that reads: an ISO date at its start, and Date.parse accepts it. @param {string | null} v */
const readable = v => v !== null && /^\d{4}-\d{2}-\d{2}/.test(v) && !Number.isNaN(Date.parse(v))

/** The date a note gives itself (`createdAt`, else its review day), else the day the index first read it; never
 *  "published on" unless the record says so. @param {Record<string, unknown>} value @param {string | null} firstSeen
 *  @returns {HonestDate | null} */
export function honestDate(value, firstSeen) {
  const own = recordDate(value)
  if (own) return own
  return readable(firstSeen) ? { at: /** @type {string} */ (firstSeen), by: 'first-read' } : null
}

/** A date as milliseconds; a bare day is read at midnight UTC. Undated sorts last. @param {HonestDate | null} d */
const msOf = d => (d ? Date.parse(/^\d{4}-\d{2}-\d{2}$/.test(d.at) ? `${d.at}T00:00:00.000Z` : d.at) : -Infinity)

/** How old the index's reading is, in whole days, and what a reader does about it.
 *  @param {string | null} readAt @param {Date} now
 *  @returns {{ days: number | null, state: 'fresh' | 'warn' | 'stopped' | 'unknown' }} */
export function readingAge(readAt, now) {
  if (!readable(readAt)) return { days: null, state: 'unknown' }
  const days = Math.max(0, Math.floor((now.getTime() - Date.parse(/** @type {string} */ (readAt))) / 86_400_000))
  return { days, state: days > SNAPSHOT_LIMITS.stopDays ? 'stopped' : days > SNAPSHOT_LIMITS.warnDays ? 'warn' : 'fresh' }
}

/** A record as a shelf shows it. `page` is the note's own page when it names an https one; nothing is copied here.
 *  @param {IndexRecord} record @param {string} library @returns {TheirNote} */
export function theirNote(record, library) {
  const v = record.value
  const kind = recordKind(record.collection)
  const page = str(v.commons_page)
  return {
    uri: record.uri, did: record.did, library, kind, title: recordTitle(v) ?? `${library}: ${kind}`,
    date: honestDate(v, record.firstSeen ?? null), source: sourceOf(v), cites: citesOf(v),
    page: page && /^https:\/\//i.test(page) ? page : null, subject: subjectOf(v), cid: record.cid ?? null,
  }
}

/** Their notes newest first, then by title. @param {TheirNote} a @param {TheirNote} b */
const newerFirst = (a, b) => msOf(b.date) - msOf(a.date) || byText(a.title, b.title) || byText(a.uri, b.uri)

/** Notes grouped by library: most notes first, then by name. @param {TheirNote[]} notes */
function byLibrary(notes) {
  /** @type {Map<string, TheirNote[]>} */
  const groups = new Map()
  for (const n of notes) groups.set(n.library, [...(groups.get(n.library) ?? []), n])
  return [...groups.entries()].map(([library, ns]) => ({ library, notes: ns }))
    .sort((a, b) => b.notes.length - a.notes.length || byText(a.library, b.library))
}

/** The subjects with a note on either side. The ones the group holds come first, then the fullest, then by name.
 *  @param {OwnNote[]} own @param {TheirNote[]} theirs
 *  @returns {{ subject: string, own: number, libraries: { name: string, count: number }[], total: number }[]} */
export function subjectsOf(own, theirs) {
  const subjects = new Set([...own, ...theirs].map(n => n.subject).filter(s => s !== null))
  return [...subjects].map(subject => {
    const mine = own.filter(n => n.subject === subject).length
    const libraries = byLibrary(theirs.filter(n => n.subject === subject)).map(g => ({ name: g.library, count: g.notes.length }))
    return { subject: /** @type {string} */ (subject), own: mine, libraries, total: mine + libraries.reduce((s, l) => s + l.count, 0) }
  }).sort((a, b) => Number(b.own > 0) - Number(a.own > 0) || b.total - a.total || byText(a.subject, b.subject))
}

/** One subject's shelf: yours, theirs by library, and the lines between them.
 *  @param {string} subject @param {OwnNote[]} own @param {TheirNote[]} theirs
 *  @returns {{ yours: OwnNote[], theirs: { library: string, notes: TheirNote[] }[], lines: Line[] }} */
export function shelfOf(subject, own, theirs) {
  const yours = own.filter(n => n.subject === subject)
  const others = theirs.filter(n => n.subject === subject).sort(newerFirst)
  const theirUris = new Set(others.map(n => n.uri))
  const didOf = new Map(others.map(n => [n.uri, n.did]))
  /** @type {Line[]} */
  const lines = []
  for (const n of yours) for (const to of n.cites) if (theirUris.has(to)) lines.push({ from: n.id, to, kind: 'cites' })
  for (const t of others) {
    for (const to of t.cites) {
      const mine = yours.find(n => n.atUri !== null && n.atUri === to)
      if (mine) lines.push({ from: t.uri, to: mine.id, kind: 'cites' })
      else if (theirUris.has(to) && didOf.get(to) !== t.did) lines.push({ from: t.uri, to, kind: 'cites' })
    }
  }
  for (const n of yours) {
    if (!n.source) continue
    for (const t of others) if (t.source === n.source) lines.push({ from: n.id, to: t.uri, kind: 'same-source', source: n.source })
  }
  others.forEach((a, i) => {
    if (!a.source) return
    for (const b of others.slice(i + 1)) if (b.source === a.source && b.did !== a.did) lines.push({ from: a.uri, to: b.uri, kind: 'same-source', source: a.source })
  })
  return { yours, theirs: byLibrary(others), lines }
}

/** A record's order key for "published lately": its createdAt, else when the index first read it (SNAPSHOT.md §5). A
 *  review day is not a publication day, so a record with neither has no key. @param {IndexRecord} r @returns {number | null} */
function latelyKey(r) {
  const created = str(r.value.createdAt)
  if (created && readable(created) && /T/.test(created)) return Date.parse(created)
  const seen = r.firstSeen ?? null
  return readable(seen) ? Date.parse(/** @type {string} */ (seen)) : null
}

/** The newest notes across the accounts the index reads, by the date each gives itself, else the day the index first
 *  read it; a note with neither is left out. When nothing can be told apart (no note dated, or all first read at the
 *  same reading), there is no order to show: `ordered: false` and no items, so nothing arbitrary is called new.
 *  @param {IndexRecord[]} records library notes, already filtered @param {(did: string) => string} libraryOf
 *  @param {number} [limit] @returns {{ ordered: boolean, items: TheirNote[] }} */
export function latelyAcross(records, libraryOf, limit = 5) {
  if (records.length === 0) return { ordered: true, items: [] }
  const keyed = records.map(r => ({ r, k: latelyKey(r) })).filter(x => x.k !== null)
  if (keyed.length === 0 || (keyed.length > 1 && new Set(keyed.map(x => x.k)).size === 1)) return { ordered: false, items: [] }
  keyed.sort((a, b) => (b.k === a.k ? byText(a.r.uri, b.r.uri) : /** @type {number} */ (b.k) - /** @type {number} */ (a.k)))
  return { ordered: true, items: keyed.slice(0, limit).map(x => theirNote(x.r, libraryOf(x.r.did))) }
}
