// packages/org-os-kms/src/atproto/publish.mjs — plan (pure) then apply. Validation all-or-nothing; application per-record.
import { createHash } from 'node:crypto';
import * as fw from '../framework.mjs';
import { rewriteRefs, resolverFrom } from '../refs.mjs';
import { otherAccountReason, slugFromRef } from '../manifest.mjs';
import { packPublishRules } from '../pack-publish.mjs';
import { visibilityFloor, scrubUnpublishedRefs } from '../visibility.mjs';
import { isClaim, claimFloor, claimSchemaReason, claimView, missingClaimMarks, CLAIM_RECORD_FIELDS, CLAIM_IDENTITY_MARKS } from '../claims.mjs';
import { stewardsFor } from '../stewards.mjs';

function stable(v) {
  if (Array.isArray(v)) return `[${v.map(stable).join(',')}]`;
  if (v && typeof v === 'object') return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${stable(v[k])}`).join(',')}}`;
  return JSON.stringify(v);
}
/** The fields a schema requires, its parents' included; [] for a schema that cannot be loaded. */
function requiredOf(schema) { try { return fw.flattenSchema(schema).required; } catch { return []; } }

export function contentHash(record) { return createHash('sha256').update(stable(record)).digest('hex'); }

/**
 * `shared` ({ [schema]: { doc, toRecord } }, from loadSharedLexicons) puts a schema in a shared lexicon: the record is
 * toRecord(object), validated against `doc`, and the collection is doc.id, not nsidFor(schema, authority). A toRecord
 * that returns null leaves the object canon-only. Core types are unchanged.
 */
