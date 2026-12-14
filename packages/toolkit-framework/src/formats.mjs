// packages/toolkit-framework/src/formats.mjs — the Lexicon string formats the second edition uses, and how long a text is.
// Read at source on 14 December 2026 (docs/LEXICON-RULES.md): a format's syntax only, as wide as the rule allows. Whether an
// account or a page exists is never asked here.

const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
/** A text's length as a reader counts it: an accented letter or an emoji of several code points is one. */
export function graphemes(s) { let n = 0; for (const _ of segmenter.segment(s)) n++; return n; }

const DATETIME = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(?:Z|([+-])(\d{2}):(\d{2}))$/;
function isDatetime(v) {
  const m = DATETIME.exec(v);
  if (!m || v.endsWith('-00:00')) return false;
  const [y, mo, d, h, mi, se] = m.slice(1, 7).map(Number);
  if (mo < 1 || mo > 12 || d < 1 || h > 23 || mi > 59 || se > 59) return false;
  if (m[7] && (Number(m[8]) > 23 || Number(m[9]) > 59)) return false;
  // setUTCFullYear, since Date.UTC reads a year below 100 as one of the last century
  const end = new Date(0); end.setUTCFullYear(y, mo, 0);
  return d <= end.getUTCDate();
}

const DID = /^did:[a-z]+:[A-Za-z0-9._:%-]*[A-Za-z0-9._-]$/;
const HANDLE = /^(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?$/;
const NSID = /^[A-Za-z][A-Za-z0-9-]{0,62}(?:\.[A-Za-z0-9][A-Za-z0-9-]{0,62})+\.[A-Za-z][A-Za-z0-9]{0,62}$/;
const RKEY = /^[A-Za-z0-9._:~-]{1,512}$/;
const URI = /^[A-Za-z][A-Za-z0-9+.-]*:(?:\/\/)?[^\s/]\S*$/;
const CID = /^[A-Za-z0-9+=]{8,256}$/;
const MAX_URI_BYTES = 8 * 1024;

const isDid = (v) => v.length <= 2048 && DID.test(v);
function isAtUri(v) {
  if (!v.startsWith('at://') || v.length > MAX_URI_BYTES) return false;
  const [who, collection, rkey, ...more] = v.slice(5).split('/');
  return more.length === 0 && (isDid(who) || HANDLE.test(who)) && (collection === undefined || NSID.test(collection)) && (rkey === undefined || (RKEY.test(rkey) && rkey !== '.' && rkey !== '..'));
}

const IS = {
  datetime: [isDatetime, 'must be a date and time with its zone, such as 2024-12-31T00:00:00.000Z'],
  uri: [(v) => URI.test(v) && Buffer.byteLength(v, 'utf8') <= MAX_URI_BYTES, 'must be a whole address, such as https://example.org'],
  'at-uri': [isAtUri, 'must be a record\'s address (at://…)'],
  did: [isDid, 'must be an account\'s DID'],
  cid: [(v) => CID.test(v), 'must be a record\'s hash'],
};
/** What is wrong with a text of a format, in words that never repeat it, or null. */
export function formatProblem(format, v) {
  const [is, says] = IS[format] ?? [];
  if (!is) return null;
  return typeof v === 'string' && is(v) ? null : says;
}
/** Whether a host's answer is a hash this can refer to. */
export const isCid = (v) => typeof v === 'string' && CID.test(v);
