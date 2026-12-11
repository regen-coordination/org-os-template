// packages/admin/lib/workspace/unreviewed.mjs
//
// `publish.unreviewed: marked` as the house judges it (library L3): in a library with that setting an unreviewed note is
// withheld unless it is marked, so the edit that makes a person answer for it (or marks it) is what makes it public: a
// publication decision. kms's own rule is packages/org-os-kms/src/unreviewed.mjs; a test fails if the two answer differently.
// The house judges synchronously, without loading kms, as it does the floor (./publishable.mjs). Pure but for `yaml`.
import { parse } from 'yaml'
import { floorPublishable } from './publishable.mjs'
import { namesItsReview } from './review-day.mjs'

const MARKED = 'source-linked-unreviewed'
const REVIEWED = new Set(['reviewed', 'field-informed', 'pattern-generating', 'deprecated', 'archived'])

/** The framework's own kinds (`PUBLISHABLE_TYPES`): a kind of any other name is a pack's, whose record may have no place for
 *  the mark, so a marked one counts as withheld here (fail closed). @type {readonly string[]} */
export const CORE_KINDS = Object.freeze([
  'claim-evidence', 'concept-lineage', 'encyclopedia-entry', 'implementation-record',
  'option-entry', 'organization', 'relationship-record', 'resource', 'signal', 'track',
])

/** Whether kms.yaml's text turns the setting on. Absent, off; any value, or a file that cannot be read, on (fail closed: kms
 *  itself refuses to publish on a value it does not understand). @param {string | null} text */
export function markedOnlyText(text) {
  if (text === null || text.trim() === '') return false
  try {
    const doc = parse(text)
    const publish = doc && typeof doc === 'object' ? doc.publish : undefined
    return publish !== null && typeof publish === 'object' && 'unreviewed' in publish
  } catch { return true }
}

/** Whether a person reviewed the note: kms's `isReviewed`. @param {Record<string, unknown>} o */
export function personReviewed(o) {
  if (o.maturity === 'raw' || o.maturity === 'held' || (o.ai_assisted === true && !namesItsReview(o))) return false
  return REVIEWED.has(/** @type {string} */ (o.maturity))
}

/** Whether a note is marked high risk: kms's `isRiskFlagged`. Anything there but a plain no counts. @param {unknown} v */
export const highRisk = v => !(v === undefined || v === null || v === false || (typeof v === 'string' && v.trim().toLowerCase() === 'false'))

/** @param {string} kind @param {Record<string, unknown> | null | undefined} o */
function shown(kind, o) {
  if (!o || !floorPublishable(o)) return false
  return personReviewed(o) || (o.public_use === MARKED && !highRisk(o.high_risk) && o.maturity !== 'deprecated' && CORE_KINDS.includes(kind))
}

/** Whether going from `before` to `after` lets out a note such a library was withholding.
 *  @param {string} kind @param {Record<string, unknown> | null | undefined} before @param {Record<string, unknown> | null | undefined} after */
export function releases(kind, before, after) {
  return shown(kind, after) && !shown(kind, before)
}
