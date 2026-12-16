// packages/show-rule/test/name-finder.test.mjs — the one matcher (portals 0.4.0, GATE.md part 1, LD-2026-084 point 1).
// Every form it finds is held here once; the title rule, the item rule and the page check only call it. Invented names.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nameFinder } from '../src/index.mjs';

const f = nameFinder({ names: ['Ana Example', 'Bruno Sample Teixeira'], handles: ['@tide.example', 'reedwalker'], never: ['Riverbend'] });

test('a name with its words apart, in any case, joined by any space, hyphen, underscore, dot or slash', () => {
  for (const t of ['met Ana Example today', 'ANA example', 'Ana Example', 'Ana Example', 'ana-example', 'ana_example', 'ana.example', '/people/ana/example', 'Ana  -  Example', 'Bruno Sample Teixeira'])
    assert.equal(f(t), true, t);
});

test('a name run together, and only as a whole word', () => {
  assert.equal(f('anaexample'), true);
  assert.equal(f('AnaExample'), true);
  assert.equal(f('https://example.org/u/anaexample/'), true);
  assert.equal(f('xanaexample'), false);
  assert.equal(f('anaexamples'), false);
});

test('a name in either order', () => {
  assert.equal(f('Example, Ana'), true);
  assert.equal(f('example ana'), true);
  assert.equal(f('Teixeira Sample Bruno'), true);
});

test('a name with its accents folded, on either side', () => {
  assert.equal(f('Ána Exâmple'), true);
  assert.equal(nameFinder({ names: ['Ána Exámple'] })('ana example'), true);
  assert.equal(nameFinder({ names: ['Ana Example'] })('Ána Example'), true);
});

test('a name written with entities or percent-encoded, as a page or an address carries it', () => {
  for (const t of ['Ana&nbsp;Example', 'Ana&#32;Example', 'Ana&#x20;Example', 'ana%20example', '/n/Ana%2DExample', '/n/%C3%81na-Example'])
    assert.equal(f(t), true, t);
});

test('a handle, with or without its @, its parts apart or joined', () => {
  for (const t of ['by @tide.example', 'tide.example', 'tide example', 'Reedwalker wrote'])
    assert.equal(f(t), true, t);
  assert.equal(f('tidex example2'), false);
});

test('a never-show word, one word included, as a whole word', () => {
  assert.equal(f('the riverbend group'), true);
  assert.equal(f('RIVERBEND'), true);
  assert.equal(f('riverbends'), false);
});

test('a one-word name is not looked for, and a part of a name alone is not a hit', () => {
  const one = nameFinder({ names: ['Ana', 'Ana Example'] });
  for (const t of ['Ana', 'Example', 'an example', 'banana example']) assert.equal(one(t), false, t);
});

test('the allow list clears a text it allows, and only that text', () => {
  const a = nameFinder({ names: ['Example Park'], allow: ['Example Park'] });
  assert.equal(a('meet at Example Park'), false);
  assert.equal(a('meet at example-park'), false);
  assert.equal(nameFinder({ names: ['Ana Example'], allow: ['Ana Example Park'] })('Ana Example'), true);
});

test('an empty list finds nothing, and nothing is found in an empty text', () => {
  const none = nameFinder({});
  assert.equal(none('Ana Example'), false);
  assert.equal(f(''), false);
  assert.equal(f(undefined), false);
});

test('spans says where each hit stands in the text as written, and redact covers exactly those, never saying the name', () => {
  const t = 'from Ána Exâmple and @tide.example, with riverbend';
  const at = f.spans(t);
  assert.deepEqual(at.map(([a, b]) => t.slice(a, b)), ['Ána Exâmple', 'tide.example', 'riverbend']);
  assert.equal(f.redact(t, '[name]'), 'from [name] and @[name], with [name]');
});

test('the page check reads each attribute on its own: two attributes beside each other are not one text', async () => {
  const { pageNameProblems } = await import('../src/index.mjs');
  const people = { people: [{ handle: '', title: '', full_name: 'Ana Example' }] };
  assert.deepEqual(pageNameProblems('<a title="Ana" aria-label="Example">x</a>', people), []);
  assert.deepEqual(pageNameProblems('<a title="Ana Example">x</a>', people), ["a person's name in portal.html (an attribute)"]);
});
