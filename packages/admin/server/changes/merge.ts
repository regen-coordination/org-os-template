import { baseOf, sameValue } from './canonical.ts'
import { StageError, parseRecord, recordId } from './records.ts'
import type { Op, RecordOp, RecordStaged } from './types.ts'
import type { RegistryDef } from '../registries.ts'
import { registryNameOf, updated } from '../../lib/ops.mjs'
import { ANSWER, SAYS, STANDS, moved, saysOf, wordsMoved } from '../../lib/workspace/said-of-words.mjs'
import { takesReview } from '../../lib/workspace/review-kept.mjs'
import { HttpError } from '../errors.ts'

/** The record ops' engine (0.6): a file op (L6 §11.2) has its own, in server/workspace/files.ts. */
const isRecordStaged = (op: Op): op is RecordStaged => op.op !== 'file'

type Entry = Record<string, unknown>

const without = (set: Entry, drop: (key: string) => boolean): Entry =>
  Object.fromEntries(Object.entries(set).filter(([key]) => !drop(key)))

const fixedId = (id: string, sent: unknown) => new StageError('id',
  `id "${String(sent)}" does not match the record's id "${id}": an id is changed by deleting the entry and creating a new one.`)

/** The registry list records are read against (DAO-OS L6 §7.1): an instance's own, with its custom collections, or, absent,
 *  the built-in one. */
type Defs = readonly RegistryDef[] | undefined

const idOf = (record: string, defs: Defs): string => recordId(record, defs).id

/** A create's or replace's value, holding the record's id. */
function withId(record: string, value: Entry, defs: Defs): Entry {
  const id = idOf(record, defs)
  if (value.id === undefined) return { id, ...value }
  if (String(value.id) !== id) throw fixedId(id, value.id)
  return value
}

/** A field an edit sets to what the entry already has is no change, and is left out of the op. But for one: an edit that gives a
 *  knowledge note another maturity, or that changes the words of one an agent drafted and a person reviewed, keeps who says so
 *  and the day: said again by the same person, or on the same day, they are still said. The rules ask the change itself for
 *  both (lib/workspace/put-forward.mjs `addsBreach`; review-kept.mjs `takesReview`). */
const REVIEWERS = ['reviewed_by', 'last_reviewed']
function changes(registry: string, set: Entry, before: Entry): Entry {
  const says = registry === 'knowledge'
    && (('maturity' in set && !sameValue(set.maturity, before.maturity)) || takesReview(before, without(set, key => REVIEWERS.includes(key))))
  return without(set, key => sameValue(set[key], before[key]) && !(says && REVIEWERS.includes(key)))
}

/** The first op on a record, against the entry as the file holds it now. */
function fresh(n: RecordOp, current: Entry | null, defs: Defs): RecordStaged | null {
  const id = idOf(n.record, defs)
  const { registry } = parseRecord(n.record, defs)
  if (n.op === 'create') {
    if (current) throw new StageError('id', `${registry} already has an entry "${id}".`)
    return { op: 'create', record: n.record, value: withId(n.record, n.value, defs), base: null, before: null }
  }
  if (!current) throw new StageError('', `${registry} has no entry "${id}".`)
  const base = baseOf(current)
  if (n.op === 'delete') return { op: 'delete', record: n.record, base, before: current }
  if (n.op === 'replace') {
    const value = withId(n.record, n.value, defs)
    return sameValue(value, current) ? null : { op: 'replace', record: n.record, value, base, before: current }
  }
  if (n.set.id !== undefined && String(n.set.id) !== id) throw fixedId(id, n.set.id)
  const set = changes(registry, n.set, current)
  return Object.keys(set).length === 0 ? null : { op: 'update', record: n.record, set, base, before: current }
}

