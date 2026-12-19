// packages/org-os-kms/test/edition-2-publish.test.mjs — a library that asks for the types' second edition (AT 4a, P1 to P9): its files
// are as they were, and its plan is the new records. Invented entries, accounts and hosts; no network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import yaml from 'js-yaml';
import { OPS } from '../src/ops.mjs';
import { planPublish, applyPublish } from '../src/atproto/publish.mjs';
import { knownHashes, readCursors } from '../src/cursors.mjs';
import { bridge } from '../src/registry-bridge.mjs';
import { createAtprotoConnector } from '../src/atproto/connector.mjs';

import { SOLO_PLANE } from './planes/helpers.mjs';
import { selectPublic } from '../src/gate.mjs';
import { loadKmsConfig } from '../src/config.mjs';
import { KEPT_AMOUNT } from '../../show-rule/src/record.mjs';
import { withEmptyLeaveOff } from './planes/helpers.mjs';
import { getAdapter } from '../src/framework.mjs';
const AUTH = 'example.invented.kb'; const DID = 'did:plc:inventedlibrary000000000'; const PEER = 'did:plc:inventedpeer000000000000'; const FAR = 'did:plc:inventedorigin0000000000';
const CID = 'bafyinventedhash0000000000000001'; const CID2 = 'bafyinventedhash0000000000000002';
const NOW = '2026-05-01T10:00:00.000Z'; const LATER = '2026-06-02T11:00:00.000Z';
const empty = { version: 1, objects: {} };
const OWN = { resource: { url: 'https://example.org/a' }, 'encyclopedia-entry': { page_type: 'concept' }, track: { audience: 'growers' }, 'relationship-record': { subject: 'Seed store', predicate: 'supplies', object: 'Field school' },
  'implementation-record': { source_position: 'self-report' }, 'option-entry': { category: 'governance' }, 'source-system': { type: 'forum', steward: 'Seed store', return_path: 'A post' } };
const item = (slug, extra = {}, schema = 'resource') => ({ schema, ref: `data/kb/${schema}.yaml#${slug}`, object: { title: `About ${slug}`, type: schema, public_use: 'ok-with-caveat', caveat: 'Read once.', id: `id-${slug}`, ...OWN[schema], ...extra } });
const address = (slug, name = 'resource') => `at://${DID}/${AUTH}.${name}/id-${slug}`;
const plan = (items, more = {}) => planPublish({ items, manifest: empty, did: DID, authority: AUTH, edition: 2, now: NOW, ...more });
const recordOf = (p, slug) => [...p.create, ...p.update].find((op) => op.slug === slug)?.record;
const client = (log = []) => ({ async putRecord(op) { log.push(['put', op.collection, op.rkey]); return { uri: `at://${DID}/${op.collection}/${op.rkey}`, cid: CID }; }, async deleteRecord(op) { log.push(['del', op.collection, op.rkey]); } });
const ok = (p) => assert.equal(p.ok, true, JSON.stringify(p.errors));

test('a library that names no edition, or 1, has the plan it had', () => {
  const items = [item('a', { domain: 'seeds', related_concepts: ['a word'] })];
  const none = planPublish({ items, manifest: empty, did: DID, authority: AUTH }); const one = planPublish({ items, manifest: empty, did: DID, authority: AUTH, edition: 1 });
  assert.deepEqual(one, none); assert.equal(none.create[0].record.public_use, 'ok-with-caveat'); assert.equal(none.create[0].record.domain, 'seeds');
  for (const k of ['edition', 'createdAt']) assert.equal(k in none.create[0], false); for (const k of ['dropped_links', 'without_hash']) assert.equal(k in none, false);
});

test('the same entry under edition 2: the new names, dates and subjects, from files that did not change', () => {
  const it = item('a', { domain: 'seeds', last_reviewed: '2026-03-09', ai_assisted: true, notes: 'kept here' }); const before = structuredClone(it);
  const p = plan([it]); ok(p);
  assert.deepEqual(p.create[0].record, { $type: `${AUTH}.resource`, title: 'About a', publicUse: 'ok-with-caveat', caveat: 'Read once.', id: 'id-a', url: 'https://example.org/a', subjects: ['seeds'], lastReviewed: '2026-03-09T00:00:00.000Z', aiAssisted: true, createdAt: NOW });
  assert.deepEqual(it, before);
});

