// packages/org-os-kms/src/refs.mjs — slug → origin AT-URI at publish time (spec Q19). Pure.
import * as fw from './framework.mjs';
import { slugFromRef, slugIndex } from './manifest.mjs';

export const REF_ARRAY_FIELDS = ['related_concepts', 'related_options', 'related_resources', 'source_traditions'];
export const REF_STRING_FIELDS = ['subject', 'object'];
const isAtUri = (v) => typeof v === 'string' && v.startsWith('at://');

export function resolverFrom(manifest) {
  const ix = slugIndex(manifest);
  return (slug) => { const h = ix.get(slug); return h && h.length === 1 && h[0].atUri ? h[0].atUri : null; };
}

export function rewriteRefs(object, resolve, schema) {
  const out = { ...object };
  const one = (v) => (isAtUri(v) ? v : (resolve(v) ?? v));
  for (const f of REF_ARRAY_FIELDS) if (Array.isArray(out[f])) out[f] = out[f].map(one);
  if (schema === 'relationship-record') for (const f of REF_STRING_FIELDS) if (typeof out[f] === 'string') out[f] = one(out[f]);
  return out;
}

// ---- the types' second edition (AT 4a) ----
// An address is known before it is written: the account, the collection and the entry's id. So a link is made from what goes out
// in this plan, not from the last manifest, and the first publish already carries every link.

const isAddress = (v) => isAtUri(v) || (typeof v === 'string' && /^https?:\/\/\S+$/.test(v.trim()));
const said = (v) => [v].flat().filter((x) => x !== undefined && x !== null && String(x).trim() !== '');

/** slug → the address of the one entry going out under it, or null: none, or more than one. `addressOf` is the plan's. */
export function resolverOfPlan(items, addressOf) {
  const ix = new Map();
  for (const it of items) { const slug = slugFromRef(it.ref); ix.set(slug, [...(ix.get(slug) ?? []), addressOf(it)]); }
  return (slug) => { const h = typeof slug === 'string' ? ix.get(slug.trim()) : undefined; return h?.length === 1 ? h[0] : null; };
}

/**
 * An entry with its links as addresses: `{ object, dropped, ends }`. A field that holds addresses keeps those that name a
 * record and loses the rest, counted by field in `dropped` against what the entry said before any scrub (`was`): the count and
 * never the word. Every other field keeps its words, concepts and source traditions included. A relationship's two ends keep
 * their words too, and `ends` holds the address of each that has one.
 */
export function addressRefs(object, resolve, schema, was = object) {
  const out = { ...object }; const dropped = {};
  for (const [field, as] of fw.addressFields(schema)) {
    const one = (v) => (isAtUri(v) || (as === 'address' && isAddress(v)) ? v.trim() : resolve(v));
    const found = said(object[field]).map(one).filter(Boolean);
    const lost = said(was?.[field] ?? object[field]).length - found.length;
    if (lost > 0) dropped[field] = lost;
    if (!(field in out)) continue;
    if (!found.length) delete out[field]; else out[field] = as === 'address' ? found[0] : found;
  }
  const ends = {};
  if (schema === 'relationship-record') for (const [k, to] of [['subject', 'subjectUri'], ['object', 'objectUri']]) {
    const uri = isAddress(object[k]) ? object[k].trim() : resolve(object[k]);
    if (uri) ends[to] = uri;
  }
  return { object: out, dropped, ends };
}
