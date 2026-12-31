/** A page's own stylesheet, read before it is worn (0.5.0): it draws marks and never words, and names nothing but the
 *  page's own fonts. A refusal says the line, never what the sheet holds. Every sheet and name here is invented. */
import { describe, expect, it } from 'vitest'
import { readOwnSheet } from '../../src/ownSheet.ts'

const FONTS = ['serif.woff2']
const read = (css: string, check?: (t: string) => void) => readOwnSheet(css, { fonts: FONTS, at: 'portals/home/look.css', ...(check ? { check } : {}) })
const refused = (css: string, why: RegExp) => { expect(() => read(css), css).toThrow(why); expect(() => read(css), css).toThrow(/portals\/home\/look\.css/) }

describe('what a sheet may do', () => {
  it.each([
    ['its own font, quoted or not', '@font-face { font-family: "Old Serif"; src: url(serif.woff2) format("woff2"), url("serif.woff2") format("woff2") }'],
    ['marks before and after', '.a::before { content: "← " } .b::after { content: "" } .c::after { content: \'·\' } .d { content: "\\2192" }'],
    ['colours and font names in custom properties', ':root { --c: #7fdda5; --gap: 12px; --serif: Newsreader, Iowan Old Style, serif; --g: var(--c) }'],
    ['quoted names where nothing is drawn', 'body { font-family: "Old Serif", serif; font: 19px/1.4 "Old Serif"; font-feature-settings: "liga" 1; font-variation-settings: "opsz" 20; grid-template-areas: "a b" "c d" }'],
    ['selectors by attribute', '[data-subject="funding"] { --c: red } html[data-subjects^="funding"], .item[data-subjects~="funding"] { color: red } .wall:not(:has([data-kind="link"])) { gap: 0 }'],
    ['new things browsers read', '@view-transition { navigation: auto } @media (prefers-reduced-motion: reduce) { @view-transition { navigation: none } } @supports not (backdrop-filter: blur(1px)) { .a { background: color-mix(in srgb, var(--c) 62%, transparent) } } @container (width > 40em) { .a { gap: 1px } } @layer base { .a { gap: 1px } } .a { &:hover { gap: 2px } }'],
    ['plain counters', 'ol { counter-reset: n } li::before { counter-increment: n; content: counter(n) } li::after { content: counter(n, decimal-leading-zero) "." }'],
    ['day and night', ':root { color-scheme: light dark } @media (prefers-color-scheme: dark) { :root { --bg: #141a22 } }'],
  ])('%s', (_what, css) => { expect(() => read(css)).not.toThrow() })

  it('comments are taken out of what is written', () => { expect(read('/* a note to myself */\n.a { gap: 1px }').css).toBe('.a { gap: 1px }') })
  it('it says which of its fonts it names', () => {
    expect(read('@font-face { font-family: X; src: url(serif.woff2) }').fonts).toEqual(['serif.woff2'])
    expect(read('.a { gap: 1px }').fonts).toEqual([])
  })
})