test('P1: createdAt is the first publish’s, kept in the manifest; a second plan over unchanged entries is all skips', async () => {
  const items = [item('a'), item('b', { last_reviewed: '2026-03-09' })];
  const first = plan(items); const out = await applyPublish(first, { client: client(), did: DID, now: () => NOW });
  assert.equal(out.manifest.objects['id-a'].createdAt, NOW); assert.equal(out.manifest.objects['id-a'].edition, 2);
  const second = plan(items, { manifest: out.manifest, now: LATER }); ok(second);
  assert.deepEqual([second.create.length, second.update.length, second.delete.length], [0, 0, 0]); assert.deepEqual(second.skip.sort(), ['id-a', 'id-b']);
  const edited = plan([item('a', { title: 'Another title' }), items[1]], { manifest: out.manifest, now: LATER });
  assert.deepEqual(edited.skip, ['id-b']); assert.equal(edited.update[0].record.createdAt, NOW, 'an entry edited since keeps the moment it was first published');
  const again = await applyPublish(edited, { client: client(), did: DID, now: () => LATER });
  assert.equal(again.manifest.objects['id-a'].createdAt, NOW); assert.equal(again.manifest.objects['id-a'].publishedAt, LATER);
});

test('P1: an entry published before its first moment was kept has the moment the manifest holds, and its old copy goes', () => {
  const manifest = { version: 1, did: DID, objects: { 'id-a': { slug: 'a', type: 'resource', rkey: 'id-a', collection: 'example.former.kb.resource', atUri: `at://${DID}/example.former.kb.resource/id-a`, cid: CID, hash: 'h', publishedAt: '2026-01-02T03:04:05.000Z' } } };
  const p = plan([item('a')], { manifest }); ok(p);
  assert.equal(p.create[0].record.createdAt, '2026-01-02T03:04:05.000Z'); assert.deepEqual(p.delete.map((d) => [d.collection, d.moved]), [['example.former.kb.resource', true]]);
  manifest.objects['id-a'].publishedAt = 't'; assert.equal(plan([item('a')], { manifest }).create[0].record.createdAt, NOW);
});

test('P3: links go out as addresses on the first publish; one unpublished and one unknown are dropped and counted, by field and never by name', () => {
  const held = item('held', { public_use: 'internal-only' });
  const all = [item('a', { related_resources: ['b', 'held', 'nobody'] }), item('b'), held];
  const p = plan(all.slice(0, 2), { all }); ok(p);
  assert.deepEqual(recordOf(p, 'a').relatedResources, [address('b')]); assert.deepEqual(p.dropped_links, { related_resources: 2 });
  assert.ok(!JSON.stringify([p.dropped_links, p.dropped]).includes('nobody'));
  const bare = plan([item('a', { related_resources: ['nobody'] })]); assert.equal('relatedResources' in recordOf(bare, 'a'), false); assert.deepEqual(bare.dropped_links, { related_resources: 1 });
});

test('P3: the entries before the scrub are what is counted against, when the caller has them', () => {
  const scrubbed = [item('a', { related_resources: ['b'] }), item('b')]; const originals = [item('a', { related_resources: ['b', 'held'] }), item('b')];
  assert.deepEqual(plan(scrubbed, { originals }).dropped_links, { related_resources: 1 }); assert.deepEqual(plan(scrubbed).dropped_links, {});
});

test('P3: an entry the plan withholds has no address, nor has a word two entries answer to; another’s address is kept', () => {
  const far = `at://${FAR}/${AUTH}.resource/x`;
  const items = [item('a', { related_resources: ['card', 'twice', far] }), item('card', { steward: 'Zelda Quillfeather' }, 'source-system'), item('twice'), item('twice', { id: 'id-twice-2' }, 'option-entry')];
  const p = plan(items); ok(p);
  assert.deepEqual(p.withheld.map((w) => w.slug), ['card']); assert.deepEqual(recordOf(p, 'a').relatedResources, [far]); assert.deepEqual(p.dropped_links, { related_resources: 2 });
});

