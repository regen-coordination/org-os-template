import { describe, expect, it } from 'vitest'
import { FEED_MAX_BYTES, FEED_MAX_ITEMS, parseFeed, readFeed } from '../../src/sources/feed.ts'
import type { AccountReader } from '../../src/sources/account.ts'
import { accountReader } from '../../src/reader.ts'
import { browserReader } from '../../src/browserReader.ts'
import { peopleOfNames, titleRuleOf } from '../../src/nameRules.ts'
import { PortalConfigError } from '../../src/errors.ts'

// 0.6.0, the first code on SIDES.md (p7D, 17 Dec 2026 11:28Z): a site's feed, RSS 2.0 or Atom, read by the engine's own
// narrow reader, no dependency. It takes a title, a link and a day, and nothing else; it refuses a DOCTYPE and any entity
// declaration; it expands only the five built-in entities and numeric ones. Every site here is invented.
const AT = 'https://tidepool.example/feed.xml'
const rss = (items: string) => `<?xml version="1.0" encoding="utf-8"?>\n<rss version="2.0"><channel><title>Tidepool</title><link>https://tidepool.example/</link>${items}</channel></rss>`
const atom = (entries: string) => `<?xml version="1.0"?>\n<feed xmlns="http://www.w3.org/2005/Atom"><title>Tidepool</title>${entries}</feed>`

const parsed = (text: string, at = AT, opts: { hosts?: string[] } = {}) => parseFeed(text, at, opts).entries

