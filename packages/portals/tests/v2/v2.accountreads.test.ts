import { describe, expect, it } from 'vitest'
import { parseWallConfig } from '@org-os/portals/shape'
import { admit, isNoteItem, whyOf } from '@org-os/portals/membrane'
import { WORDS } from '../../src/words.ts'

/** Line e, phase B (16 Dec 2026, p7D's brief of 02:33Z): an account's reading lists on a links board and its datasets on
 *  a cards board, said in the portal file by `reads`. Every account, address, record and name here is invented. */
const DID = 'did:plc:abcdefghijklmnopqrstuvwx'
const file = (board: string) => parseWallConfig(`portal: 2\nstarter: group\nabout: "${DID}"\ntheme: linen\ncopy: { title: Riverbend, headline: H. }\nboards:\n${board}`, 'x')
const board = (kind: string, account: string) => `  - kind: ${kind}\n    heading: H\n    source: { account: { did: "${DID}", ${account} } }\n`

describe('the portal file says what an account board reads', () => {
  it('a links board reads the account\'s reading lists, and a cards board its datasets, with a limit', () => {
    expect(file(board('links', 'reads: reading-lists, limit: 8')).boards[0]!.source).toEqual({ account: { did: DID, reads: 'reading-lists', limit: 8 } })
    expect(file(board('cards', 'reads: datasets, limit: 6')).boards[0]!.source).toEqual({ account: { did: DID, reads: 'datasets', limit: 6 } })
    expect(file(board('cards', 'reads: datasets')).boards[0]!.source).toEqual({ account: { did: DID, reads: 'datasets', limit: 10 } })
  })

  it('reads is one of the two, and never Semble\'s or Matadisco\'s own names', () => {
    for (const reads of ['semble', 'network.cosmik.collection', 'matadisco', 'cx.vmx.matadisco', 'collections', '7']) expect(() => file(board('links', `reads: ${reads}`)), reads).toThrow(/reads/)
  })

  it('reading lists only on a links board, datasets only on a cards board', () => {
    expect(() => file(board('cards', 'reads: reading-lists'))).toThrow(/reading-lists.*links/)
    expect(() => file(board('links', 'reads: datasets'))).toThrow(/datasets.*cards/)
    expect(() => file(board('notes', 'reads: datasets'))).toThrow(/datasets.*cards/)
  })

  it('reads with a collection or subjects on the same source is refused, by name', () => {
    expect(() => file(board('links', 'reads: reading-lists, collection: org.example.thing'))).toThrow(/reads.*collection/)
    expect(() => file(board('cards', 'reads: datasets, subjects: 3'))).toThrow(/subjects/)
  })

  it('a links or cards board reads an account only through reads', () => {
    expect(() => file(board('links', 'limit: 8'))).toThrow(/reads: reading-lists/)
    expect(() => file(board('cards', 'collection: org.orgosnetwork.need'))).toThrow(/reads: datasets/)
  })

  it('the account is still the portal\'s own', () => {
    expect(() => file(board('links', 'reads: reading-lists').replace(DID, 'did:plc:zyxwvutsrqponmlkjihgfedc'))).toThrow(/own account/)
  })

  it('an account board with no reads is read as before', () => {
    expect(file(board('notes', 'limit: 8')).boards[0]!.source).toEqual({ account: { did: DID, limit: 8 } })
  })
})

const SHA = 'a'.repeat(64)
describe('a reading list\'s link, admitted', () => {
  const link = (o: object = {}) => ({ uri: 'at://x/network.cosmik.card/c1', url: 'https://example.org/seeds', title: 'Saving seeds', added: '2026-11-21T10:00:00.000Z', ...o })
  it('is the page\'s title, its address, the day it was added and the list\'s name, as written', () => {
    const it = admit('a reading list on the account', { list: 'Seed saving', link: link() })
    expect(it).toEqual({ title: 'Saving seeds', href: 'https://example.org/seeds', date: '2026-11-21', meta: 'Seed saving' })
    expect(whyOf(it!)).toBe('a reading list on the account')
    expect(isNoteItem(it!), 'not a note: its checks are its board\'s').toBe(false)
  })
  it('with no title, the address\'s host', () => {
    expect(admit('a reading list on the account', { list: 'Soil', link: link({ title: undefined, url: 'https://www.example.org/a/b' }) })!.title).toBe('example.org')
  })
  it('an address that is not https, or has no name for its host, is not admitted', () => {
    for (const url of ['http://example.org/a', 'https://93.184.216.34/a', 'https://example.org:8443/a', 'javascript:alert(1)', 'https://user:pw@example.org/a']) expect(admit('a reading list on the account', { list: 'Soil', link: link({ url }) }), url).toBeNull()
  })
})

describe('a dataset, admitted', () => {
  const dataset = (o: object = {}) => ({ uri: 'at://x/cx.vmx.matadisco/d1', metadata: 'https://data.example.org/river/2025.json', published: '2026-03-15T00:00:00+01:00', tags: ['river', 'survey', 'water', 'fourth'], ...o })
  it('is its metadata\'s host and path, a link to it that says so, its day, and three of its tags', () => {
    expect(admit('a dataset on the account', { dataset: dataset() })).toEqual({ title: 'data.example.org/river/2025.json', href: 'https://data.example.org/river/2025.json', date: '2026-03-15', meta: 'river · survey · water', caption: WORDS.en.toMetadata })
    expect(WORDS.en.toMetadata).toBe('The link leads to this dataset\'s metadata.')
  })
  it('a long address is cut, and says it was', () => {
    const got = admit('a dataset on the account', { dataset: dataset({ metadata: `https://data.example.org/${'x'.repeat(100)}.json` }) })!
    expect(got.title!.length).toBe(60); expect(got.title!.endsWith('…')).toBe(true); expect(got.href).toBe(`https://data.example.org/${'x'.repeat(100)}.json`)
  })
  it('its picture is a file of the build it was copied into, never an outside address, and never its image', () => {
    expect(admit('a dataset on the account', { dataset: dataset(), preview: `previews/${SHA}.png` })!.preview).toBe(`previews/${SHA}.png`)
    for (const preview of ['https://data.example.org/p.png', `/previews/${SHA}.png`, `previews/${SHA}.svg`, '../p.png', `previews/${SHA.slice(1)}.png`]) {
      const got = admit('a dataset on the account', { dataset: dataset(), preview })!
      expect(got, preview).not.toHaveProperty('preview'); expect(got, preview).not.toHaveProperty('image')
    }
  })
  it('a metadata address that is not https is not admitted; no tags, no meta', () => {
    expect(admit('a dataset on the account', { dataset: dataset({ metadata: 'ipfs://bafy' }) })).toBeNull()
    expect(admit('a dataset on the account', { dataset: dataset({ tags: undefined }) })).not.toHaveProperty('meta')
  })
})

describe('the board\'s one sentence when an account holds more datasets than were read', () => {
  it('says the newest of how many read, and never all or a total', () => {
    expect(WORDS.en.newestOfRead(1000)).toBe('The newest of the first 1,000 datasets read from the account: it holds more than were read.')
  })
})
