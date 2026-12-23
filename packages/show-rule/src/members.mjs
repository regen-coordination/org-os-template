// packages/show-rule/src/members.mjs — the members' layer (STEP-C §3, the third of the show rule's four parts; moved
// with line c, unchanged, from packages/admin/server/portal/v2/membrane.ts): which collections a public page may draw,
// and which only a members' board may. Every network key is built from NETWORK (S2).
import { NETWORK } from './namespace.mjs';

/** What a page says where a reader must sign in to see something (the Hub's gate, server/visibility/gate.ts). */
export const MEMBERS_ONLY = 'Sign in to see this: it is for members only.';

/** The records a page may draw, and no others: the network's own, an organisation's Certified profile, an update, a
 *  commons' note of the six kinds about knowledge, and (0.4.0) a post people wrote in their own tools, standard.site's
 *  document, with the publication it names, read for its name and address, and (0.5.0) a group's own posts, photo
 *  galleries and shelf of books, its reading lists and its datasets. A collection that is not here gives nothing, whatever
 *  it holds. */
/** The six note kinds a portal draws, as a record's collection names them. */
export const NOTE_KINDS = Object.freeze(['encyclopediaEntry', 'claimEvidence', 'conceptLineage', 'resource', 'signal', 'optionEntry'])
const NOTE = new RegExp(`^[a-z][a-z0-9-]*(\\.[a-z0-9-]+)*\\.kb\\.(${NOTE_KINDS.join('|')})$`)
const ONE = new Set(['app.certified.actor.organization', 'org.hypercerts.context.attachment', `${NETWORK}.profile`, `${NETWORK}.link`, `${NETWORK}.need`, `${NETWORK}.offer`, 'site.standard.document', 'site.standard.publication',
  // 0.5.0 (p7D, 23 Dec 2026): News' Bluesky posts, Photos' Grain galleries (the gallery, the photo, the item that joins them),
  // Books' Bookhive shelf, and the two the portals engine read without asking: Semble's reading lists and Matadisco's datasets
  'app.bsky.feed.post', 'social.grain.gallery', 'social.grain.photo', 'social.grain.gallery.item', 'buzz.bookhive.book',
  'network.cosmik.collection', 'network.cosmik.card', 'network.cosmik.collectionLink', 'network.cosmik.collectionLinkRemoval', 'cx.vmx.matadisco'])
/** @param {string} collection @returns {boolean} */
export const isNote = (collection) => NOTE.test(collection)
/** One of the six note kinds, named as a record's collection names it or as a library's schema does (kebab case).
 *  @param {unknown} kind @returns {boolean} */
export const isNoteKind = (kind) => typeof kind === 'string' && NOTE_KINDS.includes(kind.replace(/-([a-z])/g, (_, c) => c.toUpperCase()))
/** @param {string} collection @returns {boolean} */
export const mayDraw = (collection) => ONE.has(collection) || isNote(collection)
/** What a members' board may draw from a space (8 Dec 2026): needs, offers and notes. Never a profile, a tie between groups, a
 *  member list or any other record, whatever the space holds: a members' board is of things, never of people or groups. */
/** @param {string} collection @returns {boolean} */
export const mayDrawForMembers = (collection) => collection === `${NETWORK}.need` || collection === `${NETWORK}.offer` || isNote(collection)