describe('a site\'s feed, parsed', () => {
  it('RSS 2.0: the title, the link and the day of each item, and nothing of its body, author or enclosure', () => {
    const got = parsed(rss(`<item><title>The spring gathering</title><link>https://tidepool.example/spring</link><pubDate>Tue, 10 Mar 2026 09:00:00 GMT</pubDate><description>BODYWORDS</description><author>someone@tidepool.example (AUTHORWORDS)</author><enclosure url="https://tidepool.example/a.mp3" length="1" type="audio/mpeg"/><content:encoded><![CDATA[<p>CONTENTWORDS</p>]]></content:encoded></item>`), AT)
    expect(got).toEqual([{ title: 'The spring gathering', link: 'https://tidepool.example/spring', day: '2026-03-10T09:00:00.000Z' }])
    expect(JSON.stringify(got)).not.toMatch(/BODYWORDS|AUTHORWORDS|CONTENTWORDS|a\.mp3/)
  })
  it('Atom: the alternate link (or a link with no rel), published, else updated; never summary or content', () => {
    const got = parsed(atom(`<entry><title>First</title><link rel="self" href="https://tidepool.example/self/1"/><link rel="alternate" href="https://tidepool.example/1"/><published>2026-03-02T10:00:00Z</published><updated>2026-03-05T10:00:00Z</updated><summary>SUMMARYWORDS</summary><content type="html">CONTENTWORDS</content></entry><entry><title type="text">Second</title><link href="https://tidepool.example/2"/><updated>2026-03-04T10:00:00Z</updated></entry>`), AT)
    expect(got).toEqual([{ title: 'Second', link: 'https://tidepool.example/2', day: '2026-03-04T10:00:00.000Z' }, { title: 'First', link: 'https://tidepool.example/1', day: '2026-03-02T10:00:00.000Z' }])
    expect(JSON.stringify(got)).not.toMatch(/SUMMARYWORDS|CONTENTWORDS|self/)
  })
  it('newest first; an entry with no day after those with one, in the feed\'s order', () => {
    const got = parsed(rss(['<item><title>Undated A</title></item>', '<item><title>Old</title><pubDate>Mon, 02 Mar 2026 00:00:00 GMT</pubDate></item>', '<item><title>Undated B</title><pubDate>not a day</pubDate></item>', '<item><title>New</title><pubDate>Mon, 09 Mar 2026 00:00:00 GMT</pubDate></item>'].join('')), AT)
    expect(got.map(e => e.title)).toEqual(['New', 'Old', 'Undated A', 'Undated B'])
    expect(got[2]).toEqual({ title: 'Undated A' })
  })
  it('an entry with no title, or a title of nothing but spaces, is dropped, whatever body it carries', () => {
    const got = parsed(rss('<item><description>A BODY WITH NO TITLE</description><link>https://tidepool.example/x</link></item><item><title>   </title></item><item><title>Kept</title></item>'), AT)
    expect(got).toEqual([{ title: 'Kept' }])
  })
  it('a link on any port but the default is not taken; 443 written is the default', () => {
    const got = parsed(rss('<item><title>A</title><link>https://tidepool.example:8443/a</link></item><item><title>B</title><link>https://tidepool.example:443/b</link></item><item><title>C</title><link>https://other.example:444/c</link></item>'), AT, { hosts: ['other.example'] })
    expect(got).toEqual([{ title: 'A' }, { title: 'B', link: 'https://tidepool.example/b' }, { title: 'C' }])
  })
  it('a link is taken only if it is https and on the feed\'s own host or a host the file names; else the entry stays, without it', () => {
    const items = ['<item><title>Own</title><link>https://tidepool.example/a</link></item>', '<item><title>Other</title><link>https://elsewhere.example/b</link></item>', '<item><title>Plain</title><link>http://tidepool.example/c</link></item>', '<item><title>Named</title><link>https://notes.tidepool-friends.example/d</link></item>', '<item><title>Odd</title><link>javascript:alert(1)</link></item>']
    expect(parsed(rss(items.join('')), AT, { hosts: ['notes.tidepool-friends.example'] })).toEqual([
      { title: 'Own', link: 'https://tidepool.example/a' }, { title: 'Other' }, { title: 'Plain' }, { title: 'Named', link: 'https://notes.tidepool-friends.example/d' }, { title: 'Odd' }])
  })
  it('the five built-in entities and numeric ones are expanded; any other is left as it is written', () => {
    const got = parsed(rss('<item><title>Fish &amp; tides &lt;3 &quot;now&quot; &apos;here&apos; &#233;t&#xE9; &nbsp;x</title></item>'), AT)
    expect(got[0]!.title).toBe('Fish & tides <3 "now" \'here\' été &nbsp;x')
  })
  it('CDATA is text: markup in it is not read, and an end tag in it does not end the item', () => {
    const got = parsed(rss('<item><title><![CDATA[Tides <b>and</b> </item><item><title>NOT AN ITEM</title>]]></title></item>'), AT)
    expect(got).toEqual([{ title: 'Tides <b>and</b> </item><item><title>NOT AN ITEM</title>' }])
  })
  it('markup an Atom title carries as escaped html is read as its words; spaces fold to one', () => {
    expect(parsed(atom('<entry><title type="html">Tides &lt;em&gt;and&lt;/em&gt;\n\n   reefs</title></entry>'), AT)[0]!.title).toBe('Tides and reefs')
  })
})

describe('a site\'s feed: a tag written empty (<title/>) opens no field, so no body is ever taken for a title, a link or a day', () => {
  const BODY = 'BODYMARK'
  const nowhere = (r: object) => expect(JSON.stringify(r)).not.toContain(BODY)
  it('RSS: <title/> then a description: the entry has no title, and the description is in no field', () => {
    const r = parseFeed(rss(`<item><title/><description>${BODY} words</description><link>https://tidepool.example/a</link></item>`), AT)
    nowhere(r); expect(r).toEqual({ entries: [], dropped: { noTitle: 1, longTitle: 0 } })
  })
  it('Atom: <title/> then a summary: the same', () => {
    const r = parseFeed(atom(`<entry><title/><summary>${BODY} words</summary><content>${BODY}</content></entry>`), AT)
    nowhere(r); expect(r).toEqual({ entries: [], dropped: { noTitle: 1, longTitle: 0 } })
  })
  it('<link/> before a field does not swallow it, and the title after it is the title', () => {
    const r = parseFeed(rss(`<item><link/><description>https://tidepool.example/${BODY}</description><title>Kept</title></item>`), AT)
    nowhere(r); expect(r.entries).toEqual([{ title: 'Kept' }])
  })
  it('a trailing <pubDate/> does not stay open: no description\'s words become a day', () => {
    const r = parseFeed(rss(`<item><title>First</title><pubDate/></item><item><description>01 Jan 2020 00:00:00 GMT</description><title>Second</title></item>`), AT)
    expect(r.entries).toEqual([{ title: 'First' }, { title: 'Second' }])
  })
  it('an entry written empty (<item/>) is an entry with no title, counted; the next one stands alone', () => {
    const r = parseFeed(rss(`<item/><item><title>Next</title></item>`), AT)
    expect(r).toEqual({ entries: [{ title: 'Next' }], dropped: { noTitle: 1, longTitle: 0 } })
  })
})

