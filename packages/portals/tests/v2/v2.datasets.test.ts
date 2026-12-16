import { describe, expect, it } from 'vitest'
// a new file, not yet in the package's exports (phase A adds no line to an existing file): asked for by its path
import { DATASETS_COLLECTION, datasetsOf, readDatasets, type Held } from '../../src/sources/datasets.ts'

/** Line e, phase A (16 Dec 2026): the datasets an account points to with Matadisco records (`cx.vmx.matadisco`, read at
 *  source on github.com/ipfs-fdn/matadisco at 11fad3e2). The reader is handed the records; it reads nothing itself, and
 *  no more than the limit it is given. Every account, address, record and tag here is invented. */
const DID = 'did:plc:abcdefghijklmnopqrstuvwx', OTHER = 'did:plc:zyxwvutsrqponmlkjihgfedc'
const at = (rkey: string, did = DID) => `at://${did}/cx.vmx.matadisco/${rkey}`
const record = (rkey: string, resource: string, publishedAt: string, o: object = {}): Held => ({ uri: at(rkey), value: { $type: 'cx.vmx.matadisco', resource, publishedAt, ...o } })

const ACCOUNT = [
  record('river-survey-2025', 'https://data.example.org/river/2025.json', '2025-06-01T00:00:00Z', { tags: ['river', 'survey'] }),
  record('3kexampleaaa2', 'https://data.example.org/seeds/catalogue.json', '2026-11-20T09:30:00Z', { tags: ['seeds'] }),
  record('soil-2026', 'https://data.example.org/soil/2026.json', '2026-03-15T00:00:00+01:00'),
]
const all = (records: Held[]) => datasetsOf(DID, records, 100).datasets
const addresses = (records: Held[]) => all(records).map(d => d.metadata)

