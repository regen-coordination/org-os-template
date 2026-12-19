// recordProblem: the one verdict on a library's record (show rule 0.3.0, LIBRARY.md section 4, p7D's ruling of 19 Dec 2026):
// only what keeps an entry back, never whether it is reviewed (that is a mark: markOf). Names first: a name on the people
// list, a handle or a never-show word, in the record's title, summary or body. The reason never says the word.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nameFinder, recordProblem, KEPT_NAMED } from '@org-os/show-rule';

const finder = nameFinder({ names: ['Marisol Quintero'], handles: ['@mquintero'], never: ['tidewater'] });
// The tests written before lead A hand the record itself as what is shown (lead A: names read in what goes out).
const asShown = (record, ctx) => recordProblem(record, { shown: record, ...ctx });

test('a name, a handle or a never-show word in the title, the summary or the body keeps the record back', () => {
  for (const field of ['title', 'summary', 'body']) {
    assert.equal(asShown({ title: 'A walk', [field]: 'with Marisol Quintero' }, { finder }), KEPT_NAMED, field);
    assert.equal(asShown({ title: 'A walk', [field]: 'ask @mquintero' }, { finder }), KEPT_NAMED, `${field}, a handle`);
    assert.equal(asShown({ title: 'A walk', [field]: 'the Tidewater plan' }, { finder }), KEPT_NAMED, `${field}, a never-show word`);
  }
});

test('a record that names nobody has no problem', () => {
  assert.equal(asShown({ title: 'A field guide', summary: 'How soil is read.', body: 'Plain words.' }, { finder }), null);
});

test('the reason never holds the words it found', () => {
  assert.doesNotMatch(KEPT_NAMED, /Marisol|Quintero|mquintero|tidewater/i);
});

test('without the people list\'s finder there is no verdict: it throws, never passes', () => {
  assert.throws(() => recordProblem({ title: 'A walk' }, {}), /finder/);
});

// Amounts (L3 point 2): an amount in the title keeps the record back (statesAmount, the show rule's one amount rule). Read
// in every plane, so the verdict is asked with `finder: null` where names were read elsewhere (the caller says so); only a
// finder left out entirely throws.
import { KEPT_AMOUNT } from '@org-os/show-rule';

test('an amount in the title keeps the record back', () => {
  assert.equal(asShown({ title: 'A 50,000 EUR grant for the commons' }, { finder }), KEPT_AMOUNT);
  assert.equal(asShown({ title: 'Raised $12k for seeds' }, { finder }), KEPT_AMOUNT);
  assert.equal(asShown({ title: 'A field guide', summary: 'It cost 300 EUR to print.' }, { finder }), null, 'the rule reads titles');
});

test('with finder: null names are not read here, and amounts still are', () => {
  assert.doesNotThrow(() => recordProblem({ title: 'With Marisol Quintero' }, { finder: null }));
  assert.equal(recordProblem({ title: 'With Marisol Quintero' }, { finder: null }), null);
  assert.equal(recordProblem({ title: 'A 50,000 EUR grant' }, { finder: null }), KEPT_AMOUNT);
});

test('the amount reason holds no amount', () => {
  assert.doesNotMatch(KEPT_AMOUNT, /\d|EUR|\$/);
});

// The ask-first caveat (L3 point 3): a caveat that asks to be asked first (caveat.mjs ASK_FIRST) keeps the record back.
// A long caveat does not: the 280 cut is a card's, and a library's page shows its caveat whole.
import { KEPT_ASK_FIRST } from '@org-os/show-rule';

test('a caveat that asks first keeps the record back; a long one does not', () => {
  const shared = { title: 'A field guide', public_use: 'ok-with-caveat' };
  assert.equal(asShown({ ...shared, caveat: 'Ask the keepers before sharing it.' }, { finder }), KEPT_ASK_FIRST);
  assert.equal(asShown({ ...shared, caveat: 'Do not publish outside the group.' }, { finder }), KEPT_ASK_FIRST);
  assert.equal(asShown({ ...shared, caveat: 'Read once. '.repeat(40) }, { finder }), null, 'long, not asking');
  assert.equal(asShown({ ...shared, caveat: 'Read with care.' }, { finder }), null);
});

test('the ask-first reason holds none of the caveat', () => {
  assert.doesNotMatch(KEPT_ASK_FIRST, /keepers|outside the group/);
});

// The leave-off list (L3 point 4): an entry known by a listed account or site stays home ('off'); one near a listed site,
// where it cannot be told whether the request means it, stays home as well, counted apart ('ask'). Known by its url,
// a web-address lineage, sourceUri/viaUri (an address, or an at:// record's account) and its did/account fields.
import { leaveOffOf } from '@org-os/show-rule/leave-off';
import { KEPT_LEFT_OFF, KEPT_ASK_LEFT_OFF } from '@org-os/show-rule';