describe('a site\'s feed, refused', () => {
  const refused = (text: string, why: RegExp) => expect(() => parseFeed(text, AT)).toThrow(why)
  it('a DOCTYPE, anywhere outside CDATA', () => {
    refused(`<?xml version="1.0"?><!DOCTYPE rss SYSTEM "https://tidepool.example/rss.dtd">${rss('<item><title>x</title></item>').replace(/^<\?xml[^>]*>\n/, '')}`, /feed https:\/\/tidepool\.example\/feed\.xml: it declares a DOCTYPE/)
  })
  it('an entity declaration, a nested expansion among them, and one outside a DOCTYPE', () => {
    const laughs = '<?xml version="1.0"?><!DOCTYPE lolz [<!ENTITY lol "lol"><!ENTITY lol2 "&lol;&lol;&lol;&lol;&lol;"><!ENTITY lol3 "&lol2;&lol2;&lol2;">]><rss version="2.0"><channel><item><title>&lol3;</title></item></channel></rss>'
    refused(laughs, /it declares a DOCTYPE/)
    refused(rss('<!ENTITY x "y"><item><title>&x;</title></item>'), /it declares an entity/)
  })
  it('a DOCTYPE written inside CDATA is text, and read', () => {
    expect(parsed(rss('<item><title><![CDATA[<!DOCTYPE x> <!ENTITY y "z">]]></title></item>'), AT)).toEqual([{ title: '<!DOCTYPE x> <!ENTITY y "z">' }])
  })
  it('what is not RSS 2.0 or Atom: a page, RSS 1.0, nothing', () => {
    refused('<!doctype html><html><body>hi</body></html>', /DOCTYPE|not RSS 2\.0 or Atom/)
    refused('<html><body>hi</body></html>', /not RSS 2\.0 or Atom/)
    refused('<?xml version="1.0"?><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><item><title>x</title></item></rdf:RDF>', /not RSS 2\.0 or Atom/)
    refused('', /not RSS 2\.0 or Atom/)
  })
  it('over the size cap, and over the item cap', () => {
    refused(rss(`<item><title>${'x'.repeat(FEED_MAX_BYTES)}</title></item>`), new RegExp(`more than ${FEED_MAX_BYTES / 1024} kB`))
    refused(rss('<item><title>x</title></item>'.repeat(FEED_MAX_ITEMS + 1)), new RegExp(`more than ${FEED_MAX_ITEMS} entries`))
    expect(parsed(rss('<item><title>x</title></item>'.repeat(FEED_MAX_ITEMS)), AT)).toHaveLength(FEED_MAX_ITEMS)
  })
  it('a refusal never repeats a title, a link or a body', () => {
    try { parseFeed(`<!DOCTYPE x>${rss('<item><title>SECRETTITLE</title><link>https://tidepool.example/SECRETLINK</link></item>')}`, AT); expect.unreachable() } catch (e) { expect(String(e)).not.toMatch(/SECRET/) }
  })
})

