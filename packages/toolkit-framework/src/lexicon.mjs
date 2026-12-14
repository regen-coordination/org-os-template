// packages/toolkit-framework/src/lexicon.mjs — yaml schema → AT Proto Lexicon. Generated, never hand-edited. Lexicon objects are open (unknown fields allowed).
// A field declared `{ type: object, shape: <schema>, private: [...] }` is a block: its Lexicon object lists the shape's fields, less the private ones.
// Two editions (AT 4a): 1, the files' own field names, as published until now; 2, the names, formats and limits of record-map.mjs,
// less every field the floor holds private. The authority and the edition are the caller's; a library that says neither has edition 1.
import { loadSchema } from './index.mjs';
import { allTypes, publicView } from './publishable.mjs';
import { PRIVATE_FIELDS } from './floor-lists.mjs';
import { BLOCKS, BLOCK_REQUIRED, EDITIONS, HEADER_NEEDS, LIMITS, camelOf as camel, nameOf, recordField, recordOnly, requiredOf as needsOf, schemaOfName as kebab, toEdition2 } from './record-map.mjs';
import { formatProblem, graphemes } from './formats.mjs';

const MAX_RECORD_BYTES = 1_000_000;
export const STRONG_REF = 'com.atproto.repo.strongRef';

export function nsidFor(schema, authority) { return `${authority}.${camel(schema)}`; }

export function typeForNsid(nsid, authority) {
  if (!nsid || !nsid.startsWith(`${authority}.`)) return null;
  const schema = kebab(nsid.slice(authority.length + 1));
  return allTypes().includes(schema) ? schema : null;
}

export function flattenSchema(name) {
  const chain = [];
  for (let s = loadSchema(name); s; s = s.extends ? loadSchema(s.extends) : null) chain.unshift(s);
  const fields = {}; const required = [];
  for (const s of chain) {
    Object.assign(fields, s.fields || {});
    for (const r of s.required || []) if (!required.includes(r)) required.push(r);
  }
  return { required, fields };
}

const axisValues = (axis) => {
  const axes = loadSchema('review-maturity').axes;
  if (!axes[axis]) return [];
  return axes[axis].values;
};

function toProperty(def) {
  if (def.type === 'object' && def.shape) {
    const held = new Set(def.private || []);
    const properties = {};
    for (const [k, d] of Object.entries(flattenSchema(def.shape).fields)) if (!held.has(k)) properties[k] = toProperty(d);
    return { type: 'object', properties };
  }
  if (def.enum) return { type: 'string', knownValues: [...def.enum] };
  if (def.axis) return { type: 'string', knownValues: [...axisValues(def.axis)] };
  if (def.type === 'boolean') return { type: 'boolean' };
  if (def.type === 'array') return { type: 'array', items: { type: 'string' } };
  if (def.type === 'integer') return { type: 'integer' };
  return { type: 'string' };
}

