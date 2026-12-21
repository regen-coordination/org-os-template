// packages/show-rule/src/record.mjs — the one verdict on a library's record (show rule 0.3.0; LIBRARY.md section 4, p7D's
// ruling of 19 Dec 2026). It answers only what keeps an entry back; whether it was reviewed is a second answer, a mark
// (drafts.mjs markOf), and an entry nobody reviewed is published marked, never kept back for it. Pure: it reads no file;
// the library hands it the people list's finder (private-fields.mjs nameFinder). A reason never says what it found.
import { statesAmount } from './private-fields.mjs';
import { ASK_FIRST } from './caveat.mjs';
import { hasReview, markOf } from './drafts.mjs';
import { isNoteKind } from './members.mjs';

/** Why: a name on the people list, a handle or a never-show word, in the title, the summary or the body. */
/** A title or summary that is not plain text (a list, a map, a number): neither the name rule nor the amount rule can read
 *  it, and drawn as a page draws it, it could say anything (LIB4 lead F). */
export const KEPT_NOT_TEXT = 'its title or summary is not plain text, so it cannot be read for names or amounts';
export const KEPT_NAMED = 'it names somebody on the people list, a handle or a word that must never show';

/** Why: an amount in the title (statesAmount, the one amount rule; a title too long to read counts as one). */
export const KEPT_AMOUNT = 'its title states an amount of money';

/** Why: its caveat asks to be asked first (caveat.mjs ASK_FIRST). A long caveat is no reason: a library's page shows it whole. */
export const KEPT_ASK_FIRST = 'its caveat asks to be asked first';

/** Why: its group asked to be left off (leave-off.mjs answers 'off'). */
export const KEPT_LEFT_OFF = 'its group asked to be left off';
/** Why: an address of it is near one a group asked to be left off, and which is meant cannot be told ('ask'). */
export const KEPT_ASK_LEFT_OFF = 'it may be of a group that asked to be left off: ask before it is shown';

const AT = /^at:\/\/(did:[a-z]+:[A-Za-z0-9._:%-]+)(?:\/|$)/;
const WEB = /^https?:\/\//i;
/** Where a record says where it is from, as an address or an at:// record; and the fields that name its account. */
const SITE_KEYS = ['url', 'source_lineage', 'sourceUri', 'viaUri'];
const DID_KEYS = ['did', 'account'];
/** Everything a record is known by, for the leave-off list: its addresses (a path is none) and its accounts.
 *  @param {Record<string, unknown>} record @returns {{ sites: string[], dids: string[] }} */
export function thingOf(record) {
  /** @type {string[]} */ const sites = []; /** @type {string[]} */ const dids = [];
  const each = (/** @type {unknown} */ v, /** @type {(s: string) => void} */ f) => { for (const x of Array.isArray(v) ? v : [v]) if (typeof x === 'string') f(x); };
  for (const k of SITE_KEYS) each(record?.[k], (s) => { const m = AT.exec(s); if (m) dids.push(m[1]); else if (WEB.test(s)) sites.push(s); });
  for (const k of DID_KEYS) each(record?.[k], (s) => dids.push(s));
  return { sites, dids };
}

/** Whether a record came from elsewhere, the one test (LIB4 lead H): its sourceUri or viaUri is set and is not an at:// record
 *  of `ownDid`, or its did or account names an account that is not `ownDid`. A url or a lineage alone, a web address
 *  included, does not make it so: a library's own note links out. `ownDid`: the library's own account, where it has one.
 *  @param {Record<string, unknown>} record @param {string | null} [ownDid] */
export function fromElsewhere(record, ownDid = null) {
  const each = (/** @type {unknown} */ v) => (Array.isArray(v) ? v : [v]).filter((x) => typeof x === 'string' && x !== '');
  for (const k of ['sourceUri', 'viaUri']) for (const s of each(record?.[k])) { const m = AT.exec(s); if (!m || m[1] !== ownDid) return true; }
  for (const k of DID_KEYS) for (const s of each(record?.[k])) if (s !== ownDid) return true;
  return false;
}

