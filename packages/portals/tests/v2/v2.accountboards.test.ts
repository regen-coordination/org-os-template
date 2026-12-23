import { describe, expect, it } from 'vitest'
import { parseWallConfig } from '@org-os/portals/shape'
import { buildWall, type WallDeps } from '@org-os/portals/wall'
import { readAccountDatasets, readAccountReadingLists, READS_MAX, type AccountReader } from '@org-os/portals/sources/account'
import { WORDS } from '../../src/words.ts'
import { admit } from '@org-os/portals/membrane'

/** Line e, phase B, section 3 (16 Dec 2026): a links board of the account's reading lists and a cards board of its
 *  datasets, read through the account source's one guarded list, a page at a time. The account here is a fake reader
 *  that answers from a table: nothing is sent. Every account, address, record and name is invented. */
const DID = 'did:plc:abcdefghijklmnopqrstuvwx', OTHER = 'did:plc:zyxwvutsrqponmlkjihgfedc'
const ref = (uri: string) => ({ uri, cid: 'bafyreiexampleexampleexampleexampleexampleexampleexample' })
const sem = (c: string, rkey: string, did = DID) => `at://${did}/network.cosmik.${c}/${rkey}`
const list = (rkey: string, name: string) => ({ uri: sem('collection', rkey), value: { name, accessType: 'OPEN', createdAt: '2026-11-01T10:00:00.000Z' } })
const card = (rkey: string, url: string, title?: string) => ({ uri: sem('card', rkey), value: { type: 'URL', url, content: { url, metadata: title === undefined ? {} : { title } }, createdAt: '2026-11-02T10:00:00.000Z' } })
/** A link in the group's own repository; `by`: who added it, as the record says (another's is never drawn). */
const link = (rkey: string, inList: string, c: string, addedAt: string, by = DID) => ({ uri: sem('collectionLink', rkey), value: { collection: ref(sem('collection', inList)), card: ref(sem('card', c)), addedBy: by, addedAt } })
const dataset = (rkey: string, resource: string, publishedAt: string, o: object = {}, did = DID) => ({ uri: `at://${did}/cx.vmx.matadisco/${rkey}`, value: { resource, publishedAt, ...o } })

type Rec = { uri: string; value: Record<string, unknown> }
/** An account that answers listRecords a page at a time, from `held`, and says who it is with a profile. */
function account(held: Record<string, Rec[]>, pageLimit = 2) {
  const asked: string[] = []
  const reader: AccountReader = {
    pageLimit, listMaxBytes: 1 << 20,
    resolveDid: async () => ({ pds: 'https://pds.example.org' }),
    json: async url => {
      const u = new URL(url), c = u.searchParams.get('collection') ?? '', from = Number(u.searchParams.get('cursor') ?? 0), n = Number(u.searchParams.get('limit'))
      asked.push(`${c} ${from}`)
      const all = c.endsWith('.profile') ? [{ uri: `at://${DID}/${c}/self`, value: { name: 'Riverbend' } }] : held[c] ?? []
      return { json: { records: all.slice(from, from + n), ...(from + n < all.length ? { cursor: String(from + n) } : {}) } }
    },
  }
  return { reader, asked, deps: { fetch: (() => { throw new Error('no fetch') }) as unknown as typeof fetch, reader } }
}

