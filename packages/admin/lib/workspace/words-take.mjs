// packages/admin/lib/workspace/words-take.mjs
//
// What an edit of the words of an agent's note takes with it, by whose edit it is: a person's takes who reviewed it and when
// (review-kept.mjs), that of a member that is no person the answer whole (only-a-person.mjs). What makes the commit takes it whoever
// asks; a proposal says it in its ops, so that what people approve is what is landed. Pure but for the day it is; relative imports only.

import { answerGone } from './only-a-person.mjs'
import { REVIEW_TAKEN, takesReview } from './review-kept.mjs'
import { ANSWER } from './said-of-words.mjs'

/** @typedef {Record<string, unknown>} Note */
/** @param {unknown} a @param {unknown} b */
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)

/** What the edit writes beside what it sets. @param {string} member the member's kind @param {Note} entry the note as it stands
 *  @param {Note} set @returns {Note} */
export function wordsTake(member, entry, set) {
  const gone = member === 'person' ? {} : answerGone(entry, set)
  return takesReview(entry, { ...set, ...gone }) ? { ...gone, ...REVIEW_TAKEN } : gone
}

/** Whether the edit says all that its words take. @param {string} member @param {Note} entry @param {Note} set */
export const saysItAll = (member, entry, set) => Object.entries(wordsTake(member, entry, set)).every(([k, v]) => k in set && same(set[k], v))

/** The edit without what its words take, where they take it again by themselves. @param {string} member @param {Note} entry
 *  @param {Note} set @returns {Note} */
export function withoutWhatGoes(member, entry, set) {
  const take = wordsTake(member, entry, Object.fromEntries(Object.entries(set).filter(([k]) => !ANSWER.includes(k))))
  const bare = Object.fromEntries(Object.entries(set).filter(([k, v]) => !(k in take && same(v, take[k]))))
  const again = { ...bare, ...wordsTake(member, entry, bare) }
  return [...new Set([...Object.keys(set), ...Object.keys(again)])].every(k => k in set && k in again && same(set[k], again[k])) ? bare : set
}

/** The edit as kms's review rules are asked of it: a review that goes with a person's words is no note said to be reviewed by nobody.
 *  @param {Note} entry @param {Note} set @returns {Note} */
export function asAsked(entry, set) {
  if (!('reviewed_by' in set) || !('last_reviewed' in set) || set.reviewed_by !== null || set.last_reviewed !== null) return set
  const { reviewed_by: _who, last_reviewed: _day, ...rest } = set
  return takesReview(entry, rest) ? rest : set
}
