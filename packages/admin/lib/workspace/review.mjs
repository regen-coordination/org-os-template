// packages/admin/lib/workspace/review.mjs
//
// The review sitting (library L3, part C): what one member's answer about one note sets, as `toolkit-framework review
// promote` would: the maturity, who answered, and where the note now is (a draft stays a raw lead). No answer clears
// the AI mark: a note an agent drafted and a person checked says both (LD-2026-065). The day is set by the answer Reviewed alone: `last_reviewed` is public, and others read it as the day
// the note was reviewed, so no other answer may set it. Never its public use: whether a note is shown is another decision. One verdict per note (LD-2026-055): nothing here gives several notes one answer.
// Pure; no imports, so the app may import it too.

/** The answers, in the order they are offered. */
export const VERDICTS = Object.freeze([
  { id: 'reviewed', label: 'Reviewed', help: 'You read it and it holds.' },
  { id: 'source-linked', label: 'Traced to its source', help: 'What it says is in the source it names.' },
  { id: 'draft', label: 'A draft', help: 'Worth keeping; not checked yet.' },
  { id: 'not-ready', label: 'Not ready', help: 'Leave it in the queue.' },
])

/** Where a verdict says the note now is, in kms's words; one that is not here leaves it where it was: a draft taken in from
 *  loading is a raw lead, and kms refuses to call a raw lead reviewed-for-anything until a person has read it. */
const NOW_AT = Object.freeze({ reviewed: 'human-reviewed', 'source-linked': 'source-linked' })

/** @typedef {{ by: string, day: string }} Given  who answers (a member's id), and the day */

/** What a verdict sets; null for "not ready", which changes nothing. @param {string} verdict @param {Given} given */
export function verdictSet(verdict, { by, day }) {
  if (!VERDICTS.some(v => v.id === verdict)) throw new Error(`"${verdict}" is not a verdict.`)
  if (verdict === 'not-ready') return null
  if (by.trim() === '') throw new Error('A verdict is a named person’s.')
  const at = verdict === 'reviewed' || verdict === 'source-linked' ? { lifecycle_state: NOW_AT[verdict] } : {}
  return { maturity: verdict, reviewed_by: by, ...(verdict === 'reviewed' ? { last_reviewed: day } : {}), ...at }
}

/** An agent's note that a named person answered, with another answer than Reviewed: kms still counts it as awaiting review (it
 *  is an agent's), and the sitting does not ask it again by itself. One drafted again (raw) or withdrawn (held) is not one.
 *  @param {Record<string, unknown>} o */
export function answered(o) {
  return o.ai_assisted === true && (o.maturity === 'source-linked' || o.maturity === 'draft') && typeof o.reviewed_by === 'string' && o.reviewed_by.trim() !== ''
}

/** A sitting's change: one op per note given a verdict, in the order read.
 *  @param {{ record: string, verdict: string | null }[]} given @param {Given} who */
export function sittingOps(given, who) {
  return given.flatMap(({ record, verdict }) => {
    const set = verdict === null ? null : verdictSet(verdict, who)
    return set === null ? [] : [{ op: /** @type {const} */ ('update'), record, set }]
  })
}
