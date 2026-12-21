// packages/org-os-kms/test/publish-canon-gate.test.mjs
// In an instance with no plane role (a private library) whose knowledge base holds canon control data (a source-system
// card that claims or holds corpus paths, or a public-use-boundary record), the selection runs the canon publication gate
// (src/planes/publication-gate.mjs, via src/planes/canon-gate.mjs in selectPublic): what the steward's preview draws. It
// only narrows. Such a library publishes nothing itself, in any mode (LIBRARY.md section 2): `publish` is refused before
// anything is minted or written, whatever its control data holds. Every test works in a fresh temp directory; none runs git.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import yaml from 'js-yaml';
import { OPS, PRIVATE_LIBRARY } from '../src/ops.mjs';
import { selectPublic } from '../src/gate.mjs';
import { getAdapter } from '../src/framework.mjs';

const LINEAGE = 'repos/ReFi-Barcelona/notes/x.md';
const CARD = { title: 'ReFi BCN Old KB', steward: 's', return_path: 'r', url: 'https://github.com/refibcn/ReFi-Barcelona',
  origin_prefixes: ['repos/ReFi-Barcelona/'], public_use: 'ok-with-caveat' };
const DRAFT = { title: 'Draft', type: 'resource', public_use: 'ok-with-caveat', maturity: 'draft', source_lineage: LINEAGE };
const REVIEWED = { title: 'Reviewed', type: 'resource', public_use: 'ok-with-caveat', maturity: 'reviewed', source_lineage: LINEAGE };
const ATPROTO = { did: 'did:plc:me', handle: 'kc.test', pds: 'https://pds.test', nsid_authority: 'xyz.regencoordination.kb' };
const env = { ATPROTO_APP_PASSWORD: 'pw' };
const fakeClient = (log) => () => ({
  async login() { log.push('login'); return { did: 'did:plc:me' }; },
  async putRecord(op) { log.push(['put', op.rkey]); return { uri: `at://did:plc:me/${op.collection}/${op.rkey}`, cid: 'cid1' }; },
  async deleteRecord(op) { log.push(['del', op.rkey]); },
});

/** An instance with no plane role: data/kb/<schema>.yaml per key, kms.yaml without `planes`. */
function instance(kb, { atproto = true } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'kms-canon-gate-'));
  mkdirSync(join(dir, 'data', 'kb'), { recursive: true });
  for (const [schema, entries] of Object.entries(kb)) writeFileSync(join(dir, 'data', 'kb', `${schema}.yaml`), yaml.dump({ entries }));
  writeFileSync(join(dir, 'kms.yaml'), yaml.dump({ instance: 't', adapter: 'repo-data', target: '.',
    publish: { base_url: 'https://t.example' }, ...(atproto ? { atproto: ATPROTO } : {}) }));
  return dir;
}
const publish = (dir, flags = {}, log = []) => OPS.publish.run({ dir, flags, deps: { createClient: fakeClient(log), env } });
const disk = (dir) => yaml.load(readFileSync(join(dir, 'data', 'kb', 'resource.yaml'), 'utf8')).entries;
const published = (dir) => readFileSync(join(dir, 'public', 'api', 'resource.json'), 'utf8');
const snapshot = (dir) => Object.fromEntries(['resource.yaml', 'source-system.yaml', 'public-use-boundary.yaml']
  .map((f) => join(dir, 'data', 'kb', f)).filter(existsSync).map((p) => [p, readFileSync(p, 'utf8')]));

