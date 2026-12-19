// The name of a file a library was loaded from does not go out on any surface kms writes: the public files, the pages, the
// account's records, a document, the canon's export, a site page closing writes. At home it stays. Nothing here reaches a
// network. Every test works in a fresh temp directory.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import yaml from 'js-yaml';
import { OPS } from '../src/ops.mjs';
import { runLifecycle } from '../src/executor.mjs';
import { planPublish } from '../src/atproto/publish.mjs';
import { publicEntryFor } from '../src/planes/public-fields.mjs';

import { SOLO_PLANE } from './planes/helpers.mjs';
const PATH = 'sources/call with Ana about money.md', NAME = 'Ana';
const note = (title, type, more = {}) => ({ title, type, maturity: 'reviewed', last_reviewed: '2026-01-10', public_use: 'reviewed-for-explanation', source_lineage: PATH, provenance: { origin: PATH, transformation: 'synthesized', authorship: 'ai-assisted' }, ...more });
function library(settings = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'kms-names-'));
  mkdirSync(join(dir, 'data', 'kb'), { recursive: true });
  const kb = { 'claim-evidence': { a: note('Beds rest', 'claim-evidence', { claim: 'They do.' }) }, 'encyclopedia-entry': { e: note('Resting', 'encyclopedia-entry', { page_type: 'concept', summary: 'S.' }) } };
  for (const [k, entries] of Object.entries(kb)) writeFileSync(join(dir, 'data/kb', `${k}.yaml`), yaml.dump({ entries }));
  writeFileSync(join(dir, 'kms.yaml'), yaml.dump({ instance: 't', adapter: 'repo-data', target: '.', planes: SOLO_PLANE, publish: { base_url: 'https://t.example', pages: true }, render: { fonts: 'system' }, ...settings }));
  return dir;
}
const texts = (at) => readdirSync(at, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => readFileSync(join(f.parentPath, f.name), 'utf8')).join('\n');

test('the public files and the pages', async () => {
  const dir = library();
  const res = await OPS.publish.run({ dir, flags: {}, deps: { env: {} } });
  assert.equal(res.ok, true, JSON.stringify(res.report));
  const all = texts(join(dir, 'public'));
  assert.match(all, /Beds rest/); assert.match(all, /synthesized/);
  assert.ok(!all.includes(NAME) && !all.includes('sources/'));
  assert.ok(readFileSync(join(dir, 'data/kb/claim-evidence.yaml'), 'utf8').includes(PATH), 'the library keeps it');
});
test('the account’s records, and they still hold to their lexicon', () => {
  const items = [['claim-evidence', note('Beds rest', 'claim-evidence', { claim: 'They do.', id: 'a1' })], ['encyclopedia-entry', note('Resting', 'encyclopedia-entry', { page_type: 'concept', summary: 'S.', id: 'e1' })]].map(([schema, object]) => ({ schema, object, ref: `data/kb/${schema}.yaml#x` }));
  const plan = planPublish({ items, all: items, manifest: { version: 1, objects: {} }, did: 'did:plc:me', authority: 'xyz.example.kb', shared: {} });
  assert.equal(plan.ok, true, JSON.stringify(plan.errors)); assert.equal(plan.create.length, 2);
  assert.ok(!JSON.stringify(plan.create).includes(NAME));
});
test('a canon’s export, which projects on its own', () => {
  const out = publicEntryFor('claim-evidence', note('Beds rest', 'claim-evidence', { claim: 'They do.' }));
  assert.equal(out.title, 'Beds rest'); assert.ok(!JSON.stringify(out).includes(NAME)); assert.equal(out.provenance.transformation, 'synthesized');
});
test('the page closing writes for a site', async () => {
  const dir = library();
  assert.deepEqual((await runLifecycle('close', { dir, deps: { env: {} } })).errors, []);
  const page = texts(join(dir, 'src/content/docs/kb'));
  assert.match(page, /Resting/); assert.ok(!page.includes(NAME));
});
