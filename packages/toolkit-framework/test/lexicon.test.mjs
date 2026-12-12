import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { nsidFor, typeForNsid, flattenSchema, generateLexicon, generateAll, validateRecord, toRecord } from '../src/lexicon.mjs';
import { ALL_TYPES, PRIVATE_FIELDS } from '../src/publishable.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const AUTH = 'xyz.regencoordination.kb';

test('nsidFor camel-cases the schema under the authority; typeForNsid inverts it over ALL_TYPES', () => {
  assert.equal(nsidFor('resource', AUTH), 'xyz.regencoordination.kb.resource');
  assert.equal(nsidFor('claim-evidence', AUTH), 'xyz.regencoordination.kb.claimEvidence');
  assert.equal(typeForNsid('xyz.regencoordination.kb.claimEvidence', AUTH), 'claim-evidence');
  assert.equal(typeForNsid('xyz.regencoordination.kb.sourceSystem', AUTH), 'source-system');
  assert.equal(typeForNsid('xyz.regencoordination.kb.person', AUTH), null);
  assert.equal(typeForNsid('com.example.other', AUTH), null);
});

test('flattenSchema resolves extends', () => {
  const f = flattenSchema('resource');
  assert.ok(f.fields.title && f.fields.url && f.fields.id);
  assert.deepEqual(f.required, ['title', 'type']);
  assert.ok(flattenSchema('public-use-boundary').fields.tier, 'boundary schema stands alone');
});

test('generateLexicon maps yaml defs to Lexicon properties', () => {
  const doc = generateLexicon('resource', { authority: AUTH });
  assert.equal(doc.lexicon, 1);
  assert.equal(doc.id, 'xyz.regencoordination.kb.resource');
  const main = doc.defs.main;
  assert.equal(main.type, 'record');
  assert.equal(main.key, 'any');
  const p = main.record.properties;
  assert.deepEqual(p.title, { type: 'string' });
  assert.deepEqual(p.is_source_system_candidate, { type: 'boolean' });
  assert.deepEqual(p.related_concepts, { type: 'array', items: { type: 'string' } });
  assert.ok(p.link_status.knownValues.includes('active'));
  assert.ok(p.maturity.knownValues.includes('pattern-generating'));
  assert.deepEqual(main.record.required, ['title', 'type']);
});

test('generateAll yields one doc per ALL_TYPES entry (12)', () => {
  assert.equal(Object.keys(generateAll({ authority: AUTH })).length, ALL_TYPES.length);
});

test('committed lexicons/ match a fresh generation (drift test)', () => {
  const dir = join(here, '..', 'lexicons');
  const all = generateAll({ authority: AUTH });
  const files = readdirSync(dir).filter((f) => f.endsWith('.json')).sort();
  assert.deepEqual(files, Object.keys(all).sort().map((n) => `${n}.json`));
  for (const [nsid, doc] of Object.entries(all)) {
    assert.deepEqual(JSON.parse(readFileSync(join(dir, `${nsid}.json`), 'utf8')), doc, `lexicons/${nsid}.json is stale — npm run gen:lexicons`);
  }
});

test('validateRecord: required, types, no floats, size, $type; unknown fields allowed', () => {
  const doc = generateLexicon('resource', { authority: AUTH });
  const good = toRecord({ title: 'A', type: 'resource', related_concepts: ['x'], extra_unknown: 2020 }, doc.id);
  assert.equal(good.$type, doc.id);
  assert.deepEqual(validateRecord(good, doc), { ok: true, errors: [] });
  assert.match(validateRecord({ $type: doc.id, type: 'resource' }, doc).errors[0], /missing required field: title/);
  assert.match(validateRecord({ $type: doc.id, title: 'A', type: 'resource', related_concepts: 'nope' }, doc).errors[0], /related_concepts must be an array/);
  assert.match(validateRecord({ $type: doc.id, title: 'A', type: 'resource', provenance: { score: 0.5 } }, doc).errors[0], /float at provenance\.score/);
  assert.match(validateRecord({ $type: 'wrong', title: 'A', type: 'resource' }, doc).errors[0], /\$type/);
  assert.match(validateRecord({ $type: doc.id, title: 'A', type: 'resource', notes: 'x'.repeat(1_000_001) }, doc).errors[0], /exceeds 1 MB/);
});