test('P3: a track’s concepts and options, and the track a record is of', () => {
  const items = [item('t', { concepts: ['c', 'nobody'], options: ['o'] }, 'track'), item('c', {}, 'encyclopedia-entry'), item('o', {}, 'option-entry'), item('done', { related_track: 't' }, 'implementation-record'), item('lost', { related_track: 'nobody' }, 'implementation-record')];
  const p = plan(items); ok(p);
  assert.deepEqual(recordOf(p, 't').concepts, [address('c', 'encyclopediaEntry')]); assert.deepEqual(recordOf(p, 't').options, [address('o', 'optionEntry')]);
  assert.equal(recordOf(p, 'done').relatedTrack, address('t', 'track')); assert.equal('relatedTrack' in recordOf(p, 'lost'), false);
  assert.deepEqual(p.dropped_links, { concepts: 1, related_track: 1 });
});

test('P4: a concept word and a source tradition stay words, even where they are a published entry’s slug', () => {
  const items = [item('a', { related_concepts: ['dry-farming', 'shade'] }), item('l', { source_traditions: ['dry-farming'], related_concepts: ['dry-farming'] }, 'concept-lineage'), item('dry-farming', {}, 'encyclopedia-entry')];
  const p = plan(items); ok(p);
  assert.deepEqual(recordOf(p, 'a').relatedConcepts, ['dry-farming', 'shade']); assert.deepEqual(recordOf(p, 'l').sourceTraditions, ['dry-farming']); assert.deepEqual(recordOf(p, 'l').relatedConcepts, ['dry-farming']);
  assert.deepEqual(p.dropped_links, {});
});

test('P5: both ends of a relationship keep their words; an address is beside the one that has one', () => {
  const far = `at://${FAR}/${AUTH}.organization/x`;
  const items = [item('r', { subject: 'seed-store', object: 'A field school' }, 'relationship-record'), item('r2', { subject: far, object: 'https://example.org/school' }, 'relationship-record'), item('seed-store', {}, 'organization')];
  const p = plan(items); ok(p);
  const r = recordOf(p, 'r'); assert.equal(r.subject, 'seed-store'); assert.equal(r.object, 'A field school'); assert.equal(r.subjectUri, address('seed-store', 'organization')); assert.equal('objectUri' in r, false);
  const r2 = recordOf(p, 'r2'); assert.equal(r2.subject, far); assert.equal(r2.subjectUri, far); assert.equal(r2.objectUri, 'https://example.org/school');
});

test('P6: an origin that is a record goes out with its hash, a web address as sourceUrl, never both; without a hash it is an address alone, counted', () => {
  const origin = `at://${FAR}/${AUTH}.resource/o`; const copy = `at://${PEER}/${AUTH}.resource/p`;
  const items = [item('pulled', { sourceUri: origin, viaUri: copy }), item('web', { sourceUri: 'https://example.org/kb/a.json' })];
  const p = plan(items, { hashes: new Map([[origin, CID], [copy, CID2]]) }); ok(p);
  const r = recordOf(p, 'pulled'); assert.deepEqual(r.source, { uri: origin, cid: CID }); assert.deepEqual(r.via, { uri: copy, cid: CID2 }); assert.equal('sourceUrl' in r, false);
  const w = recordOf(p, 'web'); assert.equal(w.sourceUrl, 'https://example.org/kb/a.json'); assert.equal('source' in w, false); assert.deepEqual(p.without_hash, {});
  const bare = plan(items); ok(bare);
  assert.equal(recordOf(bare, 'pulled').sourceUrl, origin, 'a copy still says where it is from'); assert.equal('via' in recordOf(bare, 'pulled'), false); assert.deepEqual(bare.without_hash, { sourceUri: 1, viaUri: 1 });
});

