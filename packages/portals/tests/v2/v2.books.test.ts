import { createHash } from 'node:crypto'
import { describe, expect, it, vi } from 'vitest'
import { parseWallConfig } from '@org-os/portals/shape'
import { VARIANTS_OF } from '@org-os/portals/model'
import { buildWall, type WallDeps } from '@org-os/portals/wall'
import { accountReader } from '@org-os/portals/reader'
import { picturesOf } from '@org-os/portals/build'
import { drawWall } from '@org-os/portals/page/draw'
import { WORDS } from '../../src/words.ts'
import { tid } from '../../src/record.ts'
import { COVER_BYTES_MAX, TITLE_MAX, authorsSaid, booksLeftOutSaid, readBooks, type BooksShown } from '../../src/sources/books.ts'
import { tinyPng } from './tinyPng.ts'

/** Portals 0.4.9, the Books board (the Reading board), as the product architect ruled it, 23 Dec 2026: a group's own
 *  `buzz.bookhive.book` records, read from the one account its file's `about:` names, never another; the newest by
 *  `createdAt` first, up to `limit` (1 to 50, twenty by default), and only the statuses its file lists where it lists any.
 *  A card: the title, the authors as "A, B and C", the status as one word, the cover (by getBlob, through the picture
 *  cleaner, at most 1 MB, carried as the page's own file) and a link to the book on bookhive.buzz where its id is a short
 *  safe one. Never read into the page: stars, review, owned, startedAt, finishedAt, bookProgress, identifiers. Left out,
 *  counted: abandoned, a status the file does not list, a name on the list in the title or the authors, an amount in
 *  either, a self-label, a record with no title, authors or id. The checks read the whole words, as written and as drawn,
 *  before any cut; the board's minute is a hard stop; the account's profile is asked first.
 *  Every account, host, title, author and name here is invented; nothing is contacted but the stand-in server below. */
const plc = (s: string, pad: string) => `did:plc:${s.padEnd(24, pad)}`
const GROUP = plc('readingcircle', 'a'), OTHER = plc('someoneelse', 'd')
const PDS = 'https://pds.books.example'
const BK = 'buzz.bookhive.book', PROFILE = 'app.bsky.actor.profile'
const MiB = 1024 * 1024
const hive = (id: string) => `https://bookhive.buzz/books/${id}`
const sha = (b: Uint8Array) => createHash('sha256').update(b).digest('hex')
const letters = (i: number) => [...String(i)].map(d => 'abcdefghij'[Number(d)]).join('')
const NAMES = /Listed Person|listed-crew\.example/
const LOOKUP = async () => ['93.184.216.34']
const LABELS = { $type: 'com.atproto.label.defs#selfLabels', values: [{ val: 'graphic-media' }] }

type Rec = { rkey: string; value: Record<string, unknown> }
interface Account { records: Record<string, Rec[]>; blobs: Record<string, { bytes: Uint8Array; type: string }> }
type CoverOpts = { mimeType?: string; size?: number; bytes?: Uint8Array; type?: string }

/** The stand-in network: DID documents, one PDS for every account (getRecord, describeRepo, listRecords newest first by key,
 *  getBlob). `asked`: every address read, in order. */
