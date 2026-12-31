// packages/show-rule/src/private-fields.mjs — private fields: what no page draws about a person or an amount (STEP-C §3,
// the second of the show rule's four parts; moved with line c, unchanged, from packages/admin/server/portal/people.ts
// (handlesOf, namesOf), sanitise.ts (the name check: nameHits, pageNameProblems) and v2/titles.ts (statesAmount)).
// Pure: it reads no file. Reading the people file, the older portal's sanitise() and a note's title rule stay in admin,
// which hands this module what it read.

/** The people file, as admin reads it (server/portal/people.ts): only what these checks look at.
 *  `never` is a group's words that must never show, one word included (portals 0.4.0: `never: <word>` in its names list).
 *  @typedef {{ people: { handle: string, title: string, full_name?: string, aliases?: string[] }[], never?: string[] }} PeopleFile */

const escapeRe = (/** @type {string} */ s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const isObj = (/** @type {unknown} */ v) => v !== null && typeof v === 'object' && !Array.isArray(v)

/** A text that says something, trimmed; else nothing. */
const said = (/** @type {unknown} */ v) => (typeof v === 'string' && v.trim() !== '' ? v.trim() : undefined)
/** A people file's entries, each read into its fields (0.6.0). A plain line of text in the list is a name, or a handle where
 *  it starts with `@`, as a names file reads a line: it can only be meant as one. An entry with no full name, title, alias
 *  or handle that can be read (one written with `name:`, an empty one) protects nobody and would do so silently, so it
 *  stops whoever asks, and so does one with a name under `name:` and in no field that is read, a handle beside it or not:
 *  said by its place in the list, never by anything it holds. Asked by `namesOf` and `handlesOf` themselves, so no caller
 *  can forget it. A name of one word is readable, though it is not looked for.
 *  @param {PeopleFile} file @returns {{ handle?: string, names: string[] }[]} */
const entriesOf = (file) => {
  /** @type {number[]} */ const unread = []
  const entries = file.people.map((/** @type {unknown} */ p, i) => {
    const line = said(p)
    if (line !== undefined) return line.startsWith('@') ? { handle: line, names: [] } : { names: [line] }
    const o = isObj(p) ? /** @type {Record<string, unknown>} */ (p) : {}
    const names = [o.full_name, o.title, ...(Array.isArray(o.aliases) ? o.aliases : [o.aliases])].map(said).filter(v => v !== undefined), handle = said(o.handle)
    if (names.length === 0 && (handle === undefined || said(o.name) !== undefined)) unread.push(i + 1)
    return { ...(handle !== undefined ? { handle } : {}), names }
  })
  if (unread.length > 0) {
    const one = unread.length === 1, list = one ? `${unread[0]}` : `${unread.slice(0, -1).join(', ')} and ${unread.at(-1)}`
    throw new Error(`${one ? 'entry' : 'entries'} ${list} of the people file ${one ? 'has' : 'have'} no name that can be read, so nothing would be checked against ${one ? 'it' : 'them'}: write the name under full_name, title or aliases, or the handle under handle`)
  }
  return entries
}

/** @param {PeopleFile} file @returns {string[]} */
export const handlesOf = (file) => entriesOf(file).flatMap(e => (e.handle !== undefined ? [e.handle] : []))

/** Each person's full name, title and aliases, trimmed and de-duplicated, for the people-free name check. A single word
 *  (a first name, a one-word title or alias) is left out: it would refuse ordinary copy. */
/** @param {PeopleFile} file @returns {string[]} */
export const namesOf = (file) => [...new Set(entriesOf(file).flatMap(e => e.names).filter(v => /\s/.test(v)))]

/** @typedef {{ phrases: string[], deny: string[], allow: string[] }} NameCheck */

/** The JSON paths (`projects[0].line`) of every string the matcher finds a name or a never-show word in (`deny`), apart
 *  from what the allow list allows. Never the name itself. A caller of the one matcher (portals 0.4.0). */
/** @param {unknown} model @param {NameCheck} names @returns {string[]} */
export function nameHits(model, names) {
  const finds = nameFinder({ names: names.phrases, never: names.deny, allow: names.allow })
  /** @type {string[]} */ const out = []
  const walk = (/** @type {unknown} */ node, /** @type {string} */ path) => {
    if (typeof node === 'string') { if (finds(node)) out.push(path) }
    else if (Array.isArray(node)) node.forEach((v, i) => walk(v, `${path}[${i}]`))
    else if (isObj(node)) for (const [k, v] of Object.entries(node)) walk(v, path ? `${path}.${k}` : k)
  }
  walk(model, '')
  return out
}

/** The entities `renderToString` writes, and any numeric one, read back as characters. */
const readEntities = (/** @type {string} */ s) => s
  .replace(/&#x([0-9a-f]+);/gi, (_m, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_m, d) => String.fromCodePoint(Number(d)))
  .replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')

/** A text percent-decoded, as a reader's browser shows an address; a sequence that does not decode is kept as written. */
const percentDecoded = (/** @type {string} */ s) => {
  try { return decodeURIComponent(s) } catch { return s.replace(/%[0-9a-f]{2}/gi, m => { try { return decodeURIComponent(m) } catch { return m } }) }
}
/** What cannot be seen, which the matcher drops before it compares (portals 0.4.1, ruled 17 Dec 2026): every code point that
 *  is Default_Ignorable or a format character (Cf), and every control character (Cc) but tab, line feed and carriage
 *  return, which stay gaps between words. A zero-width space, a joiner, a soft hyphen, a bidi mark, a filler or a tag
 *  inside a listed name must not hide it. For comparing only: a page's words are drawn as they are written (a joiner is
 *  how some scripts and emoji are written). The one list: whoever cleans a text takes it from here, through withoutUnseen.
 *  Without the g flag, so it carries no state between two calls of .test(). */
export const UNSEEN = /(?![\t\n\r])[\p{Default_Ignorable_Code_Point}\p{Cf}\p{Cc}]/u
const UNSEEN_ALL = new RegExp(UNSEEN.source, 'gu')
/** A text without what cannot be seen (UNSEEN); tab, line feed and carriage return kept. @param {string} text @returns {string} */
export const withoutUnseen = (text) => text.replace(UNSEEN_ALL, '')
/** What may not be DRAWN in a written text, because it reorders or hides its neighbours: the bidi embeddings, overrides
 *  and isolates (U+202A-202E, U+2066-2069) and the control characters but tab, line feed and carriage return. Joiners
 *  and variation selectors are not in it (scripts and emoji need them); the gate compares with UNSEEN. Without g. */
export const REORDERS = /(?![\t\n\r])[\u202A-\u202E\u2066-\u2069\p{Cc}]/u
const REORDERS_ALL = new RegExp(REORDERS.source, 'gu')
/** A text as it may be drawn: without REORDERS; joiners, selectors, tab and line breaks kept. @param {string} text @returns {string} */
export const withoutReorders = (text) => text.replace(REORDERS_ALL, '')
/** The two ways the matcher folds a text, and why there are two (portals 0.4.1, swarm O1, ruled 17 Dec 2026): a fix to
 *  the matcher never loses an answer it gave. 'apart' folds as 0.4.0 did (each character by NFD, accents off), so a
 *  symbol that is not a letter or a digit stays a gap between words ('Marisol\u3392Quintero' is two words); 'letters'
 *  folds each character by NFKD, so a symbol that stands for letters is those letters (a circled, squared or full-width
 *  letter, a ligature). Each drops what cannot be seen (UNSEEN) and is in lower case. A name is found if either finds it.
 *  @typedef {'apart' | 'letters'} Folding */
/** @type {Folding[]} */ const FOLDINGS = ['apart', 'letters']
/** A text folded one way, with, for each folded unit, the span of the character of the text as written that it came
 *  from. @param {string} text @param {Folding} how */
const folded = (text, how) => {
  let out = ''
  /** @type {number[]} */ const from = [], to = []
  let at = 0
  for (const ch of text) {
    const f = UNSEEN.test(ch) ? '' : withoutUnseen(ch.normalize(how === 'letters' ? 'NFKD' : 'NFD').replace(/\p{M}/gu, '')).toLowerCase()
    for (let k = 0; k < f.length; k++) { from.push(at); to.push(at + ch.length) }
    out += f; at += ch.length
  }
  return { out, from, to }
}
const WORD_GAP = '[^\\p{L}\\p{N}]+'
/** @param {string} s @param {Folding} how */
const wordsOf = (s, how) => folded(s.normalize('NFC'), how).out.split(/[^\p{L}\p{N}]+/u).filter(w => w !== '')
const whole = (/** @type {string} */ body) => new RegExp(`(?<![\\p{L}\\p{N}])${body}(?![\\p{L}\\p{N}])`, 'gu')
/** One form's two patterns: its words apart (any run of what is not a letter or a digit between them), and run together. */
const formRes = (/** @type {string[]} */ words) => [whole(words.map(escapeRe).join(WORD_GAP)), ...(words.length > 1 ? [whole(words.map(escapeRe).join(''))] : [])]

/** What the matcher is handed: names (a name of one word is not looked for: it would refuse ordinary words), handles,
 *  words that must never show (one word included), and texts it may let through.
 *  @typedef {{ names?: string[], handles?: string[], never?: string[], allow?: string[] }} FinderList */
/** @typedef {((text: string | undefined) => boolean) & { spans: (text: string) => [number, number][], redact: (text: string, mark: string) => string }} NameFinder */

/** THE matcher (portals 0.4.0, GATE.md part 1): whether a text names somebody on the list or holds a word that must never
 *  show. It reads the text as written, with its entities read and percent-decoded, NFC, its accents folded and in any
 *  case. A name of two words or more is found with its words apart (joined by anything that is not a letter or a digit)
 *  or run together, in either order; a handle with its parts apart or joined; a never-show word as a whole word. A hit
 *  whose text the allow list allows is cleared. The title rule, the item rule and the page check only call it; `spans`
 *  says where hits stand in the text as written, and `redact` covers them, so a message can say a text without the name.
 *  @param {FinderList} list @returns {NameFinder} */
export function nameFinder(list) {
  const ways = FOLDINGS.map(how => {
    const words = (/** @type {string} */ s) => wordsOf(s, how)
    const names = (list.names ?? []).map(words).filter(w => w.length > 1)
    const res = [
      ...names.flatMap(w => [...formRes(w), ...formRes([...w].reverse())]),
      ...(list.handles ?? []).map(words).filter(w => w.length > 0).flatMap(formRes),
      ...(list.never ?? []).map(words).filter(w => w.length > 0).flatMap(formRes),
    ]
    const allowed = new Set((list.allow ?? []).map(a => words(a).join('')).filter(k => k !== ''))
    return { how, res, allowed }
  })
  const res = ways.flatMap(w => w.res)
  /** Where hits stand in the text as written, by either folding; spans that overlap merge, so where both find, the wider.
   *  @param {string} text @returns {[number, number][]} */
  const spans = (text) => {
    /** @type {[number, number][]} */ const at = []
    for (const way of ways) {
      const f = folded(text, way.how)
      for (const re of way.res) for (const m of f.out.matchAll(re)) {
        const a = m.index ?? 0, b = a + m[0].length
        if (b > a && !way.allowed.has(wordsOf(m[0], way.how).join(''))) at.push([f.from[a], f.to[b - 1]])
      }
    }
    at.sort((x, y) => x[0] - y[0] || y[1] - x[1])
    /** @type {[number, number][]} */ const merged = []
    for (const s of at) { const last = merged[merged.length - 1]; if (last && s[0] < last[1]) last[1] = Math.max(last[1], s[1]); else merged.push([s[0], s[1]]) }
    return merged
  }
  const finder = /** @type {NameFinder} */ ((/** @type {string | undefined} */ text) => {
    if (typeof text !== 'string' || text === '' || res.length === 0) return false
    const written = text.normalize('NFC'), read = readEntities(written)
    return [...new Set([written, read, percentDecoded(read)])].some(t => spans(t).length > 0)
  })
  finder.spans = (text) => (res.length === 0 ? [] : spans(text))
  finder.redact = (text, mark) => { let out = text; for (const [a, b] of spans(text).reverse()) out = out.slice(0, a) + mark + out.slice(b); return out }
  return finder
}

/** The name check over a prerendered page, as problem lines (`a person's name in portal.html`), never the phrase. It
 *  reads the page twice: its text, with every tag (and React's `<!-- -->`) read as a space, so a first name that ends
 *  one element and a last name that opens the next read as the phrase a reader sees; and its attribute values, each
 *  on its own, so a name in a title or an aria-label is found too. */
/** @param {string} html @param {PeopleFile} people @param {{ deny?: string[], allow?: string[] }} [opts] @returns {string[]} */
export function pageNameProblems(html, people, opts = {}) {
  // a caller of the one matcher (portals 0.4.0): as strict as the title rule, handles and the group's never-show words too
  const finds = nameFinder({ names: namesOf(people), handles: handlesOf(people), never: [...(people.never ?? []), ...(opts.deny ?? [])], allow: opts.allow ?? [] })
  const read = (/** @type {string} */ s) => readEntities(s).replace(/\s+/g, ' ')
  const attributes = [...html.matchAll(/="([^"]*)"/g)].map(m => read(m[1]))
  // each attribute on its own: the matcher crosses any gap that is not a letter or a digit, so two attributes are never
  // read as one text
  return [...(finds(read(html.replace(/<[^>]*>/g, ' '))) ? ['portal.html'] : []), ...(attributes.some(a => finds(a)) ? ['portal.html (an attribute)'] : [])]
    .map(path => `a person's name in ${path}`)
}

/** Whether a title states an amount of money, where it can tell: no page shows one of another group's (LD-2026-054 item 7), and a title
 *  is another group's words. Some tokens are also words ("12 bread ovens") or names with a version ("Celo 2.0"), and some codes are
 *  ("TOP 10", "COP28"): those count in capitals, or after, or before a sum by its size. Not told: a sum in words ("half a million",
 *  "40 bucks"), a token that is in no list here. A title longer than any is not read, and is kept out: nobody can tell what it states. */
const LONGEST = 300
// A number that stands by itself (not ERC20's, not ERC-20's), as people write one: 12,000 · 12 000 · 2.5m · 1M+ · ~300,000 (~10%).
const MANY = '(?:[kKmMbB]|[mMbB][nN]|[mM][iI][lL]|[tT][hH][oO][uU][sS][aA][nN][dD]|[mMbB][iI][lL][lL][iI][oO][nN]|[lL][aA][kK][hH]|[cC][rR][oO][rR][eE])'
const SUM = `(?<![A-Za-z\\d]|[A-Za-z]-|\\d[.,])\\d[\\d.,\\u00a0\\u202f ]*${MANY}?\\s?\\+?\\s?(?:\\(~?\\d+\\s?%\\)\\s?)?`
/** A number large enough to be a sum where the words about it say so. */
const BIG = `~?(?:\\d{1,3}(?:[.,'’ ]\\d{3})+|\\d{5,}|\\d+(?:[.,]\\d+)?\\s?${MANY}\\b)`
const CODE = '(?:USD[CT]?|cUSD|cEUR|EUR|GBP|BRL|DAI)', OF = '(?:grant|round|pool|budget|prize|donation|bounty|loan)'
/** ISO 4217, apart from the codes above; and, apart from these, the ones that are also a word or a name people write before a number. */
const ISO = 'AED|AFN|AOA|ARS|AUD|AWG|AZN|BBD|BDT|BGN|BHD|BIF|BMD|BND|BSD|BTN|BWP|BYN|BZD|CAD|CDF|CHF|CLP|CNY|CRC|CUC|CVE|CZK|DJF|DKK|DOP|DZD|EGP|ERN|ETB|FJD|FKP|GHS|GIP|GMD|GNF|GTQ|GYD|HKD|HNL|HRK|HTG|HUF|IDR|ILS|INR|IQD|IRR|ISK|JMD|JOD|JPY|KES|KGS|KHR|KMF|KPW|KRW|KWD|KYD|KZT|LBP|LKR|LRD|LSL|LYD|MDL|MGA|MKD|MMK|MNT|MRU|MUR|MVR|MWK|MXN|MYR|MZN|NAD|NGN|NOK|NPR|NZD|OMR|PAB|PGK|PHP|PKR|PLN|PYG|QAR|RSD|RUB|RWF|SBD|SCR|SDG|SEK|SGD|SHP|SLE|SLL|SRD|SSP|STN|SVC|SYP|SZL|THB|TJS|TMT|TND|TTD|TWD|TZS|UAH|UGX|UYU|UZS|VED|VES|VND|VUV|WST|XAF|XCD|XCG|XDR|XOF|XPF|XSU|YER|ZAR|ZMW|ZWG|ZWL'
const WORDS = 'ALL|AMD|ANG|BAM|BOB|COP|CUP|GEL|LAK|MAD|MOP|NIO|PEN|RON|SAR|SOS|TOP|TRY'
/** The amount patterns, in their order; each asked of a title as written and without what cannot be seen (0.2.1). Read only. */
export const AMOUNTS = Object.freeze([
  // a sign of any currency, before or after ($EARTH and 2022 $REGEN are tokens' names)
  /\p{Sc}\s?\.?\d/u, new RegExp(`${SUM}\\p{Sc}(?![A-Za-z])`, 'u'), new RegExp(`\\b${CODE}\\s?\\d`, 'i'),
  new RegExp(`(?<![A-Za-z\\d$])(?:${ISO})\\s?\\d`), new RegExp(`(?<![A-Za-z\\d$])(?:${WORDS})\\s?${BIG}`), new RegExp(`${SUM}(?:${ISO}|${WORDS})\\b`),
  new RegExp(`${SUM}(?:${CODE}|c(?:REAL|KES)|(?:w|s)?x?DAI|(?:w|st|r)?ETH|CELO|BTC|GTC|USDGLO|MCO2|BCT|NCT|KLIMA|(?:[A-Z][a-z]+ |US )?dollars?|euros?|pounds?|reais|pesos|rupees|tokens?)\\b`, 'i'),
  new RegExp(`${SUM}(?:BREAD|GLO|MATIC|POL|OP|ARB)\\b`), /\b(?:thousand|million|billion)[- ]dollar/i,
  new RegExp(`${BIG}\\s?\\+?\\s?(?:\\(~?\\d+\\s?%\\)\\s?)?(?:in|of) (?:the|its|their|a|[\\w.-]+['’]s?) treasury`, 'i'), new RegExp(`\\btreasury of ${BIG}`, 'i'),
  new RegExp(`\\braise[sd]? (?:about |over |nearly |some )?${BIG}`, 'i'), new RegExp(`\\b${OF}s? of (?:about |over |nearly |some )?${BIG}`, 'i'), new RegExp(`${BIG}\\s?\\+? (?:\\w+ )?${OF}\\b`, 'i'),
])
/** @param {string | undefined} title @returns {boolean} */
export const statesAmount = (title) => {
  if (title === undefined) return false
  // asked before anything is read: no pattern may cost more than a title's length allows (a full-width digit is a digit)
  if (title.length > LONGEST) return true
  // as written, and without what cannot be seen (0.2.1, round 2g F2): a zero-width space or a soft hyphen inside a sum must
  // not hide it; found if either finds it, so no answer 0.2.0 gave is lost. Each also in its NFKC form (a full-width digit).
  const seen = withoutUnseen(title)
  return [title, ...(seen !== title ? [seen] : [])].some(t => {
    const plain = t.normalize('NFKC')
    if (plain.length > 2 * LONGEST) return true
    return AMOUNTS.some(a => a.test(t) || (plain !== t && a.test(plain)))
  })
}

/** The amount rule over a longer text than a title (0.5.0; p7D, 23 Dec 2026): a post's text or a description, read in
 *  windows of TEXT_WINDOW units (the title cap, so each window is read exactly as a title is), each starting
 *  TEXT_WINDOW - TEXT_OVERLAP after the last. Every stretch of TEXT_OVERLAP units lies whole inside one window, so an
 *  amount written in fewer units than that is seen whole; the longest the patterns above describe in ordinary writing
 *  (a sum with its code and the words about it: "raised nearly 1,250,000 USDC", "~300,000 (~10%) in its treasury") is a
 *  few dozen. Two kinds of stretch could be longer, and neither can be told, so either keeps the text out: a run of
 *  digits, separators and spaces longer than TEXT_DIGITS (a sum's number is unbounded in the patterns), and a text
 *  longer than TEXT_LONGEST units. A window may begin inside a word: it can only find more, never less. */
export const TEXT_WINDOW = LONGEST, TEXT_OVERLAP = 150, TEXT_LONGEST = 24000
const TEXT_DIGITS = 100
const LONG_NUMBER = new RegExp(`[\\d.,\\u00a0\\u202f ]{${TEXT_DIGITS + 1}}`)
/** @param {string | undefined} text @returns {boolean} */
export const statesAmountInText = (text) => {
  if (text === undefined || text === '') return false
  if (text.length > TEXT_LONGEST) return true
  if ([text, withoutUnseen(text), text.normalize('NFKC')].some(t => LONG_NUMBER.test(t))) return true
  if (text.length <= TEXT_WINDOW) return statesAmount(text)
  for (let at = 0; ; at += TEXT_WINDOW - TEXT_OVERLAP) {
    if (statesAmount(text.slice(at, at + TEXT_WINDOW))) return true
    if (at + TEXT_WINDOW >= text.length) return false
  }
}