test('P8: no record in a plan carries a card or a connection, though a file says one', () => {
  const p = plan([item('a', { card: { uri: address('b'), cid: CID } }), item('r', { connection: 'x' }, 'relationship-record'), item('g', { account: DID }, 'organization')]); ok(p);
  for (const op of p.create) for (const k of ['card', 'connection', 'account']) assert.equal(k in op.record, false, k);
});

test('P9: every record is held to the new schema, and one that does not pass stops the whole plan, named by its field', () => {
  const p = plan([item('a', { page_type: undefined }, 'encyclopedia-entry'), item('b')]);
  assert.equal(p.ok, false); assert.equal(p.create.length, 0); assert.deepEqual(p.errors, [{ slug: 'a', errors: ['missing required field: pageType'] }]);
  assert.match(plan([item('a', { last_reviewed: 'in spring' })]).errors[0].errors[0], /^lastReviewed must be a date and time/); assert.match(plan([item('a', { title: 'a'.repeat(301) })]).errors[0].errors[0], /^title is longer than 300/);
});

test('A6: an entry marked with a caveat and none written goes out, and is counted', () => {
  const p = plan([item('a', { caveat: undefined })]); ok(p);
  assert.equal(p.create.length, 1); assert.equal(p.caveat_missing, 1); assert.deepEqual(p.withheld, []);
});

const claim = (extra = {}) => ({ claim_for: 'https://example.org/node', claim_status: 'claimed', consent_atproto: '2026-04-01', ...extra });
const CLAIMS = { publishClaims: true, claimPublisher: 'Seed store' };

test('P9: a claim that does not validate is withheld alone; one that does carries its marks in the new spelling, and its consent date stays home', () => {
  const p = plan([item('good', claim()), item('bad', claim({ url: 'not an address' })), item('b')], CLAIMS); ok(p);
  assert.deepEqual(p.create.map((op) => op.slug).sort(), ['b', 'good']); assert.equal(p.withheld.length, 1); assert.match(p.withheld[0].reason, /claim withheld: it does not validate \(url must be a whole address/);
  const r = recordOf(p, 'good'); assert.equal(r.claimFor, 'https://example.org/node'); assert.equal(r.claimStatus, 'claimed'); assert.equal(r.publisher, 'Seed store'); assert.ok(!JSON.stringify(r).includes('2026-04-01'));
});

test('G13, A13: a source system a library selects is planned like any other; a boundary is withheld, with its reason', () => {
  const p = plan([item('card', { steward: 'The forum’s keepers' }, 'source-system'), { schema: 'public-use-boundary', ref: 'data/kb/public-use-boundary.yaml#tier', object: { id: 'id-tier', tier: 'public', title: 'What may go out', source_lineage: 'A rule' } }], { stewards: { named: ['The forum’s keepers'] } }); ok(p);
  assert.equal(recordOf(p, 'card').$type, `${AUTH}.sourceSystem`); assert.equal(recordOf(p, 'card').systemType, 'forum'); assert.equal('type' in recordOf(p, 'card'), false);
  assert.deepEqual(p.create.map((op) => op.slug), ['card']); assert.deepEqual(p.withheld.map(({ id, slug, type }) => [id, slug, type]), [['id-tier', 'tier', 'public-use-boundary']]); assert.match(p.withheld[0].reason, /^withheld: the type of a public-use boundary is not published/);
});

test('one name can’t hold both editions: a library with records under these names in the other one is refused, and told what to change', async () => {
  const one = await applyPublish(planPublish({ items: [item('a')], manifest: empty, did: DID, authority: AUTH }), { client: client(), did: DID, now: () => NOW });
  const forward = plan([item('a')], { manifest: one.manifest }); assert.equal(forward.ok, false); assert.equal(forward.refused, 'edition'); assert.match(forward.errors[0].errors[0], /one name can't hold both/);
  const two = await applyPublish(plan([item('a')]), { client: client(), did: DID, now: () => NOW });
  assert.equal(planPublish({ items: [item('a')], manifest: two.manifest, did: DID, authority: AUTH }).refused, 'edition');
  const log = []; const moved = await applyPublish(planPublish({ items: [item('a')], manifest: one.manifest, did: DID, authority: 'example.second.kb', edition: 2, now: LATER }), { client: client(log), did: DID, now: () => LATER });
  assert.deepEqual(log, [['put', 'example.second.kb.resource', 'id-a'], ['del', `${AUTH}.resource`, 'id-a']], 'under a name of its own it moves'); assert.equal(moved.manifest.objects['id-a'].createdAt, NOW);
});

test('an edition that is none is refused, whoever asks', () => {
  for (const edition of [0, 3, '2', null, true]) { const p = planPublish({ items: [item('a')], manifest: empty, did: DID, authority: AUTH, edition }); assert.equal(p.ok, false, String(edition)); assert.equal(p.refused, 'edition'); assert.equal(p.create.length, 0); }
});

// ---- through the operations, over a library's own files ----
function library(files, { edition = 2, ...rest } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'kms-edition-2-')); mkdirSync(join(dir, 'data', 'kb'), { recursive: true });
  for (const [schema, entries] of Object.entries(files)) writeFileSync(join(dir, 'data', 'kb', `${schema}.yaml`), yaml.dump({ entries }));
  writeFileSync(join(dir, 'kms.yaml'), yaml.dump({ instance: 't', adapter: 'repo-data', target: '.', planes: SOLO_PLANE, publish: { static: false }, atproto: { did: DID, handle: 'library.example', pds: 'https://pds.example', nsid_authority: AUTH, ...(edition === null ? {} : { edition }) }, ...rest }));
  return dir;
}
const entry = (extra = {}) => ({ title: 'About it', type: 'resource', public_use: 'ok-with-caveat', caveat: 'Read once.', url: 'https://example.org/a', ...extra });
const env = { ATPROTO_APP_PASSWORD: 'pw' };
const account = (puts = []) => () => ({ async login() { return { did: DID }; }, async putRecord(op) { puts.push(op); return { uri: `at://${DID}/${op.collection}/${op.rkey}`, cid: CID }; }, async deleteRecord() {} });

