// packages/show-rule/test/show-rule.test.mjs — S1 and S3 of line c's brief, and S2's one name.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PUBLIC_USE, PRIVATE_FIELDS, NETWORK } from '../src/index.mjs';
import * as floor from '../../toolkit-framework/src/publishable.mjs';

const SRC = fileURLToPath(new URL('../src/', import.meta.url));
const sources = () => readdirSync(SRC).filter((f) => /\.m?[jt]s$/.test(f)).map((f) => [f, readFileSync(join(SRC, f), 'utf8')]);

test('S1: the public uses and private fields are the floor\'s own lists, not copies', () => {
  assert.equal(PUBLIC_USE, floor.PUBLISHABLE_PUBLIC_USE);
  assert.equal(PRIVATE_FIELDS, floor.PRIVATE_FIELDS);
});

test('S1: no source of the show rule spells a review value or a private field as a string', () => {
  for (const [f, text] of sources()) {
    for (const v of [...floor.PUBLISHABLE_PUBLIC_USE, ...floor.PRIVATE_FIELDS]) {
      assert.equal(new RegExp(`['"\`]${v}['"\`]`).test(text), false, `${f} spells '${v}'`);
    }
  }
});

test('S3: the show rule makes no network call: no fetch, no http(s), net or dns', () => {
  for (const [f, text] of sources()) {
    assert.equal(/\bfetch\s*\(/.test(text), false, `${f} calls fetch`);
    assert.equal(/from\s+['"](node:)?(https?|net|dns|dns\/promises|tls|undici)['"]/.test(text), false, `${f} imports a network module`);
  }
});

test('S2: NETWORK is one name, with today\'s value', () => {
  assert.equal(NETWORK, 'org.orgosnetwork');
  const spelled = sources().filter(([f, text]) => f !== 'namespace.mjs' && f !== 'namespace.d.mts' && /orgosnetwork/.test(text));
  assert.deepEqual(spelled.map(([f]) => f), [], 'only namespace.mjs holds the value');
});

// The leave-off list, one of the rule's four parts (moved here with line c). The full table of cases stays in
// packages/admin/tests/network-index/leave-off.test.ts, which now imports this module; these hold it in the package.
import { leaveOffOf } from '../src/index.mjs';

test('leave-off: by account or whole address is off; one address inside the other is asked; anything else is not', () => {
  const list = leaveOffOf({ dids: ['did:plc:aaaa'], sites: ['https://group.example/notes'] });
  assert.equal(list.answer({ dids: ['did:plc:aaaa'], sites: [] }), 'off');
  assert.equal(list.answer({ dids: [], sites: ['https://www.group.example/notes/'] }), 'off');
  assert.equal(list.answer({ dids: [], sites: ['https://group.example/notes/2026'] }), 'ask');
  assert.equal(list.answer({ dids: [], sites: ['https://other.example/notes'] }), 'no');
});

test('leave-off: what is not a list is null, never read as an empty list', () => {
  for (const given of [null, [], 'x', { dids: 'did:plc:aaaa' }, { dids: [], sites: ['http://group.example'] }, { dids: [], extra: 1 }]) {
    assert.equal(leaveOffOf(given), null, JSON.stringify(given));
  }
});

// Drafts, one of the rule's four parts (moved here from membrane.ts with line c).
import { markOf, hasReview, UNCLEAR, isUnreviewed } from '../src/index.mjs';
import { UNREVIEWED } from '../../toolkit-framework/src/floor-lists.mjs';

test('drafts: unreviewed unless a review shows; a reviewed note drafted with AI says both; never reviewed alone', () => {
  assert.equal(markOf(UNREVIEWED, false, true), 'unreviewed');
  assert.equal(markOf(undefined, false, false), 'unreviewed');
  assert.equal(markOf(undefined, true, true), UNCLEAR);
  assert.equal(markOf(undefined, false, true), undefined);
  assert.equal(isUnreviewed(UNREVIEWED), true);
  assert.ok(floor.PUBLISHABLE_PUBLIC_USE.includes(UNREVIEWED), 'the named value is one of the floor\'s four');
});

test('drafts: a review a reader can see is a review maturity and a real day that has come', () => {
  assert.equal(hasReview({ maturity: 'reviewed', last_reviewed: '2026-01-05' }), true);
  assert.equal(hasReview({ maturity: 'reviewed', last_reviewed: '2026-02-30' }), false);
  assert.equal(hasReview({ maturity: 'reviewed', last_reviewed: '2999-01-01' }), false);
  assert.equal(hasReview({ maturity: 'draft', last_reviewed: '2026-01-05' }), false);
});

// The members' layer, one of the rule's four parts (moved here from membrane.ts and the Hub's gate with line c).
import { mayDraw, mayDrawForMembers, MEMBERS_ONLY } from '../src/index.mjs';

test('members: a public page draws the network\'s own records and notes; a members\' board draws things, never people or groups', () => {
  assert.equal(mayDraw(`${NETWORK}.profile`), true);
  assert.equal(mayDraw('xyz.example.kb.encyclopediaEntry'), true);
  assert.equal(mayDraw('app.bsky.feed.like'), false); // a post is admitted since 0.5.0 (News); a like never is
  assert.equal(mayDrawForMembers(`${NETWORK}.need`), true);
  assert.equal(mayDrawForMembers('xyz.example.kb.claimEvidence'), true);
  assert.equal(mayDrawForMembers(`${NETWORK}.profile`), false);
  assert.equal(mayDrawForMembers(`${NETWORK}.link`), false);
  assert.match(MEMBERS_ONLY, /members only/);
});

// standard.site's document and publication (0.4.0; p7D, 23 Dec 2026, 'THREE RULINGS' (B)(3)): a public page may draw a post
// people wrote in their own tools, and read a publication for its name and address; a members' board still draws things
// of its own kinds only, so neither is one of its.
test('members: a public page may draw a standard.site document and read its publication; a members\' board draws neither', () => {
  assert.equal(mayDraw('site.standard.document'), true);
  assert.equal(mayDraw('site.standard.publication'), true);
  assert.equal(mayDraw('site.standard.theme.basic'), false);
  assert.equal(mayDraw('site.standard.documents'), false);
  assert.equal(mayDrawForMembers('site.standard.document'), false);
  assert.equal(mayDrawForMembers('site.standard.publication'), false);
});

// 0.5.0 (p7D, 23 Dec 2026, 'LINE 4, YOUR FOUR ASKS, RULED' (1)): the readings of News, Photos and Books, and the two the
// portals engine already read without asking (Semble's reading lists, Matadisco's datasets), each by its exact name; a
// members' board draws none of them.
const ADMITTED_050 = ['app.bsky.feed.post', 'social.grain.gallery', 'social.grain.photo', 'social.grain.gallery.item', 'buzz.bookhive.book',
  'network.cosmik.collection', 'network.cosmik.card', 'network.cosmik.collectionLink', 'network.cosmik.collectionLinkRemoval', 'cx.vmx.matadisco'];
test('members (0.5.0): a public page may draw the ten readings of line 4, by their exact names; a members\' board draws none', () => {
  for (const c of ADMITTED_050) { assert.equal(mayDraw(c), true, c); assert.equal(mayDrawForMembers(c), false, c); }
  for (const near of ['app.bsky.feed.repost', 'app.bsky.feed.like', 'app.bsky.graph.follow', 'social.grain.photo.exif', 'social.grain.story', 'social.grain.favorite',
    'buzz.bookhive.buzz', 'network.cosmik.follow', 'cx.vmx.matadisco.extra', 'app.bsky.feed.posts']) assert.equal(mayDraw(near), false, near);
});

// A note shared with a caveat (LD-2026-081 item 14): its own line, the one standard line, or not drawn.
import { caveatOf, unwrittenOn, CAVEAT_UNWRITTEN, CAVEAT_MARK, CAVEAT_WRITTEN, CAVEAT_MAX } from '../src/index.mjs';
import { WITH_CAVEAT } from '../../toolkit-framework/src/floor-lists.mjs';

test('caveat: none written draws the standard line; its own is one line, cut; one that says ask first hides the note', () => {
  assert.deepEqual(caveatOf({ public_use: WITH_CAVEAT }), { row: CAVEAT_MARK, tile: '', open: CAVEAT_UNWRITTEN });
  assert.deepEqual(caveatOf({ public_use: WITH_CAVEAT, caveat: '  ' }), { row: CAVEAT_MARK, tile: '', open: CAVEAT_UNWRITTEN });
  assert.deepEqual(caveatOf({ public_use: WITH_CAVEAT, caveat: 'Figures\nfrom 2024.' }), { row: 'Figures from 2024.', tile: CAVEAT_WRITTEN, open: CAVEAT_WRITTEN });
  const long = caveatOf({ public_use: WITH_CAVEAT, caveat: 'x'.repeat(400) });
  assert.equal(long.row.length, CAVEAT_MAX); assert.equal(long.open, CAVEAT_WRITTEN);
  assert.equal(CAVEAT_WRITTEN, 'with a caveat');
  assert.equal(CAVEAT_MARK, 'caveat not yet written');
  assert.deepEqual(caveatOf({ public_use: WITH_CAVEAT, caveat: 'Please ask the group before sharing.' }), { hide: true });
  assert.equal(caveatOf({ public_use: UNREVIEWED }), null);
  assert.equal(caveatOf(null), null);
  // a board says it once, with the count (p7D, 12 Dec 14:59 UTC)
  assert.equal(unwrittenOn(0, 40), undefined);
  assert.equal(unwrittenOn(1241, 1607), '1,241 of 1,607 notes here are shared with a caveat their keepers have not yet written.');
  assert.equal(unwrittenOn(1, 5), '1 of 5 notes here is shared with a caveat its keepers have not yet written.');
  assert.equal(unwrittenOn(1, 1), 'The one note here is shared with a caveat its keepers have not yet written.');
  assert.ok(floor.PUBLISHABLE_PUBLIC_USE.includes(WITH_CAVEAT));
});

// A library's record in either edition of the types (AT 4a, R1 and A8): one reading, in the file's names.
import { inFileNames } from '../src/index.mjs';

const CLAIM = 'example.invented.kb.claimEvidence';
const newer = { $type: CLAIM, title: 'A', claim: 'C.', publicUse: WITH_CAVEAT, maturity: 'reviewed', aiAssisted: true, lastReviewed: '2026-03-09T00:00:00.000Z', subjects: ['soil'], createdAt: '2026-05-01T10:00:00.000Z', notKnown: 'x' };

test('editions: a record of the second is read in the file\'s names, less what no schema knows; the marks and the caveat read it', () => {
  const r = inFileNames(CLAIM, newer);
  assert.deepEqual(r, { title: 'A', claim: 'C.', public_use: WITH_CAVEAT, maturity: 'reviewed', ai_assisted: true, last_reviewed: '2026-03-09', domain: 'soil', type: 'claim-evidence', createdAt: '2026-05-01T10:00:00.000Z' });
  assert.equal(hasReview(r), true); assert.equal(hasReview(newer), false); assert.equal(markOf(r.public_use, r.ai_assisted === true, hasReview(r)), UNCLEAR);
  assert.deepEqual(caveatOf(r), { row: CAVEAT_MARK, tile: '', open: CAVEAT_UNWRITTEN });
});

test('editions: one of the first, one with no public use and one that is no library\'s come back as they were, and asking twice changes nothing', () => {
  for (const [c, r] of [[CLAIM, { title: 'A', public_use: UNREVIEWED, domain: 'soil' }], [CLAIM, { title: 'A' }], [`${NETWORK}.need`, { title: 'A', publicUse: 'x', public_use: 'y' }], ['app.certified.actor.organization', { displayName: 'A' }]]) assert.equal(inFileNames(c, r), r);
  const once = inFileNames(CLAIM, newer); assert.equal(inFileNames(CLAIM, once), once);
});

test('editions: one that says both is not read, the two agreeing or not; nor is what is no record', () => {
  for (const u of [WITH_CAVEAT, UNREVIEWED]) assert.equal(inFileNames(CLAIM, { ...newer, public_use: u }), null);
  for (const r of [null, 'x', []]) assert.equal(inFileNames(CLAIM, r), null);
});

// LIB4 S2 (p7D, 'LIB4, RULED'): a host with its root's trailing dot is the same address.
test('leave-off: a host written with a trailing dot is the same address, either way round', () => {
  const list = leaveOffOf({ dids: [], sites: ['https://group.example/notes'] });
  assert.equal(list.answer({ dids: [], sites: ['https://group.example./notes'] }), 'off');
  assert.equal(list.answer({ dids: [], sites: ['https://www.group.example./notes/'] }), 'off');
  assert.equal(list.answer({ dids: [], sites: ['https://notes.group.example./x'] }), 'ask');
  const dotted = leaveOffOf({ dids: [], sites: ['https://group.example./notes'] });
  assert.equal(dotted.answer({ dids: [], sites: ['https://group.example/notes'] }), 'off');
  assert.equal(dotted.answer({ dids: [], sites: ['https://other.example./notes'] }), 'no');
});
