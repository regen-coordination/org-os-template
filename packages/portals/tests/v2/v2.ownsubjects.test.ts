import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parseWallConfig } from '@org-os/portals/shape'
import { buildParts, buildWall, type WallDeps } from '@org-os/portals/wall'
import { drawBoard, drawWall } from '../../src/page/draw.ts'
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
    expect(b.shelves?.map(s => [s.name, s.count])).toEqual([['Lower valley', '3 notes from 1 library'], ['Upper valley', '2 notes from 1 library']])
    expect(b.items.map(i => i.title)).toEqual(['Note a', 'Note b', 'Note d'])
    expect(b.items.find(i => i.title === 'Note a')!.subjects).toEqual(['Lower valley', 'Upper valley'])
  })
  it('without subjects named, the board is what it was: the newest notes, no subjects drawn', async () => {
    const b = (await buildWall(library(), wall('{ own: true, limit: 3 }'), deps())).boards[0]!
    expect(b.shelves).toBeUndefined()
    expect(b.items.map(i => i.title)).toEqual(['Note a', 'Note b', 'Note c'])
  })
  it('a public build reads a subject from the published copy only; a preview may read it from the note\'s own record', async () => {
    const hidden = [n('a', undefined, '2026-12-05', { domain: 'estuary' }), n('b', 'estuary', '2026-12-04')]
    const pub = (await buildWall(library(hidden), wall('{ own: true, subjects: 3, limit: 3 }'), deps())).boards[0]!
    expect(pub.shelves?.map(s => [s.name, s.count])).toEqual([['Estuary', '1 note from 1 library']])
    const pre = (await buildWall(library(hidden), wall('{ own: true, subjects: 3, limit: 3 }'), deps({ preview: true }))).boards[0]!
    expect(pre.shelves?.map(s => [s.name, s.count])).toEqual([['Estuary', '2 notes from 1 library']])
  })
})

describe('a subject as a tile, opened as its own page (item J)', () => {
  it('in a look, each subject is one tile with its count, linking to a page of all its notes; the switch offers tiles and the table', async () => {
    const r = library(), w = wall('{ own: true, subjects: 3, limit: 1 }'), d = deps()
    const model = await buildWall(r, w, d), parts = await buildParts(r, w, model, d)
    const b = model.boards[0]!
    expect(b.subjectTiles).toBe(true)
    expect(b.variants).toEqual(['tiles', 'table'])
    expect(b.shelves?.map(s => [s.name, s.href])).toEqual([['Lower valley', 'board-1-1.html'], ['Upper valley', 'board-1-2.html'], ['Estuary', 'board-1-3.html']])
    expect(parts.map(p => [p.file, p.title, p.board.items.map(i => i.title)])).toEqual([
      ['board-1-1.html', 'Lower valley', ['Note a', 'Note b', 'Note c']],
      ['board-1-2.html', 'Upper valley', ['Note a', 'Note d']],
      ['board-1-3.html', 'Estuary', ['Note e']],
    ])
    const html = drawWall(model)
    for (const s of ['Lower valley', 'Upper valley', 'Estuary']) expect(html).toContain(s)
    expect(html).toContain('href="board-1-2.html"')
    expect(html).toContain('2 notes from 1 library')
  })
  it('outside the six looks, or with no subjects named, there are no subject tiles and no subject pages', async () => {
    const plain = wall('{ own: true, subjects: 3, limit: 1 }', 'plain'), d = deps()
    const m = await buildWall(library(), plain, d)
    expect(m.boards[0]!.subjectTiles).toBeUndefined()
    const none = wall('{ own: true, limit: 3 }'), m2 = await buildWall(library(), none, d)
    expect(m2.boards[0]!.subjectTiles).toBeUndefined()
    expect(await buildParts(library(), none, m2, d)).toEqual([])
  })
})

