// packages/admin/lib/workspace/said-of-words.mjs
//
// What is said of a note's words (its maturity, who says so, the day, where it now is, the use it may be put to, whether it is
// high risk, the operator's publish flag) is said of the words as they were. Waiting in a tray or in a proposal while they move
// on the trunk, only what takes the note back is put on the new ones: it is never held up, for a withdrawal that waited for
// somebody else's edit would leave the note public, with that edit in it. Whether something takes a note back is asked of what
// would be shown, in a library that marks what is unreviewed and in one that does not. Not covered: a claim's standing and
// consent (claim_status, consent_atproto; only where publish.claims is on), and the AI mark cleared by hand.
// Pure; relative imports only.

import { REVIEW_MATURITIES } from './review-day.mjs'
import { PUBLISHABLE_PUBLIC_USE, becomesPublishable } from './publishable.mjs'
import { highRisk, personReviewed, releases } from './unreviewed.mjs'

/** A person's answer about a note: these four are one, and go or stay together. @type {readonly string[]} */
export const ANSWER = Object.freeze(['maturity', 'lifecycle_state', 'reviewed_by', 'last_reviewed'])
/** What else is said of the words, each by itself. */
const ALONE = ['public_use', 'high_risk', 'publish']
/** All that is said of the words. @type {readonly string[]} */
export const SAYS = Object.freeze([...ANSWER, ...ALONE])
/** Where a note stands. @type {readonly string[]} */
export const STANDS = Object.freeze([...ANSWER, 'high_risk', 'publish', 'ai_assisted'])
/** What says where a note stands, whose it is and what became of it. Every other field is its words. */
const NOT_WORDS = new Set([...STANDS, 'id', 'type', 'slug', 'public_use', 'review_needs', 'notes', 'work_order', 'grc20Id', 'created', 'updated', 'created_at', 'updated_at'])
/** The public uses from the narrowest; one that is not here is not public. */
const WIDTH = ['source-linked-unreviewed', 'ok-with-caveat', 'reviewed-for-explanation', 'reviewed-for-guidance']
/** The maturities that say a note is in no use. */
const AWAY = ['held', 'deprecated', 'archived']

/** @typedef {Record<string, unknown>} Note */
/** @param {unknown} a @param {unknown} b */
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)
/** @param {unknown} use */
const width = use => WIDTH.indexOf(/** @type {string} */ (use))
/** How far an answer has got: 0 for nothing read of it, 1 for a draft's, 2 for its source, 3 for a review's. @param {unknown} m */
const step = m => (REVIEW_MATURITIES.includes(/** @type {string} */ (m)) ? 3 : m === 'source-linked' ? 2 : m === 'draft' || m === 'candidate' ? 1 : 0)

/** Whether any of these fields differ. @param {readonly string[]} keys @param {Note} was @param {Note} now */
export const moved = (keys, was, now) => keys.some(k => !same(was[k], now[k]))
/** Whether a note's words differ. @param {Note} was @param {Note} now */
export const wordsMoved = (was, now) => moved([...new Set([...Object.keys(was), ...Object.keys(now)])].filter(k => !NOT_WORDS.has(k)), was, now)

/** Whether an edit changes a word of a note. @param {Note} entry @param {Note} set */
export const changesWords = (entry, set) => Object.keys(set).some(k => !NOT_WORDS.has(k) && !same(set[k], entry[k]))

/** Whether an answer takes the note back: out of use, a step down that says nothing was read, or the answer cleared.
 *  @param {Note} set @param {Note} now */
function answersBack(set, now) {
  const cleared = ANSWER.every(k => !(k in set) || set[k] === null)
  if (cleared) return true
  if (!('maturity' in set) || (set.last_reviewed ?? null) !== null) return false
  return AWAY.includes(/** @type {string} */ (set.maturity)) || (step(set.maturity) < 2 && step(set.maturity) < step(now.maturity))
}

/** Whether what an edit says of a note's words takes the note back, and nothing it says does other.
 *  @param {string} kind @param {Note} set @param {Note} now the note as it is @returns {boolean} */
function takesBack(kind, set, now) {
  const after = { ...now, ...set }
  // By what would be shown, whatever it sets.
  if (becomesPublishable(now, after) || releases(kind, now, after) || (personReviewed(after) && !personReviewed(now))) return false
  if (set.ai_assisted === false && now.ai_assisted === true) return false
  if (ANSWER.some(k => k in set) && !answersBack(set, now)) return false
  if ('public_use' in set && PUBLISHABLE_PUBLIC_USE.includes(/** @type {string} */ (set.public_use)) && width(set.public_use) > width(now.public_use)) return false
  if (set.publish === true && now.publish !== true) return false
  return !('high_risk' in set && highRisk(now.high_risk) && !highRisk(set.high_risk))
}

/** What an edit says of a note's words, against the note as it now is; null when it says nothing of them. `held`: it is not put on
 *  words that moved. `answers`: it gives an answer. `gives(key)`: that field of it is given up with the words.
 *  @param {string} kind the note's kind @param {Note} set @param {Note} now
 *  @returns {{ answers: boolean, held: boolean, gives: (key: string) => boolean } | null} */
export function saysOf(kind, set, now) {
  const part = (/** @type {readonly string[]} */ keys) => Object.fromEntries(Object.entries(set).filter(([k]) => keys.includes(k)))
  const answer = part(ANSWER)
  const answers = Object.keys(answer).length > 0
  if (!answers && !ALONE.some(k => k in set)) return null
  const byItself = (/** @type {string} */ key) => (ANSWER.includes(key) ? !takesBack(kind, answer, now) : ALONE.includes(key) && !takesBack(kind, part([key]), now))
  const whole = takesBack(kind, set, now)
  const some = Object.keys(set).some(byItself)
  // What takes nothing back only together with the rest is given up together with it, the mark it clears too.
  const gives = (/** @type {string} */ key) => (some || whole ? byItself(key) : ANSWER.includes(key) || ALONE.includes(key) || key === 'ai_assisted')
  return { answers, held: !whole || some, gives }
}
