/** The review queue (library L3, part C): the notes awaiting a person, together by the source they came from, with what
 *  each says. Read-only: a verdict is a tray op like any field edit (lib/workspace/review.mjs), judged by the group's rules. */
import { createHash } from 'node:crypto'
import { answered } from '../../lib/workspace/review.mjs'
import { kms } from './kms.ts'
import { readRows } from './read.ts'
import { knowledgeRecord } from './write.ts'
import type { ReviewNote, ReviewQueue } from './types.ts'

const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() !== '' ? v.trim() : null)

/** What the sitting draws elsewhere, or that says nothing to a reader. */
const HOUSEKEEPING = new Set(['title', 'type', 'id', 'maturity', 'public_use', 'lifecycle_state', 'ai_assisted', 'reviewed_by', 'last_reviewed',
  'work_order', 'source_lineage', 'provenance', 'updated', 'grc20Id'])

const text = (v: unknown): string | null => str(v) ?? (typeof v === 'number' ? String(v)
  : Array.isArray(v) && v.length > 0 && v.every(x => typeof x === 'string' || typeof x === 'number') ? v.join('\n') : null)

/** Where a note says it came from: its lineage, else the origin its provenance names. */
function sourceOf(o: Record<string, unknown>): string | null {
  const origin = o.provenance !== null && typeof o.provenance === 'object' ? (o.provenance as Record<string, unknown>).origin : null
  return str(o.source_lineage) ?? str(origin)
}

export async function reviewQueueOf(repo: string, opts: { now?: string } = {}): Promise<ReviewQueue> {
  const read = await readRows(repo, opts)
  if (!read.configured) return { configured: false, reason: read.reason, count: 0, groups: [], answered: [] }
  const loaded = await kms(repo)
  const config = loaded.ok ? loaded.kms.loadKmsConfig(repo) : null
  // kms's own rule, asked of the note as if it were answered Traced: whether it would go out as that.
  const sourceless = (o: Record<string, unknown>) => loaded.ok && loaded.kms.asShown({ ...o, maturity: 'source-linked' }, config).maturity !== 'source-linked'
  const bySource = new Map<string | null, ReviewNote[]>()
  const before: ReviewNote[] = []
  for (const { row, object } of read.rows) {
    const given = answered(object)
    if ((row.lane !== 'awaiting' && !given) || row.peer !== null) continue
    const fields = Object.entries(object).flatMap(([field, v]) => {
      const value = HOUSEKEEPING.has(field) ? null : text(v)
      return value === null ? [] : [{ field, label: read.labelFor(field), value }]
    })
    const source = sourceOf(object)
    const note: ReviewNote = {
      record: knowledgeRecord(row.type, row.slug), type: row.type, slug: row.slug, title: row.title,
      why: row.why, drafted: object.ai_assisted === true, maturity: row.maturity, publicUse: row.publicUse, version: createHash('sha256').update(JSON.stringify(object)).digest('hex'), fields, sourceless: sourceless(object),
    }
    // Answered before, with another answer than Reviewed: not asked again, and there for a second look.
    if (given) before.push(note)
    else bySource.set(source, [...(bySource.get(source) ?? []), note])
  }
  const groups = [...bySource].map(([source, notes]) => ({ source, notes }))
    .sort((a, b) => (a.source === null ? 1 : b.source === null ? -1 : a.source.localeCompare(b.source)))
  return { configured: true, reason: null, count: groups.reduce((n, g) => n + g.notes.length, 0), groups, answered: before }
}
