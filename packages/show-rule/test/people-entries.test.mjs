// packages/show-rule/test/people-entries.test.mjs — an entry of a people file that protects nobody (show rule 0.6.0): one
// with no name, alias or handle that can be read stops whoever asks, said by its place and never by what it holds; a plain
// line of text in the list is read as the name it can only be. Everybody here is invented.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handlesOf, nameFinder, namesOf, pageNameProblems } from '../src/private-fields.mjs';

const READS = { namesOf, handlesOf, pageNameProblems: (/** @type {any} */ f) => pageNameProblems('<p>Nothing here</p>', f) };

test('people: an entry written with name: stops every reader, by its place, and what it holds is never said', () => {
  const file = /** @type {any} */ ({ people: [{ handle: 'ana', title: 'Ana Example' }, { name: 'Marisol Quintero', email: 'marisol@tidepool.example' }] });
  for (const [who, read] of Object.entries(READS)) assert.throws(() => read(file), (/** @type {Error} */ e) => {
    assert.match(e.message, /entry 2 of the people file has no name that can be read/, who);
    assert.match(e.message, /full_name, title or aliases/, who);
    assert.match(e.message, /handle/, who);
    assert.doesNotMatch(e.message, /Marisol|Quintero|tidepool|email/i, who);
    return true;
  });
});

test('people: every entry nobody can read is said at once', () => {
  const file = /** @type {any} */ ({ people: [{ name: 'A B' }, { title: 'Ana Example' }, null, {}, { title: '  ', handle: '', aliases: [] }, 7] });
  assert.throws(() => namesOf(file), /entries 1, 3, 4, 5 and 6 of the people file have no name that can be read/);
});

test('people: any one readable field is enough, a name of one word too', () => {
  for (const p of [{ full_name: 'Ana Example' }, { title: 'The Gardener' }, { title: 'Ana' }, { aliases: ['Ana Example'] }, { handle: 'ana' }, { handle: '', title: '', full_name: 'Ana' }])
    assert.doesNotThrow(() => { namesOf(/** @type {any} */ ({ people: [p] })); handlesOf(/** @type {any} */ ({ people: [p] })); });
  assert.deepEqual(namesOf({ people: [] }), []);
});

test('people: a plain line in the list is a name, and one that starts with @ is a handle', () => {
  const file = /** @type {any} */ ({ people: ['Marisol Quintero', '@marisol.tidepool.example', { title: 'Ana Example' }] });
  assert.deepEqual(namesOf(file), ['Marisol Quintero', 'Ana Example']);
  assert.deepEqual(handlesOf(file), ['@marisol.tidepool.example']);
  assert.equal(nameFinder({ names: namesOf(file), handles: handlesOf(file) })('With Marisol Quintero.'), true);
  assert.deepEqual(pageNameProblems('<p>With Marisol Quintero</p>', file), ["a person's name in portal.html"]);
  assert.throws(() => namesOf(/** @type {any} */ ({ people: ['  '] })), /entry 1 of the people file/);
});

test('people: aliases written as one text are one alias, and a line that divides a names list stops nothing', () => {
  for (const p of [{ title: '---' }, '---', { handle: '@' }]) assert.doesNotThrow(() => namesOf(/** @type {any} */ ({ people: [p] })));
  assert.deepEqual(namesOf(/** @type {any} */ ({ people: [{ handle: 'mq', title: 'x', aliases: 'Marisol Quintero' }] })), ['Marisol Quintero']);
});

test('people: a name written under name: stops every reader, a handle beside it or not, unless a field that is read holds one', () => {
  const at = (/** @type {any} */ p) => /** @type {any} */ ({ people: [{ title: 'Ana Example' }, p] });
  for (const [who, read] of Object.entries(READS)) assert.throws(() => read(at({ name: 'Marisol Quintero', handle: 'mq' })), (/** @type {Error} */ e) => {
    assert.match(e.message, /entry 2 of the people file has no name that can be read/, who);
    assert.doesNotMatch(e.message, /Marisol|Quintero|mq/, who);
    return true;
  });
  for (const p of [{ name: 'Marisol Quintero', handle: 'mq', full_name: 'Marisol Quintero' }, { name: 'MQ', title: 'Marisol Quintero' }, { name: 'MQ', aliases: 'Marisol Quintero' }, { name: ' ', handle: 'mq' }, { handle: 'mq' }]) assert.doesNotThrow(() => namesOf(at(p)));
});
