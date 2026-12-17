/** A site's feed, RSS 2.0 or Atom (0.6.0, SIDES.md; ruled 17 Dec 2026, 04:53Z, 11:28Z and 11:36Z): the engine's own
 *  reader, no dependency, narrow on purpose. It finds the items or entries and, in each, a title, a link and a day, and
 *  nothing else: never a description, content, summary, author, enclosure or picture. It refuses a DOCTYPE and any
 *  declaration, an encoding other than UTF-8, and caps the bytes and the entries; it expands only the five built-in
 *  entities and numeric ones and treats CDATA as text. A link is kept only if it is https on the feed's own host or a
 *  host the file names. The parse has its own bound in time, apart from the read's deadline: a tag over FEED_TAG_MAX is
 *  refused, a field stops at FEED_FIELD_MAX, and nothing in it goes back over what it has read, so a hostile megabyte is
 *  refused or read in linear time. Pure: the read is readFeed's, through the account reader's guard; no board draws a
 *  feed yet. */
import type { AccountGuard, AccountReader } from './account.ts'
import { PortalConfigError } from '../errors.ts'
import { withoutReorders } from '../showRule.ts'

/** The most one feed may weigh. */
export const FEED_MAX_BYTES = 1024 * 1024
/** The most entries one feed may hold; past it the feed is refused, not cut. */
export const FEED_MAX_ITEMS = 500
/** The longest tag a feed may hold, attributes and all; past it the feed is refused. */
export const FEED_TAG_MAX = 8 * 1024
/** The most of one field (a title, a link, a day) that is read; a field past it is not taken. */
export const FEED_FIELD_MAX = 4 * 1024
/** The longest title, after its spaces are folded; an entry with a longer one is dropped and counted, never cut. */
export const FEED_TITLE_MAX = 300

/** One entry as a board may take it: words a person wrote (a title), so a written source's, through the names check. */
export interface FeedEntry { title: string; link?: string; day?: string }
/** What a feed gave, and how many entries it held that are not drawn: with no title, or with one too long. */
export interface FeedRead { entries: FeedEntry[]; dropped: { noTitle: number; longTitle: number } }

/** An address as a line says it: its origin and path, never its query or fragment, which can carry a key. Every line
 *  that prints a source's address goes through it (SIDES.md, ruled 17 Dec 2026). */
export function addressSaid(url: string): string {
  let u: URL
  try { u = new URL(url) } catch { return '(not an address)' }
  return u.host === '' ? '(not an address)' : `${u.protocol}//${u.host}${u.pathname}`
}

/** A title is drawn without what reorders or hides the words beside it: the show rule's REORDERS, through
 *  withoutReorders (controls but tab and line breaks, the bidi embeddings, overrides and isolates). Joiners and
 *  variation selectors stay, as scripts and emoji need them; what cannot be seen is the names check's to drop (UNSEEN),
 *  so a listed name split by one is still found. The feed keeps no list of its own. */

const BUILT_IN: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: '\'' }
const decode = (s: string): string => s.replace(/&(#[xX][0-9a-fA-F]{1,8}|#[0-9]{1,10}|[A-Za-z][\w.-]{0,31});/g, (m, e: string) => {
  if (e[0] !== '#') return BUILT_IN[e] ?? m
  const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)
  return Number.isFinite(n) && n > 0 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : m
})
const folded = (s: string): string => s.replace(/\s+/g, ' ').trim()
/** Markup an html title carries, read as a space: one pass, each tag skipped to its end, a '<' with no '>' after it kept. */
const unmarked = (s: string): string => {
  const last = s.lastIndexOf('>')
  let out = '', i = 0
  while (i < s.length) {
    if (s[i] === '<' && i < last) { i = s.indexOf('>', i) + 1; out += ' '; continue }
    out += s[i]; i++
  }
  return out
}
/** A tag's attributes, read in one pass: name, '=', a quoted value. */
const attributesOf = (inner: string): Record<string, string> => {
  const out: Record<string, string> = {}
  let i = 0
  const space = (c: string | undefined) => c === ' ' || c === '\t' || c === '\n' || c === '\r'
  while (i < inner.length) {
    while (i < inner.length && space(inner[i])) i++
    const a = i
    while (i < inner.length && !space(inner[i]) && inner[i] !== '=') i++
    const name = inner.slice(a, i)
    while (i < inner.length && space(inner[i])) i++
    if (inner[i] !== '=') { if (i === a) i++; continue }
    i++
    while (i < inner.length && space(inner[i])) i++
    const q = inner[i]
    if (q !== '"' && q !== '\'') continue
    const end = inner.indexOf(q, i + 1)
    if (end === -1) break
    if (name !== '') out[name] = decode(inner.slice(i + 1, end))
    i = end + 1
  }
  return out
}

