import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PUBLISHABLE_TYPES, OPT_IN_TYPES, ALL_TYPES, PUBLISHABLE_PUBLIC_USE, publishableTypes, isPublishable, PRIVATE_FIELDS, publicView, publicProjection, withoutSourceNames } from '../src/publishable.mjs';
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

test('publicView keeps what the schema declares, less the editorial internals; nothing else; does not mutate', () => {
  const src = { title: 'A', notes: 'internal', work_order: 'wo-1', reviewed_by: 'Steward A', high_risk: false, provenance: { origin: 'o', surfaced_by: 'batch 2' }, url: 'u', zz_undeclared: 'z' };
  const out = publicView(src, { schema: 'resource' });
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
    const out = JSON.stringify(withoutSourceNames(o));
    assert.ok(!out.includes('Ana'), path);
    assert.ok(!JSON.stringify(publicView(o, { schema: 'claim-evidence' })).includes('Ana'), path);
    assert.ok(out.includes('synthesized') && out.includes('kept') && out.includes('"claim":"c"'), path);
    assert.deepEqual(o, before, 'the library’s own object is not touched');
  }
});
test('publicView: nor as the whole of another field, or of an item in a list; and what a note says is never cut', () => {
  const out = withoutSourceNames({ title: 'T', claim: `Read in sources/${NAME}.md, line 3`, evidence: `sources/${NAME}.md`, tags: ['soil', `sources/${NAME}.md`], more: { a: `./sources/${NAME}.md`, b: 'kept' } });
  assert.equal('evidence' in out, false); assert.deepEqual(out.tags, ['soil']); assert.deepEqual(out.more, { b: 'kept' });
  assert.equal(out.claim, `Read in sources/${NAME}.md, line 3`); // prose is the author's: a person reads it before it goes out
});
test('publicView: every other lineage and origin stays as it was', () => {
  for (const kept of ['repos/toolkit/docs/a.md', 'repos/toolkit/sources/a.md', 'https://example.org/sources/a', 'http://example.org/sources/a.md', 'at://did:plc:x/sources/1', 'resources/a.md', 'data-sources/a', 'Sources of water', 'sources', 'A book, 1999', 'ipfs://sources/x']) {
    const o = { title: 'T', source_lineage: kept, provenance: { origin: kept }, url: kept };
    assert.deepEqual(publicView(o, { schema: 'resource' }), o, kept);
  }
  const d = new Date(0); assert.deepEqual(withoutSourceNames({ title: 'T', last_reviewed: d, n: 1, f: false, z: null }), { title: 'T', last_reviewed: d, n: 1, f: false, z: null });
  assert.deepEqual(publicView({ title: 'T', last_reviewed: d, ai_assisted: false }), { title: 'T', last_reviewed: d, ai_assisted: false }, 'a date is a value, not a block');
});