const list = leaveOffOf({ dids: ['did:plc:leftoffgroup0000000000'], sites: ['https://grove.example/notes'] });
const base = { title: 'A field guide' };

test('a listed account or site keeps the entry back; a near one is asked, counted apart', () => {
  const ctx = { finder, leaveOff: list };
  assert.equal(asShown({ ...base, sourceUri: 'at://did:plc:leftoffgroup0000000000/org.example.note/1' }, ctx), KEPT_LEFT_OFF);
  assert.equal(asShown({ ...base, did: 'did:plc:leftoffgroup0000000000' }, ctx), KEPT_LEFT_OFF);
  assert.equal(asShown({ ...base, url: 'https://www.grove.example/notes/' }, ctx), KEPT_LEFT_OFF);
  assert.equal(asShown({ ...base, source_lineage: 'https://grove.example/notes' }, ctx), KEPT_LEFT_OFF);
  assert.equal(asShown({ ...base, url: 'https://grove.example/notes/soil' }, ctx), KEPT_ASK_LEFT_OFF);
  assert.equal(asShown({ ...base, url: 'https://elsewhere.example/notes' }, ctx), null);
  assert.equal(asShown({ ...base, source_lineage: 'repos/grove/notes/x.md' }, ctx), null, 'a path is no address');
});

test('without a list the leave-off point is not asked', () => {
  assert.equal(asShown({ ...base, did: 'did:plc:leftoffgroup0000000000' }, { finder }), null);
});

test('the leave-off reasons hold no address and no account', () => {
  for (const r of [KEPT_LEFT_OFF, KEPT_ASK_LEFT_OFF]) assert.doesNotMatch(r, /did:|https?:|\.example/);
  assert.notEqual(KEPT_LEFT_OFF, KEPT_ASK_LEFT_OFF);
});

// The review mark (L3 point 5): review is a mark, never a reason to keep back. reviewMarkOf says what a record says of
// its review where it carries one: one with a maturity written, one that says ai_assisted, or one of the six note kinds a
// portal draws (its maturity left out is no review). 'unreviewed', UNCLEAR (reviewed and drafted with AI), undefined
// (reviewed: a review maturity and a real past day; archived and deprecated are none), or null (it carries no review).
import { reviewMarkOf, UNCLEAR, isNoteKind } from '@org-os/show-rule';

test('the review mark: a real review, a draft, archived, a day to come, AI, the unreviewed use', () => {
  const day = '2026-01-10';
  assert.equal(reviewMarkOf({ maturity: 'reviewed', last_reviewed: day }, 'resource'), undefined);
  assert.equal(reviewMarkOf({ maturity: 'draft' }, 'resource'), 'unreviewed');
  assert.equal(reviewMarkOf({ maturity: 'archived', last_reviewed: day }, 'resource'), 'unreviewed', 'archived is no review');
  assert.equal(reviewMarkOf({ maturity: 'reviewed', last_reviewed: '2999-01-01' }, 'resource'), 'unreviewed', 'a day to come');
  assert.equal(reviewMarkOf({ maturity: 'reviewed' }, 'resource'), 'unreviewed', 'no day');
  assert.equal(reviewMarkOf({ maturity: 'reviewed', last_reviewed: day, ai_assisted: true }, 'resource'), UNCLEAR);
  assert.equal(reviewMarkOf({ maturity: 'reviewed', last_reviewed: day, public_use: 'source-linked-unreviewed' }, 'resource'), 'unreviewed');
});

test('who carries a review: a maturity, ai_assisted, or one of the six note kinds; cards and organizations do not', () => {
  assert.equal(reviewMarkOf({ title: 'A group' }, 'organization'), null);
  assert.equal(reviewMarkOf({ title: 'A card' }, 'source-system'), null);
  assert.equal(reviewMarkOf({ title: 'A group', maturity: 'draft' }, 'organization'), 'unreviewed', 'a maturity written');
  assert.equal(reviewMarkOf({ title: 'A group', ai_assisted: true }, 'organization'), 'unreviewed', 'drafted with AI');
  for (const kind of ['encyclopedia-entry', 'claim-evidence', 'concept-lineage', 'resource', 'signal', 'option-entry', 'encyclopediaEntry'])
    assert.equal(reviewMarkOf({ title: 'A note' }, kind), 'unreviewed', `${kind} with no maturity written`);
  assert.equal(isNoteKind('organization'), false);
  assert.equal(isNoteKind('option-entry'), true);
});

