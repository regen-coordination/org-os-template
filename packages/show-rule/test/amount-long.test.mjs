// packages/show-rule/test/amount-long.test.mjs — the amount rule over a longer text (show rule 0.5.0; p7D, 23 Dec 2026,
// 'NEWS (engine 0.4.8, 69307f87), YOUR FOURTEEN CHOICES RULED' (9)): the 300-unit refusal stays for a title; a post's
// text or a description is read in overlapping windows, each within the cap, so no amount lies across a boundary unseen.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { statesAmount, statesAmountInText, TEXT_WINDOW, TEXT_OVERLAP, TEXT_LONGEST } from '../src/index.mjs';

const filler = (n) => 'the tide came in slowly over the flats '.repeat(Math.ceil(n / 39)).slice(0, n);

test('long text: the window is the title cap, the overlap half of it, and the numbers are said', () => {
  assert.equal(TEXT_WINDOW, 300);
  assert.equal(TEXT_OVERLAP, 150);
  assert.ok(TEXT_LONGEST >= 12000);
});

test('long text: an amount lying across every boundary a plain cut would make is caught', () => {
  for (const at of [TEXT_WINDOW - 4, TEXT_WINDOW - TEXT_OVERLAP - 3, 2 * TEXT_WINDOW - 5, 1000]) {
    const text = `${filler(at)} EUR 20,000 ${filler(900)}`; // the space: glued to a word, "EUR" is not a code
    assert.equal(statesAmountInText(text), true, `amount at ${at}`);
  }
  assert.equal(statesAmountInText(`${filler(1200)} it raised nearly 1,250,000 USDC last spring. ${filler(400)}`), true);
});

test('long text: a 300-grapheme post of emoji with no amount is not refused; as a title it still is', () => {
  const post = '🌊🦀'.repeat(150);
  assert.equal([...post].length, 300);
  assert.ok(post.length > 300);
  assert.equal(statesAmountInText(post), false);
  assert.equal(statesAmount(post), true);
});

test('long text: a long text with no amount is not refused; a title over the cap is refused as before', () => {
  assert.equal(statesAmountInText(filler(5000)), false);
  assert.equal(statesAmount(filler(301)), true);
  assert.equal(statesAmount(filler(300)), false);
});

test('long text: what cannot be read is kept out: past the longest text, or a run of digits too long to tell', () => {
  assert.equal(statesAmountInText(filler(TEXT_LONGEST + 1)), true);
  assert.equal(statesAmountInText(`${filler(400)} ${'1 2 3 4 5 '.repeat(12)} ${filler(400)}`), true);
  assert.equal(statesAmountInText(undefined), false);
  assert.equal(statesAmountInText(''), false);
});
