// packages/show-rule/src/caveat.mjs — a note shared with a caveat (line c; LD-2026-081 item 14, Luiz's yes of 12 Dec
// 2026, the note at the top of the line c brief). A record marked ok-with-caveat is drawn with its own caveat, one line
// of at most 280 characters (a stranger's text); with none written, with the one standard line below, which no page
// writes in its own words; and a caveat that says to ask first, or not to show it, means the note is not drawn.
import { WITH_CAVEAT } from '../../toolkit-framework/src/floor-lists.mjs';

/** The one line a page draws for a note shared with a caveat its keepers have not written yet. */
export const CAVEAT_UNWRITTEN = 'Shared with a caveat its keepers have not yet written.';
/** The short mark for the same note wherever marks are joined in a row (p7D, 12 Dec 05:21 UTC). A tile has none (p7D,
 *  12 Dec 14:59 UTC): its board says it once, with the count (`unwrittenOn`), and the note says it where it is opened. */
export const CAVEAT_MARK = 'caveat not yet written';
/** The short mark on a card (a tile, a note's drawer) for a note with its own caveat: a card quotes nothing (Luiz, 3 Dec;
 *  p7D, 12 Dec 05:50 UTC), so its words are read where the note is read, never on a card. */
export const CAVEAT_WRITTEN = 'with a caveat';
/** What a board says, once, of those among its `of` notes that are shared with a caveat nobody has written; nothing at none.
 *  @param {number} n @param {number} of @returns {string | undefined} */
export function unwrittenOn(n, of) {
  if (n === 0) return undefined;
  if (of === 1) return 'The one note here is shared with a caveat its keepers have not yet written.';
  const say = (/** @type {number} */ x) => x.toLocaleString('en-GB');
  return `${say(n)} of ${say(of)} notes here ${n === 1 ? 'is shared with a caveat its' : 'are shared with a caveat their'} keepers have not yet written.`;
}
/** The most of a record's own caveat a row draws. */
export const CAVEAT_MAX = 280;
/** Words of a caveat that say it may not be shown yet (moved from packages/admin/server/portal/v2/shape.ts, unchanged). */
export const ASK_FIRST = /\bask\b[\s\S]*\bbefore\b|\b(do not|don['’]t|not to be|must not be) (show|shown|publish|published|share|shared)\b|\bpermission\b/i;

/** What a page draws of `record`'s caveat: nothing (not shared with a caveat); `{ hide: true }`; or three forms: `row`,
 *  where the note is read in a list (its own caveat cut to CAVEAT_MAX, or the short mark), `tile` and `open`, on a card
 *  (never its words: CAVEAT_WRITTEN, or nothing on a tile and the standard sentence in its drawer).
 *  @param {Record<string, unknown> | null | undefined} record
 *  @returns {{ row: string, tile: string, open: string } | { hide: true } | null} */
export function caveatOf(record) {
  if (!record || typeof record !== 'object' || record.public_use !== WITH_CAVEAT) return null;
  const own = typeof record.caveat === 'string' ? record.caveat.replace(/\s+/g, ' ').trim() : '';
  if (own === '') return { row: CAVEAT_MARK, tile: '', open: CAVEAT_UNWRITTEN };
  if (ASK_FIRST.test(own)) return { hide: true };
  return { row: own.length > CAVEAT_MAX ? `${own.slice(0, CAVEAT_MAX - 1).trimEnd()}…` : own, tile: CAVEAT_WRITTEN, open: CAVEAT_WRITTEN };
}