// Lead A (p7D, 19 Dec 2026, 'THE MATCHER AT e9588955'): names are read in EVERY string of what will be shown, nested and
// keys too, never in three fields only. The caller hands what goes out as `shown`; what is not shown is not read for names.
test('every string of what is shown is read for names: any field, nested, in a list, and keys', () => {
  const record = { title: 'A walk' };
  for (const shown of [{ title: 'A walk', summary_en: 'with Marisol Quintero' }, { title: 'A walk', caveat: 'Shared by @mquintero.' }, { title: 'A walk', provenance: { origin: { note: 'from Marisol Quintero' } } },
    { title: 'A walk', serves: ['farmers', 'Marisol Quintero'] }, { title: 'A walk', locator: { 'Marisol Quintero': 'x' } }]) {
    assert.equal(recordProblem(record, { finder, shown }), KEPT_NAMED, JSON.stringify(Object.keys(shown)));
  }
});

test('what is not shown is not read for names', () => {
  assert.equal(recordProblem({ title: 'A walk', reviewed_by: 'Marisol Quintero' }, { finder, shown: { title: 'A walk' } }), null);
});

test('a finder handed without what is shown throws: nobody can tell what goes out', () => {
  assert.throws(() => recordProblem({ title: 'A walk' }, { finder }), /shown/);
});

// LIB4 (1) / lead F (p7D, 'LIB4, RULED'): a title or summary that is not plain text keeps the record back with its own
// reason, since neither the name rule nor the amount rule can read it; written as the page draws it, it could say anything.
import { KEPT_NOT_TEXT } from '@org-os/show-rule';

test('a title or summary that is not plain text keeps the record back, with its own reason', () => {
  for (const record of [{ title: ['Ana Example', 'and a 5,000 EUR grant'] }, { title: { en: 'A walk' } }, { title: 7 }, { title: 'A walk', summary: ['one', 'two'] }, { title: 'A walk', summary: { en: 'x' } }]) {
    assert.equal(recordProblem(record, { finder: null }), KEPT_NOT_TEXT, JSON.stringify(record));
    assert.equal(recordProblem(record, { finder, shown: record }), KEPT_NOT_TEXT, `${JSON.stringify(record)}, a finder`);
  }
  assert.equal(recordProblem({ title: 'A walk' }, { finder: null }), null, 'no summary is no problem');
  assert.notEqual(KEPT_NOT_TEXT, KEPT_NAMED);
});

// LIB4 (3) / lead G (p7D, 'LIB4, RULED'): an ask-first caveat keeps the record back whatever its public_use; caveatOf (what
// a portal draws) is not changed.
import { caveatOf } from '@org-os/show-rule';

test('an ask-first caveat keeps the record back whatever its public_use', () => {
  for (const public_use of ['reviewed-for-explanation', 'source-linked-unreviewed', undefined]) {
    const record = { title: 'A rain garden', public_use, caveat: 'Ask the keepers before sharing the courtyard address.' };
    assert.equal(recordProblem(record, { finder: null }), KEPT_ASK_FIRST, String(public_use));
  }
  assert.equal(recordProblem({ title: 'A rain garden', public_use: 'reviewed-for-explanation', caveat: 'Read with care.' }, { finder: null }), null);
  assert.equal(caveatOf({ title: 'A rain garden', public_use: 'reviewed-for-explanation', caveat: 'Ask the keepers first.' }), null, 'caveatOf unchanged');
});

// LIB4 (4) / lead H (p7D, 'LIB4, RULED'): from elsewhere is one test in the show rule, beside thingOf: sourceUri, viaUri,
// did or account naming an account or record that is not the library's own. A url or a web-address lineage alone does not.
import { fromElsewhere } from '@org-os/show-rule';

test('from elsewhere: sourceUri, viaUri, did or account naming an account or record that is not the library\'s own', () => {
  const OWN = 'did:plc:ourownlibrary00000000000', OTHER = 'did:plc:anothergroup000000000000';
  const cases = [
    [{ sourceUri: `at://${OTHER}/org.example.note/1` }, true],
    [{ sourceUri: `at://${OWN}/org.example.note/1` }, false],
    [{ sourceUri: 'https://elsewhere.example/n/1' }, true],
    [{ viaUri: `at://${OTHER}/org.example.note/1` }, true],
    [{ viaUri: `at://${OWN}/org.example.note/1` }, false],
    [{ did: OTHER }, true],
    [{ did: OWN }, false],
    [{ account: OTHER }, true],
    [{ account: [OWN, OTHER] }, true],
    [{ url: 'https://elsewhere.example/n/1' }, false],
    [{ source_lineage: 'https://elsewhere.example/n/1' }, false],
    [{ source_lineage: 'repos/Notes/x.md' }, false],
    [{ sourceUri: '', did: '' }, false],
    [{}, false],
  ];
  for (const [record, expected] of cases) assert.equal(fromElsewhere(record, OWN), expected, JSON.stringify(record));
  assert.equal(fromElsewhere({ did: OTHER }, null), true, 'no own account: any account is another');
});
