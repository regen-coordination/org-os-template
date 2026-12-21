// packages/org-os-kms/test/stewards-people.test.mjs — a steward that is a person is on no page, in no file and in no record,
// whatever the library lists (the floor's F8 and F9, judged by the instance's own people file). Every name is invented.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import yaml from 'js-yaml';
import { OPS } from '../src/ops.mjs';
import { loadKmsConfig } from '../src/config.mjs';
import { stewardsFor } from '../src/stewards.mjs';

import { SOLO_PLANE } from './planes/helpers.mjs';
const PERSON = 'Zelda Quillfeather', ALIAS = 'Zel Quill', ORG = 'Example Seed Cooperative', ROLE = 'Field steward';
const PEOPLE = { people: [{ handle: 'zq-invented', title: 'Z. Quillfeather', full_name: PERSON, aliases: [ALIAS] }] };
const entry = (title, steward) => ({ title, type: 'encyclopedia-entry', page_type: 'concept', public_use: 'reviewed-for-explanation', maturity: 'reviewed', last_reviewed: '2026-01-10', steward });
const source = (title, steward) => ({ title, type: 'blog', public_use: 'reviewed-for-explanation', maturity: 'reviewed', last_reviewed: '2026-01-10', url: `https://${title.toLowerCase().replace(/ /g, '-')}.example`, return_path: 'r', steward });

/** A library that lists the person as a steward, by name and by alias, beside a real role. */
function library({ people = PEOPLE, at = false, named = true } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'kms-steward-'));
  const put = (f, v) => { mkdirSync(join(dir, f, '..'), { recursive: true }); writeFileSync(join(dir, f), typeof v === 'string' ? v : yaml.dump(v)); };
  put('data/kb/organization.yaml', { entries: { coop: { title: ORG, type: 'organization', public_use: 'reviewed-for-explanation', maturity: 'reviewed', last_reviewed: '2026-01-10' } } });
  put('data/kb/encyclopedia-entry.yaml', { entries: { a: entry('By a person', PERSON), b: entry('By a role', ROLE), c: entry('By an organisation', ORG), d: entry('By an alias', ALIAS.toUpperCase()) } });
  put('data/kb/source-system.yaml', { entries: { p: source('Person source', PERSON), r: source('Role source', ROLE) } });
  if (people) put('data/private/people.yaml', people);
  put('.well-known/knowledge.json', JSON.stringify({ type: 'KnowledgeManifest', domains: [], sources: [{ title: 'Own list', steward: PERSON }, { title: 'Own role', steward: ROLE }] }));
  put('kms.yaml', { instance: 't', adapter: 'repo-data', target: '.', planes: SOLO_PLANE, ...(named ? { portal: { people: 'data/private/people.yaml' } } : {}),
    publish: { base_url: 'https://t.example', pages: true, types_opt_in: ['source-system'], stewards: [ROLE, PERSON, ALIAS] },
    ...(at ? { atproto: { did: 'did:plc:me', handle: 'kc.test', pds: 'https://pds.test', nsid_authority: 'xyz.example.kb' } } : {}) });
  return dir;
}
const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]));
const holding = (dir, text) => walk(join(dir, 'public')).filter((f) => readFileSync(f, 'utf8').toLowerCase().includes(text.toLowerCase())).map((f) => f.slice(dir.length + 1));
const sources = (dir) => JSON.parse(readFileSync(join(dir, 'public', '.well-known', 'knowledge.json'), 'utf8')).sources;

test('a person listed as a steward is on no page and in no file; a role and an organisation are', async () => {
  const dir = library(); const { ok, report } = await OPS.publish.run({ dir, flags: {}, deps: { env: {} } });
  assert.equal(ok, true, JSON.stringify(report));
  assert.ok(existsSync(join(dir, 'public', 'index.html')), 'the pages were written');
  assert.deepEqual(holding(dir, PERSON), []); assert.deepEqual(holding(dir, ALIAS), []);
  assert.ok(holding(dir, ROLE).some((f) => f.endsWith('.html')) && holding(dir, ORG).some((f) => f.endsWith('.html')));
  assert.doesNotMatch(JSON.stringify(report), /quill/i);
  assert.deepEqual(report.dropped, { steward: 2 });
  assert.deepEqual(report.withheld.entry_details.map((e) => e.slug), ['p']);
});