export function planPublish({ items: given, all = given, manifest, did, authority, shared = {}, publishClaims = false, claimPublisher, stewards = stewardsFor({}, given), requireCaveat = false }) {
  // Fail closed, whoever called: a manifest of another account's records can plan nothing for this one.
  const other = otherAccountReason(manifest, did);
  if (other) return { ok: false, errors: [{ slug: null, errors: [other] }], create: [], update: [], delete: [], skip: [], orphans: [], withheld: [], dropped: {}, caveat_missing: 0, previous: manifest.objects };
  const claimConfig = { publish: { claims: publishClaims, claim_publisher: claimPublisher } };
  // Fail closed: whoever called, a public record's refs never name an object outside `given` (spec 6.3). `all` is the whole canon when known.
  const items = scrubUnpublishedRefs(given, all);
  const original = new Map(given.map((g) => [g.ref, g.object]));
  const lexicons = fw.generateAll({ authority });
  const resolve = resolverFrom(manifest);
  // `dropped` sums, over the records this plan writes or keeps, each field the floor left out as undeclared: names and counts, never values.
  // `caveat_missing` counts the records going out marked ok-with-caveat with no caveat written (F7 as changed 12 Dec): published, counted.
  const plan = { ok: true, errors: [], create: [], update: [], delete: [], skip: [], orphans: [], withheld: [], dropped: {}, caveat_missing: 0, previous: manifest.objects };
  const seen = new Set();
  for (const { schema, object, ref } of items) {
    const sharedEntry = shared[schema] ?? null;
    const collection = sharedEntry ? sharedEntry.doc.id : fw.nsidFor(schema, authority);
    const slug = slugFromRef(ref);
    // A type of a visibility-gated pack must declare both a floor and a field whitelist, or it is refused (fail closed);
    // when declared, the object is cut to the whitelist BEFORE toRecord, which would otherwise keep every non-private key.
    let source = rewriteRefs(object, resolve, schema);
    const rules = packPublishRules(schema);
    if (rules) {
      const missing = ['publish_requires', 'public_fields'].filter((k) => !rules[k]);
      if (missing.length) { plan.errors.push({ slug, errors: [`pack ${rules.pack} is visibility-gated: type ${schema} declares no ${missing.join(' and no ')}`] }); continue; }
      // Fail closed even when a caller skipped the op's filter or an instance gate said yes: the floor is checked again here.
      const floor = visibilityFloor(object, schema);
      if (!floor.ok) { plan.errors.push({ slug, errors: [floor.reason] }); continue; }
      source = Object.fromEntries(Object.entries(source).filter(([k]) => rules.public_fields.includes(k)));
    }
    // A claim (src/claims.mjs) is checked again here, fail closed, whatever called: publishClaims is off unless the caller says so.
    if (isClaim(object)) {
      // A schema that may not be claimed (its required fields can name a person) is withheld, not an error: the rest of the plan goes ahead.
      const bad = claimSchemaReason(schema);
      if (bad) { plan.withheld.push({ id: object.id, slug, type: schema, reason: `claim withheld: ${bad}` }); continue; }
      const cf = claimFloor(object, claimConfig, schema);
      if (!cf.ok) { plan.errors.push({ slug, errors: [cf.reason] }); continue; }
      // A shared lexicon is somebody else's schema. A claim put there without claim marks would read as the node's own record, so it is
      // withheld (fail closed, not an error: the rest of the plan is unaffected) until the lexicon carries the marks. Because it is not
      // `seen`, a copy published earlier is deleted below.
      if (sharedEntry) {
        const missing = missingClaimMarks(sharedEntry.doc);
        if (missing.length) { plan.withheld.push({ id: object.id, slug, type: schema, reason: `claim withheld: the shared lexicon ${sharedEntry.doc.id} has no claim marks (${missing.join(', ')}), so a claim there would read as the node's own record` }); continue; }
      }
      const marked = claimView(source, claimPublisher, schema);
      source = rules ? { ...source, ...Object.fromEntries(CLAIM_RECORD_FIELDS.filter((k) => marked[k] !== undefined).map((k) => [k, marked[k]])) } : marked;
    }
    // The floor keeps a field only when the schema declares it; a claim's marks and a gated pack's public_fields are the caller's own.
    const keep = [...(rules?.public_fields ?? []), ...(isClaim(object) ? CLAIM_RECORD_FIELDS : [])];
    const projection = fw.publicProjection(source, { schema, keep, stewards });
    // F9: a schema that requires a steward (source-system) never goes out without one: the entry is withheld, with the reason.
    if (projection.dropped.steward && requiredOf(schema).includes('steward')) { plan.withheld.push({ id: object.id, slug, type: schema, reason: 'withheld: its steward names no organisation that goes out and no role the library lists (publish.stewards)' }); continue; }
    // F7, the library's switch (publish.require_caveat): "ok with caveat" with no caveat written is withheld, with the reason.
    if (requireCaveat && projection.caveat_missing) { plan.withheld.push({ id: object.id, slug, type: schema, reason: 'withheld: marked ok-with-caveat with no caveat written (publish.require_caveat)' }); continue; }
    const record = sharedEntry ? sharedEntry.toRecord(source) : fw.toRecord(source, collection, { schema, keep, stewards });
    if (isClaim(object) && record !== null && sharedEntry) {
      const dropped = CLAIM_IDENTITY_MARKS.filter((k) => record[k] === undefined);
      if (dropped.length) { plan.withheld.push({ id: object.id, slug, type: schema, reason: `claim withheld: the shared lexicon ${sharedEntry.doc.id} maps a claim to a record without ${dropped.join(', ')}, so it would read as the node's own record` }); continue; }
    }
    if (record === null) continue; // no home in the shared lexicon: stays canon-only (and is deleted below if it was published)
    const v = fw.validateRecord(record, sharedEntry ? sharedEntry.doc : lexicons[collection]);
    if (!v.ok) {
      // A required field the scrub removed is named as such (never its value), so the author knows it was not forgotten.
      const was = original.get(ref);
      const removed = (e) => { const f = /^missing required field: (.+)$/.exec(e)?.[1]; return f && was && was[f] !== undefined && was[f] !== null && (object[f] === undefined || object[f] === null) ? `${e} (removed: matched a non-public object)` : e; };
      const errors = v.errors.map(removed);
      // A claim that does not validate is withheld on its own, with the reason, and the rest of the plan goes ahead: one node's claim
      // must never fail the whole publish. Because it is not `seen`, a copy published earlier is deleted below.
      if (isClaim(object)) { plan.withheld.push({ id: object.id, slug, type: schema, reason: `claim withheld: it does not validate (${errors.join('; ')})` }); continue; }
      plan.errors.push({ slug, errors }); continue;
    }
    const id = object.id; seen.add(id);
    if (!sharedEntry) for (const [field, why] of Object.entries(projection.dropped)) if (why === 'undeclared' || why === 'steward') plan.dropped[field] = (plan.dropped[field] ?? 0) + 1;
    if (projection.caveat_missing) plan.caveat_missing += 1;
    const hash = contentHash(record);
    const prev = manifest.objects[id];
    const op = { id, slug, type: schema, collection, rkey: id, record, hash };
    const prevCollection = prev ? (prev.collection ?? fw.nsidFor(prev.type, authority)) : null;
    if (!prev) plan.create.push(op);
    else if (prevCollection !== collection) {
      // The collection changed (a namespace swap): swapRecord names a record in the OLD collection, so it cannot be an update.
      // Create in the new collection; delete the old record. `moved` tells applyPublish the manifest now belongs to the new one.
      plan.create.push(op);
      plan.delete.push({ id, slug: prev.slug, type: prev.type, collection: prevCollection, rkey: prev.rkey, moved: true });
    }
    else if (prev.hash === hash) plan.skip.push(id); else plan.update.push({ ...op, swapRecord: prev.cid });
  }
  for (const [id, prev] of Object.entries(manifest.objects)) if (!seen.has(id)) plan.delete.push({ id, slug: prev.slug, type: prev.type, collection: prev.collection ?? fw.nsidFor(prev.type, authority), rkey: prev.rkey });
  // Stale copies an earlier run could not delete (manifest.orphans): retried every run, including after their object was withdrawn.
  // One whose collection+rkey now names a record this run writes or keeps is live again: it is dropped, never deleted.
  const live = new Set([...plan.create, ...plan.update].map((o) => `${o.collection}/${o.rkey}`));
  for (const id of plan.skip) { const m = manifest.objects[id]; if (m) live.add(`${m.collection ?? fw.nsidFor(m.type, authority)}/${m.rkey}`); }
  plan.orphans = (manifest.orphans ?? []).filter((o) => !live.has(`${o.collection}/${o.rkey}`));
  return plan.errors.length ? { ...plan, ok: false, create: [], update: [], delete: [], skip: [], orphans: [] } : plan;
}