const READING = {
  'network.cosmik.collection': [list('l1', 'Seed saving'), list('l2', 'Soil')],
  'network.cosmik.card': [card('c1', 'https://example.org/seeds', 'Saving seeds'), card('c2', 'https://www.example.org/compost'), card('c3', 'https://example.org/soil', 'Soil in winter')],
  'network.cosmik.collectionLink': [link('k1', 'l1', 'c1', '2026-11-10T10:00:00.000Z'), link('k2', 'l2', 'c2', '2026-11-12T10:00:00.000Z'), link('k3', 'l2', 'c3', '2026-11-21T10:00:00.000Z'),
    link('k4', 'l2', 'c3', '2026-11-29T10:00:00.000Z', OTHER)],
}
const DATASETS = { 'cx.vmx.matadisco': [
  dataset('a', 'https://data.example.org/river/2025.json', '2025-06-01T00:00:00Z', { tags: ['river'], preview: { url: 'https://data.example.org/river.png', mimeType: 'image/png' } }),
  dataset('b', 'https://data.example.org/seeds.json', '2026-11-20T00:00:00Z', { preview: { url: 'https://data.example.org/seeds.svg', mimeType: 'image/svg+xml' } }),
  dataset('c', 'https://data.example.org/soil.json', '2026-03-15T00:00:00Z', { tags: ['soil', 'Ana Example'] }),
] }

describe('the account source reads reading lists and datasets through its one list, a page at a time', () => {
  it('reading lists: every page of each kind, the account\'s own records only', async () => {
    const a = account(READING)
    const lists = await readAccountReadingLists(DID, a.deps)
    expect(lists.map(l => [l.name, l.links.map(k => k.url)])).toEqual([['Soil', ['https://example.org/soil', 'https://www.example.org/compost']], ['Seed saving', ['https://example.org/seeds']]])
    expect(a.asked).toContain('network.cosmik.collectionLink 2')
  })

  it('more than a page reads of one kind: nothing of it is drawn, and the build is told why', async () => {
    expect(READS_MAX).toBe(1000)
    const many = Array.from({ length: READS_MAX + 1 }, (_, i) => card(`c${i}`, `https://example.org/${i}`))
    await expect(readAccountReadingLists(DID, account({ ...READING, 'network.cosmik.card': many }, 100).deps)).rejects.toThrow(/more than 1,000 .*nothing of it is drawn/)
  })

  it('datasets: up to 1,000 read; past that, the newest of what was read, and it says it stopped', async () => {
    const got = await readAccountDatasets(DID, account(DATASETS).deps)
    expect(got.stopped).toBe(false); expect(got.datasets.map(d => d.metadata)).toEqual(['https://data.example.org/seeds.json', 'https://data.example.org/soil.json', 'https://data.example.org/river/2025.json'])
    const many = Array.from({ length: READS_MAX + 1 }, (_, i) => dataset(`d${i}`, `https://data.example.org/${i}.json`, '2026-01-01T00:00:00Z'))
    const a = account({ 'cx.vmx.matadisco': many }, 100), past = await readAccountDatasets(DID, a.deps)
    expect(past.stopped).toBe(true); expect(past.datasets.length).toBe(READS_MAX); expect(a.asked.filter(x => x.startsWith('cx.')).length).toBe(10)
  })
})

const file = (board: string) => parseWallConfig(`portal: 2\nstarter: group\nabout: "${DID}"\ntheme: linen\ncopy: { title: Riverbend, headline: H. }\nboards:\n${board}`, 'x')
const LINKS = file(`  - kind: links\n    heading: Reading\n    source: { account: { did: "${DID}", reads: reading-lists, limit: 2 } }\n`)
const CARDS = file(`  - kind: cards\n    heading: Datasets\n    source: { account: { did: "${DID}", reads: datasets, limit: 2 } }\n`)
const NOBODY = () => (t: string | undefined) => !/Ana Example|Soil in winter/.test(t ?? '')
const deps = (held: Record<string, Rec[]>, more: Partial<WallDeps> = {}) => { const said: string[] = []; return { said, deps: { ...account(held).deps, names: () => () => true, say: (s: string) => said.push(s), ...more } as WallDeps } }