test('knowledge.json: a source a person stewards is not listed; one the instance lists itself keeps its line, without the name', async () => {
  const dir = library(); await OPS.publish.run({ dir, flags: {}, deps: { env: {} } });
  assert.deepEqual(sources(dir), [{ title: 'Own list' }, { title: 'Own role', steward: ROLE }, { title: 'Role source', url: 'https://role-source.example', steward: ROLE }]);
});

test('knowledge.json: a steward nobody listed is not in it either, with no people file at all', async () => {
  const dir = library({ people: null, named: false });
  const kms = yaml.load(readFileSync(join(dir, 'kms.yaml'), 'utf8')); kms.publish.stewards = [ROLE]; writeFileSync(join(dir, 'kms.yaml'), yaml.dump(kms));
  await OPS.publish.run({ dir, flags: {}, deps: { env: {} } });
  assert.deepEqual(holding(dir, PERSON), []); assert.deepEqual(sources(dir).map((s) => s.title), ['Own list', 'Own role', 'Role source']);
});

test('the records on the account follow the same rule', async () => {
  const dir = library({ at: true }); const puts = [];
  const createClient = () => ({ async login() {}, async putRecord(op) { puts.push(op.record); return { uri: `at://did:plc:me/${op.collection}/${op.rkey}`, cid: 'c' }; }, async deleteRecord() {} });
  const { ok, report } = await OPS.publish.run({ dir, flags: { apply: true }, deps: { createClient, env: { ATPROTO_APP_PASSWORD: 'pw' } } });
  assert.equal(ok, true, JSON.stringify(report));
  assert.doesNotMatch(JSON.stringify(puts), /quill/i); assert.ok(puts.some((r) => r.steward === ROLE));
  assert.deepEqual(holding(dir, PERSON), []);
});

const UNREAD = [[null, /not on this machine/], ['people: [', /cannot be read/], [{ someone: PERSON }, /no list of people/]];
test('a people file that is named and cannot be read stops publishing, with the reason: no file, no id, no record, and no name said', async () => {
  for (const [people, why] of UNREAD) for (const flags of [{ dry: true }, {}, { apply: true }]) {
    const dir = library({ people, at: true }); const was = walk(dir).map((f) => [f, readFileSync(f, 'utf8')]); let asked = 0;
    const createClient = () => { asked += 1; throw new Error('not to be asked'); };
    const { ok, report } = await OPS.publish.run({ dir, flags, deps: { createClient, env: { ATPROTO_APP_PASSWORD: 'pw' } } });
    assert.equal(ok, false); assert.equal(report.refused, 'people-file'); assert.equal(report.dry, flags.dry === true);
    assert.match(report.reason, why); assert.match(report.reason, /Nothing was published/); assert.doesNotMatch(report.reason, /quill/i);
    assert.deepEqual(walk(dir).map((f) => [f, readFileSync(f, 'utf8')]), was); assert.equal(asked, 0);
  }
});

test('one that names no people file, or an empty list, publishes', async () => {
  for (const it of [{ people: null, named: false }, { people: { people: [] } }]) assert.equal((await OPS.publish.run({ dir: library(it), flags: {}, deps: { env: {} } })).ok, true);
});

test('closing is not stopped by it: closing sends nothing, so the plan says why it was not made', async () => {
  const res = await OPS['publish.plan'].run({ dir: library({ people: null }), deps: { env: {} } });
  assert.equal(res.ok, true); assert.match(res.notRun, /not on this machine/);
});

test('the names go with a loaded config and into nothing written from it', () => {
  const config = loadKmsConfig(library());
  assert.ok(stewardsFor(config).people.includes(PERSON)); assert.ok(stewardsFor({ ...config, publish: {} }).people.includes(ALIAS), 'a copy of the config keeps them');
  assert.doesNotMatch(JSON.stringify(config).replace(JSON.stringify(config.publish.stewards), ''), /quill/i);
  assert.deepEqual(stewardsFor(config, [], ['Someone']).people, ['Someone'], 'a caller\'s own list');
});
