import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PUBLISHABLE_TYPES, OPT_IN_TYPES, ALL_TYPES, PUBLISHABLE_PUBLIC_USE, publishableTypes, isPublishable, PRIVATE_FIELDS, publicView } from '../src/publishable.mjs';
import { listSchemas, loadSchema, schemaFields, validateObject } from '../src/index.mjs';

test('default set is 10 schemas, never person; opt-in adds source-system + public-use-boundary', () => {
  assert.equal(PUBLISHABLE_TYPES.length, 10);
  assert.ok(!ALL_TYPES.includes('person'));
  assert.deepEqual(OPT_IN_TYPES, ['source-system', 'public-use-boundary']);
  for (const t of ALL_TYPES) assert.ok(listSchemas().includes(t), `schema missing: ${t}`);
});

test('every PUBLISHABLE_PUBLIC_USE value is a real axis value', () => {
  const axis = loadSchema('review-maturity').axes.public_use.values;
  for (const v of PUBLISHABLE_PUBLIC_USE) assert.ok(axis.includes(v), v);
});

test('publishableTypes composes opt-in/opt-out; refuses person and unknown', () => {
  assert.equal(publishableTypes({}).length, 10);
  const t = publishableTypes({ publish: { types_opt_in: ['source-system'], types_opt_out: ['signal'] } });
  assert.ok(t.includes('source-system') && !t.includes('signal'));
  assert.throws(() => publishableTypes({ publish: { types_opt_in: ['person'] } }), /person/);
  assert.throws(() => publishableTypes({ publish: { types_opt_in: ['nope'] } }), /unknown/);
});

test('isPublishable is keyed on schema, not object.type', () => {
  const ok = 'ok-with-caveat';
  assert.equal(isPublishable({ type: 'resource', public_use: ok }), true);
  assert.equal(isPublishable({ type: 'resource', public_use: 'internal-only' }), false);
  assert.equal(isPublishable({ type: 'resource' }), false);
  assert.equal(isPublishable(null), false);
  assert.equal(isPublishable({ type: 'resource', public_use: ok, maturity: 'raw' }), true, 'maturity is not part of the floor');
  const card = { type: 'blog', public_use: ok };
  assert.equal(isPublishable(card, { schema: 'source-system' }), false);
  assert.equal(isPublishable(card, { schema: 'source-system', types: publishableTypes({ publish: { types_opt_in: ['source-system'] } }) }), true);
  assert.equal(isPublishable({ tier: 'x', public_use: ok }, { schema: 'public-use-boundary' }), false);
  assert.equal(isPublishable({ title: 'x', public_use: ok }, { schema: 'person' }), false);
});

test('publicView strips editorial internals, keeps everything else, does not mutate', () => {
  const src = { title: 'A', notes: 'internal', work_order: 'wo-1', reviewed_by: 'Steward A', high_risk: false, provenance: { origin: 'o', surfaced_by: 'batch 2' }, url: 'u' };
  const out = publicView(src);
  assert.deepEqual(out, { title: 'A', provenance: { origin: 'o' }, url: 'u' });
  assert.equal(src.notes, 'internal');
  for (const f of ['notes', 'work_order', 'reviewed_by', 'review_needs', 'high_risk', 'consent_note', 'additional_provenance']) assert.ok(PRIVATE_FIELDS.includes(f), f);
});

test('identity + provenance fields exist on every default publishable schema', () => {
  for (const t of PUBLISHABLE_TYPES) { const f = schemaFields(t); for (const k of ['id', 'grc20Id', 'sourceUri', 'viaUri']) assert.ok(f[k], `${t} lacks ${k}`); }
  assert.equal(validateObject('resource', { title: 'x', type: 'resource', id: 'a-b', grc20Id: 'c', sourceUri: 'at://d/e/f' }).valid, true);
});

// D3: `held` is the one maturity the floor refuses. It is what an origin retraction sets
// (and what an operator sets to withhold), so an object that turns held must stop publishing
// even though its public_use still clears the floor. Every other maturity stays out of the floor.
test('isPublishable refuses a held object even when public_use clears the floor; other maturities still pass', () => {
  const ok = 'ok-with-caveat';
  assert.equal(isPublishable({ type: 'resource', public_use: ok, maturity: 'held' }), false);
  for (const maturity of ['raw', 'plausible', 'field-informed', 'reviewed']) {
    assert.equal(isPublishable({ type: 'resource', public_use: ok, maturity }), true, maturity);
  }
});