/** A later op on a record that already has one. The merged op keeps the first op's base. */
function combine(e: RecordStaged, n: RecordOp, defs: Defs): RecordStaged | null {
  const id = idOf(n.record, defs)
  const { registry } = parseRecord(n.record, defs)
  const keep = { record: e.record, base: e.base, before: e.before }
  if (e.op === 'delete') {
    if (n.op !== 'create') throw new StageError('', `${registry} "${id}" is staged to be deleted: take that op out of the change first.`)
    const value = withId(n.record, n.value, defs)
    return sameValue(value, e.before) ? null : { op: 'replace', ...keep, value }
  }
  if (n.op === 'create') throw new StageError('id', `${registry} "${id}" is already in this change: edit it instead.`)
  if (n.op === 'delete') return e.op === 'create' ? null : { op: 'delete', ...keep }
  if (n.op === 'update' && n.set.id !== undefined && String(n.set.id) !== id) throw fixedId(id, n.set.id)
  if (e.op === 'create') {
    return { op: 'create', ...keep, value: n.op === 'replace' ? withId(n.record, n.value, defs) : { ...e.value, ...n.set } }
  }
  const before = e.before ?? {}
  if (e.op === 'update' && n.op === 'update') {
    const merged = { ...e.set, ...n.set }
    const set = changes(registry, merged, before)
    return Object.keys(set).length === 0 ? null : { op: 'update', ...keep, set }
  }
  // Now a whole entry: an update or replace followed by a replace, or a replace followed by an update.
  const value = n.op === 'replace' ? withId(n.record, n.value, defs) : { ...(e.op === 'replace' ? e.value : before), ...n.set }
  return sameValue(value, e.before) ? null : { op: 'replace', ...keep, value }
}

/** `incoming` folded into `ops`: one op per record, in the order records were first staged.
 *  `current` is the record's entry as the file holds it now (null when it has none). `defs`: the instance's registry list
 *  (`registriesOf`), so a custom collection's record is one (L6 ruling R-2b); absent, the built-in list. */
export function mergeOp<O extends Op>(ops: O[], incoming: RecordOp, current: Entry | null, defs?: readonly RegistryDef[]): (O | RecordStaged)[] {
  const at = ops.findIndex(o => isRecordStaged(o) && o.record === incoming.record)
  const next = at >= 0 ? combine(ops[at] as RecordStaged, incoming, defs) : fresh(incoming, current, defs)
  const out: (O | RecordStaged)[] = [...ops]
  if (at >= 0) { if (next) out[at] = next; else out.splice(at, 1) } else if (next) out.push(next)
  return out
}

/** Whether a field an update sets changed on the trunk since it was staged. */
const ownMoved = (op: RecordStaged, current: Entry): boolean => op.op === 'update' && op.before !== null && Object.keys(op.set).some(key => !sameValue(current[key], op.before![key]))

/** A knowledge note's op that says something of its words (lib/workspace/said-of-words.mjs): what it says, and whether the words,
 *  where the note stands, and the answer it had moved since; null when it says nothing. `before` null: nobody can say what the
 *  note was, so all are taken as moved. */
function ofWords(op: RecordStaged, current: Entry) {
  if (op.op !== 'update' || registryNameOf(op.record) !== 'knowledge') return null
  const kind = op.record.slice(op.record.indexOf(':') + 1).split('/')[0]!
  const says = saysOf(kind, op.set, current)
  if (says === null) return null
  const was = op.before
  // Asked of the note as it was read too, while none of the op's own fields moved: a note taken back since shows nothing, and what
  // would let it out is still that.
  const read = was !== null && !ownMoved(op, current) ? saysOf(kind, op.set, was) : null
  return { ...says, held: says.held || read?.held === true, gives: (key: string) => says.gives(key) || read?.gives(key) === true, known: was !== null, words: was === null || wordsMoved(was, current), stands: was === null || moved(STANDS, was, current), answer: was === null || moved(ANSWER, was, current) }
}

/** Whether a field of a note's answer is kept though the note has that value: where the answer says anything new, or is a review
 *  of words that this edit changes (the same name, or the same day, is then still said). */
function keptWhole(set: Entry, current: Entry, says: boolean): (key: string) => boolean {
  const whole = says && (moved(ANSWER.filter(k => k in set), set, current) || takesReview(current, without(set, key => REVIEWERS.includes(key))))
  return key => whole && ANSWER.includes(key)
}

const KEEPS_BACK = 'Take theirs keeps what in your change takes the note back, and gives up the rest of what it says of it.'
const READ_AGAIN = 'Take theirs, read it as it is now, and say it again. Nothing was changed.'
/** What is said where Keep mine would put it on words nobody read, or on a note that stands elsewhere. */
const notCarried = (of: { known: boolean; words: boolean }, back: boolean): HttpError => new HttpError(409,
  `${!of.known ? 'What this note said when you read it can’t be read here, so it cannot be told that its words are the same' : of.words ? 'Its words changed since you read it' : 'Where it stands changed since you read it'}, so what your change says of it is not kept. ${back ? `${KEEPS_BACK} ` : ''}${READ_AGAIN}`, 'WORDS_MOVED')

