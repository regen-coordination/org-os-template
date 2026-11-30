/** Putting a note forward (the window, W2; lf-work-os spec 2026-11-28-window-design §4): what it would do, and where the
 *  note stands. Read-only. Putting forward itself is the house's own path — the record op staged in the tray, then the
 *  house's Propose (or, when the group's rules let this person, the tray's Apply) — so nothing here writes.
 *
 *  The change is the Are.na one (`PUT_FORWARD_SET`); who decides is what the house's rules say of that edit for this
 *  person (`ruleOf`, as a prepared edit is judged); "unavailable" is kms's own floor read on the note as the change would
 *  leave it; the name on the record is the group's, never the member's. */
import { join } from 'node:path'
import type { Actor } from '../actor.ts'
import { readLedger } from '../proposals/ledger.ts'
import { readYamlObject } from '../resources/util.ts'
import { PUT_FORWARD_SET, mayPutForward, standingOf, type Standing } from '../../lib/workspace/put-forward.mjs'
import { subjectOf } from '../../lib/federation/shelf.mjs'
import { entryOf } from './canon-text.ts'
import { kms } from './kms.ts'
import { notSelectedWhy } from './model.ts'
import { readEntry } from './read.ts'
import { reviewFirstOf } from './review-first.ts'
import { canonFile, editClasses, editTargets, knowledgeRecord, ruleOf } from './write.ts'
import type { LaneId } from './types.ts'

export interface PutForwardView {
  record: string
  title: string
  lane: LaneId
  standing: Standing
  /** The note may be put forward now (its lane, its owner, its standing); whether this person may is `decides`. */
  offered: boolean
  /** Why a person has to review it before it may be put forward; null when that is not what stands in the way. */
  reviewFirst: string | null
  /** Why it would not be published even if accepted, in kms's words; null when it would be. */
  unavailable: string | null
  change: { field: string; before: unknown; after: unknown }[]
  decides: { direct: boolean; proposable: boolean; sentence: string }
  /** What the public face would leave out: references to entries that are not public, or not there. */
  goes: { dropped: number }
  /** The group's name: the name on the record. */
  name: string
  /** The group's account (kms `atproto.did`), or null: then it goes to its own pages only, not to a shelf. */
  account: string | null
  /** The note's subject (`domain`): the shelf it would be on, or null. */
  shelf: string | null
}

const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() !== '' ? v.trim() : null)
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {})

export async function putForwardOf(repo: string, type: string, slug: string, actor: Actor, opts: { now?: string } = {}): Promise<PutForwardView> {
  const entry = await readEntry(repo, type, slug, opts)
  const row = entry.row
  const record = knowledgeRecord(type, slug)
  const standing = standingOf(readLedger(repo).entries as Record<string, unknown>[], record, { lane: row.lane, atUri: row.atUri })

  const file = canonFile(repo, type)
  const before = entryOf(file.text, type, slug)
  const after: Record<string, unknown> = { ...before, ...PUT_FORWARD_SET }
  const change = Object.entries(PUT_FORWARD_SET).map(([field, value]) => ({ field, before: before[field] ?? null, after: value }))
  const classes = editClasses(type, slug, before, after)
  const rule = ruleOf(repo, actor, classes, editTargets(type, classes))

  let unavailable: string | null = null
  const loaded = await kms(repo)
  let account: string | null = null
  // Asked only of a note that could otherwise be put forward now. With no kms to ask, the note is not offered.
  const could = mayPutForward({ lane: row.lane, peer: row.peer, reviewFirst: false }, standing)
  let reviewFirst: string | null = could && !loaded.ok ? loaded.reason : null
  let instance: string | null = null
  if (loaded.ok) {
    if (could) reviewFirst = reviewFirstOf(loaded.kms, before)
    const config = loaded.kms.loadKmsConfig(repo) as Record<string, unknown>
    account = str(obj(config.atproto).did)
    instance = str(config.instance)
    const types = loaded.kms.publishableTypes(config)
    const optedIn = types.includes(type)
    if (!optedIn) unavailable = `Your library does not publish ${loaded.kms.kindLabel(type)} entries.`
    else if (!loaded.kms.isPublishable(after, { schema: type, types })) {
      unavailable = `Even if accepted, it would not be published: ${notSelectedWhy({ publicUse: str(after.public_use), publishable: false, optedIn }).replace(/^not in the selection: /, '')}.`
    }
  }
  const fed = obj(readYamlObject(join(repo, 'federation.yaml')).identity)

  return {
    record, title: row.title, lane: row.lane, standing,
    offered: could && reviewFirst === null,
    reviewFirst, unavailable, change,
    decides: { direct: rule.direct, proposable: rule.proposable === true, sentence: rule.sentence },
    goes: { dropped: entry.references.filter(r => r.internal || r.broken).length },
    name: str(fed.name) ?? instance ?? 'your group',
    account,
    shelf: subjectOf(before),
  }
}