describe('a site\'s feed, read', () => {
  const reader = (answer: Awaited<ReturnType<NonNullable<AccountReader['bytes']>>>, asked: string[] = []): AccountReader => ({
    resolveDid: async () => ({ problem: 'unused' }), json: async () => ({ problem: 'unused' }), pageLimit: 100, listMaxBytes: 1,
    bytes: async (url, _g, opts) => { asked.push(`${url} ${opts.maxBytes}`); return answer },
  })
  const guard = { fetch: (() => { throw new Error('no plain fetch') }) as unknown as typeof fetch }
  it('reads through the guard, at most FEED_MAX_BYTES, and parses what it got', async () => {
    const asked: string[] = []
    const got = await readFeed(AT, reader({ bytes: new TextEncoder().encode(rss('<item><title>One</title></item>')), type: 'application/rss+xml' }, asked), guard)
    expect(got).toEqual({ entries: [{ title: 'One' }], dropped: { noTitle: 0, longTitle: 0 } }); expect(asked).toEqual([`${AT} ${FEED_MAX_BYTES}`])
  })
  it('an address that is not https is refused before anything is read', async () => {
    const asked: string[] = []
    await expect(readFeed('http://tidepool.example/feed.xml', reader({ problem: 'unused' }, asked), guard)).rejects.toThrow(/feed http:\/\/tidepool\.example\/feed\.xml: a feed is read only from an https address/)
    expect(asked).toEqual([])
  })
  it('a redirect is refused in one sentence saying to write the final address, naming no other host', async () => {
    const e = await readFeed(AT, reader({ problem: 'Not read: tidepool.example answered a redirect, which is not followed.', reason: 'redirect' }), guard).catch((x: unknown) => x)
    expect(String(e)).toMatch(/feed https:\/\/tidepool\.example\/feed\.xml: it answered with a redirect, which is not followed: write the address it ends at in the file/)
  })
  it('any other problem is said as the guard said it, and the feed is not read', async () => {
    await expect(readFeed(AT, reader({ problem: 'Not read: tidepool.example resolves to a private address.' }), guard)).rejects.toThrow(/feed https:\/\/tidepool\.example\/feed\.xml: tidepool\.example resolves to a private address; a feed is read only from a public address/)
  })
  it('a build whose reader reads no bytes reads no feed', async () => {
    const { bytes: _b, ...none } = reader({ problem: 'x' })
    await expect(readFeed(AT, none, guard)).rejects.toThrow(/this build reads no feed/)
  })
})

// p7D's four, 17 Dec 2026 11:36Z ('src/sources/feed.ts READ WHOLE'), and the two leads
describe('a site\'s feed: a hostile answer is bounded in time, not only in bytes', () => {
  const MB = 1_000_000
  const TOO_LONG = 'feed https://tidepool.example/feed.xml: it holds a tag too long to be a feed\'s'
  const answer = (text: string): { ms: number, said: string } => {
    const t0 = performance.now()
    let said: string
    try { const r = parseFeed(text, AT); said = `entries ${r.entries.length}, dropped ${JSON.stringify(r.dropped)}` } catch (e) { said = e instanceof PortalConfigError ? e.message : `THREW ${String(e)}` }
    return { ms: performance.now() - t0, said }
  }
  it('a tag over 8 kB is refused, in one sentence', () => {
    expect(() => parseFeed(rss(`<item><title ${'a'.repeat(8 * 1024)}>x</title></item>`), AT)).toThrow('feed https://tidepool.example/feed.xml: it holds a tag too long to be a feed\'s')
    expect(parsed(rss(`<item><title ${'a'.repeat(8 * 1024 - 20)}>x</title></item>`))).toEqual([{ title: 'x' }])
  })
  it('a megabyte of each hostile shape is answered (the refusal or the count it should be) in under a second', () => {
    // each title shape stays under FEED_FIELD_MAX, so it reaches the code it is named for (the html title's markup
    // reader, the entity decoder) 250 times, and is dropped there as too long; a quadratic reader in either is seconds
    const LONG = 'entries 0, dropped {"noTitle":0,"longTitle":250}'
    const shapes: Record<string, [string, string]> = {
      oneTagNoEquals: [rss(`<item><title ${'a'.repeat(MB)}>x</title></item>`), TOO_LONG],
      oneTagManyEquals: [rss(`<item><link ${'a='.repeat(MB / 2)}/></item>`), TOO_LONG],
      htmlTitleOfLt: [atom(`<entry><title type="html"><![CDATA[${'<'.repeat(3900)}]]></title></entry>`.repeat(250)), LONG],
      htmlTitleOfEscapedLt: [atom(`<entry><title type="html">${'&lt;'.repeat(975)}</title></entry>`.repeat(250)), LONG],
      ampersands: [rss(`<item><title>${'&a'.repeat(1950)}</title></item>`.repeat(250)), LONG],
      openQuote: [rss(`<item><title a="${'x'.repeat(MB)}`), TOO_LONG],
      manyOpenings: [rss('<'.repeat(MB)), TOO_LONG],
    }
    for (const [k, [text, want]] of Object.entries(shapes)) {
      expect(text.length, k).toBeGreaterThan(0.95 * MB)
      expect(text.length, k).toBeLessThan(FEED_MAX_BYTES)
      const { ms, said } = answer(text)
      expect(said, k).toBe(want)
      expect(ms, k).toBeLessThan(1000)
    }
  })
  it('a field stops at 4 kB: a title past it drops its entry (counted), a link or a day past it is not taken', () => {
    const got = parseFeed(rss(`<item><title>${'w '.repeat(2100)}</title></item><item><title>Kept</title><link>https://tidepool.example/${'p'.repeat(4100)}</link><pubDate>${' '.repeat(4100)}Mon, 02 Mar 2026 00:00:00 GMT</pubDate></item>`), AT)
    expect(got).toEqual({ entries: [{ title: 'Kept' }], dropped: { noTitle: 0, longTitle: 1 } })
  })
})

