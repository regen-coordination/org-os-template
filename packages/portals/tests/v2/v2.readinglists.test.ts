import { describe, expect, it } from 'vitest'
// a new file, not yet in the package's exports (phase A adds no line to an existing file): asked for by its path
import { READING_LIST_COLLECTIONS, readingListsOf, readReadingLists, type Held } from '../../src/sources/readingLists.ts'

/** Line e, phase A (16 Dec 2026): the links an account gathered in Semble (`network.cosmik.*`, read at source on
 *  tangled.org/cosmik.network/semble at 7ef2e112), as reading lists. The reader is handed the records; it reads nothing
 *  itself. Every account, address, record and name here is invented. */
const DID = 'did:plc:abcdefghijklmnopqrstuvwx', OTHER = 'did:plc:zyxwvutsrqponmlkjihgfedc'
const at = (collection: string, rkey: string, did = DID) => `at://${did}/network.cosmik.${collection}/${rkey}`
const ref = (uri: string) => ({ uri, cid: 'bafyreiexampleexampleexampleexampleexampleexampleexample' })
const list = (rkey: string, name: string, o: object = {}): Held => ({ uri: at('collection', rkey), value: { $type: 'network.cosmik.collection', name, accessType: 'OPEN', createdAt: '2026-11-01T10:00:00.000Z', ...o } })
const card = (rkey: string, url: string, o: object = {}): Held => ({ uri: at('card', rkey), value: { $type: 'network.cosmik.card', type: 'URL', url, content: { $type: 'network.cosmik.card#urlContent', url, metadata: { title: `Page ${rkey}`, siteName: 'Example', imageUrl: `https://example.org/${rkey}.png`, author: 'PRIVATE-MARKER' } }, createdAt: '2026-11-02T10:00:00.000Z', ...o } })
const link = (rkey: string, collection: string, cardUri: string, addedAt: string, o: object = {}): Held => ({ uri: at('collectionLink', rkey), value: { $type: 'network.cosmik.collectionLink', collection: ref(collection), card: ref(cardUri), addedBy: DID, addedAt, ...o } })

const SEEDS = at('collection', 'l1'), SOIL = at('collection', 'l2'), CLOSED = at('collection', 'l3')
/** Two open lists that share one card, and a closed one (accessType says who may add to it, not who may read it). */
const ACCOUNT = {
  'network.cosmik.collection': [list('l1', 'Seed saving'), list('l2', 'Soil'), list('l3', 'Kept close', { accessType: 'CLOSED', collaborators: [OTHER] })],
  'network.cosmik.card': [card('c1', 'https://example.org/seeds'), card('c2', 'https://example.org/both'), card('c3', 'https://example.org/soil'), card('c4', 'https://example.org/closed')],
  'network.cosmik.collectionLink': [
    link('k1', SEEDS, at('card', 'c1'), '2026-11-10T10:00:00.000Z'),
    link('k2', SEEDS, at('card', 'c2'), '2026-11-12T10:00:00.000Z'),
    link('k3', SOIL, at('card', 'c2'), '2026-11-20T10:00:00.000Z'),
    link('k4', SOIL, at('card', 'c3'), '2026-11-21T10:00:00.000Z'),
    link('k5', CLOSED, at('card', 'c4'), '2026-11-30T10:00:00.000Z'),
  ],
}
const urls = (lists: ReturnType<typeof readingListsOf>) => lists.map(l => [l.name, l.links.map(k => k.url)])