class World {
  accounts: Record<string, Account> = {}
  private k = 0
  acct(did: string): Account { return this.accounts[did] ??= { records: {}, blobs: {} } }
  put(did: string, coll: string, value: Record<string, unknown>, iso = '2026-12-01T00:00:00Z'): string {
    const rkey = tid(BigInt(Date.parse(iso)) * 1000n, ++this.k)
    ;(this.acct(did).records[coll] ??= []).push({ rkey, value: { $type: coll, ...value } })
    return `at://${did}/${coll}/${rkey}`
  }
  profile(did: string, value: Record<string, unknown>): void { (this.acct(did).records[PROFILE] ??= []).push({ rkey: 'self', value: { $type: PROFILE, ...value } }) }
  /** A book on the group's account: a title, one author and an id unless given (`null` leaves a field out); its key made
   *  from `keyAt` (its createdAt unless given), so a test can set the two apart; a cover where one is asked for. */
  book(o: { title?: unknown; authors?: unknown; hiveId?: unknown; status?: string; createdAt?: string; keyAt?: string; cover?: true | CoverOpts; extra?: Record<string, unknown>; did?: string } = {}): { uri: string; cid?: string; bytes?: Uint8Array } {
    const did = o.did ?? GROUP, createdAt = o.createdAt ?? '2026-12-01T00:00:00Z'
    const field = (k: string, v: unknown, d: unknown) => (v === null ? {} : { [k]: v === undefined ? d : v })
    let cover: Record<string, unknown> = {}, cid: string | undefined, bytes: Uint8Array | undefined
    if (o.cover) {
      const c: CoverOpts = o.cover === true ? {} : o.cover, n = ++this.k
      cid = `bafkrei${letters(n).padEnd(52, 'q')}`
      bytes = c.bytes ?? tinyPng(n & 255, (n >> 8) & 255, 9)
      this.acct(did).blobs[cid] = { bytes, type: c.type ?? c.mimeType ?? 'image/png' }
      cover = { cover: { $type: 'blob', ref: { $link: cid }, mimeType: c.mimeType ?? 'image/png', size: c.size ?? bytes.length } }
    }
    const uri = this.put(did, BK, { ...field('title', o.title, 'The Salt Orchard'), ...field('authors', o.authors, 'Ivo Inventa'), ...field('hiveId', o.hiveId, 'bk_saltorchard'),
      ...(o.status !== undefined ? { status: o.status } : {}), createdAt, ...cover, ...o.extra }, o.keyAt ?? createdAt)
    return { uri, ...(cid ? { cid } : {}), ...(bytes ? { bytes } : {}) }
  }
  standIn(slow?: (u: URL) => boolean) {
    const asked: string[] = []
    const json = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status, headers: { 'content-type': 'application/json' } })
    const answer = async (u: URL): Promise<Response> => {
      if (u.hostname === 'plc.directory') {
        const did = decodeURIComponent(u.pathname.slice(1))
        if (!this.accounts[did]) return json({ message: 'DID not registered' }, 404)
        return json({ id: did, alsoKnownAs: [], service: [{ id: '#atproto_pds', type: 'AtprotoPersonalDataServer', serviceEndpoint: PDS }] })
      }
      if (u.origin !== PDS) return new Response('not here', { status: 404 })
      const q = u.searchParams
      if (u.pathname === '/xrpc/com.atproto.sync.getBlob') {
        const b = this.accounts[q.get('did') ?? '']?.blobs[q.get('cid') ?? '']
        return b ? new Response(b.bytes as BodyInit, { status: 200, headers: { 'content-type': b.type } }) : json({ error: 'BlobNotFound' }, 400)
      }
      const repo = q.get('repo') ?? '', coll = q.get('collection') ?? '', held = this.accounts[repo]?.records[coll] ?? []
      if (u.pathname === '/xrpc/com.atproto.repo.getRecord') {
        const r = held.find(x => x.rkey === q.get('rkey'))
        return r ? json({ uri: `at://${repo}/${coll}/${r.rkey}`, cid: 'bafyreistandin', value: r.value }) : json({ error: 'RecordNotFound' }, 400)
      }
      if (u.pathname === '/xrpc/com.atproto.repo.describeRepo') {
        const a = this.accounts[repo]
        return a ? json({ did: repo, handle: 'handle.invalid', collections: Object.keys(a.records).filter(c => a.records[c]!.length > 0) }) : json({ error: 'RepoNotFound' }, 400)
      }
      if (u.pathname === '/xrpc/com.atproto.repo.listRecords') {
        const sorted = [...held].sort((x, y) => (x.rkey < y.rkey ? 1 : x.rkey > y.rkey ? -1 : 0))
        const from = Number(q.get('cursor') ?? 0), n = Math.min(Number(q.get('limit') ?? 50), 100)
        return json({ records: sorted.slice(from, from + n).map(r => ({ uri: `at://${repo}/${coll}/${r.rkey}`, cid: 'bafyreistandin', value: r.value })), ...(from + n < sorted.length ? { cursor: String(from + n) } : {}) })
      }
      return json({ error: 'MethodNotImplemented' }, 501)
    }
    const f = (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
      const u = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url)
      asked.push(u.href)
      if (!slow?.(u)) return answer(u)
      // a server that never answers, until the read is stopped
      return new Promise<Response>((resolve, reject) => {
        const t = setTimeout(() => answer(u).then(resolve, reject), 20_000)
        init?.signal?.addEventListener('abort', () => { clearTimeout(t); reject(new DOMException('aborted', 'AbortError')) })
      })
    }
    const blobsAsked = () => asked.filter(a => a.includes('com.atproto.sync.getBlob')).map(a => { const q = new URL(a).searchParams; return `${q.get('did')} ${q.get('cid')}` })
    const lists = () => asked.filter(a => a.includes('com.atproto.repo.listRecords'))
    return { f, asked, blobsAsked, lists }
  }
}
type Net = ReturnType<World['standIn']>

const head = (about = GROUP) => `portal: 2\nstarter: group\nabout: "${about}"\ntheme: linen\ncopy: { title: Reading circle, headline: What the circle reads. }\nboards:\n`
const board = (books: string) => `  - kind: books\n    source: { books: ${books} }\n`
const file = (books = '{}', about = GROUP) => parseWallConfig(head(about) + board(books), 'x')
const bare = (b: string, about = GROUP) => parseWallConfig(`portal: 2\nstarter: group\nabout: "${about}"\ntheme: linen\ncopy: { title: T, headline: H. }\nboards:\n${b}`, 'x')
const readerOf = (s: Net) => accountReader({ fetchImpl: s.f as never, lookup: LOOKUP })
const wallDeps = (s: Net, more: Partial<WallDeps> = {}) => {
  const said: string[] = []
  return { said, deps: { fetch: s.f as typeof fetch, reader: readerOf(s), lookup: LOOKUP, today: '2026-12-23', names: () => (t: string | undefined) => !NAMES.test(t ?? ''), say: (x: string) => said.push(x), ...more } as WallDeps }
}
const withPictures = (s: Net) => picturesOf(readerOf(s), { fetch: s.f as typeof fetch })
const built = async (s: Net, config: ReturnType<typeof file>, more: Partial<WallDeps> = {}) => {
  const { deps, said } = wallDeps(s, { picture: withPictures(s).picture!, ...more })
  const model = await buildWall('/nowhere', config, deps)
  return { model, b: model.boards[0], said }
}
const byName = (shown: BooksShown) => ([shown.title, shown.byline, ...shown.authors].some(t => NAMES.test(t)) ? 'named' as const : null)
const direct = (s: Net, more: Record<string, unknown> = {}) => ({ reader: readerOf(s), guard: { fetch: s.f as typeof fetch, lookup: LOOKUP }, cache: new Map(), picture: withPictures(s).picture!, ...more })
const SPEC = { limit: 20 }

