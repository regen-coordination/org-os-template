// packages/toolkit-framework/test/record-map.test.mjs — the one field map of the types' second edition (AT 4a, commit 2):
// every declared field has a name in a record, and a file's fields come back from it. Invented entries only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BLOCKS, HEADER, MAPPED_TYPES, RECORD_ONLY, TYPES, editionOf, isMapped, nameOf, readRecord, recordField, recordOnly, requiredOf, schemaOfName, toEdition2 } from '../src/record-map.mjs';
import { flattenSchema, nsidFor } from '../src/lexicon.mjs';
import { ALL_TYPES, PRIVATE_FIELDS } from '../src/publishable.mjs';
import { AUTH, CID, CID2, full, header } from './fixtures/invented-entries.mjs';

const hashes = new Map([[header.sourceUri, CID], [header.viaUri, CID2]]);
const record = (schema, view = full(schema), more = {}) => ({ $type: nsidFor(schema, AUTH), ...toEdition2(view, { schema, createdAt: '2026-05-01T10:00:00.000Z', hashes, ...more }) });

test('G1: every field a schema declares, less the private ones, is in the map or named as dropped; the map names no field no schema declares', () => {
  for (const schema of ALL_TYPES) {
    const declared = Object.keys(flattenSchema(schema).fields).filter((k) => !PRIVATE_FIELDS.includes(k));
    for (const k of declared) {
      assert.notEqual(recordField(schema, k), undefined, `${schema}.${k} is in no map: name it in src/record-map.mjs`);
      if (recordField(schema, k) === null) assert.equal(k, 'type', `${schema}.${k} is dropped, and only type may be`);
    }
    for (const k of Object.keys(TYPES[schema])) assert.ok(declared.includes(k), `${schema}.${k} is in the map and no schema declares it`);
  }
  assert.deepEqual([...MAPPED_TYPES].sort(), [...ALL_TYPES].sort());
  const head = Object.keys(flattenSchema('frontmatter').fields).filter((k) => !PRIVATE_FIELDS.includes(k));
  assert.deepEqual(Object.keys(HEADER).sort(), head.sort());
  assert.equal(recordField('source-system', 'type').to, 'systemType'); assert.equal(recordField('resource', 'zz_new_field'), undefined);
});

test('G1: a block’s fields too, less the ones its schema holds private', () => {
  for (const [shape, map] of Object.entries(BLOCKS)) {
    const held = shape === 'provenance' ? ['surfaced_by'] : [];
    assert.deepEqual(Object.keys(map).sort(), Object.keys(flattenSchema(shape).fields).filter((k) => !held.includes(k)).sort(), shape);
  }
});

test('no two fields of a file have one name in a record, and none takes a name only a record has', () => {
  for (const schema of ALL_TYPES) {
    const names = Object.keys(flattenSchema(schema).fields).filter((k) => !PRIVATE_FIELDS.includes(k)).map((k) => nameOf(schema, k)).filter((n) => n !== null);
    names.push(...Object.keys(recordOnly(schema)));
    assert.equal(new Set(names).size, names.length, `${schema}: ${names.filter((n, i) => names.indexOf(n) !== i).join(', ')}`);
  }
});

test('the invented entries are whole: one value for every field the map has', () => {
  for (const schema of ALL_TYPES) for (const k of Object.keys(flattenSchema(schema).fields)) if (!PRIVATE_FIELDS.includes(k)) assert.ok(k in full(schema), `${schema}.${k}`);
});

test('G2: file → record → file gives the file’s fields back, for every type', () => {
  for (const schema of ALL_TYPES) {
    const back = readRecord(record(schema), schema);
    assert.equal(back.edition, 2, schema); assert.deepEqual(back.object, full(schema), schema); assert.deepEqual(back.unverified, [], schema);
  }
});