test('toRecord strips undefined and null, keeps nested objects', () => {
  assert.deepEqual(toRecord({ title: 'A', type: 'resource', notes: undefined, url: null, provenance: { origin: 'o' } }, 'x.y.z'),
    { $type: 'x.y.z', title: 'A', type: 'resource', provenance: { origin: 'o' } });
});

test('toRecord applies publicView, strips undefined/null, keeps nested objects', () => {
  const r = toRecord({ title: 'A', type: 'resource', notes: 'x', work_order: 'w', url: null, provenance: { origin: 'o', surfaced_by: 's' } }, 'x.y.z');
  assert.deepEqual(r, { $type: 'x.y.z', title: 'A', type: 'resource', provenance: { origin: 'o' } });
});

// Line c, commit 1 (brief §3, ruled 11 Dec 14:46 UTC): `caveat` and `provenance` are in libraries' files and in today's
// records, and no schema declared them. They are declared before the floor turns round, so that the turn keeps them.
test('the shared header declares caveat (a string) and provenance (the provenance block, less surfaced_by)', () => {
  for (const t of ALL_TYPES.filter((x) => x !== 'public-use-boundary')) {
    const f = flattenSchema(t);
    assert.deepEqual(f.fields.caveat, { type: 'string' }, `${t}: caveat`);
    assert.equal(f.fields.provenance?.type, 'object', `${t}: provenance is a block`);
    assert.equal(f.fields.provenance?.shape, 'provenance', `${t}: provenance has the provenance block's shape`);
    assert.ok(!f.required.includes('caveat') && !f.required.includes('provenance'), `${t}: both optional`);
  }
  assert.ok(!('caveat' in flattenSchema('public-use-boundary').fields), 'the boundary stands alone, as before');
});

test('a declared block becomes a Lexicon object with its shape\'s fields, less the ones it holds private', () => {
  const p = generateLexicon('claim-evidence', { authority: AUTH }).defs.main.record.properties;
  assert.deepEqual(p.caveat, { type: 'string' });
  assert.equal(p.provenance.type, 'object');
  assert.deepEqual(Object.keys(p.provenance.properties).sort(), ['adapted_from', 'authorship', 'origin', 'transformation']);
  assert.deepEqual(p.provenance.properties.origin, { type: 'string' });
  assert.ok(p.provenance.properties.transformation.knownValues.includes('summarized'));
  assert.ok(!('surfaced_by' in p.provenance.properties), 'surfaced_by is not a published field');
  assert.ok(!('required' in p.provenance), 'nothing inside the block is required of a record');
});

test('declaring the two fields removes and renames nothing: every field a lexicon had is still there, the same', () => {
  const before = { title: { type: 'string' }, steward: { type: 'string' }, viaUri: { type: 'string' } };
  for (const doc of Object.values(generateAll({ authority: AUTH }))) {
    const p = doc.defs.main.record.properties;
    if (doc.id.endsWith('.publicUseBoundary')) continue;
    for (const [k, v] of Object.entries(before)) assert.deepEqual(p[k], v, `${doc.id}: ${k}`);
  }
});

// Line c, commit 1b (ruled 12 Dec, (a) on the stop of commit 2): every field the static export allows today is declared,
// so that the floor's turn stops nothing that leaves today. Lexicons only gain optional fields.
test('the fields the static export allows are declared: the organisation\'s, the resource\'s summary, the instance layer\'s', () => {
  const org = flattenSchema('organization');
  for (const k of ['legal_form', 'founded', 'governance', 'relation_to_public_administration', 'evidence']) {
    assert.deepEqual(org.fields[k], { type: 'string' }, `organization: ${k}`);
    assert.ok(!org.required.includes(k), `organization: ${k} optional`);
  }
  assert.deepEqual(org.fields.membership, { type: 'object', shape: 'membership' });
  assert.deepEqual(flattenSchema('resource').fields.summary, { type: 'string' });
  for (const t of ALL_TYPES.filter((x) => x !== 'public-use-boundary')) {
    const f = flattenSchema(t).fields;
    for (const k of ['summary_en', 'lang', 'locator']) assert.deepEqual(f[k], { type: 'string' }, `${t}: ${k}`);
    for (const k of ['serves', 'unit_refs']) assert.deepEqual(f[k], { type: 'array' }, `${t}: ${k}`);
  }
});