describe('the file: a books board reads the portal\'s own account, how many books, and which statuses', () => {
  it('reads its limit, twenty where it gives none, and its statuses where it gives them', () => {
    expect(file().boards[0]).toEqual({ kind: 'books', source: { books: { limit: 20 } } })
    expect(file('{ limit: 1 }').boards[0]!.source).toEqual({ books: { limit: 1 } })
    expect(file('{ limit: 50, status: [finished, reading, wantToRead] }').boards[0]!.source).toEqual({ books: { limit: 50, status: ['finished', 'reading', 'wantToRead'] } })
    expect(file('{ status: [reading] }').boards[0]!.source).toEqual({ books: { limit: 20, status: ['reading'] } })
  })
  it('draws as cards, and is headed Reading where its file gives no heading', () => {
    expect(VARIANTS_OF.books).toEqual(['cards'])
    expect(WORDS.en.headings.books).toBe('Reading')
  })
  it.each([
    ['a limit of nought', '{ limit: 0 }', /from 1 to 50/],
    ['a limit past fifty', '{ limit: 51 }', /from 1 to 50/],
    ['a limit not whole', '{ limit: 2.5 }', /from 1 to 50/],
    ['an empty status list', '{ status: [] }', /status/],
    ['abandoned in the status list', '{ status: [abandoned] }', /abandoned/],
    ['a status it does not know', '{ status: [owned] }', /finished, reading or wantToRead/],
    ['a status twice', '{ status: [reading, reading] }', /twice/],
    ['a status that is not a list', '{ status: reading }', /status/],
    ['an account named in it', `{ did: "${GROUP}" }`, /unknown key "did"/],
    ['an unknown key', '{ shelf: mine }', /unknown key "shelf"/],
  ])('refuses %s', (_what, books, why) => { expect(() => file(books)).toThrow(why) })
  it('refuses a file whose about is not an account\'s DID: the board reads only the portal\'s own account', () => {
    expect(() => file('{}', 'organization/reading-circle')).toThrow(/books reads only the portal's own account/)
    expect(() => parseWallConfig(`portal: 2\nstarter: group\ntheme: linen\ncopy: { title: T, headline: H. }\nboards:\n${board('{}')}`, 'x')).toThrow(/books reads only the portal's own account/)
  })
  it('a books board is never a members\' board, no other board reads books, and it reads nothing else', () => {
    expect(() => bare('  - kind: books\n    layer: member\n    source: { books: {} }\n')).toThrow(/not a kind a members' board may be/)
    expect(() => bare('  - kind: links\n    source: { books: {} }\n')).toThrow(/links reads .*not books/)
    expect(() => bare('  - kind: books\n    source: { list: [{ title: A }] }\n')).toThrow(/books reads books, not list/)
  })
  it('an account board may not name buzz.bookhive.book as its collection: it is read by its own board only (a guard)', () => {
    expect(() => bare(`  - kind: notes\n    source: { account: { did: "${GROUP}", collection: ${BK}, limit: 5 } }\n`)).toThrow(/own board only/)
  })
})

describe('the authors: one tab-separated string, drawn as "A, B and C"', () => {
  it.each([
    [['Ivo Inventa'], 'Ivo Inventa'],
    [['Ivo Inventa', 'Mara Fictiva'], 'Ivo Inventa and Mara Fictiva'],
    [['Ivo Inventa', 'Mara Fictiva', 'Tomo Madeup'], 'Ivo Inventa, Mara Fictiva and Tomo Madeup'],
    [['A', 'B', 'C', 'D'], 'A, B, C and D'],
  ])('%j → %s', (authors, out) => { expect(authorsSaid(authors)).toBe(out) })
})

/** The circle's shelf: books whose keys run in another order than their createdAt, of every status, one of them with
 *  a cover, with what a page never reads. */
function circle() {
  const w = new World()
  const old = w.book({ title: 'The Salt Orchard', authors: 'Ivo Inventa', hiveId: 'bk_saltorchard', status: 'finished', createdAt: '2026-10-01T00:00:00Z', keyAt: '2026-12-20T00:00:00Z' })
  const newest = w.book({ title: 'Lanterns Under Ice', authors: 'Mara Fictiva\tTomo Madeup\tUla Notreal', hiveId: 'bk_lanterns', status: 'reading', createdAt: '2026-12-15T00:00:00Z', keyAt: '2026-11-01T00:00:00Z', cover: true })
  const middle = w.book({ title: 'A Map of Quiet Rivers', authors: 'Ivo Inventa\tMara Fictiva', hiveId: 'bk_quietrivers', status: 'wantToRead', createdAt: '2026-11-20T00:00:00Z', keyAt: '2026-11-20T00:00:00Z' })
  const plain = w.book({ title: 'Seven Borrowed Winters', authors: 'Ula Notreal', hiveId: 'bk_winters', createdAt: '2026-09-01T00:00:00Z' })
  return { w, old, newest, middle, plain }
}

describe('the read: the portal\'s own account, the newest by createdAt first, up to the limit', () => {
  it('a card is the title, the authors, the status as one word, the cover and the link to the book', async () => {
    const { w, newest } = circle(), s = w.standIn()
    const { b } = await built(s, file())
    expect(b!.kind).toBe('books'); expect(b!.heading).toBe('Reading'); expect(b!.variant).toBe('cards')
    expect(b!.items).toEqual([
      { title: 'Lanterns Under Ice', text: 'Mara Fictiva, Tomo Madeup and Ula Notreal', meta: 'Reading', href: hive('bk_lanterns'), preview: `previews/${sha(newest.bytes!)}.png` },
      { title: 'A Map of Quiet Rivers', text: 'Ivo Inventa and Mara Fictiva', meta: 'To read', href: hive('bk_quietrivers') },
      { title: 'The Salt Orchard', text: 'Ivo Inventa', meta: 'Read', href: hive('bk_saltorchard') },
      { title: 'Seven Borrowed Winters', text: 'Ula Notreal', href: hive('bk_winters') },
    ])
  })

  it('up to its limit: the newest by createdAt, whatever their keys say', async () => {
    const { w } = circle(), s = w.standIn()
    const { b } = await built(s, file('{ limit: 2 }'))
    expect(b!.items.map(i => i.title)).toEqual(['Lanterns Under Ice', 'A Map of Quiet Rivers'])
  })

  it('reads only the portal\'s own account: one collection, its pages at most 100 records', async () => {
    const { w } = circle()
    w.book({ did: OTHER, title: 'Somebody Else\'s Book', createdAt: '2026-12-22T00:00:00Z' })
    const s = w.standIn(), { b } = await built(s, file())
    expect(b!.items.map(i => i.title)).not.toContain('Somebody Else\'s Book')
    expect(s.asked.some(a => a.includes(OTHER) || a.includes(encodeURIComponent(OTHER)))).toBe(false)
    expect(s.lists().length).toBeGreaterThan(0)
    for (const l of s.lists()) {
      const q = new URL(l).searchParams
      expect([q.get('repo'), q.get('collection')]).toEqual([GROUP, BK])
      expect(Number(q.get('limit'))).toBeGreaterThanOrEqual(1); expect(Number(q.get('limit'))).toBeLessThanOrEqual(100)
    }
    expect(new Set(s.asked.map(a => new URL(a).host))).toEqual(new Set(['plc.directory', 'pds.books.example']))
  })

  it('the statuses the file lists, and only those; a status written as Bookhive\'s token reads as its word', async () => {
    const { w } = circle()
    w.book({ title: 'Ink and Tidewater', hiveId: 'bk_ink', status: 'buzz.bookhive.defs#finished', createdAt: '2026-08-01T00:00:00Z' })
    const s = w.standIn(), { b, said } = await built(s, file('{ status: [finished] }'))
    expect(b!.items.map(i => [i.title, i.meta])).toEqual([['The Salt Orchard', 'Read'], ['Ink and Tidewater', 'Read']])
    expect(said).toContain('board 1: 3 books are left out: their status is not one the board draws')
  })

  it('lenient: a record with fields its type does not declare is drawn; one with no title, authors or id is left out, counted', async () => {
    const w = new World()
    w.book({ title: 'Lanterns Under Ice', extra: { shelfColour: 'teal', $unknown: { a: 1 } } })
    w.book({ title: null }); w.book({ authors: null }); w.book({ hiveId: null }); w.book({ authors: '\t \t' }); w.book({ title: '   ' }); w.book({ title: 42 })
    const s = w.standIn(), { b, said } = await built(s, file())
    expect(b!.items.map(i => i.title)).toEqual(['Lanterns Under Ice'])
    expect(said).toContain('board 1: 6 books are left out: they have no title, authors or Bookhive id')
  })

  it('a Bookhive id that is not a short safe one: the book is drawn with no link', async () => {
    const w = new World()
    for (const [i, id] of ['../admin', 'a b', 'x?y=1', 'x'.repeat(65), 'bk/winters', 'é'].entries()) w.book({ title: `Book ${i + 1}`, hiveId: id, createdAt: `2026-12-0${i + 1}T00:00:00Z` })
    w.book({ title: 'Book 7', hiveId: `A_b-${'9'.repeat(60)}`, createdAt: '2026-12-08T00:00:00Z' })
    const s = w.standIn(), { b } = await built(s, file())
    expect(b!.items.map(i => [i.title, i.href])).toEqual([['Book 7', hive(`A_b-${'9'.repeat(60)}`)], ...[6, 5, 4, 3, 2, 1].map(n => [`Book ${n}`, undefined])])
  })

  it('an account with more books than a page reads: the newest of those read, and the board says so', async () => {
    const w = new World()
    for (let i = 0; i < 1001; i++) w.book({ title: `Volume ${i}`, createdAt: '2026-06-01T00:00:00Z' })
    const s = w.standIn(), { b } = await built(s, file('{ limit: 3 }'))
    expect(b!.items.length).toBe(3)
    expect(b!.partial).toBe(WORDS.en.booksNewestOfRead(1000))
  })
})

describe('left out, counted by why, never named', () => {
  it('abandoned always; a self-label; a name on the list in the title or the authors; an amount in either', async () => {
    const w = new World()
    w.book({ title: 'Given Up On', status: 'abandoned' })
    w.book({ title: 'Given Up Too', status: 'buzz.bookhive.defs#abandoned' })
    w.book({ title: 'Graphic', extra: { labels: LABELS } })
    w.book({ title: 'Letters to Listed Person' })
    w.book({ title: 'Field Notes', authors: 'Ivo Inventa\tListed Person' })
    w.book({ title: 'Notes from listed-crew.example' })
    w.book({ title: 'How We Raised 20,000 EUR' })
    w.book({ title: 'Ledger Days', authors: 'Ivo Inventa\tEUR 20,000' })
    w.book({ title: 'Kept On The Shelf', createdAt: '2026-11-01T00:00:00Z' })
    const s = w.standIn(), { b, said } = await built(s, file())
    expect(b!.items.map(i => i.title)).toEqual(['Kept On The Shelf'])
    expect(said).toEqual(expect.arrayContaining([
      'board 1: 2 books are left out: they are marked abandoned',
      'board 1: 1 book is left out: it carries a self-label',
      'board 1: 3 books are left out: the name check refused their words',
      'board 1: 2 books are left out: their title or authors state an amount of money',
    ]))
    for (const never of ['Listed Person', 'listed-crew', '20,000', 'Given Up', 'Graphic', 'Letters to', 'Ledger']) expect(said.join('\n'), never).not.toContain(never)
  })
  it('abandoned is left out with no status list too, and a status list never brings it back', async () => {
    const w = new World()
    w.book({ title: 'Given Up On', status: 'abandoned' }); w.book({ title: 'Reading Now', status: 'reading' })
    const got = await readBooks(GROUP, { limit: 20, status: ['reading', 'finished', 'wantToRead'] }, direct(w.standIn()) as never, byName)
    expect(got.books.map(x => x.title)).toEqual(['Reading Now'])
    expect(got.left).toMatchObject({ abandoned: 1, status: 0 })
  })
  it('a book left out is never drawn, and its cover is never asked for', async () => {
    const w = new World(), named = w.book({ title: 'Letters to Listed Person', cover: true }), quit = w.book({ title: 'Given Up', status: 'abandoned', cover: true })
    const kept = w.book({ title: 'Lanterns Under Ice', cover: true })
    const s = w.standIn()
    await built(s, file())
    expect(s.blobsAsked()).toEqual([`${GROUP} ${kept.cid}`])
    expect(s.blobsAsked()).not.toContain(`${GROUP} ${named.cid}`); expect(s.blobsAsked()).not.toContain(`${GROUP} ${quit.cid}`)
  })
  it('the sentences: counts and reasons, never a word of a book', () => {
    const left = { incomplete: 1, labelled: 2, abandoned: 1, status: 2, named: 1, amount: 1 }, covers = { unkept: 1, noPictures: 2, stop: 1, late: 3 }
    expect(booksLeftOutSaid(left, covers)).toEqual([
      '1 book is left out: it has no title, authors or Bookhive id',
      '2 books are left out: they carry a self-label',
      '1 book is left out: it is marked abandoned',
      '2 books are left out: their status is not one the board draws',
      '1 book is left out: the name check refused its words',
      '1 book is left out: its title or authors state an amount of money',
      '1 cover is not drawn: it could not be read, is too big, cannot be cleaned, or is not a png or jpeg',
      '2 covers are not drawn: this build carries no pictures',
      '1 cover is not drawn: the page\'s pictures reached 24 MB',
      '3 covers are not drawn: the board\'s time to read ran out',
    ])
  })
})

describe('never read into the page: stars, review, owned, startedAt, finishedAt, bookProgress, identifiers', () => {
  it('none of their values is in the model or on the page, and the reader gives none of them', async () => {
    const w = new World()
    w.book({ title: 'Lanterns Under Ice', status: 'finished', cover: true, extra: {
      stars: 7, review: 'A distinctive review of zqx', owned: true, startedAt: '2026-03-04T05:06:07Z', finishedAt: '2026-04-05T06:07:08Z',
      bookProgress: { percent: 37, currentPage: 4242, updatedAt: '2026-05-06T07:08:09Z' }, identifiers: { isbn13: '9790000000017', goodreadsId: 'gr-zqx-1' },
      hiveBookUri: 'at://did:plc:hivehivehivehivehivehive/buzz.bookhive.hiveBook/zqxzqx' } })
    const s = w.standIn(), { model } = await built(s, file())
    const out = JSON.stringify(model) + drawWall(model)
    for (const never of ['distinctive review', 'zqx', '2026-03-04', '2026-04-05', '2026-05-06', '4242', '9790000000017']) expect(out, never).not.toContain(never)
    const board = JSON.stringify(model.boards)
    for (const never of ['stars', 'owned', 'startedAt', 'finishedAt', 'bookProgress', 'identifiers', 'hiveBook']) expect(board, never).not.toContain(never)
    const got = await readBooks(GROUP, SPEC, direct(w.standIn()) as never, byName)
    expect(Object.keys(got.books[0]!).sort()).toEqual(['authors', 'cover', 'href', 'status', 'title', 'uri'])
  })
})

describe('the cover: getBlob from the account\'s own server, through the picture cleaner, at most 1 MB', () => {
  it('read by getBlob from the account\'s own server only, and carried as the page\'s own file', async () => {
    const { w, newest } = circle(), s = w.standIn()
    await built(s, file())
    expect(s.blobsAsked()).toEqual([`${GROUP} ${newest.cid}`])
    for (const a of s.asked.filter(x => x.includes('getBlob'))) expect(new URL(a).origin + new URL(a).pathname).toBe(`${PDS}/xrpc/com.atproto.sync.getBlob`)
    expect(COVER_BYTES_MAX).toBe(MiB)
  })
  it('one that is not a png or jpeg, is larger than 1 MB, is not what its record says, or cannot be cleaned: not drawn, counted, the book kept', async () => {
    const w = new World()
    const svg = w.book({ title: 'Svg', cover: { mimeType: 'image/svg+xml', bytes: new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>') }, createdAt: '2026-12-06T00:00:00Z' })
    const webp = w.book({ title: 'Webp', cover: { mimeType: 'image/webp' }, createdAt: '2026-12-05T00:00:00Z' })
    const huge = w.book({ title: 'Huge', cover: { size: MiB + 1 }, createdAt: '2026-12-04T00:00:00Z' })
    w.book({ title: 'Said jpeg', cover: { mimeType: 'image/jpeg', type: 'image/png' }, createdAt: '2026-12-03T00:00:00Z' })
    w.book({ title: 'Junk', cover: { bytes: new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]) }, createdAt: '2026-12-02T00:00:00Z' })
    w.book({ title: 'Longer than said', cover: { size: 9 }, createdAt: '2026-12-01T00:00:00Z' })
    const fine = w.book({ title: 'Fine', cover: true, createdAt: '2026-11-30T00:00:00Z' })
    const s = w.standIn(), { b, said } = await built(s, file())
    expect(b!.items.map(i => [i.title, i.preview])).toEqual([['Svg', undefined], ['Webp', undefined], ['Huge', undefined], ['Said jpeg', undefined], ['Junk', undefined], ['Longer than said', undefined], ['Fine', `previews/${sha(fine.bytes!)}.png`]])
    for (const never of [svg, webp, huge]) expect(s.blobsAsked()).not.toContain(`${GROUP} ${never.cid}`)
    expect(said).toContain('board 1: 6 covers are not drawn: they could not be read, are too big, cannot be cleaned, or are not a png or jpeg')
    expect(drawWall((await built(s, file())).model)).not.toMatch(/\.svg|svg\+xml|\.webp/)
  })
  it('a JPEG cover with GPS tags in its EXIF comes out cleaned, named by the cleaned bytes\' hash', async () => {
    const bb = (...parts: (number[] | Uint8Array | string)[]) => Uint8Array.from(parts.flatMap(p => (typeof p === 'string' ? [...p].map(c => c.charCodeAt(0)) : [...p])))
    const be16 = (n: number) => [n >> 8, n & 255]
    const seg = (marker: number, body: Uint8Array) => bb([0xff, marker], be16(body.length + 2), body)
    const JFIF = seg(0xe0, bb('JFIF\0', [1, 1, 0, 0, 1, 0, 1, 0, 0]))
    const EXIF = seg(0xe1, bb('Exif\0\0', 'MM\0*', [0, 0, 0, 8], 'GPSLatitude 12.3456 N GPSLongitude 65.4321 W'))
    const TABLES = bb(seg(0xdb, bb([0], new Array(64).fill(1))), seg(0xc4, bb([0], new Array(16).fill(0))))
    const FRAME = seg(0xc0, bb([8], be16(1), be16(1), [1, 1, 0x11, 0]))
    const SCAN = seg(0xda, bb([1, 1, 0, 0, 0x3f, 0]))
    const DATA = new Uint8Array(4096).fill(0x12)
    const photo = bb([0xff, 0xd8], JFIF, EXIF, TABLES, FRAME, SCAN, DATA, [0xff, 0xd9])
    const cleaned = bb([0xff, 0xd8], JFIF, TABLES, FRAME, SCAN, DATA, [0xff, 0xd9])
    const w = new World()
    w.book({ title: 'Lanterns Under Ice', cover: { bytes: photo, mimeType: 'image/jpeg' } })
    const s = w.standIn(), pics = withPictures(s), files = new Map<string, Uint8Array>()
    const { b } = await built(s, file(), { picture: pics.picture! })
    pics.write({ write: (path: string, bytes: Uint8Array) => { files.set(path, bytes) } } as never)
    const path = `previews/${sha(cleaned)}.jpg`
    expect(b!.items[0]!.preview).toBe(path)
    const out = files.get(`site/${path}`)!
    expect(Buffer.from(out).equals(Buffer.from(cleaned))).toBe(true)
    for (const never of ['GPS', 'Exif', '12.3456']) expect(Buffer.from(out).includes(Buffer.from(never, 'latin1')), never).toBe(false)
  })
  it('a build that carries no pictures draws no cover, and says so', async () => {
    const { w } = circle(), s = w.standIn(), { deps, said } = wallDeps(s)
    const [b] = (await buildWall('/nowhere', file(), deps)).boards
    expect(b!.items.every(i => i.preview === undefined)).toBe(true)
    expect(s.blobsAsked()).toEqual([])
    expect(said).toContain('board 1: 1 cover is not drawn: this build carries no pictures')
  })
  it('the page\'s pictures stop at 24 MB by what their records say: the rest are drawn with no cover, counted', async () => {
    const w = new World()
    for (let i = 0; i < 25; i++) w.book({ title: `Volume ${i}`, cover: { size: MiB }, createdAt: `2026-11-${String(i + 1).padStart(2, '0')}T00:00:00Z` })
    const s = w.standIn(), { b, said } = await built(s, file('{ limit: 25 }'))
    expect(b!.items.length).toBe(25)
    expect(b!.items.filter(i => i.preview !== undefined).length).toBe(24)
    expect(said).toContain('board 1: 1 cover is not drawn: the page\'s pictures reached 24 MB')
  })
  it('the page draws the cover beside the title, the title leading to the book, the authors and the status as plain text', async () => {
    const { w, newest } = circle(), s = w.standIn()
    const html = drawWall((await built(s, file())).model)
    expect(html).toMatch(new RegExp(`<img[^>]*src="previews/${sha(newest.bytes!)}\\.png"[^>]*>`))
    expect(html).toContain(`href="${hive('bk_lanterns')}"`)
    expect(html).toContain('Mara Fictiva, Tomo Madeup and Ula Notreal')
    expect(html).toContain('To read')
  })
})

/** Rule 1 of the night's reviews: every check reads the whole text, as written and as a browser draws it, before any cut. */
describe('the checks read the whole title and authors before the cut, as written and as drawn', () => {
  it('a listed name across the title\'s cut: the book is left out, counted, and no part of it appears', async () => {
    const w = new World()
    w.book({ title: `${'a'.repeat(TITLE_MAX - 6)} Listed Person` })
    const got = await readBooks(GROUP, SPEC, direct(w.standIn()) as never, byName)
    expect(got.books).toEqual([]); expect(got.left.named).toBe(1)
    expect(JSON.stringify(got)).not.toMatch(/Lis/)
  })
  it('a listed name across the cut, through a build: nothing of it is on the page', async () => {
    const w = new World()
    w.book({ title: `${'a'.repeat(TITLE_MAX - 6)} Listed Person` }); w.book({ title: 'Kept On The Shelf', createdAt: '2026-11-01T00:00:00Z' })
    const s = w.standIn(), { model, said } = await built(s, file())
    expect(model.boards[0]!.items.map(i => i.title)).toEqual(['Kept On The Shelf'])
    expect(JSON.stringify(model) + drawWall(model)).not.toMatch(/Lis|aaaaaaaaaa/)
    expect(said).toContain('board 1: 1 book is left out: the name check refused its words')
  })
  it('a title past the cut that passes is drawn cut, after the check read it whole', async () => {
    const w = new World(), long = 'b'.repeat(150), authors = Array.from({ length: 40 }, (_, i) => `Author ${letters(i)}`).join('\t')
    w.book({ title: long, authors })
    const seen: BooksShown[] = []
    const got = await readBooks(GROUP, SPEC, direct(w.standIn()) as never, shown => { seen.push(shown); return null })
    expect(seen.some(x => x.title === long && x.authors.length === 40)).toBe(true)
    const t = got.books[0]!.title
    expect([...t].length).toBe(TITLE_MAX); expect(t.endsWith('…')).toBe(true)
  })
  const oneSpace = () => (t: string | undefined) => !/Listed Person/.test(t ?? '')
  const acrossGaps = () => (t: string | undefined) => !/Listed Person/.test((t ?? '').replace(/[^\p{L}\p{N}]+/gu, ' '))
  it('a listed name over a line break in an author: the book is left out, counted', async () => {
    const w = new World()
    w.book({ title: 'Field Notes', authors: 'Ivo Inventa\tListed\nPerson' }); w.book({ title: 'Kept On The Shelf', createdAt: '2026-11-01T00:00:00Z' })
    const s = w.standIn(), { b, said } = await built(s, file(), { names: oneSpace })
    expect(b!.items.map(i => i.title)).toEqual(['Kept On The Shelf'])
    expect(said).toContain('board 1: 1 book is left out: the name check refused its words')
  })
  it('a listed name split by a turning mark in the title: the book is left out, counted (the text as written read too)', async () => {
    const w = new World()
    w.book({ title: 'Letters to Listed\u202ePerson' }); w.book({ title: 'Kept On The Shelf', createdAt: '2026-11-01T00:00:00Z' })
    const s = w.standIn(), { b, said } = await built(s, file(), { names: acrossGaps })
    expect(b!.items.map(i => i.title)).toEqual(['Kept On The Shelf'])
    expect(said).toContain('board 1: 1 book is left out: the name check refused its words')
  })
  it('an amount spaced over line breaks in the title, and in the authors: left out, counted', async () => {
    const w = new World()
    w.book({ title: 'We raised EUR\n\n20,000' }); w.book({ title: 'Ledger Days', authors: 'Ivo Inventa\tEUR\n\n20,000' }); w.book({ title: 'Kept On The Shelf', createdAt: '2026-11-01T00:00:00Z' })
    const s = w.standIn(), { b, said } = await built(s, file(), { names: oneSpace })
    expect(b!.items.map(i => i.title)).toEqual(['Kept On The Shelf'])
    expect(said).toContain('board 1: 2 books are left out: their title or authors state an amount of money')
  })
})

describe('the names list, and the show rule', () => {
  it('a build given no names list is refused before anything is read', async () => {
    const { w } = circle(), s = w.standIn(), { deps } = wallDeps(s, { names: undefined })
    await expect(buildWall('/nowhere', file(), deps)).rejects.toThrow(/no names list/)
    expect(s.asked).toEqual([])
  })
  it('a members\' portal reads it as a public board', async () => {
    const { w } = circle(), s = w.standIn()
    const config = parseWallConfig(head().replace('theme: linen\n', 'theme: linen\naudience: members\n') + board('{}'), 'x')
    const [b] = (await built(s, config, { audience: 'members' } as Partial<WallDeps>)).model.boards
    expect(b!.items.length).toBe(4)
  })
  it('the show rule is asked for buzz.bookhive.book before it is read: without it, nothing is read', async () => {
    const { w } = circle(), s = w.standIn(), said: string[] = []
    const got = await readBooks(GROUP, SPEC, direct(s, { mayDraw: (c: string) => c !== BK, say: (x: string) => said.push(x) }) as never, byName)
    expect(got.books).toEqual([]); expect(s.asked).toEqual([])
    expect(said.join('\n')).toContain('the show rule lists no buzz.bookhive.book: nothing is read')
  })
})

/** Rule 2: the board's reads share one hard minute; each read, the cover's getBlob too, gets only what is left of it. */
describe('the board\'s minute is a hard stop', () => {
  it('a server that never answers the list: the board ends within a second of its time, and says why', async () => {
    const { w } = circle(), s = w.standIn(u => u.pathname.endsWith('listRecords')), said: string[] = [], began = Date.now()
    const got = await readBooks(GROUP, SPEC, direct(s, { budgetMs: 300, say: (x: string) => said.push(x) }) as never, byName)
    expect(Date.now() - began).toBeLessThan(1300)
    expect(got.books).toEqual([])
    expect(said.join('\n')).toMatch(/nothing is read: the board's time to read ran out/)
  }, 10_000)
  it('a server that never answers a cover: the board ends within a second of its time, the books drawn with no cover, counted', async () => {
    const w = new World()
    for (let i = 0; i < 3; i++) w.book({ title: `Volume ${i}`, cover: true, createdAt: `2026-11-0${i + 1}T00:00:00Z` })
    const s = w.standIn(u => u.pathname.endsWith('getBlob')), began = Date.now()
    const got = await readBooks(GROUP, SPEC, direct(s, { budgetMs: 300, picture: withPictures(s).picture! }) as never, byName)
    expect(Date.now() - began).toBeLessThan(1300)
    expect(got.books.map(x => [x.title, x.cover])).toEqual([['Volume 2', undefined], ['Volume 1', undefined], ['Volume 0', undefined]])
    expect(got.covers.late).toBe(3)
  }, 10_000)
  it('past it, nothing more is read: no cover is asked for, and those left are counted', async () => {
    const w = new World()
    w.profile(GROUP, { displayName: 'Reading circle' })
    for (let i = 0; i < 3; i++) w.book({ title: `Volume ${i}`, cover: true, createdAt: `2026-11-0${i + 1}T00:00:00Z` })
    const s = w.standIn()
    let t = 0
    const ticking = { ...s, f: ((i: string | URL | Request, init?: RequestInit) => { t += 400; return s.f(i, init) }) as typeof s.f }
    const got = await readBooks(GROUP, SPEC, direct(ticking, { budgetMs: 1000, clock: () => t, picture: withPictures(ticking).picture! }) as never, byName)
    expect(got.books.length).toBe(3)
    expect(s.blobsAsked()).toEqual([])
    expect(got.covers.late).toBe(3)
    expect(booksLeftOutSaid(got.left, got.covers).join('\n')).toContain('3 covers are not drawn: the board\'s time to read ran out')
  })
})

/** Rule 3: the profile check, the one module every board uses. */
describe('the profile of the portal\'s own account, asked first', () => {
  const HIDDEN = { displayName: 'Reading circle', labels: { $type: 'com.atproto.label.defs#selfLabels', values: [{ val: '!no-unauthenticated' }] } }
  const url = (i: string | URL | Request) => new URL(typeof i === 'string' ? i : i instanceof URL ? i.href : i.url)
  const isProfileRead = (u: URL) => u.pathname === '/xrpc/com.atproto.repo.getRecord' && u.searchParams.get('collection') === PROFILE
  const answering = (s: Net, answer: (u: URL) => Response | undefined): Net => ({ ...s, f: (async (i: string | URL | Request, init?: RequestInit) => { const r = answer(url(i)); if (!r) return s.f(i, init); s.asked.push(url(i).href); return r }) as typeof s.f })
  it('a profile carrying !no-unauthenticated: nothing drawn, said; nothing of the account read past it', async () => {
    const { w } = circle(); w.profile(GROUP, HIDDEN)
    const s = w.standIn(), { b, said } = await built(s, file())
    expect(b).toBeUndefined()
    expect(said).toContain('board 1: nothing is read: the account\'s profile asks not to be shown to people who are not signed in')
    expect(s.lists()).toEqual([]); expect(s.blobsAsked()).toEqual([])
  })
  it.each([
    ['a profile read that fails (502)', false, (u: URL) => isProfileRead(u) ? new Response('down', { status: 502 }) : undefined],
    ['a 400 whose describeRepo lists the profile collection', true, (u: URL) => isProfileRead(u) ? Response.json({ error: 'InvalidRequest' }, { status: 400 }) : undefined],
    // p7D, "THE LEFTOVERS RULED" (i): the shared profile guard fails closed
    ['a profile answer whose value is not an object', false, (u: URL) => isProfileRead(u) ? Response.json({ uri: `at://${GROUP}/${PROFILE}/self`, cid: 'bafyreistandin', value: ['Reading circle'] }) : undefined],
    ['a profile answer whose uri is another record', false, (u: URL) => isProfileRead(u) ? Response.json({ uri: `at://${GROUP}/${PROFILE}/other`, cid: 'bafyreistandin', value: { $type: PROFILE } }) : undefined],
  ])('%s: nothing drawn, said', async (_what, holdsOne, answer) => {
    const { w } = circle()
    if (holdsOne) w.profile(GROUP, { displayName: 'Reading circle' })
    const s = answering(w.standIn(), answer), { b, said } = await built(s, file())
    expect(b).toBeUndefined()
    expect(said).toContain('board 1: nothing is read: the account\'s profile could not be read')
    expect(s.lists()).toEqual([])
  })
  it('guard: no profile at all (RecordNotFound, and describeRepo lists no profile): its books are drawn', async () => {
    const { w } = circle(), s = w.standIn(), { b } = await built(s, file())
    expect(b!.items.length).toBe(4)
  })
  it('guard: a profile with no such label: its books are drawn', async () => {
    const { w } = circle(); w.profile(GROUP, { displayName: 'Reading circle', labels: { $type: 'com.atproto.label.defs#selfLabels', values: [] } })
    const s = w.standIn(), { b } = await built(s, file())
    expect(b!.items.length).toBe(4)
  })
})

/** p7D, "PHOTOS' SIX AND BOOKS' TWENTY-ONE" (23 Dec 2026): 'late' on the profile check is nothing of the account drawn, said
 *  as late in the one wording of the shared module. Books said it so already; pinned here. */
describe('a profile check the board\'s minute ran out on: nothing drawn, said as late', () => {
  it('said as the board\'s time to read ran out; nothing of the account read past it', async () => {
    const { w } = circle(), said: string[] = []
    const s = w.standIn(u => u.pathname.endsWith('getRecord') && u.searchParams.get('collection') === PROFILE)
    const got = await readBooks(GROUP, SPEC, direct(s, { budgetMs: 300, say: (x: string) => said.push(x) }) as never, byName)
    expect(got.books).toEqual([])
    expect(said).toEqual(['nothing is read: the board\'s time to read ran out'])
    expect(s.lists()).toEqual([]); expect(s.blobsAsked()).toEqual([])
  }, 10_000)
})

/** p7D, "PHOTOS' SIX AND BOOKS' TWENTY-ONE" (23 Dec 2026): a createdAt in the future is undated: it sorts after the dated
 *  books, as a missing one does, so a forged date cannot pin a book first. The future is read by a wall clock a test can
 *  set (`now`), never by the board's minute's clock, which may be a fake one that only counts. */
describe('a createdAt in the future is undated', () => {
  const NOW = Date.parse('2026-12-23T12:00:00Z')
  const shelf = () => {
    const w = new World()
    w.book({ title: 'Forged Tomorrow', hiveId: 'bk_forged', createdAt: '2031-01-01T00:00:00Z', keyAt: '2026-12-22T00:00:00Z' })
    w.book({ title: 'Dated Older', hiveId: 'bk_older', createdAt: '2026-10-01T00:00:00Z' })
    w.book({ title: 'Dated Newer', hiveId: 'bk_newer', createdAt: '2026-12-20T00:00:00Z' })
    w.book({ title: 'No Date', hiveId: 'bk_nodate', createdAt: 'not a date', keyAt: '2026-12-21T00:00:00Z' })
    return w
  }
  const DATED_FIRST = ['Dated Newer', 'Dated Older', 'Forged Tomorrow', 'No Date']
  it('a forged date to come cannot pin a book first: it goes after the dated ones, with the undated, by key', async () => {
    const got = await readBooks(GROUP, SPEC, direct(shelf().standIn(), { now: () => NOW }) as never, byName)
    expect(got.books.map(b => b.title)).toEqual(DATED_FIRST)
  })
  it('the future is read by the wall clock it is handed, not by the minute\'s clock', async () => {
    const got = await readBooks(GROUP, SPEC, direct(shelf().standIn(), { now: () => NOW, clock: () => 0 }) as never, byName)
    expect(got.books.map(b => b.title)).toEqual(DATED_FIRST)
  })
  it('handed none, the wall clock is the machine\'s own', async () => {
    const w = new World()
    w.book({ title: 'Far Ahead', hiveId: 'bk_ahead', createdAt: '2999-01-01T00:00:00Z', keyAt: '2026-12-22T00:00:00Z' })
    w.book({ title: 'Last Autumn', hiveId: 'bk_autumn', createdAt: '2025-10-01T00:00:00Z' })
    const got = await readBooks(GROUP, SPEC, direct(w.standIn()) as never, byName)
    expect(got.books.map(b => b.title)).toEqual(['Last Autumn', 'Far Ahead'])
  })
  it('in a build, the future is past the build\'s own day, as on every board that reads a date', async () => {
    const w = new World()
    w.book({ title: 'After The Build', hiveId: 'bk_after', createdAt: '2026-11-15T00:00:00Z', keyAt: '2026-11-15T00:00:00Z' })
    w.book({ title: 'Before The Build', hiveId: 'bk_before', createdAt: '2026-10-15T00:00:00Z', keyAt: '2026-10-01T00:00:00Z' })
    const { b } = await built(w.standIn(), file(), { today: '2026-11-01' })
    expect(b!.items.map(i => i.title)).toEqual(['Before The Build', 'After The Build'])
  })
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
describe('N6: a minute that ends in the middle of a listing (Books)', () => {
  it.each([59_700, 60_001])('at %i ms: the board\'s line says the time ran out, not that the account holds more', async at => {
    const w = new World()
    for (let i = 0; i < 150; i++) w.book({ title: `Volume ${i}`, createdAt: '2026-06-01T00:00:00Z' })
    const { s, restore } = minuteEndsMidListing(w.standIn(), at)
    try {
      const { b, said } = await built(s, file('{ limit: 3 }'))
      expect(b!.partial).toMatch(/time to read ran out/)
      expect(b!.partial).not.toMatch(/holds more/)
      expect(said.join('\n')).not.toMatch(/holds more/)
    } finally { restore() }
  }, 15_000)
})