type Token = { t: 'open'; name: string; inner: string; closed: boolean } | { t: 'close'; name: string } | { t: 'text'; text: string; raw: boolean }

/** The tokens of an XML text, in order: what a feed's reader needs and no more (no namespaces resolved, no DTD read). */
function tokens(text: string, refuse: (why: string) => never): Token[] {
  const out: Token[] = []
  let i = 0
  while (i < text.length) {
    if (text[i] !== '<') {
      const j = text.indexOf('<', i), end = j === -1 ? text.length : j
      out.push({ t: 'text', text: text.slice(i, end), raw: true }); i = end; continue
    }
    if (text.startsWith('<![CDATA[', i)) {
      const j = text.indexOf(']]>', i + 9), end = j === -1 ? text.length : j
      out.push({ t: 'text', text: text.slice(i + 9, end), raw: false }); i = j === -1 ? text.length : j + 3; continue
    }
    if (text.startsWith('<!--', i)) { const j = text.indexOf('-->', i + 4); i = j === -1 ? text.length : j + 3; continue }
    if (text.startsWith('<?', i)) { const j = text.indexOf('?>', i + 2); i = j === -1 ? text.length : j + 2; continue }
    if (text.startsWith('<!', i)) {
      const head = text.slice(i + 2, i + 9).toUpperCase()
      if (head.startsWith('DOCTYPE')) refuse('it declares a DOCTYPE, which a feed is not read with')
      if (head.startsWith('ENTITY')) refuse('it declares an entity, which a feed is not read with')
      refuse('it holds a declaration, which a feed is not read with')
    }
    let j = i + 1, quote = ''
    for (; j < text.length; j++) {
      if (j - i > FEED_TAG_MAX) refuse('it holds a tag too long to be a feed\'s')
      const c = text[j]!
      if (quote) { if (c === quote) quote = '' } else if (c === '"' || c === '\'') quote = c; else if (c === '>') break
    }
    const body = text.slice(i + 1, j); i = j + 1
    if (body.startsWith('/')) { out.push({ t: 'close', name: body.slice(1).trim() }); continue }
    const closed = body.endsWith('/'), inner = closed ? body.slice(0, -1) : body
    const name = /^[^\s/>]{0,256}/.exec(inner)?.[0] ?? ''
    out.push({ t: 'open', name, inner: inner.slice(name.length), closed })
  }
  return out
}

/** The entries of a feed's text, newest first (an entry with no day after, in the feed's order), and how many were not
 *  drawn. `at` is the feed's own address; `hosts` the other hosts the portal file names for its links. Throws a
 *  PortalConfigError naming the feed's origin and path and why, never a title, a link or a body. */
