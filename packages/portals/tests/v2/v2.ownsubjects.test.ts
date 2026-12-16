import { mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parseWallConfig } from '@org-os/portals/shape'
import { buildWall, type WallDeps } from '@org-os/portals/wall'
import type { AccountReader } from '@org-os/portals/sources/account'
import { DISK } from '../../src/disk.ts'
import { mkdtempSync } from './made.ts'

/** Item J (p7D, 16 Dec 2026, from the Catalunya and practice pilots): a library's own notes grouped by subject, where a note
 *  carries a LIST of subjects (LD-2026-080; `domain`, a string read as a list of one, or a list), so one note sits in each
 *  of its subjects. Every library, subject and note is invented. */
const n = (id: string, domain: unknown, day: string, home: object = {}) => ({ own: { id, title: `Note ${id}`, public_use: 'reviewed-for-explanation', maturity: 'reviewed', last_reviewed: day, ...(domain === undefined ? {} : { domain }), ...home }, published: { id, title: `Note ${id}`, public_use: 'reviewed-for-explanation', maturity: 'reviewed', last_reviewed: day, ...(domain === undefined ? {} : { domain }) } })
const NOTES = [
  n('a', ['lower-valley', 'upper-valley'], '2026-12-05'),
  n('b', 'lower-valley', '2026-12-04'),
  n('c', ['lower valley'], '2026-12-03'),
  n('d', 'upper-valley', '2026-12-02'),
  n('e', 'estuary', '2026-12-01'),
  n('f', undefined, '2026-11-30'),
]
function library(notes = NOTES) {
  const r = mkdtempSync(join(tmpdir(), 'portals-own-subjects-'))
  for (const d of ['data/kb', 'public/api']) mkdirSync(join(r, d), { recursive: true })
  writeFileSync(join(r, 'data', 'kb', 'resource.yaml'), JSON.stringify({ entries: Object.fromEntries(notes.map(x => [x.own.id, x.own])) }))
  writeFileSync(join(r, 'public', 'api', 'resource.json'), JSON.stringify({ items: notes.map(x => x.published) }))
  return r
}
const unread = new Proxy({}, { get: () => () => { throw new Error('read an account') } }) as unknown as AccountReader
const deps = (o: Partial<WallDeps> = {}): WallDeps => ({ fetch: (() => { throw new Error('fetched') }) as unknown as typeof fetch, reader: unread, disk: DISK, names: () => () => true, ...o })
const wall = (src: string, theme = 'meadow') => parseWallConfig(`portal: 2\nstarter: library\ntheme: ${theme}\ncopy: { title: Riverbend Library, headline: H. }\nboards:\n  - kind: collections\n    heading: Its subjects\n    source: { library: ${src} }\n`, 'x')

describe('a library\'s own notes grouped by subject (item J)', () => {
  it('reads a note\'s subjects as a list: a note sits in each, a string is a list of one; the subjects with most notes first', async () => {
    const b = (await buildWall(library(), wall('{ own: true, subjects: 2, limit: 2 }'), deps())).boards[0]!
    expect(b.shelves?.map(s => [s.name, s.count])).toEqual([['lower valley', '3 notes from 1 library'], ['upper valley', '2 notes from 1 library']])
    expect(b.items.map(i => i.title)).toEqual(['Note a', 'Note b', 'Note d'])
    expect(b.items.find(i => i.title === 'Note a')!.subjects).toEqual(['lower valley', 'upper valley'])
  })
  it('without subjects named, the board is what it was: the newest notes, no subjects drawn', async () => {
    const b = (await buildWall(library(), wall('{ own: true, limit: 3 }'), deps())).boards[0]!
    expect(b.shelves).toBeUndefined()
    expect(b.items.map(i => i.title)).toEqual(['Note a', 'Note b', 'Note c'])
  })
  it('a public build reads a subject from the published copy only; a preview may read it from the note\'s own record', async () => {
    const hidden = [n('a', undefined, '2026-12-05', { domain: 'estuary' }), n('b', 'estuary', '2026-12-04')]
    const pub = (await buildWall(library(hidden), wall('{ own: true, subjects: 3, limit: 3 }'), deps())).boards[0]!
    expect(pub.shelves?.map(s => [s.name, s.count])).toEqual([['estuary', '1 note from 1 library']])
    const pre = (await buildWall(library(hidden), wall('{ own: true, subjects: 3, limit: 3 }'), deps({ preview: true }))).boards[0]!
    expect(pre.shelves?.map(s => [s.name, s.count])).toEqual([['estuary', '2 notes from 1 library']])
  })
})
