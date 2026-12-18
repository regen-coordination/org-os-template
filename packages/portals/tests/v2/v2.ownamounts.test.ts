import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parseWallConfig } from '@org-os/portals/shape'
import { buildWall, type WallDeps } from '@org-os/portals/wall'
import type { AccountReader } from '@org-os/portals/sources/account'
import { DISK } from '../../src/disk.ts'
import { openIndex } from '../../src/sources/index.ts'
import { mkdtempSync } from './made.ts'

/** A group's own amount titles, preview only (0.4.2 item 3, ruled by p7D on 18 Dec 2026 from a pilot's finding 7, on Luiz's
 *  answer 'Preview only'): with `own_amounts: preview` in its file, a group's own notes whose titles state an amount are left
 *  out of a public build and drawn in a preview; left out are counted by the board's place, never named, as another's are.
 *  Without the key, as released: a group's own are drawn, and a public build does not refuse. Every name here is invented. */
const n = (id: string, title: string, day: string) => {
  const note = { id, title, public_use: 'reviewed-for-explanation', maturity: 'reviewed', last_reviewed: day }
  return { own: note, published: note }
}
const NOTES = [
  n('a', 'A seed fund of €5,000', '2026-12-05'), n('b', 'Kiln repair needs $300', '2026-12-04'),
  n('c', 'A seed room', '2026-12-03'), n('d', 'Soil notes', '2026-12-02'), n('e', 'A tool library', '2026-12-01'),
]
function library() {
  const r = mkdtempSync(join(tmpdir(), 'portals-own-amounts-'))
  for (const d of ['data/kb', 'public/api']) mkdirSync(join(r, d), { recursive: true })
  writeFileSync(join(r, 'data', 'kb', 'resource.yaml'), JSON.stringify({ entries: Object.fromEntries(NOTES.map(x => [x.own.id, x.own])) }))
  writeFileSync(join(r, 'public', 'api', 'resource.json'), JSON.stringify({ items: NOTES.map(x => x.published) }))
  return r
}
const OWN = `did:plc:${'ownamounts'.padEnd(24, 'a')}`
function snapshot() {
  const dir = mkdtempSync(join(tmpdir(), 'portals-own-amounts-ix-')); mkdirSync(join(dir, 'records'))
  const t = JSON.stringify({ collection: 'xyz.example.kb.encyclopediaEntry', records: NOTES.map((x, i) => ({ uri: `at://${OWN}/xyz.example.kb.encyclopediaEntry/${i}`, did: OWN, value: { title: x.own.title, domain: 'seeds', public_use: 'ok-with-caveat', createdAt: `${x.own.last_reviewed}T00:00:00Z` } })) })
  writeFileSync(join(dir, 'records', 'notes.json'), t)
  writeFileSync(join(dir, 'snapshot.json'), JSON.stringify({ readAt: new Date().toISOString(), accounts: [{ name: 'Seed Library', did: OWN }], files: { 'records/notes.json': createHash('sha256').update(t).digest('hex') } }))
  return dir
}
const unread = new Proxy({}, { get: () => () => { throw new Error('read an account') } }) as unknown as AccountReader
const file = (key: string, board: string, starter = 'library') =>
  parseWallConfig(`portal: 2\nstarter: ${starter}\nabout: "${OWN}"\ntheme: meadow\n${key}copy: { title: Seed Library, headline: H. }\nboards:\n${board}`, 'ownamounts')
const LIBRARY = '  - kind: collections\n    heading: Its notes\n    source: { library: { own: true, limit: 3 } }\n'
const INDEX = `  - kind: notes\n    heading: Its notes\n    source: { index: { limit: 3, member: "${OWN}" } }\n`
const KEY = 'own_amounts: preview\n'
async function build(key: string, board: string, o: Partial<WallDeps> = {}) {
  const said: string[] = [], counted: string[] = []
  const m = await buildWall(library(), file(key, board), { fetch: (() => { throw new Error('fetched') }) as unknown as typeof fetch, reader: unread, disk: DISK, names: () => () => true,
    say: s => said.push(s), amounts: (h, k) => counted.push(`${h}: ${k}`), ...o })
  return { titles: m.boards[0]?.items.map(i => i.title) ?? [], texts: m.boards[0]?.items.map(i => i.text) ?? [], said, counted, shown: JSON.stringify(m) }
}