describe('a sheet writes no words', () => {
  it.each([
    ['content', '.a::before { content: "Ana" }'], ['a digit', '.a::before { content: "7" }'], ['another script', '.a::before { content: "Ана" }'],
    ['an escaped letter', '.a::before { content: "\\41 na" }'], ['a letter behind a line break', '.a::before { content: "\\\nA" }'],
    ['a letter in a circle', '.a::before { content: "Ⓐ" }'], ['a dark circled letter', '.a::before { content: "🅐" }'], ['a flag\'s letters', '.a::before { content: "🇦" }'],
    ['a full-width letter', '.a::before { content: "Ａ" }'], ['braille', '.a::before { content: "⠁" }'], ['a private letter', '.a::before { content: "\\e001" }'], ['what cannot be seen', '.a::before { content: "\\200b" }'],
    ['a custom property', ':root { --w: "abc" }'], ['a custom property\'s fallback', '.a::before { content: var(--x, "abc") }'], ['quotes', '.a { quotes: "a" "b" }'], ['a list\'s marker', 'li { list-style-type: "a" }'], ['the short form of it', 'li { list-style: "a" }'],
    ['a registered property', '@property --w { syntax: "*"; inherits: true; initial-value: "abc" }'], ['a split name', '.a::before { content: "An" } .a::after { content: "a" }'],
    ['the cut of a long line', '.a { text-overflow: "abc" }'], ['a hyphen of its own', '.a { hyphenate-character: "a" }'], ['emphasis', '.a { text-emphasis: "a" }'],
    ['inside a nested rule', '.a { &::before { content: "abc" } }'], ['with no semicolon at the end', '.a::before { content: "abc"'.concat('}')], ['in capitals', '.a::before { CONTENT: "abc" }'],
    ['after an ordinary property', '.a { font-family: "Old Serif"; content: "abc" }'],
  ])('refused: %s', (_what, css) => refused(css, /line \d+/))

  it('nor by a counter or a list that counts in letters, nor from an attribute', () => {
    refused('li::before { content: counter(n, upper-alpha) }', /line 1/)
    refused('li::before { content: counters(n, ".", lower-roman) }', /line 1/)
    refused(':root { --s: upper-alpha } li::before { content: counter(n, var(--s)) }', /line 1/)
    refused('li { list-style-type: upper-alpha }', /line 1/)
    refused('li { list-style: var(--x) }', /line 1/)
    refused('@counter-style x { system: cyclic; symbols: "a" "b" }', /line 1/)
    refused('li { list-style-type: symbols("*") }', /line 1/)
    refused('.a::before { content: attr(href) }', /line 1/)
  })

  it('the refusal says the line and never the word', () => {
    expect(() => read('.a { gap: 1px }\n/* two\nlines */\n.b::before { content: "Marisol Quintero" }')).toThrow(/line 4/)
    try { read('.b::before { content: "Marisol Quintero" }') } catch (e) { expect(String(e)).not.toMatch(/Marisol|Quintero/) }
  })

  it('a string where nothing is drawn still goes through the names check, decoded', () => {
    const check = (t: string) => { if (/Marisol Quintero/.test(t)) throw new Error('held') }
    expect(() => read('[data-x="Marisol Quintero"] { gap: 1px }', check)).toThrow('held')
    expect(() => read('.a { font-family: "Marisol\\20 Quintero" }', check)).toThrow('held')
    expect(() => read('.a { font-family: "Marisol" }', check)).not.toThrow()
  })
})

describe('a sheet names nothing outside the page', () => {
  it.each([
    ['another sheet', '@import "https://elsewhere.example/a.css";'], ['another sheet, by address', '@import url(a.css);'], ['a remote font', '@font-face { font-family: X; src: url(https://elsewhere.example/a.woff2) }'],
    ['a font not listed', '@font-face { font-family: X; src: url(other.woff2) }'], ['a font by a path', '@font-face { font-family: X; src: url("../serif.woff2") }'], ['a font by //', '@font-face { font-family: X; src: url(//elsewhere.example/serif.woff2) }'],
    ['a picture', '.a { background: url(serif.woff2) }'], ['a data address', '.a { background: url(data:image/png;base64,AAAA) }'], ['a data font', '@font-face { font-family: X; src: url("data:font/woff2;base64,AAAA") }'],
    ['a picture with no url()', '.a { background: image-set("a.png" 1x) }'], ['the older name of it', '.a { background: -webkit-image-set(url(a.png) 1x) }'], ['src()', '@font-face { font-family: X; src: src("https://elsewhere.example/a") }'],
    ['an address in a custom property', ':root { --i: url(serif.woff2) }'], ['URL in capitals', '.a { background: URL(a.png) }'], ['a namespace', '@namespace x url(https://elsewhere.example/);'],
    ['an escaped url', '.a { background: u\\72l(a.png) }'], ['a comment inside its name', '.a { background: u/**/rl(a.png) }'], ['a rule it does not know', '@document domain("x") { .a { gap: 1px } }'], ['a script\'s way in', '.a { width: expression(1) }'],
  ])('refused: %s', (_what, css) => refused(css, /line \d+/))
})

