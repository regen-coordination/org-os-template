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
