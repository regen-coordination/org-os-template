/** The `index` source (spec 2026-11-27 §3.3, §4 Network and Shelf, §3.7): what the network index read from its
 *  members' accounts, opened read-only. Every record goes through the membrane's rule for "published to the index"
 *  (only members the index reads; never one whose roster entry says `connect: false`; needs and offers while open;
 *  a commons record only with a public_use the commons gives for the open). What a board counts or joins (a member's
 *  card, a topic, an edge) is built only from records the rule admitted. Nothing is copied but titles, dates, counts
 *  and links. */
import { existsSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import type { Admitted, BoardKind, WallItem } from '../../../../app/src/portal/wall/wall.model.ts'
import { PortalConfigError } from '../../config.ts'
import { admit, dateOfRecord, NETWORK, type RawRecord } from '../membrane.ts'

export interface IndexSpec { limit: number; subject?: string; member?: string }
export type IndexReader = (kind: BoardKind, spec: IndexSpec) => Admitted<WallItem>[]
interface Member { name: string; did: string; connect?: boolean }

const NOT_NOTES = /^org\.orgosnetwork\.|^app\.certified\.actor\.organization$|^org\.hypercerts\.context\.attachment$/
const words = (s: string) => s.replace(/[-_]+/g, ' ').trim()
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`
const ok = (x: Admitted<WallItem> | null): x is Admitted<WallItem> => x !== null

/** An index folder (members.json and data/index.sqlite, as the network repository keeps it) or the sqlite file. */
export function openIndex(path: string): IndexReader {
  const dir = existsSync(path) && statSync(path).isDirectory() ? path : undefined
  const dbPath = dir ? join(dir, 'data', 'index.sqlite') : path
  if (!existsSync(dbPath)) throw new PortalConfigError(`no index at ${path}: a board that reads the index needs the network's index folder (npm run index:rebuild there)`)
  const db = new DatabaseSync(dbPath, { readOnly: true })
  let rosterRows: { name: string; did: string | null; connect?: boolean }[]
  let rows: { uri: string; did: string; collection: string; record_json: string }[]
  try {
    const table = db.prepare('SELECT name, did FROM members ORDER BY rowid').all() as { name: string; did: string | null }[]
    rosterRows = dir && existsSync(join(dir, 'members.json'))
      ? ((JSON.parse(readFileSync(join(dir, 'members.json'), 'utf8')) as { members?: unknown[] }).members ?? []).map((m: any) => ({ name: String(m.name), did: typeof m.did === 'string' ? m.did : null, ...(m.connect === false ? { connect: false } : {}) }))
      : table
    rows = db.prepare('SELECT uri, did, collection, record_json FROM records').all() as typeof rows
  } finally { db.close() }
  // the roster in its order; a member without an account is listed with an empty DID and reads nothing
  const roster: Member[] = rosterRows.map(m => ({ name: m.name, did: m.did ?? '', ...(m.connect === false ? { connect: false } : {}) }))
  const byDid = new Map(roster.filter(m => m.did).map(m => [m.did, m]))
  const index: Member = { name: 'the index', did: '' }
  const records: RawRecord[] = rows.flatMap(r => { try { return [{ member: byDid.get(r.did), collection: r.collection, uri: r.uri, record: JSON.parse(r.record_json) as Record<string, unknown> }] } catch { return [] } })
  /** The records the rule lets through, each with its raw read beside it for counting and joining. */
  const admitted = records.flatMap(raw => { const a = admit('published to the index', raw); return a ? [{ raw, a }] : [] })
  const synth = (member: Member, kind: string, fields: WallItem) => admit('published to the index', { member, collection: `index#${kind}`, uri: '', record: fields as Record<string, unknown> })
  const notes = (spec: IndexSpec) => admitted
    .filter(({ raw }) => !NOT_NOTES.test(raw.collection) && (!spec.subject || raw.record.domain === spec.subject) && (!spec.member || raw.member?.did === spec.member) && dateOfRecord(raw.record))
    .sort((x, y) => { const a = dateOfRecord(x.raw.record)!, b = dateOfRecord(y.raw.record)!; return a < b ? 1 : a > b ? -1 : x.raw.uri.localeCompare(y.raw.uri) })
  const visible = roster.filter(m => m.connect !== false)

  return (kind, spec) => {
    if (kind === 'latest' || kind === 'notes') return notes(spec).slice(0, spec.limit).map(n => n.a)
    if (kind === 'asks' || kind === 'needs') return admitted.filter(({ raw }) => (raw.collection === `${NETWORK}.need` || (kind === 'asks' && raw.collection === `${NETWORK}.offer`)) && (!spec.member || raw.member?.did === spec.member)).slice(0, spec.limit).map(n => n.a)
    if (kind === 'members') {
      return visible.map(m => {
        // its own words: the network's profile record, else its Certified organisation profile
        const profile = admitted.find(({ raw }) => raw.member === m && raw.collection === `${NETWORK}.profile`)
          ?? admitted.find(({ raw }) => raw.member === m && raw.collection === 'app.certified.actor.organization')
        if (profile) return profile.a
        const n = admitted.filter(({ raw }) => raw.member === m).length
        return synth(m, 'member', { title: m.name, text: !m.did ? 'no account yet' : n ? 'publishing · nothing in its own words yet' : 'account · nothing published yet' })
      }).filter(ok).slice(0, Math.max(spec.limit, visible.length))
    }
    if (kind === 'map') {
      const nodes = visible.map(m => synth(m, 'node', { title: m.name, caption: 'node' }))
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
      const edges = [...pairs.values()].map(p => synth(index, 'edge', { title: p.a.name, text: p.b.name, caption: 'edge', meta: p.both ? 'both published' : 'one side published' }))
      return [...nodes, ...edges].filter(ok)
    }
    if (kind === 'knows') {
      const topics = new Map<string, Set<string>>(), counts = new Map<string, number>()
      for (const { raw } of admitted) {
        const d = typeof raw.record.domain === 'string' ? raw.record.domain : undefined
        if (!d || NOT_NOTES.test(raw.collection) || !raw.member) continue
        counts.set(d, (counts.get(d) ?? 0) + 1); topics.set(d, (topics.get(d) ?? new Set()).add(raw.member.name))
      }
      return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, spec.limit)
        .map(([d, n]) => synth(index, 'topic', { title: words(d), text: plural(n, 'note'), meta: [...topics.get(d)!].sort().join(', ') })).filter(ok)
    }
    if (kind === 'libraries') {
      const counts = new Map<Member, number>()
      for (const n of notes(spec)) if (n.raw.member) counts.set(n.raw.member, (counts.get(n.raw.member) ?? 0) + 1)
      return [...counts].sort((a, b) => b[1] - a[1] || a[0].name.localeCompare(b[0].name)).slice(0, spec.limit)
        .map(([m, n]) => synth(m, 'library', { title: m.name, text: `${plural(n, 'note')} on this shelf` })).filter(ok)
    }
    if (kind === 'networks') {
      return admitted.filter(({ raw }) => raw.collection === `${NETWORK}.link` && raw.member?.did === spec.member && raw.record.relation === 'memberOf')
        .map(({ raw }) => synth(raw.member!, 'network', { title: String(raw.record.network ?? raw.record.subject ?? ''), text: 'member of' })).filter(ok).slice(0, spec.limit)
    }
    // cites: the lines where one group cites another need the commons' citation records, not read yet
    return []
  }
}

/** The newest notes (the `latest` board): kept for callers that hold only the sqlite file. */
export function readLatest(dbPath: string, spec: { limit: number; subject?: string }): Admitted<WallItem>[] {
  return openIndex(dbPath)('latest', spec)
}
