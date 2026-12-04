// test/find-title.test.mjs — #14 (draft 017): before it stores, an agent can ask whether a title meets an object already
// stored or in the batch (accepted work orders not yet stored), and what store would do: write it new, find the same
// object, give it a hash-suffixed key, or merge it, and for a merge which fields and which provenance survive. The look-
// up and the store share one plan (each adapter's plan()), so they cannot disagree; the look-up writes nothing.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync, spawnSync } from 'node:child_process';
import yaml from 'js-yaml';
import { getAdapter } from '../src/storage.mjs';
import { saveWorkOrder } from '../src/workorder.mjs';
import { findTitle } from '../src/find-title.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const cli = join(here, '..', 'src', 'cli.mjs');
const fresh = (p = 'tf-find-') => mkdtempSync(join(tmpdir(), p));
const entry = (object, schema = 'resource') => ({ schema, object });

const rich = () => ({
  title: 'Toucan Protocol', type: 'resource', resource_type: 'protocol', url: 'https://real.example',
  related_concepts: ['tokenized-carbon', 'bridge'], maturity: 'raw', ai_assisted: true,
  source_lineage: 'https://blog.example/post-a/',
  provenance: { origin: 'https://blog.example/post-a/', surfaced_by: 'batch 1', transformation: 'summarized', authorship: 'ai-assisted' },
  notes: 'Bridged the first BCT.', work_order: 'wo-aaaa1111',
});
const thin = () => ({
  title: 'Toucan Protocol', type: 'resource', resource_type: 'protocol', description: 'A carbon bridge.',
  related_concepts: ['bridge', 'carbon-market'], maturity: 'raw', ai_assisted: true,
  source_lineage: 'https://blog.example/post-b/',
  provenance: { origin: 'https://blog.example/post-b/', surfaced_by: 'batch 2', transformation: 'summarized', authorship: 'ai-assisted' },
  notes: 'Mentioned as a partner.', work_order: 'wo-bbbb2222',
});
const other = () => ({ title: 'Verra', type: 'resource', resource_type: 'registry', maturity: 'raw' });

/** Every file under `dir`, with its bytes, so a run that writes anything is seen. */
function tree(dir) {
  const out = {};
  const walk = (d) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else out[p] = readFileSync(p, 'utf8'); } };
  walk(dir); return out;
}

/** A work-order folder with one accepted order not yet stored (holding `entries`) and one already stored. */
function batch(entries, stored = [entry(other())]) {
  const dir = fresh('tf-find-wo-');
  const put = (id, list, produced) => {
    saveWorkOrder(dir, { id, title: `ingest ${id}`, type: 'work-order', status: 'accepted', ...(produced ? { produced: ['x'] } : {}) });
    mkdirSync(join(dir, id, 'accepted'), { recursive: true });
    list.forEach((e, i) => writeFileSync(join(dir, id, 'accepted', `${i}.yaml`), yaml.dump(e)));
  };
  put('wo-000000000001', entries, false);
  put('wo-000000000002', stored, true);
  return dir;
}

// --- each adapter's plan: what store would do, and nothing written ------------------------------------------------

for (const name of ['repo-data', 'kb-folder']) {
  test(`[${name}] plan says new, same, or a hash-suffixed key, and writes nothing`, () => {
    const t = fresh(); const a = getAdapter(name);
    a.store(t, [entry(rich())]);
    const before = tree(t);
    const steps = a.plan(t, [entry(other()), entry(rich()), entry(thin())]).steps;
    assert.deepEqual(steps.map((s) => s.action), ['new', 'same', 'suffix']);
    assert.deepEqual(steps.map((s) => s.slug), ['verra', 'toucan-protocol', 'toucan-protocol']);
    assert.deepEqual(tree(t), before, 'plan wrote nothing');
  });

  test(`[${name}] within one batch, a later object meets an earlier one of the same title`, () => {
    const t = fresh(); const a = getAdapter(name);
    assert.deepEqual(a.plan(t, [entry(rich()), entry(thin())]).steps.map((s) => s.action), ['new', 'suffix']);
  });

  test(`[${name}] store does what plan says: the same refs, in the same order`, () => {
    const t = fresh(); const a = getAdapter(name);
    a.store(t, [entry(rich())]);
    const entries = [entry(other()), entry(rich()), entry(thin()), entry(thin())];
    const planned = a.plan(t, entries).steps.map((s) => s.ref);
    assert.deepEqual(a.store(t, entries).stored, planned);
  });
}