export function parseFeed(text: string, at: string, opts: { hosts?: readonly string[] } = {}): FeedRead {
  const refuse = (why: string): never => { throw new PortalConfigError(`feed ${addressSaid(at)}: ${why}`) }
  if (new TextEncoder().encode(text).length > FEED_MAX_BYTES) refuse(`it is more than ${FEED_MAX_BYTES / 1024} kB`)
  const declared = /^\uFEFF?\s{0,64}<\?xml\s([^?>]{0,512})\?>/.exec(text)
  const encoding = declared ? /\bencoding\s*=\s*(["'])([^"']{0,64})\1/.exec(declared[1]!) : null
  if (encoding && !/^utf-?8$/i.test(encoding[2]!)) refuse('it declares an encoding other than UTF-8, and a feed is read only as UTF-8')
  const own = (() => { try { return new URL(at).hostname.toLowerCase() } catch { return '' } })()
  const hosts = new Set([own, ...(opts.hosts ?? []).map(h => h.toLowerCase())].filter(Boolean))
  const linkOf = (v: string): string | undefined => {
    let u: URL
    try { u = new URL(v.trim()) } catch { return undefined }
    return u.protocol === 'https:' && u.username === '' && u.password === '' && u.port === '' && hosts.has(u.hostname.toLowerCase()) ? u.href : undefined
  }
  const all = tokens(text, refuse)
  const root = all.find((x): x is Extract<Token, { t: 'open' }> => x.t === 'open')
  const kind = root?.name === 'rss' ? 'rss' : root?.name === 'feed' ? 'atom' : refuse('it is not RSS 2.0 or Atom')
  const ENTRY = kind === 'rss' ? 'item' : 'entry'
  const got: { title: string; link?: string; day?: number; n: number }[] = []
  const dropped = { noTitle: 0, longTitle: 0 }
  let entries = 0, depth = 0, entryAt = -1, field: string | null = null, fieldAt = -1, html = false, buf = '', over = false
  let cur: { title?: string; long?: true; link?: string; day?: number } | null = null
  const dayOf = (v: string): number | undefined => { const ms = Date.parse(folded(v)); return Number.isFinite(ms) ? ms : undefined }
  // a field's text, kept to FEED_FIELD_MAX: a raw text far past it is not decoded at all (decoding only shortens a text)
  const take = (x: Extract<Token, { t: 'text' }>) => {
    if (over) return
    if (x.raw && x.text.length > 16 * FEED_FIELD_MAX) { over = true; return }
    buf += x.raw ? decode(x.text) : x.text.slice(0, FEED_FIELD_MAX + 1)
    if (buf.length > FEED_FIELD_MAX) { over = true; buf = '' }
  }
  for (const x of all) {
    if (x.t === 'text') { if (field !== null) take(x); continue }
    if (x.t === 'open') {
      depth++
      if (cur === null && x.name === ENTRY) {
        if (++entries > FEED_MAX_ITEMS) refuse(`it holds more than ${FEED_MAX_ITEMS} entries`)
        if (x.closed) { dropped.noTitle++; depth--; continue }
        cur = {}; entryAt = depth
      } else if (cur !== null && depth === entryAt + 1 && field === null) {
        if (kind === 'atom' && x.name === 'link') {
          const a = attributesOf(x.inner), rel = a.rel ?? 'alternate'
          if (rel === 'alternate' && cur.link === undefined && a.href !== undefined) cur.link = linkOf(a.href) ?? ''
        // a tag written empty (<title/>) opens no field: else the next element's text, a body, would be taken for it
        } else if (!x.closed && (x.name === 'title' || (kind === 'rss' && (x.name === 'link' || x.name === 'pubDate')) || (kind === 'atom' && (x.name === 'published' || x.name === 'updated')))) {
          field = x.name; fieldAt = depth; buf = ''; over = false
          html = kind === 'atom' && x.name === 'title' && attributesOf(x.inner).type === 'html'
        }
      }
      if (x.closed) depth--
      continue
    }
    if (field !== null && depth === fieldAt) {
      if (cur !== null) {
        if (field === 'title') {
          if (over) cur.long = true
          else { const t = folded(withoutReorders(html ? unmarked(buf) : buf)); if (t.length > FEED_TITLE_MAX) cur.long = true; else cur.title = t }
        } else if (!over) {
          if (field === 'link' && cur.link === undefined) cur.link = linkOf(buf) ?? ''
          else if (field === 'pubDate' || field === 'published') { const d = dayOf(buf); if (d !== undefined) cur.day = d }
          else if (field === 'updated' && cur.day === undefined) { const d = dayOf(buf); if (d !== undefined) cur.day = d }
        }
      }
      field = null; buf = ''; over = false
    }
    if (cur !== null && depth === entryAt) {
      if (cur.long) dropped.longTitle++
      else if (!cur.title) dropped.noTitle++
      else got.push({ title: cur.title, ...(cur.link ? { link: cur.link } : {}), ...(cur.day !== undefined ? { day: cur.day } : {}), n: got.length })
      cur = null
    }
    depth--
  }
  const sorted = got
    .sort((a, b) => a.day !== undefined && b.day !== undefined ? b.day - a.day || a.n - b.n : a.day !== undefined ? -1 : b.day !== undefined ? 1 : a.n - b.n)
    .map(e => ({ title: e.title, ...(e.link ? { link: e.link } : {}), ...(e.day !== undefined ? { day: new Date(e.day).toISOString() } : {}) }))
  return { entries: sorted, dropped }
}

/** A site's feed, read through the account reader's guard (a public https host that resolves only to public addresses,
 *  no redirect, one deadline, at most FEED_MAX_BYTES), then parsed. A redirect, told by the reader's kind and not by its
 *  words, is refused in one sentence saying to write the address it ends at, naming no other host. */
export async function readFeed(url: string, reader: AccountReader, guard: AccountGuard, opts: { hosts?: readonly string[] } = {}): Promise<FeedRead> {
  const bad = (why: string): never => { throw new PortalConfigError(`feed ${addressSaid(url)}: ${why}`) }
  let u: URL | undefined
  try { u = new URL(url) } catch { u = undefined }
  if (!u || u.protocol !== 'https:') return bad('a feed is read only from an https address')
  if (!reader.bytes) return bad('this build reads no feed')
  const got = await reader.bytes(url, guard, { maxBytes: FEED_MAX_BYTES, ...(guard.signal ? { signal: guard.signal } : {}) })
  if (!('bytes' in got)) return got.reason === 'redirect' ? bad('it answered with a redirect, which is not followed: write the address it ends at in the file') : bad(`${got.problem.replace(/^Not read: /, '').replace(/\.$/, '')}; a feed is read only from a public address`)
  let text: string
  try { text = new TextDecoder('utf-8', { fatal: true }).decode(got.bytes) } catch { return bad('it is not UTF-8, and a feed is read only as UTF-8') }
  return parseFeed(text, url, opts)
}