describe('datasets, read from an account\'s Matadisco records', () => {
  it('are its records, the newest published first, whatever their record keys say', () => {
    expect(addresses(ACCOUNT)).toEqual([
      'https://data.example.org/seeds/catalogue.json',
      'https://data.example.org/soil/2026.json',
      'https://data.example.org/river/2025.json',
    ])
  })

  it('one is its record\'s address, its metadata\'s https address, when it was published, its tags and its preview: nothing else', () => {
    const got = all([record('a', 'https://data.example.org/a.json', '2026-01-01T00:00:00Z', {
      tags: ['seeds', 'PRIVATE-TAG-'.padEnd(201, 'x'), '', ' commons ', 7, 'seeds'],
      preview: { mimeType: 'image/png', url: 'https://data.example.org/a.png' },
      stac: { $type: 'org.example.stac', title: 'PRIVATE-MARKER' },
    })])
    expect(got).toEqual([{ uri: at('a'), metadata: 'https://data.example.org/a.json', published: '2026-01-01T00:00:00Z', tags: ['seeds', 'commons'], preview: { url: 'https://data.example.org/a.png', mimeType: 'image/png' } }])
    for (const left of ['PRIVATE', 'stac', '$type']) expect(JSON.stringify(got), `${left} is not read`).not.toContain(left)
  })

  it('a preview is a picture of one of five kinds at an https address; any other and the dataset stays with no preview', () => {
    const one = (preview: unknown) => all([record('p', 'https://data.example.org/p.json', '2026-01-01T00:00:00Z', { preview })])
    for (const mimeType of ['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/avif']) expect(one({ mimeType, url: 'https://data.example.org/p.img' })[0]!.preview).toEqual({ url: 'https://data.example.org/p.img', mimeType })
    for (const preview of [
      { mimeType: 'image/png', url: 'http://data.example.org/p.png' },
      { mimeType: 'image/png', url: 'data:image/png;base64,AAAA' },
      { mimeType: 'image/svg+xml', url: 'https://data.example.org/p.svg' },
      { url: 'https://data.example.org/p.png' },
      { mimeType: 'image/png' },
      { mimeType: 'application/json', url: 'https://data.example.org/p.json' },
      'https://data.example.org/p.png',
    ]) {
      const got = one(preview)
      expect(got.map(d => d.metadata), JSON.stringify(preview)).toEqual(['https://data.example.org/p.json'])
      expect(got[0], JSON.stringify(preview)).not.toHaveProperty('preview')
    }
  })

  it('at most the first twenty tags are read, and a record with none says none', () => {
    const tags = Array.from({ length: 25 }, (_, i) => `tag-${i}`)
    const [many, none] = all([record('m', 'https://data.example.org/m.json', '2026-02-01T00:00:00Z', { tags }), record('n', 'https://data.example.org/n.json', '2026-01-01T00:00:00Z', { tags: 'seeds' })])
    expect(many!.tags).toEqual(tags.slice(0, 20))
    expect(none).not.toHaveProperty('tags')
  })

  it('a resource that is not an https address, a day that is not one, and a record with neither are not read', () => {
    expect(addresses([...ACCOUNT,
      record('p', 'http://data.example.org/plain.json', '2026-12-01T00:00:00Z'),
      record('i', 'ipfs://bafyexampleexample', '2026-12-01T00:00:00Z'),
      record('j', 'javascript:alert(1)', '2026-12-01T00:00:00Z'),
      record('s', 'https://data.example.org/has space.json', '2026-12-01T00:00:00Z'),
      record('d', 'https://data.example.org/undated.json', 'last week'),
      record('e', 'https://data.example.org/no-day.json', ''),
      { uri: at('x'), value: {} },
    ])).toEqual(addresses(ACCOUNT))
  })

  it('reads only records that sit in the group\'s own account: one from a second account never shows', () => {
    expect(addresses([...ACCOUNT, { ...record('o', 'https://data.example.org/elsewhere.json', '2026-12-10T00:00:00Z'), uri: at('o', OTHER) }, { ...record('t', 'https://data.example.org/typed.json', '2026-12-10T00:00:00Z'), uri: `at://${DID}/org.example.other/t` }])).toEqual(addresses(ACCOUNT))
  })

  it('two records that point to one resource are one dataset, the one published last', () => {
    const got = all([...ACCOUNT, record('again', 'https://data.example.org/river/2025.json', '2026-12-01T00:00:00Z', { tags: ['river', 'again'] })])
    expect(got.map(d => d.metadata)).toEqual(['https://data.example.org/river/2025.json', 'https://data.example.org/seeds/catalogue.json', 'https://data.example.org/soil/2026.json'])
    expect(got[0]).toEqual({ uri: at('again'), metadata: 'https://data.example.org/river/2025.json', published: '2026-12-01T00:00:00Z', tags: ['river', 'again'] })
  })

  it('an account with no Matadisco records has no datasets, and its read did not stop short', () => {
    expect(datasetsOf(DID, [], 100)).toEqual({ datasets: [], stopped: false })
  })
})

describe('the read is bounded', () => {
  it('reads no more records than its limit, and says it stopped there; newest first is within what was read', () => {
    expect(datasetsOf(DID, ACCOUNT, 3)).toEqual({ datasets: all(ACCOUNT), stopped: false })
    const two = datasetsOf(DID, ACCOUNT, 2)
    expect(two.stopped).toBe(true)
    expect(two.datasets.map(d => d.metadata)).toEqual(['https://data.example.org/seeds/catalogue.json', 'https://data.example.org/river/2025.json'])
    expect(datasetsOf(DID, ACCOUNT, 3, true).stopped, 'the host said there is more').toBe(true)
  })

  it('a limit that is not a whole number above nought is refused', () => {
    for (const limit of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) expect(() => datasetsOf(DID, ACCOUNT, limit), String(limit)).toThrow(RangeError)
  })
})

describe('reading them is handed in', () => {
  it('asks the reader it is given for Matadisco records once, no more than the limit, and reaches nothing else', async () => {
    const asked: [string, number][] = []
    const list = async (collection: string, limit: number) => { asked.push([collection, limit]); return { records: collection === DATASETS_COLLECTION ? ACCOUNT.slice(0, limit) : [], more: limit < ACCOUNT.length } }
    expect(await readDatasets(DID, list, 100)).toEqual(datasetsOf(DID, ACCOUNT, 100))
    expect(await readDatasets(DID, list, 2)).toEqual({ datasets: datasetsOf(DID, ACCOUNT, 2).datasets, stopped: true })
    expect(asked).toEqual([[DATASETS_COLLECTION, 100], [DATASETS_COLLECTION, 2]])
    expect(DATASETS_COLLECTION).toBe('cx.vmx.matadisco')
  })
})
