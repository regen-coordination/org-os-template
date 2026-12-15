// packages/org-os-kms/src/atproto/publish.mjs — plan (pure) then apply. Validation all-or-nothing; application per-record.
import { createHash } from 'node:crypto';
import * as fw from '../framework.mjs';
import { addressRefs, resolverOfPlan, rewriteRefs, resolverFrom } from '../refs.mjs';
import { otherAccountReason, slugFromRef } from '../manifest.mjs';
import { packPublishRules } from '../pack-publish.mjs';
import { visibilityFloor, scrubUnpublishedRefs } from '../visibility.mjs';
import { isClaim, claimFloor, claimSchemaReason, claimView, missingClaimMarks, CLAIM_RECORD_FIELDS, CLAIM_IDENTITY_MARKS } from '../claims.mjs';
import { stewardsFor } from '../stewards.mjs';
import { withheldReason } from '../floor-report.mjs';

/** Edition 2 is published without this type (eleven, not twelve): a record of it would be of a shape nobody can look up. The floors
 *  before the plan keep most of them home; this holds whatever a library's settings say. */
const NOT_IN_EDITION_2 = 'public-use-boundary';
const BOUNDARY_REASON = 'withheld: the type of a public-use boundary is not published in the second edition, so none goes out';

function stable(v) {
  if (Array.isArray(v)) return `[${v.map(stable).join(',')}]`;
  if (v && typeof v === 'object') return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${stable(v[k])}`).join(',')}}`;
  return JSON.stringify(v);
}

export function contentHash(record) { return createHash('sha256').update(stable(record)).digest('hex'); }

/** Where a published record is: the collection its manifest entry names, else the one its own address names (an older engine wrote
 *  the address alone), else its type's under `authority`. Undefined when the entry has an address that names no collection: the plan
 *  refuses that, and never guesses. */
export function collectionOf(entry, authority) {
  if (entry.collection) return entry.collection;
  if (entry.atUri !== undefined && entry.atUri !== null) return /^at:\/\/[^/\s]+\/([A-Za-z][A-Za-z0-9-]*(?:\.[A-Za-z0-9-]+)+)\/[^/\s]+$/.exec(String(entry.atUri))?.[1];
  return fw.nsidFor(entry.type, authority);
}

/**
 * `shared` ({ [schema]: { doc, toRecord } }, from loadSharedLexicons) puts a schema in a shared lexicon: the record is
 * toRecord(object), validated against `doc`, and the collection is doc.id, not nsidFor(schema, authority). A toRecord
 * that returns null leaves the object canon-only. Core types are unchanged.
 *
 * `edition` is the types' edition the library asks for (kms.yaml atproto.edition; absent = 1, and nothing changes). Edition 2
 * also takes `now`, the moment an entry going out for the first time is created; `hashes` (address → hash, cursors.mjs);
 * `documents` (id → its standard.site document's address); and `originals`, the entries before any scrub, to count lost links against.
 */
export function planPublish(options) {
  const { items, manifest, did, authority, shared = {}, edition = 1, now = new Date().toISOString() } = options;
  const refuse = (reason, refused) => ({ ok: false, refused, errors: [{ slug: null, errors: [reason] }], create: [], update: [], delete: [], skip: [], orphans: [], withheld: [], dropped: {}, caveat_missing: 0, previous: manifest.objects });
  // Fail closed, whoever called: a manifest of another account's records can plan nothing for this one.
  const other = otherAccountReason(manifest, did);
  if (other) return refuse(other, 'other-account-record');
  // A record whose address names no collection: where it is can't be told, so nothing is planned (no move, no deletion on a guess).
  const unread = Object.values(manifest.objects ?? {}).filter((m) => collectionOf(m, authority) === undefined).map((m) => m.slug ?? m.rkey);
  if (unread.length) return refuse(`the record of what is published (data/kms-published.json) has ${unread.length === 1 ? 'an entry' : `${unread.length} entries`} whose address names no collection (${unread.join(', ')}), so where ${unread.length === 1 ? 'it is' : 'they are'} on the account can't be told. Nothing was published. Write each one's collection into its entry, or its whole at:// address.`, 'manifest');
  if (!fw.EDITIONS.includes(edition)) return refuse(`kms.yaml atproto.edition is neither ${fw.EDITIONS.join(' nor ')}. Nothing was published.`, 'edition');
  if (otherEdition(manifest, { authority, shared, edition })) return refuse(`this library's notes are already on its account under ${authority}, in the types' other edition, and one name can't hold both. Nothing was published. Give the second edition a name of its own (atproto.nsid_authority), or put atproto.edition back.`, 'edition');
  if (edition === 1) return planOnce(options).plan;
  // A link is an address only where its entry goes out, and what goes out is known once every entry has been judged: twice, then.
  const addressOf = ({ schema, object }) => `at://${did}/${shared[schema] ? shared[schema].doc.id : fw.nsidFor(schema, authority)}/${object.id}`;
  const first = planOnce({ ...options, now, resolve: resolverOfPlan(items, addressOf) });
  if (!first.plan.ok) return first.plan;
  return planOnce({ ...options, now, resolve: resolverOfPlan(items.filter((it) => first.out.has(it.object.id)), addressOf) }).plan;
}