// ---- the second edition ----
const limited = (n) => ({ type: 'string', maxLength: n * LIMITS.bytesPerGrapheme, maxGraphemes: n });
const FORMATS = { datetime: 'datetime', uri: 'uri', address: 'uri', 'at-uri': 'at-uri', did: 'did' };
/** The Lexicon property of a kind of value (record-map.mjs). A text has a format or the two limits, never both. */
function propertyOf(as, def, field) {
  if (as === 'ref') return { type: 'ref', ref: STRONG_REF };
  if (FORMATS[as]) return { type: 'string', format: FORMATS[as] };
  if (as === 'boolean' || as === 'integer') return { type: as };
  if (as === 'list') return { type: 'array', maxLength: LIMITS.list, items: limited(LIMITS.item) };
  if (as === 'addresses') return { type: 'array', maxLength: LIMITS.addresses, items: { type: 'string', format: 'at-uri' } };
  if (as === 'values') return { ...limited(LIMITS.values), knownValues: toProperty(def).knownValues };
  if (as === 'block') {
    const shape = flattenSchema(def.shape).fields; const properties = {};
    for (const [k, m] of Object.entries(BLOCKS[field])) properties[m.to] = propertyOf(m.as, shape[k], k);
    return { type: 'object', ...(BLOCK_REQUIRED[field] ? { required: [...BLOCK_REQUIRED[field]] } : {}), properties };
  }
  return limited(LIMITS[as]);
}
/** A field no map names is an extension pack's: its kind is read from how the pack declares it. */
function packKind(def) {
  if (def.enum || def.axis) return 'values';
  if (def.type === 'array') return 'list';
  return def.type === 'boolean' || def.type === 'integer' ? def.type : 'prose';
}
function secondEdition(schema, authority) {
  const { required, fields } = flattenSchema(schema); const properties = {};
  for (const [k, def] of Object.entries(fields)) {
    if (PRIVATE_FIELDS.includes(k)) continue;
    const m = recordField(schema, k);
    if (m === null) continue;
    properties[nameOf(schema, k)] = m ? propertyOf(m.as, def, k) : def.type === 'object' ? toProperty(def) : propertyOf(packKind(def), def, k);
  }
  const header = 'public_use' in fields;
  if (header) for (const [k, as] of Object.entries(recordOnly(schema))) properties[k] = propertyOf(as);
  const needs = needsOf(schema) ?? [...(header ? HEADER_NEEDS : []), ...required.map((k) => nameOf(schema, k)).filter((n) => n !== null && !(header && HEADER_NEEDS.includes(n)))];
  return { lexicon: 1, id: nsidFor(schema, authority), defs: { main: { type: 'record', key: 'any', record: { type: 'object', required: needs, properties } } } };
}

export function generateLexicon(schema, { authority, edition = 1 }) {
  if (!EDITIONS.includes(edition)) throw new Error(`no such edition of the types: ${edition}`);
  if (edition === 2) return secondEdition(schema, authority);
  const { required, fields } = flattenSchema(schema);
  const properties = {};
  for (const [k, def] of Object.entries(fields)) properties[k] = toProperty(def);
  return { lexicon: 1, id: nsidFor(schema, authority), defs: { main: { type: 'record', key: 'any', record: { type: 'object', required: [...required], properties } } } };
}

export function generateAll({ authority, edition = 1 }) {
  const out = {};
  for (const t of allTypes()) { const d = generateLexicon(t, { authority, edition }); out[d.id] = d; }
  return out;
}

/** A record's value as its declared type asks, where a library's file holds it another plain way: a number where text is
 *  declared becomes its text (`founded: 2019`), one text where a list is declared becomes a list of one (`serves: reports`).
 *  The publish coerces and never fails on data a library holds today (ruled 12 Dec). Anything else is left as it is. */
function coerced(view, fields) {
  for (const [k, def] of Object.entries(fields)) {
    if (!Object.prototype.hasOwnProperty.call(view, k)) continue;
    const v = view[k];
    if (def?.type === 'string' && typeof v === 'number' && Number.isFinite(v)) view[k] = String(v);
    else if (def?.type === 'array' && typeof v === 'string') view[k] = [v];
  }
  return view;
}

/** The AT Proto record of an object: its public view for its schema (publicView), cleaned of empty values and coerced to the
 *  declared types. Pass the schema; `keep` adds fields a caller owns (a claim's marks, a gated pack's public_fields).
 *  Edition 2 is the same public view, then the field map: `record` holds what no file does (createdAt, document, the known
 *  hashes, a relationship's two addresses; record-map.mjs, toEdition2). The map never sees what the floor left out. */
export function toRecord(object, nsid, { schema, keep, stewards, edition = 1, record } = {}) {
  const clean = (v) => {
    if (edition === 2 && v instanceof Date) return v;
    if (Array.isArray(v)) return v.map(clean);
    if (v && typeof v === 'object') { const o = {}; for (const [k, x] of Object.entries(v)) if (x !== undefined && x !== null) o[k] = clean(x); return o; }
    return v;
  };
  let fields = {};
  try { fields = flattenSchema(schema ?? 'frontmatter').fields; } catch { fields = flattenSchema('frontmatter').fields; }
  const view = clean(publicView(object, { schema, keep, stewards }));
  return { $type: nsid, ...(edition === 2 ? toEdition2(view, { schema, ...record }) : coerced(view, fields)) };
}