/** What a record says of its review, where it carries one: a maturity written, `ai_assisted: true`, or one of the six note
 *  kinds (isNoteKind), whose maturity left out is no review. 'unreviewed', UNCLEAR (reviewed and drafted with AI), or
 *  undefined (reviewed: a review maturity and a real past day; archived and deprecated are none); null where the record
 *  carries no review (a card, an organization). A mark, never a reason to keep back: recordProblem does not ask it.
 *  @param {Record<string, unknown>} record @param {unknown} [kind] */
export function reviewMarkOf(record, kind) {
  const ai = record?.ai_assisted === true;
  if (record?.maturity === undefined && !ai && !isNoteKind(kind)) return null;
  return markOf(record?.public_use, ai, hasReview(record ?? {}));
}

/** Does `finder` find a name in any string of `value`: every string, nested in lists and objects, and every key. The one
 *  walker: the library reads its two .well-known files through it too (LIB4 S1). */
export function namesIn(value, finder, seen = new Set()) {
  if (typeof value === 'string') return finder(value);
  if (!value || typeof value !== 'object' || seen.has(value)) return false;
  seen.add(value);
  if (Array.isArray(value)) return value.some((v) => namesIn(v, finder, seen));
  return Object.entries(value).some(([k, v]) => finder(k) || namesIn(v, finder, seen));
}

/** The first reason that keeps `record` back, or null, in LIBRARY.md section 4's order. `finder` is required: the people
 *  list's finder, or `null` where the caller read names elsewhere and says so (a plane that does not re-gate); left out,
 *  nothing can be told and it throws. Names are read in EVERY string of `shown`, what will go out of `record` (after
 *  the caller's strip and field cut), nested and keys too; a finder handed without `shown` throws, since nobody could
 *  tell what goes out. What is not shown is not read for names. Every other point reads `record` whatever `finder` is. `leaveOff` is a list judged by
 *  leave-off.mjs leaveOffOf; without one that point is not asked (the caller says why).
 *  @param {Record<string, unknown>} record
 *  @param {{ finder?: ((text: string | undefined) => boolean) | null, shown?: unknown, leaveOff?: import('./leave-off.mjs').LeaveOff | null }} ctx
 *  @returns {string | null} */
export function recordProblem(record, ctx = {}) {
  if (typeof ctx.finder !== 'function' && ctx.finder !== null) throw new TypeError('recordProblem needs the people list\'s finder (nameFinder), or null where names were read elsewhere: without it nothing can be told');
  // A title or summary that is not plain text is read by neither rule below (lead F).
  for (const k of ['title', 'summary']) { const v = record?.[k]; if (v !== undefined && v !== null && typeof v !== 'string') return KEPT_NOT_TEXT; }
  if (ctx.finder) {
    if (!ctx.shown || typeof ctx.shown !== 'object') throw new TypeError('recordProblem needs what will be shown (shown) with the finder: names are read in every string that goes out, and without it nobody can tell what goes out');
    if (namesIn(ctx.shown, ctx.finder)) return KEPT_NAMED;
  }
  if (statesAmount(typeof record?.title === 'string' ? record.title : undefined)) return KEPT_AMOUNT;
  // The ask-first words are read on ANY caveat the record carries, whatever its public_use (LIB4 lead G): the caveat goes out
  // on eight schemas. caveatOf (what a portal draws) is not asked here and is not changed.
  const own = typeof record?.caveat === 'string' ? record.caveat.replace(/\s+/g, ' ').trim() : '';
  if (own !== '' && ASK_FIRST.test(own)) return KEPT_ASK_FIRST;
  if (ctx.leaveOff) {
    const answer = ctx.leaveOff.answer(thingOf(record));
    if (answer === 'off') return KEPT_LEFT_OFF;
    if (answer === 'ask') return KEPT_ASK_LEFT_OFF;
  }
  return null;
}
