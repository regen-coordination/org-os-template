// packages/org-os-kms/test/edition-2-documents.test.mjs — an entry and its standard.site document under the types' second edition
// (AT 4a, P7): the entry names its document by address, the document names no entry. Invented entries; no network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import yaml from 'js-yaml';
import { OPS } from '../src/ops.mjs';
import { DOCUMENT, documentAddresses, tidFor, toDocument } from '../src/atproto/standard-site.mjs';

import { SOLO_PLANE } from './planes/helpers.mjs';
const AUTH = 'example.invented.kb'; const DID = 'did:plc:inventedlibrary000000000'; const ENTRY = `${AUTH}.encyclopediaEntry`;
const env = { ATPROTO_APP_PASSWORD: 'pw' };
const entry = (extra = {}) => ({ title: 'Seed keeping', type: 'encyclopedia-entry', page_type: 'concept', public_use: 'ok-with-caveat', caveat: 'Read once.', summary: 'How seed is kept.', maturity: 'reviewed', last_reviewed: '2026-01-10', ...extra });
function library({ entries = { a: entry({ id: 'id-a' }) }, site = {}, edition = 2 } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'kms-edition-2-docs-')); mkdirSync(join(dir, 'data', 'kb'), { recursive: true });
  const write = (file, doc) => writeFileSync(join(dir, file), yaml.dump(doc));
  const settings = (more = {}, publish = {}) => write('kms.yaml', { instance: 't', adapter: 'repo-data', target: '.', planes: SOLO_PLANE, publish: { static: false, base_url: 'https://library.example', ...publish },
    atproto: { did: DID, handle: 'library.example', pds: 'https://pds.example', nsid_authority: AUTH, edition, standard_site: { enabled: true, title: 'An invented library', url: 'https://library.example', paths: { default: '/kb/{slug}' }, ...site, ...more } } });
  write('data/kb/encyclopedia-entry.yaml', { entries }); settings();
  const log = [];
  let n = 0; const deps = { env, now: () => '2026-05-01T10:00:00.000Z', createClient: () => ({ async login() { return { did: DID }; }, async putRecord(op) { log.push(op); return { uri: `at://${DID}/${op.collection}/${op.rkey}`, cid: `bafyinventedhash${String(++n).padStart(16, '0')}` }; }, async deleteRecord(op) { log.push({ ...op, gone: true }); } }) };
  const publish = async () => { log.length = 0; const res = await OPS.publish.run({ dir, flags: { apply: true }, deps }); return { res, log: [...log], manifest: JSON.parse(readFileSync(join(dir, 'data', 'kms-published.json'), 'utf8')) }; };
  return { dir, publish, settings, entries: (e) => write('data/kb/encyclopedia-entry.yaml', { entries: e }) };
}
const put = (log, collection) => log.filter((op) => op.collection === collection && !op.gone);

test('P7: the first publish: the entry’s record holds its document’s address, with no hash, and the document says nothing of the entry', async () => {
  const { publish } = library(); const { res, log, manifest } = await publish();
  assert.equal(res.ok, true, JSON.stringify(res.report));
  const [e] = put(log, ENTRY); const [d] = put(log, DOCUMENT);
  assert.equal(e.record.document, `at://${DID}/${DOCUMENT}/${tidFor('id-a')}`); assert.equal(d.rkey, tidFor('id-a'), 'the address is worked out before the document is written, and it is written there');
  assert.equal('content' in d.record, false); assert.ok(!JSON.stringify(d.record).includes(ENTRY)); assert.equal('entryCid' in manifest.standardSite.documents['id-a'], false);
});

test('P7: a document rewritten on its own leaves its entry as it was', async () => {
  const lib = library(); await lib.publish(); lib.settings({ paths: { default: '/notes/{slug}' } });
  const { res, log } = await lib.publish();
  assert.equal(put(log, DOCUMENT).length, 1); assert.equal(put(log, ENTRY).length, 0); assert.equal(res.report.atproto.skipped, 1); assert.equal(res.report.atproto.updated, 0);
  const third = await lib.publish(); assert.equal(third.log.length, 0, 'and then nothing changes');
});

test('P7: an entry whose change the document does not show is rewritten alone', async () => {
  const lib = library(); await lib.publish(); lib.entries({ a: entry({ id: 'id-a', caveat: 'Read twice.' }) });
  const { log, res } = await lib.publish(); assert.equal(put(log, ENTRY).length, 1); assert.equal(put(log, DOCUMENT).length, 0); assert.equal(res.report.standard_site.skipped, 1);
});

test('P7: an entry with no document names none; where the setting is taken out, the documents stay and are still named', async () => {
  const two = { a: entry({ id: 'id-a' }), b: entry({ id: 'id-b', title: 'Seed sorting' }) };
  const lib = library({ entries: two }); await lib.publish(); lib.settings({ enabled: false });
  const off = await lib.publish(); assert.equal(off.log.length, 0, 'the setting taken out leaves the documents there, and the entries still name them');
  const none = library({ site: { enabled: false } }); const first = await none.publish(); assert.equal('document' in put(first.log, ENTRY)[0].record, false);
});

test('P7: an entry whose document is withdrawn stops naming it in the same run', async () => {
  const lib = library(); const first = await lib.publish(); assert.ok(put(first.log, ENTRY)[0].record.document);
  // the library now marks what nobody reviewed, and a document has no place for the mark
  lib.settings({}, { unreviewed: 'marked' }); lib.entries({ a: entry({ id: 'id-a', public_use: 'source-linked-unreviewed' }) });
  const { res, log, manifest } = await lib.publish(); assert.equal(res.ok, true, JSON.stringify(res.report));
  assert.deepEqual(log.filter((op) => op.gone).map((op) => [op.collection, op.rkey]), [[DOCUMENT, tidFor('id-a')]]);
  const [e] = put(log, ENTRY); assert.equal(e.record.publicUse, 'source-linked-unreviewed'); assert.equal('document' in e.record, false); assert.deepEqual(manifest.standardSite.documents, {});
});

test('documentAddresses: what is planned, else what is there', () => {
  const manifest = { standardSite: { documents: { a: { rkey: 'ka' }, b: { rkey: 'kb' } } } }; const at = (k) => `at://${DID}/${DOCUMENT}/${k}`;
  assert.deepEqual([...documentAddresses({ ok: true, skip: ['a'], create: [{ id: 'c', rkey: 'kc' }], update: [] }, manifest, DID)], [['a', at('ka')], ['c', at('kc')]]);
  for (const plan of [null, { ok: false, skip: [], create: [], update: [] }]) assert.deepEqual([...documentAddresses(plan, manifest, DID)], [['a', at('ka')], ['b', at('kb')]]);
  assert.deepEqual([...documentAddresses(null, { objects: {} }, DID)], []);
});

test('edition 1’s document points at its entry as it did, and its entry names no document', async () => {
  const { log } = await library({ edition: 1 }).publish();
  assert.equal(put(log, DOCUMENT)[0].record.content.$type, `${AUTH}.entryRef`); assert.match(put(log, DOCUMENT)[0].record.content.entry.cid, /^bafy/); assert.equal('document' in put(log, ENTRY)[0].record, false);
  const { record } = toDocument({ schema: 'encyclopedia-entry', ref: 'x#a', object: entry({ id: 'id-a' }) }, { did: DID, authority: AUTH, publicationUri: 'at://x/y/z' }); assert.ok(record.content);
});