function findFloat(v, path = '') {
  if (typeof v === 'number' && !Number.isInteger(v)) return path || '(root)';
  if (Array.isArray(v)) { for (let i = 0; i < v.length; i++) { const p = findFloat(v[i], `${path}[${i}]`); if (p) return p; } }
  else if (v && typeof v === 'object') { for (const [k, x] of Object.entries(v)) { const p = findFloat(x, path ? `${path}.${k}` : k); if (p) return p; } }
  return null;
}

/** What is wrong with one value against its property, as sentences that name the field and never the value. Edition 1's
 *  properties have no format, limit or reference, so nothing new is asked of it. */
function problemsOf(at, v, p) {
  if (p.type === 'array') {
    if (!Array.isArray(v)) return [`${at} must be an array`];
    const out = p.maxLength !== undefined && v.length > p.maxLength ? [`${at} has ${v.length} items, and may have ${p.maxLength}`] : [];
    if (p.items && (p.items.format || p.items.maxLength)) v.forEach((x, i) => out.push(...problemsOf(`${at}[${i}]`, x, p.items)));
    return out;
  }
  if (p.type === 'boolean') return typeof v === 'boolean' ? [] : [`${at} must be a boolean`];
  if (p.type === 'integer') return Number.isInteger(v) ? [] : [`${at} must be an integer`];
  if (p.type === 'ref') {
    const bad = !v || typeof v !== 'object' || formatProblem('at-uri', v.uri) || formatProblem('cid', v.cid);
    return p.ref === STRONG_REF && bad ? [`${at} must be a record's address with its hash`] : [];
  }
  if (p.type === 'object') {
    // edition 1's blocks are open and unchecked, as before: a block is checked where its fields have formats, limits or needs
    const strict = p.required || Object.values(p.properties ?? {}).some((x) => x.format || x.maxLength);
    if (!strict) return [];
    if (!v || typeof v !== 'object' || Array.isArray(v)) return [`${at} must be an object`];
    const out = (p.required ?? []).filter((r) => v[r] === undefined || v[r] === null || v[r] === '').map((r) => `missing required field: ${at}.${r}`);
    for (const [k, q] of Object.entries(p.properties ?? {})) if (v[k] !== undefined) out.push(...problemsOf(`${at}.${k}`, v[k], q));
    return out;
  }
  if (p.type === 'string') {
    if (typeof v !== 'string') return [`${at} must be a string`];
    if (p.format) { const bad = formatProblem(p.format, v); return bad ? [`${at} ${bad}`] : []; }
    // a character is at least one unit and at most three bytes of a unit, so most texts are not counted
    if (p.maxGraphemes !== undefined && v.length > p.maxGraphemes && graphemes(v) > p.maxGraphemes) return [`${at} is longer than ${p.maxGraphemes} characters`];
    if (p.maxLength !== undefined && v.length * 3 > p.maxLength && Buffer.byteLength(v, 'utf8') > p.maxLength) return [`${at} is longer than ${p.maxLength} bytes`];
  }
  return [];
}

/** `formats: false` asks only what was asked before the second edition: what is required, and each field's plain type. It is for
 *  a lexicon that is somebody else's (an extension pack's shared one), whose records are checked as they were. */
export function validateRecord(record, doc, { formats = true } = {}) {
  const errors = [];
  const main = doc.defs.main.record;
  if (record.$type !== doc.id) errors.push(`$type must be ${doc.id}, got ${record.$type}`);
  for (const r of main.required) if (record[r] === undefined || record[r] === null || record[r] === '') errors.push(`missing required field: ${r}`);
  for (const [k, p] of Object.entries(main.properties)) if (record[k] !== undefined) errors.push(...problemsOf(k, record[k], formats ? p : { type: p.type }));
  const fp = findFloat(record);
  if (fp) errors.push(`float at ${fp} — AT Proto records have no floats`);
  const bytes = Buffer.byteLength(JSON.stringify(record), 'utf8');
  if (bytes > MAX_RECORD_BYTES) errors.push(`record exceeds 1 MB (${bytes} bytes)`);
  return { ok: errors.length === 0, errors };
}