export async function applyPublish(plan, { client, did, now = () => new Date().toISOString() }) {
  if (!plan.ok) throw new Error('applyPublish called with a failed plan');
  const manifest = { version: 1, did, objects: {} };
  for (const id of plan.skip) manifest.objects[id] = plan.previous[id];
  const out = { applied: { created: 0, updated: 0, deleted: 0 }, failures: [], manifest };
  const orphans = [];
  for (const [kind, ops] of [['created', plan.create], ['updated', plan.update]]) {
    for (const op of ops) {
      try {
        const { uri, cid } = await client.putRecord({ repo: did, collection: op.collection, rkey: op.rkey, record: op.record, swapRecord: op.swapRecord });
        manifest.objects[op.id] = { slug: op.slug, type: op.type, rkey: op.rkey, collection: op.collection, atUri: uri, cid, hash: op.hash, publishedAt: now() };
        out.applied[kind]++;
      } catch (e) { out.failures.push({ id: op.id, error: e.message }); if (kind === 'updated' || plan.previous[op.id]) manifest.objects[op.id] = plan.previous[op.id]; }
    }
  }
  for (const op of plan.delete) {
    // A moved record is deleted from its old collection only once its new copy exists.
    if (op.moved && out.failures.some((f) => f.id === op.id)) continue;
    try { await client.deleteRecord({ repo: did, collection: op.collection, rkey: op.rkey }); out.applied.deleted++; }
    catch (e) {
      // A moved record's NEW copy is already tracked; restoring the old entry would lose it. The stale copy is kept on
      // manifest.orphans and its delete is retried on every later run, so it is reported now and not forgotten.
      if (op.moved) { out.failures.push({ id: op.id, error: `the record was created in its new collection, but the old copy in ${op.collection} could not be deleted: ${e.message}` }); orphans.push({ id: op.id, collection: op.collection, rkey: op.rkey }); }
      else { out.failures.push({ id: op.id, error: e.message }); manifest.objects[op.id] = plan.previous[op.id]; }
    }
  }
  for (const o of plan.orphans ?? []) {
    try { await client.deleteRecord({ repo: did, collection: o.collection, rkey: o.rkey }); out.applied.orphansDeleted = (out.applied.orphansDeleted ?? 0) + 1; }
    catch (e) { out.failures.push({ id: o.id, error: `the stale copy in ${o.collection} could not be deleted (it will be retried): ${e.message}` }); orphans.push(o); }
  }
  if (orphans.length) manifest.orphans = orphans;
  return out;
}