// A file a library was loaded from stays on its machine (sources/, out of git), and so does its name: a transcript's name may
// hold a person. The library keeps it; no projection lets it out.
const NAME = 'call with Ana about money';
const FORMS = [`sources/${NAME}.md`, `./sources/${NAME}.md`, `/sources/${NAME}.md`, `sources\\${NAME}.md`, `Sources/${NAME}.md`, ` sources/${NAME}.md `, `sources/${NAME}.md (part 1/2)`, `file:sources/${NAME}.md`, `file:///home/x/lib/sources/${NAME}.md`, `/home/x/lib/sources/${NAME}.md`, `~/lib/sources/${NAME}.md`, `C:\\lib\\sources\\${NAME}.md`, `from sources/${NAME}.md`];
test('publicView: a path under sources/ never goes out, in any form, in the lineage or anywhere in the provenance', () => {
  for (const path of FORMS) {
    const o = { title: 'T', type: 'claim-evidence', claim: 'c', source_lineage: path, provenance: { origin: path, transformation: 'synthesized', authorship: 'ai-assisted', where: { file: path }, all: [path, 'kept'] } };
    const before = structuredClone(o);
    const out = JSON.stringify(publicView(o));
    assert.ok(!out.includes('Ana'), path);
    assert.ok(out.includes('synthesized') && out.includes('kept') && out.includes('"claim":"c"'), path);
    assert.deepEqual(o, before, 'the library’s own object is not touched');
  }
});
test('publicView: nor as the whole of another field, or of an item in a list; and what a note says is never cut', () => {
  const out = publicView({ title: 'T', claim: `Read in sources/${NAME}.md, line 3`, evidence: `sources/${NAME}.md`, tags: ['soil', `sources/${NAME}.md`], more: { a: `./sources/${NAME}.md`, b: 'kept' } });
  assert.equal('evidence' in out, false); assert.deepEqual(out.tags, ['soil']); assert.deepEqual(out.more, { b: 'kept' });
  assert.equal(out.claim, `Read in sources/${NAME}.md, line 3`); // prose is the author's: a person reads it before it goes out
});
test('publicView: every other lineage and origin stays as it was', () => {
  for (const kept of ['repos/toolkit/docs/a.md', 'repos/toolkit/sources/a.md', 'https://example.org/sources/a', 'http://example.org/sources/a.md', 'at://did:plc:x/sources/1', 'resources/a.md', 'data-sources/a', 'Sources of water', 'sources', 'A book, 1999', 'ipfs://sources/x']) {
    const o = { title: 'T', source_lineage: kept, provenance: { origin: kept }, url: kept };
    assert.deepEqual(publicView(o), o, kept);
  }
  const d = new Date(0); assert.deepEqual(publicView({ title: 'T', last_reviewed: d, n: 1, f: false, z: null }), { title: 'T', last_reviewed: d, n: 1, f: false, z: null });
});

// A path from someone's machine holds the name of their home folder, whatever folder it is in.
const HOME = 'ana-souza';
const MACHINE = [`/Users/${HOME}/Desktop/call.md`, `/home/${HOME}/call.md`, `~/${HOME}/call.md`, `~${HOME}/call.md`, `C:\\Users\\${HOME}\\call.md`, `c:/Users/${HOME}/call.md`, `\\\\server\\${HOME}\\call.md`, `file:///Users/${HOME}/call.md`, `file:/Users/${HOME}/call.md`, `/Volumes/${HOME}/call.md`, `/private/tmp/${HOME}/call.md`, `/mnt/${HOME}/call.md`, `/media/${HOME}/call.md`, ` /Users/${HOME}/a b.md (part 1/2)`];
test('publicView: a path from a machine never goes out, in the lineage or anywhere in the provenance, alone or in a sentence', () => {
  for (const path of MACHINE) for (const said of [path, `read from ${path.trim()}`, `"${path.trim()}"`, `(${path.trim()})`]) {
    const o = { title: 'T', claim: 'c', source_lineage: said, provenance: { origin: said, transformation: 'quoted', where: { file: said }, all: [said, 'kept'] } };
    const out = JSON.stringify(publicView(o));
    assert.ok(!out.includes(HOME), said); assert.ok(out.includes('quoted') && out.includes('kept'), said);
  }
});
test('publicView: nor as the whole of another field; and what a note says is not cut', () => {
  for (const path of MACHINE.filter((p) => !p.includes('('))) assert.deepEqual(publicView({ title: 'T', evidence: path, tags: ['soil', path] }), { title: 'T', tags: ['soil'] }, path);
  const said = `Kept in /Users/${HOME}/Desktop, as they said`; assert.equal(publicView({ title: 'T', claim: said }).claim, said);
});
test('publicView: what only looks like one stays', () => {
  for (const kept of ['/repos/toolkit/a.md', 'repos/home/a.md', 'https://example.org/Users/a', 'https://example.org/home/a.md', 'https://example.org/~ana/a', 'at://did:plc:x/home/1', 'File: the report of 1999', 'a/b: c', 'users/guide.md', 'about ~ 30 farms', '~30 farms', 'either/or', 'ipfs://home/x', 'doi:10.1/Users/x'])
    assert.deepEqual(publicView({ title: 'T', source_lineage: kept, provenance: { origin: kept }, evidence: kept }), { title: 'T', source_lineage: kept, provenance: { origin: kept }, evidence: kept }, kept);
});

// 30 Nov, the breaks: every folder of a machine's that the rule names, by itself and in a sentence, as it is written and not.
for (const at of ['users', 'home', 'root', 'volumes', 'private', 'tmp', 'var', 'mnt', 'media']) test(`publicView: a path under /${at}/ goes out in neither the lineage nor the provenance`, () => {
  for (const path of [`/${at}/some-person/call.md`, `/${at.toUpperCase()}/some-person/call.md`, `\\${at}\\some-person\\call.md`]) for (const v of [path, `taken from ${path}`]) {
    const o = publicView({ title: 'T', source_lineage: v, provenance: { origin: v, transformation: 'synthesized' } });
    assert.equal(JSON.stringify(o).includes('some-person'), false, v); assert.equal(o.title, 'T');
  }
});
