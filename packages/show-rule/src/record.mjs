// packages/show-rule/src/record.mjs — the one verdict on a library's record (show rule 0.3.0; LIBRARY.md section 4, p7D's
// ruling of 19 Dec 2026). It answers only what keeps an entry back; whether it was reviewed is a second answer, a mark
// (drafts.mjs markOf), and an entry nobody reviewed is published marked, never kept back for it. Pure: it reads no file;
// the library hands it the people list's finder (private-fields.mjs nameFinder). A reason never says what it found.
import { statesAmount } from './private-fields.mjs';
import { caveatOf } from './caveat.mjs';

/** Why: a name on the people list, a handle or a never-show word, in the title, the summary or the body. */
export const KEPT_LEFT_OFF = 'stub-off';
export const KEPT_ASK_LEFT_OFF = 'stub-ask';
export const KEPT_NAMED = 'it names somebody on the people list, a handle or a word that must never show';

/** Why: an amount in the title (statesAmount, the one amount rule; a title too long to read counts as one). */
export const KEPT_AMOUNT = 'its title states an amount of money';

/** Why: its caveat asks to be asked first (caveat.mjs ASK_FIRST). A long caveat is no reason: a library's page shows it whole. */
export const KEPT_ASK_FIRST = 'its caveat asks to be asked first';

/** The texts of a record that are read, in their order. */
const TEXTS = /** @type {const} */ (['title', 'summary', 'body']);

/** The first reason that keeps `record` back, or null, in LIBRARY.md section 4's order. `finder` is required: the people
 *  list's finder, or `null` where the caller read names elsewhere and says so (a plane that does not re-gate); left out,
 *  nothing can be told and it throws. Every other point is read whatever `finder` is.
 *  @param {Record<string, unknown>} record
 *  @param {{ finder?: ((text: string | undefined) => boolean) | null }} ctx
 *  @returns {string | null} */
export function recordProblem(record, ctx = {}) {
  if (typeof ctx.finder !== 'function' && ctx.finder !== null) throw new TypeError('recordProblem needs the people list\'s finder (nameFinder), or null where names were read elsewhere: without it nothing can be told');
  if (ctx.finder) for (const k of TEXTS) { const v = record?.[k]; if (typeof v === 'string' && ctx.finder(v)) return KEPT_NAMED; }
  if (statesAmount(typeof record?.title === 'string' ? record.title : undefined)) return KEPT_AMOUNT;
  const caveat = caveatOf(record);
  if (caveat && 'hide' in caveat) return KEPT_ASK_FIRST;
  return null;
}
