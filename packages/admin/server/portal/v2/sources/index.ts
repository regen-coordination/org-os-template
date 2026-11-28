/** The `index` source, read-only, for the `latest` board (spec 2026-11-27 §3.7, F1): the newest notes the network
 *  index read from its members' accounts, newest first by the date each record gives itself (createdAt, else
 *  last_reviewed, as the network portal's "What they know" does), each with its publisher's name and its own link.
 *  Nothing is copied but the title, the date and the link; only members the index reads; never profiles, links,
 *  needs or offers. The "do not connect" and withdrawn rules join with the full index adapter (slice 2). */
import { existsSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import type { Admitted, WallItem } from '../../../../app/src/portal/wall/wall.model.ts'
import { PortalConfigError } from '../../config.ts'
import { admit } from '../membrane.ts'

const NOT_NOTES = /^org\.orgosnetwork\.|^app\.certified\.actor\.organization$|^org\.hypercerts\.context\.attachment$/
const KIND_WORDS: Record<string, string> = {
  'xyz.regencoordination.kb.claimEvidence': 'claim', 'xyz.regencoordination.kb.conceptLineage': 'lineage', 'xyz.regencoordination.kb.encyclopediaEntry': 'entry',
}
const ISO = /^\d{4}-\d{2}-\d{2}(T[\d:.]+(Z|[+-]\d{2}:\d{2}))?$/
const kindOf = (c: string) => KIND_WORDS[c] ?? (c.split('.').pop() ?? '').replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase()
const word = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null)
const dateOf = (r: Record<string, unknown>) => { for (const k of ['createdAt', 'last_reviewed']) { const v = word(r[k]); if (v && ISO.test(v) && !Number.isNaN(Date.parse(v))) return v } return null }

export function readLatest(dbPath: string, spec: { limit: number; subject?: string }): Admitted<WallItem>[] {
  if (!existsSync(dbPath)) throw new PortalConfigError(`no index at ${dbPath}: a latest board reads the network's index (npm run index:rebuild there)`)
  const db = new DatabaseSync(dbPath, { readOnly: true })
  try {
    const names = new Map((db.prepare('SELECT name, did FROM members').all() as { name: string; did: string | null }[]).filter(m => m.did).map(m => [m.did!, m.name]))
    const rows = db.prepare('SELECT uri, did, collection, record_json FROM records').all() as { uri: string; did: string; collection: string; record_json: string }[]
    const notes = rows.flatMap(r => {
      const who = names.get(r.did)
      if (!who || NOT_NOTES.test(r.collection)) return []
      let rec: Record<string, unknown>
      try { rec = JSON.parse(r.record_json) as Record<string, unknown> } catch { return [] }
      const date = dateOf(rec)
      if (!date) return []
      if (spec.subject && word(rec.domain) !== spec.subject) return []
      const title = word(rec.title) ?? word(rec.name) ?? word(rec.displayName)
      const url = word(rec.url)
      return [{ uri: r.uri, date, item: { title: kindOf(r.collection), ...(title ? { text: title } : {}), meta: who, date: date.slice(0, 10), ...(url && url.startsWith('https://') ? { href: url } : {}) } }]
    })
    notes.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.uri.localeCompare(b.uri)))
    return notes.slice(0, spec.limit).map(n => admit<WallItem>(n.item, 'published to the index'))
  } finally { db.close() }
}
