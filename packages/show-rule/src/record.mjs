// packages/show-rule/src/record.mjs — the one verdict on a library's record (show rule 0.3.0; LIBRARY.md section 4, p7D's
// ruling of 19 Dec 2026). It answers only what keeps an entry back; whether it was reviewed is a second answer, a mark
// (drafts.mjs markOf), and an entry nobody reviewed is published marked, never kept back for it. Pure: it reads no file;
// the library hands it the people list's finder (private-fields.mjs nameFinder). A reason never says what it found.

/** Why: a name on the people list, a handle or a never-show word, in the title, the summary or the body. */
export const KEPT_AMOUNT = 'stub';
export const KEPT_NAMED = 'it names somebody on the people list, a handle or a word that must never show';

/** The texts of a record that are read, in their order. */
const TEXTS = /** @type {const} */ (['title', 'summary', 'body']);

/** The first reason that keeps `record` back, or null. `finder` is required: without the people list there is no verdict.
 *  @param {Record<string, unknown>} record
 *  @param {{ finder?: ((text: string | undefined) => boolean) }} ctx
 *  @returns {string | null} */
export function recordProblem(record, ctx = {}) {
  if (typeof ctx.finder !== 'function') throw new TypeError('recordProblem needs the people list\'s finder (nameFinder): without it nothing can be told');
  for (const k of TEXTS) { const v = record?.[k]; if (typeof v === 'string' && ctx.finder(v)) return KEPT_NAMED; }
  return null;
}
