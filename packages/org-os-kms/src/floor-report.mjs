// packages/org-os-kms/src/floor-report.mjs — what the floor leaves out of the public files, for a library with no account.
// With an account the AT plan says it (planPublish, src/atproto/publish.mjs: `dropped`, `caveat_missing`, `withheld`), and
// the files follow the plan. With none there is no plan, so the same three are read here, from the projection the static
// files are written with. Field names and counts, never a value.
import * as fw from './framework.mjs';
import { publicProjectionOf } from './claims.mjs';
import { slugFromRef } from './manifest.mjs';

/** The fields a schema requires, its parents' included; [] for a schema that cannot be loaded. */
export function requiredOf(schema) { try { return fw.flattenSchema(schema).required; } catch { return []; } }

/** Why an entry does not go out at all, or null. F9: a schema that requires a steward never goes out without one. F7, the
 *  library's switch (publish.require_caveat): "ok with caveat" with no caveat written. The reason names no one. */
export function withheldReason(projection, schema, requireCaveat = false) {
  if (projection.dropped.steward && requiredOf(schema).includes('steward')) return 'withheld: its steward names no organisation that goes out and no role the library lists (publish.stewards)';
  if (requireCaveat && projection.caveat_missing) return 'withheld: marked ok-with-caveat with no caveat written (publish.require_caveat)';
  return null;
}

/** `items` are the entries about to be written. */
export function floorReport(items, { config = {}, stewards } = {}) {
  const report = { dropped: {}, caveat_missing: 0, withheld: [] };
  for (const { schema, object, ref } of items) {
    const projection = publicProjectionOf(object, { schema, publisher: config.publish?.claim_publisher, stewards });
    const reason = withheldReason(projection, schema, config.publish?.require_caveat === true);
    if (reason) { report.withheld.push({ id: object.id, slug: slugFromRef(ref), type: schema, reason }); continue; }
    for (const [field, why] of Object.entries(projection.dropped)) if (why === 'undeclared' || why === 'steward') report.dropped[field] = (report.dropped[field] ?? 0) + 1;
    if (projection.caveat_missing) report.caveat_missing += 1;
  }
  return report;
}
