// packages/admin/lib/workspace/review-day.mjs
//
// What tells a review of an agent's note (LD-2026-065: the AI mark is never cleared): a review's maturity, who, and the day.
// Asked only of a note that carries the mark. The framework's own words are packages/toolkit-framework/src/util.mjs, and
// tests/workspace/unreviewed.test.ts holds the two equal. No imports, so the app may import it. It reads the clock: a day to
// come is no day.

/** A review's day, as the framework's `reviewDay` reads it: a real calendar day that has come; else null. @param {unknown} v */
export function reviewDay(v) {
  const day = v instanceof Date && !Number.isNaN(v.getTime()) ? v.toISOString().slice(0, 10) : v
  if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return null
  const at = new Date(`${day}T00:00:00.000Z`)
  return !Number.isNaN(at.getTime()) && at.toISOString().slice(0, 10) === day && day <= new Date().toISOString().slice(0, 10) ? day : null
}
/** The maturities a review gives, and no other answer. @type {readonly string[]} */
export const REVIEW_MATURITIES = Object.freeze(['reviewed', 'field-informed', 'pattern-generating'])
/** Whether a note says who reviewed it, and when: asked only of one an agent drafted. @param {Record<string, unknown>} o */
export const namesItsReview = o => reviewDay(o.last_reviewed) !== null && typeof o.reviewed_by === 'string' && o.reviewed_by.trim() !== ''