test('[repo-data, merge] plan says merge, and which fields and which provenance survive', () => {
  const t = fresh(); const a = getAdapter('repo-data');
  a.store(t, [entry(rich())]);
  const [step] = a.plan(t, [entry(thin())], { onCollision: 'merge' }).steps;
  assert.equal(step.action, 'merge');
  assert.ok(step.ref.endsWith('#toucan-protocol'));
  assert.deepEqual(step.merge.kept.sort(), ['source_lineage', 'work_order'], 'the stored value stays; the newcomer\'s is dropped');
  assert.deepEqual(step.merge.filled, ['description'], 'a gap on disk filled by the newcomer');
  assert.deepEqual(step.merge.combined.sort(), ['notes', 'related_concepts'], 'both sides kept');
  assert.equal(step.merge.provenance.primary, 'existing');
  assert.deepEqual(step.merge.provenance.added.map((p) => p.origin), ['https://blog.example/post-b/']);
  const planned = a.plan(t, [entry(thin())], { onCollision: 'merge' }).steps.map((s) => s.ref);
  assert.deepEqual(a.store(t, [entry(thin())], { onCollision: 'merge' }).stored, planned);
});

test('[kb-folder] merge is not a kb-folder action: a different object of the same title takes a suffixed key', () => {
  const t = fresh(); const a = getAdapter('kb-folder');
  a.store(t, [entry(rich())]);
  assert.equal(a.plan(t, [entry(thin())], { onCollision: 'merge' }).steps[0].action, 'suffix');
});

// --- findTitle: the look-up, over the store and the batch ---------------------------------------------------------

test('a title alone: where it meets, in the store and in the batch, whatever its case or punctuation; nothing written', () => {
  const t = fresh(); const a = getAdapter('repo-data');
  a.store(t, [entry(rich())]);
  const wo = batch([entry(thin())]);
  const before = { ...tree(t), ...tree(wo) };
  const out = findTitle({ adapter: a, target: t, workOrdersDir: wo, title: 'toucan  PROTOCOL!' });
  assert.equal(out.slug, 'toucan-protocol');
  assert.deepEqual(out.hits.map((h) => h.where), ['store', 'batch']);
  assert.equal(out.hits[1].work_order, 'wo-000000000001');
  assert.deepEqual({ ...tree(t), ...tree(wo) }, before);
  assert.deepEqual(findTitle({ adapter: a, target: t, workOrdersDir: wo, title: 'Verra' }).hits, [], 'an order already stored is not the batch');
});

test('a candidate: what store would do with it after the batch, and for a merge what survives', () => {
  const t = fresh(); const a = getAdapter('repo-data');
  a.store(t, [entry(rich())]);
  const out = findTitle({ adapter: a, target: t, workOrdersDir: batch([]), candidate: entry(thin()), onCollision: 'merge' });
  assert.equal(out.plan.action, 'merge');
  assert.deepEqual(out.plan.merge.filled, ['description']);
  const second = findTitle({ adapter: a, target: t, workOrdersDir: batch([entry(thin())]), candidate: entry(thin()), onCollision: 'merge' });
  assert.equal(second.plan.action, 'same', 'the batch is stored first: the same object again changes nothing');
});

// --- the command line ---------------------------------------------------------------------------------------------

test('cli ingest find-title says where a title meets and what store would do, and writes nothing', () => {
  const dir = fresh('tf-find-cli-');
  writeFileSync(join(dir, 'kms.yaml'), yaml.dump({ adapter: 'repo-data', target: '.', store: { on_collision: 'merge' } }));
  getAdapter('repo-data').store(dir, [entry(rich())]);
  const wo = batch([]);
  writeFileSync(join(dir, 'candidate.yaml'), yaml.dump(entry(thin())));
  const before = tree(dir);
  const run = (args) => execFileSync('node', [cli, 'ingest', 'find-title', ...args, '--dir', wo], { cwd: dir, encoding: 'utf8' });
  assert.match(run(['Toucan Protocol']), /toucan-protocol: meets 1 object\n  store\s+resource\s+\S+#toucan-protocol/);
  const merged = run(['--candidate', 'candidate.yaml']);
  assert.match(merged, /store would merge it into \S+#toucan-protocol/);
  assert.match(merged, /kept from what is stored: source_lineage, work_order/);
  assert.match(merged, /filled from the newcomer: description/);
  assert.match(merged, /provenance: the stored one stays primary; 1 added/);
  assert.match(run(['Nothing Like It']), /nothing-like-it: meets nothing; store would write it new/);
  assert.deepEqual(tree(dir), before);
  const bad = spawnSync('node', [cli, 'ingest', 'find-title'], { cwd: dir, encoding: 'utf8' });
  assert.equal(bad.status, 2); assert.match(bad.stderr, /usage: toolkit-framework ingest find-title <title> \| --candidate <file>/);
});
