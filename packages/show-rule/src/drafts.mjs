// packages/show-rule/src/drafts.mjs — drafts: what a page says of a note's review (STEP-C §3, the first of the show
// rule's four parts; moved from packages/admin/server/portal/v2/membrane.ts with line c, unchanged). Orders of 29 Nov
// 2026, 21:31 and 21:33 UTC; LD-2026-066; spec 2026-11-29-portal-screen-design §12, 6.
import { UNREVIEWED } from '../../toolkit-framework/src/floor-lists.mjs';

const ISO = /^\d{4}-\d{2}-\d{2}(T[\d:.]+(Z|[+-]\d{2}:\d{2}))?$/;
const word = (/** @type {unknown} */ v) => (typeof v === 'string' && v.trim() ? v.trim() : undefined);

/** A date's day (YYYY-MM-DD), from an ISO date or time that parses; otherwise nothing.
 *  @param {unknown} v @returns {string | undefined} */
export const dayOf = (v) => { const s = word(v); return s && ISO.test(s) && !Number.isNaN(Date.parse(s)) ? s.slice(0, 10) : undefined; };

/** Of a note whose record says both that a person reviewed it and that AI drafted it (LD-2026-066). */
export const UNCLEAR = 'its record says reviewed and drafted with AI';
/** Whether a note's public use says nobody has reviewed it. It comes from `public_use`, never from `maturity`.
 *  @param {unknown} use */
export const isUnreviewed = (use) => use === UNREVIEWED;
/** A maturity that a review gives, and no other answer does: what kms, the Hub and the network's reading call reviewed.
 *  @param {Record<string, unknown>} r */
export const reviewGiven = (r) => typeof r.maturity === 'string' && ['reviewed', 'field-informed', 'pattern-generating'].includes(r.maturity);
/** A real calendar day that has come: `2026-02-30` parses, and is none.
 *  @param {unknown} v */
export const pastDay = (v) => { const d = dayOf(v); return d !== undefined && new Date(`${d}T00:00:00Z`).toISOString().slice(0, 10) === d && d <= new Date().toISOString().slice(0, 10); };
/** A review, as a reader can see one: the maturity a review gives and the day. Who reviewed it is the library's own.
 *  @param {Record<string, unknown>} r */
export const hasReview = (r) => reviewGiven(r) && pastDay(r.last_reviewed);
/** What a page says of a note's review. A note with no review a reader can see says unreviewed, whoever drafted it. The
 *  AI mark is never cleared: a reviewed note drafted with AI is said to be both; never reviewed alone.
 *  @param {unknown} use @param {boolean} ai @param {boolean} review @returns {'unreviewed' | typeof UNCLEAR | undefined} */
export const markOf = (use, ai, review) => (isUnreviewed(use) || !review ? 'unreviewed' : ai ? UNCLEAR : undefined);
