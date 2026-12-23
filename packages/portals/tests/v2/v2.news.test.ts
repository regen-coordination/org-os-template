import { createHash } from 'node:crypto'
import { describe, expect, it, vi } from 'vitest'
import { parseWallConfig } from '@org-os/portals/shape'
import { VARIANTS_OF } from '@org-os/portals/model'
import { buildWall, type WallDeps } from '@org-os/portals/wall'
import { accountReader } from '@org-os/portals/reader'
import { PREVIEW_BYTES_MAX, picturesOf } from '@org-os/portals/build'
import { memoryFolder } from '@org-os/portals/site'
import { drawWall } from '@org-os/portals/page/draw'
import { WORDS } from '../../src/words.ts'
import { tid } from '../../src/record.ts'
import { IMAGE_BYTES_MAX, newsLeftOutSaid, readNews } from '../../src/sources/news.ts'
import { tinyPng } from './tinyPng.ts'

/** Portals 0.4.8, the News board (docs/temp/2026-12-23-boards/DESIGN-news-photos-shelf.md, "## News", and RULING.md's
 *  row, as p7D ruled them, 23 Dec 2026): a group's own short posts, `app.bsky.feed.post`, read from the one to five
 *  accounts its file names, newest first by record key. Originals only: a reply, a quote, a post that mentions an
 *  account, a self-label, a date to come or none, nothing to draw, a name on the list and an amount leave a post out,
 *  counted, never named. A card is the text (a link in it as plain text with its address), the day and the post's own
 *  address; a picture only with its alt, carried into the build as the page's own file; an outside link by its address
 *  and title; anything else of it, a line that says to see the post. Never a count of likes or reposts.
 *  Every account, handle, host, text and name here is invented; nothing is contacted but the stand-in server below. */
const plc = (s: string, pad: string) => `did:plc:${s.padEnd(24, pad)}`
const GROUP = plc('harbourgroup', 'a'), HARBOUR = plc('harbourcrew', 'b'), LANTERN = plc('lanternclub', 'c'), OTHER = plc('someoneelse', 'd')
const PDS = 'https://pds.news.example'
const POST = 'app.bsky.feed.post', REPOST = 'app.bsky.feed.repost'
const rk = (iso: string, clock = 0) => tid(BigInt(Date.parse(iso)) * 1000n, clock)
const bsky = (did: string, rkey: string) => `https://bsky.app/profile/${did}/post/${rkey}`
const REF = { uri: `at://${OTHER}/${POST}/${rk('2026-11-01T00:00:00Z')}`, cid: 'bafyreistandinstandinstandinstandinstandinstandinstandin' }
const cid = (s: string) => `bafkrei${s.padEnd(52, 'q')}`
const PNG_A = tinyPng(1, 2, 3)
const PNG_B = tinyPng(4, 5, 6)
const sha = (b: Uint8Array) => createHash('sha256').update(b).digest('hex')
const blob = (c: string, size = 11, mimeType = 'image/png') => ({ $type: 'blob', ref: { $link: c }, mimeType, size })
const img = (c: string, alt?: string, size?: number) => ({ image: blob(c, size), ...(alt !== undefined ? { alt } : {}), aspectRatio: { width: 4, height: 3 } })
const images = (...imgs: ReturnType<typeof img>[]) => ({ $type: 'app.bsky.embed.images', images: imgs })
const external = (uri: string, title?: string) => ({ $type: 'app.bsky.embed.external', external: { uri, ...(title !== undefined ? { title } : {}), description: 'A page elsewhere.', thumb: blob(cid('thumb')) } })

const enc = new TextEncoder()
const span = (text: string, sub: string) => { const i = text.indexOf(sub); if (i < 0) throw new Error(sub); const byteStart = enc.encode(text.slice(0, i)).length; return { byteStart, byteEnd: byteStart + enc.encode(sub).length } }
const facet = (text: string, sub: string, feature: Record<string, unknown>) => ({ $type: 'app.bsky.richtext.facet', index: span(text, sub), features: [feature] })
const link = (text: string, sub: string, uri: string) => facet(text, sub, { $type: 'app.bsky.richtext.facet#link', uri })
const mention = (text: string, sub: string, did: string) => facet(text, sub, { $type: 'app.bsky.richtext.facet#mention', did })

type Rec = { rkey: string; value: Record<string, unknown> }
const p = (iso: string, text: string, o: Record<string, unknown> = {}, clock = 0): Rec => ({ rkey: rk(iso, clock), value: { $type: POST, text, createdAt: iso, ...o } })
interface Account { /** Its app.bsky.actor.profile record's value, where it has one (M1). */ profile?: Record<string, unknown>; handle?: string; /** What its DID document names as its handle, where not `handle`. */ aka?: string; /** What the handle's own file answers, where not this DID. */ handleSays?: string; records: Rec[]; reposts?: Rec[]; blobs?: Record<string, { bytes: Uint8Array; type: string }> }

/** The stand-in network: DID documents, handles' files, one PDS for every account, newest first as a PDS lists them.
 *  `asked`: every address read, in order. */