// A path from someone's machine holds the name of their home folder, whatever folder it is in.
const HOME = 'ana-souza';
const MACHINE = [`/Users/${HOME}/Desktop/call.md`, `/home/${HOME}/call.md`, `~/${HOME}/call.md`, `~${HOME}/call.md`, `C:\\Users\\${HOME}\\call.md`, `c:/Users/${HOME}/call.md`, `\\\\server\\${HOME}\\call.md`, `file:///Users/${HOME}/call.md`, `file:/Users/${HOME}/call.md`, `/Volumes/${HOME}/call.md`, `/private/tmp/${HOME}/call.md`, `/mnt/${HOME}/call.md`, `/media/${HOME}/call.md`, ` /Users/${HOME}/a b.md (part 1/2)`];
test('publicView: a path from a machine never goes out, in the lineage or anywhere in the provenance, alone or in a sentence', () => {
  for (const path of MACHINE) for (const said of [path, `read from ${path.trim()}`, `"${path.trim()}"`, `(${path.trim()})`]) {
    const o = { title: 'T', claim: 'c', source_lineage: said, provenance: { origin: said, transformation: 'quoted', where: { file: said }, all: [said, 'kept'] } };
    const out = JSON.stringify(withoutSourceNames(o));
    assert.ok(!out.includes(HOME), said);
    assert.ok(!JSON.stringify(publicView(o, { schema: 'claim-evidence' })).includes(HOME), said); assert.ok(out.includes('quoted') && out.includes('kept'), said);
  }
});
test('publicView: nor as the whole of another field; and what a note says is not cut', () => {
  for (const path of MACHINE.filter((p) => !p.includes('('))) assert.deepEqual(withoutSourceNames({ title: 'T', evidence: path, tags: ['soil', path] }), { title: 'T', tags: ['soil'] }, path);
  const said = `Kept in /Users/${HOME}/Desktop, as they said`; assert.equal(publicView({ title: 'T', claim: said }, { schema: 'claim-evidence' }).claim, said);
});
test('publicView: what only looks like one stays', () => {
  for (const kept of ['/repos/toolkit/a.md', 'repos/home/a.md', 'https://example.org/Users/a', 'https://example.org/home/a.md', 'https://example.org/~ana/a', 'at://did:plc:x/home/1', 'File: the report of 1999', 'a/b: c', 'users/guide.md', 'about ~ 30 farms', '~30 farms', 'either/or', 'ipfs://home/x', 'doi:10.1/Users/x'])
    assert.deepEqual(publicView({ title: 'T', source_lineage: kept, provenance: { origin: kept }, evidence: kept }, { schema: 'claim-evidence' }), { title: 'T', source_lineage: kept, provenance: { origin: kept }, evidence: kept }, kept);
});

// 30 Nov, the breaks: every folder of a machine's that the rule names, by itself and in a sentence, as it is written and not.
for (const at of ['users', 'home', 'root', 'volumes', 'private', 'tmp', 'var', 'mnt', 'media']) test(`publicView: a path under /${at}/ goes out in neither the lineage nor the provenance`, () => {
  for (const path of [`/${at}/some-person/call.md`, `/${at.toUpperCase()}/some-person/call.md`, `\\${at}\\some-person\\call.md`]) for (const v of [path, `taken from ${path}`]) {
    const o = publicView({ title: 'T', source_lineage: v, provenance: { origin: v, transformation: 'synthesized' } });
    assert.equal(JSON.stringify(o).includes('some-person'), false, v); assert.equal(o.title, 'T');
  }
});

// ---- Line c, commit 2: the floor turned round (brief BRIEF-line-c-floor-and-show-rule §3). Invented entries only. ----
const CORE = ALL_TYPES;
const base = (t) => ({ title: 'An invented entry', type: t, public_use: 'ok-with-caveat', caveat: 'invented for a test' });

test('F1: a field the schema does not declare leaves with no type; declared, it leaves', () => {
  for (const t of CORE) {
    const out = publicView({ ...base(t), zz_undeclared: 'x' }, { schema: t });
    assert.equal('zz_undeclared' in out, false, t);
  }
  // the mutation: the same field, declared (a caller's keep stands in for a schema that declares it), appears
  assert.equal(publicView({ ...base('resource'), zz_undeclared: 'x' }, { schema: 'resource', keep: ['zz_undeclared'] }).zz_undeclared, 'x');
});

test('F3: with no schema, or one that cannot be loaded, only the shared header leaves; it never throws', () => {
  for (const schema of [undefined, 'no-such-schema', '', 42]) {
    const out = publicView({ title: 'T', type: 'resource', url: 'https://example.org/a', zz_undeclared: 'x' }, { schema });
    assert.deepEqual(out, { title: 'T', type: 'resource' }, String(schema));
  }
  assert.deepEqual(publicView(null), {}); assert.deepEqual(publicView(undefined, { schema: 'resource' }), {});
});

