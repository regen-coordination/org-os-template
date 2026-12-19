// recordProblem: the one verdict on a library's record (show rule 0.3.0, LIBRARY.md section 4, p7D's ruling of 19 Dec 2026):
// only what keeps an entry back, never whether it is reviewed (that is a mark: markOf). Names first: a name on the people
// list, a handle or a never-show word, in the record's title, summary or body. The reason never says the word.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nameFinder, recordProblem, KEPT_NAMED } from '@org-os/show-rule';

const finder = nameFinder({ names: ['Marisol Quintero'], handles: ['@mquintero'], never: ['tidewater'] });

test('a name, a handle or a never-show word in the title, the summary or the body keeps the record back', () => {
  for (const field of ['title', 'summary', 'body']) {
    assert.equal(recordProblem({ title: 'A walk', [field]: 'with Marisol Quintero' }, { finder }), KEPT_NAMED, field);
    assert.equal(recordProblem({ title: 'A walk', [field]: 'ask @mquintero' }, { finder }), KEPT_NAMED, `${field}, a handle`);
    assert.equal(recordProblem({ title: 'A walk', [field]: 'the Tidewater plan' }, { finder }), KEPT_NAMED, `${field}, a never-show word`);
  }
});

test('a record that names nobody has no problem', () => {
  assert.equal(recordProblem({ title: 'A field guide', summary: 'How soil is read.', body: 'Plain words.' }, { finder }), null);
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
  assert.equal(recordProblem({ title: 'A 50,000 EUR grant for the commons' }, { finder }), KEPT_AMOUNT);
  assert.equal(recordProblem({ title: 'Raised $12k for seeds' }, { finder }), KEPT_AMOUNT);
  assert.equal(recordProblem({ title: 'A field guide', summary: 'It cost 300 EUR to print.' }, { finder }), null, 'the rule reads titles');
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
  assert.equal(recordProblem({ ...shared, caveat: 'Ask the keepers before sharing it.' }, { finder }), KEPT_ASK_FIRST);
  assert.equal(recordProblem({ ...shared, caveat: 'Do not publish outside the group.' }, { finder }), KEPT_ASK_FIRST);
  assert.equal(recordProblem({ ...shared, caveat: 'Read once. '.repeat(40) }, { finder }), null, 'long, not asking');
  assert.equal(recordProblem({ ...shared, caveat: 'Read with care.' }, { finder }), null);
});

test('the ask-first reason holds none of the caveat', () => {
  assert.doesNotMatch(KEPT_ASK_FIRST, /keepers|outside the group/);
});