test('publish, with atproto.edition: 2 in kms.yaml: the new records, the lost links counted, and a second run that changes nothing', async () => {
  const dir = library({ resource: { a: entry({ related_resources: ['b', 'held'] }), b: entry(), held: entry({ public_use: 'internal-only' }) } });
  const puts = []; const deps = { createClient: account(puts), env, now: () => NOW };
  const first = await OPS.publish.run({ dir, flags: { apply: true }, deps });
  assert.equal(first.ok, true, JSON.stringify(first.report)); assert.equal(first.report.atproto.created, 2); assert.deepEqual(first.report.dropped_links, { related_resources: 1 });
  assert.ok(puts.every((p) => p.record.publicUse === 'ok-with-caveat' && p.record.createdAt === NOW && !('public_use' in p.record)));
  const file = readFileSync(join(dir, 'data', 'kb', 'resource.yaml'), 'utf8'); assert.ok(file.includes('public_use:') && !file.includes('publicUse'));
  const second = await OPS.publish.run({ dir, flags: { apply: true }, deps: { ...deps, now: () => LATER } });
  assert.equal(second.report.atproto.skipped, 2); assert.equal(second.report.atproto.created + second.report.atproto.updated, 0); assert.equal(puts.length, 2);
});

test('A14: a publish that is refused names every entry that does not pass, at once; a resource with no address, and a page that is a path, pass', async () => {
  const { url: _none, ...bare } = entry({ commons_page: '/k/good' });
  const dir = library({ resource: { long: entry({ title: 'a'.repeat(301) }), good: bare, odd: entry({ url: 'not an address', last_reviewed: 'in spring' }) } });
  const run = () => OPS.publish.run({ dir, flags: { dry: true }, deps: { createClient: () => { throw new Error('a dry run asks no account'); }, env, now: () => NOW } });
  const refused = await run(); assert.equal(refused.ok, false);
  // L3 point 2: a title too long to read for an amount is kept back by the one matcher (counted), before the record's
  // own rule could refuse it, so only the odd one is named here
  assert.deepEqual(refused.report.errors.map((e) => [e.slug, e.errors.map((x) => x.split(' ')[0]).sort()]).sort(), [['odd', ['lastReviewed', 'url']]]);
  assert.deepEqual(refused.report.kept_back, { [KEPT_AMOUNT]: 1 });
  const at = join(dir, 'data', 'kb', 'resource.yaml'); const file = yaml.load(readFileSync(at, 'utf8')); writeFileSync(at, yaml.dump({ entries: { good: file.entries.good } }));
  const res = await run(); assert.equal(res.ok, true, JSON.stringify(res.report)); assert.equal(res.report.atproto.created, 1);
});

