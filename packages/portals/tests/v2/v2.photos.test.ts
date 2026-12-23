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
import { ALT_MAX, DESCRIPTION_MAX, PAGE_PICTURES_MAX, PHOTO_BYTES_MAX, TITLE_MAX, photosLeftOutSaid, readPhotos, type PhotosShown } from '../../src/sources/photos.ts'
import { tinyPng } from './tinyPng.ts'

/** Portals 0.4.9, the Photos board (docs/temp/2026-12-23-boards/DESIGN-news-photos-shelf.md, "## Photos", and RULING.md's
 *  row, as p7D ruled them, 23 Dec 2026): galleries a group made on Grain (`social.grain.gallery`, `.photo`,
 *  `.gallery.item`), named one by one in its file by their at:// addresses, one to six, each with up to `perGallery` photos
 *  (1 to 24, twelve by default). Joined on the gallery's own account: its items, kept where they name the gallery and a
 *  photo on that same account, in order by position and then by when they were made. Pictures by getBlob from the
 *  account's own server only, never Grain's CDN, carried into the build as the page's own files; never svg; the page's
 *  photos stop at 24 MB, the rest left out and counted. A photo without alt is drawn with its gallery's title as its alt.
 *  Never a gallery's `location` or `address`, never an exif or story record. The names check and the amount rule read
 *  the whole words before any cut; the board's minute is a hard stop.
 *  Every account, host, title and name here is invented; nothing is contacted but the stand-in server below. */
const plc = (s: string, pad: string) => `did:plc:${s.padEnd(24, pad)}`
const GROUP = plc('tidepoolgroup', 'a'), SHORE = plc('shorewalkers', 'b'), OTHER = plc('someoneelse', 'd')
const PDS = 'https://pds.photos.example'
const G = 'social.grain.gallery', PH = 'social.grain.photo', IT = 'social.grain.gallery.item'
const EXIF = 'social.grain.photo.exif', STORY = 'social.grain.story', PROFILE = 'app.bsky.actor.profile'
const MiB = 1024 * 1024
const grain = (did: string, rkey: string) => `https://grain.social/profile/${did}/gallery/${rkey}`
const rkeyOf = (uri: string) => uri.slice(uri.lastIndexOf('/') + 1)
const sha = (b: Uint8Array) => createHash('sha256').update(b).digest('hex')
const letters = (i: number) => [...String(i)].map(d => 'abcdefghij'[Number(d)]).join('')
const NAMES = /Listed Person|listed-crew\.example/
const LOOKUP = async () => ['93.184.216.34']

type Rec = { rkey: string; value: Record<string, unknown> }
interface Account { records: Record<string, Rec[]>; blobs: Record<string, { bytes: Uint8Array; type: string }> }

/** The stand-in network, built up record by record: DID documents, one PDS for every account (getRecord, listRecords
 *  newest first by key, getBlob). `asked`: every address read, in order. */
class World {
  accounts: Record<string, Account> = {}
  /** A handle an account goes by, named both ways: its DID document names it, and the handle's own https file names the DID. */
  handles: Record<string, string> = {}
  /** A handle only the account's DID document claims: no file of the handle's names the DID back. */
  claims: Record<string, string> = {}
  private k = 0
  acct(did: string): Account { return this.accounts[did] ??= { records: {}, blobs: {} } }
  put(did: string, coll: string, value: Record<string, unknown>, iso = '2026-12-01T00:00:00Z'): string {
    const rkey = tid(BigInt(Date.parse(iso)) * 1000n, ++this.k)
    ;(this.acct(did).records[coll] ??= []).push({ rkey, value: { $type: coll, ...value } })
    return `at://${did}/${coll}/${rkey}`
  }
  /** The account's profile, rkey self. */
  profile(did: string, value: Record<string, unknown>): void { (this.acct(did).records[PROFILE] ??= []).push({ rkey: 'self', value: { $type: PROFILE, ...value } }) }
  gallery(did: string, title: string, o: Record<string, unknown> = {}): string { return this.put(did, G, { title, createdAt: '2026-12-10T08:00:00Z', ...o }, '2026-12-10T08:00:00Z') }
  /** A photo with its blob on the account: its bytes a png's unless given, its record's size the bytes' unless given. */
  photo(did: string, o: { alt?: string; size?: number; mimeType?: string; bytes?: Uint8Array; type?: string; ratio?: unknown; extra?: Record<string, unknown> } = {}): { uri: string; cid: string; bytes: Uint8Array } {
    const n = ++this.k, cid = `bafkrei${letters(n).padEnd(52, 'q')}`
    const bytes = o.bytes ?? tinyPng(n & 255, (n >> 8) & 255, 7)
    this.acct(did).blobs[cid] = { bytes, type: o.type ?? o.mimeType ?? 'image/png' }
    const uri = this.put(did, PH, { photo: { $type: 'blob', ref: { $link: cid }, mimeType: o.mimeType ?? 'image/png', size: o.size ?? bytes.length }, ...(o.alt !== undefined ? { alt: o.alt } : {}), ...(o.ratio === null ? {} : { aspectRatio: o.ratio ?? { width: 4, height: 3 } }), createdAt: '2026-12-01T00:00:00Z', ...o.extra })
    return { uri, cid, bytes }
  }
  item(did: string, gallery: string, item: string, position?: number, createdAt = '2026-12-01T00:00:00Z'): string {
    return this.put(did, IT, { gallery, item, ...(position !== undefined ? { position } : {}), createdAt })
  }
  /** A gallery with `n` photos in order, each with alt text, of `size` bytes by its record. */
  filled(did: string, title: string, n: number, size?: number): string {
    const g = this.gallery(did, title)
    for (let i = 0; i < n; i++) this.item(did, g, this.photo(did, { alt: `${title}, photo ${i + 1}`, ...(size !== undefined ? { size } : {}) }).uri, i)
    return g
  }
  standIn(slow?: (u: URL) => boolean) {
    const asked: string[] = []
    const json = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status, headers: { 'content-type': 'application/json' } })
    const answer = async (u: URL): Promise<Response> => {
      if (u.hostname === 'plc.directory') {
        const did = decodeURIComponent(u.pathname.slice(1))
        if (!this.accounts[did]) return json({ message: 'DID not registered' }, 404)
        return json({ id: did, alsoKnownAs: [this.handles[did], this.claims[did]].filter(h => h !== undefined).map(h => `at://${h}`), service: [{ id: '#atproto_pds', type: 'AtprotoPersonalDataServer', serviceEndpoint: PDS }] })
      }
      if (u.pathname === '/.well-known/atproto-did') {
        const hit = Object.entries(this.handles).find(([, h]) => h === u.hostname)
        return hit ? new Response(hit[0], { status: 200, headers: { 'content-type': 'text/plain' } }) : new Response('not here', { status: 404 })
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
      // the account described, as the News and Writing stand-ins answer it (M1 asks it after a 400 on the profile)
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
    const records = (coll: string) => asked.filter(a => a.includes('com.atproto.repo.getRecord') && new URL(a).searchParams.get('collection') === coll)
    return { f, asked, blobsAsked, lists, records }
  }
}
type Net = ReturnType<World['standIn']>