describe('a links board of the account\'s reading lists', () => {
  it('is flat, the newest added first, each its list\'s name as meta, as many as its limit; another account\'s link is not there', async () => {
    const { deps: d } = deps(READING)
    const [b] = (await buildWall('/nowhere', LINKS, d)).boards
    expect(b!.items).toEqual([
      { title: 'Soil in winter', href: 'https://example.org/soil', date: '2026-11-21', meta: 'Soil' },
      { title: 'example.org', href: 'https://www.example.org/compost', date: '2026-11-12', meta: 'Soil' },
    ])
  })

  it('a title, or a list\'s name, the name check refuses is left out before the limit, and the build is told how many', async () => {
    const { deps: d, said } = deps(READING, { names: NOBODY })
    const [b] = (await buildWall('/nowhere', LINKS, d)).boards
    expect(b!.items.map(i => i.title)).toEqual(['example.org', 'Saving seeds'])
    expect(said).toContain('board 1: 1 of the account\'s 3 links is not drawn: the name check refused its title or its list\'s name')
  })

  it('a build given no name check refuses the board: a missing check is never no check', async () => {
    const { deps: d } = deps(READING, { names: undefined })
    await expect(buildWall('/nowhere', LINKS, d)).rejects.toThrow(/given no names list to check them against/)
  })
})

describe('a cards board of the account\'s datasets', () => {
  it('the newest first, as many as its limit; a tag the name check refuses is left off; no picture without the static build', async () => {
    const { deps: d } = deps(DATASETS, { names: NOBODY })
    const [b] = (await buildWall('/nowhere', CARDS, d)).boards
    expect(b!.items).toEqual([
      { title: 'data.example.org/seeds.json', href: 'https://data.example.org/seeds.json', date: '2026-11-20', caption: WORDS.en.toMetadata },
      { title: 'data.example.org/soil.json', href: 'https://data.example.org/soil.json', date: '2026-03-15', meta: 'soil', caption: WORDS.en.toMetadata },
    ])
    expect(b).not.toHaveProperty('partial')
  })

  it('the static build\'s picture is asked only for what the board draws, and an item keeps the path it was given', async () => {
    const asked: string[] = []
    const picture = async (p: { url: string; mimeType: string }) => { asked.push(p.url); return p.mimeType === 'image/png' ? `previews/${'b'.repeat(64)}.png` : undefined }
    const { deps: d } = deps(DATASETS, { picture })
    const wall = file(`  - kind: cards\n    heading: Datasets\n    source: { account: { did: "${DID}", reads: datasets, limit: 3 } }\n`)
    const [b] = (await buildWall('/nowhere', wall, d)).boards
    expect(asked).toEqual(['https://data.example.org/river.png'])
    expect(b!.items.map(i => i.preview)).toEqual([undefined, undefined, `previews/${'b'.repeat(64)}.png`])
  })

  it('an account with more than were read: the board says it draws the newest of what was read', async () => {
    const many = Array.from({ length: READS_MAX + 1 }, (_, i) => dataset(`d${i}`, `https://data.example.org/${i}.json`, '2026-01-01T00:00:00Z'))
    const { deps: d } = deps({ 'cx.vmx.matadisco': many })
    d.reader = { ...d.reader, pageLimit: 100 }
    const [b] = (await buildWall('/nowhere', CARDS, d)).boards
    expect(b!.partial).toBe(WORDS.en.newestOfRead(1000)); expect(b!.items.length).toBe(2)
  })
})

describe('the build\'s line of what the name check left out (p7D, 16 Dec 2026)', () => {
  it('is a count: it never repeats a refused title, list name or address', async () => {
    const REFUSED = ['Soil in winter', 'Seed saving', 'data.example.org/soil.json', 'Ana Example']
    const names = () => (t: string | undefined) => !REFUSED.some(r => (t ?? '').includes(r))
    const links = deps(READING, { names }), cards = deps(DATASETS, { names })
    await buildWall('/nowhere', LINKS, links.deps); await buildWall('/nowhere', file(`  - kind: cards\n    heading: Datasets\n    source: { account: { did: "${DID}", reads: datasets, limit: 3 } }\n`), cards.deps)
    const said = [...links.said, ...cards.said]
    expect(said).toEqual([
      'board 1: 2 of the account\'s 3 links are not drawn: the name check refused their title or their list\'s name',
      'board 1: 1 of the account\'s 3 datasets is not drawn: the name check refused its address',
    ])
    for (const r of REFUSED) expect(said.join('\n'), r).not.toContain(r)
  })
})