describe('a board drawn only in a preview, and the collection starter reading the library in one (item J)', () => {
  const only = (preview: string) => parseWallConfig(`portal: 2\nstarter: collection\ntheme: meadow\ncopy: { title: Riverbend, headline: H. }\nboards:\n  - kind: collections\n    heading: Its library\n    preview: ${preview}\n    source: { library: { own: true, subjects: 3, limit: 2 } }\n`, 'x')
  it('preview: true is read, and anything else refused', () => {
    expect(only('true').boards[0]!.preview).toBe(true)
    expect(() => only('yes')).toThrow(/preview must be true, or not there/)
  })
  it('a public build leaves it out, before it is read, and says so; a preview draws it', async () => {
    const said: string[] = []
    const pub = await buildWall(library(), only('true'), deps({ say: s => said.push(s) }))
    expect(pub.boards).toEqual([])
    expect(said).toContain('“Its library” is drawn only in a preview: a public build leaves it out')
    const pre = await buildWall(library(), only('true'), deps({ preview: true }))
    expect(pre.boards[0]!.shelves?.map(s => s.name)).toEqual(['Lower valley', 'Upper valley', 'Estuary'])
  })
  it('the collection starter carries such a board: an instance\'s own library by subject, in a preview only', () => {
    const text = readFileSync(new URL('../../starters/collection.yaml', import.meta.url), 'utf8').replaceAll('{{name}}', 'riverbend')
    const b = parseWallConfig(text, 'riverbend').boards.find(x => 'library' in x.source)!
    expect(b.preview).toBe(true)
    expect(b.source).toEqual({ library: { own: true, limit: 6, subjects: 12 } })
  })
  it('a preview\'s subject pages carry the preview\'s mark; a public build\'s do not (0.3.1, item F)', async () => {
    const cfg = wall('{ own: true, subjects: 3, limit: 2 }'), r = library()
    for (const preview of [true, false]) {
      const d = deps({ preview }), model = await buildWall(r, cfg, d), parts = await buildParts(r, cfg, model, d)
      expect(parts.length, String(preview)).toBeGreaterThan(0)
      for (const part of parts) {
        const html = drawBoard({ title: 'Riverbend Library', part, back: 'portal.html' })
        if (preview) expect(html, part.file).toContain('<div class="wall-waits wall-preview-mark" role="note"><b>A preview</b>')
        else expect(html, part.file).not.toContain('wall-preview-mark')
      }
    }
  })
  it('a subject\'s own page draws its notes as the library\'s table does, never as updates (0.3.1, Catalunya 14)', async () => {
    const cfg = wall('{ own: true, subjects: 3, limit: 2 }'), r = library(), d = deps(), model = await buildWall(r, cfg, d), parts = await buildParts(r, cfg, model, d)
    const html = drawBoard({ title: 'Riverbend Library', part: parts.find(p => p.title === 'Lower valley')!, back: 'portal.html' })
    expect(html).not.toContain('posted an update')
    expect(html).not.toMatch(/<td>update<\/td>/)
    for (const t of ['Note a', 'Note b', 'Note c']) expect(html).toMatch(new RegExp(`<tr><td>(<a [^>]*>)?${t}(</a>)?</td>`))
    expect(html).toMatch(/<td>Lower valley<\/td>/)
  })
  it('a subject\'s tile shows its first notes, up to the limit (0.3.1, Catalunya 15)', async () => {
    const html = drawWall(await buildWall(library(), wall('{ own: true, subjects: 3, limit: 2 }'), deps()))
    const tile = (name: string) => { const at = html.indexOf(`<span class="wall-face-t">${name}</span>`); expect(at, name).toBeGreaterThan(-1); return html.slice(at, html.indexOf('</div>', at)) }
    expect(tile('Lower valley')).toContain('Note a'); expect(tile('Lower valley')).toContain('Note b'); expect(tile('Lower valley')).not.toContain('Note c')
    expect(tile('Estuary')).toContain('Note e')
  })
  it('a subject is drawn by its label where the file gives one, else tidied; a label no note carries is said, not refused (Catalunya 16)', async () => {
    const said: string[] = []
    const b = (await buildWall(library(), wall('{ own: true, subjects: 3, limit: 2, labels: { lower-valley: "The Lower Valley", delta: "The Delta" } }'), deps({ say: l => { said.push(l) } }))).boards[0]!
    expect(b.shelves?.map(s => s.name)).toEqual(['The Lower Valley', 'Upper valley', 'Estuary'])
    expect(said.some(l => /the label for “delta”: no note carries that subject/.test(l))).toBe(true)
    expect(() => wall('{ own: true, limit: 2, labels: { a: B } }')).toThrow(/labels.*only with subjects/)
    expect(() => wall('{ own: true, subjects: 2, limit: 2, labels: { a: "" } }')).toThrow(/labels/)
  })
})
