/** A page's own stylesheet, read before it is worn (0.5.0, `theme: own`). A sheet can write text on a page (`content:`), and
 *  no check of a page's words sees it: a name could even be split over `::before` and `::after`. So a sheet draws marks and
 *  never words: a quoted string that can reach the page holds no letter and no digit, in any script. Where a string draws
 *  nothing (a font's name, a selector's attribute) letters are allowed, and it still goes through the names check, read as a
 *  browser reads it. And a sheet names nothing outside the page: no address but the page's own fonts, no other sheet.
 *
 *  What is read is the sheet as it is written into the page, its comments taken out first (css.ts). A refusal says the line
 *  and never what the sheet holds. This module reaches nothing of Node. */
import { withoutComments } from './css.ts'
import { PortalConfigError } from './errors.ts'

export interface OwnSheetOptions {
  /** The font files the page's file lists, by name: the only addresses a sheet may have. */
  fonts: readonly string[]
  /** Where the sheet is, as a refusal says it. */
  at: string
  /** The names check, asked of every string with a letter in it, decoded: throws on a listed name. */
  check?: (text: string) => void
}

type Token = { t: 'string' | 'ident' | 'fn' | 'url' | 'at' | 'other'; v: string; line: number; /** How it stands: inside `[`…`]`. */ attr?: true }
interface Block { at: string | undefined; brackets: { c: string; line: number }[]; line: number; said: Token[] }

/** Where a quoted string draws nothing: the properties whose strings are names. `src` and `syntax` only in their own rule. */
const NAMES_ONLY = new Set(['font-family', 'font', 'font-feature-settings', 'font-variation-settings', 'font-language-override', 'grid-template-areas', 'grid-template', 'grid'])
const RULES = new Set(['media', 'supports', 'container', 'layer', 'scope', 'font-face', 'keyframes', '-webkit-keyframes', 'property', 'view-transition', 'starting-style', 'page', 'position-try', 'font-feature-values', 'font-palette-values'])
/** Functions that bring a picture, an attribute's text or a counting style in. `url()` is read on its own. */
const FUNCTIONS = new Set(['src', 'image', 'image-set', '-webkit-image-set', 'cross-fade', '-webkit-cross-fade', 'element', '-moz-element', 'paint', 'attr', 'symbols', 'expression', 'url-prefix', 'domain'])
const COUNTS = new Set(['decimal', 'decimal-leading-zero'])
const LISTS = new Set(['none', 'disc', 'circle', 'square', 'decimal', 'decimal-leading-zero', 'disclosure-open', 'disclosure-closed', 'inside', 'outside', 'inherit', 'initial', 'unset', 'revert', 'revert-layer', 'important'])

/** Whether a string holds only marks a sheet may draw: spaces, punctuation, arrows, boxes, shapes, signs and pictures, by
 *  a list of them and not by leaving letters out, since a symbol can stand for a letter, a digit or a word (circled and
 *  squared ones, a flag's, braille, APL, the parts of Chinese characters, ©, ₿, a recycling number). The pictures of
 *  emoji are not on it: many of them draw words and digits, and which ones is up to the reader's machine. */
