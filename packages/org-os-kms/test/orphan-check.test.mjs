// packages/org-os-kms/test/orphan-check.test.mjs
// The orphan check (src/atproto/publish.mjs, planOnce: the loop over plan.skip that marks a kept record's address as live).
// A stale copy an earlier run could not delete (manifest.orphans) is retried every run, unless its collection+rkey now names
// a record this run keeps. The F8 tests reach the records a run writes (create, update); these reach the one it keeps unchanged
// (skip), which no test caught by mutation before (noted on release/fixes-1, 15 Dec 2026). Invented entries only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planPublish, applyPublish } from '../src/atproto/publish.mjs';

const AUTH = 'org.example.kb'; const DID = 'did:plc:example0000000000000001';
const RES = `${AUTH}.resource`; const ELSEWHERE = 'net.example.old.resource';
const item = (slug) => ({ schema: 'resource', ref: `data/kb/resource.yaml#${slug}`, object: { title: `Example ${slug}`, type: 'resource', public_use: 'ok-with-caveat', id: `id-${slug}`, grc20Id: `g-${slug}`, url: `https://example.org/${slug}` } });
const plan = (items, manifest) => planPublish({ items, manifest, did: DID, authority: AUTH });

/** A manifest that says `slug` is published, unchanged, at RES (its hash is the one this run computes, so the plan keeps it). */
function kept(slug, { address = 'collection' } = {}) {
  const first = plan([item(slug)], { version: 1, objects: {} });
  assert.equal(first.ok, true, JSON.stringify(first.errors));
  const op = first.create[0];
  const where = address === 'collection' ? { collection: RES } : {}; // 'address': an older engine wrote the address alone
  return { [op.id]: { slug, type: 'resource', rkey: op.rkey, ...where, atUri: `at://${DID}/${RES}/${op.rkey}`, cid: `cid-${slug}`, hash: op.hash, publishedAt: '2026-01-01T00:00:00.000Z' } };
}

test('orphan check: a stale entry naming a record this run keeps unchanged is dropped, never deleted', () => {
  const p = plan([item('a')], { version: 1, objects: kept('a'), orphans: [{ id: 'id-a', collection: RES, rkey: 'id-a' }] });
  assert.equal(p.ok, true, JSON.stringify(p.errors));
  assert.deepEqual(p.skip, ['id-a'], 'the record is kept as it is');
  assert.deepEqual(p.orphans, [], 'its own address is live: the stale entry must not delete it');
});

test('orphan check: a kept record known only by its address (an older engine\'s entry) is live at that address', () => {
  const p = plan([item('a')], { version: 1, objects: kept('a', { address: 'address' }), orphans: [{ id: 'id-a', collection: RES, rkey: 'id-a' }] });
  assert.equal(p.ok, true, JSON.stringify(p.errors));
  assert.deepEqual(p.skip, ['id-a']);
  assert.deepEqual(p.orphans, []);
});

test('orphan check: only the kept address is spared; a stale copy anywhere else is still retried', () => {
  const orphans = [
    { id: 'id-a', collection: RES, rkey: 'id-a' }, // the kept record itself
    { id: 'id-a', collection: ELSEWHERE, rkey: 'id-a' }, // the same entry's old copy in another collection
    { id: 'id-z', collection: RES, rkey: 'id-z' }, // a withdrawn object's stale copy
  ];
  const p = plan([item('a')], { version: 1, objects: kept('a'), orphans });
  assert.equal(p.ok, true, JSON.stringify(p.errors));
  assert.deepEqual(p.skip, ['id-a']);
  assert.deepEqual(p.orphans, orphans.slice(1));
});

test('orphan check, applied: a run that keeps a record deletes no record at its address', async () => {
  const calls = [];
  const client = {
    async putRecord(op) { calls.push(['put', op.collection, op.rkey]); return { uri: `at://${DID}/${op.collection}/${op.rkey}`, cid: 'cid' }; },
    async deleteRecord(op) { calls.push(['del', op.collection, op.rkey]); },
  };
  const manifest = { version: 1, objects: kept('a'), orphans: [{ id: 'id-a', collection: RES, rkey: 'id-a' }, { id: 'id-a', collection: ELSEWHERE, rkey: 'id-a' }] };
  const out = await applyPublish(plan([item('a')], manifest), { client, did: DID });
  assert.deepEqual(calls, [['del', ELSEWHERE, 'id-a']], 'only the old copy elsewhere is deleted; the live record is not touched');
  assert.equal(out.failures.length, 0);
  assert.equal(out.manifest.objects['id-a'].cid, 'cid-a', 'the kept record is still tracked');
  assert.equal(out.manifest.orphans, undefined);
});
