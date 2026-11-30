// packages/toolkit-framework/src/publishable.mjs — the publication gate (floor) and the outbound projection. Keyed on the adapter's schema, never object.type.
import { getPacks } from './pack-registry.mjs';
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

export function publicView(object) {
  const out = {};
  for (const [k, v] of Object.entries(object)) if (!PRIVATE_FIELDS.includes(k)) out[k] = v;
  if (out.provenance && typeof out.provenance === 'object') { const { surfaced_by, ...p } = out.provenance; out.provenance = p; }
  return withoutSourceNames(out);
}