const select = (dir) => selectPublic({ dir, config: yaml.load(readFileSync(join(dir, 'kms.yaml'), 'utf8')), all: getAdapter('repo-data').list(dir) });
const titles = (sel) => sel.candidates.map((c) => c.object.title).sort();
/** publish in a private library: refused with the sentence; no login, no id, no file, no manifest. */
async function refused(dir, flags = {}) {
  const log = []; const before = snapshot(dir);
  const res = await publish(dir, flags, log);
  assert.equal(res.ok, false);
  assert.equal(res.report.refused, 'private-library');
  assert.equal(res.report.reason, PRIVATE_LIBRARY);
  assert.equal(res.report.dry, flags.dry === true);
  assert.deepEqual(log, [], 'no login, no PDS write');
  assert.deepEqual(snapshot(dir), before, 'the store is byte-identical: no id minted');
  assert.ok(!existsSync(join(dir, 'public')), 'nothing written to public/');
  assert.ok(!existsSync(join(dir, 'data', 'kms-published.json')), 'no manifest');
}

test('no role + a source-system card: the selection keeps a draft entry under the card back; publish is refused', async () => {
  const dir = instance({ 'source-system': { 'refi-bcn-old-kb': CARD }, resource: { draft: DRAFT, reviewed: REVIEWED } });
  const sel = await select(dir);
  assert.deepEqual(sel.canonGate, { status: 'applied', passed: 1, rejected: 1, by_reason: { 'maturity is draft': 1 } });
  assert.deepEqual(titles(sel), ['Reviewed']);
  await refused(dir);
});

test('no role + a source-system card: publish is refused under --dry and --apply too', async () => {
  for (const flags of [{ dry: true }, { apply: true }]) await refused(instance({ 'source-system': { 'refi-bcn-old-kb': CARD }, resource: { draft: DRAFT, reviewed: REVIEWED } }), flags);
});

test('no role + a source-system card: a reviewed entry under the card passes the selection; publish is refused', async () => {
  const dir = instance({ 'source-system': { 'refi-bcn-old-kb': CARD }, resource: { reviewed: REVIEWED } });
  const sel = await select(dir);
  assert.deepEqual(sel.canonGate, { status: 'applied', passed: 1, rejected: 0, by_reason: {} });
  assert.deepEqual(titles(sel), ['Reviewed']);
  await refused(dir);
});

test('no role + a held prefix or a consent boundary: the selection refuses those entries', async () => {
  const held = { ...CARD, held_prefixes: ['repos/ReFi-Barcelona/private/'] };
  const dir = instance({ 'source-system': { 'refi-bcn-old-kb': held },
    'public-use-boundary': { b: { source_lineage: 'repos/ReFi-Barcelona/notes/consent.md', tier: 'never-publish-without-consent' } },
    resource: { reviewed: REVIEWED,
      priv: { ...REVIEWED, title: 'Private', source_lineage: 'repos/ReFi-Barcelona/private/p.md' },
      consent: { ...REVIEWED, title: 'Consent', source_lineage: 'repos/ReFi-Barcelona/notes/consent.md' } } });
  const sel = await select(dir);
  assert.equal(sel.canonGate.passed, 1);
  assert.deepEqual(sel.canonGate.by_reason, { 'held prefix: repos/ReFi-Barcelona/private/': 1, 'boundary: never-publish-without-consent': 1 });
  assert.deepEqual(titles(sel), ['Reviewed']);
  await refused(dir);
});

test('no role, no source-system cards: the selection says the gate was not applied and keeps the draft; publish is refused', async () => {
  const dir = instance({ resource: { draft: DRAFT } });
  const sel = await select(dir);
  assert.deepEqual(sel.canonGate, { status: 'not-applied', reason: 'no source-system cards' });
  assert.deepEqual(titles(sel), ['Draft']);
  await refused(dir);
});

test('no role, source-system cards that claim no corpus path (a federated peer\'s card, a self card): the gate is not applied', async () => {
  const peer = { title: 'ReFi Blog', type: 'blog', steward: 's', return_path: 'r', url: 'https://blog.refidao.com', public_use: 'ok-with-caveat' };
  const dir = instance({ 'source-system': { 'refi-blog': peer }, resource: { draft: { title: 'Draft', type: 'resource', public_use: 'ok-with-caveat' } } });
  const sel = await select(dir);
  assert.equal(sel.canonGate.status, 'not-applied');
  assert.match(sel.canonGate.reason, /claims or holds a corpus path/);
  await refused(dir);
});

