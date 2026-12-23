// packages/show-rule/src/index.mjs — @org-os/show-rule: what a page may show (STEP-C §3; line c). It decides whether a
// record may be drawn and which of its fields; it never draws, never reads a source and never fetches (S3): a host hands
// it records, and the reader that fetched them is the shared AT Proto core's.
//
// It leans on the floor and keeps no list of its own (S1): the public uses a page accepts and the fields it never draws
// are the floor's, from toolkit-framework's floor-lists.mjs, the one module that holds them, reached through ./floor.mjs, the
// show rule's one seam to the floor (9a). A record's field names are the toolkit's too: record-map.mjs, through the same seam.
import { PUBLISHABLE_PUBLIC_USE, PRIVATE_FIELDS } from './floor.mjs';

/** The public uses a page may draw: exactly the floor's (`PUBLISHABLE_PUBLIC_USE`). */
export const PUBLIC_USE = PUBLISHABLE_PUBLIC_USE;
/** The editorial fields no page draws: exactly the floor's (`PRIVATE_FIELDS`). */
export { PRIVATE_FIELDS };
export { NETWORK } from './namespace.mjs';
/** The leave-off list's rule: by account or whole address, never by host; where one is inside the other, ask. */
export { leaveOffOf } from './leave-off.mjs';
/** Drafts: what a page says of a note's review. */
export { UNCLEAR, isUnreviewed, reviewGiven, pastDay, hasReview, markOf, dayOf } from './drafts.mjs';
/** Private fields: the people checks, the name check and amounts. */
/** The members' layer: what a public page may draw, what only members may, and the words for the rest. */
/** A note shared with a caveat: its own line, the standard line, or not drawn. */
export { CAVEAT_UNWRITTEN, CAVEAT_MARK, CAVEAT_WRITTEN, CAVEAT_MAX, ASK_FIRST, caveatOf, unwrittenOn } from './caveat.mjs';
/** A library's record, whichever edition of the types it is, in the names a page reads. */
export { inFileNames } from './edition.mjs';
export { MEMBERS_ONLY, NOTE_KINDS, isNote, isNoteKind, mayDraw, mayDrawForMembers } from './members.mjs';
export { KEPT_AMOUNT, KEPT_ASK_FIRST, KEPT_ASK_LEFT_OFF, KEPT_LEFT_OFF, KEPT_NAMED, KEPT_NOT_TEXT, fromElsewhere, namesIn, recordProblem, reviewMarkOf, thingOf } from './record.mjs';
export { handlesOf, nameFinder, namesOf, nameHits, pageNameProblems, statesAmount, statesAmountInText, TEXT_WINDOW, TEXT_OVERLAP, TEXT_LONGEST, REORDERS, UNSEEN, withoutReorders, withoutUnseen } from './private-fields.mjs';