test('G2, the stated exceptions: a bare day comes back as the same day, one subject as one subject, several as several', () => {
  const r = record('signal');
  assert.equal(r.lastReviewed, '2026-03-09T00:00:00.000Z'); assert.equal(r.updated, '2026-04-01T00:00:00.000Z');
  assert.equal(readRecord(r, 'signal').object.last_reviewed, '2026-03-09');
  const moment = record('signal', { ...full('signal'), last_reviewed: '2026-03-09T10:30:00Z' });
  assert.equal(readRecord(moment, 'signal').object.last_reviewed, '2026-03-09T10:30:00Z', 'a moment stays a moment');
  assert.equal(record('signal', { ...full('signal'), last_reviewed: new Date('2026-03-09') }).lastReviewed, '2026-03-09T00:00:00.000Z', 'a day a file holds without quotes');
  const several = record('signal', { ...full('signal'), domain: ['seed-keeping', 'water'] });
  assert.deepEqual(several.subjects, ['seed-keeping', 'water']); assert.deepEqual(readRecord(several, 'signal').object.domain, ['seed-keeping', 'water']);
});

test('G2, the stated exceptions: createdAt and document are in no file', () => {
  const r = record('signal', full('signal'), { document: 'at://did:plc:inventedpeer000000000000/site.standard.document/3jzfcijpj2z2a' });
  assert.equal(r.createdAt, '2026-05-01T10:00:00.000Z'); assert.ok(r.document);
  const back = readRecord(r, 'signal').object;
  for (const k of Object.keys(RECORD_ONLY.header)) assert.equal(k in back, false, k);
});

test('G10: the header’s type is in no record; a source system’s own type is its systemType, and comes back', () => {
  for (const schema of ALL_TYPES) assert.equal('type' in record(schema), false, schema);
  assert.equal(record('source-system').systemType, 'forum'); assert.equal(readRecord(record('source-system'), 'source-system').object.type, 'forum');
  assert.equal('systemType' in record('resource'), false); assert.equal(readRecord(record('resource'), 'resource').object.type, 'resource');
});

test('G11: one domain is a list of one subject; a list is the whole list', () => {
  assert.deepEqual(record('resource').subjects, ['seed-keeping']);
  assert.deepEqual(record('resource', { ...full('resource'), domain: ['a', 'b', 'c'] }).subjects, ['a', 'b', 'c']);
  assert.equal('domain' in record('resource'), false);
});

test('G12: provenance is its four fields, and never who brought the note up', () => {
  const r = record('signal', { ...full('signal'), provenance: { ...header.provenance, surfaced_by: 'Zelda Quillfeather' } });
  assert.deepEqual(r.provenance, { origin: 'An invented field book', adaptedFrom: 'An older one', transformation: 'summarized', authorship: 'human-authored' });
});

test('an address with its hash is a reference; an origin with no hash is sourceUrl, and says it is unverified; a copy’s address with none does not go out', () => {
  const r = record('resource');
  assert.deepEqual(r.source, { uri: header.sourceUri, cid: CID }); assert.deepEqual(r.via, { uri: header.viaUri, cid: CID2 }); assert.equal('sourceUrl' in r, false);
  const bare = record('resource', full('resource'), { hashes: undefined });
  assert.equal(bare.sourceUrl, header.sourceUri); assert.equal('source' in bare, false); assert.equal('via' in bare, false);
  const back = readRecord(bare, 'resource'); assert.equal(back.object.sourceUri, header.sourceUri); assert.deepEqual(back.unverified, ['sourceUri']);
  const web = record('resource', { ...full('resource'), sourceUri: 'https://example.org/kb/a.json', viaUri: undefined });
  assert.equal(web.sourceUrl, 'https://example.org/kb/a.json'); assert.deepEqual(readRecord(web, 'resource').unverified, [], 'a web address is what it is');
});

test('an empty value is not published, and a number where text is asked is its text', () => {
  const r = record('organization', { ...full('organization'), url: '', last_reviewed: ' ', tags: ['', null, 2026], network_affiliations: [], founded: 2019, provenance: { origin: '' } });
  for (const k of ['url', 'lastReviewed', 'networkAffiliations', 'provenance']) assert.equal(k in r, false, k);
  assert.deepEqual(r.tags, ['2026']); assert.equal(r.founded, '2019');
});