for (const flags of [{ dry: true }, {}, { apply: true }]) {
  test(`malformed canon control data: publish is refused before anything is minted or written (${JSON.stringify(flags)})`, async () => {
    for (const kb of [
      { 'source-system': { bad: { ...CARD, origin_prefixes: ['https://github.com/refibcn/ReFi-Barcelona'] } }, resource: { reviewed: REVIEWED } },
      { 'source-system': { 'refi-bcn-old-kb': { ...CARD, held_prefixes: 'repos/ReFi-Barcelona/private/' } }, resource: { reviewed: REVIEWED } },
      { 'source-system': { 'refi-bcn-old-kb': CARD }, 'public-use-boundary': { b: { source_lineage: 'https://example.org/x', tier: 'never-publish-without-consent' } }, resource: { reviewed: REVIEWED } },
    ]) {
      const dir = instance(kb);
      await assert.rejects(select(dir), (e) => e.code === 'CANON_CONTROL_DATA' && e.errors.length > 0);
      await refused(dir, flags);
    }
  });
}

// The selection is shared: `publish`, the steward's preview (src/pages/write.mjs) and kms-admin all read selectPublic, so they agree.
test('selectPublic (what the preview and kms-admin read) applies the same canon gate and reports it', async () => {
  const dir = instance({ 'source-system': { 'refi-bcn-old-kb': CARD }, resource: { draft: DRAFT, reviewed: REVIEWED } });
  const config = yaml.load(readFileSync(join(dir, 'kms.yaml'), 'utf8'));
  const all = getAdapter('repo-data').list(dir);
  const sel = await selectPublic({ dir, config, all });
  assert.deepEqual(sel.candidates.map((c) => c.object.title), ['Reviewed']);
  assert.deepEqual(sel.canonGate, { status: 'applied', passed: 1, rejected: 1, by_reason: { 'maturity is draft': 1 } });
  assert.equal(sel.gated, false);
});

test('selectPublic throws CANON_CONTROL_DATA on malformed control data, so the preview calls nothing public', async () => {
  const dir = instance({ 'source-system': { 'refi-bcn-old-kb': { ...CARD, held_prefixes: 'repos/ReFi-Barcelona/private/' } }, resource: { reviewed: REVIEWED } });
  const config = yaml.load(readFileSync(join(dir, 'kms.yaml'), 'utf8'));
  await assert.rejects(selectPublic({ dir, config, all: getAdapter('repo-data').list(dir) }), (e) => e.code === 'CANON_CONTROL_DATA' && e.errors.length > 0);
});

test('a source-system card keyed __proto__ is malformed control data, never a card dropped unseen', async () => {
  const dir = instance({ resource: { draft: DRAFT } });
  writeFileSync(join(dir, 'data', 'kb', 'source-system.yaml'), "entries:\n  __proto__:\n    title: Old KB\n    origin_prefixes: ['repos/ReFi-Barcelona/']\n");
  await assert.rejects(select(dir), (e) => e.code === 'CANON_CONTROL_DATA' && /__proto__/.test(e.errors.join('\n')));
  await refused(dir);
  assert.equal(disk(dir).draft.id, undefined);
});

test('a canon-shaped instance with a plane role gets no canonGate: a canon is refused as before', async () => {
  const dir = instance({ 'source-system': { 'refi-bcn-old-kb': CARD }, resource: { reviewed: REVIEWED } });
  const cfg = yaml.load(readFileSync(join(dir, 'kms.yaml'), 'utf8'));
  writeFileSync(join(dir, 'kms.yaml'), yaml.dump({ ...cfg, planes: { public: { instance: 't-public' } } }));
  const res = await publish(dir);
  assert.equal(res.ok, false);
  assert.equal(res.report.refused, 'canon');
  assert.equal(res.report.canonGate, undefined);
});