const head = (top = '') => `portal: 2\nstarter: group\nabout: "${GROUP}"\ntheme: linen\n${top}copy: { title: Tide pools, headline: What the tide pools show. }\nboards:\n`
const board = (photos: string) => `  - kind: photos\n    source: { photos: ${photos} }\n`
const file = (photos: string, top = '') => parseWallConfig(head(top) + board(photos), 'x')
const page = (...photos: string[]) => parseWallConfig(head() + photos.map(board).join(''), 'x')
const bare = (b: string) => parseWallConfig(`portal: 2\nstarter: group\nabout: "${GROUP}"\ntheme: linen\ncopy: { title: T, headline: H. }\nboards:\n${b}`, 'x')
const galleries = (...uris: string[]) => `{ galleries: [${uris.map(u => `"${u}"`).join(', ')}] }`
const readerOf = (s: Net) => accountReader({ fetchImpl: s.f as never, lookup: LOOKUP })
const wallDeps = (s: Net, more: Partial<WallDeps> = {}) => {
  const said: string[] = []
  return { said, deps: { fetch: s.f as typeof fetch, reader: readerOf(s), lookup: LOOKUP, today: '2026-12-23', names: () => (t: string | undefined) => !NAMES.test(t ?? ''), say: (x: string) => said.push(x), ...more } as WallDeps }
}
/** A build that carries pictures, as the static build does. */
const withPictures = (s: Net) => picturesOf(readerOf(s), { fetch: s.f as typeof fetch })
const built = async (s: Net, config: ReturnType<typeof file>, more: Partial<WallDeps> = {}) => {
  const { deps, said } = wallDeps(s, { picture: withPictures(s).picture!, ...more })
  const model = await buildWall('/nowhere', config, deps)
  return { model, b: model.boards[0], said }
}
const byName = (shown: PhotosShown) => ([shown.title, shown.description, ...shown.alts].some(t => t !== undefined && NAMES.test(t)) ? 'named' as const : null)
const direct = (s: Net, more: Record<string, unknown> = {}) => ({ reader: readerOf(s), guard: { fetch: s.f as typeof fetch, lookup: LOOKUP }, cache: new Map(), now: Date.parse('2026-12-23T00:00:00Z'), picture: withPictures(s).picture!, ...more })
const SPEC = (...uris: string[]) => ({ galleries: uris, perGallery: 12 })

const K = tid(BigInt(Date.parse('2026-12-10T08:00:00Z')) * 1000n, 1)
const at = (did: string, coll = G, key = K) => `at://${did}/${coll}/${key}`