test('A2: a record is edition 2 by publicUse, edition 1 by public_use or by neither, and nothing when it says both', () => {
  assert.equal(editionOf({ publicUse: 'ok-with-caveat' }, 'resource'), 2); assert.equal(editionOf({ public_use: 'ok-with-caveat' }, 'resource'), 1);
  assert.equal(editionOf({ title: 'a record from before either was asked' }, 'resource'), 1);
  assert.equal(editionOf({ publicUse: 'ok-with-caveat', public_use: 'internal-only' }, 'resource'), null); assert.equal(editionOf({ publicUse: 'ok-with-caveat', public_use: 'ok-with-caveat' }, 'resource'), null);
  for (const v of [null, undefined, 'text', []]) assert.equal(editionOf(v, 'resource'), null);
  assert.equal(readRecord({ publicUse: 'x', public_use: 'x' }, 'resource'), null);
});

test('A2: the one type with no public use is told by the fields the editions spell differently', () => {
  assert.equal(editionOf({ tier: 'public', sourceLineage: 'a' }, 'public-use-boundary'), 2); assert.equal(editionOf({ tier: 'public', review_type: 'a' }, 'public-use-boundary'), 1);
  assert.equal(editionOf({ tier: 'public', title: 'reads the same in both' }, 'public-use-boundary'), 1); assert.equal(editionOf({ reviewType: 'a', source_lineage: 'b' }, 'public-use-boundary'), null);
});

test('R1: the same entry as a record in each edition reads as the same object, but for what is unverified', () => {
  for (const schema of ALL_TYPES) {
    const one = readRecord({ $type: nsidFor(schema, AUTH), ...full(schema) }, schema); const two = readRecord(record(schema), schema);
    assert.deepEqual(two.object, one.object, schema); assert.equal(one.edition, 1);
    assert.deepEqual(one.unverified, schema === 'public-use-boundary' ? [] : ['sourceUri', 'viaUri'], schema); assert.deepEqual(two.unverified, [], schema);
  }
});

test('R3: an edition-2 field no schema knows is read without it', () => {
  const back = readRecord({ ...record('resource'), zzNewField: 'x', shelfLife: 3 }, 'resource');
  assert.deepEqual(back.object, full('resource'));
});

test('an extension pack’s fields: camelCase out, its own names back when it says which', () => {
  const r = { publicUse: 'ok-with-caveat', ...toEdition2({ unit_code: 'u1', layer_refs: ['a'] }, { schema: 'invented-pack-type' }) };
  assert.equal(r.unitCode, 'u1'); assert.deepEqual(r.layerRefs, ['a']); assert.equal(isMapped('invented-pack-type'), false); assert.equal(requiredOf('invented-pack-type'), undefined);
  const back = readRecord(r, 'invented-pack-type', { fields: ['unit_code', 'layer_refs'] }).object;
  assert.equal(back.unit_code, 'u1'); assert.deepEqual(back.layer_refs, ['a']);
});

test('the map imports nothing, so a page can take it without the toolkit', () => {
  const src = readFileSync(new URL('../src/record-map.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /^\s*import\s/m); assert.doesNotMatch(src, /\bimport\(/); assert.doesNotMatch(src, /\bBuffer\b|\bprocess\b/);
  assert.equal(schemaOfName('encyclopediaEntry'), 'encyclopedia-entry');
});

test('the AI mark is never cleared by a spelling: the files’ own in an edition-2 record still counts, and nothing else so spelled does', () => {
  const back = readRecord({ publicUse: 'reviewed-for-explanation', title: 'T', maturity: 'reviewed', ai_assisted: true, last_reviewed: '2026-03-09', domain: 'soil' }, 'resource');
  assert.deepEqual(back.object, { title: 'T', maturity: 'reviewed', public_use: 'reviewed-for-explanation', ai_assisted: true, type: 'resource' });
});
