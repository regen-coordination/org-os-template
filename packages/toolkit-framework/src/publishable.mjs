// packages/toolkit-framework/src/publishable.mjs — the publication gate (floor) and the outbound projection. Keyed on the adapter's schema, never object.type.
import { getPacks } from './pack-registry.mjs';
import { schemaFields } from './index.mjs';
export const PUBLISHABLE_TYPES = Object.freeze([
  'claim-evidence', 'concept-lineage', 'encyclopedia-entry', 'implementation-record',
  'option-entry', 'organization', 'relationship-record', 'resource', 'signal', 'track',
]);
export const OPT_IN_TYPES = Object.freeze(['source-system', 'public-use-boundary']);
export const ALL_TYPES = Object.freeze([...PUBLISHABLE_TYPES, ...OPT_IN_TYPES]);
// Pack types (extension packs) are publish-ELIGIBLE, never default-publishable: they join the opt-in set only.
export function optInTypes() { return [...OPT_IN_TYPES, ...[...getPacks().values()].flatMap((p) => p.types || [])]; }
export function allTypes() { return [...PUBLISHABLE_TYPES, ...optInTypes()]; }
export const PUBLISHABLE_PUBLIC_USE = Object.freeze([
  'ok-with-caveat', 'source-linked-unreviewed', 'reviewed-for-explanation', 'reviewed-for-guidance',
]);
// Editorial internals that never leave the instance (records, static entries, published stores).
export const PRIVATE_FIELDS = Object.freeze([
  'notes', 'work_order', 'reviewed_by', 'review_needs', 'interpretation', 'uncertainty', 'tensions',
  'risks_of_flattening', 'high_risk', 'consent_note', 'salvaged_from', 'legacy_status', 'additional_provenance',
]);

export function publishableTypes(config = {}) {
  const optIn = config.publish?.types_opt_in ?? [];
  const optOut = config.publish?.types_opt_out ?? [];
  for (const t of [...optIn, ...optOut]) {
    if (t === 'person') throw new Error('person is never publishable');
    if (!allTypes().includes(t)) throw new Error(`unknown publishable type: ${t}`);
  }
  return [...new Set([...PUBLISHABLE_TYPES, ...optIn])].filter((t) => !optOut.includes(t));
}

export function isPublishable(object, { schema = object?.type, types = PUBLISHABLE_TYPES } = {}) {
  if (!object || typeof object !== 'object') return false;
  // `held` (set on an origin retraction, or by an operator to withhold) is the one maturity the floor
  // refuses: it un-publishes on the next apply. Every other maturity is the instance gate's call.
  return types.includes(schema) && PUBLISHABLE_PUBLIC_USE.includes(object.public_use) && object.maturity !== 'held';
}

// A file a library was loaded from stays on its machine, in sources/, and its name with it: a transcript's name may hold a
// person. An absolute path with a sources folder in it is the same file said from the root. A path of any other folder, and
// an address, is a citation and stays, unless it is a machine's own (below).
const HERE = /^\s*(?:file:\/{0,3})?(?:\.?[\\/])?sources[\\/]/i;
const FROM_ROOT = /^\s*(?:file:|~[\\/]|[a-z]:[\\/]|[\\/])[^\n]*[\\/]sources[\\/]/i;
const WITHIN = /[\s"'(<=:](?:\.?[\\/])?sources[\\/]/i;
// A path from a machine holds the name of its owner's home folder, whatever folder it ends in. `/repos/…` is the canon's own
// notation, and an address has its own scheme before the slash.
const MACHINE = String.raw`(?:file:[\\/]|~[\w.-]*[\\/]|[a-z]:[\\/]|\\\\\w|[\\/](?:users|home|root|volumes|private|tmp|var|mnt|media)[\\/])`;
const FROM_MACHINE = new RegExp(String.raw`^\s*${MACHINE}`, 'i');
const WITHIN_MACHINE = new RegExp(String.raw`[\s"'(<=]${MACHINE}`, 'i');
const isSource = (v) => typeof v === 'string' && !v.trim().includes('\n') && (HERE.test(v) || FROM_ROOT.test(v) || FROM_MACHINE.test(v));
const namesSource = (v) => typeof v === 'string' && [HERE, FROM_ROOT, WITHIN, FROM_MACHINE, WITHIN_MACHINE].some((r) => r.test(v));
const GONE = Symbol('a path under sources/');
const isPlain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v) && Object.getPrototypeOf(v) === Object.prototype;
// An own property, whatever its name: `__proto__` as a key is data here.
const own = (o, key, value) => Object.defineProperty(o, key, { value, writable: true, enumerable: true, configurable: true });
function without(v, is) {
  if (is(v)) return GONE;
  if (Array.isArray(v)) { const kept = v.map((x) => without(x, is)).filter((x) => x !== GONE); return kept.length === v.length && kept.every((x, i) => x === v[i]) ? v : kept; }
  if (!isPlain(v)) return v;
  let out = v;
  for (const [k, x] of Object.entries(v)) {
    const y = without(x, is);
    if (y === x) continue;
    if (out === v) out = { ...v };
    if (y === GONE) delete out[k]; else own(out, k, y);
  }
  return out;
}
/** An object with no path under sources/ in it, nor one from a machine: wherever its lineage or its provenance names one, and wherever one is the whole
 *  of another value or of an item in a list. What a note says is not cut. Every projection passes through here. */
