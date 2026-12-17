// packages/show-rule/test/unseen.test.mjs — the one matcher folds what cannot be seen (portals 0.4.1, ruled by p7D on
// 17 Dec 2026, 'THE MATCHER DOES NOT FOLD WHAT CANNOT BE SEEN'). A zero-width, a soft hyphen, a bidi mark, a filler, a tag
// or a control character inside a listed name split it into two words, and the name was not found while a page drew it
// whole. For comparing only: what a page shows is never changed. Every name is invented.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nameFinder, UNSEEN } from '../src/index.mjs';

const f = nameFinder({ names: ['Marisol Quintero'] });
/** One of each class: format characters (Cf), default-ignorable letters and marks, tags, variation selectors, controls. */
const CLASSES = {
  'zero-width space U+200B (Cf)': '\u200B', 'zero-width non-joiner U+200C (Cf)': '\u200C', 'zero-width joiner U+200D (Cf)': '\u200D',
  'word joiner U+2060 (Cf)': '\u2060', 'byte order mark U+FEFF (Cf)': '\uFEFF', 'soft hyphen U+00AD (Cf)': '\u00AD',
  'left-to-right mark U+200E (Cf)': '\u200E', 'right-to-left override U+202E (Cf)': '\u202E', 'first strong isolate U+2068 (Cf)': '\u2068',
  'Arabic letter mark U+061C (Cf)': '\u061C', 'Mongolian vowel separator U+180E (Cf)': '\u180E', 'a tag U+E0041 (Cf)': '\u{E0041}',
  'Hangul filler U+3164 (default-ignorable, a letter)': '\u3164', 'Hangul choseong filler U+115F (default-ignorable, a letter)': '\u115F',
  'variation selector U+FE0F (default-ignorable)': '\uFE0F', 'combining grapheme joiner U+034F (default-ignorable)': '\u034F',
  'bell U+0007 (Cc)': '\u0007', 'escape U+001B (Cc)': '\u001B', 'next line U+0085 (Cc)': '\u0085', 'U+009F (Cc)': '\u009F',
};

test('each class of what cannot be seen, inside a listed name, at its start and end, and between its two words: found', () => {
  for (const [what, c] of Object.entries(CLASSES)) {
    for (const t of [`by Mari${c}sol Quintero`, `by Marisol Quin${c}tero`, `by ${c}Marisol Quintero${c}`, `by Marisol${c}Quintero`, `by Marisol ${c}Quintero`, `by M${c}a${c}r${c}isol Quintero`])
      assert.equal(f(t), true, `${what}: ${JSON.stringify(t)}`);
  }
});

test('brought by an entity, or written in the list itself, the same', () => {
  assert.equal(f('by Mari&#x200B;sol Quintero'), true);
  assert.equal(f('by Mari&#8203;sol Quin&#xAD;tero'), true);
  assert.equal(nameFinder({ names: ['Mari\u200Bsol Quintero'] })('by Marisol Quintero'), true);
  assert.equal(nameFinder({ never: ['Salt\u00ADmarsh'] })('the saltmarsh beds'), true);
  assert.equal(nameFinder({ handles: ['@tide\u200B.example'] })('ask @tide.example'), true);
});

test('tab, line feed and carriage return stay gaps between words, as before', () => {
  for (const t of ['Marisol\tQuintero', 'Marisol\nQuintero', 'Marisol\r\nQuintero']) assert.equal(f(t), true, JSON.stringify(t));
  assert.equal(f('Mari\tsol Quintero'), false, 'a tab is a gap, never dropped');
});

test('compatibility forms fold: full-width, a ligature, mathematical letters, a circled letter', () => {
  assert.equal(f('by \uFF2D\uFF41\uFF52\uFF49\uFF53\uFF4F\uFF4C \uFF31\uFF55\uFF49\uFF4E\uFF54\uFF45\uFF52\uFF4F'), true, 'full-width');
  assert.equal(nameFinder({ names: ['Fiona Ruffwell'] })('by \uFB01ona Ru\uFB00well'), true, 'the fi and ff ligatures');
  assert.equal(f('by \u{1D40C}\u{1D41A}\u{1D42B}\u{1D422}\u{1D42C}\u{1D428}\u{1D425} Quintero'), true, 'mathematical bold');
  assert.equal(nameFinder({ never: ['Riverbend'] })('\u24C7iverbend'), true, 'a circled letter');
});

test('a word written with a joiner is found with it and without it; nothing else is found that was not', () => {
  const persian = nameFinder({ never: ['\u0645\u06CC\u200C\u0631\u0648\u0645'] });
  assert.equal(persian('\u0645\u06CC\u200C\u0631\u0648\u0645'), true);
  assert.equal(persian('\u0645\u06CC\u0631\u0648\u0645'), true);
  assert.equal(f('Mari sol Quintero'), false);
  assert.equal(f('Marisolo Quintero'), false);
  assert.equal(f('\u200B\u200D\u00AD'), false);
});

test('what a page shows is not changed: the spans point at the text as written, and redact keeps every other character', () => {
  const text = 'x Mari\u200Bsol Quintero y \u{1F469}\u200D\u{1F33E}';
  const [[a, b]] = f.spans(text);
  assert.equal(text.slice(a, b), 'Mari\u200Bsol Quintero');
  assert.equal(f.redact(text, '[ ]'), 'x [ ] y \u{1F469}\u200D\u{1F33E}');
});

test('UNSEEN is the one pattern: every class above, and never tab, line feed, carriage return, a letter or a space', () => {
  for (const [what, c] of Object.entries(CLASSES)) assert.equal(new RegExp(UNSEEN.source, UNSEEN.flags.replace('g', '')).test(c), true, what);
  for (const c of ['\t', '\n', '\r', ' ', 'a', '\u00E9', '\u0645']) assert.equal(new RegExp(UNSEEN.source, UNSEEN.flags.replace('g', '')).test(c), false, JSON.stringify(c));
});