describe('reading lists, read from an account\'s Semble records', () => {
  it('are its lists, open and closed, the newest first, each with its links the newest first; one card sits in both', () => {
    expect(urls(readingListsOf(DID, ACCOUNT))).toEqual([
      ['Kept close', ['https://example.org/closed']],
      ['Soil', ['https://example.org/soil', 'https://example.org/both']],
      ['Seed saving', ['https://example.org/both', 'https://example.org/seeds']],
    ])
  })

  it('a link is its page\'s title, its https address and when it was added: no picture, nothing of who wrote the page', () => {
    const [, soil] = readingListsOf(DID, ACCOUNT)
    expect(soil).toEqual({ uri: SOIL, name: 'Soil', date: '2026-11-21T10:00:00.000Z', links: [
      { uri: at('card', 'c3'), url: 'https://example.org/soil', title: 'Page c3', added: '2026-11-21T10:00:00.000Z' },
      { uri: at('card', 'c2'), url: 'https://example.org/both', title: 'Page c2', added: '2026-11-20T10:00:00.000Z' },
    ] })
    const all = JSON.stringify(readingListsOf(DID, ACCOUNT))
    for (const left of ['PRIVATE-MARKER', '.png', 'image', 'Example']) expect(all, `${left} is not read`).not.toContain(left)
  })

  it('an address that is not https is dropped, and its link with it', () => {
    const got = readingListsOf(DID, { ...ACCOUNT,
      'network.cosmik.card': [...ACCOUNT['network.cosmik.card'], card('h1', 'http://example.org/plain'), card('h2', 'javascript:alert(1)'), card('h3', 'https://example.org/has space')],
      'network.cosmik.collectionLink': [...ACCOUNT['network.cosmik.collectionLink'], ...['h1', 'h2', 'h3'].map((c, i) => link(`kh${i}`, SOIL, at('card', c), '2026-12-05T10:00:00.000Z'))],
    })
    expect(urls(got)).toEqual(urls(readingListsOf(DID, ACCOUNT)))
  })

  it('a link its list\'s keeper took out is not read, and a list left with nothing is not either', () => {
    const removed = { ...ACCOUNT, 'network.cosmik.collectionLinkRemoval': [
      { uri: at('collectionLinkRemoval', 'r0'), value: { collection: ref(CLOSED), removedLink: ref(at('collectionLink', 'k5')), removedAt: '2026-12-01T10:00:00.000Z' } },
      { uri: at('collectionLinkRemoval', 'r1'), value: { collection: ref(SOIL), removedLink: ref(at('collectionLink', 'k3')), removedAt: '2026-11-25T10:00:00.000Z' } },
      { uri: at('collectionLinkRemoval', 'r2'), value: { collection: ref(SEEDS), removedLink: ref(at('collectionLink', 'k1')), removedAt: '2026-11-25T10:00:00.000Z' } },
      { uri: at('collectionLinkRemoval', 'r3'), value: { collection: ref(SEEDS), removedLink: ref(at('collectionLink', 'k2')), removedAt: '2026-11-25T10:00:00.000Z' } },
    ] }
    expect(urls(readingListsOf(DID, removed))).toEqual([['Soil', ['https://example.org/soil']]])
  })

  it('reads only records that sit in the group\'s own account: a link from a second account into its open list never shows', () => {
    const got = readingListsOf(DID, { ...ACCOUNT,
      'network.cosmik.collection': [...ACCOUNT['network.cosmik.collection'], { ...list('x1', 'Not its own'), uri: at('collection', 'x1', OTHER) }],
      'network.cosmik.card': [...ACCOUNT['network.cosmik.card'], { ...card('x2', 'https://example.org/elsewhere'), uri: at('card', 'x2', OTHER) }],
      'network.cosmik.collectionLink': [...ACCOUNT['network.cosmik.collectionLink'],
        link('k6', SEEDS, at('card', 'x2', OTHER), '2026-12-01T10:00:00.000Z'),
        link('k7', SEEDS, at('card', 'c3'), '2026-12-02T10:00:00.000Z', { addedBy: OTHER }),
        link('k8', at('collection', 'x1', OTHER), at('card', 'c1'), '2026-12-03T10:00:00.000Z'),
        { ...link('k14', SEEDS, at('card', 'c3'), '2026-12-04T10:00:00.000Z', { addedBy: OTHER }), uri: at('collectionLink', 'k14', OTHER) }],
      'network.cosmik.collectionLinkRemoval': [{ uri: at('collectionLinkRemoval', 'x3', OTHER), value: { collection: ref(SOIL), removedLink: ref(at('collectionLink', 'k4')), removedAt: '2026-12-05T10:00:00.000Z' } }],
    })
    expect(urls(got)).toEqual(urls(readingListsOf(DID, ACCOUNT)))
  })

  it('a card is a link only when it is one: a note card (a person\'s own words), a card with no address, a list with no name, a link with no day are not read', () => {
    const got = readingListsOf(DID, { ...ACCOUNT,
      'network.cosmik.collection': [...ACCOUNT['network.cosmik.collection'], list('l4', '  '), list('l5', 'Notes only')],
      'network.cosmik.card': [...ACCOUNT['network.cosmik.card'],
        { uri: at('card', 'n1'), value: { type: 'NOTE', content: { text: 'PRIVATE-MARKER' }, url: 'https://example.org/noted' } },
        { uri: at('card', 'n2'), value: { type: 'URL', content: { metadata: {} } } }],
      'network.cosmik.collectionLink': [...ACCOUNT['network.cosmik.collectionLink'],
        link('k9', at('collection', 'l4'), at('card', 'c1'), '2026-12-01T10:00:00.000Z'),
        link('k10', at('collection', 'l5'), at('card', 'n1'), '2026-12-01T10:00:00.000Z'),
        link('k11', at('collection', 'l5'), at('card', 'n2'), '2026-12-01T10:00:00.000Z'),
        link('k12', SEEDS, at('card', 'c3'), 'yesterday')],
    })
    expect(urls(got)).toEqual(urls(readingListsOf(DID, ACCOUNT)))
    expect(JSON.stringify(got)).not.toContain('PRIVATE-MARKER')
  })

  it('a card added twice to one list is one link there', () => {
    const got = readingListsOf(DID, { ...ACCOUNT, 'network.cosmik.collectionLink': [...ACCOUNT['network.cosmik.collectionLink'], link('k13', SOIL, at('card', 'c3'), '2026-11-22T10:00:00.000Z')] })
    expect(got[1]!.links.map(k => k.url)).toEqual(['https://example.org/soil', 'https://example.org/both'])
  })

  it('an account with no Semble records has no reading lists', () => {
    expect(readingListsOf(DID, {})).toEqual([])
  })
})

describe('reading them is handed in', () => {
  it('asks the reader it is given for the four kinds of Semble record, each once, and reaches nothing else', async () => {
    const asked: string[] = []
    const got = await readReadingLists(DID, async collection => { asked.push(collection); return (ACCOUNT as Record<string, Held[]>)[collection] ?? [] })
    expect([...asked].sort()).toEqual([...READING_LIST_COLLECTIONS].sort())
    expect(READING_LIST_COLLECTIONS).toEqual(['network.cosmik.collection', 'network.cosmik.collectionLink', 'network.cosmik.collectionLinkRemoval', 'network.cosmik.card'])
    expect(got).toEqual(readingListsOf(DID, ACCOUNT))
  })
})
