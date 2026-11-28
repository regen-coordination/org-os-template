/** The `index` source, read-only, for the `latest` board (spec 2026-11-27 §3.7, F1): the newest notes the network
 *  index read from its members' accounts, newest first by the date each record gives itself (createdAt, else
 *  last_reviewed, as the network portal's "What they know" does), each with its publisher's name and its own link.
 *  Nothing is copied but the title, the date and the link; only members the index reads; never profiles, links,
 *  needs or offers. The "do not connect" and withdrawn rules join with the full index adapter (slice 2). */
import { existsSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import type { Admitted, WallItem } from '../../../../app/src/portal/wall/wall.model.ts'
import { PortalConfigError } from '../../config.ts'
import { admit, dateOfRecord } from '../membrane.ts'

const NOT_NOTES = /^org\.orgosnetwork\.|^app\.certified\.actor\.organization$|^org\.hypercerts\.context\.attachment$/

export function readLatest(dbPath: string, spec: { limit: number; subject?: string }): Admitted<WallItem>[] {
  if (!existsSync(dbPath)) throw new PortalConfigError(`no index at ${dbPath}: a latest board reads the network's index (npm run index:rebuild there)`)
  const db = new DatabaseSync(dbPath, { readOnly: true })
  try {
    const members = new Map((db.prepare('SELECT name, did FROM members').all() as { name: string; did: string | null }[]).filter(m => m.did).map(m => [m.did!, { name: m.name, did: m.did! }]))
    const rows = db.prepare('SELECT uri, did, collection, record_json FROM records').all() as { uri: string; did: string; collection: string; record_json: string }[]
    const notes = rows.flatMap(r => {
      if (NOT_NOTES.test(r.collection)) return []
      let record: Record<string, unknown>
      try { record = JSON.parse(r.record_json) as Record<string, unknown> } catch { return [] }
      const date = dateOfRecord(record)
      if (!date || (spec.subject && record.domain !== spec.subject)) return []
      return [{ uri: r.uri, date, raw: { member: members.get(r.did), collection: r.collection, uri: r.uri, record } }]
    })
    notes.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.uri.localeCompare(b.uri)))
    const out: Admitted<WallItem>[] = []
    for (const n of notes) { if (out.length >= spec.limit) break; const a = admit('published to the index', n.raw); if (a) out.push(a) }
    return out
  } finally { db.close() }
}