/** p7D, "0.4.7 AT a315c8c5, p7C's LAST PASS RULED" F1, on every board that cuts: a dataset's address is its title, cut at 60;
 *  the names check reads the whole address, so a listed name across the cut leaves the dataset out, never half drawn. */
describe('F1 on the datasets board (a guard): the names check reads the whole address before the cut', () => {
  it('a listed name lying across the cut: the dataset is left out and counted', async () => {
    const resource = `https://data.example.org/${'a'.repeat(38)}/Listed-Person/data.json` // the name from character 56: across the cut at 60
    const names = () => (t: string | undefined) => !(t ?? '').includes('Listed-Person')
    const { deps: d, said } = deps({ 'cx.vmx.matadisco': [dataset('z', resource, '2026-11-01T00:00:00Z')] }, { names })
    expect((await buildWall('/nowhere', CARDS, d)).boards.flatMap(b => b.items)).toEqual([])
    // a guard: the page's own check reads each item's whole address too, so this holds already
    expect(said.join('\n')).toMatch(/is not drawn/)
  })
})

/** Show rule 0.5.0 (p7D, 'LINE 4, YOUR FOUR ASKS, RULED' (1)): the account's two reads ask the show rule for each collection
 *  they read, and a collection it does not list gives nothing; the ten readings it now lists are drawn by their own boards
 *  only, never by an account board's collection, the account path or the index path. */
const OWN_BOARD_ONLY = ['app.bsky.feed.post', 'social.grain.gallery', 'social.grain.photo', 'social.grain.gallery.item', 'buzz.bookhive.book',
  'network.cosmik.collection', 'network.cosmik.card', 'network.cosmik.collectionLink', 'network.cosmik.collectionLinkRemoval', 'cx.vmx.matadisco', 'site.standard.document', 'site.standard.publication']
describe('show rule 0.5.0: the two reads ask the show rule; its new readings are their own boards\' only', () => {
  it('datasets: a show rule that does not list Matadisco reads nothing of it and gives nothing', async () => {
    const a = account(DATASETS)
    const got = await readAccountDatasets(DID, { ...a.deps, mayDraw: (c: string) => c !== 'cx.vmx.matadisco' } as never)
    expect(got.datasets).toEqual([]); expect(a.asked.filter(x => x.startsWith('cx.'))).toEqual([])
  })
  it('reading lists: a collection the show rule does not list is not read, and gives nothing', async () => {
    const a = account(READING)
    const lists = await readAccountReadingLists(DID, { ...a.deps, mayDraw: (c: string) => c !== 'network.cosmik.card' } as never)
    expect(a.asked.filter(x => x.startsWith('network.cosmik.card'))).toEqual([])
    expect(lists.flatMap(l => l.links)).toEqual([])
  })
  it('an account board may not name any of them as its collection: each is read by its own board only', () => {
    for (const c of OWN_BOARD_ONLY) expect(() => parseWallConfig(`portal: 2\nstarter: group\nabout: "${DID}"\ntheme: linen\ncopy: { title: T, headline: H. }\nboards:\n  - kind: notes\n    source: { account: { did: "${DID}", collection: ${c}, limit: 5 } }\n`, 'x'), c).toThrow(/is read by (its own|a writing) board only/)
  })
  it.each(['on the account', 'published to the index'] as const)('none of them is drawn when read %s, whatever it carries', (why) => {
    for (const c of OWN_BOARD_ONLY) expect(admit(why, { member: { name: 'Riverbend', did: DID }, collection: c, uri: `at://${DID}/${c}/3mxaaaaaaaaa2`, record: { text: 'Hello', title: 'A title', public_use: 'reviewed-for-explanation', createdAt: '2026-12-01T00:00:00Z' } }), c).toBeNull()
  })
})