test('F4: a block keeps its declared shape less its private keys; an object nobody shaped leaves whole or not at all', () => {
  const out = publicView({ ...base('resource'), provenance: { origin: 'o', surfaced_by: 'batch 2', extra: 'e', notes: 'n' }, url: { href: 'https://example.org' } }, { schema: 'resource' });
  assert.deepEqual(out.provenance, { origin: 'o' });
  assert.equal('url' in out, false, 'an object where a string is declared');
  const lists = publicView({ ...base('resource'), related_concepts: ['a', { name: 'b' }], related_options: ['c'] }, { schema: 'resource' });
  assert.equal('related_concepts' in lists, false, 'a list holding an object'); assert.deepEqual(lists.related_options, ['c']);
});

test('F4: membership counts and never names: a key that lists members is dropped and said', () => {
  const { view, dropped } = publicProjection({ ...base('organization'), membership: { count: 12, as_of: '2026-01-01', criteria: 'dues paid', members: ['A Person'], names: 'A Person, B Person' } }, { schema: 'organization' });
  assert.deepEqual(view.membership, { count: 12, as_of: '2026-01-01', criteria: 'dues paid' });
  assert.equal(JSON.stringify(view).includes('Person'), false);
  assert.equal(dropped['membership.members'], 'undeclared'); assert.equal(dropped['membership.names'], 'undeclared');
});

test('F5: private wins over declared, and over a caller\'s keep', () => {
  for (const f of PRIVATE_FIELDS) {
    const out = publicView({ ...base('claim-evidence'), [f]: 'x' }, { schema: 'claim-evidence', keep: [f] });
    assert.equal(f in out, false, f);
  }
  assert.equal(PRIVATE_FIELDS.length, 13);
});

test('F6: the floor says what it left out and why, by name, never the value', () => {
  const { dropped } = publicProjection({ ...base('resource'), notes: 'secret words', zz_undeclared: 'other words', provenance: { origin: 'o', surfaced_by: 's' } }, { schema: 'resource' });
  assert.deepEqual(dropped, { notes: 'private', zz_undeclared: 'undeclared', 'provenance.surfaced_by': 'private' });
  assert.equal(JSON.stringify(dropped).includes('words'), false);
});

test('the source-name cut stays the last step: an undeclared field is dropped and a declared one holding a machine\'s path loses it', () => {
  const out = publicView({ ...base('claim-evidence'), zz_undeclared: 'x', source_lineage: '/Users/some-person/call.md', claim: 'c' }, { schema: 'claim-evidence' });
  assert.equal('zz_undeclared' in out, false); assert.equal('source_lineage' in out, false); assert.equal(out.claim, 'c');
});

// ---- Line c, commit 3: F8 (a steward names an organisation or a role) and F7 as changed 12 Dec (counted, never refused). ----
import { stewardAllowed, caveatMissing } from '../src/publishable.mjs';
test('F8: a steward leaves as an organisation that goes out or a listed role; a free name is dropped and said; a people list wins', () => {
  const named = ['Example Seed Cooperative', 'Field steward'];
  const view = (steward, people = []) => publicProjection({ ...base('encyclopedia-entry'), steward }, { schema: 'encyclopedia-entry', stewards: { named, people } });
  assert.equal(view('Example Seed Cooperative').view.steward, 'Example Seed Cooperative');
  assert.equal(view('Field steward').view.steward, 'Field steward');
  const free = view('Some Free Name'); assert.equal('steward' in free.view, false); assert.equal(free.dropped.steward, 'steward');
  assert.equal('steward' in view('Field steward', ['field steward']).view, false, 'a people list naming it wins, whatever the case');
  assert.equal('steward' in publicView({ ...base('encyclopedia-entry'), steward: 'Field steward' }, { schema: 'encyclopedia-entry' }), false, 'no lists: no steward (fail closed)');
  assert.equal(stewardAllowed('  Field steward ', { named }), true); assert.equal(stewardAllowed('', { named: [''] }), false);
});
test('F7 as changed: ok-with-caveat with no caveat is published and counted, never refused by the floor', () => {
  const { view, caveat_missing } = publicProjection({ title: 'T', type: 'resource', public_use: 'ok-with-caveat' }, { schema: 'resource' });
  assert.equal(view.public_use, 'ok-with-caveat'); assert.equal(caveat_missing, true);
  for (const caveat of ['', '   ']) assert.equal(caveatMissing({ public_use: 'ok-with-caveat', caveat }), true);
  assert.equal(publicProjection({ ...base('resource') }, { schema: 'resource' }).caveat_missing, false);
  assert.equal(caveatMissing({ public_use: 'reviewed-for-guidance' }), false);
});