test('publish: an edition that is none, and a cursor file that can’t be read, write nothing', async () => {
  const refuses = { createClient: () => { throw new Error('must not be called'); }, env };
  const typo = await OPS.publish.run({ dir: library({ resource: { a: entry() } }, { edition: 'two' }), flags: { apply: true }, deps: refuses });
  assert.equal(typo.ok, false); assert.match(JSON.stringify(typo.report.errors), /atproto\.edition is neither 1 nor 2/);
  const dir = library({ resource: { a: entry() } }); writeFileSync(join(dir, 'data', 'kms-cursors.json'), '{ broken');
  const broken = await OPS.publish.run({ dir, flags: { apply: true }, deps: refuses }); assert.equal(broken.ok, false); assert.equal(broken.report.refused, 'cursors');
});

test('the bridge writes no claim where the edition is none: nothing judged it', () => {
  const dir = library({ resource: { c: entry({ id: 'id-c', ...claim() }) } }, { edition: 'two', publish: { static: false, claims: true, claim_publisher: 'Seed store' } });
  const config = yaml.load(readFileSync(join(dir, 'kms.yaml'), 'utf8'));
  const out = bridge({ dir, config }); assert.equal(out.report.bridged.length, 0); assert.match(JSON.stringify(out.report.withheld), /atproto\.edition is neither/);
});

test('P6: an edition-2 library’s pull keeps each record’s hash beside the cursor; what an account says of its own record wins', async () => {
  const copied = `at://${FAR}/${AUTH}.resource/o`; const own = `at://${PEER}/${AUTH}.resource/p`;
  let lists = 0;
  const peer = { async getLatestCommit() { return { rev: 'r1' }; }, async listAllRecords({ collection }) { lists++; return collection === `${AUTH}.resource` ? [{ uri: own, cid: CID2, value: { $type: collection, title: 'T', publicUse: 'ok-with-caveat', source: { uri: copied, cid: CID } } }] : []; } };
  const c = createAtprotoConnector({ createClient: () => peer }); const cfg = { self: DID, nsid_authority: AUTH, pds: 'https://pds.example', resolve: false, peers: [PEER] };
  const plain = await c.pull(cfg, { cursor: null }); assert.deepEqual(plain.cursor, { [PEER]: { rev: 'r1', seen: [own] } }, 'edition 1 keeps what it kept');
  const read = lists; const two = await c.pull({ ...cfg, edition: 2 }, { cursor: plain.cursor }); assert.ok(lists > read, 'a peer read before hashes were kept is read once more');
  assert.deepEqual(two.cursor[PEER].hashes, { [copied]: CID, [own]: CID2 });
  const after = lists; await c.pull({ ...cfg, edition: 2 }, { cursor: two.cursor }); assert.equal(lists, after, 'and not again');
  const hashes = knownHashes({ atproto: two.cursor, other: { [FAR]: { rev: 'r', seen: [], hashes: { [copied]: CID2 } } }, odd: null, text: 'x' });
  assert.equal(hashes.get(copied), CID2, 'its own account’s word'); assert.equal(hashes.get(own), CID2);
});

