// packages/toolkit-framework/test/record-checks.test.mjs — what a record of the second edition is held to (AT 4a, commit 5):
// its formats, its limits and what it must have. Invented entries only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateAll, generateLexicon, nsidFor, toRecord, validateRecord } from '../src/lexicon.mjs';
import { formatProblem, graphemes } from '../src/formats.mjs';
import { ALL_TYPES } from '../src/publishable.mjs';
import { AUTH, CID, CID2, at, full, header } from './fixtures/invented-entries.mjs';

const DOCS = generateAll({ authority: AUTH, edition: 2 });
const docOf = (schema) => DOCS[nsidFor(schema, AUTH)];
const DAY = '2026-05-01T10:00:00.000Z';
const hashes = new Map([[header.sourceUri, CID], [header.viaUri, CID2]]);
const ends = { subjectUri: at('organization', 'a1'), objectUri: at('organization', 'b1') };
const record = (schema) => toRecord(full(schema), nsidFor(schema, AUTH), { schema, edition: 2, stewards: { named: [header.steward] },
  record: { hashes, ends, ...(schema === 'public-use-boundary' ? {} : { createdAt: DAY, document: 'at://did:plc:inventedpeer000000000000/site.standard.document/3jzfcijpj2z2a' }) } });
const said = (schema, change) => validateRecord({ ...record(schema), ...change }, docOf(schema)).errors;

test('every full invented entry, through the floor and the map, is a valid record of its type', () => {
  for (const schema of ALL_TYPES) assert.deepEqual(validateRecord(record(schema), docOf(schema)), { ok: true, errors: [] }, schema);
});

test('G7: a record without one thing it must have is refused by that name, one at a time', () => {
  for (const schema of ALL_TYPES) for (const k of docOf(schema).defs.main.record.required) {
    const r = record(schema); delete r[k];
    assert.deepEqual(validateRecord(r, docOf(schema)).errors, [`missing required field: ${k}`], `${schema}.${k}`);
  }
  // A14: what the first edition did not ask for, nor does this one
  assert.deepEqual(said('resource', { url: undefined }), []); assert.deepEqual(said('signal', { provenance: { adaptedFrom: 'An older one' } }), []);
});