const MARKS = new RegExp(`^[${[
  ' -\\/:-@\\[-`{-~\\n\\t', '\\u00A0\\u00A1\\u00A3\\u00A5-\\u00A8\\u00AB\\u00AC\\u00AF-\\u00B1\\u00B4\\u00B6-\\u00B8\\u00BB\\u00BF\\u00D7\\u00F7', // ASCII and Latin-1
  '\\u2000-\\u200A\\u2010-\\u2027\\u202F-\\u205F\\u20AC\\u3000-\\u3003\\u3008-\\u301F', // spaces, dashes, quotes, the euro, CJK brackets
  '\\u2190-\\u21FF\\u2212\\u2215-\\u221A\\u221E\\u2234-\\u2237\\u223C\\u2248\\u2260\\u2261\\u2264\\u2265\\u22C5\\u22C6\\u22EE-\\u22F1', // arrows, and the signs of sums that look like no letter
  '\\u2300-\\u2335\\u237B-\\u237F\\u2384-\\u2394\\u2396-\\u23E7\\u23E9-\\u23FF\\u2500-\\u2620\\u2622-\\u2626\\u2628-\\u2672\\u267A-\\u2775\\u2794-\\u27BF\\u27F0-\\u27FF\\u2900-\\u297F\\u2B00-\\u2BBF\\uFE0E\\uFE0F', // technical marks, boxes, shapes, signs, more arrows
].join('')}]*$`, 'u')
const onlyMarks = (s: string): boolean => MARKS.test(s)

const IDENT = /(?:--|-?[A-Za-z_\u0080-\u{10FFFF}])[-\w\u0080-\u{10FFFF}]*/uy
const NUMBER = /[+-]?(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?(?:%|[A-Za-z]+)?|#[-\w]+/y
// only what CSS calls white space: any other blank is part of the address, as a browser reads it
const URL_REST = /[ \t\n]*(?:"([^"\\\n]*)"|'([^'\\\n]*)'|([^ \t\n"'()\\]*))[ \t\n]*\)/y

/** A quoted string's text as a browser reads it: its escapes read. `from` is after its first quote; undefined if unclosed. */
function quoted(css: string, from: number, quote: string): { v: string; to: number } | undefined {
  let v = ''
  for (let i = from; i < css.length;) {
    const c = css[i]!
    if (c === quote) return { v, to: i + 1 }
    if (c === '\n') return undefined
    if (c !== '\\') { v += c; i++; continue }
    const hex = /[0-9A-Fa-f]{1,6}/y; hex.lastIndex = i + 1
    const m = hex.exec(css)
    if (m) {
      const n = parseInt(m[0], 16)
      v += n === 0 || n > 0x10FFFF || (n >= 0xD800 && n <= 0xDFFF) ? '\uFFFD' : String.fromCodePoint(n)
      i += 1 + m[0].length; if (/[ \t\n]/.test(css[i] ?? '')) i++
    } else if (css[i + 1] === '\n') i += 2
    else { const ch = String.fromCodePoint(css.codePointAt(i + 1) ?? 0xFFFD); v += ch; i += 1 + ch.length }
  }
  return undefined
}

/** The sheet as it is written into the page, and the fonts it names; or a refusal. */
export function readOwnSheet(source: string, o: OwnSheetOptions): { css: string; fonts: string[] } {
  const plain = source.replace(/^\uFEFF/, '').replace(/\r\n?|\f/g, '\n')
  // the same text with each comment gone and its lines kept, so a refusal says the line the keeper reads
  const bare = plain.replace(/("(?:[^"\\\n]|\\[\s\S])*"?|'(?:[^'\\\n]|\\[\s\S])*'?)|\/\*[\s\S]*?(\*\/|$)/g, (m, str: string | undefined, end: string | undefined, at: number) => {
    if (str !== undefined) return str
    if (end !== '*/') throw new PortalConfigError(`${o.at}: line ${plain.slice(0, at).split('\n').length}: a comment is not closed`)
    return m.replace(/[^\n]/g, '')
  })
  read(bare, o)
  const css = withoutComments(plain), fonts = read(css, o)
  return { css, fonts }
}

function read(css: string, o: OwnSheetOptions): string[] {
  let line = 1
  const bad = (why: string, at = line): never => { throw new PortalConfigError(`${o.at}: line ${at}: ${why}`) }
  const fonts = new Set<string>()
  const blocks: Block[] = [{ at: undefined, brackets: [], line: 1, said: [] }]
  const top = () => blocks[blocks.length - 1]!

  const text = (s: Token, drawsNothing: boolean) => {
    if (onlyMarks(s.v)) return
    if (!drawsNothing) bad('a quoted string here could be drawn on the page, and a sheet draws marks, never a letter or a digit: write the words in the page\'s file (a font\'s name is quoted only in font-family, font or @font-face)', s.line)
    o.check?.(s.v)
  }
  /** What stands before a `{`: a selector, or a rule's own words. Nothing of it is drawn. */
  const prelude = (said: Token[]): string | undefined => {
    const first = said[0]
    if (first?.t === 'ident' && first.v.startsWith('--')) bad('a custom property holds no block', first.line)
    if (first?.t === 'at' && !RULES.has(first.v)) bad(`@${first.v.replace(/[^a-z-]/g, '')} is not a rule a page's own sheet may use`, first.line)
    for (const s of said) {
      if (s.t === 'url') bad('an address stands only in @font-face, and names one of the page\'s own fonts', s.line)
      if (s.t === 'string') text(s, first?.t === 'at' || s.attr === true)
    }
    return first?.t === 'at' ? first.v : undefined
  }
  /** A declaration, or a rule with no block. */
  const statement = (said: Token[], at: string | undefined) => {
    const first = said[0]
    if (!first) return
    if (first.t === 'at') {
      if (first.v !== 'layer' && first.v !== 'charset') bad(first.v === 'import' ? 'a page has one sheet: it brings in no other' : 'this rule is not one a page\'s own sheet may use', first.line)
      if (first.v === 'charset' && !(said.length === 2 && said[1]!.t === 'string' && said[1]!.v.toLowerCase() === 'utf-8')) bad('a sheet is read in UTF-8, and names no other alphabet: take the @charset line out', first.line)
      for (const s of said) { if (s.t === 'url') bad('an address stands only in @font-face', s.line); if (s.t === 'string' && first.v !== 'charset') text(s, true) }
      return
    }
    const name = first.t === 'ident' && said[1]?.v === ':' ? first.v.toLowerCase() : ''
    const isSrc = name === 'src' && at === 'font-face'
    for (const s of said) {
      if (s.t === 'url') {
        if (!isSrc || !o.fonts.includes(s.v)) bad('an address stands only in @font-face, and names one of the fonts the page\'s file lists, by its file name alone', s.line)
        fonts.add(s.v)
      }
      if (s.t === 'string') text(s, NAMES_ONLY.has(name) || isSrc || (name === 'syntax' && at === 'property'))
    }
    if (name === 'list-style' || name === 'list-style-type') for (const s of said.slice(2)) if ((s.t === 'ident' && !LISTS.has(s.v.toLowerCase())) || s.t === 'fn') bad('a list is marked with a shape or plain numbers, never letters', s.line)
    said.forEach((s, i) => {
      if (s.t !== 'fn' || !/^counters?$/.test(s.v)) return
      let deep = 1, commas = 0
      for (const x of said.slice(i + 1)) {
        if (x.t === 'fn') bad('a counter names its style itself: plain numbers only', x.line)
        if (x.v === '(' && x.t === 'other') deep++
        if (x.v === ')' && x.t === 'other' && --deep === 0) break
        if (x.v === ',' && x.t === 'other') commas++
        else if (commas === (s.v === 'counters' ? 2 : 1) && !(x.t === 'ident' && COUNTS.has(x.v.toLowerCase()))) bad('a counter draws plain numbers only (decimal, decimal-leading-zero)', x.line)
      }
    })
  }

  const closes: Record<string, string> = { ')': '(', ']': '[' }
  for (let i = 0; i < css.length;) {
    const c = css[i]!, b = top()
    const push = (t: Token['t'], v: string) => { b.said.push({ t, v, line, ...(b.brackets.at(-1)?.c === '[' ? { attr: true as const } : {}) }) }
    if (c === '\n') { line++; i++; continue }
    if (c === ' ' || c === '\t') { i++; continue }
    if (c === '\0') bad('it holds a character no sheet has')
    if (c === '\\') bad('a backslash stands only inside a quoted string')
    // comments are out by now, and taking one out can make another (`//**/*`): a browser would skip what this reads, and read
    // what this skips. The same of an html comment's marks, which a browser passes over
    if (css.startsWith('/*', i) || css.startsWith('*/', i)) bad('a comment\'s mark is left once the comments are taken out: write no comment beside a slash or a star')
    if (css.startsWith('<!--', i) || css.startsWith('-->', i)) bad('the marks of an html comment are not for a sheet')
    if (c === '"' || c === "'") {
      const q = quoted(css, i + 1, c)
      if (!q) bad('a quoted string is not closed on its line')
      push('string', q!.v); line += css.slice(i, q!.to).split('\n').length - 1; i = q!.to; continue
    }
    if (c === '@') {
      IDENT.lastIndex = i + 1
      const m = IDENT.exec(css); if (!m) bad('an @ names no rule')
      if (b.said.length > 0) bad('an @ rule begins a statement: a ; or a } is missing before it')
      push('at', m![0].toLowerCase()); i = IDENT.lastIndex; continue
    }
    NUMBER.lastIndex = i
    const n = NUMBER.exec(css); if (n) { push('other', n[0]); i = NUMBER.lastIndex; continue }
    IDENT.lastIndex = i
    const m = IDENT.exec(css)
    if (m) {
      const end = IDENT.lastIndex
      if (css[end] !== '(') { push('ident', m[0]); i = end; continue }
      const fn = m[0].toLowerCase()
      if (fn === 'url') {
        URL_REST.lastIndex = end + 1
        const u = URL_REST.exec(css); if (!u) bad('an address that cannot be read')
        push('url', u![1] ?? u![2] ?? u![3] ?? ''); line += u![0].split('\n').length - 1; i = URL_REST.lastIndex; continue
      }
      if (FUNCTIONS.has(fn)) bad(`${fn}() is not for a page's own sheet: it brings in a picture, or text no check reads`)
      push('fn', fn); b.brackets.push({ c: '(', line }); i = end + 1; continue
    }
    if (c === '(' || c === '[') { push('other', c); b.brackets.push({ c, line }); i++; continue }
    if (c === ')' || c === ']') { if (b.brackets.pop()?.c !== closes[c]) bad('a bracket closes what was not opened'); push('other', c); i++; continue }
    if (c === '{') {
      if (b.brackets.length > 0) bad('a bracket is not closed before the block', b.brackets[0]!.line)
      const at = prelude(b.said); b.said = []
      blocks.push({ at, brackets: [], line, said: [] }); i++; continue
    }
    if (c === '}' || (c === ';' && b.brackets.length === 0)) {
      if (b.brackets.length > 0) bad('a bracket is not closed before its block ends', b.brackets[0]!.line)
      statement(b.said, b.at); b.said = []
      if (c === '}') { if (blocks.length === 1) bad('a block closes that was not opened'); blocks.pop() }
      i++; continue
    }
    push('other', c); i++
  }
  const last = top()
  if (blocks.length > 1) bad('a block is not closed', last.line)
  if (last.brackets.length > 0) bad('a bracket is not closed', last.brackets[0]!.line)
  statement(last.said, undefined)
  return [...fonts]
}