describe('a group\'s own amount titles, preview only (own_amounts: preview)', () => {
  it('the file says it with one key and one value; any other value is refused in a sentence', () => {
    expect(file(KEY, LIBRARY).ownAmounts).toBe('preview')
    expect(file('', LIBRARY).ownAmounts).toBeUndefined()
    expect(() => file('own_amounts: public\n', LIBRARY)).toThrow(/own_amounts/)
  })
  it('a public build leaves the group\'s own amount titles out of its own library, fills the board from the rest, and counts them by the board\'s place', async () => {
    const { titles, counted, said, shown } = await build(KEY, LIBRARY)
    expect(titles).toEqual(['A seed room', 'Soil notes', 'A tool library'])
    expect(counted).toEqual(['board 1: 2'])
    for (const gone of ['€5,000', '$300']) expect(shown).not.toContain(gone)
    expect(said.join('\n')).not.toMatch(/seed fund|kiln/i)
  })
  it('a preview draws them', async () => {
    const { titles, counted } = await build(KEY, LIBRARY, { preview: true })
    expect(titles).toEqual(['A seed fund of €5,000', 'Kiln repair needs $300', 'A seed room'])
    expect(counted).toEqual([])
  })
  it('without the key, as released: a public build draws them and does not refuse', async () => {
    const { titles, counted } = await build('', LIBRARY)
    expect(titles).toEqual(['A seed fund of €5,000', 'Kiln repair needs $300', 'A seed room'])
    expect(counted).toEqual([])
  })
  it('an index board of the page\'s own account: the same, public and preview', async () => {
    const pub = await build(KEY, INDEX, { index: openIndex(snapshot()) })
    // an index board draws a note's title as its text (its title is the kind of note)
    expect(pub.texts).toEqual(['A seed room', 'Soil notes', 'A tool library'])
    expect(pub.counted).toEqual(['board 1: 2'])
    const pre = await build(KEY, INDEX, { index: openIndex(snapshot()), preview: true })
    expect(pre.texts).toEqual(['A seed fund of €5,000', 'Kiln repair needs $300', 'A seed room'])
    const without = await build('', INDEX, { index: openIndex(snapshot()) })
    expect(without.texts).toEqual(['A seed fund of €5,000', 'Kiln repair needs $300', 'A seed room'])
  })
  it('the starters that draw a group\'s own notes carry the key as a hint line', () => {
    for (const s of ['group', 'library', 'collection']) {
      const text = readFileSync(new URL(`../../starters/${s}.yaml`, import.meta.url), 'utf8')
      expect(text, s).toMatch(/^# own_amounts: preview\b/m)
    }
  })
})

/** The cold read's F1 on 0.4.2 (p7D, 18 Dec 2026, 'THE COLD READ ON 0.4.2, RULED'): an account board of the page's own
 *  account that names a note collection drew its own amount titles in a public build with the key, uncounted. Both of
 *  the account board's ways are held here: naming a collection, and reading every note collection the account holds. */
describe('own_amounts on an account board of the page\'s own account', () => {
  const COLL = 'xyz.example.kb.encyclopediaEntry'
  const recs = NOTES.map((x, i) => ({ uri: `at://${OWN}/${COLL}/${i}`, value: { title: x.own.title, public_use: 'reviewed-for-explanation', maturity: 'reviewed', last_reviewed: x.own.last_reviewed, createdAt: `${x.own.last_reviewed}T00:00:00Z` } }))
  const account: AccountReader = {
    pageLimit: 100, listMaxBytes: 1 << 20,
    resolveDid: async () => ({ pds: 'https://pds.example.org' }),
    json: async url => {
      const u = new URL(url), c = u.searchParams.get('collection') ?? ''
      if (u.pathname.endsWith('describeRepo')) return { json: { did: OWN, collections: [COLL] } }
      if (c.endsWith('.profile')) return { json: { records: [{ uri: `at://${OWN}/${c}/self`, value: { name: 'Seed Library' } }] } }
      return { json: { records: c === COLL ? recs.slice(0, Number(u.searchParams.get('limit'))) : [] } }
    },
  }
  const NAMING = `  - kind: notes\n    heading: Its notes\n    source: { account: { did: "${OWN}", collection: ${COLL}, limit: 3 } }\n`
  const EVERY = `  - kind: notes\n    heading: Its notes\n    source: { account: { did: "${OWN}", limit: 3 } }\n`
  for (const [what, board] of [['naming a note collection', NAMING], ['reading every note collection', EVERY]] as const) {
    it(`${what}: a public build with the key leaves the amount titles out, read whole and cut after, counted by the board's place`, async () => {
      const r = await build(KEY, board, { reader: account })
      expect(r.shown).not.toMatch(/€5,000|\$300/)
      // an account's note shows its kind as its title and the note's own title beside it: the three kept fill the board
      expect(r.titles).toHaveLength(3)
      for (const t of ['A seed room', 'Soil notes', 'A tool library']) expect(r.shown).toContain(t)
      expect(r.counted).toEqual(['board 1: 2'])
      expect(r.said.join('\n')).not.toMatch(/seed fund|kiln/i)
    })
    it(`${what}: a preview with the key draws them`, async () => {
      const r = await build(KEY, board, { reader: account, preview: true })
      expect(r.shown).toContain('A seed fund of €5,000')
      expect(r.counted).toEqual([])
    })
    it(`${what}: without the key, as released`, async () => {
      const r = await build('', board, { reader: account })
      expect(r.shown).toContain('A seed fund of €5,000')
      expect(r.counted).toEqual([])
    })
  }
})

/** Read whole, a page at a time (cold read 042c S3, ruled by p7D on 18 Dec 2026): the account answers in pages with a cursor,
 *  so the reading runs its loop; and past READS_MAX (1,000) records of the named collection the board is drawn from the
 *  first 1,000 and the build says so by the board's place, never silently. */
describe('own_amounts: an account board read whole, page by page', () => {
  const COLL = 'xyz.example.kb.encyclopediaEntry'
  const rec = (i: number, title: string) => ({ uri: `at://${OWN}/${COLL}/${String(i).padStart(5, '0')}`, value: { title, public_use: 'reviewed-for-explanation', maturity: 'reviewed', last_reviewed: '2026-12-01', createdAt: '2026-12-01T00:00:00Z' } })
  const paged = (held: ReturnType<typeof rec>[], pageLimit: number): { reader: AccountReader; pages: number[] } => {
    const pages: number[] = []
    return { pages, reader: {
      pageLimit, listMaxBytes: 1 << 22,
      resolveDid: async () => ({ pds: 'https://pds.example.org' }),
      json: async url => {
        const u = new URL(url), c = u.searchParams.get('collection') ?? ''
        if (c.endsWith('.profile')) return { json: { records: [{ uri: `at://${OWN}/${c}/self`, value: { name: 'Seed Library' } }] } }
        const from = Number(u.searchParams.get('cursor') ?? 0), n = Number(u.searchParams.get('limit'))
        pages.push(from)
        const all = c === COLL ? held : []
        return { json: { records: all.slice(from, from + n), ...(from + n < all.length ? { cursor: String(from + n) } : {}) } }
      },
    } }
  }
  const NAMING = `  - kind: notes\n    heading: Its notes\n    source: { account: { did: "${OWN}", collection: ${COLL}, limit: 3 } }\n`
  it('five notes two to a page: three pages read, the two amount titles left out and counted, three drawn', async () => {
    const { reader, pages } = paged(NOTES.map((x, i) => rec(i, x.own.title)), 2)
    const r = await build(KEY, NAMING, { reader })
    expect(pages).toEqual([0, 2, 4])
    expect(r.shown).not.toMatch(/€5,000|\$300/)
    for (const t of ['A seed room', 'Soil notes', 'A tool library']) expect(r.shown).toContain(t)
    expect(r.counted).toEqual(['board 1: 2'])
    expect(r.said.join('\n')).not.toContain('more than')
  })
  it('past 1,000 records the board is drawn from the first 1,000, and the build says so by its place', async () => {
    const many = [rec(0, 'A seed fund of €5,000'), ...Array.from({ length: 1002 }, (_, i) => rec(i + 1, `A plain note ${i + 1}`))]
    const { reader, pages } = paged(many, 100)
    const r = await build(KEY, NAMING, { reader })
    expect(pages).toHaveLength(10)
    expect(r.said).toContain(`board 1: the account holds more than 1,000 records of ${COLL}, the most a board reads whole to leave its own amount titles out: it is drawn from the first 1,000`)
    expect(r.counted).toEqual(['board 1: 1'])
    expect(r.said.join('\n')).not.toMatch(/seed fund/i)
  })
  it('without the key, one page of the board\'s limit is read, as released, and nothing is said', async () => {
    const { reader, pages } = paged(NOTES.map((x, i) => rec(i, x.own.title)), 2)
    const r = await build('', NAMING, { reader })
    expect(pages).toEqual([0])
    expect(r.said.join('\n')).not.toContain('more than')
  })
})