test('P6: a hash that is none is not kept, and the publish reads the hashes the pull wrote', async () => {
  const bad = { async getLatestCommit() { return { rev: 'r1' }; }, async listAllRecords({ collection }) { return collection === `${AUTH}.resource` ? [{ uri: `at://${PEER}/${AUTH}.resource/p`, cid: 'no', value: { $type: collection, title: 'T' } }] : []; } };
  const read = await createAtprotoConnector({ createClient: () => bad }).pull({ self: DID, nsid_authority: AUTH, pds: 'https://pds.example', resolve: false, peers: [PEER], edition: 2 }, { cursor: null });
  assert.deepEqual(read.cursor[PEER].hashes, {});
  // A peer's copy came from elsewhere: an empty leave-off list is named (L3 point 4); the list is not under test.
  const origin = `at://${PEER}/${AUTH}.resource/p`; const dir = withEmptyLeaveOff(library({ resource: { a: entry({ sourceUri: origin, viaUri: origin }) } }));
  writeFileSync(join(dir, 'data', 'kms-cursors.json'), JSON.stringify({ version: 1, cursors: { atproto: { [PEER]: { rev: 'r', seen: [origin], hashes: { [origin]: CID } } } } }));
  assert.equal(knownHashes(readCursors(dir)).get(origin), CID);
  const puts = []; const res = await OPS.publish.run({ dir, flags: { apply: true }, deps: { createClient: account(puts), env, now: () => NOW } });
  assert.equal(res.ok, true, JSON.stringify(res.report)); assert.deepEqual(puts[0].record.source, { uri: origin, cid: CID }); assert.equal('without_hash' in res.report, false);
});

test('G13: a source system goes out only where the library opts in, under its new names; nothing else asks for it', async () => {
  const files = { resource: { a: entry() }, 'source-system': { card: { title: 'A forum', type: 'forum', public_use: 'ok-with-caveat', caveat: 'Read once.', steward: 'Seed store', return_path: 'A post' } } };
  const sent = async (publish) => { const puts = []; const res = await OPS.publish.run({ dir: library(files, { publish: { static: false, stewards: ['Seed store'], ...publish } }), flags: { apply: true }, deps: { createClient: account(puts), env, now: () => NOW } });
    assert.equal(res.ok, true, JSON.stringify(res.report)); return Object.fromEntries(puts.map((p) => [p.collection.slice(AUTH.length + 1), p.record])); };
  assert.deepEqual(Object.keys(await sent({})), ['resource']);
  const all = await sent({ types_opt_in: ['source-system'] });
  assert.deepEqual(Object.keys(all).sort(), ['resource', 'sourceSystem']); assert.equal(all.sourceSystem.systemType, 'forum'); assert.equal(all.sourceSystem.returnPath, 'A post');
});

test('G13: a private library that holds a boundary is judged by the canon gate in its selection, which lets no boundary out, opted in or not, as in the first edition; its publish is refused', async () => {
  const files = { resource: { a: entry() }, 'public-use-boundary': { tier: { title: 'What may go out', tier: 'public', public_use: 'ok-with-caveat', source_lineage: 'repos/Field-book/rule.md', review_type: 'assembly' } } };
  for (const edition of [1, 2]) {
    const dir = library(files, { edition, planes: null, publish: { static: false, types_opt_in: ['public-use-boundary'] } });
    const sel = await selectPublic({ dir, config: loadKmsConfig(dir), all: getAdapter('repo-data').list(dir) });
    assert.deepEqual(sel.candidates, []);
    assert.deepEqual(sel.canonGate.by_reason, { 'no source_lineage': 1, 'structurally a public-use-boundary record (never rendered)': 1 });
    const puts = []; const res = await OPS.publish.run({ dir, flags: { apply: true }, deps: { createClient: account(puts), env, now: () => NOW } });
    assert.equal(res.report.refused, 'private-library'); assert.deepEqual(puts, []);
  }
});

// A13: the one library the canon gate does not judge is a public plane with its re-gate off, with a boundary put in it by hand and opted in.
const plane = (edition) => library({ resource: { a: entry() }, 'public-use-boundary': { tier: { title: 'What may go out', tier: 'public', public_use: 'ok-with-caveat', source_lineage: 'repos/Field-book/rule.md', review_type: 'assembly' } } },
  { edition, planes: { role: 'public', canon: 'elsewhere', regate: false }, publish: { static: false, types_opt_in: ['public-use-boundary'] } });
