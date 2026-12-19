// packages/org-os-kms/src/gate.mjs — the instance gate hook. Framework gate is the floor; this can only narrow.
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { slugFromRef } from './manifest.mjs';
import * as fw from './framework.mjs';
import { packPublishRules } from './pack-publish.mjs';
import { visibilityFloor } from './visibility.mjs';
import { claimFloor, publicRecordOf } from './claims.mjs';
import { configuredFields } from './atproto/standard-site.mjs';
import { stewardsFor } from './stewards.mjs';
import { unreviewedFloor } from './unreviewed.mjs';
import { planeRole } from './planes/role.mjs';
import { canonControl, applyCanonGate, CanonControlError } from './planes/canon-gate.mjs';
import { showContextFor, mayShow } from './show.mjs';
import { stripPrivateDeep } from './planes/write-published-kb.mjs';

export async function loadInstanceGate(dir, config) {
  const rel = config.publish?.gate;
  if (!rel) return null;
  const mod = await import(pathToFileURL(join(dir, rel)).href);
  if (typeof mod.isPublishable !== 'function') throw new Error(`publish.gate ${rel} does not export isPublishable(obj, ctx)`);
  return mod.isPublishable;
}

export function buildGateContext(allItems) {
  const sourceSystems = {}; const boundaries = [];
  for (const { schema, ref, object } of allItems) {
    if (schema === 'source-system') sourceSystems[slugFromRef(ref)] = { ...object, slug: slugFromRef(ref) };
    if (schema === 'public-use-boundary' || Object.prototype.hasOwnProperty.call(object, 'tier')) boundaries.push(object);
  }
  return { sourceSystems, boundaries };
}

export function applyGate(gate, items, ctx) {
  const passed = []; const rejected = [];
  for (const it of items) {
    const v = gate({ ...it.object, type: it.object.type ?? it.schema, slug: slugFromRef(it.ref) }, ctx);
    const ok = typeof v === 'boolean' ? v : Boolean(v?.ok);
    if (ok) passed.push(it); else rejected.push({ slug: slugFromRef(it.ref), reason: (typeof v === 'object' && v?.reason) || 'rejected by instance gate' });
  }
  return { passed, rejected };
}

/**
 * What may be public, from the whole canon `all`: the framework floor (publishableTypes/isPublishable), then the
 * instance gate, which can only narrow. The one place both `publish` and the steward's preview decide it.
 * A type of a visibility-gated pack that declares no publish_requires / public_fields is withheld here (counted in
 * `withheld.undeclared`), and one whose object misses a declared `publish_requires` value (`withheld.visibility`), and a claim that misses its floor (`withheld.claims`), so one undeclared type never fails the whole plan; planPublish refuses it independently.
 * In an instance with no plane role whose knowledge base is canon-shaped, the canon publication gate (src/planes/canon-gate.mjs, the
 * gate `export` runs) narrows the floors before the instance gate, and is reported as `canonGate`; malformed canon control data throws a
 * CanonControlError (code 'CANON_CONTROL_DATA'), so nothing is called public. A canon or a public plane gets no `canonGate`.
 * → { candidates, rejected, gated, withheld, canonGate? } (gated: an instance gate ran; candidates are what passed)
 */
