/** What only a member that is a person writes of a knowledge note (lib/workspace/only-a-person.mjs), asked of the ops of a change
 *  at every door it goes through: staged, applied, proposed, revised, built, ratified. A tray or a ledger may hold one from before
 *  the rule, or from a clone without it, so what makes the commit asks too, of the member whose name it carries. */
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { answerGone, notAnAgents } from '../../lib/workspace/only-a-person.mjs'
import { wordsTake } from '../../lib/workspace/words-take.mjs'
import { canonObjects, knowledgeIdParts } from '../../lib/workspace/knowledge.mjs'
import { memberKind } from '../../lib/members.mjs'
import { parseForWrite, readRegistry, registryPath } from '../registry.ts'
import { registryDef } from '../registries.ts'
import type { RecordError, StageOp } from '../changes/types.ts'

const PREFIX = 'knowledge:'
const UNREAD = ''
const FIELDS = ['reviewed_by', 'last_reviewed', 'maturity', 'lifecycle_state', 'ai_assisted', 'high_risk', 'publish']

/** The note a record op is of, as the file holds it, and its kind; null for another record. */
function noteOf(repo: string, op: StageOp): { kind: string; entry: Record<string, unknown> } | null {
  if (op.op !== 'update' || !op.record.startsWith(PREFIX)) return null
  const parts = knowledgeIdParts(op.record.slice(PREFIX.length))
  if (parts === null) return null
  let text: string | null = null
  try { text = readFileSync(join(repo, 'data', 'kb', `${parts.type}.yaml`), 'utf8') } catch { return null }
  const entry = canonObjects(text)?.get(parts.slug) as Record<string, unknown> | undefined
  return entry ? { kind: parts.type, entry } : null
}

/** The errors of `ops` by a member of `kind`: none for a person. */
export function notAPersons(repo: string, kind: string, ops: readonly StageOp[], tail: string): RecordError[] {
  if (kind === 'person') return []
  return ops.flatMap((op): RecordError[] => {
    const note = noteOf(repo, op)
    const why = note !== null && op.op === 'update' ? notAnAgents(note.kind, note.entry, op.set) : null
    return why === null || op.op !== 'update' ? [] : [{ record: op.record, field: FIELDS.find(f => f in op.set) ?? '', message: `${why}${kind === UNREAD ? ' Nobody is taken for a person here, for data/members.yaml could not be read.' : ''} ${tail}` }]
  })
}

/** `ops` by a member of `kind`, against the notes as they are now: where it changes the words of one a person answered, the answer
 *  goes in the same op. A person's are as they were. */
export function withAnswersGone<O extends StageOp>(repo: string, kind: string, ops: readonly O[]): O[] {
  return ops.map(op => {
    const note = kind === 'person' ? null : noteOf(repo, op)
    if (note === null || op.op !== 'update') return op
    const gone = answerGone(note.entry, op.set)
    return Object.keys(gone).length === 0 ? op : { ...op, set: { ...op.set, ...gone } }
  })
}

/** The ops of a proposal by a member of `kind`, saying what their words take of the notes as they are now (lib/workspace/words-take.mjs):
 *  what is approved is then what the build makes. */
export function sayingWhatGoes<O extends StageOp>(repo: string, kind: string, ops: readonly O[]): O[] {
  return ops.map(op => {
    const note = noteOf(repo, op)
    return note === null ? op : sayingWhatGoesOf(kind, op, note.entry)
  })
}
/** The same of one op, on the note as `entry` has it. */
export function sayingWhatGoesOf<O extends StageOp>(kind: string, op: O, entry: Record<string, unknown>): O {
  if (op.op !== 'update') return op
  const take = wordsTake(kind, entry, op.set)
  return Object.keys(take).length === 0 ? op : { ...op, set: { ...op.set, ...take } }
}

/** The kind of the member a commit or a proposal names by id: 'person' for one the roster does not hold (someone signed in, or a
 *  member who has left), and where there is no roster; '' where it can't be read, which is nobody's word that it is a person. */
export function kindOfMember(repo: string, id: string): string {
  try {
    const def = registryDef('members', repo)
    const path = registryPath(repo, def)
    if (!existsSync(path)) return 'person'
    parseForWrite(readFileSync(path, 'utf8'), def, 'saved') // a file with faults is not read in part
    const members = readRegistry(repo, def).entries
    if (!Array.isArray(members)) return UNREAD
    const found = members.find(m => String(m.id ?? '') === id)
    return found ? memberKind(found as Record<string, unknown>) : 'person'
  } catch { return UNREAD }
}
