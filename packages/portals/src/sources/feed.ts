/** A site's feed, RSS 2.0 or Atom (0.6.0, SIDES.md; ruled 17 Dec 2026, 04:53Z and 11:28Z): the engine's own reader, no
 *  dependency, narrow on purpose. It finds the items or entries and, in each, a title, a link and a day, and nothing
 *  else: never a description, content, summary, author, enclosure or picture. It refuses a DOCTYPE and any entity
 *  declaration, expands only the five built-in entities and numeric ones, treats CDATA as text, and caps the bytes and
 *  the entries. A link is kept only if it is https on the feed's own host or a host the file names. Pure: the read is
 *  readFeed's, through the account reader's guard; no board draws a feed yet. */
import type { AccountGuard, AccountReader } from './account.ts'
import { PortalConfigError } from '../errors.ts'

/** The most one feed may weigh. */
export const FEED_MAX_BYTES = 1024 * 1024
/** The most entries one feed may hold; past it the feed is refused, not cut. */
export const FEED_MAX_ITEMS = 500

/** One entry as a board may take it: words a person wrote (a title), so a written source's, through the names check. */
export interface FeedEntry { title: string; link?: string; day?: string }

const BUILT_IN: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: '\'' }
const decode = (s: string): string => s.replace(/&(#[xX][0-9a-fA-F]+|#[0-9]+|[A-Za-z][\w.-]*);/g, (m, e: string) => {
  if (e[0] !== '#') return BUILT_IN[e] ?? m
  const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)
  return Number.isFinite(n) && n > 0 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : m
})
const folded = (s: string): string => s.replace(/\s+/g, ' ').trim()

type Token = { t: 'open'; name: string; attrs: Record<string, string>; closed: boolean } | { t: 'close'; name: string } | { t: 'text'; text: string }