/** Whether this library has records under these names in the other edition (a manifest entry that says none is the first). */
function otherEdition(manifest, { authority, shared, edition }) {
  const others = new Set(Object.values(shared).map((e) => e.doc.id));
  return Object.values(manifest.objects).some((m) => { const c = collectionOf(m, authority); return c.startsWith(`${authority}.`) && !others.has(c) && (m.edition ?? 1) !== edition; });
}

const isDatetime = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T.*Z$/.test(v) && !Number.isNaN(Date.parse(v));

/** One pass over the entries: `{ plan, out }`, `out` the ids that go out. */
function planOnce({ items: given, all = given, manifest, did, authority, shared = {}, publishClaims = false, claimPublisher, stewards = stewardsFor({}, given), requireCaveat = false, edition = 1, now, resolve: resolveLink, hashes, documents, originals = given }) {
  const claimConfig = { publish: { claims: publishClaims, claim_publisher: claimPublisher } };
  // Fail closed: whoever called, a public record's refs never name an object outside `given` (spec 6.3). `all` is the whole canon when known.
  const items = scrubUnpublishedRefs(given, all);
  const second = edition === 2;
  const original = new Map((second ? originals : given).map((g) => [g.ref, g.object]));
  const lexicons = fw.generateAll({ authority, edition });
  const resolve = resolverFrom(manifest);
  // `dropped` sums, over the records this plan writes or keeps, each field the floor left out as undeclared: names and counts, never values.
  // `caveat_missing` counts the records going out marked ok-with-caveat with no caveat written (F7 as changed 12 Dec): published, counted.
  const plan = { ok: true, errors: [], create: [], update: [], delete: [], skip: [], orphans: [], withheld: [], dropped: {}, caveat_missing: 0, previous: manifest.objects,
    // Edition 2, the same way: `dropped_links`, by field, the links that named nothing going out; `without_hash`, the origins and the
    // copies whose hash nobody here has read (an origin goes out as an address alone, a copy's address does not go out).
    ...(second ? { dropped_links: {}, without_hash: {} } : {}) };
  const seen = new Set();
  for (const { schema, object, ref } of items) {
    const sharedEntry = shared[schema] ?? null;
    const collection = sharedEntry ? sharedEntry.doc.id : fw.nsidFor(schema, authority);
    const slug = slugFromRef(ref);
    if (second && schema === NOT_IN_EDITION_2) { plan.withheld.push({ id: object.id, slug, type: schema, reason: BOUNDARY_REASON }); continue; }
    // A type of a visibility-gated pack must declare both a floor and a field whitelist, or it is refused (fail closed);
    // when declared, the object is cut to the whitelist BEFORE toRecord, which would otherwise keep every non-private key.
    const linked = second && !sharedEntry ? addressRefs(object, resolveLink, schema, original.get(ref)) : null;
    let source = linked ? linked.object : rewriteRefs(object, resolve, schema);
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
    // F9 and F7's switch: an entry that does not go out at all, with the reason (src/floor-report.mjs).
    const out = withheldReason(projection, schema, requireCaveat);
    if (out) { plan.withheld.push({ id: object.id, slug, type: schema, reason: out }); continue; }
    const prev = manifest.objects[object.id];
    // When this entry was first published: kept in the manifest, and never changed after (P1). One published before that was kept has
    // the moment the manifest does hold. No file says it, and the one type with no header has none.
    const stamped = linked && 'createdAt' in (lexicons[collection]?.defs.main.record.properties ?? {});
    const createdAt = !stamped ? undefined : prev?.createdAt ?? (isDatetime(prev?.publishedAt) ? prev.publishedAt : now);
    const record = sharedEntry ? sharedEntry.toRecord(source) : fw.toRecord(source, collection, { schema, keep, stewards, edition,
      ...(linked ? { record: { createdAt, hashes, ends: linked.ends, ...(stamped ? { document: documents?.get(object.id) } : {}) } } : {}) });
    if (isClaim(object) && record !== null && sharedEntry) {
      const dropped = CLAIM_IDENTITY_MARKS.filter((k) => record[k] === undefined);
      if (dropped.length) { plan.withheld.push({ id: object.id, slug, type: schema, reason: `claim withheld: the shared lexicon ${sharedEntry.doc.id} maps a claim to a record without ${dropped.join(', ')}, so it would read as the node's own record` }); continue; }
    }
    if (record === null) continue; // no home in the shared lexicon: stays canon-only (and is deleted below if it was published)
    const v = fw.validateRecord(record, sharedEntry ? sharedEntry.doc : lexicons[collection], { formats: !sharedEntry });
    if (!v.ok) {
      // A required field the scrub removed is named as such (never its value), so the author knows it was not forgotten.
      const was = original.get(ref);
      const fileField = (name) => (linked && was ? Object.keys(was).find((k) => fw.nameOf(schema, k) === name) : name);
      const removed = (e) => { const f = fileField(/^missing required field: (.+)$/.exec(e)?.[1]); return f && was && was[f] !== undefined && was[f] !== null && (object[f] === undefined || object[f] === null) ? `${e} (removed: matched a non-public object)` : e; };
      const errors = v.errors.map(removed);
      // A claim that does not validate is withheld on its own, with the reason, and the rest of the plan goes ahead: one node's claim
      // must never fail the whole publish. Because it is not `seen`, a copy published earlier is deleted below.
      if (isClaim(object)) { plan.withheld.push({ id: object.id, slug, type: schema, reason: `claim withheld: it does not validate (${errors.join('; ')})` }); continue; }
      plan.errors.push({ slug, errors }); continue;
    }
    const id = object.id; seen.add(id);
    if (!sharedEntry) for (const [field, why] of Object.entries(projection.dropped)) if (why === 'undeclared' || why === 'steward') plan.dropped[field] = (plan.dropped[field] ?? 0) + 1;
    if (projection.caveat_missing) plan.caveat_missing += 1;
    if (linked) {
      for (const [field, n] of Object.entries(linked.dropped)) plan.dropped_links[field] = (plan.dropped_links[field] ?? 0) + n;
      for (const [field, to] of [['sourceUri', 'source'], ['viaUri', 'via']]) if (String(projection.view[field] ?? '').startsWith('at://') && !record[to]) plan.without_hash[field] = (plan.without_hash[field] ?? 0) + 1;
    }
    const hash = contentHash(record);
    const op = { id, slug, type: schema, collection, rkey: id, record, hash, ...(linked ? { edition, ...(createdAt ? { createdAt } : {}) } : {}) };
    const prevCollection = prev ? collectionOf(prev, authority) : null;
    if (!prev) plan.create.push(op);
    else if (prevCollection !== collection) {
      // The collection changed (a namespace swap): swapRecord names a record in the OLD collection, so it cannot be an update.
      // Create in the new collection; delete the old record. `moved` tells applyPublish the manifest now belongs to the new one.
      plan.create.push(op);
      plan.delete.push({ id, slug: prev.slug, type: prev.type, collection: prevCollection, rkey: prev.rkey, moved: true });
    }
    else if (prev.hash === hash) plan.skip.push(id); else plan.update.push({ ...op, swapRecord: prev.cid });
  }
  // Edition 2 also says why a published record is taken down, where the plan knows: it withheld the entry, or the type is not in that edition
  // (an earlier floor may have kept the entry from the plan, so the manifest's word for its type is what is asked).
  const kept = new Map(plan.withheld.map((w) => [w.id, w.reason]));
  const whyDown = (id, prev) => (second ? kept.get(id) ?? (prev.type === NOT_IN_EDITION_2 ? BOUNDARY_REASON : undefined) : undefined);
  for (const [id, prev] of Object.entries(manifest.objects)) if (!seen.has(id)) { const reason = whyDown(id, prev); plan.delete.push({ id, slug: prev.slug, type: prev.type, collection: collectionOf(prev, authority), rkey: prev.rkey, ...(reason ? { reason } : {}) }); }
  // Stale copies an earlier run could not delete (manifest.orphans): retried every run, including after their object was withdrawn.
  // One whose collection+rkey now names a record this run writes or keeps is live again: it is dropped, never deleted.
  const live = new Set([...plan.create, ...plan.update].map((o) => `${o.collection}/${o.rkey}`));
  for (const id of plan.skip) { const m = manifest.objects[id]; if (m) live.add(`${collectionOf(m, authority)}/${m.rkey}`); }
  plan.orphans = (manifest.orphans ?? []).filter((o) => !live.has(`${o.collection}/${o.rkey}`));
  return { plan: plan.errors.length ? { ...plan, ok: false, create: [], update: [], delete: [], skip: [], orphans: [] } : plan, out: seen };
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
        manifest.objects[op.id] = { slug: op.slug, type: op.type, rkey: op.rkey, collection: op.collection, atUri: uri, cid, hash: op.hash, publishedAt: now(), ...(op.createdAt ? { createdAt: op.createdAt } : {}), ...(op.edition ? { edition: op.edition } : {}) };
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