function standIn(accounts: Record<string, Account>, pageLimit = 100) {
  const asked: string[] = []
  const json = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status, headers: { 'content-type': 'application/json' } })
  const f = async (input: string | URL | Request): Promise<Response> => {
    const u = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url)
    asked.push(u.href)
    if (u.hostname === 'plc.directory') {
      const did = decodeURIComponent(u.pathname.slice(1)), a = accounts[did]
      if (!a) return json({ message: 'DID not registered' }, 404)
      const named = a.aka ?? a.handle
      return json({ id: did, alsoKnownAs: named ? [`at://${named}`] : [], service: [{ id: '#atproto_pds', type: 'AtprotoPersonalDataServer', serviceEndpoint: PDS }] })
    }
    if (u.pathname === '/.well-known/atproto-did') {
      const hit = Object.entries(accounts).find(([, a]) => a.handle === u.hostname)
      return hit ? new Response(hit[1].handleSays ?? hit[0], { status: 200, headers: { 'content-type': 'text/plain' } }) : new Response('not here', { status: 404 })
    }
    if (u.origin === PDS) {
      if (u.pathname === '/xrpc/com.atproto.sync.getBlob') {
        const b = accounts[u.searchParams.get('did') ?? '']?.blobs?.[u.searchParams.get('cid') ?? '']
        return b ? new Response(b.bytes as BodyInit, { status: 200, headers: { 'content-type': b.type } }) : json({ error: 'BlobNotFound' }, 400)
      }
      const repo = u.searchParams.get('repo') ?? '', c = u.searchParams.get('collection') ?? '', a = accounts[repo]
      const held = [...(c === POST ? a?.records ?? [] : c === REPOST ? a?.reposts ?? [] : [])].sort((x, y) => (x.rkey < y.rkey ? 1 : x.rkey > y.rkey ? -1 : 0))
      if (u.pathname === '/xrpc/com.atproto.repo.describeRepo') {
        if (!a) return json({ error: 'RepoNotFound' }, 400)
        return json({ did: repo, handle: a.handle ?? 'handle.invalid', collections: [...(a.records?.length ? [POST] : []), ...(a.reposts?.length ? [REPOST] : []), ...(a.profile ? ['app.bsky.actor.profile'] : [])] })
      }
      if (u.pathname === '/xrpc/com.atproto.repo.getRecord' && c === 'app.bsky.actor.profile') {
        return a?.profile ? json({ uri: `at://${repo}/${c}/self`, cid: 'bafyreistandin', value: a.profile }) : json({ error: 'RecordNotFound', message: 'Could not locate record' }, 400)
      }
      if (u.pathname === '/xrpc/com.atproto.repo.listRecords') {
        const from = Number(u.searchParams.get('cursor') ?? 0), n = Math.min(Number(u.searchParams.get('limit') ?? 50), pageLimit)
        return json({ records: held.slice(from, from + n).map(r => ({ uri: `at://${repo}/${c}/${r.rkey}`, cid: 'bafyreistandin', value: r.value })), ...(from + n < held.length ? { cursor: String(from + n) } : {}) })
      }
      return json({ error: 'MethodNotImplemented' }, 501)
    }
    return new Response('not here', { status: 404 })
  }
  const blobsAsked = () => asked.filter(a => a.includes('com.atproto.sync.getBlob')).map(a => { const q = new URL(a).searchParams; return `${q.get('did')} ${q.get('cid')}` })
  const lists = () => asked.filter(a => a.includes('com.atproto.repo.listRecords'))
  return { f, asked, blobsAsked, lists }
}

/** A news board's file: one board, on a public page of the group's. */
const file = (news: string, top = '') => parseWallConfig(`portal: 2\nstarter: group\nabout: "${GROUP}"\ntheme: linen\n${top}copy: { title: Harbour, headline: What the harbour posts. }\nboards:\n  - kind: news\n    source: { news: ${news} }\n`, 'x')
const bare = (board: string) => parseWallConfig(`portal: 2\nstarter: group\nabout: "${GROUP}"\ntheme: linen\ncopy: { title: T, headline: H. }\nboards:\n${board}`, 'x')
const NAMES = /Listed Person|listed-crew\.example/
const LOOKUP = async () => ['93.184.216.34']
const readerOf = (s: ReturnType<typeof standIn>) => accountReader({ fetchImpl: s.f as never, lookup: LOOKUP })
const deps = (s: ReturnType<typeof standIn>, more: Partial<WallDeps> = {}) => {
  const said: string[] = []
  return { said, deps: { fetch: s.f as typeof fetch, reader: readerOf(s), lookup: LOOKUP, today: '2026-12-23', names: () => (t: string | undefined) => !NAMES.test(t ?? ''), say: (x: string) => said.push(x), ...more } as WallDeps }
}
const direct = (s: ReturnType<typeof standIn>, more: Record<string, unknown> = {}) => ({ reader: readerOf(s), guard: { fetch: s.f as typeof fetch, lookup: LOOKUP }, cache: new Map(), now: Date.parse('2026-12-23T00:00:00Z'), ...more })
const boardOf = async (s: ReturnType<typeof standIn>, news: string, more: Partial<WallDeps> = {}) => {
  const { deps: d, said } = deps(s, more)
  const model = await buildWall('/nowhere', file(news), d)
  return { model, b: model.boards[0], said }
}

