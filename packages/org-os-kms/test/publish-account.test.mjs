// packages/org-os-kms/test/publish-account.test.mjs
// The publish record (data/kms-published.json) names the account its records are on. A library whose account changed is refused,
// in a sentence, before anything is planned, minted, written or sent: skipping its unchanged notes would leave the new account
// without them and say nothing. Every test works in a fresh temp directory; no network, no git.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import yaml from 'js-yaml';
import { OPS } from '../src/ops.mjs';
import { runLifecycle } from '../src/executor.mjs';
import { initInstance } from '../src/framework.mjs';
import { otherAccountReason, accountsOf } from '../src/manifest.mjs';
import { planPublish, applyPublish } from '../src/atproto/publish.mjs';

import { SOLO_PLANE } from './planes/helpers.mjs';
const OLD = 'did:plc:old'; const NEW = 'did:plc:new';
const AUTH = 'org.example.kb'; const RES = `${AUTH}.resource`;
const env = { ATPROTO_APP_PASSWORD: 'pw' };
const RECORD = 'data/kms-published.json';

function instance(did, kb = { a: { title: 'A', type: 'resource', public_use: 'ok-with-caveat', maturity: 'reviewed' }, b: { title: 'B', type: 'resource', public_use: 'ok-with-caveat', maturity: 'reviewed' } }) {
  const dir = mkdtempSync(join(tmpdir(), 'kms-account-'));
  initInstance({ dir, name: 'probe', adapter: 'repo-data', target: '.' });
  mkdirSync(join(dir, 'data', 'kb'), { recursive: true });
  writeFileSync(join(dir, 'data/kb/resource.yaml'), yaml.dump({ entries: kb }));
  account(dir, did);
  return dir;
}
function account(dir, did, more = {}) {
  const p = join(dir, 'kms.yaml');
  const was = existsSync(p) ? yaml.load(readFileSync(p, 'utf8')) : {};
  writeFileSync(p, yaml.dump({ ...was, instance: 't', adapter: 'repo-data', target: '.', planes: SOLO_PLANE, publish: { base_url: 'https://t.example', ...more },
    atproto: { did, handle: 'kc.test', pds: 'https://pds.test', nsid_authority: AUTH } }));
}
function client(did, log = []) {
  return () => ({
    async login() { log.push('login'); return { did }; },
    async putRecord(op) { log.push(['put', op.repo, op.rkey]); return { uri: `at://${op.repo}/${op.collection}/${op.rkey}`, cid: 'cid' }; },
    async deleteRecord(op) { log.push(['del', op.repo, op.rkey]); },
  });
}
const publish = (dir, did, log, flags = { apply: true }, e = env) => OPS.publish.run({ dir, flags, deps: { createClient: client(did, log), env: e } });
const record = (dir) => JSON.parse(readFileSync(join(dir, RECORD), 'utf8'));
const all = (dir) => ['data/kb/resource.yaml', RECORD].map((f) => readFileSync(join(dir, f), 'utf8'));

test('an apply writes the account it wrote to', async () => {
  const dir = instance(OLD);
  assert.equal((await publish(dir, OLD)).ok, true);
  assert.equal(record(dir).did, OLD);
});

test('a second apply to the same account is not refused, and keeps it', async () => {
  const dir = instance(OLD); await publish(dir, OLD);
  const res = await publish(dir, OLD);
  assert.equal(res.ok, true); assert.equal(res.report.atproto.skipped, 2); assert.equal(record(dir).did, OLD);
});

test('the account changed: refused, saying both accounts and what to do; nothing is minted, written or sent', async () => {
  const dir = instance(OLD); await publish(dir, OLD);
  const kb = yaml.load(readFileSync(join(dir, 'data/kb/resource.yaml'), 'utf8'));
  kb.entries.c = { title: 'C', type: 'resource', public_use: 'ok-with-caveat', maturity: 'reviewed' };
  writeFileSync(join(dir, 'data/kb/resource.yaml'), yaml.dump(kb));
  account(dir, NEW);
  const before = all(dir); const page = readFileSync(join(dir, 'public/api/resource.json'), 'utf8');
  const log = [];
  const res = await publish(dir, NEW, log);
  assert.equal(res.ok, false); assert.equal(res.report.refused, 'other-account-record');
  assert.match(res.report.reason, /did:plc:old/); assert.match(res.report.reason, /did:plc:new/);
  assert.match(res.report.reason, /Nothing was published/);
  assert.match(res.report.reason, /data\/kms-published\.did-plc-old\.json/);
  assert.deepEqual(log, []);
  assert.deepEqual(all(dir), before, 'no id minted, the record as it was');
  assert.equal(readFileSync(join(dir, 'public/api/resource.json'), 'utf8'), page, 'the public files as they were');
});

test('a dry run, and a run with no password, are refused the same', async () => {
  const dir = instance(OLD); await publish(dir, OLD); account(dir, NEW);
  for (const [flags, e] of [[{ dry: true }, env], [{}, {}], [{ apply: true }, {}]]) {
    const res = await publish(dir, NEW, [], flags, e);
    assert.equal(res.report.refused, 'other-account-record', JSON.stringify([flags, e])); assert.equal(res.ok, false);
    assert.equal(res.report.dry, flags.dry === true);
  }
});

test('a record from before it named its account is read as the account in its own addresses', async () => {
  const dir = instance(OLD); await publish(dir, OLD);
  const { did, ...older } = record(dir); assert.equal(did, OLD);
  writeFileSync(join(dir, RECORD), JSON.stringify(older));
  assert.equal((await publish(dir, OLD)).ok, true, 'the same account goes on');
  assert.equal(record(dir).did, OLD, 'and now says it');
  writeFileSync(join(dir, RECORD), JSON.stringify(older)); account(dir, NEW);
  assert.equal((await publish(dir, NEW)).report.refused, 'other-account-record');
});

