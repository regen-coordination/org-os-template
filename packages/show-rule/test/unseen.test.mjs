// packages/show-rule/test/unseen.test.mjs — the one matcher folds what cannot be seen (portals 0.4.1, ruled by p7D on
// 17 Dec 2026, 'THE MATCHER DOES NOT FOLD WHAT CANNOT BE SEEN'). A zero-width, a soft hyphen, a bidi mark, a filler, a tag
// or a control character inside a listed name split it into two words, and the name was not found while a page drew it
// whole. For comparing only: what a page shows is never changed. Every name is invented.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nameFinder, REORDERS, UNSEEN, withoutReorders, withoutUnseen } from '../src/index.mjs';

const f = nameFinder({ names: ['Marisol Quintero'] });
/** One of each class: format characters (Cf), default-ignorable letters and marks, tags, variation selectors, controls. */
const CLASSES = {
  'zero-width space U+200B (Cf)': '\u200B', 'zero-width non-joiner U+200C (Cf)': '\u200C', 'zero-width joiner U+200D (Cf)': '\u200D',
  'word joiner U+2060 (Cf)': '\u2060', 'byte order mark U+FEFF (Cf)': '\uFEFF', 'soft hyphen U+00AD (Cf)': '\u00AD',
  'left-to-right mark U+200E (Cf)': '\u200E', 'right-to-left mark U+200F (Cf)': '\u200F', 'right-to-left override U+202E (Cf)': '\u202E', 'first strong isolate U+2068 (Cf)': '\u2068',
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
  for (const [what, c] of Object.entries(CLASSES)) assert.equal(UNSEEN.test(c), true, what);
  for (const c of ['\t', '\n', '\r', ' ', 'a', '\u00E9', '\u0645']) assert.equal(UNSEEN.test(c), false, JSON.stringify(c));
});

test('UNSEEN carries no state between calls: it has no g or y flag, and two .test() calls in a row agree', () => {
  assert.equal(/[gy]/.test(UNSEEN.flags), false, UNSEEN.flags);
  for (const t of ['a\u200Bb', '\u00AD', 'x\u0007']) assert.deepEqual([UNSEEN.test(t), UNSEEN.test(t), UNSEEN.test(t)], [true, true, true], JSON.stringify(t));
  assert.equal(UNSEEN.lastIndex, 0);
});

test('withoutUnseen(text): the one way to clean a text of what cannot be seen; tab and line breaks kept', () => {
  assert.equal(withoutUnseen('Mari\u200Bsol\u00AD Quin\u202Etero\u0007\tend\n'), 'Marisol Quintero\tend\n');
  assert.equal(withoutUnseen('plain words'), 'plain words');
  assert.equal(withoutUnseen('a\u200Bb'), withoutUnseen('a\u200Bb'), 'the same answer twice');
});

test('REORDERS: what may not be drawn in a written text, the bidi embeddings, overrides and isolates and the controls but tab, LF, CR', () => {
  for (const c of ['\u202A', '\u202B', '\u202C', '\u202D', '\u202E', '\u2066', '\u2067', '\u2068', '\u2069', '\u0000', '\u0007', '\u001B', '\u007F', '\u0085', '\u009F'])
    assert.equal(REORDERS.test(c), true, c.codePointAt(0).toString(16));
  for (const c of ['\t', '\n', '\r', ' ', 'a', '\u200C', '\u200D', '\uFE0F', '\u200E', '\u00AD', '\u0645'])
    assert.equal(REORDERS.test(c), false, c.codePointAt(0).toString(16));
  assert.equal(/[gy]/.test(REORDERS.flags), false, REORDERS.flags);
  assert.deepEqual([REORDERS.test('a\u202Eb'), REORDERS.test('a\u202Eb')], [true, true]);
});

test('withoutReorders(text): a drawn text loses what reorders or hides its neighbours, and keeps joiners and selectors', () => {
  assert.equal(withoutReorders('Tide\u202Esdrow\u202C \u2066isolated\u2069\u0007 end\tand\nmore'), 'Tidesdrow isolated end\tand\nmore');
  assert.equal(withoutReorders('\u{1F469}\u200D\u{1F33E} \u0645\u06CC\u200C\u0631\u0648\u0645 \u2764\uFE0F'), '\u{1F469}\u200D\u{1F33E} \u0645\u06CC\u200C\u0631\u0648\u0645 \u2764\uFE0F');
});

test('two foldings, a name found if either finds it (O1, ruled): a symbol between the words is a gap; a symbol that stands for a letter is that letter', () => {
  const finds = nameFinder({ names: ['Marisol Quintero'] });
  for (const t of ['Marisol\u3392Quintero', 'Marisol\u2100Quintero', 'Marisol\u24D0Quintero', 'by Marisol \u3392 Quintero'])
    assert.equal(finds(t), true, 'a gap, as 802254ee read it: ' + JSON.stringify(t));
  for (const t of ['M\u24D0risol Quintero', '\uFF2D\uFF41\uFF52\uFF49\uFF53\uFF4F\uFF4C \uFF31\uFF55\uFF49\uFF4E\uFF54\uFF45\uFF52\uFF4F', 'Marisol Quint\u24D4ro'])
    assert.equal(finds(t), true, 'the letters it stands for: ' + JSON.stringify(t));
  assert.equal(finds('Marisol\u3392 and Quintero apart'), false, 'still words, not a stretch');
  const text = 'by Marisol\u3392Quintero today';
  assert.deepEqual(finds.spans(text), [[3, 19]], 'the span of the folding that found it');
  assert.equal(finds.redact(text, '[a name]'), 'by [a name] today');
  assert.equal(finds.redact('see M\u24D0risol Quintero.', '[a name]'), 'see [a name].');
});
