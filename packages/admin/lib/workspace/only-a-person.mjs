// packages/admin/lib/workspace/only-a-person.mjs
//
// What a member that is not a person does to a note an agent drafted. It makes it no more reviewed: an answer, high risk cleared,
// the publish flag and the mark cleared are a person's. Its change of the words takes the answer a person gave with it, as an
// origin's does. What takes the note back stays open to it, and who may widen its public use is the group's own rule, as ever.
// Pure; relative imports only.

import { REVIEW_MATURITIES } from './review-day.mjs'
import { ANSWER, changesWords, saysOf } from './said-of-words.mjs'

export const ONLY_A_PERSON = 'Only a person says that a note an agent drafted was reviewed, by whom, and when.'
export const ONLY_A_PERSON_MARK = 'Only a person takes off a note the mark that an agent drafted it.'
export const ONLY_A_PERSON_MORE = 'Only a person moves a note an agent drafted on: how far it was read, high risk cleared, or the publish flag.'

/** @typedef {Record<string, unknown>} Note */
const isReview = (/** @type {unknown} */ m) => REVIEW_MATURITIES.includes(/** @type {string} */ (m))
const given = (/** @type {unknown} */ v) => v !== null && v !== undefined
const same = (/** @type {unknown} */ a, /** @type {unknown} */ b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)

/** What an edit may not be by a member that is not a person, in words; null when there is nothing.
 *  @param {string} kind the note's kind @param {Note} entry the note as it stands @param {Note} set @returns {string | null} */
export function notAnAgents(kind, entry, set) {
  const marked = entry.ai_assisted === true
  if (!marked && set.ai_assisted !== true) return null
  // Even of what is there already: the same name said again is still said.
  if (given(set.reviewed_by) || given(set.last_reviewed) || isReview(set.maturity)) return ONLY_A_PERSON
  if (!marked) return null
  if ('ai_assisted' in set && set.ai_assisted !== true) return ONLY_A_PERSON_MARK
  const said = Object.fromEntries(Object.entries(set).filter(([k, v]) => [...ANSWER, 'high_risk', 'publish'].includes(k) && !same(v, entry[k])
    && !(k === 'lifecycle_state' && v === 'raw-lead'))) // a lead again: a step back by itself
  return saysOf(kind, said, entry)?.held === true ? ONLY_A_PERSON_MORE : null
}

/** What such an edit writes beside what it sets, where it changes the words of a note a person answered: the answer goes whole, and
 *  the note waits for a person again. Only what differs. @param {Note} entry @param {Note} set @returns {Note} */
export function answerGone(entry, set) {
  const after = { ...entry, ...set }
  if ((entry.ai_assisted !== true && after.ai_assisted !== true) || !changesWords(entry, set)) return {}
  /** @type {Note} */
  const gone = {}
  for (const k of ['reviewed_by', 'last_reviewed']) if (given(entry[k])) gone[k] = null
  if (isReview(after.maturity) || after.maturity === 'source-linked') {
    gone.maturity = 'draft'
    // Where it stood before anybody read it: but kms refuses a raw lead a use that says it was reviewed.
    gone.lifecycle_state = /^reviewed-for/.test(String(after.public_use ?? '')) ? 'extracted' : 'raw-lead'
  }
  return Object.fromEntries(Object.entries(gone).filter(([k, v]) => !same(v, entry[k])))
}
