// packages/toolkit-framework/src/lexicon.mjs — yaml schema → AT Proto Lexicon. Generated, never hand-edited. Lexicon objects are open (unknown fields allowed).
// A field declared `{ type: object, shape: <schema>, private: [...] }` is a block: its Lexicon object lists the shape's fields, less the private ones.
import { loadSchema } from './index.mjs';
import { allTypes, publicView } from './publishable.mjs';

const MAX_RECORD_BYTES = 1_000_000;
const camel = (s) => s.replace(/-([a-z0-9])/g, (_, c) => c.toUpperCase());
const kebab = (s) => s.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);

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

export function generateLexicon(schema, { authority }) {
  const { required, fields } = flattenSchema(schema);
  const properties = {};
  for (const [k, def] of Object.entries(fields)) properties[k] = toProperty(def);
  return { lexicon: 1, id: nsidFor(schema, authority), defs: { main: { type: 'record', key: 'any', record: { type: 'object', required: [...required], properties } } } };
}

export function generateAll({ authority }) {
  const out = {};
  for (const t of allTypes()) { const d = generateLexicon(t, { authority }); out[d.id] = d; }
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
 *  declared types. Pass the schema; `keep` adds fields a caller owns (a claim's marks, a gated pack's public_fields). */
export function toRecord(object, nsid, { schema, keep, stewards } = {}) {
  const clean = (v) => {
    if (Array.isArray(v)) return v.map(clean);
    if (v && typeof v === 'object') { const o = {}; for (const [k, x] of Object.entries(v)) if (x !== undefined && x !== null) o[k] = clean(x); return o; }
    return v;
  };
  let fields = {};
  try { fields = flattenSchema(schema ?? 'frontmatter').fields; } catch { fields = flattenSchema('frontmatter').fields; }
  return { $type: nsid, ...coerced(clean(publicView(object, { schema, keep, stewards })), fields) };
}

function findFloat(v, path = '') {
  if (typeof v === 'number' && !Number.isInteger(v)) return path || '(root)';
  if (Array.isArray(v)) { for (let i = 0; i < v.length; i++) { const p = findFloat(v[i], `${path}[${i}]`); if (p) return p; } }
  else if (v && typeof v === 'object') { for (const [k, x] of Object.entries(v)) { const p = findFloat(x, path ? `${path}.${k}` : k); if (p) return p; } }
  return null;
}

export function validateRecord(record, doc) {
  const errors = [];
  const main = doc.defs.main.record;
  if (record.$type !== doc.id) errors.push(`$type must be ${doc.id}, got ${record.$type}`);
  for (const r of main.required) if (record[r] === undefined || record[r] === null || record[r] === '') errors.push(`missing required field: ${r}`);
  for (const [k, p] of Object.entries(main.properties)) {
    const v = record[k];
    if (v === undefined) continue;
    if (p.type === 'array' && !Array.isArray(v)) errors.push(`${k} must be an array`);
    if (p.type === 'boolean' && typeof v !== 'boolean') errors.push(`${k} must be a boolean`);
    if (p.type === 'string' && typeof v !== 'string') errors.push(`${k} must be a string`);
    if (p.type === 'integer' && !Number.isInteger(v)) errors.push(`${k} must be an integer`);
  }
  const fp = findFloat(record);
  if (fp) errors.push(`float at ${fp} — AT Proto records have no floats`);
  const bytes = Buffer.byteLength(JSON.stringify(record), 'utf8');
  if (bytes > MAX_RECORD_BYTES) errors.push(`record exceeds 1 MB (${bytes} bytes)`);
  return { ok: errors.length === 0, errors };
}