describe('a site\'s feed: a title', () => {
  it('over 300 characters after folding drops its entry, counted, never cut; 300 is kept', () => {
    const got = parseFeed(rss(`<item><title>${'a'.repeat(301)}</title></item><item><title>${'b'.repeat(300)}</title></item><item><title>${'c '.repeat(140)}  \n\n  ${'d'.repeat(10)}</title></item><item><link>https://tidepool.example/x</link></item>`), AT)
    expect(got.entries.map(e => e.title.length)).toEqual([300, 290])
    expect(got.dropped).toEqual({ noTitle: 1, longTitle: 1 })
  })
  it('loses what reorders or hides its neighbours (the show rule\'s REORDERS: controls, bidi embeddings, overrides, isolates), written or brought by an entity; tab and line breaks fold to a space', () => {
    const got = parsed(rss('<item><title>Tide&#x7;s&#x85; &#x202E;reversed&#x202C; &#x2066;isolated&#x2069; &#x202A;embedded&#x202C;\u0001\u009Fend\tand\nmore</title></item>'))
    expect(got[0]!.title).toBe('Tides reversed isolated embeddedend and more')
  })
  it('keeps the joiners and selectors a script or an emoji needs; what cannot be seen is left to the names check, which drops it', () => {
    const kept = parsed(rss('<item><title>\u{1F469}&#x200D;\u{1F33E} \u0645\u06CC&#x200C;\u0631\u0648\u0645 \u2764&#xFE0F;</title></item>'))[0]!.title
    expect(kept).toBe('\u{1F469}\u200D\u{1F33E} \u0645\u06CC\u200C\u0631\u0648\u0645 \u2764\uFE0F')
    const title = parsed(rss('<item><title>Notes by Mari&#x200B;sol Quin&#x200D;tero</title></item>'))[0]!.title
    expect(title).toBe('Notes by Mari\u200Bsol Quin\u200Dtero')
    expect(titleRuleOf(peopleOfNames('Marisol Quintero\n'))(title)).toBe(false)
  })
})