test('what the defect leaves behind, a record whose notes are on two accounts, is refused for either', async () => {
  const object = (did, id) => ({ slug: id, type: 'resource', rkey: id, collection: RES, atUri: `at://${did}/${RES}/${id}`, cid: 'c', hash: 'h' });
  for (const did of [OLD, NEW]) {
    const dir = instance(did);
    writeFileSync(join(dir, RECORD), JSON.stringify({ version: 1, objects: { x: object(OLD, 'x'), y: object(NEW, 'y') } }));
    const res = await publish(dir, did, []);
    assert.equal(res.report.refused, 'other-account-record');
    assert.match(res.report.reason, /did:plc:old/); assert.match(res.report.reason, /did:plc:new/);
  }
});

test('an apply on which nothing was written does not tie the library to that account', async () => {
  const dir = instance(OLD);
  const failing = () => ({ async login() { return {}; }, async putRecord() { throw new Error('no'); }, async deleteRecord() {} });
  await OPS.publish.run({ dir, flags: { apply: true }, deps: { createClient: failing, env } });
  account(dir, NEW);
  assert.equal((await publish(dir, NEW)).ok, true);
  assert.equal(record(dir).did, NEW);
});

test('accountsOf: the named account, the notes’, the documents’ and the publication’s; an empty record is on none', () => {
  const uri = (did) => `at://${did}/${RES}/r`;
  assert.deepEqual(accountsOf({ version: 1, objects: {} }), []);
  assert.deepEqual(accountsOf({ version: 1, did: OLD, objects: {} }), []);
  assert.deepEqual(accountsOf({ version: 1, did: OLD, objects: {}, orphans: [{ id: 'x', collection: RES, rkey: 'x' }] }), [OLD]);
  assert.deepEqual(accountsOf({ version: 1, did: OLD, objects: { x: { slug: 'x' } } }), [OLD]);
  assert.deepEqual(accountsOf({ version: 1, objects: { x: { atUri: uri(OLD) }, y: { atUri: uri(OLD) } } }), [OLD]);
  assert.deepEqual(accountsOf({ version: 1, objects: {}, standardSite: { publication: { atUri: uri(OLD) }, documents: { d: { atUri: uri(NEW) } } } }), [NEW, OLD]);
  assert.deepEqual(accountsOf({ version: 1, objects: { x: { atUri: 'u' }, y: {}, z: { atUri: 'at://kc.test/a/b' } } }), []);
});

test('otherAccountReason: null while there is no account to compare, or it is the same one', () => {
  const on = { version: 1, did: OLD, objects: { x: { slug: 'x' } } };
  assert.equal(otherAccountReason(on, OLD), null);
  assert.equal(otherAccountReason(on, undefined), null);
  assert.equal(otherAccountReason({ version: 1, objects: {} }, NEW), null);
  assert.match(otherAccountReason(on, NEW), /did:plc:old/);
});

test('planPublish refuses too, whoever called, so an apply has nothing to write', async () => {
  const items = [{ schema: 'resource', ref: 'data/kb/resource.yaml#a', object: { title: 'A', type: 'resource', public_use: 'ok-with-caveat', id: 'id-a' } }];
  const first = planPublish({ items, manifest: { version: 1, objects: {} }, did: OLD, authority: AUTH });
  const { manifest } = await applyPublish(first, { client: client(OLD)(), did: OLD });
  assert.equal(manifest.did, OLD);
  const plan = planPublish({ items, manifest, did: NEW, authority: AUTH });
  assert.equal(plan.ok, false); assert.match(plan.errors[0].errors[0], /did:plc:old/);
  assert.deepEqual([plan.create, plan.update, plan.delete, plan.skip], [[], [], [], []]);
  await assert.rejects(applyPublish(plan, { client: client(NEW)(), did: NEW }), /failed plan/);
});

test('closing is not stopped by it: the step is not run, and says why', async () => {
  const dir = instance(OLD); await publish(dir, OLD); account(dir, NEW, { apply: true });
  const before = all(dir);
  const report = await runLifecycle('close', { dir, deps: { env, createClient: () => { throw new Error('closing made a client'); } } });
  assert.deepEqual(report.errors, []);
  const step = report.ran.find((r) => r.op === 'publish.plan');
  assert.match(step.notRun, /did:plc:old/); assert.match(step.notRun, /did:plc:new/);
  assert.equal(report.ran.at(-1).op, 'sync.push');
  assert.deepEqual(all(dir), before);
});

test('setting the record aside, as the sentence says, lets the library publish to its new account, its ids unchanged', async () => {
  const dir = instance(OLD); await publish(dir, OLD);
  const ids = Object.keys(record(dir).objects).sort();
  account(dir, NEW);
  const { reason } = (await publish(dir, NEW)).report;
  const aside = /data\/kms-published\.[a-z0-9-]+\.json/.exec(reason)[0];
  writeFileSync(join(dir, aside), readFileSync(join(dir, RECORD))); writeFileSync(join(dir, RECORD), JSON.stringify({ version: 1, objects: {} }));
  const log = []; const res = await publish(dir, NEW, log);
  assert.equal(res.ok, true); assert.equal(res.report.atproto.created, 2);
  assert.deepEqual(Object.keys(record(dir).objects).sort(), ids);
  assert.ok(log.filter((l) => l !== 'login').every(([kind, repo]) => kind === 'put' && repo === NEW), 'nothing on the old account is touched');
});
