// packages/show-rule/src/private-fields.mjs — private fields: what no page draws about a person or an amount (STEP-C §3,
// the second of the show rule's four parts; moved with line c, unchanged, from packages/admin/server/portal/people.ts
// (handlesOf, namesOf), sanitise.ts (the name check: nameHits, pageNameProblems) and v2/titles.ts (statesAmount)).
// Pure: it reads no file. Reading the people file, the older portal's sanitise() and a note's title rule stay in admin,
// which hands this module what it read.

/** The people file, as admin reads it (server/portal/people.ts): only what these checks look at.
 *  @typedef {{ people: { handle: string, title: string, full_name?: string, aliases?: string[] }[] }} PeopleFile */

const escapeRe = (/** @type {string} */ s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const isObj = (/** @type {unknown} */ v) => v !== null && typeof v === 'object' && !Array.isArray(v)

/** @param {PeopleFile} file @returns {string[]} */
export const handlesOf = (file) => file.people.map(p => (typeof p.handle === 'string' ? p.handle.trim() : '')).filter(h => h !== '')

/** Each person's full name, title and aliases, trimmed and de-duplicated, for the people-free name check. A single word
 *  (a first name, a one-word title or alias) is left out: it would refuse ordinary copy. */
/** @param {PeopleFile} file @returns {string[]} */
export const namesOf = (file) => {
  const all = file.people.flatMap(p => [p.full_name, p.title, ...(Array.isArray(p.aliases) ? p.aliases : [])])
    .filter((v) => typeof v === 'string').map(v => v.trim()).filter(v => /\s/.test(v))
  return [...new Set(all)]
}

/** @typedef {{ phrases: string[], deny: string[], allow: string[] }} NameCheck */
/** What separates a phrase's words as a name is written in text, a URL, a slug or an id: any run of spaces (Unicode
 *  ones too: a non-breaking or thin space), underscores or hyphens. */
const SEPARATORS = /[\s_-]+/u
/** A phrase as the name check finds it: whole, between non-letters and non-digits (Unicode, so accents count as
 *  letters), in any case, its words joined by any `SEPARATORS`, NFC; and, for a phrase of more than one word, its words
 *  run together (`anaexample` in a URL or a handle-like id). */
export const phraseRes = (/** @type {string} */ p) => {
  const words = p.normalize('NFC').trim().split(SEPARATORS).filter(w => w !== '')
  if (words.length === 0) return []
  const whole = (/** @type {string} */ body) => new RegExp(`(?<![\\p{L}\\p{N}])${body}(?![\\p{L}\\p{N}])`, 'giu')
  return [whole(words.map(escapeRe).join('[\\s_-]+')), ...(words.length > 1 ? [whole(escapeRe(words.join('')))] : [])]
}
/** A matched text as the allow list compares it: NFC, lower case, its separators gone (so an allowed text clears its
 *  separated and run-together forms alike). */
const allowKey = (/** @type {string} */ s) => s.normalize('NFC').toLowerCase().split(SEPARATORS).join('')

/** The JSON paths (`projects[0].line`) of every string that holds one of `names` as a whole phrase and is not an allowed
 *  text. Never the phrase itself. */
/** @param {unknown} model @param {NameCheck} names @returns {string[]} */
export function nameHits(model, names) {
  const phrases = [...names.phrases, ...names.deny].map(p => p.trim()).filter(p => p !== '')
  const allow = new Set(names.allow.map(a => allowKey(a.trim())))
  const res = phrases.flatMap(phraseRes)
  /** @type {string[]} */ const out = []
  const walk = (/** @type {unknown} */ node, /** @type {string} */ path) => {
    if (typeof node === 'string') {
      const text = node.normalize('NFC')
      const hit = res.some(re => [...text.matchAll(re)].some(m => !allow.has(allowKey(m[0]))))
      if (hit) out.push(path)
    } else if (Array.isArray(node)) node.forEach((v, i) => walk(v, `${path}[${i}]`))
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

/** The name check over a prerendered page, as problem lines (`a person's name in portal.html`), never the phrase. It
 *  reads the page twice: its text, with every tag (and React's `<!-- -->`) read as a space, so a first name that ends
 *  one element and a last name that opens the next read as the phrase a reader sees; and its attribute values, each
 *  on its own, so a name in a title or an aria-label is found too. */
/** @param {string} html @param {PeopleFile} people @param {{ deny?: string[], allow?: string[] }} [opts] @returns {string[]} */
export function pageNameProblems(html, people, opts = {}) {
  /** @type {NameCheck} */ const names = { phrases: namesOf(people), deny: opts.deny ?? [], allow: opts.allow ?? [] }
  const read = (/** @type {string} */ s) => readEntities(s).replace(/\s+/g, ' ')
  const attributes = [...html.matchAll(/="([^"]*)"/g)].map(m => read(m[1]))
  const hits = nameHits({ 'portal.html': read(html.replace(/<[^>]*>/g, ' ')), 'portal.html (an attribute)': attributes.join(' | ') }, names)
  return hits.map(path => `a person's name in ${path}`)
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
const AMOUNTS = [
  // a sign of any currency, before or after ($EARTH and 2022 $REGEN are tokens' names)
  /\p{Sc}\s?\.?\d/u, new RegExp(`${SUM}\\p{Sc}(?![A-Za-z])`, 'u'), new RegExp(`\\b${CODE}\\s?\\d`, 'i'),
  new RegExp(`(?<![A-Za-z\\d$])(?:${ISO})\\s?\\d`), new RegExp(`(?<![A-Za-z\\d$])(?:${WORDS})\\s?${BIG}`), new RegExp(`${SUM}(?:${ISO}|${WORDS})\\b`),
  new RegExp(`${SUM}(?:${CODE}|c(?:REAL|KES)|(?:w|s)?x?DAI|(?:w|st|r)?ETH|CELO|BTC|GTC|USDGLO|MCO2|BCT|NCT|KLIMA|(?:[A-Z][a-z]+ |US )?dollars?|euros?|pounds?|reais|pesos|rupees|tokens?)\\b`, 'i'),
  new RegExp(`${SUM}(?:BREAD|GLO|MATIC|POL|OP|ARB)\\b`), /\b(?:thousand|million|billion)[- ]dollar/i,
  new RegExp(`${BIG}\\s?\\+?\\s?(?:\\(~?\\d+\\s?%\\)\\s?)?(?:in|of) (?:the|its|their|a|[\\w.-]+['’]s?) treasury`, 'i'), new RegExp(`\\btreasury of ${BIG}`, 'i'),
  new RegExp(`\\braise[sd]? (?:about |over |nearly |some )?${BIG}`, 'i'), new RegExp(`\\b${OF}s? of (?:about |over |nearly |some )?${BIG}`, 'i'), new RegExp(`${BIG}\\s?\\+? (?:\\w+ )?${OF}\\b`, 'i'),
]
/** @param {string | undefined} title @returns {boolean} */
export const statesAmount = (title) => {
  if (title === undefined) return false
  // asked before anything is read: no pattern may cost more than a title's length allows (a full-width digit is a digit)
  if (title.length > LONGEST) return true
  const plain = title.normalize('NFKC')
  if (plain.length > 2 * LONGEST) return true
  return AMOUNTS.some(a => a.test(title) || (plain !== title && a.test(plain)))
}