describe('the file: a news board names one to five accounts, and how many posts it draws', () => {
  it('reads its accounts, by DID or handle, and its limit, ten where it gives none', () => {
    expect(file(`{ accounts: ["${HARBOUR}", "harbour.example"] }`).boards[0]).toEqual({ kind: 'news', source: { news: { accounts: [HARBOUR, 'harbour.example'], limit: 10 } } })
    expect(file(`{ accounts: ["${HARBOUR}"], limit: 30 }`).boards[0]!.source).toEqual({ news: { accounts: [HARBOUR], limit: 30 } })
    expect(file(`{ accounts: ["${HARBOUR}"], limit: 1 }`).boards[0]!.source).toEqual({ news: { accounts: [HARBOUR], limit: 1 } })
    expect(file(`{ accounts: [${Array.from({ length: 5 }, (_, i) => `"crew${i}.example"`).join(', ')}] }`).boards[0]!.source).toEqual({ news: { accounts: ['crew0.example', 'crew1.example', 'crew2.example', 'crew3.example', 'crew4.example'], limit: 10 } })
  })
  it('draws as cards, and is headed News where its file gives no heading', () => {
    expect(VARIANTS_OF.news).toEqual(['cards'])
    expect(WORDS.en.headings.news).toBe('News')
  })
  it.each([
    ['no accounts', '{ limit: 3 }', /names no account/],
    ['an empty list', '{ accounts: [] }', /names no account/],
    ['six accounts', `{ accounts: [${Array.from({ length: 6 }, (_, i) => `"crew${i}.example"`).join(', ')}] }`, /from 1 to 5/],
    ['an account that is neither a DID nor a handle', '{ accounts: ["not a handle!"] }', /DID or a handle/],
    ['an at:// address', `{ accounts: ["at://${HARBOUR}/${POST}/${rk('2026-12-01T00:00:00Z')}"] }`, /DID or a handle/],
    ['a limit of nought', `{ accounts: ["${HARBOUR}"], limit: 0 }`, /from 1 to 30/],
    ['a limit past thirty', `{ accounts: ["${HARBOUR}"], limit: 31 }`, /from 1 to 30/],
    ['a limit that is not whole', `{ accounts: ["${HARBOUR}"], limit: 2.5 }`, /from 1 to 30/],
    ['an unknown key', `{ accounts: ["${HARBOUR}"], reposts: true }`, /unknown key "reposts"/],
    ['an account twice', `{ accounts: ["${HARBOUR}", "${HARBOUR}"] }`, /twice/],
  ])('refuses %s', (_what, news, why) => { expect(() => file(news)).toThrow(why) })
  it('a news board is never a members\' board, no other board reads news, and it reads nothing else', () => {
    expect(() => bare(`  - kind: news\n    layer: member\n    source: { news: { accounts: ["${HARBOUR}"] } }\n`)).toThrow(/not a kind a members' board may be/)
    expect(() => bare(`  - kind: links\n    source: { news: { accounts: ["${HARBOUR}"] } }\n`)).toThrow(/links reads .*not news/)
    expect(() => bare('  - kind: news\n    source: { list: [{ title: A }] }\n')).toThrow(/news reads news, not list/)
  })
  it('an account board may not name a post as its collection: it is read by its own board only', () => {
    expect(() => bare(`  - kind: notes\n    source: { account: { did: "${GROUP}", collection: ${POST}, limit: 5 } }\n`)).toThrow(/own board only/)
  })
})

/** The harbour crew's posts: one drawn, and every way one is left out. */
const MENTIONS = 'Thanks to @someone.example for the ropes.'
const LEFT: Rec[] = [
  p('2026-12-20T09:00:00Z', 'Low tide this morning.'),
  p('2026-12-19T09:00:00Z', 'Agreed, see you there.', { reply: { root: REF, parent: REF } }),
  p('2026-12-18T09:00:00Z', 'Worth reading.', { embed: { $type: 'app.bsky.embed.record', record: REF } }),
  p('2026-12-17T09:00:00Z', 'This, with a picture.', { embed: { $type: 'app.bsky.embed.recordWithMedia', record: { $type: 'app.bsky.embed.record', record: REF }, media: images(img(cid('quoted'), 'Boats')) } }),
  p('2026-12-16T09:00:00Z', MENTIONS, { facets: [mention(MENTIONS, '@someone.example', OTHER)] }),
  p('2026-12-15T09:00:00Z', 'Thanks to @someone.example again.', { entities: [{ index: { start: 10, end: 27 }, type: 'mention', value: OTHER }] }),
  p('2026-12-14T09:00:00Z', 'A heavy picture.', { labels: { $type: 'com.atproto.label.defs#selfLabels', values: [{ val: 'graphic-media' }] } }),
  p('2026-12-13T09:00:00Z', 'From the future.', { createdAt: '2099-01-01T00:00:00Z' }),
  p('2026-12-12T09:00:00Z', 'Some day.', { createdAt: 'yesterday' }),
  p('2026-12-11T09:00:00Z', '   '),
  p('2026-12-10T09:00:00Z', 'Out on the water with Listed Person.'),
  p('2026-12-09T09:00:00Z', 'On the pier.', { embed: images(img(cid('pier'), 'Listed Person on the pier')) }),
  p('2026-12-08T09:00:00Z', 'A good read.', { embed: external('https://read.example/a', 'Listed Person writes') }),
  p('2026-12-07T09:00:00Z', 'Tagged.', { tags: ['Listed Person'] }),
  p('2026-12-06T09:00:00Z', 'We raised 20,000 EUR for the boats.'),
]
const CREW = (o: Partial<Account> = {}): Account => ({ handle: 'harbour.example', records: LEFT, reposts: [p('2026-12-21T09:00:00Z', '', { subject: REF })], ...o })

describe('what is read: the accounts named, newest first, originals only', () => {
  it('a card is the text, the day and the post\'s own address; nothing else of the record', async () => {
    const s = standIn({ [HARBOUR]: CREW() })
    const { b } = await boardOf(s, '{ accounts: ["harbour.example"] }')
    expect(b!.kind).toBe('news'); expect(b!.heading).toBe('News'); expect(b!.variant).toBe('cards')
    expect(b!.items).toEqual([{ text: 'Low tide this morning.', href: bsky(HARBOUR, rk('2026-12-20T09:00:00Z')), date: '2026-12-20', dated: 'posted' }])
  })

  it('every post left out is counted by why, never named', async () => {
    const s = standIn({ [HARBOUR]: CREW() })
    const { said } = await boardOf(s, '{ accounts: ["harbour.example"] }')
    expect(said).toEqual(expect.arrayContaining([
      'board 1: 1 post is left out: it is a reply',
      'board 1: 2 posts are left out: they quote another post',
      'board 1: 2 posts are left out: they mention or link to another account',
      'board 1: 1 post is left out: it carries a self-label',
      'board 1: 2 posts are left out: their date is in the future or not a date',
      'board 1: 1 post is left out: it has no text and nothing to draw',
      'board 1: 4 posts are left out: the name check refused their words',
      'board 1: 1 post is left out: its text states an amount of money',
    ]))
    for (const never of ['Listed Person', 'someone.example', 'Agreed', 'Worth reading', '20,000', 'A heavy picture', 'From the future', 'On the pier', 'Tagged']) expect(said.join('\n'), never).not.toContain(never)
    // a picture of a post left out is never read
    expect(s.blobsAsked()).toEqual([])
  })

  it('reads posts only, of the accounts named: never a repost, never another collection', async () => {
    const s = standIn({ [HARBOUR]: CREW(), [LANTERN]: { records: [p('2026-12-22T09:00:00Z', 'Not named.')] } })
    await boardOf(s, '{ accounts: ["harbour.example"] }')
    expect(s.asked.some(a => a.includes(REPOST) || a.includes(encodeURIComponent(REPOST)))).toBe(false)
    expect(s.lists().every(a => new URL(a).searchParams.get('collection') === POST && new URL(a).searchParams.get('repo') === HARBOUR)).toBe(true)
  })

  it('two accounts: the newest posts of both, by record key, at most the limit', async () => {
    const s = standIn({
      [HARBOUR]: { handle: 'harbour.example', records: [p('2026-12-20T09:00:00Z', 'Harbour one.'), p('2026-12-18T09:00:00Z', 'Harbour two.'), p('2026-12-10T09:00:00Z', 'Harbour three.')] },
      [LANTERN]: { records: [p('2026-12-19T09:00:00Z', 'Lantern one.'), p('2026-12-17T09:00:00Z', 'Lantern two.')] },
    })
    const { b } = await boardOf(s, `{ accounts: ["harbour.example", "${LANTERN}"], limit: 3 }`)
    expect(b!.items.map(i => i.text)).toEqual(['Harbour one.', 'Lantern one.', 'Harbour two.'])
    expect(b!.items[1]!.href).toBe(bsky(LANTERN, rk('2026-12-19T09:00:00Z')))
  })

  it('stops reading an account once it holds as many posts as the board draws', async () => {
    const six = Array.from({ length: 6 }, (_, i) => p(`2026-12-1${i}T09:00:00Z`, `Post ${i}.`))
    const s = standIn({ [HARBOUR]: { records: six } }, 2)
    const { b } = await boardOf(s, `{ accounts: ["${HARBOUR}"], limit: 2 }`)
    expect(b!.items.map(i => i.text)).toEqual(['Post 5.', 'Post 4.'])
    expect(s.lists().length).toBe(1)
  })

  it('an account with more posts than a page reads, and fewer kept: the newest of those read, and the board says so', async () => {
    const many = [p('2026-12-20T09:00:00Z', 'The newest.'), ...Array.from({ length: 1000 }, (_, i) => p('2026-11-01T09:00:00Z', `A reply ${i}.`, { reply: { root: REF, parent: REF } }, i + 1)), p('2026-10-01T09:00:00Z', 'Never reached.')]
    const s = standIn({ [HARBOUR]: { records: many } })
    const { b } = await boardOf(s, `{ accounts: ["${HARBOUR}"], limit: 2 }`)
    expect(b!.items.map(i => i.text)).toEqual(['The newest.'])
    expect(b!.partial).toBe(WORDS.en.postsNewestOfRead(1000))
  })

  it('an account that cannot be read is said by its place, and the rest is drawn', async () => {
    const s = standIn({ [HARBOUR]: CREW() })
    const { b, said } = await boardOf(s, `{ accounts: ["${OTHER}", "${HARBOUR}"] }`)
    expect(b!.items.map(i => i.text)).toEqual(['Low tide this morning.'])
    expect(said.some(x => x.startsWith('board 1: the account named 1st is not read:'))).toBe(true)
  })
})

describe('a handle is read only where it is tied to its DID both ways', () => {
  it('a handle whose DID\'s document names it back is read', async () => {
    const s = standIn({ [HARBOUR]: CREW() })
    const { b } = await boardOf(s, '{ accounts: ["harbour.example"] }')
    expect(b!.items.length).toBe(1)
  })
  it.each([
    ['its DID\'s document names another handle', { aka: 'elsewhere.example' }],
    ['its own file names no DID', { handleSays: 'not a did' }],
  ])('a handle where %s is not read, and the build says to write the DID', async (_why, o) => {
    const s = standIn({ [HARBOUR]: CREW(o) })
    const { model, said } = await boardOf(s, '{ accounts: ["harbour.example"] }')
    expect(model.boards).toEqual([])
    expect(said.join('\n')).toMatch(/board 1: the account named 1st is not read: .*write the account's DID in the file instead/)
    expect(s.lists()).toEqual([])
  })
})

describe('the card: links in the text, pictures with their alt, an outside link, the rest to see on the post', () => {
  it('a link is drawn as plain text with its address, https only; a shortened one by its whole address', async () => {
    const text = 'Maré: tide tables at tides.example/dec..., and our notes; plain ftp too.'
    const s = standIn({ [HARBOUR]: { records: [p('2026-12-09T09:00:00Z', text, { facets: [link(text, 'tides.example/dec...', 'https://tides.example/december-2026'), link(text, 'our notes', 'https://notes.example/a'), link(text, 'plain ftp', 'ftp://files.example/x')] })] } })
    const { b } = await boardOf(s, `{ accounts: ["${HARBOUR}"] }`)
    expect(b!.items).toEqual([{ text: 'Maré: tide tables at https://tides.example/december-2026, and our notes (https://notes.example/a); plain ftp too.', href: bsky(HARBOUR, rk('2026-12-09T09:00:00Z')), date: '2026-12-09', dated: 'posted' }])
  })

  it('what a post says is drawn as text, never as the page\'s own markup', async () => {
    const s = standIn({ [HARBOUR]: { records: [p('2026-12-09T09:00:00Z', '<b>bold</b> & <script>alert(1)</script>')] } })
    const { model } = await boardOf(s, `{ accounts: ["${HARBOUR}"] }`)
    const html = drawWall(model)
    expect(html).toContain('&lt;b&gt;bold&lt;/b&gt; &amp; &lt;script&gt;alert(1)&lt;/script&gt;')
    expect(html).not.toContain('<script>alert(1)')
  })

  it('a picture is drawn only with its alt, read from the account\'s own server and carried into the build as the page\'s own file', async () => {
    const at = rk('2026-12-09T09:00:00Z')
    const s = standIn({ [HARBOUR]: { records: [p('2026-12-09T09:00:00Z', 'Boats in.', { embed: images(img(cid('boats'), 'Three boats at the harbour wall'), img(cid('noalt'), ''), img(cid('none'))) })], blobs: { [cid('boats')]: { bytes: PNG_A, type: 'image/png' }, [cid('noalt')]: { bytes: PNG_B, type: 'image/png' }, [cid('none')]: { bytes: PNG_B, type: 'image/png' } } } })
    const pics = picturesOf(readerOf(s), { fetch: s.f as typeof fetch })
    const { b, said } = await boardOf(s, `{ accounts: ["${HARBOUR}"] }`, { picture: pics.picture! })
    expect(b!.items).toEqual([{ text: 'Boats in.', href: bsky(HARBOUR, at), date: '2026-12-09', dated: 'posted', pictures: [{ src: `previews/${sha(PNG_A)}.png`, alt: 'Three boats at the harbour wall' }], caption: WORDS.en.seeThePost }])
    expect(s.blobsAsked()).toEqual([`${HARBOUR} ${cid('boats')}`])
    expect(said).toContain('board 1: 2 images are left out of their posts: they have no alt text')
    const folder = memoryFolder(); pics.write(folder)
    expect(folder.list()).toEqual([`site/previews/${sha(PNG_A)}.png`])
    // the same cap a dataset's picture has; the drawn page names the file and its alt
    expect(IMAGE_BYTES_MAX).toBe(PREVIEW_BYTES_MAX)
    const { model } = await boardOf(s, `{ accounts: ["${HARBOUR}"] }`, { picture: pics.picture! })
    expect(drawWall(model)).toMatch(new RegExp(`<img[^>]*src="previews/${sha(PNG_A)}\\.png"[^>]*alt="Three boats at the harbour wall"|<img[^>]*alt="Three boats at the harbour wall"[^>]*src="previews/${sha(PNG_A)}\\.png"`))
  })

  it('a picture that cannot be kept, or is too big by its record, is not drawn: the post stays, counted, with the line to see it', async () => {
    const s = standIn({ [HARBOUR]: { records: [
      p('2026-12-09T09:00:00Z', 'Gone.', { embed: images(img(cid('gone'), 'A boat')) }),
      p('2026-12-08T09:00:00Z', 'Heavy.', { embed: images(img(cid('heavy'), 'A large boat', 600 * 1024)) }),
    ], blobs: { [cid('heavy')]: { bytes: PNG_A, type: 'image/png' } } } })
    const pics = picturesOf(readerOf(s), { fetch: s.f as typeof fetch })
    const { b, said } = await boardOf(s, `{ accounts: ["${HARBOUR}"] }`, { picture: pics.picture! })
    expect(b!.items.map(i => [i.text, i.pictures, i.caption])).toEqual([['Gone.', undefined, WORDS.en.seeThePost], ['Heavy.', undefined, WORDS.en.seeThePost]])
    expect(s.blobsAsked()).toEqual([`${HARBOUR} ${cid('gone')}`])
    expect(said).toContain('board 1: 2 images are not drawn: they could not be read, are too big, or are not a png, jpeg, webp, gif or avif')
    expect(pics.left).toBe(0)
  })

  it('a build that carries no pictures draws none, and says so', async () => {
    const s = standIn({ [HARBOUR]: { records: [p('2026-12-09T09:00:00Z', 'Boats in.', { embed: images(img(cid('boats'), 'Boats')) })], blobs: { [cid('boats')]: { bytes: PNG_A, type: 'image/png' } } } })
    const { b, said } = await boardOf(s, `{ accounts: ["${HARBOUR}"] }`)
    expect(b!.items.map(i => [i.text, i.pictures, i.caption])).toEqual([['Boats in.', undefined, WORDS.en.seeThePost]])
    expect(s.blobsAsked()).toEqual([])
    expect(said).toContain('board 1: 1 image is not drawn: this build carries no pictures')
  })

  it('an outside link is drawn by its address and title, never its picture; one not https is not drawn', async () => {
    const s = standIn({ [HARBOUR]: { records: [
      p('2026-12-09T09:00:00Z', 'Charts for the week.', { embed: external('https://charts.example/tides', 'Tide charts') }),
      p('2026-12-08T09:00:00Z', 'Old charts.', { embed: external('http://charts.example/old', 'Old charts') }),
      p('2026-12-07T09:00:00Z', '', { embed: external('https://charts.example/plain') }),
    ], blobs: { [cid('thumb')]: { bytes: PNG_A, type: 'image/png' } } } })
    const pics = picturesOf(readerOf(s), { fetch: s.f as typeof fetch })
    const { b } = await boardOf(s, `{ accounts: ["${HARBOUR}"] }`, { picture: pics.picture! })
    expect(b!.items).toEqual([
      { text: 'Charts for the week.', href: bsky(HARBOUR, rk('2026-12-09T09:00:00Z')), date: '2026-12-09', dated: 'posted', link: { href: 'https://charts.example/tides', title: 'Tide charts' } },
      { text: 'Old charts.', href: bsky(HARBOUR, rk('2026-12-08T09:00:00Z')), date: '2026-12-08', dated: 'posted', caption: WORDS.en.seeThePost },
      { href: bsky(HARBOUR, rk('2026-12-07T09:00:00Z')), date: '2026-12-07', dated: 'posted', link: { href: 'https://charts.example/plain' } },
    ])
    expect(s.blobsAsked()).toEqual([])
    const html = drawWall((await boardOf(s, `{ accounts: ["${HARBOUR}"] }`)).model)
    expect(html).toContain('href="https://charts.example/tides"'); expect(html).toContain('Tide charts')
  })

  it('a video is not drawn: the post stays with the line to see it; with no text, it has nothing to draw', async () => {
    const video = { $type: 'app.bsky.embed.video', video: blob(cid('video'), 2000, 'video/mp4'), alt: 'The tide coming in' }
    const s = standIn({ [HARBOUR]: { records: [p('2026-12-09T09:00:00Z', 'The tide, filmed.', { embed: video }), p('2026-12-08T09:00:00Z', '', { embed: video })] } })
    const { b, said } = await boardOf(s, `{ accounts: ["${HARBOUR}"] }`)
    expect(b!.items).toEqual([{ text: 'The tide, filmed.', href: bsky(HARBOUR, rk('2026-12-09T09:00:00Z')), date: '2026-12-09', dated: 'posted', caption: WORDS.en.seeThePost }])
    expect(said).toContain('board 1: 1 post is left out: it has no text and nothing to draw')
    expect(s.blobsAsked()).toEqual([])
  })

  it('no count of likes or reposts is drawn, whatever a record carries', async () => {
    const s = standIn({ [HARBOUR]: { records: [p('2026-12-09T09:00:00Z', 'Counted elsewhere.', { likeCount: 41, repostCount: 7, langs: ['en'] })] } })
    const { b, model } = await boardOf(s, `{ accounts: ["${HARBOUR}"] }`)
    expect(Object.keys(b!.items[0]!).sort()).toEqual(['date', 'dated', 'href', 'text'])
    expect(drawWall(model)).not.toMatch(/\b41\b|\b7\b/)
  })
})

describe('the names list and the amount rule', () => {
  it('a name in a picture\'s alt, an outside link\'s title, a tag or the text leaves the post out; an amount in the text too', async () => {
    const s = standIn({ [HARBOUR]: CREW() })
    const got = await readNews({ accounts: [HARBOUR], limit: 10 }, direct(s) as never, (shown, text) => {
      if ([shown.text, ...shown.alts, shown.linkTitle, ...shown.tags, ...shown.addresses].some(t => t !== undefined && NAMES.test(t))) return 'named'
      return /20,000 EUR/.test(text) ? 'amount' : null
    })
    expect(got.left.named).toBe(4); expect(got.left.amount).toBe(1)
    expect(got.posts.map(x => x.text)).toEqual(['Low tide this morning.'])
    expect(newsLeftOutSaid(got.left, got.images).join('\n')).not.toMatch(/Listed|20,000/)
  })
  it('a build given no names list is refused before anything is read', async () => {
    const s = standIn({ [HARBOUR]: CREW() }), { deps: d } = deps(s, { names: undefined })
    await expect(buildWall('/nowhere', file(`{ accounts: ["${HARBOUR}"] }`), d)).rejects.toThrow(/no names list/)
    expect(s.asked).toEqual([])
  })
})

describe('who may build it, and what the show rule says', () => {
  it('a members\' portal reads it as a public board', async () => {
    const s = standIn({ [HARBOUR]: CREW() }), { deps: d } = deps(s, { audience: 'members' })
    const [b] = (await buildWall('/nowhere', file(`{ accounts: ["${HARBOUR}"] }`, 'audience: members\n'), d)).boards
    expect(b!.items.map(i => i.text)).toEqual(['Low tide this morning.'])
  })
  it('a show rule that does not list posts: nothing is read, nothing drawn', async () => {
    const s = standIn({ [HARBOUR]: CREW() }), said: string[] = []
    const got = await readNews({ accounts: [HARBOUR], limit: 10 }, direct(s, { mayDraw: (c: string) => c !== POST, say: (x: string) => said.push(x) }) as never, () => null)
    expect(got.posts).toEqual([])
    expect(s.asked).toEqual([])
    expect(said.join('\n')).toMatch(/the show rule lists no app\.bsky\.feed\.post: nothing is read/)
  })
})

describe('one deadline over a whole board\'s reads', () => {
  it('past it, nothing more is read: what is left is counted, and an account not reached is said by its place', async () => {
    const s = standIn({ [HARBOUR]: CREW(), [LANTERN]: { records: [p('2026-12-19T09:00:00Z', 'Lantern one.')] } })
    let t = 0
    const ticking = { ...s, f: (async (i: string | URL | Request) => { t += 400; return s.f(i) }) as typeof s.f }
    const said: string[] = []
    const got = await readNews({ accounts: [HARBOUR, LANTERN], limit: 10 }, direct(ticking, { budgetMs: 1800, clock: () => t, say: (x: string) => said.push(x) }) as never, () => null)
    expect(said.join('\n')).toMatch(/the account named 2nd is not read: the board's time to read ran out/)
    expect(got.left.late).toBeGreaterThan(0)
    expect(newsLeftOutSaid(got.left, got.images).join('\n')).toMatch(/the board's time to read ran out/)
    expect(t).toBeLessThanOrEqual(1800 + 400)
  })
})

/** p7D, "0.4.7 AT a315c8c5, p7C's LAST PASS RULED" F1, on every board that cuts: the names check reads the whole text and the
 *  whole outside link's title; the cut (1,000 and 120) comes after it passes. */
describe('the names check reads the whole text and title before the cut', () => {
  const byName = (shown: { text?: string; alts: string[]; linkTitle?: string; tags: string[]; addresses: string[] }) => ([shown.text, ...shown.alts, shown.linkTitle, ...shown.tags, ...shown.addresses].some(t => t !== undefined && NAMES.test(t)) ? 'named' as const : null)
  it('a listed name across the cut of an outside link\'s title (120): the post is left out, counted', async () => {
    const title = `${'A'.repeat(114)} Listed Person`
    const s = standIn({ [HARBOUR]: { handle: 'harbour.example', records: [p('2026-12-09T10:00:00Z', 'See this.', { embed: external('https://elsewhere.example/page', title) })] } })
    const got = await readNews({ accounts: [HARBOUR], limit: 10 }, direct(s) as never, byName)
    expect(got.posts).toEqual([]); expect(got.left.named).toBe(1)
  })
  it('a listed name across the cut of the text (1,000): the post is left out, counted', async () => {
    const text = `${'a'.repeat(994)} Listed Person`
    const s = standIn({ [HARBOUR]: { handle: 'harbour.example', records: [p('2026-12-09T10:00:00Z', text)] } })
    const got = await readNews({ accounts: [HARBOUR], limit: 10 }, direct(s) as never, byName)
    expect(got.posts).toEqual([]); expect(got.left.named).toBe(1)
  })
})

/** p7D's F3 for the Writing board, held here too: the board's minute is a hard stop, each read within what is left of it. */
describe('the board\'s minute is a hard stop', () => {
  it('a server that never answers: the board ends within a second of its time, and says why', async () => {
    const s = standIn({ [HARBOUR]: CREW(), [LANTERN]: { records: [p('2026-12-19T09:00:00Z', 'Lantern one.')] } })
    const slow = ((input: string | URL | Request, init?: RequestInit) => new Promise<Response>((resolve, reject) => {
      const u = String(input instanceof Request ? input.url : input)
      if (!u.includes('listRecords')) { s.f(input as never).then(resolve, reject); return }
      const t = setTimeout(() => s.f(input as never).then(resolve, reject), 20_000)
      init?.signal?.addEventListener('abort', () => { clearTimeout(t); reject(new DOMException('aborted', 'AbortError')) })
    })) as typeof s.f
    const said: string[] = [], began = Date.now()
    const got = await readNews({ accounts: [HARBOUR, LANTERN], limit: 10 }, direct({ ...s, f: slow }, { budgetMs: 300, say: (x: string) => said.push(x) }) as never, () => null)
    expect(Date.now() - began).toBeLessThan(1300)
    expect(got.posts).toEqual([])
    expect(said.join('\n')).toMatch(/time to read ran out/)
  }, 10_000)
  // S3 (p7D, "NEWS, p7C's READ RULED"): picture reads sit inside the board's minute
  it('a picture whose read never answers: the board ends within a second of its time, the read is stopped, the post kept', async () => {
    const s = standIn({ [HARBOUR]: { records: [p('2026-12-09T09:00:00Z', 'Boats in.', { embed: images(img(cid('boats'), 'Boats at the wall')) })] } })
    let stopped = false
    const picture = (q: { signal?: AbortSignal }) => new Promise<string | undefined>(() => { q.signal?.addEventListener('abort', () => { stopped = true }) })
    const began = Date.now()
    const got = await readNews({ accounts: [HARBOUR], limit: 10 }, direct(s, { budgetMs: 300, picture }) as never, () => null)
    expect(Date.now() - began).toBeLessThan(1300)
    expect(stopped).toBe(true)
    expect(got.posts.map(x => [x.text, x.pictures, x.seePost])).toEqual([['Boats in.', undefined, true]])
  }, 10_000)
})

/** p7D, 'NEWS (engine 0.4.8, 69307f87)' (9): a post's text is read by the amount rule over a longer text. */
describe('a post\'s text is read by the amount rule over a longer text', () => {
  const board = async (text: string) => {
    const s = standIn({ [HARBOUR]: { handle: 'harbour.example', records: [p('2026-12-09T10:00:00Z', text)] } }), { deps: d, said } = deps(s)
    return { items: (await buildWall('/nowhere', file(`{ accounts: ["${HARBOUR}"] }`), d)).boards.flatMap(b => b.items), said }
  }
  it('a 300-grapheme post of emoji and no amount is drawn', async () => {
    const { items } = await board('🌊🦀'.repeat(150))
    expect(items).toHaveLength(1)
  })
  it('an amount past the first 300 units of a post leaves it out as one', async () => {
    const { items, said } = await board(`${'🌊'.repeat(160)} we raised EUR 20,000 for the boats`)
    expect(items).toEqual([]); expect(said.join('\n')).toMatch(/amount/)
  })
})

/** p7D, "NEWS, p7C's READ RULED" M1: the account's profile is read first; one carrying the self-label asking not to be shown
 *  to logged-out viewers has none of its posts drawn, said by place; a profile that cannot be read the same. */
describe('M1: an account that asks not to be shown to logged-out viewers', () => {
  const hiding = { $type: 'app.bsky.actor.profile', displayName: 'Harbour', labels: { $type: 'com.atproto.label.defs#selfLabels', values: [{ val: '!no-unauthenticated' }] } }
  it('with the label: none of its posts is drawn, and the build says so by place', async () => {
    const s = standIn({ [HARBOUR]: { ...CREW(), profile: hiding } }), { deps: d, said } = deps(s)
    const { boards } = await buildWall('/nowhere', file(`{ accounts: ["${HARBOUR}"] }`), d)
    expect(boards.flatMap(b => b.items)).toEqual([])
    expect(said.join('\n')).toMatch(/the account named 1st is not read: its profile asks not to be shown to people who are not signed in/)
    expect(s.lists()).toEqual([])
  })
  it('a profile that cannot be read: nothing of the account is drawn, said', async () => {
    const s = standIn({ [HARBOUR]: CREW() })
    const broken = { ...s, f: (async (i: string | URL | Request) => (String(i instanceof Request ? i.url : i).includes('app.bsky.actor.profile') ? new Response('down', { status: 502 }) : s.f(i))) as typeof s.f }
    const { deps: d, said } = deps(broken)
    const { boards } = await buildWall('/nowhere', file(`{ accounts: ["${HARBOUR}"] }`), d)
    expect(boards.flatMap(b => b.items)).toEqual([])
    expect(said.join('\n')).toMatch(/the account named 1st is not read: its profile could not be read/)
  })
  it('a profile with no such label, or no profile record, is drawn as before', async () => {
    for (const profile of [{ $type: 'app.bsky.actor.profile', displayName: 'Harbour' }, undefined]) {
      const s = standIn({ [HARBOUR]: { ...CREW(), ...(profile ? { profile } : {}) } }), { deps: d } = deps(s)
      const { boards } = await buildWall('/nowhere', file(`{ accounts: ["${HARBOUR}"] }`), d)
      expect(boards.flatMap(b => b.items).length).toBeGreaterThan(0)
    }
  })
})

/** p7D, "NEWS, p7C's READ RULED" M2: every check reads the text as it is drawn (after the drawing's whitespace and other
 *  handling) and the raw text too. Red: the spaced amount. */
describe('M2: the checks read the text as it is drawn, and as written', () => {
  it.each([
    ['an amount spaced over two line breaks', 'We raised EUR\n\n20,000 for the boats'],
    ['an amount spaced by tabs', 'We raised EUR\t\t20,000 for the boats'],
    ['a listed name over a line break and spaces', 'Thanks to Listed\n   Person for the rope'],
  ])('%s: the post is left out', async (_what, text) => {
    const s = standIn({ [HARBOUR]: { handle: 'harbour.example', records: [p('2026-12-09T10:00:00Z', text)] } }), { deps: d, said } = deps(s)
    const { boards } = await buildWall('/nowhere', file(`{ accounts: ["${HARBOUR}"] }`), d)
    expect(boards.flatMap(b => b.items)).toEqual([])
    expect(said.join('\n')).toMatch(/amount|name/)
  })
})

/** p7D, "NEWS, p7C's READ RULED" S1: a post with more facets than the cap is left out, counted, never drawn with its tail
 *  unread. S2: a link to another account's profile or post (bsky.app/profile/…, or an at:// address not the writing
 *  account's) names somebody else: left out, counted, as a mention is; a link to the account's own is fine. */
describe('S1 and S2: facets past the cap, and links to other accounts', () => {
  const one = (text: string, o: Record<string, unknown> = {}) => standIn({ [HARBOUR]: { handle: 'harbour.example', records: [p('2026-12-09T10:00:00Z', text, o)] } })
  it('S1: more facets than a page reads: the post is left out, counted', async () => {
    const text = 'Tags: ' + Array.from({ length: 101 }, (_, i) => `#t${i}`).join(' ')
    const facets = Array.from({ length: 101 }, (_, i) => facet(text, `#t${i} `.trim() === `#t${i}` ? `#t${i}` : `#t${i}`, { $type: 'app.bsky.richtext.facet#tag', tag: `t${i}` }))
    const got = await readNews({ accounts: [HARBOUR], limit: 10 }, direct(one(text, { facets })) as never, () => null)
    expect(got.posts).toEqual([]); expect(got.left.facets).toBe(1)
  })
  it.each([
    ['a link to another account\'s profile on bsky.app', (t: string) => link(t, 'this crew', `https://bsky.app/profile/${OTHER}`)],
    ['a link to another account\'s post on bsky.app', (t: string) => link(t, 'this crew', `https://bsky.app/profile/someone.example/post/3mabcdefghij2`)],
    ['an at:// link to another account', (t: string) => link(t, 'this crew', `at://${OTHER}/app.bsky.feed.post/3mabcdefghij2`)],
  ])('S2: %s: the post is left out, counted as a mention', async (_what, make) => {
    const text = 'Go and see this crew today'
    const got = await readNews({ accounts: [HARBOUR], limit: 10 }, direct(one(text, { facets: [make(text)] })) as never, () => null)
    expect(got.posts).toEqual([]); expect(got.left.mention).toBe(1)
  })
  it('S2: an outside link card to another account\'s profile is left out too', async () => {
    const got = await readNews({ accounts: [HARBOUR], limit: 10 }, direct(one('See them', { embed: external(`https://bsky.app/profile/${OTHER}`, 'Them') })) as never, () => null)
    expect(got.posts).toEqual([]); expect(got.left.mention).toBe(1)
  })
  it('S2: a link to the account\'s own profile or post is drawn', async () => {
    const text = 'Our own page and our post'
    const facets = [link(text, 'Our own page', `https://bsky.app/profile/${HARBOUR}`), link(text, 'our post', 'https://bsky.app/profile/harbour.example/post/3mabcdefghij2')]
    const got = await readNews({ accounts: [HARBOUR], limit: 10 }, direct(one(text, { facets })) as never, () => null)
    expect(got.posts).toHaveLength(1)
  })
})

/** p7D, "0.4.8 AT bee25cbb, p7C's ONE READ RULED", the two shoulds. Only a profile that is not there means "no profile":
 *  any other answer to the profile read is "could not be read", nothing drawn. A link that cannot be decoded leaves its
 *  post out, counted, and never stops the build. */
describe('the shoulds: a profile read that fails is not "no profile"; a link that cannot be decoded', () => {
  const url = (i: string | URL | Request) => String(i instanceof Request ? i.url : i)
  it.each([
    ['the profile read answers 400 with another error, and the account holds a profile', (u: string) => u.includes('getRecord') && u.includes('app.bsky.actor.profile') ? Response.json({ error: 'InvalidRequest' }, { status: 400 }) : undefined, { $type: 'app.bsky.actor.profile', displayName: 'Harbour', labels: { values: [{ val: '!no-unauthenticated' }] } }],
    ['the profile read answers 400 and the account cannot be described', (u: string) => u.includes('getRecord') && u.includes('app.bsky.actor.profile') ? Response.json({ error: 'InternalServerError' }, { status: 400 }) : u.includes('describeRepo') ? new Response('down', { status: 502 }) : undefined, undefined],
    // p7D, "THE LEFTOVERS RULED" (i): the shared profile guard fails closed
    ['a profile answer whose value is not an object', (u: string) => u.includes('getRecord') && u.includes('app.bsky.actor.profile') ? Response.json({ uri: `at://${HARBOUR}/app.bsky.actor.profile/self`, cid: 'bafyreistandin', value: 'Harbour' }) : undefined, undefined],
    ['a profile answer whose uri is another account\'s profile', (u: string) => u.includes('getRecord') && u.includes('app.bsky.actor.profile') ? Response.json({ uri: 'at://did:plc:someoneelseaaaaaaaaaaaaaa/app.bsky.actor.profile/self', cid: 'bafyreistandin', value: { $type: 'app.bsky.actor.profile' } }) : undefined, undefined],
  ])('%s: nothing of it is drawn, said', async (_what, answer, profile) => {
    const s = standIn({ [HARBOUR]: { ...CREW(), ...(profile ? { profile } : {}) } })
    const odd = { ...s, f: (async (i: string | URL | Request) => answer(url(i)) ?? s.f(i)) as typeof s.f }
    const { deps: d, said } = deps(odd)
    const { boards } = await buildWall('/nowhere', file(`{ accounts: ["${HARBOUR}"] }`), d)
    expect(boards.flatMap(b => b.items)).toEqual([])
    expect(said.join('\n')).toMatch(/its profile could not be read/)
  })
  it('a link to a profile whose address cannot be decoded: the post is left out, counted, and the build goes on', async () => {
    const text = 'See these people and more'
    const s = standIn({ [HARBOUR]: { handle: 'harbour.example', records: [p('2026-12-09T10:00:00Z', text, { facets: [link(text, 'these people', 'https://bsky.app/profile/%E0%A4%A')] }), p('2026-12-08T10:00:00Z', 'Boats in.')] } })
    const got = await readNews({ accounts: [HARBOUR], limit: 10 }, direct(s) as never, () => null)
    expect(got.posts.map(x => x.text)).toEqual(['Boats in.'])
    expect(got.left.mention).toBe(1)
  })
})

/** p7D, "p7C's THREE LEADS ON 0.4.8, RULED": the amount rule also reads a post's alts, its outside link's title and its
 *  tags, as the names check does: one that states an amount leaves the post out, counted. */
describe('the amount rule reads alts, link titles and tags', () => {
  const one = (text: string, o: Record<string, unknown>) => standIn({ [HARBOUR]: { handle: 'harbour.example', records: [p('2026-12-09T10:00:00Z', text, o), p('2026-12-08T10:00:00Z', 'Boats in.')] } })
  it.each([
    ['an alt', 'At the wall', { embed: images(img(cid('wall'), 'The boats we bought for EUR 20,000')) }],
    ['a link title', 'Read this', { embed: external('https://harbour.example/fund', 'Our fund reached EUR 20,000') }],
    ['a tag', 'Fund day #fund', { facets: [facet('Fund day #fund', '#fund', { $type: 'app.bsky.richtext.facet#tag', tag: 'raised EUR 20,000' })] }],
  ])('an amount in %s: the post is left out, counted', async (_what, text, o) => {
    const { b, said } = await boardOf(one(text, o), `{ accounts: ["${HARBOUR}"] }`)
    expect(b!.items.map(i => i.text)).toEqual(['Boats in.'])
    expect(said).toContain('board 1: 1 post is left out: its text states an amount of money')
  })
})

/** p7D, "PHOTOS' SIX AND BOOKS' TWENTY-ONE" (23 Dec 2026): 'late' on the profile check is nothing of that account drawn,
 *  said as late, in the one wording of the shared module (guards/profile.ts), and counted where the board counts what its
 *  minute left. Until 0.4.9 the News board said a late profile as one that "could not be read". */
describe('a profile check the board\'s minute ran out on: nothing of the account drawn, said as late', () => {
  const stalled = (s: ReturnType<typeof standIn>): ReturnType<typeof standIn> => ({ ...s, f: ((input: string | URL | Request, init?: RequestInit) => {
    const u = String(input instanceof Request ? input.url : input)
    if (!(u.includes('getRecord') && u.includes('app.bsky.actor.profile'))) return s.f(input)
    return new Promise<Response>((_, reject) => { init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError'))) })
  }) as typeof s.f })
  it('said as the board\'s time to read ran out, not as a profile that could not be read; no post read, none counted', async () => {
    const s = stalled(standIn({ [HARBOUR]: CREW() })), said: string[] = []
    const got = await readNews({ accounts: [HARBOUR], limit: 10 }, direct(s, { budgetMs: 300, say: (x: string) => said.push(x) }) as never, () => null)
    expect(got.posts).toEqual([])
    expect(said).toEqual(['the account named 1st is not read: the board\'s time to read ran out'])
    // an account is not a post: none was read, so none is counted as left out (said once, by the account's place)
    expect(got.left.late).toBe(0)
    expect(newsLeftOutSaid(got.left, got.images)).toEqual([])
  }, 10_000)
})

/** p7D, "0.4.9 AT e7abdc25, p7C's ONE READ RULED" (N6): when the board's minute ends in the middle of a listing, the board's
 *  line says the time ran out, never that the account holds more than was read. The board's clock is the build's own
 *  (Date.now): the stand-in moves it to `at` ms into the minute as it answers a listing's first page; a later page never
 *  answers until its read is stopped. 59,700: the second page is asked, and stalls; 60,001: it is never asked. */
const minuteEndsMidListing = <S extends { f: (input: string | URL | Request, init?: RequestInit) => Promise<Response> }>(base: S, at: number) => {
  let offset = 0
  const real = Date.now.bind(Date), clock = vi.spyOn(Date, 'now').mockImplementation(() => real() + offset)
  const s: S = { ...base, f: ((i: string | URL | Request, init?: RequestInit) => {
    const u = new URL(typeof i === 'string' ? i : i instanceof URL ? i.href : i.url)
    if (u.pathname === '/xrpc/com.atproto.repo.listRecords') {
      if (u.searchParams.has('cursor')) return new Promise<Response>((_, reject) => { init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError'))) })
      offset = at
    }
    return base.f(i, init)
  }) as S['f'] }
  return { s, restore: () => clock.mockRestore() }
}
describe('N6: a minute that ends in the middle of a listing (News), a guard', () => {
  // News says "holds more" only past READS_MAX records, never for its minute; and it draws nothing its minute did not reach,
  // so the board is not drawn: the time running out is said in the build, by its place
  it.each([59_700, 60_001])('at %i ms: no line says the account holds more; the build says the time ran out', async at => {
    const five = Array.from({ length: 5 }, (_, i) => p(`2026-12-${String(10 + i).padStart(2, '0')}T09:00:00Z`, `Boats in, day ${i}.`))
    const { s, restore } = minuteEndsMidListing(standIn({ [HARBOUR]: { records: five } }, 2), at)
    try {
      const { model, said } = await boardOf(s, `{ accounts: ["${HARBOUR}"], limit: 10 }`)
      for (const b of model.boards) expect(b.partial ?? '').not.toMatch(/holds more/)
      expect(said.join('\n')).toMatch(/time to read ran out/)
      expect(said.join('\n')).not.toMatch(/holds more/)
    } finally { restore() }
  }, 15_000)
})