describe('the file: a photos board names one to six galleries by their at:// addresses, and how many photos of each', () => {
  it('reads its galleries and perGallery, twelve where it gives none', () => {
    expect(file(galleries(at(GROUP))).boards[0]).toEqual({ kind: 'photos', source: { photos: { galleries: [at(GROUP)], perGallery: 12 } } })
    expect(file(`{ galleries: ["${at(GROUP)}"], perGallery: 24 }`).boards[0]!.source).toEqual({ photos: { galleries: [at(GROUP)], perGallery: 24 } })
    expect(file(`{ galleries: ["${at(GROUP)}"], perGallery: 1 }`).boards[0]!.source).toEqual({ photos: { galleries: [at(GROUP)], perGallery: 1 } })
    const six = Array.from({ length: 6 }, (_, i) => at(GROUP, G, tid(BigInt(Date.parse('2026-12-10T08:00:00Z')) * 1000n, i + 1)))
    expect(file(galleries(...six)).boards[0]!.source).toEqual({ photos: { galleries: six, perGallery: 12 } })
  })
  it('draws as cards, and is headed Photos where its file gives no heading', () => {
    expect(VARIANTS_OF.photos).toEqual(['cards'])
    expect(WORDS.en.headings.photos).toBe('Photos')
  })
  const seven = Array.from({ length: 7 }, (_, i) => at(GROUP, G, tid(BigInt(Date.parse('2026-12-10T08:00:00Z')) * 1000n, i + 1)))
  it.each([
    ['no galleries', '{ perGallery: 3 }', /names no gallery/],
    ['an empty list', '{ galleries: [] }', /names no gallery/],
    ['seven galleries', galleries(...seven), /from 1 to 6/],
    ['a DID, not a gallery', galleries(GROUP), /at:\/\/ address of a gallery/],
    ['a photo\'s address', galleries(at(GROUP, PH)), /at:\/\/ address of a gallery/],
    ['an address by handle', galleries(`at://tidepools.example/${G}/${K}`), /at:\/\/ address of a gallery/],
    ['a link to the gallery on the web', galleries(grain(GROUP, K)), /at:\/\/ address of a gallery/],
    ['a record key that is not a TID', galleries(at(GROUP, G, 'self')), /at:\/\/ address of a gallery/],
    ['perGallery of nought', `{ galleries: ["${at(GROUP)}"], perGallery: 0 }`, /from 1 to 24/],
    ['perGallery past twenty-four', `{ galleries: ["${at(GROUP)}"], perGallery: 25 }`, /from 1 to 24/],
    ['perGallery not whole', `{ galleries: ["${at(GROUP)}"], perGallery: 2.5 }`, /from 1 to 24/],
    ['an unknown key', `{ galleries: ["${at(GROUP)}"], all: true }`, /unknown key "all"/],
    ['a gallery twice', galleries(at(GROUP), at(GROUP)), /twice/],
  ])('refuses %s', (_what, photos, why) => { expect(() => file(photos)).toThrow(why) })
  it('a photos board is never a members\' board, no other board reads photos, and it reads nothing else', () => {
    expect(() => bare(`  - kind: photos\n    layer: member\n    source: { photos: { galleries: ["${at(GROUP)}"] } }\n`)).toThrow(/not a kind a members' board may be/)
    expect(() => bare(`  - kind: links\n    source: { photos: { galleries: ["${at(GROUP)}"] } }\n`)).toThrow(/links reads .*not photos/)
    expect(() => bare('  - kind: photos\n    source: { list: [{ title: A }] }\n')).toThrow(/photos reads photos, not list/)
  })
  it.each([G, PH, IT])('an account board may not name %s as its collection: it is read by its own board only (a guard)', coll => {
    expect(() => bare(`  - kind: notes\n    source: { account: { did: "${GROUP}", collection: ${coll}, limit: 5 } }\n`)).toThrow(/own board only/)
  })
})

/** The tide pool group's gallery: four photos in an order of their items' own, one item that points at another account's
 *  photo, one item of a gallery the file does not name, and what is never read (its place, an exif record). */
function rockPools() {
  const w = new World()
  const g = w.gallery(GROUP, 'Rock pools at dawn', { description: 'The low tide, the pools and what lives in them.', langs: ['en'],
    location: { $type: 'community.lexicon.location.hthree', value: '8a2a1072b59ffff', name: 'Pier Road' }, address: { street: '12 Pier Road', locality: 'Saltmarsh' } })
  const crab = w.photo(GROUP, { alt: 'A crab under a rock', extra: { thumb: 'https://cdn.grain.example/img/crab.jpg' } })
  const tall = w.photo(GROUP, { ratio: { width: 3, height: 4 } })
  const blank = w.photo(GROUP, { alt: '   ' })
  const anemones = w.photo(GROUP, { alt: 'Anemones', ratio: { width: 1, height: 1 } })
  w.item(GROUP, g, crab.uri, 2)
  w.item(GROUP, g, tall.uri, 0, '2026-12-02T00:00:00Z')
  w.item(GROUP, g, blank.uri, 1, '2026-12-03T00:00:00Z')
  w.item(GROUP, g, anemones.uri, 1, '2026-12-01T00:00:00Z')
  const theirs = w.photo(OTHER, { alt: 'Somebody else\'s photo' })
  w.item(GROUP, g, theirs.uri, 3)
  const unnamed = w.gallery(GROUP, 'Not on the page'), stray = w.photo(GROUP, { alt: 'A stray' })
  w.item(GROUP, unnamed, stray.uri, 0)
  w.put(GROUP, EXIF, { photo: crab.uri, make: 'Lensmaker', model: 'Lensmaker Fifty', dateTimeOriginal: '2026-12-10T06:12:00Z' })
  w.put(GROUP, STORY, { title: 'A walk', location: { name: 'Pier Road' }, address: { locality: 'Saltmarsh' } })
  return { w, g, crab, tall, blank, anemones, theirs, stray }
}

describe('the join: a gallery\'s items on its own account, in order, its photos read and drawn', () => {
  it('a card is the gallery\'s title, description, day and link, and its photos in order, each with its alt and aspect ratio', async () => {
    const { w, g, crab, tall, blank, anemones } = rockPools(), s = w.standIn()
    const { b, said } = await built(s, file(galleries(g)))
    expect(b!.kind).toBe('photos'); expect(b!.heading).toBe('Photos'); expect(b!.variant).toBe('cards')
    const src = (p: { bytes: Uint8Array }) => `previews/${sha(p.bytes)}.png`
    expect(b!.items).toEqual([{
      title: 'Rock pools at dawn', text: 'The low tide, the pools and what lives in them.', href: grain(GROUP, rkeyOf(g)), date: '2026-12-10', dated: 'posted',
      // by position, then by when the item was made; a photo with no alt (or only spaces) takes the gallery's title
      pictures: [
        { src: src(tall), alt: 'Rock pools at dawn', width: 3, height: 4 },
        { src: src(anemones), alt: 'Anemones', width: 1, height: 1 },
        { src: src(blank), alt: 'Rock pools at dawn', width: 4, height: 3 },
        { src: src(crab), alt: 'A crab under a rock', width: 4, height: 3 },
      ],
      caption: WORDS.en.seeTheGallery,
    }])
    expect(said).toContain('board 1: 1 photo is left out: it is on another account')
  })

  it('an item of another gallery is not drawn nor counted; one pointing to another account is never read', async () => {
    const { w, g, stray, theirs } = rockPools(), s = w.standIn()
    await built(s, file(galleries(g)))
    expect(s.records(PH).map(a => new URL(a).searchParams.get('rkey'))).not.toContain(rkeyOf(stray.uri))
    expect(s.asked.some(a => a.includes(rkeyOf(theirs.uri)) || a.includes(encodeURIComponent(OTHER)))).toBe(false)
    expect(s.blobsAsked()).not.toContain(`${GROUP} ${stray.cid}`)
  })

  it('reads only the gallery\'s own account, its items listed once, and stops at perGallery photos', async () => {
    const w = new World(), a = w.filled(GROUP, 'One', 5), b2 = w.filled(GROUP, 'Two', 5), s = w.standIn()
    const { model } = await built(s, file(`{ galleries: ["${a}", "${b2}"], perGallery: 2 }`))
    expect(model.boards[0]!.items.map(i => [i.title, i.pictures?.map(p => p.alt)])).toEqual([['One', ['One, photo 1', 'One, photo 2']], ['Two', ['Two, photo 1', 'Two, photo 2']]])
    expect(s.lists().every(l => new URL(l).searchParams.get('collection') === IT && new URL(l).searchParams.get('repo') === GROUP)).toBe(true)
    expect(s.lists().length).toBe(1)
    expect(s.records(PH).length).toBe(4)
    expect(model.boards[0]!.items.every(i => i.caption === WORDS.en.seeTheGallery)).toBe(true)
  })

  it('galleries are drawn in the order the file names them, from more than one account', async () => {
    const w = new World(), a = w.filled(GROUP, 'Ours', 1), b2 = w.filled(SHORE, 'The walkers\'', 1), s = w.standIn()
    const { b } = await built(s, file(galleries(b2, a)))
    expect(b!.items.map(i => [i.title, i.href])).toEqual([['The walkers\'', grain(SHORE, rkeyOf(b2))], ['Ours', grain(GROUP, rkeyOf(a))]])
    expect(b!.items.every(i => i.caption === undefined)).toBe(true)
  })

  it('a gallery that cannot be read is said by its place, and the rest is drawn', async () => {
    const w = new World(), a = w.filled(GROUP, 'Ours', 1), s = w.standIn()
    const { b, said } = await built(s, file(galleries(at(GROUP, G, tid(5n, 5)), a)))
    expect(b!.items.map(i => i.title)).toEqual(['Ours'])
    expect(said.some(x => x.startsWith('board 1: the gallery named 1st is not read:'))).toBe(true)
  })

  it('an account with more items than a page reads: what was found among those read, and the board says so', async () => {
    const w = new World(), g = w.gallery(GROUP, 'Deep'), mine = w.photo(GROUP, { alt: 'Found late' })
    w.item(GROUP, g, mine.uri, 0, '2026-01-01T00:00:00Z')
    const other = w.gallery(GROUP, 'Other')
    for (let i = 0; i < 1000; i++) w.put(GROUP, IT, { gallery: other, item: mine.uri, position: i, createdAt: '2026-12-05T00:00:00Z' }, '2026-12-05T00:00:00Z')
    const s = w.standIn(), { b } = await built(s, file(galleries(g)))
    expect(b!.items.map(i => [i.title, i.pictures])).toEqual([['Deep', undefined]])
    expect(b!.partial).toBe(WORDS.en.galleryItemsOfRead(1000))
  })
})

describe('left out, counted by why, never named', () => {
  it('a self-labelled gallery, a name in its title or description, a mention, an amount: the whole gallery; a name in an alt: the photo', async () => {
    const w = new World()
    const labelled = w.filled(GROUP, 'Graphic', 1); w.acct(GROUP).records[G]!.at(-1)!.value.labels = { $type: 'com.atproto.label.defs#selfLabels', values: [{ val: 'graphic-media' }] }
    const title = w.filled(GROUP, 'Out with Listed Person', 1)
    const desc = w.gallery(GROUP, 'On the rocks', { description: 'With listed-crew.example on the rocks.' }); w.item(GROUP, desc, w.photo(GROUP, { alt: 'Rocks' }).uri, 0)
    const text = 'Thanks to @someone.example for the nets.'
    const mention = w.gallery(GROUP, 'Nets', { description: text, facets: [{ index: { byteStart: 10, byteEnd: 27 }, features: [{ $type: 'app.bsky.richtext.facet#mention', did: OTHER }] }] })
    const amount = w.gallery(GROUP, 'New nets', { description: 'We raised 20,000 EUR for the nets.' })
    const ok = w.gallery(GROUP, 'The pool'), named = w.photo(GROUP, { alt: 'Listed Person by the pool' }), fine = w.photo(GROUP, { alt: 'The pool at noon' })
    w.item(GROUP, ok, named.uri, 0); w.item(GROUP, ok, fine.uri, 1)
    const s = w.standIn()
    const { b, said } = await built(s, file(galleries(labelled, title, desc, mention, amount, ok)))
    expect(b!.items.map(i => [i.title, i.pictures?.map(p => p.alt)])).toEqual([['The pool', ['The pool at noon']]])
    expect(said).toEqual(expect.arrayContaining([
      'board 1: 1 gallery is left out: it carries a self-label',
      'board 1: 2 galleries are left out: the name check refused their words',
      'board 1: 1 gallery is left out: it mentions or links to another account',
      'board 1: 1 gallery is left out: its title or description states an amount of money',
      'board 1: 1 photo is left out: the name check refused its alt text',
    ]))
    for (const never of ['Listed Person', 'listed-crew', 'someone.example', '20,000', 'Out with', 'Graphic', 'by the pool']) expect(said.join('\n'), never).not.toContain(never)
    // a gallery left out is not joined, and a photo left out is never fetched
    expect(s.lists().length).toBe(1)
    expect(s.blobsAsked()).toEqual([`${GROUP} ${fine.cid}`])
  })

  it('a gallery with no title or a date to come or none; a photo with a self-label or not as its type says', async () => {
    const w = new World()
    const untitled = w.filled(GROUP, '   ', 1)
    const future = w.gallery(GROUP, 'Next year', { createdAt: '2099-01-01T00:00:00Z' })
    const undated = w.gallery(GROUP, 'Some day', { createdAt: 'yesterday' })
    const ok = w.gallery(GROUP, 'Kept')
    w.item(GROUP, ok, w.photo(GROUP, { alt: 'Labelled', extra: { labels: { $type: 'com.atproto.label.defs#selfLabels', values: [{ val: 'nudity' }] } } }).uri, 0)
    w.item(GROUP, ok, w.photo(GROUP, { alt: 'No ratio', ratio: null }).uri, 1)
    w.item(GROUP, ok, w.photo(GROUP, { alt: 'Bad ratio', ratio: { width: 0, height: 3 } }).uri, 2)
    w.item(GROUP, ok, `at://${GROUP}/${PH}/${tid(7n, 7)}`, 3)
    const s = w.standIn()
    const got = await readPhotos(SPEC(untitled, future, undated, ok), direct(s) as never, byName)
    expect(got.galleries.map(x => [x.title, x.photos])).toEqual([['Kept', []]])
    expect(got.left).toMatchObject({ untitled: 1, undated: 2 })
    expect(got.photos).toMatchObject({ labelled: 1, unread: 3 })
    expect(photosLeftOutSaid(got.left, got.photos)).toEqual(expect.arrayContaining([
      '1 gallery is left out: it has no title',
      '2 galleries are left out: their date is in the future or not a date',
      '1 photo is left out: it carries a self-label',
      '3 photos are left out: they could not be read, or are not as their type says',
    ]))
  })
})

describe('pictures: getBlob from the account\'s own server, never svg, and a stop at 24 MB', () => {
  it('every picture is read by getBlob from the account\'s own server: no other host is asked, never Grain\'s CDN', async () => {
    const { w, g, crab, tall, blank, anemones } = rockPools(), s = w.standIn()
    await built(s, file(galleries(g)))
    expect(new Set(s.asked.map(a => new URL(a).host))).toEqual(new Set(['plc.directory', 'pds.photos.example']))
    expect(s.asked.some(a => a.includes('cdn'))).toBe(false)
    expect(s.blobsAsked().sort()).toEqual([tall, anemones, blank, crab].map(p => `${GROUP} ${p.cid}`).sort())
    for (const a of s.asked.filter(x => x.includes('getBlob'))) expect(new URL(a).origin + new URL(a).pathname).toBe(`${PDS}/xrpc/com.atproto.sync.getBlob`)
  })

  it('an svg is never asked for; bytes that are not what the record says, or more than it says, are not kept', async () => {
    const w = new World(), g = w.gallery(GROUP, 'Shapes')
    const svg = w.photo(GROUP, { alt: 'A drawing', mimeType: 'image/svg+xml', bytes: new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>') })
    const posing = w.photo(GROUP, { alt: 'Posing as a png', bytes: new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>'), type: 'image/png' })
    const longer = w.photo(GROUP, { alt: 'Longer than said', size: 9 })
    const huge = w.photo(GROUP, { alt: 'Too big by its record', size: MiB + 1 })
    const fine = w.photo(GROUP, { alt: 'Fine' })
    for (const [i, p] of [svg, posing, longer, huge, fine].entries()) w.item(GROUP, g, p.uri, i)
    const s = w.standIn(), { b, said } = await built(s, file(galleries(g)))
    expect(b!.items[0]!.pictures).toEqual([{ src: `previews/${sha(fine.bytes)}.png`, alt: 'Fine', width: 4, height: 3 }])
    expect(s.blobsAsked()).not.toContain(`${GROUP} ${svg.cid}`)
    expect(s.blobsAsked()).not.toContain(`${GROUP} ${huge.cid}`)
    expect(said).toContain('board 1: 4 photos are not drawn: they could not be read, are too big, or are not a png, jpeg, webp, gif or avif')
    expect(drawWall((await built(s, file(galleries(g)))).model)).not.toMatch(/\.svg|svg\+xml/)
  })

  it('the caps: a photo at most 1 MB, the page\'s photos at most 24 MB', () => {
    expect(PHOTO_BYTES_MAX).toBe(MiB)
    expect(PAGE_PICTURES_MAX).toBe(24 * MiB)
  })

  it('the page\'s photos stop at 24 MB, across its boards: the rest are left out and counted, a small one after it too', async () => {
    const w = new World()
    const one = w.filled(GROUP, 'One', 12, MiB), two = w.filled(GROUP, 'Two', 12, MiB)
    const three = w.filled(GROUP, 'Three', 12, MiB), small = w.filled(GROUP, 'Small', 1)
    const s = w.standIn(), { model, said } = await built(s, page(galleries(one, two), galleries(three, small)))
    expect(model.boards[0]!.items.flatMap(i => i.pictures ?? []).length).toBe(24)
    expect(model.boards[1]!.items.map(i => [i.title, i.pictures, i.caption])).toEqual([['Three', undefined, WORDS.en.seeTheGallery], ['Small', undefined, WORDS.en.seeTheGallery]])
    expect(said).toContain('board 2: 13 photos are not drawn: the page\'s pictures reached 24 MB')
    expect(s.blobsAsked().length).toBe(24)
  })

  it('a build that carries no pictures draws none, and says so', async () => {
    const { w, g } = rockPools(), s = w.standIn()
    const { deps, said } = wallDeps(s)
    const [b] = (await buildWall('/nowhere', file(galleries(g)), deps)).boards
    expect(b!.items.map(i => [i.title, i.pictures, i.caption])).toEqual([['Rock pools at dawn', undefined, WORDS.en.seeTheGallery]])
    expect(s.blobsAsked()).toEqual([])
    expect(said).toContain('board 1: 4 photos are not drawn: this build carries no pictures')
  })

  it('the page draws each photo with its alt and its width and height, as plain text', async () => {
    const { w, g, tall } = rockPools(), s = w.standIn()
    const html = drawWall((await built(s, file(galleries(g)))).model)
    const tag = html.match(new RegExp(`<img[^>]*src="previews/${sha(tall.bytes)}\\.png"[^>]*>`))?.[0] ?? ''
    expect(tag).toContain('alt="Rock pools at dawn"'); expect(tag).toContain('width="3"'); expect(tag).toContain('height="4"')
    expect(html).toContain(`href="${grain(GROUP, rkeyOf(g))}"`)
  })
})

describe('never a place, an address or a camera', () => {
  it('location and address are never in the model nor on the page; exif and story records are never read', async () => {
    const { w, g } = rockPools(), s = w.standIn()
    const { model } = await built(s, file(galleries(g)))
    const out = JSON.stringify(model) + drawWall(model)
    for (const never of ['Pier Road', '8a2a1072b59ffff', 'Saltmarsh', 'hthree', 'Lensmaker', 'dateTimeOriginal', 'A walk', 'cdn.grain']) expect(out, never).not.toContain(never)
    expect(s.asked.some(a => a.includes(EXIF) || a.includes(STORY) || a.includes(encodeURIComponent(EXIF)))).toBe(false)
    const got = await readPhotos(SPEC(g), direct(w.standIn()) as never, byName)
    expect(Object.keys(got.galleries[0]!).sort()).toEqual(['description', 'href', 'photos', 'published', 'seeGallery', 'title', 'uri'])
    expect(Object.keys(got.galleries[0]!.photos[0]!).sort()).toEqual(['alt', 'height', 'src', 'width'])
  })
})

/** p7D, tonight, for every board: the names check and the amount rule read the whole words as read; a cut for display
 *  comes only after they pass. */
describe('the names check reads the whole title, description and alt before the cut', () => {
  it.each([
    ['the title', TITLE_MAX, (w: World, words: string) => w.filled(GROUP, words, 1)],
    ['the description', DESCRIPTION_MAX, (w: World, words: string) => { const g = w.gallery(GROUP, 'Plain'); w.item(GROUP, g, w.photo(GROUP, { alt: 'Plain' }).uri, 0); w.acct(GROUP).records[G]!.at(-1)!.value.description = words; return g }],
  ])('a listed name across the cut of %s: the gallery is left out, counted', async (_what, max, make) => {
    const w = new World(), g = make(w, `${'a'.repeat((max as number) - 6)} Listed Person`), s = w.standIn()
    const got = await readPhotos(SPEC(g), direct(s) as never, byName)
    expect(got.galleries).toEqual([]); expect(got.left.named).toBe(1)
    expect(JSON.stringify(got)).not.toMatch(/Lis/)
  })
  it('a listed name across the cut of an alt: the photo is left out, counted; the gallery stays', async () => {
    const w = new World(), g = w.gallery(GROUP, 'Plain')
    w.item(GROUP, g, w.photo(GROUP, { alt: `${'a'.repeat(ALT_MAX - 6)} Listed Person` }).uri, 0)
    const s = w.standIn(), got = await readPhotos(SPEC(g), direct(s) as never, byName)
    expect(got.galleries.map(x => [x.title, x.photos])).toEqual([['Plain', []]]); expect(got.photos.named).toBe(1)
    expect(JSON.stringify(got)).not.toMatch(/Lis/)
  })
  it('words past the cut that pass are drawn cut, after the check', async () => {
    const w = new World(), g = w.gallery(GROUP, 'b'.repeat(150), { description: 'c'.repeat(1200) })
    w.item(GROUP, g, w.photo(GROUP, { alt: 'd'.repeat(1200) }).uri, 0)
    const s = w.standIn(), seen: PhotosShown[] = []
    const got = await readPhotos(SPEC(g), direct(s) as never, shown => { seen.push(shown); return null })
    expect(seen.some(x => x.title === 'b'.repeat(150) && x.description === 'c'.repeat(1200))).toBe(true)
    expect(seen.some(x => x.alts.includes('d'.repeat(1200)))).toBe(true)
    const x = got.galleries[0]!
    expect([...x.title].length).toBe(TITLE_MAX); expect(x.title.endsWith('…')).toBe(true)
    expect([...x.description!].length).toBe(DESCRIPTION_MAX); expect([...x.photos[0]!.alt].length).toBe(ALT_MAX)
  })
  it('the amount rule reads the whole description', async () => {
    const w = new World(), g = w.filled(GROUP, 'Nets', 1); w.acct(GROUP).records[G]!.at(-1)!.value.description = `${'a '.repeat(600)}we raised 20,000 EUR`
    const s = w.standIn(), { b, said } = await built(s, file(galleries(g)))
    expect(b).toBeUndefined()
    expect(said).toContain('board 1: 1 gallery is left out: its title or description states an amount of money')
  })
})

describe('the names list, and who may build it', () => {
  it('a build given no names list is refused before anything is read', async () => {
    const { w, g } = rockPools(), s = w.standIn(), { deps } = wallDeps(s, { names: undefined })
    await expect(buildWall('/nowhere', file(galleries(g)), deps)).rejects.toThrow(/no names list/)
    expect(s.asked).toEqual([])
  })
  it('a members\' portal reads it as a public board', async () => {
    const { w, g } = rockPools(), s = w.standIn()
    const [b] = (await built(s, file(galleries(g), 'audience: members\n'), { audience: 'members' })).model.boards
    expect(b!.items.map(i => i.title)).toEqual(['Rock pools at dawn'])
  })
})

describe('the show rule is asked for each of the three types before it is read', () => {
  it('no gallery: nothing is read, nothing drawn', async () => {
    const { w, g } = rockPools(), s = w.standIn(), said: string[] = []
    const got = await readPhotos(SPEC(g), direct(s, { mayDraw: (c: string) => c !== G, say: (x: string) => said.push(x) }) as never, byName)
    expect(got.galleries).toEqual([]); expect(s.asked).toEqual([])
    expect(said.join('\n')).toMatch(/the show rule lists no social\.grain\.gallery: nothing is read/)
  })
  it.each([PH, IT])('no %s: the galleries are drawn, no item and no photo is read', async off => {
    const { w, g } = rockPools(), s = w.standIn(), said: string[] = []
    const got = await readPhotos(SPEC(g), direct(s, { mayDraw: (c: string) => c !== off, say: (x: string) => said.push(x) }) as never, byName)
    expect(got.galleries.map(x => [x.title, x.photos])).toEqual([['Rock pools at dawn', []]])
    expect(s.lists()).toEqual([]); expect(s.records(PH)).toEqual([]); expect(s.blobsAsked()).toEqual([])
    expect(said.join('\n')).toContain(`the show rule lists no ${off}: no photo is read`)
  })
})

describe('the board\'s minute is a hard stop', () => {
  it('one deadline over all the board\'s reads: past it nothing more is read, a gallery not reached is said by its place', async () => {
    const w = new World(), a = w.filled(GROUP, 'One', 3), b2 = w.filled(SHORE, 'Two', 3), s = w.standIn()
    let t = 0
    const ticking = { ...s, f: ((i: string | URL | Request, init?: RequestInit) => { t += 400; return s.f(i, init) }) as typeof s.f }
    const said: string[] = []
    const got = await readPhotos(SPEC(a, b2), direct(ticking, { budgetMs: 1000, clock: () => t, say: (x: string) => said.push(x) }) as never, byName)
    expect(said.join('\n')).toMatch(/the gallery named 2nd is not read: the board's time to read ran out/)
    // p7D, "THE ROUND'S TWELVE CHOICES RULED" (5): a gallery not reached in time is said once by its place, never counted
    expect('late' in got.left).toBe(false)
    expect(photosLeftOutSaid(got.left, got.photos).join('\n')).not.toMatch(/galler(y is|ies are) left out: the board's time to read ran out/)
    expect(said.filter(l => /time to read ran out/.test(l)).every(l => / is not read: the board's time to read ran out$/.test(l))).toBe(true)
    expect(t).toBeLessThanOrEqual(1000 + 400)
  })
  it('a server that never answers a record: the board ends within a second of its time, and says why', async () => {
    const { w, g } = rockPools(), s = w.standIn(u => u.pathname.endsWith('getRecord')), said: string[] = [], began = Date.now()
    const got = await readPhotos(SPEC(g), direct(s, { budgetMs: 300, say: (x: string) => said.push(x) }) as never, byName)
    expect(Date.now() - began).toBeLessThan(1300)
    expect(got.galleries).toEqual([])
    expect(said.join('\n')).toMatch(/time to read ran out/)
  }, 10_000)
  it('a server that never answers a picture: the board ends within a second of its time, the photos counted as late', async () => {
    const { w, g } = rockPools(), s = w.standIn(u => u.pathname.endsWith('getBlob')), began = Date.now()
    const got = await readPhotos(SPEC(g), direct(s, { budgetMs: 300, picture: withPictures(s).picture! }) as never, byName)
    expect(Date.now() - began).toBeLessThan(1300)
    expect(got.galleries.map(x => [x.title, x.photos])).toEqual([['Rock pools at dawn', []]])
    expect(got.photos.late).toBe(4)
  }, 10_000)
})

/** p7D, "FOUR RULINGS" (C): M1 on Photos. The profile check (the one module every board uses) is asked of each account a
 *  gallery is read from: a profile that asks not to be shown to people who are not signed in, or that cannot be read,
 *  gives none of that account's galleries, said by the gallery's place. Only no profile at all (a 400, and the account,
 *  described, holds no profile collection) is drawn. */
describe('M1: the profile of each account a gallery is read from', () => {
  const HIDDEN = { displayName: 'Tide pools', labels: { $type: 'com.atproto.label.defs#selfLabels', values: [{ val: '!no-unauthenticated' }] } }
  const url = (i: string | URL | Request) => new URL(typeof i === 'string' ? i : i instanceof URL ? i.href : i.url)
  const isProfileRead = (u: URL) => u.pathname === '/xrpc/com.atproto.repo.getRecord' && u.searchParams.get('collection') === PROFILE && u.searchParams.get('repo') === GROUP
  const answering = (s: Net, answer: (u: URL) => Response | undefined): Net => ({ ...s, f: (async (i: string | URL | Request, init?: RequestInit) => { const r = answer(url(i)); if (!r) return s.f(i, init); s.asked.push(url(i).href); return r }) as typeof s.f })
  const ofGroup = (s: Net) => s.asked.filter(a => { const q = new URL(a).searchParams; return (q.get('repo') === GROUP || q.get('did') === GROUP) && q.get('collection') !== PROFILE && !a.includes('describeRepo') })

  it('a gallery on an account whose profile carries !no-unauthenticated: none of its galleries drawn, said by each one\'s place', async () => {
    const w = new World(), a = w.filled(GROUP, 'Hidden one', 1), b2 = w.filled(SHORE, 'Shown', 1), a2 = w.filled(GROUP, 'Hidden two', 1)
    w.profile(GROUP, HIDDEN)
    const s = w.standIn(), { b, said } = await built(s, file(galleries(a, b2, a2)))
    expect(b!.items.map(i => i.title)).toEqual(['Shown'])
    expect(said).toContain('board 1: the gallery named 1st is not read: its account\'s profile asks not to be shown to people who are not signed in')
    expect(said).toContain('board 1: the gallery named 3rd is not read: its account\'s profile asks not to be shown to people who are not signed in')
    // nothing of the account is read past its profile: no gallery, no item, no photo, no picture
    expect(ofGroup(s)).toEqual([])
  })
  it.each([
    ['a profile read that fails (502)', false, (u: URL) => isProfileRead(u) ? new Response('down', { status: 502 }) : undefined],
    ['a 400 whose describeRepo lists the profile collection', true, (u: URL) => isProfileRead(u) ? Response.json({ error: 'InvalidRequest' }, { status: 400 }) : undefined],
    // p7D, "THE LEFTOVERS RULED" (i): the shared profile guard fails closed
    ['a profile answer whose value is not an object', false, (u: URL) => isProfileRead(u) ? Response.json({ uri: `at://${GROUP}/${PROFILE}/self`, cid: 'bafyreistandin', value: 'Tide pools' }) : undefined],
    ['a profile answer whose uri is another account\'s profile', false, (u: URL) => isProfileRead(u) ? Response.json({ uri: `at://${SHORE}/${PROFILE}/self`, cid: 'bafyreistandin', value: { $type: PROFILE } }) : undefined],
  ])('%s: none of the account\'s galleries drawn, said by its place', async (_what, holdsOne, answer) => {
    const w = new World(), a = w.filled(GROUP, 'Ours', 1), b2 = w.filled(SHORE, 'Shown', 1)
    if (holdsOne) w.profile(GROUP, { displayName: 'Tide pools' })
    const s = answering(w.standIn(), answer), { b, said } = await built(s, file(galleries(a, b2)))
    expect(b!.items.map(i => i.title)).toEqual(['Shown'])
    expect(said).toContain('board 1: the gallery named 1st is not read: its account\'s profile could not be read')
    expect(ofGroup(s)).toEqual([])
  })
  it('guard: no profile at all (a 400, and the account holds no profile collection): its galleries are drawn', async () => {
    const w = new World(), a = w.filled(GROUP, 'Ours', 1), s = w.standIn()
    const { b } = await built(s, file(galleries(a)))
    expect(b!.items.map(i => [i.title, i.pictures?.length])).toEqual([['Ours', 1]])
  })
  it('guard: a profile with no such label: its galleries are drawn', async () => {
    const w = new World(), a = w.filled(GROUP, 'Ours', 1)
    w.profile(GROUP, { displayName: 'Tide pools', labels: { $type: 'com.atproto.label.defs#selfLabels', values: [] } })
    const s = w.standIn(), { b } = await built(s, file(galleries(a)))
    expect(b!.items.map(i => i.title)).toEqual(['Ours'])
  })
})

/** p7D, "FOUR RULINGS" (B) and (C): M2 on Photos. Every check (the names list, the amount rule) reads each text as drawn
 *  (through the shared drawn-text function) and as written: a gallery's title and description and each photo's alt. The
 *  first names stub matches a name with one space, as a page shows it (v2.indexamounts.test.ts's M2 block); the second
 *  crosses any gap that is not a letter or a digit, as the show rule's name finder does (v2.writing.test.ts's M2 block):
 *  drawing takes out a turning mark, which joins the words around it, and only the text as written still shows the name. */
describe('M2: the checks read each text as drawn and as written', () => {
  const oneSpace = () => (t: string | undefined) => !/Listed Person/.test(t ?? '')
  const acrossGaps = () => (t: string | undefined) => !/Listed Person/.test((t ?? '').replace(/[^\p{L}\p{N}]+/gu, ' '))
  it('an amount spaced over two line breaks in a gallery\'s description: the gallery is left out, counted', async () => {
    const w = new World(), g = w.gallery(GROUP, 'New nets', { description: 'We raised EUR\n\n20,000 for the nets.' }), ok = w.filled(GROUP, 'The pool', 1)
    w.item(GROUP, g, w.photo(GROUP, { alt: 'Nets' }).uri, 0)
    const s = w.standIn(), { b, said } = await built(s, file(galleries(g, ok)), { names: oneSpace })
    expect(b!.items.map(i => i.title)).toEqual(['The pool'])
    expect(said).toContain('board 1: 1 gallery is left out: its title or description states an amount of money')
  })
  it('a listed name over a line break in an alt: the photo is left out, counted; the gallery stays', async () => {
    const w = new World(), g = w.gallery(GROUP, 'The pool'), named = w.photo(GROUP, { alt: 'Thanks to Listed\nPerson for the nets' }), fine = w.photo(GROUP, { alt: 'The pool at noon' })
    w.item(GROUP, g, named.uri, 0); w.item(GROUP, g, fine.uri, 1)
    const s = w.standIn(), { b, said } = await built(s, file(galleries(g)), { names: oneSpace })
    expect(b!.items.map(i => [i.title, i.pictures?.map(p => p.alt)])).toEqual([['The pool', ['The pool at noon']]])
    expect(said).toContain('board 1: 1 photo is left out: the name check refused its alt text')
    expect(s.blobsAsked()).toEqual([`${GROUP} ${fine.cid}`])
  })
  it('a listed name split by a turning mark in an alt: the photo is left out, counted (the text as written read too)', async () => {
    const w = new World(), g = w.gallery(GROUP, 'The pool'), named = w.photo(GROUP, { alt: 'Thanks to Listed\u202ePerson' }), fine = w.photo(GROUP, { alt: 'The pool at noon' })
    w.item(GROUP, g, named.uri, 0); w.item(GROUP, g, fine.uri, 1)
    const s = w.standIn(), { b, said } = await built(s, file(galleries(g)), { names: acrossGaps })
    expect(b!.items.map(i => [i.title, i.pictures?.map(p => p.alt)])).toEqual([['The pool', ['The pool at noon']]])
    expect(said).toContain('board 1: 1 photo is left out: the name check refused its alt text')
  })
  it.each([
    ['its title', (w: World) => w.filled(GROUP, 'Out with Listed\u202ePerson', 1)],
    ['its description', (w: World) => { const g = w.gallery(GROUP, 'On the rocks', { description: 'With Listed\u2066Person on the rocks.' }); w.item(GROUP, g, w.photo(GROUP, { alt: 'Rocks' }).uri, 0); return g }],
  ])('a listed name split by a turning mark in %s: the gallery is left out, counted', async (_what, make) => {
    const w = new World(), g = make(w), ok = w.filled(GROUP, 'The pool', 1)
    const s = w.standIn(), { b, said } = await built(s, file(galleries(g, ok)), { names: acrossGaps })
    expect(b!.items.map(i => i.title)).toEqual(['The pool'])
    expect(said).toContain('board 1: 1 gallery is left out: the name check refused its words')
  })
})

/** p7D, "FOUR RULINGS" (C) and "THREE LEADS ON 0.4.8": the amount rule on Photos reads a gallery's description in windows
 *  (statesAmountInText: a long description is not an amount by its length alone; the title keeps statesAmount), and each
 *  photo's alt: an amount in an alt leaves that photo out, counted, as a name in an alt does. */
describe('the amount rule: the description in windows, and each alt', () => {
  it('a 2,000-character description with no amount: the gallery is drawn, its description cut', async () => {
    const long = Array.from({ length: 80 }, (_, i) => `The pools at low tide, hour ${i % 9}.`).join(' ').slice(0, 2000)
    expect(long.length).toBe(2000)
    const w = new World(), g = w.gallery(GROUP, 'Low tide', { description: long })
    w.item(GROUP, g, w.photo(GROUP, { alt: 'Pools' }).uri, 0)
    const s = w.standIn(), { b, said } = await built(s, file(galleries(g)))
    expect(b!.items.map(i => i.title)).toEqual(['Low tide'])
    expect([...b!.items[0]!.text!].length).toBe(DESCRIPTION_MAX)
    expect(said.join('\n')).not.toMatch(/amount/)
  })
  it('a title past a title\'s length is still read as a title: one that long is not drawn (statesAmount)', async () => {
    const w = new World(), g = w.filled(GROUP, 'b'.repeat(400), 1), ok = w.filled(GROUP, 'The pool', 1)
    const s = w.standIn(), { b, said } = await built(s, file(galleries(g, ok)))
    expect(b!.items.map(i => i.title)).toEqual(['The pool'])
    expect(said).toContain('board 1: 1 gallery is left out: its title or description states an amount of money')
  })
  it('an alt stating "EUR 20,000": the photo is left out, counted; the gallery stays', async () => {
    const w = new World(), g = w.gallery(GROUP, 'New nets'), paid = w.photo(GROUP, { alt: 'The nets we bought for EUR 20,000' }), fine = w.photo(GROUP, { alt: 'The nets at noon' })
    w.item(GROUP, g, paid.uri, 0); w.item(GROUP, g, fine.uri, 1)
    const s = w.standIn(), { b, said } = await built(s, file(galleries(g)))
    expect(b!.items.map(i => [i.title, i.pictures?.map(p => p.alt)])).toEqual([['New nets', ['The nets at noon']]])
    expect(b!.items[0]!.caption).toBe(WORDS.en.seeTheGallery)
    expect(said).toContain('board 1: 1 photo is left out: its alt text states an amount of money')
    expect(said.join('\n')).not.toContain('20,000')
    expect(s.blobsAsked()).toEqual([`${GROUP} ${fine.cid}`])
  })
  it('alts past a title\'s length are read in windows: one with no amount is drawn, one with an amount at its end is not', async () => {
    const wall = 'The nets drying on the wall. '.repeat(20)
    const w = new World(), g = w.gallery(GROUP, 'New nets'), paid = w.photo(GROUP, { alt: `${wall}They cost EUR 20,000.` }), fine = w.photo(GROUP, { alt: `${wall}All of them.` })
    w.item(GROUP, g, paid.uri, 0); w.item(GROUP, g, fine.uri, 1)
    const s = w.standIn(), { b, said } = await built(s, file(galleries(g)))
    expect(b!.items[0]!.pictures?.map(p => p.alt.endsWith('All of them.'))).toEqual([true])
    expect(said).toContain('board 1: 1 photo is left out: its alt text states an amount of money')
  })
})

/** p7D, "FOUR RULINGS" (C): S3 on Photos' 1 MB path. A photo may weigh up to 1 MB, past the 512 KB a dataset's picture or
 *  a post's may; it comes out of a build through the same cleaner (pictureClean.ts, through siteCore's picturesOver), with
 *  its metadata gone, named by the hash of the cleaned bytes. The JPEG is made here byte by byte, as in
 *  v2.pictureclean.test.ts: SOI, JFIF, an EXIF APP1 with GPS tags, tables, a frame, a scan whose entropy data is padded
 *  past 512 KB with plain bytes (no 0xFF), EOI. */
describe('S3 on the 1 MB path: a large GPS-tagged JPEG comes out cleaned', () => {
  const b = (...parts: (number[] | Uint8Array | string)[]) => Uint8Array.from(parts.flatMap(p => (typeof p === 'string' ? [...p].map(c => c.charCodeAt(0)) : [...p])))
  const be16 = (n: number) => [n >> 8, n & 255]
  const seg = (marker: number, body: Uint8Array) => b([0xff, marker], be16(body.length + 2), body)
  const has = (hay: Uint8Array, needle: string) => Buffer.from(hay).includes(Buffer.from(needle, 'latin1'))
  it('a photo over 512 KB, its record\'s size honest: written without its GPS tag, byte-checked, named by the cleaned bytes\' hash', async () => {
    const JFIF = seg(0xe0, b('JFIF\0', [1, 1, 0, 0, 1, 0, 1, 0, 0]))
    const EXIF = seg(0xe1, b('Exif\0\0', 'MM\0*', [0, 0, 0, 8], 'GPSLatitude 12.3456 N GPSLongitude 65.4321 W'))
    const TABLES = b(seg(0xdb, b([0], new Array(64).fill(1))), seg(0xc4, b([0], new Array(16).fill(0))))
    const FRAME = seg(0xc0, b([8], be16(1), be16(1), [1, 1, 0x11, 0]))
    const SCAN = seg(0xda, b([1, 1, 0, 0, 0x3f, 0]))
    const DATA = new Uint8Array(600 * 1024).fill(0x12)
    const photo = b([0xff, 0xd8], JFIF, EXIF, TABLES, FRAME, SCAN, DATA, [0xff, 0xd9])
    const cleaned = b([0xff, 0xd8], JFIF, TABLES, FRAME, SCAN, DATA, [0xff, 0xd9])
    expect(photo.length).toBeGreaterThan(512 * 1024); expect(photo.length).toBeLessThanOrEqual(MiB)
    const w = new World(), g = w.gallery(GROUP, 'Rock pools at noon'), big = w.photo(GROUP, { alt: 'The pools at noon', bytes: photo, mimeType: 'image/jpeg' })
    w.item(GROUP, g, big.uri, 0)
    const s = w.standIn(), pics = withPictures(s), files = new Map<string, Uint8Array>()
    const { b: board } = await built(s, file(galleries(g)), { picture: pics.picture! })
    pics.write({ write: (path: string, bytes: Uint8Array) => { files.set(path, bytes) } } as never)
    const path = `previews/${sha(cleaned)}.jpg`
    expect(board!.items[0]!.pictures).toEqual([{ src: path, alt: 'The pools at noon', width: 4, height: 3 }])
    expect([...files.keys()]).toEqual([`site/${path}`])
    const out = files.get(`site/${path}`)!
    expect(Buffer.from(out).equals(Buffer.from(cleaned))).toBe(true)
    for (const never of ['GPS', 'Exif', '12.3456']) expect(has(out, never), never).toBe(false)
    expect(sha(out)).not.toBe(sha(photo))
  })
})

/** p7D, "PHOTOS' SIX AND BOOKS' TWENTY-ONE" (23 Dec 2026): 'late' on the profile check is nothing of that account drawn,
 *  said once as late in the one wording of the shared module, never counted. Photos said it so already; pinned here. */
describe('a profile check the board\'s minute ran out on: nothing of the account drawn, said as late', () => {
  it('said once as the board\'s time to read ran out, never counted; nothing of the account read past it', async () => {
    const w = new World(), a = w.filled(GROUP, 'Ours', 1)
    const s = w.standIn(u => u.pathname.endsWith('getRecord') && u.searchParams.get('collection') === PROFILE), said: string[] = []
    const got = await readPhotos(SPEC(a), direct(s, { budgetMs: 300, say: (x: string) => said.push(x) }) as never, byName)
    expect(got.galleries).toEqual([])
    expect(said).toEqual(['the gallery named 1st is not read: the board\'s time to read ran out'])
    expect('late' in got.left).toBe(false)
    expect(photosLeftOutSaid(got.left, got.photos)).toEqual([])
    expect(s.lists()).toEqual([]); expect(s.blobsAsked()).toEqual([])
  }, 10_000)
})

/** p7D, "0.4.9 AT e7abdc25, p7C's ONE READ RULED" (S1 + S2): a gallery is held to the mentions guard News is held to, the one
 *  shared module (guards/mentions.ts). More facets than a page reads: the whole gallery left out, counted. A facet that
 *  links to another account's profile or post, or names an at:// address of another authority: left out as a mention,
 *  counted as one. The gallery's own account's links, by its DID or a handle of its own, are not. */
describe('S1 + S2: a gallery\'s facets past the cap, and links to other accounts', () => {
  const text = 'Thanks to this crew for the nets.'
  const link = (uri: string) => ({ index: { byteStart: 10, byteEnd: 19 }, features: [{ $type: 'app.bsky.richtext.facet#link', uri }] })
  const tag = (t: string) => ({ index: { byteStart: 0, byteEnd: 6 }, features: [{ $type: 'app.bsky.richtext.facet#tag', tag: t }] })
  it('S1: a gallery with 101 facets is left out, counted; one with 100 is drawn', async () => {
    const w = new World(), over = w.filled(GROUP, 'Many tags', 1), ok = w.filled(GROUP, 'Enough tags', 1)
    w.acct(GROUP).records[G]!.find(r => r.value.title === 'Many tags')!.value.facets = Array.from({ length: 101 }, (_, i) => tag(`t${i}`))
    w.acct(GROUP).records[G]!.find(r => r.value.title === 'Enough tags')!.value.facets = Array.from({ length: 100 }, (_, i) => tag(`t${i}`))
    const s = w.standIn(), said: string[] = []
    const got = await readPhotos(SPEC(over, ok), direct(s, { say: (x: string) => said.push(x) }) as never, byName)
    expect(got.galleries.map(g => g.title)).toEqual(['Enough tags'])
    expect((got.left as Record<string, number>).facets).toBe(1)
    expect(photosLeftOutSaid(got.left, got.photos)).toContain('1 gallery is left out: it carries more than 100 links, mentions and tags, more than a page reads')
  })
  it('S1: a mention in the 101st facet: the gallery is left out, never drawn with its tail unread', async () => {
    const w = new World(), g = w.filled(GROUP, 'Nets', 1)
    w.acct(GROUP).records[G]!.find(r => r.value.title === 'Nets')!.value.facets = [...Array.from({ length: 100 }, (_, i) => tag(`t${i}`)), { index: { byteStart: 10, byteEnd: 19 }, features: [{ $type: 'app.bsky.richtext.facet#mention', did: OTHER }] }]
    // a board with nothing to draw is not drawn: the gallery is left out, counted
    const s = w.standIn(), { b, said } = await built(s, file(galleries(g)))
    expect(b).toBeUndefined()
    expect(said).toContain('board 1: 1 gallery is left out: it carries more than 100 links, mentions and tags, more than a page reads')
  })
  it.each([
    ['a link to another account\'s profile', `https://bsky.app/profile/${OTHER}`],
    ['a link to another account\'s post, by handle', 'https://bsky.app/profile/someone.example/post/3mabcdefghij2'],
    ['a foreign at:// address', `at://${OTHER}/social.grain.gallery/3mabcdefghij2`],
  ])('S2: %s in a facet: the gallery is left out, counted as a mention', async (_what, uri) => {
    const w = new World(), g = w.gallery(GROUP, 'Nets', { description: text, facets: [link(uri)] }), ok = w.filled(GROUP, 'The pool', 1)
    w.item(GROUP, g, w.photo(GROUP, { alt: 'Nets' }).uri, 0)
    const s = w.standIn(), { b, said } = await built(s, file(galleries(g, ok)))
    expect(b!.items.map(i => i.title)).toEqual(['The pool'])
    expect(said).toContain('board 1: 1 gallery is left out: it mentions or links to another account')
    for (const never of ['someone.example', OTHER, 'this crew']) expect(said.join('\n'), never).not.toContain(never)
    const got = await readPhotos(SPEC(g), direct(w.standIn()) as never, byName)
    expect(got.left.mention).toBe(1)
  })
  it('S2: its own account\'s profile, post or at:// address, by its DID or its own handle: the gallery is drawn', async () => {
    const w = new World()
    w.handles[GROUP] = 'tidepools.example'
    const g = w.gallery(GROUP, 'Ours', { description: text, facets: [link(`https://bsky.app/profile/${GROUP}`), link(`at://${GROUP}/social.grain.gallery/3mabcdefghij2`), link('https://bsky.app/profile/tidepools.example/post/3mabcdefghij2'), link('https://tides.example/nets')] })
    w.item(GROUP, g, w.photo(GROUP, { alt: 'Nets' }).uri, 0)
    const s = w.standIn(), { b } = await built(s, file(galleries(g)))
    expect(b!.items.map(i => i.title)).toEqual(['Ours'])
  })
  it('S2: a handle the DID document claims but whose own file does not name the DID back is not its own', async () => {
    const w = new World()
    w.claims[GROUP] = 'claimed.example'
    const g = w.gallery(GROUP, 'Ours', { description: text, facets: [link('https://bsky.app/profile/claimed.example')] })
    w.item(GROUP, g, w.photo(GROUP, { alt: 'Nets' }).uri, 0)
    const s = w.standIn(), { b, said } = await built(s, file(galleries(g)))
    expect(b).toBeUndefined()
    expect(said).toContain('board 1: 1 gallery is left out: it mentions or links to another account')
  })
})

/** p7D, "0.4.9 AT e7abdc25, p7C's ONE READ RULED" (N2): a profile's labels are read as strictly as a record's are (the
 *  shared self-label guard's shape rule): labels not as their type says are a profile that could not be read. */
describe('N2: a profile whose labels are not as their type says', () => {
  it('a bare list of labels: none of the account\'s galleries drawn, said as could not be read', async () => {
    const w = new World(), a = w.filled(GROUP, 'Ours', 1), b2 = w.filled(SHORE, 'Shown', 1)
    w.profile(GROUP, { displayName: 'Tide pools', labels: ['!no-unauthenticated'] })
    const s = w.standIn(), { b, said } = await built(s, file(galleries(a, b2)))
    expect(b!.items.map(i => i.title)).toEqual(['Shown'])
    expect(said).toContain('board 1: the gallery named 1st is not read: its account\'s profile could not be read')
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
describe('N6: a minute that ends in the middle of a listing (Photos)', () => {
  it.each([59_700, 60_001])('at %i ms: the board\'s line says the time ran out, not that the account holds more', async at => {
    const w = new World(), g = w.gallery(GROUP, 'Deep'), mine = w.photo(GROUP, { alt: 'Found' })
    w.item(GROUP, g, mine.uri, 0, '2026-01-01T00:00:00Z')
    const other = w.gallery(GROUP, 'Other')
    for (let i = 0; i < 150; i++) w.put(GROUP, IT, { gallery: other, item: mine.uri, position: i, createdAt: '2026-12-05T00:00:00Z' }, '2026-12-05T00:00:00Z')
    const { s, restore } = minuteEndsMidListing(w.standIn(), at)
    try {
      const { b, said } = await built(s, file(galleries(g)))
      expect(b!.partial).toMatch(/time to read ran out/)
      expect(b!.partial).not.toMatch(/holds more/)
      expect(said.join('\n')).not.toMatch(/holds more/)
    } finally { restore() }
  }, 15_000)
})