describe('a sheet that does not read to its end', () => {
  it.each([['a string', '.a::before { content: "x }'], ['a block', '.a { gap: 1px'], ['a bracket', '.a { width: calc(1px }'], ['one block too many', '.a { gap: 1px } }'], ['a comment', '.a { gap: 1px } /* on and on'], ['a backslash outside a string', '.a\\:b { gap: 1px }'], ['a NUL', '.a { gap: 1px }\0']])('refused: %s', (_what, css) => refused(css, /line \d+/))
})

describe('what a browser would read otherwise than this reader', () => {
  const behind = (hidden: string) => `.a::before { font-family: //**/* ' */ serif; ${hidden}; font-family: //**/* ' */ serif }`
  it.each([
    ['a comment made by taking one out, with words behind it', behind('content: "abc"')],
    ['with an address behind it', behind('background: url(https://elsewhere.example/p.png)')],
    ['with a name in two strings behind it', behind('content: "Mari" "sol Quintero"')],
    ['one made at the end', '.a { gap: 1px } //**/*'], ['a comment\'s end alone', '.a { gap: 1px } */ .b { gap: 1px }'],
    ['the marks of an html comment', '<!-- .a { gap: 1px }'], ['and its end', '.a { gap: 1px } --> .b { gap: 1px }'], ['a rule named in the middle of a statement', '.a { gap: 1px @media; }'],
  ])('refused: %s', (_what, css) => refused(css, /line 1/))
  it('a space no browser reads as one beside a font\'s name is part of the name', () => { for (const s of ['\ufeff', '\u00a0', '\u2003']) for (const u of [`${s}serif.woff2`, `serif.woff2${s}`]) refused(`@font-face { font-family: X; src: url(${u}) }`, /line 1/) })
  it('a division and a star are no comment', () => { expect(() => read('* { font: 19px/1.4 serif; width: calc(4px / 2 * 3) } .a > * { grid-area: 1 / 2 } .a { background: linear-gradient(red, red) 0 92% / 100% 1px }')).not.toThrow() })
})

describe('the marks a sheet may draw are a list, not whatever is no letter', () => {
  it.each([...'→←↗·•–—“”«»…¡¿§°±×÷✓✗✕★☆♥☞◆○●▶▲■│└⟳⌘⏎☀❦〈「−√∞∴≈≠⋆⋮⟵⬅', '☀\uFE0E', '\u00A0', '→ '])('drawn: %s', m => { expect(() => read(`.a::before { content: "${m}" }`)).not.toThrow() })
  it.each(['⻢⻰', '⍺', '⍳', '®', '©', '™', '℗', '🔟', '🔤', '🔝', '💯', '🏧', '₳', '₿', '¢', '∃', '∀', '∂', 'ª', '\u2028', '\u20DD', '\uFFFD', '\u200D', '⏨', '⎁', '☡', '☧', '♳', '♹', '🚾', '💤', '📴', '🥇', '📅', '🌱', '⨧', '⊤', '∪', '∨', '⊂', '№'])('refused: %s', m => refused(`.a::before { content: "${m}" }`, /line 1/))
})

it('a sheet is read in UTF-8 and says no other: a browser would read other letters than this does', () => {
  for (const c of ['@charset "shift_jis";', '@charset "windows-1251";', '/**/@charset "utf-16";', '@charset utf-8;', '@charset "utf-8" x;', '@charset "Ana";']) refused(`${c} .a { gap: 1px }`, /line 1/)
  for (const c of ['@charset "utf-8";', '@charset "UTF-8";']) expect(() => read(`${c} .a { gap: 1px }`)).not.toThrow()
})