export async function selectPublic({ dir, config, all, names }) {
  const types = fw.publishableTypes(config);
  const eligible = all.filter(({ schema, object }) => fw.isPublishable(object, { schema, types }));
  const declared = (schema) => { const r = packPublishRules(schema); return !r || Boolean(r.publish_requires && r.public_fields); };
  const declaredOnly = eligible.filter(({ schema }) => declared(schema));
  // The visibility floor sits right after the framework floor and BEFORE the instance gate, which can only narrow it.
  const visible = declaredOnly.filter(({ schema, object }) => visibilityFloor(object, schema).ok);
  // The claims floor (src/claims.mjs) sits beside it: a claim about a node is published only with the node's consent date and publish.claims on.
  let floor = visible.filter(({ schema, object }) => claimFloor(object, config, schema).ok);
  const withheld = { undeclared: eligible.length - declaredOnly.length, visibility: declaredOnly.length - visible.length, claims: visible.length - floor.length };
  // `publish.unreviewed: marked` (src/unreviewed.mjs): an unreviewed note is selected only when it says so. Its reasons are the
  // author's to read, so they are in `rejected` beside the instance gate's.
  const unreviewed = [];
  floor = floor.filter(({ schema, object, ref }) => {
    const v = unreviewedFloor(object, schema, config);
    if (!v.ok) unreviewed.push({ slug: slugFromRef(ref), reason: v.reason });
    return v.ok;
  });
  if (unreviewed.length) withheld.unreviewed = unreviewed.length;
  // No role, but a canon-shaped knowledge base: the canon gate narrows too, so a draft cannot leave on the floors alone.
  let canonGate;
  if (planeRole(config) === null) {
    const canon = canonControl(all);
    if (canon.status === 'malformed') throw new CanonControlError(canon.errors);
    if (canon.status === 'applied') {
      const { passed, rejected } = applyCanonGate(floor, canon.kb);
      floor = passed;
      const by_reason = {}; for (const r of rejected) by_reason[r.reason] = (by_reason[r.reason] || 0) + 1;
      canonGate = { status: 'applied', passed: passed.length, rejected: rejected.length, by_reason };
    } else canonGate = canon;
  }
  const extra = canonGate ? { canonGate } : {};
  const gate = await loadInstanceGate(dir, config);
  const gated = gate ? applyGate(gate, floor, buildGateContext(all)) : { passed: floor, rejected: [] };
  // The one matcher, asked last (src/show.mjs): what it keeps back is counted in `kept` by reason; `names` says where no
  // people file was read here. A people file named and not read refuses: nobody could tell what it would keep back.
  // `names`: a portal's own allow and deny, from the Hub's portal build alone; every other caller passes none.
  const show = showContextFor(dir, config, all.map((it) => it.object), names ?? {});
  if (show.problem) throw Object.assign(new Error(show.problem), { code: 'PEOPLE_FILE' });
  // The leave-off list refuses where things leave: in a public plane (its publish, and the bridge's pages and rows that read
  // this selection). A canon or a private library publishes nothing; its preview is the steward's own view, which draws
  // without a list, and its export reads the list itself (src/show.mjs exportShowContext).
  if (show.leaveOffProblem && planeRole(config) === 'public') throw Object.assign(new Error(show.leaveOffProblem), { code: 'LEAVE_OFF' });
  const kept = []; const candidates = [];
  // Names are read in every string of what goes out (lead A): the one 'what goes out' (LIB5 K2, publicRecordOf), with the
  // fields standard.site's settings name added (its documents and the pages carry them), without private fields.
  const stewards = stewardsFor(config, all);
  const goesOut = (it) => stripPrivateDeep(publicRecordOf(it.object, { schema: it.schema, publisher: config.publish?.claim_publisher, keep: configuredFields(it.schema, config.atproto?.standard_site), stewards }).view);
  for (const it of gated.passed) { const why = mayShow(it.object, show, goesOut(it)); if (why) kept.push({ slug: slugFromRef(it.ref), schema: it.schema, reason: why }); else candidates.push(it); }
  const shown = { kept, ...(show.line ? { names: show.line } : {}), ...(show.leaveOffLine ? { leave_off: show.leaveOffLine } : {}), ...(show.leaveOffNone !== undefined ? { leave_off_none: show.leaveOffNone } : {}) };
  // Outside a public plane the leave-off problem is not refused here: a caller whose output leaves (the Hub's portal build)
  // reads it and refuses there (LIB5 K1); a preview says it.
  const result = { candidates, rejected: [...unreviewed, ...gated.rejected], gated: Boolean(gate), withheld, ...extra, ...shown, ...(show.leaveOffProblem ? { leave_off_problem: show.leaveOffProblem } : {}) };
  // The finder goes with the selection for what is written from it (the two .well-known files, L3 point 7), and never
  // into a report: not enumerable.
  Object.defineProperty(result, 'finder', { value: show.finder ?? null, enumerable: false });
  return result;
}
