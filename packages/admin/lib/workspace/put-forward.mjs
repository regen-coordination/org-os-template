// packages/admin/lib/workspace/put-forward.mjs
//
// Putting a note forward (the window, W2; lf-work-os spec 2026-11-28-window-design §4): asking the group to publish one
// of its own notes. It is the house's existing proposal — a record op on `knowledge:<type>/<slug>` in the `publication`
// class, ratified by whoever the group's rule for publication names — with the note's public use filled in. This module
// says what that change is, and reads a note's standing from the proposals ledger. Pure but for the day it is; relative imports only, so the app may import it too.

import { REVIEW_MATURITIES, namesItsReview } from './review-day.mjs'

/** A note said to be reviewed. Putting forward never writes it: kms's review rules are asked of it, and where they refuse it
 *  a person has to review the note first. */
export const AS_REVIEWED = Object.freeze({ public_use: 'reviewed-for-explanation', maturity: 'reviewed' })

/** An agent's note of a review's maturity that does not say who reviewed it, or when. @param {Record<string, unknown>} o */
const unanswered = o => o.ai_assisted === true && REVIEW_MATURITIES.includes(/** @type {string} */ (o.maturity)) && !namesItsReview(o)

/** The change putting forward proposes: a public use, and nothing else. Only the answer Reviewed makes a note say reviewed,
 *  so the maturity is never in it: a note a person reviewed is for explanation, any other goes out marked unreviewed.
 *  @param {Record<string, unknown>} note @returns {{ public_use: string }} */
export function putForwardSet(note) {
  const reviewed = REVIEW_MATURITIES.includes(/** @type {string} */ (note.maturity)) && !unanswered(note)
  return { public_use: reviewed ? AS_REVIEWED.public_use : 'source-linked-unreviewed' }
}

/** What is said of each breach of kms's review rules (toolkit-framework `checkInvariants`, the two that read a review): an
 *  agent's draft is not human-reviewed, and what is raw is not reviewed-for-anything. A tray that let one through would
 *  publish a draft as a person's work. */
const BREACHES = Object.freeze({
  ai: 'An agent drafted this note and no person has reviewed it, so it cannot be marked reviewed. Review it first.',
  lead: 'This note is still a raw lead, so it cannot be put to a reviewed use. Review it first.',
  raw: 'This note is raw, so it cannot be put to a reviewed use. Review it first.',
})
export const PUT_FORWARD_AI = BREACHES.ai

/** The review rules a note breaks as it stands, one sentence each; empty when it breaks none. Held equal to kms's own
 *  answer by tests/lib/put-forward.test.ts. @param {Record<string, unknown>} o @returns {string[]} */
export function reviewBreaches(o) {
  const reviewedFor = /^reviewed-for/.test(String(o.public_use || ''))
  return [
    ...(unanswered(o) ? [BREACHES.ai] : []),
    ...(reviewedFor && o.lifecycle_state === 'raw-lead' ? [BREACHES.lead] : []),
    ...(reviewedFor && o.maturity === 'raw' ? [BREACHES.raw] : []),
  ]
}

/** The first breach an edit would add; null when it adds none. Only what it adds, so a note already in breach can still be
 *  edited and put right. @param {Record<string, unknown>} entry the entry as it stands
 *  @param {Record<string, unknown>} set @returns {string | null} */
export function addsBreach(entry, set) {
  const had = reviewBreaches(entry)
  // Stamps that were already in it are of another answer, or of nobody's: the change that calls an agent's note reviewed says
  // itself who and when.
  const after = { ...entry, ...set }
  const called = (/** @type {Record<string, unknown>} */ o) => REVIEW_MATURITIES.includes(/** @type {string} */ (o.maturity)) && !unanswered(o)
  if (after.ai_assisted === true && called(after) && !(called(entry) && entry.ai_assisted === true) && !namesItsReview(set)) return BREACHES.ai
  return reviewBreaches({ ...entry, ...set }).find(b => !had.includes(b)) ?? null
}

/** @typedef {{ id: string, title: string, author: string, opened: string, closed: string | null, reason: string | null }} StandingProposal */
/** @typedef {{ state: 'none' | 'awaiting' | 'accepted' | 'on-the-shelf' | 'not-accepted' | 'withdrawn' | 'expired', proposal: StandingProposal | null }} Standing */

/** @param {unknown} v @returns {Record<string, unknown>} */
const obj = v => (v && typeof v === 'object' && !Array.isArray(v) ? /** @type {Record<string, unknown>} */ (v) : {})
/** @param {unknown} v @returns {string | null} */
const str = v => (typeof v === 'string' && v.trim() !== '' ? v.trim() : null)

/** A proposal that puts this note forward: an update on it that sets public use or maturity, in the publication class.
 *  @param {Record<string, unknown>} proposal @param {string} record */
export function isPutForward(proposal, record) {
  const classes = Array.isArray(proposal.classes) ? proposal.classes : []
  if (!classes.includes('publication')) return false
  const ops = Array.isArray(proposal.ops) ? proposal.ops : []
  return ops.some(op => {
    const o = obj(op)
    if (o.op !== 'update' || o.record !== record) return false
    const set = obj(o.set)
    return 'public_use' in set || 'maturity' in set
  })
}

/** Why a closed-without-acceptance proposal was not accepted: its last objection's words, else its last comment's.
 *  @param {unknown[]} events @returns {string | null} */
function reasonOf(events) {
  const said = (/** @type {string} */ kind) => events.map(obj).filter(e => e.kind === kind && str(e.text) !== null).at(-1)
  return str((said('object') ?? said('comment'))?.text)
}

/** Where a note stands, from the newest proposal that put it forward.
 *  @param {Record<string, unknown>[]} proposals the ledger's entries @param {string} record
 *  @param {{ lane: string, atUri: string | null }} note @returns {Standing} */
export function standingOf(proposals, record, note) {
  const mine = proposals.filter(p => isPutForward(p, record))
    .sort((a, b) => String(b.opened ?? '').localeCompare(String(a.opened ?? '')) || String(b.id).localeCompare(String(a.id)))
  const p = mine[0]
  if (!p) return { state: 'none', proposal: null }
  const events = Array.isArray(p.events) ? p.events : []
  const state = String(p.state)
  /** @type {Standing['state']} */
  const standing = state === 'open' ? 'awaiting'
    : state === 'ratified' ? (note.lane === 'published' && note.atUri ? 'on-the-shelf' : 'accepted')
      : state === 'rejected' ? 'not-accepted'
        : state === 'withdrawn' ? 'withdrawn'
          : state === 'expired' ? 'expired' : 'awaiting'
  return {
    state: standing,
    proposal: {
      id: String(p.id), title: String(p.title ?? ''), author: String(p.author ?? ''), opened: String(p.opened ?? ''),
      closed: str(obj(p.closed).at), reason: standing === 'not-accepted' ? reasonOf(events) : null,
    },
  }
}

/** Whether a note may be put forward now: the group's own (not a peer's copy), not published, not one a person has to
 *  review first (`reviewFirst`: kms's own rules refuse it as putting forward would leave it), nothing open or accepted.
 *  @param {{ lane: string, peer: string | null, reviewFirst: boolean }} note @param {Standing} standing */
export function mayPutForward(note, standing) {
  if (note.peer || note.lane === 'published' || note.reviewFirst) return false
  return !['awaiting', 'accepted', 'on-the-shelf'].includes(standing.state)
}
