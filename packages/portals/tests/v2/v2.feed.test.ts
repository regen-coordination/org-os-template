import { describe, expect, it } from 'vitest'
import { FEED_MAX_BYTES, FEED_MAX_ITEMS, parseFeed, readFeed } from '../../src/sources/feed.ts'
import type { AccountReader } from '../../src/sources/account.ts'

// 0.6.0, the first code on SIDES.md (p7D, 17 Dec 2026 11:28Z): a site's feed, RSS 2.0 or Atom, read by the engine's own
// narrow reader, no dependency. It takes a title, a link and a day, and nothing else; it refuses a DOCTYPE and any entity
// declaration; it expands only the five built-in entities and numeric ones. Every site here is invented.
const AT = 'https://tidepool.example/feed.xml'
const rss = (items: string) => `<?xml version="1.0" encoding="utf-8"?>\n<rss version="2.0"><channel><title>Tidepool</title><link>https://tidepool.example/</link>${items}</channel></rss>`
const atom = (entries: string) => `<?xml version="1.0"?>\n<feed xmlns="http://www.w3.org/2005/Atom"><title>Tidepool</title>${entries}</feed>`

describe('a site\'s feed, parsed', () => {
  it('RSS 2.0: the title, the link and the day of each item, and nothing of its body, author or enclosure', () => {
    const got = parseFeed(rss(`<item><title>The spring gathering</title><link>https://tidepool.example/spring</link><pubDate>Tue, 10 Mar 2026 09:00:00 GMT</pubDate><description>BODYWORDS</description><author>someone@tidepool.example (AUTHORWORDS)</author><enclosure url="https://tidepool.example/a.mp3" length="1" type="audio/mpeg"/><content:encoded><![CDATA[<p>CONTENTWORDS</p>]]></content:encoded></item>`), AT)
    expect(got).toEqual([{ title: 'The spring gathering', link: 'https://tidepool.example/spring', day: '2026-03-10T09:00:00.000Z' }])
    expect(JSON.stringify(got)).not.toMatch(/BODYWORDS|AUTHORWORDS|CONTENTWORDS|a\.mp3/)
  })
  it('Atom: the alternate link (or a link with no rel), published, else updated; never summary or content', () => {
    const got = parseFeed(atom(`<entry><title>First</title><link rel="self" href="https://tidepool.example/self/1"/><link rel="alternate" href="https://tidepool.example/1"/><published>2026-03-02T10:00:00Z</published><updated>2026-03-05T10:00:00Z</updated><summary>SUMMARYWORDS</summary><content type="html">CONTENTWORDS</content></entry><entry><title type="text">Second</title><link href="https://tidepool.example/2"/><updated>2026-03-04T10:00:00Z</updated></entry>`), AT)
    expect(got).toEqual([{ title: 'Second', link: 'https://tidepool.example/2', day: '2026-03-04T10:00:00.000Z' }, { title: 'First', link: 'https://tidepool.example/1', day: '2026-03-02T10:00:00.000Z' }])
    expect(JSON.stringify(got)).not.toMatch(/SUMMARYWORDS|CONTENTWORDS|self/)
  })
  it('newest first; an entry with no day after those with one, in the feed\'s order', () => {
    const got = parseFeed(rss(['<item><title>Undated A</title></item>', '<item><title>Old</title><pubDate>Mon, 02 Mar 2026 00:00:00 GMT</pubDate></item>', '<item><title>Undated B</title><pubDate>not a day</pubDate></item>', '<item><title>New</title><pubDate>Mon, 09 Mar 2026 00:00:00 GMT</pubDate></item>'].join('')), AT)
    expect(got.map(e => e.title)).toEqual(['New', 'Old', 'Undated A', 'Undated B'])
    expect(got[2]).toEqual({ title: 'Undated A' })
  })
  it('an entry with no title, or a title of nothing but spaces, is dropped, whatever body it carries', () => {
    const got = parseFeed(rss('<item><description>A BODY WITH NO TITLE</description><link>https://tidepool.example/x</link></item><item><title>   </title></item><item><title>Kept</title></item>'), AT)
    expect(got).toEqual([{ title: 'Kept' }])
  })
  it('a link is taken only if it is https and on the feed\'s own host or a host the file names; else the entry stays, without it', () => {
    const items = ['<item><title>Own</title><link>https://tidepool.example/a</link></item>', '<item><title>Other</title><link>https://elsewhere.example/b</link></item>', '<item><title>Plain</title><link>http://tidepool.example/c</link></item>', '<item><title>Named</title><link>https://notes.tidepool-friends.example/d</link></item>', '<item><title>Odd</title><link>javascript:alert(1)</link></item>']
    expect(parseFeed(rss(items.join('')), AT, { hosts: ['notes.tidepool-friends.example'] })).toEqual([
      { title: 'Own', link: 'https://tidepool.example/a' }, { title: 'Other' }, { title: 'Plain' }, { title: 'Named', link: 'https://notes.tidepool-friends.example/d' }, { title: 'Odd' }])
  })
  it('the five built-in entities and numeric ones are expanded; any other is left as it is written', () => {
    const got = parseFeed(rss('<item><title>Fish &amp; tides &lt;3 &quot;now&quot; &apos;here&apos; &#233;t&#xE9; &nbsp;x</title></item>'), AT)
    expect(got[0]!.title).toBe('Fish & tides <3 "now" \'here\' été &nbsp;x')
  })
  it('CDATA is text: markup in it is not read, and an end tag in it does not end the item', () => {
    const got = parseFeed(rss('<item><title><![CDATA[Tides <b>and</b> </item><item><title>NOT AN ITEM</title>]]></title></item>'), AT)
    expect(got).toEqual([{ title: 'Tides <b>and</b> </item><item><title>NOT AN ITEM</title>' }])
  })
  it('markup an Atom title carries as escaped html is read as its words; spaces fold to one', () => {
    expect(parseFeed(atom('<entry><title type="html">Tides &lt;em&gt;and&lt;/em&gt;\n\n   reefs</title></entry>'), AT)[0]!.title).toBe('Tides and reefs')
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
    expect(parseFeed(rss('<item><title><![CDATA[<!DOCTYPE x> <!ENTITY y "z">]]></title></item>'), AT)).toEqual([{ title: '<!DOCTYPE x> <!ENTITY y "z">' }])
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
    expect(parseFeed(rss('<item><title>x</title></item>'.repeat(FEED_MAX_ITEMS)), AT)).toHaveLength(FEED_MAX_ITEMS)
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
    expect(got).toEqual([{ title: 'One' }]); expect(asked).toEqual([`${AT} ${FEED_MAX_BYTES}`])
  })
  it('an address that is not https is refused before anything is read', async () => {
    const asked: string[] = []
    await expect(readFeed('http://tidepool.example/feed.xml', reader({ problem: 'unused' }, asked), guard)).rejects.toThrow(/feed http:\/\/tidepool\.example\/feed\.xml: a feed is read only from an https address/)
    expect(asked).toEqual([])
  })
  it('a redirect is refused in one sentence saying to write the final address, naming no other host', async () => {
    const e = await readFeed(AT, reader({ problem: 'Not read: tidepool.example answered a redirect, which is not followed.' }), guard).catch((x: unknown) => x)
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