test('G6: one wrong value for each format is refused, by its field and never its value', () => {
  const wrong = [
    ['signal', 'lastReviewed', '2026-03-09', /^lastReviewed must be a date and time/], ['signal', 'createdAt', 'in spring', /^createdAt must be a date and time/],
    ['resource', 'url', 'example.org/seeds', /^url must be a whole address/], ['signal', 'sourceUrl', 'a book', /^sourceUrl must be a whole address/],
    ['implementation-record', 'relatedTrack', 'the first track', /^relatedTrack must be a whole address/], ['relationship-record', 'subjectUri', 'Seed store', /^subjectUri must be/], ['relationship-record', 'objectUri', 'x y', /^objectUri must be/],
    ['signal', 'document', 'https://example.org/doc', /^document must be a record's address/], ['track', 'concepts', [at('conceptLineage', 'c1'), 'seed bank'], /^concepts\[1\] must be a record's address/],
    ['organization', 'account', 'example.org', /^account must be an account's DID/],
    ['signal', 'source', { uri: header.sourceUri }, /^source must be a record's address with its hash/], ['signal', 'via', header.viaUri, /^via must be/], ['resource', 'card', { cid: CID }, /^card must be/], ['relationship-record', 'connection', { uri: 'https://example.org', cid: CID }, /^connection must be/],
  ];
  for (const [schema, k, v, says] of wrong) {
    const errors = said(schema, { [k]: v });
    assert.equal(errors.length, 1, `${schema}.${k}`); assert.match(errors[0], says);
    for (const part of [v].flat()) if (typeof part === 'string') assert.ok(!errors[0].includes(part), `${schema}.${k}: the value is repeated`);
  }
  assert.deepEqual(said('organization', { account: 'did:plc:inventedpeer000000000000' }), []);
  assert.deepEqual(said('resource', { commonsPage: '/k/seed-store' }), []);
  assert.deepEqual(said('resource', { card: { uri: at('signal', 'a'), cid: CID } }), []);
});

test('the formats as the rule reads: what each takes and what it does not', () => {
  const cases = {
    datetime: [['2026-03-09T00:00:00.000Z', '2026-03-09T00:00:00Z', '2026-03-09T10:30:00.123456+02:00', '2024-02-29T00:00:00Z'], ['2026-03-09', '2026-03-09T00:00:00', '2026-02-30T00:00:00Z', '2025-02-29T00:00:00Z', '2026-13-01T00:00:00Z', '2026-03-09T25:00:00Z', '2026-03-09T00:00:00-00:00', '2026-03-09 00:00:00Z', '']],
    uri: [['https://example.org', 'mailto:a@example.org', 'at://did:plc:inventedpeer000000000000', 'urn:isbn:0000000000'], ['example.org', '/a/page', 'https://', 'https://example.org/a b', 'see https://example.org']],
    'at-uri': [[at('resource', 'r1'), 'at://example.org/example.invented.kb.resource/r1', 'at://did:plc:inventedpeer000000000000'], ['https://example.org', 'at://', 'at://did:plc:inventedpeer000000000000/notatype/r1', `${at('resource', 'r1')}/more`, at('resource', 'a b'), at('resource', '..'), `${at('resource', 'r1')}#part`]],
    did: [['did:plc:inventedpeer000000000000', 'did:web:example.org'], ['did:plc:', 'plc:abc', 'did:PLC:abc', 'did:web:example.org/path', 'example.org']],
    cid: [[CID, CID2], ['', 'a b c d e f g', 'short']],
  };
  for (const [format, [good, bad]] of Object.entries(cases)) {
    for (const v of good) assert.equal(formatProblem(format, v), null, `${format}: ${v}`);
    for (const v of bad) assert.notEqual(formatProblem(format, v), null, `${format}: ${v}`);
    for (const v of [null, 3, {}]) assert.notEqual(formatProblem(format, v), null, format);
  }
  assert.equal(formatProblem('a-format-nobody-knows', 'x'), null);
});

test('G9: one over each limit is refused, the limit itself is not', () => {
  const limits = [['signal', 'title', 300], ['signal', 'function', 1000], ['resource', 'summary', 10_000], ['signal', 'publicUse', 1000]];
  for (const [schema, k, n] of limits) { assert.deepEqual(said(schema, { [k]: 'a'.repeat(n) }), [], k); assert.deepEqual(said(schema, { [k]: 'a'.repeat(n + 1) }), [`${k} is longer than ${n} characters`]); }
  assert.deepEqual(said('signal', { tags: ['a'.repeat(1000)] }), []); assert.deepEqual(said('signal', { tags: ['a'.repeat(1001)] }), ['tags[0] is longer than 1000 characters']);
  assert.deepEqual(said('signal', { tags: Array(50).fill('a') }), []); assert.deepEqual(said('signal', { tags: Array(51).fill('a') }), ['tags has 51 items, and may have 50']);
  assert.deepEqual(said('track', { concepts: Array(101).fill(at('conceptLineage', 'c1')) }), ['concepts has 101 items, and may have 100']);
  assert.deepEqual(said('signal', { provenance: { origin: 'a'.repeat(1001) } }), ['provenance.origin is longer than 1000 characters']);
});

test('G9: a character is what a reader sees, in any script, and the bytes are counted too', () => {
  const family = '👩‍👩‍👧‍👦'; // one drawing, seven code points, 25 bytes
  assert.equal(graphemes(family), 1); assert.equal(graphemes('é'), 1); assert.equal(graphemes('நி'), 1); assert.equal(graphemes('種を守る'), 4); assert.equal(graphemes(''), 0);
  assert.deepEqual(said('signal', { title: 'é'.repeat(300) }), [], 'three hundred accented letters, six hundred code points');
  assert.deepEqual(said('signal', { title: '種'.repeat(300) }), []); assert.deepEqual(said('signal', { title: '種'.repeat(301) }), ['title is longer than 300 characters']);
  assert.deepEqual(said('signal', { title: family.repeat(120) }), [], '120 drawings are 3,000 bytes');
  assert.deepEqual(said('signal', { title: family.repeat(121) }), ['title is longer than 3000 bytes']);
});

test('edition 1 is asked what it was asked: a plain type and what is required, with no format and no limit', () => {
  const doc = generateLexicon('resource', { authority: AUTH });
  const r = { $type: doc.id, title: 'a'.repeat(5000), type: 'resource', url: 'not an address', last_reviewed: 'in spring', provenance: { adapted_from: 'x' }, tags: Array(200).fill('a') };
  assert.deepEqual(validateRecord(r, doc), { ok: true, errors: [] });
});

test('a lexicon that is somebody else’s is asked the plain types only when the caller says so', () => {
  const doc = { lexicon: 1, id: 'example.invented.shared', defs: { main: { type: 'record', record: { type: 'object', required: ['name'], properties: { name: { type: 'string', maxGraphemes: 3, maxLength: 30 }, when: { type: 'string', format: 'datetime' } } } } } };
  const r = { $type: doc.id, name: 'longer', when: 'in spring' };
  assert.equal(validateRecord(r, doc).errors.length, 2); assert.deepEqual(validateRecord(r, doc, { formats: false }), { ok: true, errors: [] });
  assert.deepEqual(validateRecord({ $type: doc.id, name: 4 }, doc, { formats: false }).errors, ['name must be a string']);
});

// A4: the floor first, on the file's names; then the map. Both are the one call the publish makes.
test('A4, A5: a private field, a steward who is a person, an author and an undeclared field reach no record by the map', () => {
  const entry = { ...full('resource'), notes: 'kept here', review_needs: 'kept here', authors: ['Zelda Quillfeather'], zz_undeclared: 'kept here', steward: 'Zelda Quillfeather', provenance: { ...header.provenance, surfaced_by: 'Zelda Quillfeather' } };
  const r = toRecord(entry, nsidFor('resource', AUTH), { schema: 'resource', edition: 2, stewards: { named: [], people: ['Zelda Quillfeather'] }, record: { createdAt: DAY, hashes } });
  const text = JSON.stringify(r);
  assert.ok(!text.includes('Quillfeather') && !text.includes('kept here'), Object.keys(r).join(', '));
  for (const k of ['steward', 'authors', 'notes', 'reviewNeeds', 'review_needs', 'zzUndeclared', 'zz_undeclared']) assert.equal(k in r, false, k);
  assert.equal(r.title, header.title); assert.deepEqual(validateRecord(r, docOf('resource')), { ok: true, errors: [] });
});