/** The tokens of an XML text, in order: what a feed's reader needs and no more (no namespaces resolved, no DTD read). */
function tokens(text: string, refuse: (why: string) => never): Token[] {
  const out: Token[] = []
  let i = 0
  while (i < text.length) {
    if (text[i] !== '<') {
      const j = text.indexOf('<', i), end = j === -1 ? text.length : j
      out.push({ t: 'text', text: decode(text.slice(i, end)) }); i = end; continue
    }
    if (text.startsWith('<![CDATA[', i)) {
      const j = text.indexOf(']]>', i + 9), end = j === -1 ? text.length : j
      out.push({ t: 'text', text: text.slice(i + 9, end) }); i = j === -1 ? text.length : j + 3; continue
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
    for (; j < text.length; j++) { const c = text[j]!; if (quote) { if (c === quote) quote = '' } else if (c === '"' || c === '\'') quote = c; else if (c === '>') break }
    const body = text.slice(i + 1, j); i = j + 1
    if (body.startsWith('/')) { out.push({ t: 'close', name: body.slice(1).trim() }); continue }
    const closed = body.endsWith('/'), inner = closed ? body.slice(0, -1) : body
    const name = /^[^\s/>]+/.exec(inner)?.[0] ?? ''
    const attrs: Record<string, string> = {}
    for (const m of inner.slice(name.length).matchAll(/([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) attrs[m[1]!] = decode(m[2] ?? m[3] ?? '')
    out.push({ t: 'open', name, attrs, closed })
  }
  return out
}

/** The entries of a feed's text, newest first (an entry with no day after, in the feed's order). `at` is the feed's own
 *  address; `hosts` the other hosts the portal file names for its links. Throws a PortalConfigError naming the feed's
 *  address and why, never a title, a link or a body. */
export function parseFeed(text: string, at: string, opts: { hosts?: readonly string[] } = {}): FeedEntry[] {
  const refuse = (why: string): never => { throw new PortalConfigError(`feed ${at}: ${why}`) }
  if (new TextEncoder().encode(text).length > FEED_MAX_BYTES) refuse(`it is more than ${FEED_MAX_BYTES / 1024} kB`)
  const own = (() => { try { return new URL(at).hostname.toLowerCase() } catch { return '' } })()
  const hosts = new Set([own, ...(opts.hosts ?? []).map(h => h.toLowerCase())].filter(Boolean))
  const linkOf = (v: string): string | undefined => {
    let u: URL
    try { u = new URL(v.trim()) } catch { return undefined }
    return u.protocol === 'https:' && u.username === '' && u.password === '' && hosts.has(u.hostname.toLowerCase()) ? u.href : undefined
  }
  const all = tokens(text, refuse)
  const root = all.find((x): x is Extract<Token, { t: 'open' }> => x.t === 'open')
  const kind = root?.name === 'rss' ? 'rss' : root?.name === 'feed' ? 'atom' : refuse('it is not RSS 2.0 or Atom')
  const ENTRY = kind === 'rss' ? 'item' : 'entry'
  const got: { title: string; link?: string; day?: number; n: number }[] = []
  let entries = 0, depth = 0, entryAt = -1, field: string | null = null, fieldAt = -1, html = false, buf = ''
  let cur: { title?: string; link?: string; day?: number } | null = null
  const dayOf = (v: string): number | undefined => { const ms = Date.parse(folded(v)); return Number.isFinite(ms) ? ms : undefined }
  for (const x of all) {
    if (x.t === 'text') { if (field !== null) buf += x.text; continue }
    if (x.t === 'open') {
      depth++
      if (cur === null && x.name === ENTRY) {
        if (++entries > FEED_MAX_ITEMS) refuse(`it holds more than ${FEED_MAX_ITEMS} entries`)
        cur = {}; entryAt = depth
      } else if (cur !== null && depth === entryAt + 1 && field === null) {
        if (kind === 'atom' && x.name === 'link') {
          const rel = x.attrs.rel ?? 'alternate'
          if (rel === 'alternate' && cur.link === undefined && x.attrs.href !== undefined) { const l = linkOf(x.attrs.href); cur.link = l ?? '' }
        } else if (x.name === 'title' || (kind === 'rss' && (x.name === 'link' || x.name === 'pubDate')) || (kind === 'atom' && (x.name === 'published' || x.name === 'updated'))) {
          field = x.name; fieldAt = depth; buf = ''; html = kind === 'atom' && x.name === 'title' && x.attrs.type === 'html'
        }
      }
      if (x.closed) depth--
      continue
    }
    if (field !== null && depth === fieldAt) {
      if (cur !== null) {
        if (field === 'title') cur.title = folded(html ? buf.replace(/<[^>]*>/g, ' ') : buf)
        else if (field === 'link' && cur.link === undefined) cur.link = linkOf(buf) ?? ''
        else if (field === 'pubDate' || field === 'published') { const d = dayOf(buf); if (d !== undefined) cur.day = d }
        else if (field === 'updated' && cur.day === undefined) { const d = dayOf(buf); if (d !== undefined) cur.day = d }
      }
      field = null
    }
    if (cur !== null && depth === entryAt) {
      if (cur.title) got.push({ title: cur.title, ...(cur.link ? { link: cur.link } : {}), ...(cur.day !== undefined ? { day: cur.day } : {}), n: got.length })
      cur = null
    }
    depth--
  }
  return got
    .sort((a, b) => a.day !== undefined && b.day !== undefined ? b.day - a.day || a.n - b.n : a.day !== undefined ? -1 : b.day !== undefined ? 1 : a.n - b.n)
    .map(e => ({ title: e.title, ...(e.link ? { link: e.link } : {}), ...(e.day !== undefined ? { day: new Date(e.day).toISOString() } : {}) }))
}

/** A site's feed, read through the account reader's guard (a public https host that resolves only to public addresses,
 *  no redirect, one deadline, at most FEED_MAX_BYTES), then parsed. A redirect is refused in one sentence saying to write
 *  the address it ends at, naming no other host. */
export async function readFeed(url: string, reader: AccountReader, guard: AccountGuard, opts: { hosts?: readonly string[] } = {}): Promise<FeedEntry[]> {
  const bad = (why: string): never => { throw new PortalConfigError(`feed ${url}: ${why}`) }
  let u: URL | undefined
  try { u = new URL(url) } catch { u = undefined }
  if (!u || u.protocol !== 'https:') return bad('a feed is read only from an https address')
  if (!reader.bytes) return bad('this build reads no feed')
  const got = await reader.bytes(url, guard, { maxBytes: FEED_MAX_BYTES, ...(guard.signal ? { signal: guard.signal } : {}) })
  if (!('bytes' in got)) return /redirect/i.test(got.problem) ? bad('it answered with a redirect, which is not followed: write the address it ends at in the file') : bad(`${got.problem.replace(/^Not read: /, '').replace(/\.$/, '')}; a feed is read only from a public address`)
  return parseFeed(new TextDecoder().decode(got.bytes), url, opts)
}
