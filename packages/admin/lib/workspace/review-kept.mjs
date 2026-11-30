// packages/admin/lib/workspace/review-kept.mjs
//
// A review is of the words that were read. A person's edit that changes the words of an agent's note a person reviewed takes who
// and when with it, unless the edit is itself a review, said in the same save. The mark and the maturity stay: without who and
// when the note waits for a person again (review-day.mjs). What a member that is no person may say, and what its words take, is
// only-a-person.mjs's. Pure but for the day it is; relative imports only, so the app may import it.

import { REVIEW_MATURITIES, namesItsReview } from './review-day.mjs'
import { changesWords } from './said-of-words.mjs'

/** Said where such an edit is saved, before it is. */
export const TAKES_REVIEW = 'A person reviewed this note as it was. Saving other words takes that review away, and the note waits for a person again.'

const ONCE = [...REVIEW_MATURITIES, 'deprecated', 'archived']

/** Whether an edit takes the review from a note. @param {Record<string, unknown>} entry the note as it stands
 *  @param {Record<string, unknown>} set what the edit sets @returns {boolean} */
export function takesReview(entry, set) {
  if (entry.ai_assisted !== true || !ONCE.includes(/** @type {string} */ (entry.maturity)) || !namesItsReview(entry)) return false
  if (!changesWords(entry, set)) return false
  return !(namesItsReview(set) && REVIEW_MATURITIES.includes(/** @type {string} */ ('maturity' in set ? set.maturity : entry.maturity)))
}

/** What such an edit writes beside what it sets. */
export const REVIEW_TAKEN = Object.freeze({ reviewed_by: null, last_reviewed: null })
