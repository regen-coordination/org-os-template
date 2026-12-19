// packages/show-rule/src/members.mjs — the members' layer (STEP-C §3, the third of the show rule's four parts; moved
// with line c, unchanged, from packages/admin/server/portal/v2/membrane.ts): which collections a public page may draw,
// and which only a members' board may. Every network key is built from NETWORK (S2).
import { NETWORK } from './namespace.mjs';

/** What a page says where a reader must sign in to see something (the Hub's gate, server/visibility/gate.ts). */
export const MEMBERS_ONLY = 'Sign in to see this: it is for members only.';

/** The records a page may draw, and no others: the network's own, an organisation's Certified profile, an update, and a
 *  commons' note of the six kinds about knowledge. A collection that is not here gives nothing, whatever it holds. */
const NOTE = /^[a-z][a-z0-9-]*(\.[a-z0-9-]+)*\.kb\.(encyclopediaEntry|claimEvidence|conceptLineage|resource|signal|optionEntry)$/
const ONE = new Set(['app.certified.actor.organization', 'org.hypercerts.context.attachment', `${NETWORK}.profile`, `${NETWORK}.link`, `${NETWORK}.need`, `${NETWORK}.offer`])
/** @param {string} collection @returns {boolean} */
export const isNote = (collection) => NOTE.test(collection)
/** stub (L3 point 5, red) */
export const isNoteKind = () => false
/** @param {string} collection @returns {boolean} */
export const mayDraw = (collection) => ONE.has(collection) || isNote(collection)
/** What a members' board may draw from a space (8 Dec 2026): needs, offers and notes. Never a profile, a tie between groups, a
 *  member list or any other record, whatever the space holds: a members' board is of things, never of people or groups. */
/** @param {string} collection @returns {boolean} */
export const mayDrawForMembers = (collection) => collection === `${NETWORK}.need` || collection === `${NETWORK}.offer` || isNote(collection)
