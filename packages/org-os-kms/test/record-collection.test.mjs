// packages/org-os-kms/test/record-collection.test.mjs — where a published record is: its manifest entry's collection, else the one
// its own address names, else its type's under the library's name. An older engine wrote no collection, only the address, and the
// plan must not take such a record to sit under whatever name kms.yaml gives now. Invented entries and accounts; no network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planPublish, collectionOf } from '../src/atproto/publish.mjs';

const DID = 'did:plc:inventedlibrary000000000'; const FORMER = 'example.former.kb'; const AUTH = 'example.invented.kb';
const CID = 'bafyinventedhash0000000000000001'; const NOW = '2026-05-01T10:00:00.000Z';
const item = (slug) => ({ schema: 'resource', ref: `data/kb/resource.yaml#${slug}`, object: { title: `About ${slug}`, type: 'resource', public_use: 'ok', id: `id-${slug}`, url: `https://example.org/${slug}` } });
// as an older engine wrote it: no collection, no edition, the address alone says where the record is
const older = (slug, atUri = `at://${DID}/${FORMER}.resource/id-${slug}`) => ({ slug, type: 'resource', rkey: `id-${slug}`, atUri, cid: CID, hash: 'an older hash', publishedAt: '2026-01-02T03:04:05.000Z' });
const manifestOf = (...entries) => ({ version: 1, objects: Object.fromEntries(entries.map((e) => [e.rkey, e])) });

test('a record\'s collection: the entry\'s own, else its address\'s, else its type\'s under the name given', () => {
  assert.equal(collectionOf({ ...older('a'), collection: 'example.kept.kb.resource' }, AUTH), 'example.kept.kb.resource');
  assert.equal(collectionOf(older('a'), AUTH), `${FORMER}.resource`);
  assert.equal(collectionOf({ slug: 'a', type: 'resource', rkey: 'id-a' }, AUTH), `${AUTH}.resource`);
  for (const atUri of ['', 'not an address', `at://${DID}/id-a`, `at://${DID}//id-a`, `https://example.org/${FORMER}.resource/id-a`]) assert.equal(collectionOf(older('a', atUri), AUTH), undefined, atUri);
});

test('edition 2 under a new name moves a record known only by its address: as many created and deleted as moved, none taken down', () => {
  const p = planPublish({ items: [item('a'), item('b')], manifest: manifestOf(older('a'), older('b')), did: DID, authority: AUTH, edition: 2, now: NOW });
  assert.equal(p.ok, true, JSON.stringify(p.errors));
  assert.deepEqual(p.create.map((op) => op.collection), [`${AUTH}.resource`, `${AUTH}.resource`]);
  assert.deepEqual(p.delete.map((d) => [d.collection, d.rkey, d.moved, d.reason]), [[`${FORMER}.resource`, 'id-a', true, undefined], [`${FORMER}.resource`, 'id-b', true, undefined]]);
  assert.equal(p.update.length, 0);
});

test('edition 2 under the name the records already have is still refused: one name cannot hold both editions', () => {
  const p = planPublish({ items: [item('a')], manifest: manifestOf(older('a')), did: DID, authority: FORMER, edition: 2, now: NOW });
  assert.equal(p.ok, false); assert.equal(p.refused, 'edition'); assert.match(p.errors[0].errors[0], new RegExp(`under ${FORMER.replaceAll('.', '\\.')}, in the types' other edition`));
});

test('edition 1 under a changed name deletes from the OLD collection, both what moves and what is gone', () => {
  const p = planPublish({ items: [item('a')], manifest: manifestOf(older('a'), older('gone')), did: DID, authority: AUTH, edition: 1 });
  assert.equal(p.ok, true, JSON.stringify(p.errors));
  assert.deepEqual(p.create.map((op) => [op.collection, op.rkey]), [[`${AUTH}.resource`, 'id-a']]);
  assert.deepEqual(p.delete.map((d) => [d.collection, d.rkey, Boolean(d.moved)]), [[`${FORMER}.resource`, 'id-a', true], [`${FORMER}.resource`, 'id-gone', false]]);
  assert.equal(p.update.length, 0, 'never an update of a record that is not in the collection it would be swapped in');
});

test('edition 1 under the same name, a record known only by its address: an update in place, as before', () => {
  const p = planPublish({ items: [item('a')], manifest: manifestOf(older('a')), did: DID, authority: FORMER, edition: 1 });
  assert.equal(p.ok, true, JSON.stringify(p.errors));
  assert.deepEqual([p.create.length, p.delete.length], [0, 0]); assert.deepEqual(p.update.map((op) => [op.collection, op.swapRecord]), [[`${FORMER}.resource`, CID]]);
});

test('an address that names no collection refuses the whole plan by the entry\'s name: nothing is moved or taken down on a guess', () => {
  for (const edition of [1, 2]) {
    const p = planPublish({ items: [item('a')], manifest: manifestOf(older('a'), older('b', 'not an address')), did: DID, authority: AUTH, edition, now: NOW });
    assert.equal(p.ok, false, `edition ${edition}`); assert.equal(p.refused, 'manifest');
    assert.match(p.errors[0].errors[0], /\bb\b/); assert.match(p.errors[0].errors[0], /Nothing was published/);
    assert.deepEqual([p.create.length, p.update.length, p.delete.length], [0, 0, 0]);
  }
});
