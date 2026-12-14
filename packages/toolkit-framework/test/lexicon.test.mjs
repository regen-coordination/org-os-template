import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { nsidFor, typeForNsid, flattenSchema, generateLexicon, generateAll, validateRecord, toRecord } from '../src/lexicon.mjs';
import { ALL_TYPES, PRIVATE_FIELDS } from '../src/publishable.mjs';
import { camelOf, nameOf } from '../src/record-map.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const AUTH = 'xyz.regencoordination.kb';
// The second edition's name in tests is invented: the real one is written nowhere until it exists (AT 4a, A1).
const NEW = 'example.invented.kb';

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

// Line c, commit 4, F12, owed to AT 4a and met by it (G4): the second edition lists no field the floor holds private. The first
// edition's published types still list them (notes, review_needs, high_risk and others), and a published type can't drop a
// field, so it is left as it is until AT 4b retires it.
test('F12, G4: no lexicon of the second edition lists a field PRIVATE_FIELDS names, in either spelling', () => {
  const held = new Set(PRIVATE_FIELDS.flatMap((k) => [k, camelOf(k)]));
  const everyName = (p) => Object.entries(p).flatMap(([k, v]) => [k, ...(v.properties ? everyName(v.properties) : [])]);
  for (const doc of Object.values(generateAll({ authority: NEW, edition: 2 }))) {
    const names = everyName(doc.defs.main.record.properties);
    assert.deepEqual(names.filter((k) => held.has(k)), [], doc.id);
    assert.ok(!names.includes('surfacedBy') && !names.includes('surfaced_by'), doc.id);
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

// ---- AT 4a: the second edition (BRIEF-AT-4a-generator §4, with A1 to A11). ----
const propsOf = (schema) => generateLexicon(schema, { authority: NEW, edition: 2 }).defs.main.record.properties;
const requiredIn = (schema) => generateLexicon(schema, { authority: NEW, edition: 2 }).defs.main.record.required;
const everyProperty = (p, at = '') => Object.entries(p).flatMap(([k, v]) => [[`${at}${k}`, v], ...(v.properties ? everyProperty(v.properties, `${at}${k}.`) : [])]);

test('G3: with no edition named, the generator gives edition 1; one that is not there is refused', () => {
  assert.deepEqual(generateAll({ authority: AUTH }), generateAll({ authority: AUTH, edition: 1 }));
  for (const edition of [0, 3, '2', null]) assert.throws(() => generateAll({ authority: AUTH, edition }), /no such edition/);
});

test('G3: edition 2, held by a second drift test under an invented authority', () => {
  const dir = join(here, 'fixtures', 'lexicons-edition-2'); const all = generateAll({ authority: NEW, edition: 2 });
  assert.deepEqual(readdirSync(dir).filter((f) => f.endsWith('.json')).sort(), Object.keys(all).sort().map((n) => `${n}.json`));
  for (const [nsid, doc] of Object.entries(all)) {
    assert.deepEqual(JSON.parse(readFileSync(join(dir, `${nsid}.json`), 'utf8')), doc, `${nsid}.json is stale — node scripts/gen-lexicons.mjs ${NEW} --edition 2 --out test/fixtures/lexicons-edition-2`);
  }
});

test('G5: every field of every record is camelCase', () => {
  for (const t of ALL_TYPES) for (const [at] of everyProperty(propsOf(t))) for (const k of at.split('.')) assert.match(k, /^[a-z][a-zA-Z0-9]*$/, `${t}: ${at}`);
});

test('G6: each field that is an address, a date, an account or a reference says so', () => {
  const formatted = {
    'encyclopedia-entry': { lastReviewed: 'datetime', updated: 'datetime', createdAt: 'datetime', sourceUrl: 'uri', document: 'at-uri' },
    resource: { url: 'uri' }, organization: { url: 'uri', account: 'did' }, 'source-system': { url: 'uri' },
    'relationship-record': { subjectUri: 'uri', objectUri: 'uri' }, 'implementation-record': { relatedTrack: 'uri' },
  };
  for (const [t, fields] of Object.entries(formatted)) for (const [k, format] of Object.entries(fields)) assert.deepEqual(propsOf(t)[k], { type: 'string', format }, `${t}.${k}`);
  for (const [t, k] of [['encyclopedia-entry', 'relatedResources'], ['resource', 'relatedResources'], ['resource', 'relatedOptions'], ['track', 'concepts'], ['track', 'options']]) assert.deepEqual(propsOf(t)[k], { type: 'array', maxLength: 100, items: { type: 'string', format: 'at-uri' } }, `${t}.${k}`);
  for (const [t, k] of [['resource', 'source'], ['resource', 'via'], ['resource', 'card'], ['relationship-record', 'connection']]) assert.deepEqual(propsOf(t)[k], { type: 'ref', ref: 'com.atproto.repo.strongRef' }, `${t}.${k}`);
  assert.deepEqual(propsOf('resource').commonsPage, { type: 'string', maxLength: 10_000, maxGraphemes: 1000 }, 'A14: real ones are paths too');
  // P4: words, not addresses
  for (const [t, k] of [['resource', 'relatedConcepts'], ['concept-lineage', 'sourceTraditions'], ['encyclopedia-entry', 'subjects']]) assert.equal(propsOf(t)[k].items.format, undefined, `${t}.${k}`);
});

test('G7: what a record must have: title, publicUse and createdAt on the eleven, and each type’s own', () => {
  const own = { 'encyclopedia-entry': ['pageType'], 'claim-evidence': ['claim'], 'concept-lineage': [], resource: [], signal: ['signalType'], 'option-entry': ['category'], organization: [],
    'relationship-record': ['subject', 'predicate', 'object'], track: ['audience'], 'implementation-record': ['sourcePosition'], 'source-system': ['steward', 'returnPath'] };
  for (const [t, more] of Object.entries(own)) assert.deepEqual(requiredIn(t), ['title', 'publicUse', 'createdAt', ...more], t);
  assert.deepEqual(requiredIn('public-use-boundary'), ['tier']);
  for (const t of ALL_TYPES) for (const k of requiredIn(t)) assert.ok(k in propsOf(t), `${t} requires ${k}, which it does not list`);
});

test('A14: the second edition requires nothing the first did not, but the header’s three, and a block requires nothing', () => {
  for (const t of ALL_TYPES) {
    const before = generateLexicon(t, { authority: NEW }).defs.main.record.required.map((k) => nameOf(t, k));
    assert.deepEqual(requiredIn(t).filter((k) => !['title', 'publicUse', 'createdAt'].includes(k) && !before.includes(k)), [], t);
    for (const [at, p] of everyProperty(propsOf(t))) assert.equal(p.required, undefined, `${t}.${at}`);
  }
});

test('G8: every list of values is open', () => {
  for (const edition of [1, 2]) for (const doc of Object.values(generateAll({ authority: NEW, edition }))) assert.doesNotMatch(JSON.stringify(doc), /"enum":|"closed":|"const":/, doc.id);
  assert.ok(propsOf('signal').publicUse.knownValues.includes('internal-only'), 'a reader must recognise a value it refuses');
});

test('G9: every text has a format or both limits, never both and never neither; every list says how many', () => {
  for (const t of ALL_TYPES) for (const [at, p] of everyProperty(propsOf(t))) {
    const texts = p.type === 'string' ? [p] : p.type === 'array' ? [p.items] : [];
    if (p.type === 'array') assert.ok(p.maxLength === 50 || p.maxLength === 100, `${t}.${at}`);
    for (const s of texts) { if (s.format) assert.deepEqual([s.maxLength, s.maxGraphemes], [undefined, undefined], `${t}.${at}`); else assert.equal(s.maxLength, 10 * s.maxGraphemes, `${t}.${at}`); }
  }
  assert.equal(propsOf('signal').title.maxGraphemes, 300); assert.equal(propsOf('signal').function.maxGraphemes, 1000); assert.equal(propsOf('resource').summary.maxGraphemes, 10_000); assert.equal(propsOf('signal').tags.items.maxGraphemes, 1000);
});

test('G10: no type is called type; a source system has its systemType', () => {
  for (const t of ALL_TYPES) assert.equal('type' in propsOf(t), false, t);
  assert.ok(propsOf('source-system').systemType.knownValues.includes('forum'));
});

test('A5: no lexicon of either edition lists authors', () => {
  for (const edition of [1, 2]) for (const doc of Object.values(generateAll({ authority: NEW, edition }))) assert.equal('authors' in doc.defs.main.record.properties, false, doc.id);
});

// A1: the authority is a library's own setting. The vendored packages hold one default, in the script that writes edition 1's folder.
test('G14: no source file of the packages a library vendors holds an authority, but the generator script’s default', () => {
  const packages = join(here, '..', '..'); const found = [];
  for (const [pkg, dir] of ['toolkit-framework', 'org-os-kms', 'atproto-core'].flatMap((p) => [[p, 'src'], [p, 'scripts']])) {
    const root = join(packages, pkg, dir);
    if (!existsSync(root)) continue;
    for (const file of readdirSync(root, { recursive: true }).map(String).filter((x) => /\.(mjs|js|ts|json)$/.test(x))) {
      // a name that ends in .kb, however it is quoted: an authority written out
      for (const m of readFileSync(join(root, file), 'utf8').matchAll(/\b[a-z][a-z0-9-]*(?:\.[a-z0-9-]+)+\.kb\b/g)) found.push(`${pkg}/${dir}/${file}: ${m[0]}`);
    }
  }
  assert.deepEqual(found, [`toolkit-framework/scripts/gen-lexicons.mjs: ${AUTH}`]);
});