describe('a site\'s feed: what a line says of its address', () => {
  const KEYED = 'https://tidepool.example/feed.xml?key=SECRETKEY#SECRETFRAG'
  it('a refusal says the origin and the path, never the query or the fragment', () => {
    try { parseFeed('<!DOCTYPE x><rss/>', KEYED); expect.unreachable() } catch (e) { expect(String(e)).toContain('feed https://tidepool.example/feed.xml: it declares a DOCTYPE'); expect(String(e)).not.toMatch(/SECRET|\?|#/) }
  })
  it('so does readFeed, for a plain address and for one that is not an address', async () => {
    const none = { resolveDid: async () => ({ problem: 'x' }), json: async () => ({ problem: 'x' }), pageLimit: 1, listMaxBytes: 1 } as AccountReader
    const guard = { fetch: (async () => { throw new Error('offline') }) as unknown as typeof fetch }
    const plain = String(await readFeed('http://tidepool.example/feed.xml?key=SECRETKEY', none, guard).catch((x: unknown) => x))
    expect(plain).toContain('feed http://tidepool.example/feed.xml: a feed is read only from an https address'); expect(plain).not.toMatch(/SECRET/)
    const odd = String(await readFeed('not an address?key=SECRETKEY', none, guard).catch((x: unknown) => x))
    expect(odd).toContain('feed (not an address): a feed is read only from an https address'); expect(odd).not.toMatch(/SECRET/)
  })
})

describe('a site\'s feed: its encoding', () => {
  it('a declaration naming anything but UTF-8 is refused in one sentence; UTF-8 in any case, or none, is read', () => {
    expect(() => parseFeed(rss('<item><title>x</title></item>').replace('encoding="utf-8"', 'encoding="ISO-8859-1"'), AT)).toThrow('feed https://tidepool.example/feed.xml: it declares an encoding other than UTF-8, and a feed is read only as UTF-8')
    expect(() => parseFeed(`<?xml version='1.0' encoding='windows-1252'?><rss/>`, AT)).toThrow(/an encoding other than UTF-8/)
    expect(parsed(rss('<item><title>x</title></item>').replace('encoding="utf-8"', 'encoding="UTF-8"'))).toEqual([{ title: 'x' }])
    expect(parsed('<rss version="2.0"><channel><item><title>x</title></item></channel></rss>')).toEqual([{ title: 'x' }])
  })
  it('bytes that are not UTF-8 are refused, not read as wrong words', async () => {
    const r = { resolveDid: async () => ({ problem: 'x' }), json: async () => ({ problem: 'x' }), pageLimit: 1, listMaxBytes: 1, bytes: async () => ({ bytes: Uint8Array.from([...new TextEncoder().encode('<rss><channel><item><title>caf'), 0xe9, ...new TextEncoder().encode('</title></item></channel></rss>')]), type: null }) } as AccountReader
    await expect(readFeed(AT, r, { fetch: (async () => { throw new Error('offline') }) as unknown as typeof fetch })).rejects.toThrow('feed https://tidepool.example/feed.xml: it is not UTF-8, and a feed is read only as UTF-8')
  })
})

describe('a site\'s feed: a redirect is told by its kind, not by a word', () => {
  const guard = { fetch: (async () => { throw new Error('unused') }) as unknown as typeof fetch }
  const said = (problem: string, reason?: string) => ({ resolveDid: async () => ({ problem: 'x' }), json: async () => ({ problem: 'x' }), pageLimit: 1, listMaxBytes: 1, bytes: async () => (reason === undefined ? { problem } : { problem, reason }) }) as AccountReader
  it('the reason redirect, however the sentence is worded, gives the redirect sentence; the word alone does not', async () => {
    await expect(readFeed(AT, said('Not read: reworded entirely.', 'redirect'), guard)).rejects.toThrow(/write the address it ends at/)
    const other = String(await readFeed(AT, said('Not read: tidepool.example answered 500 about a redirect page.', 'status'), guard).catch((x: unknown) => x))
    expect(other).not.toMatch(/write the address it ends at/)
  })
  it('both readers say the kind: the command\'s over a 301, the browser\'s over a 302', async () => {
    const moved = (status: number) => (async () => new Response(null, { status, headers: { location: 'https://elsewhere.example/feed' } })) as unknown as typeof fetch
    const node = accountReader({ fetchImpl: moved(301) as never, lookup: async () => ['93.184.216.34'] })
    await expect(readFeed(AT, node, { fetch: moved(301), lookup: async () => ['93.184.216.34'] })).rejects.toThrow('feed https://tidepool.example/feed.xml: it answered with a redirect, which is not followed: write the address it ends at in the file')
    await expect(readFeed(AT, browserReader({ fetch: moved(302) }), { fetch: moved(302) })).rejects.toThrow('feed https://tidepool.example/feed.xml: it answered with a redirect, which is not followed: write the address it ends at in the file')
  })
})