const sentFrom = async (dir) => { const puts = []; const res = await OPS.publish.run({ dir, flags: { apply: true }, deps: { createClient: account(puts), env, now: () => NOW } });
  assert.equal(res.ok, true, JSON.stringify(res.report)); return { report: res.report, sent: Object.fromEntries(puts.map((p) => [p.collection.slice(AUTH.length + 1), p.record])) }; };

test('A13: there, in the first edition, the boundary goes out as it does today', async () => {
  const { report, sent } = await sentFrom(plane(1));
  assert.deepEqual(Object.keys(sent).sort(), ['publicUseBoundary', 'resource']); assert.equal(sent.publicUseBoundary.review_type, 'assembly'); assert.equal(report.withheld?.entries, undefined);
});

test('A13: there, in the second edition, it is withheld and counted under its own reason, and the rest goes out', async () => {
  const { report, sent } = await sentFrom(plane(2));
  assert.deepEqual(Object.keys(sent), ['resource']); assert.equal(report.withheld.entries, 1);
  assert.deepEqual(report.withheld.entry_details.map(({ slug, type }) => [slug, type]), [['tier', 'public-use-boundary']]); assert.match(report.withheld.entry_details[0].reason, /^withheld: the type of a public-use boundary is not published/);
});

test('A13: a boundary published in the first edition is taken down by the second, and a dry run says so first: its type, the reason and how many', async () => {
  const dir = plane(1); await sentFrom(dir);
  const config = yaml.load(readFileSync(join(dir, 'kms.yaml'), 'utf8')); const noRole = { ...config }; delete noRole.planes;
  const none = () => { throw new Error('a dry run asks no account'); };
  // as it stands; and as a library with no role, which publishes nothing itself, dry or not
  for (const c of [config, noRole]) {
    writeFileSync(join(dir, 'kms.yaml'), yaml.dump({ ...c, atproto: { ...c.atproto, edition: 2, nsid_authority: 'example.second.kb' } }));
    const res = await OPS.publish.run({ dir, flags: { dry: true }, deps: { createClient: none, env, now: () => LATER } });
    if (c === noRole) { assert.equal(res.ok, false); assert.equal(res.report.refused, 'private-library'); continue; }
    assert.equal(res.ok, true, JSON.stringify(res.report)); assert.equal(res.report.atproto.status, 'planned'); assert.equal(res.report.atproto.deleted, 2);
    assert.equal(res.report.taken_down.length, 1); const [{ type, count, reason, ...rest }] = res.report.taken_down;
    assert.deepEqual([type, count, rest], ['public-use-boundary', 1, {}]); assert.match(reason, /^withheld: the type of a public-use boundary is not published/);
  }
});

test('a library that takes the second edition is told, dry, how many of its records move to the new name; a first publish and a second one move none', async () => {
  const dir = library({ resource: { a: entry(), b: entry({ title: 'Another' }), gone: entry({ title: 'One that leaves' }) } }, { edition: 1 });
  const first = await sentFrom(dir); assert.equal('moved' in first.report, false);
  const at = join(dir, 'data', 'kb', 'resource.yaml'); const file = yaml.load(readFileSync(at, 'utf8')); file.entries.gone.public_use = 'internal-only'; file.entries.fresh = entry({ title: 'A new one' }); writeFileSync(at, yaml.dump(file));
  const config = yaml.load(readFileSync(join(dir, 'kms.yaml'), 'utf8')); config.atproto = { ...config.atproto, edition: 2, nsid_authority: 'example.second.kb' }; writeFileSync(join(dir, 'kms.yaml'), yaml.dump(config));
  const dry = await OPS.publish.run({ dir, flags: { dry: true }, deps: { createClient: () => { throw new Error('a dry run asks no account'); }, env, now: () => LATER } });
  assert.equal(dry.ok, true, JSON.stringify(dry.report)); assert.deepEqual(dry.report.moved, [{ from: AUTH, to: 'example.second.kb', count: 2 }]);
  assert.deepEqual([dry.report.atproto.created, dry.report.atproto.deleted], [3, 3], 'the new one is created and the one that leaves is deleted beside the two that move');
  assert.deepEqual((await sentFrom(dir)).report.moved, dry.report.moved); assert.equal('moved' in (await sentFrom(dir)).report, false);
});