test('membership\'s shape is a count, a day and the criteria: it has no place for whom', () => {
  const p = generateLexicon('organization', { authority: AUTH }).defs.main.record.properties;
  assert.deepEqual(p.membership, { type: 'object', properties: { count: { type: 'integer' }, as_of: { type: 'string' }, criteria: { type: 'string' } } });
  assert.deepEqual(Object.keys(flattenSchema('membership').fields).sort(), ['as_of', 'count', 'criteria']);
});

// Line c, commit 2 (ruled 12 Dec): the publish coerces to the declared type and never fails on data a library holds today.
test('toRecord: a number where text is declared becomes its text; one text where a list is declared becomes a list of one', () => {
  const doc = generateLexicon('organization', { authority: AUTH });
  const r = toRecord({ title: 'O', type: 'organization', founded: 2019, serves: 'reports', unit_refs: ['a'], lang: 'ca' }, doc.id, { schema: 'organization' });
  assert.equal(r.founded, '2019'); assert.deepEqual(r.serves, ['reports']); assert.deepEqual(r.unit_refs, ['a']); assert.equal(r.lang, 'ca');
  assert.deepEqual(validateRecord(r, doc), { ok: true, errors: [] });
});

test('F1 through toRecord: an undeclared field never reaches a record; the schema is the caller\'s, never object.type', () => {
  const doc = generateLexicon('resource', { authority: AUTH });
  const r = toRecord({ title: 'A', type: 'resource', url: 'https://example.org/a', zz_undeclared: 'x' }, doc.id, { schema: 'resource' });
  assert.equal(r.url, 'https://example.org/a'); assert.equal('zz_undeclared' in r, false);
  const card = toRecord({ title: 'S', type: 'forum', steward: 'An organisation', return_path: 'p' }, 'x.y.z', { schema: 'source-system' });
  assert.equal(card.return_path, 'p', 'a source card\'s type is a subtype; its schema is source-system');
});

// Line c, commit 4, F12: the published schema and the floor agree. Written now and OWED TO AT 4a: the first-edition lexicons
// still list private fields (notes, review_needs, high_risk and others). Do not edit lexicons to make it pass; AT 4a's build
// does. Marked `todo`, so it is reported on every run and fails none until then.
test('F12: no generated lexicon lists a field PRIVATE_FIELDS names', { todo: 'owed to AT 4a (the second edition of the lexicons)' }, () => {
  for (const doc of Object.values(generateAll({ authority: AUTH }))) {
    const listed = Object.keys(doc.defs.main.record.properties).filter((k) => PRIVATE_FIELDS.includes(k));
    assert.deepEqual(listed, [], `${doc.id} lists ${listed.join(', ')}`);
  }
});

// Line c, commit 2b (ruled 12 Dec): what is shown today keeps showing. A library's tags are on the Hub's put-forward face
// and in kms's own public file; declared on the shared header as an optional list, they survive the turn.
test('the shared header declares tags, an optional list, and a note\'s tags still leave', () => {
  for (const t of ALL_TYPES.filter((x) => x !== 'public-use-boundary')) {
    const f = flattenSchema(t);
    assert.deepEqual(f.fields.tags, { type: 'array' }, t); assert.ok(!f.required.includes('tags'), t);
  }
  const doc = generateLexicon('encyclopedia-entry', { authority: AUTH });
  assert.deepEqual(doc.defs.main.record.properties.tags, { type: 'array', items: { type: 'string' } });
  assert.deepEqual(toRecord({ title: 'E', type: 'encyclopedia-entry', tags: ['soil', 'water'] }, doc.id, { schema: 'encyclopedia-entry' }).tags, ['soil', 'water']);
});

// Line c, commit 2c (ruled 12 Dec): kms's pages and records show updated, description, superseded_by and source_system today.
test('the shared header declares updated, description, superseded_by and source_system, each optional text', () => {
  for (const t of ALL_TYPES.filter((x) => x !== 'public-use-boundary')) {
    const f = flattenSchema(t);
    for (const k of ['updated', 'description', 'superseded_by', 'source_system']) { assert.deepEqual(f.fields[k], { type: 'string' }, `${t}.${k}`); assert.ok(!f.required.includes(k), `${t}.${k}`); }
  }
});