/** Whether the record changed since the op was staged, where it matters to the op (the walk's I5, review G6): a create is
 *  stale when the record is there; an update whose `before` the tray kept is stale only when a field it sets changed on
 *  the trunk (another field changing is no conflict: `rebased` moves it on), or, where it says something of a knowledge note's
 *  words, when they, or where it stands, moved, unless it takes the note back; with no `before` (the ledger stores none),
 *  and for a replace or a delete, any change of the record is. */
export function isStale(op: RecordStaged, current: Entry | null): boolean {
  if (op.op === 'create') return current !== null
  if (baseOf(current) === op.base) return false
  if (op.op === 'update' && op.before && current !== null) {
    if (ownMoved(op, current)) return true
    const of = ofWords(op, current)
    return of !== null && of.held && (of.words || of.stands)
  }
  return true
}

/** Of an op that is held on words that moved: what in it takes the note back, on the note as it is now, and what is left to wait;
 *  null where it holds no such thing, or where a field of its own changed on the trunk, which is a conflict. */
export function backPart(op: RecordStaged, current: Entry | null): { back: RecordStaged; rest: RecordStaged } | null {
  if (op.op !== 'update' || current === null || !op.before || baseOf(current) === op.base || ownMoved(op, current)) return null
  const of = ofWords(op, current)
  if (of === null || !of.held || !(of.words || of.stands)) return null
  const goes = (key: string) => SAYS.includes(key) && !of.gives(key)
  const set = without(op.set, key => !goes(key))
  const back: RecordStaged = { op: 'update', record: op.record, set, base: baseOf(current), before: current }
  return ofWords(back, current)?.held === false ? { back, rest: { ...op, set: without(op.set, goes) } } : null
}

/** Whether Take theirs keeps something that takes the note back. */
const keepsBack = (op: RecordStaged, current: Entry): boolean => {
  const kept = rebaseOp(op, current, 'theirs')
  return kept !== null && ofWords(kept, current)?.held === false
}

/** An update staged against an older version of the record whose fields the trunk has not changed, re-based on the record
 *  as it is now (its base and `before` the trunk's), silently (G6); any other op as it is. */
export function rebased<O extends RecordStaged>(op: O, current: Entry | null): O {
  if (op.op !== 'update' || current === null || !op.before || baseOf(current) === op.base || isStale(op, current)) return op
  return { ...op, base: baseOf(current), before: current }
}

/** The op brought up to date with the record as it is now; null when nothing is left of it. A person's answer about a knowledge
 *  note goes or stays whole, and only what takes a note back is carried onto words that moved; a public use, the risk cleared or
 *  the publish flag is not carried onto a note that stands elsewhere either. */
export function rebaseOp(op: RecordStaged, current: Entry | null, keep: 'mine' | 'theirs'): RecordStaged | null {
  // Not stale by its fields (G6): moved onto the record as it is now, whichever is chosen.
  if (!isStale(op, current)) return rebased(op, current)
  if (keep === 'theirs') {
    if (op.op !== 'update' || current === null) return null
    const before = op.before ?? {}
    const of = ofWords(op, current)
    const gone = (key: string) => of !== null && ((ANSWER.includes(key) && of.answer) || (of.gives(key) && (of.words || (of.stands && !ANSWER.includes(key)))))
    // An answer none of which moved, on the same words, is kept whole: who says so and the day may be what the note had.
    const whole = keptWhole(op.set, current, of !== null)
    const set = without(op.set, key => gone(key) || !sameValue(current[key], before[key]) || (sameValue(op.set[key], current[key]) && !whole(key)))
    return Object.keys(set).length === 0 ? null : { op: 'update', record: op.record, set, base: baseOf(current), before: current }
  }
  if (current === null) {
    if (op.op === 'delete') return null
    // An update's set read as the engine projects it (a governance field set to null is a block taken out).
    const value = op.op === 'update' ? updated(registryNameOf(op.record), op.before ?? {}, op.set) : op.value
    return { op: 'create', record: op.record, value, base: null, before: null }
  }
  const base = baseOf(current)
  if (op.op === 'delete') return { op: 'delete', record: op.record, base, before: current }
  if (op.op === 'update') {
    const of = ofWords(op, current)
    if (of !== null && of.held && (of.words || (of.stands && Object.keys(op.set).some(key => !ANSWER.includes(key) && of.gives(key))))) throw notCarried(of, keepsBack(op, current))
    const whole = keptWhole(op.set, current, of !== null)
    const set = without(op.set, key => sameValue(op.set[key], current[key]) && !whole(key))
    return Object.keys(set).length === 0 ? null : { op: 'update', record: op.record, set, base, before: current }
  }
  return sameValue(op.value, current) ? null : { op: 'replace', record: op.record, value: op.value, base, before: current }
}