// ---- Line c (ruled 12 Dec): what real libraries publish today keeps leaving, as optional declared fields. Invented values. ----
test('organisation: stage, status, links, place, network_affiliations, part_of and scale leave; links keeps only its handles', () => {
  const { view, dropped } = publicProjection({ title: 'An invented coop', type: 'organization', stage: 'active', status: 'listed', place: 'A valley',
    network_affiliations: ['A network'], part_of: 'A federation', scale: 'local',
    links: { x: 'https://x.example/coop', linkedin: 'https://linkedin.example/coop', instagram: 'https://ig.example/coop', telegram: 'https://t.example/coop', founder: 'A Person' } }, { schema: 'organization' });
  for (const k of ['stage', 'status', 'place', 'network_affiliations', 'part_of', 'scale']) assert.ok(k in view, k);
  assert.deepEqual(Object.keys(view.links).sort(), ['instagram', 'linkedin', 'telegram', 'x']);
  assert.equal(dropped['links.founder'], 'undeclared'); assert.equal(JSON.stringify(view).includes('A Person'), false);
  for (const k of ['owner', 'lead_consent', 'source_ref', 'coords']) assert.equal(k in publicView({ title: 'C', type: 'organization', [k]: 'x' }, { schema: 'organization' }), false, `${k} still stops`);
});
test('source system url_aliases, resource podcast_episode and commons_page, and an opted-in boundary\'s title, type and source_lineage leave', () => {
  assert.deepEqual(publicView({ title: 'S', type: 'blog', url_aliases: ['https://a.example'] }, { schema: 'source-system' }).url_aliases, ['https://a.example']);
  const r = publicView({ title: 'R', type: 'resource', podcast_episode: 'https://p.example/1', commons_page: 'https://c.example/r' }, { schema: 'resource' });
  assert.equal(r.podcast_episode, 'https://p.example/1'); assert.equal(r.commons_page, 'https://c.example/r');
  assert.deepEqual(publicView({ tier: 'public', title: 'B', type: 'public-use-boundary', source_lineage: 'A report, 2024' }, { schema: 'public-use-boundary' }),
    { tier: 'public', title: 'B', type: 'public-use-boundary', source_lineage: 'A report, 2024' });
  assert.equal('source_lineage' in publicView({ tier: 'public', source_lineage: '/Users/someone/notes.md' }, { schema: 'public-use-boundary' }), false, 'the source-name cut still runs last');
});

// 30 Nov, the breaks: every folder of a machine's that the rule names, by itself and in a sentence, as it is written and not.
for (const at of ['users', 'home', 'root', 'volumes', 'private', 'tmp', 'var', 'mnt', 'media']) test(`publicView: a path under /${at}/ goes out in neither the lineage nor the provenance`, () => {
  for (const path of [`/${at}/some-person/call.md`, `/${at.toUpperCase()}/some-person/call.md`, `\\${at}\\some-person\\call.md`]) for (const v of [path, `taken from ${path}`]) {
    const o = publicView({ title: 'T', source_lineage: v, provenance: { origin: v, transformation: 'synthesized' } });
    assert.equal(JSON.stringify(o).includes('some-person'), false, v); assert.equal(o.title, 'T');
  }
});