export function withoutSourceNames(object) {
  let out = object;
  for (const [k, v] of Object.entries(object)) {
    const y = without(v, k === 'source_lineage' || k === 'provenance' ? namesSource : isSource);
    if (y === v) continue;
    if (out === object) out = { ...object };
    if (y === GONE) delete out[k]; else own(out, k, y);
  }
  return out;
}

// The floor turned round (line c, 12 Dec): a field leaves only when its schema declares it and PRIVATE_FIELDS does not name
// it. It used to cut a list of private fields and let every other field through. Keyed on the caller's schema, never object.type.

/** The fields a schema declares, `extends` followed. With no schema, or one that cannot be loaded, the shared header's only:
 *  the floor never throws (pages call it) and never falls back to letting everything through. */
function declaredOf(schema) {
  if (typeof schema === 'string' && schema) { try { return schemaFields(schema); } catch { /* the header's, below */ } }
  return schemaFields('frontmatter');
}
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
/** A value as its declaration lets it out, or GONE. A plain object leaves only as a declared block
 *  (`{ type: object, shape, private }`), with its shape's fields less the private ones; a list holding a plain object never. */
function shaped(v, def, path, dropped) {
  if (isPlain(v)) {
    if (!def || def.type !== 'object' || !def.shape) return GONE;
    let shape; try { shape = schemaFields(def.shape); } catch { return GONE; }
    const held = new Set([...(def.private || []), ...PRIVATE_FIELDS]);
    const out = {};
    for (const [k, x] of Object.entries(v)) {
      const at = `${path}.${k}`;
      if (held.has(k)) { dropped[at] = 'private'; continue; }
      if (!has(shape, k)) { dropped[at] = 'undeclared'; continue; }
      const y = shaped(x, shape[k], at, dropped);
      if (y === GONE) dropped[at] = 'undeclared'; else own(out, k, y);
    }
    return out;
  }
  if (Array.isArray(v) && v.some(isPlain)) return GONE;
  return v;
}

/** The public projection and what it left out. `dropped` names each field it cut and why (`private` or `undeclared`), a
 *  field inside a block by its path (`provenance.where`); never a value. `keep` names fields a caller adds to the schema's
 *  (a claim's marks, a gated pack's public_fields): private still wins over them. */
/** F8: a steward leaves only when it names an organisation or a role: one of `named` (the titles of the organisation entries
 *  that pass the floor, and the library's `publish.stewards`), and none of `people` (a list of people's names a caller holds),
 *  which wins even over `named`. With no lists, no steward leaves (fail closed). Compared trimmed; people also ignore case. */
export function stewardAllowed(value, stewards = {}) {
  if (typeof value !== 'string' || !value.trim()) return false;
  const t = value.trim();
  for (const p of stewards?.people ?? []) if (typeof p === 'string' && p.trim().toLowerCase() === t.toLowerCase()) return false;
  for (const n of stewards?.named ?? []) if (typeof n === 'string' && n.trim() === t) return true;
  return false;
}
/** F7 (as changed 12 Dec, LD-2026-081 item 14): "ok with caveat" with no written caveat is published and counted, never refused here. */
export const caveatMissing = (object) => object?.public_use === 'ok-with-caveat' && !(typeof object.caveat === 'string' && object.caveat.trim());

export function publicProjection(object, { schema, keep = [], stewards } = {}) {
  if (!object || typeof object !== 'object') return { view: {}, dropped: {}, caveat_missing: false };
  const fields = declaredOf(schema);
  const extra = new Set(keep);
  const view = {}; const dropped = {};
  for (const [k, v] of Object.entries(object)) {
    if (PRIVATE_FIELDS.includes(k)) { dropped[k] = 'private'; continue; }
    const def = has(fields, k) ? fields[k] : extra.has(k) ? {} : undefined;
    if (def === undefined) { dropped[k] = 'undeclared'; continue; }
    const y = shaped(v, def, k, dropped);
    if (y === GONE) { dropped[k] = 'undeclared'; continue; }
    own(view, k, y);
  }
  if (has(view, 'steward') && !stewardAllowed(view.steward, stewards)) { delete view.steward; dropped.steward = 'steward'; }
  return { view: withoutSourceNames(view), dropped, caveat_missing: caveatMissing(object) };
}

/** What may leave of an object: the fields its schema declares, less the private ones, with no path under sources/ nor from a
 *  machine in it (withoutSourceNames, always the last step). Pass the schema: without one only the shared header leaves. */
export function publicView(object, opts = {}) {
  return publicProjection(object, opts).view;
}
