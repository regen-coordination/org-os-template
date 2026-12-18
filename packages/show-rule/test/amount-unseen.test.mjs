// packages/show-rule/test/amount-unseen.test.mjs — the amount check reads a title with what cannot be seen taken out too
// (show rule 0.2.1, portals 0.4.2 item 2, ruled by p7D on 18 Dec 2026 from round 2g's F2): statesAmount tested the title and
// its NFKC form only, so one zero-width space, soft hyphen or tag inside a sum or its currency hid it. Now each pattern is
// asked of the title as written AND of the title without UNSEEN (withoutUnseen): found if either finds it, so the fix never
// loses an answer 0.2.0 gave. One red test per pattern. Every title is invented.
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AMOUNTS, statesAmount, withoutUnseen } from '../src/private-fields.mjs';

const Z = '\u200B';
/** Show rule 0.2.0's reading, kept here to hold the fix to it: the title and its NFKC form, nothing taken out. */
const before = (t) => AMOUNTS.some((a) => a.test(t) || a.test(t.normalize('NFKC')));

/** For each pattern, in its order: a title it finds, and the same with one invisible character inside what it finds. */
const EACH = [
  ['a sign before', '$300 for seed', `$${Z}300 for seed`],
  ['a sign after', 'about 300€ for seed', `about 300${Z}€ for seed`],
  ['a code before', 'USD 300 for seed', `US${Z}D 300 for seed`],
  ['an ISO code before', 'CHF 300 for seed', `CH${Z}F 300 for seed`],
  ['a code that is also a word, before a large sum', 'TOP 10,000 raised', `TO${Z}P 10,000 raised`],
  ['an ISO code after', 'about 300 CHF for seed', `about 300 C${Z}HF for seed`],
  ['a currency in words after', 'about 300 dollars for seed', `about 300 dol${Z}lars for seed`],
  ['a token after', 'about 300 BREAD for seed', `about 300 BRE${Z}AD for seed`],
  ['a million-dollar', 'a million-dollar seed bank', `a mil${Z}lion-dollar seed bank`],
  ['a sum in the treasury', '20,000 in the treasury', `20,0${Z}00 in the treasury`],
  ['a treasury of a sum', 'a treasury of 20,000', `a treasury of 20,${Z}000`],
  ['raised a sum', 'we raised 20,000 this year', `we rai${Z}sed 20,000 this year`],
  ['a grant of a sum', 'a grant of 20,000', `a gr${Z}ant of 20,000`],
  ['a sum then a grant', '20,000 grant for seed', `20,000 gr${Z}ant for seed`],
];

test('one example for each of the amount patterns, in their order', () => {
  assert.equal(EACH.length, AMOUNTS.length);
  EACH.forEach(([what, plain], i) => assert.equal(AMOUNTS[i].test(plain), true, `${i} ${what}: ${plain}`));
});

for (const [i, [what, plain, hidden]] of EACH.entries()) {
  test(`pattern ${i}, ${what}: one zero-width space inside hides it from 0.2.0, and 0.2.1 finds it`, () => {
    assert.equal(statesAmount(plain), true);
    assert.equal(AMOUNTS[i].test(hidden), false, 'the character hides it from this pattern');
    assert.equal(before(hidden), false, '0.2.0 did not find it');
    assert.equal(statesAmount(hidden), true);
  });
}

test('round 2g\'s three titles: two that 0.2.0 missed, and one it found already by its last digit (\'0 USD\')', () => {
  for (const t of [`100${Z} USD`, `100 US${Z}D`]) {
    assert.equal(before(t), false, JSON.stringify(t));
    assert.equal(statesAmount(t), true, JSON.stringify(t));
  }
  assert.equal(before('10\u00AD0 USD'), true);
  assert.equal(statesAmount('10\u00AD0 USD'), true);
});

test('each class of what cannot be seen, inside a sum and inside its code', () => {
  const each = { 'soft hyphen': '\u00AD', 'zero-width joiner': '\u200D', 'word joiner': '\u2060', 'byte order mark': '\uFEFF', 'a tag': '\u{E0041}',
    'Hangul filler': '\u3164', 'variation selector': '\uFE0F', 'right-to-left mark': '\u200F', 'bell': '\u0007' };
  for (const [what, c] of Object.entries(each)) {
    for (const t of [`$3${c}00 for seed`, `300 U${c}SD for seed`, `a grant of 20,${c}000`]) assert.equal(statesAmount(t), true, `${what}: ${JSON.stringify(t)}`);
  }
});

test('never loses an answer 0.2.0 gave, and finds nothing where neither form states an amount', () => {
  const titles = [...EACH.flatMap(([, p, h]) => [p, h]), 'ERC20 notes', 'Celo 2.0 for seed', 'TOP 10 seed banks', 'COP28 notes', '12 bread ovens',
    `ERC${Z}20 notes`, `Celo 2.${Z}0`, 'A seed room', `A seed${Z} room`];
  for (const t of titles) if (before(t)) assert.equal(statesAmount(t), true, JSON.stringify(t));
  for (const t of ['ERC20 notes', `ERC${Z}20 notes`, 'Celo 2.0 for seed', `Celo 2.${Z}0`, 'TOP 10 seed banks', 'COP28 notes', '12 bread ovens', `A seed${Z} room`])
    assert.equal(statesAmount(t), false, JSON.stringify(t));
});

test('what it reads is only for reading: the title is not changed, and a title longer than any is still kept out', () => {
  const t = `$${Z}300`;
  statesAmount(t);
  assert.equal(t.length, 5);
  assert.equal(withoutUnseen(t), '$300');
  assert.equal(statesAmount('x'.repeat(301)), true);
});

test('known, not read in 0.2.1: digits of other scripts (NFKD does not fold them, so they are named, not built)', () => {
  assert.equal('USD \u0663\u0660\u0660'.normalize('NFKD'), 'USD \u0663\u0660\u0660');
  assert.equal(statesAmount('USD \u0663\u0660\u0660'), false);
  assert.equal(statesAmount('USD \u0969\u0966\u0966'), false);
});

test('the README says what 0.2.1 reads, and that digits of other scripts are not read (Known)', () => {
  const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8').replace(/\s+/g, ' ');
  assert.match(readme, /read as written and without the characters that cannot be seen/);
  assert.match(readme, /Known, not changed in 0\.2\.1: digits of other scripts \(Arabic-Indic, Devanagari and the like\) are not read as digits/);
});
