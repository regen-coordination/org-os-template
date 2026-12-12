// packages/show-rule/src/caveat.mjs — a note shared with a caveat (line c; LD-2026-081 item 14, Luiz's yes of 12 Dec
// 2026, the note at the top of the line c brief). A record marked ok-with-caveat is drawn with its own caveat, one line
// of at most 280 characters (a stranger's text); with none written, with the one standard line below, which no page
// writes in its own words; and a caveat that says to ask first, or not to show it, means the note is not drawn.
import { WITH_CAVEAT } from '../../toolkit-framework/src/floor-lists.mjs';

/** The one line a page draws for a note shared with a caveat its keepers have not written yet. */
export const CAVEAT_UNWRITTEN = 'Shared with a caveat its keepers have not yet written.';
/** The short mark for the same note wherever marks are joined in a row or on a tile (p7D, 12 Dec 05:21 UTC): the full
 *  sentence on every tile would drown a page. */
export const CAVEAT_MARK = 'caveat not yet written';
/** The most of a record's own caveat a row draws. */
export const CAVEAT_MAX = 280;
/** Words of a caveat that say it may not be shown yet (moved from packages/admin/server/portal/v2/shape.ts, unchanged). */
export const ASK_FIRST = /\bask\b[\s\S]*\bbefore\b|\b(do not|don['’]t|not to be|must not be) (show|shown|publish|published|share|shared)\b|\bpermission\b/i;

/** What a page draws of `record`'s caveat: nothing (not shared with a caveat); `{ hide: true }`; or two forms, `open`
 *  where the note is opened (its own caveat in full, or the standard sentence) and `row` wherever marks are joined (its own
 *  caveat cut to CAVEAT_MAX, or the short mark).
 *  @param {Record<string, unknown> | null | undefined} record
 *  @returns {{ open: string, row: string } | { hide: true } | null} */
export function caveatOf(record) {
  if (!record || typeof record !== 'object' || record.public_use !== WITH_CAVEAT) return null;
  const own = typeof record.caveat === 'string' ? record.caveat.replace(/\s+/g, ' ').trim() : '';
  if (own === '') return { open: CAVEAT_UNWRITTEN, row: CAVEAT_MARK };
  if (ASK_FIRST.test(own)) return { hide: true };
  return { open: own, row: own.length > CAVEAT_MAX ? `${own.slice(0, CAVEAT_MAX - 1).trimEnd()}…` : own };
}
