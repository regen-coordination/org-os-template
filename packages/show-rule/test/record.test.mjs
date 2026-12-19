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
