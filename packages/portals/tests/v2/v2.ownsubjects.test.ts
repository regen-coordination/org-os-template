import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parseWallConfig } from '@org-os/portals/shape'
import { buildParts, buildWall, type WallDeps } from '@org-os/portals/wall'
import { drawBoard, drawWall } from '../../src/page/draw.ts'
import type { AccountReader } from '@org-os/portals/sources/account'
import { DISK } from '../../src/disk.ts'
import { pageProblemsOf, peopleOfNames, titleRuleOf } from '../../src/nameRules.ts'
import { drawsReadGroups } from '../../src/shape.ts'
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
    expect(said).toContain('board 1: label 2 under labels: no note carries that subject')
    expect(said.join('\n')).not.toMatch(/delta/i)
    expect(() => wall('{ own: true, limit: 2, labels: { a: B } }')).toThrow(/labels.*only with subjects/)
    expect(() => wall('{ own: true, subjects: 2, limit: 2, labels: { a: "" } }')).toThrow(/labels/)
  })
  it('a label whose slug is a listed name, which no note carries: its line says the label by number, never the slug or the label (p7D, 17 Dec 2026)', async () => {
    const said: string[] = []
    const names = () => (t: string | undefined) => !/wren[ -]halvorsen/i.test(t ?? '')
    await buildWall(library(), wall('{ own: true, subjects: 3, limit: 2, labels: { wren-halvorsen: "Wren Halvorsen" } }'), deps({ names, say: l => { said.push(l) } }))
    expect(said).toContain('board 1: label 1 under labels: no note carries that subject')
    expect(said.join('\n')).not.toMatch(/wren|halvorsen/i)
  })
  it('a subject or a label holding a listed name is left out, with its notes\' place in it, and counted; one of separators only is none (swarm U F2, V 1 and 4)', async () => {
    const people = peopleOfNames('Ada Quillfeather\n'), said: string[] = []
    const notes = [n('a', ['lower-valley', 'ada-quillfeather'], '2026-12-05'), n('b', 'adaquillfeather', '2026-12-04'), n('c', '---', '2026-12-03'), n('d', 'estuary', '2026-12-02')]
    const cfg = wall('{ own: true, subjects: 5, limit: 3, labels: { estuary: "Ada Quillfeather\'s estuary" } }')
    const d = deps({ names: () => titleRuleOf(people), say: l => { said.push(l) } }), r = library(notes), model = await buildWall(r, cfg, d), b = model.boards[0]!
    expect(b.shelves?.map(s => s.name)).toEqual(['Lower valley'])
    expect(b.items.map(i => i.title).sort()).toEqual(['Note a'])
    expect(said.some(l => /board 1: 3 subjects are not drawn: the name check refused their names/.test(l)), said.join(' | ')).toBe(true)
    expect(said.some(l => /board 1: 1 note carries a subject of nothing but separators, which is no subject/.test(l)), said.join(' | ')).toBe(true)
    const parts = await buildParts(r, cfg, model, d)
    expect(pageProblemsOf(people, drawWall(model))).toEqual([])
    for (const p of parts) expect(pageProblemsOf(people, drawBoard({ title: 'Riverbend Library', part: p, back: 'portal.html' })), p.file).toEqual([])
  })
  it('the table shows every subject of a note, as the tiles count it (swarm V 6)', async () => {
    const b = (await buildWall(library(), wall('{ own: true, subjects: 3, limit: 2 }'), deps())).boards[0]!
    expect(b.find?.find(r => r.title === 'Note a')?.subject).toBe('Lower valley · Upper valley')
    expect(b.find?.find(r => r.title === 'Note a')?.subjects).toEqual(['Lower valley', 'Upper valley'])
  })
})

/** Swarm V 3, 5, 7, 8 and 9, and U F7 (p7D, 16 Dec 2026): what the subjects change promised, held by tests that fail without
 *  the lines they guard. Every library, subject and note is invented. */
describe('what item J promised, held (swarm V and U)', () => {
  const file = (board: string, theme = 'meadow') => `portal: 2\nstarter: library\ntheme: ${theme}\ncopy: { title: Riverbend Library, headline: H. }\nboards:\n${board}`
  it.each([
    ['subjects of none', '  - { kind: collections, source: { library: { own: true, subjects: 0 } } }\n', /subjects/],
    ['subjects past fifty', '  - { kind: collections, source: { library: { own: true, subjects: 51 } } }\n', /subjects/],
    ['subjects not whole', '  - { kind: collections, source: { library: { own: true, subjects: 2.5 } } }\n', /subjects/],
    ['subjects of a named library', '  - { kind: collections, source: { library: { name: alder, subjects: 3 } } }\n', /subjects/],
    ['a subject tile board drawn as a grid', '  - { kind: collections, variant: grid, source: { library: { own: true, subjects: 3 } } }\n', /tiles or as a table/],
  ])('refuses %s', (_n, board, why) => { expect(() => parseWallConfig(file(board), 'x')).toThrow(why) })
  it('a subject tile board asked to open on its table opens there; tiles are the default (V 8)', async () => {
    const t = parseWallConfig(file('  - { kind: collections, heading: Its subjects, variant: table, source: { library: { own: true, subjects: 3, limit: 2 } } }\n'), 'x')
    expect((await buildWall(library(), t, deps())).boards[0]!.variant).toBe('table')
    expect((await buildWall(library(), wall('{ own: true, subjects: 3, limit: 2 }'), deps())).boards[0]!.variant).toBe('tiles')
  })
  it('subjects with as many notes each are ordered by a fixed comparison, never the machine\'s locale (V 7)', async () => {
    const tie = [n('a', 'fen', '2026-12-05'), n('b', 'éstuary', '2026-12-04'), n('c', 'zebra-reach', '2026-12-03'), n('d', 'alder-bend', '2026-12-02')]
    const b = (await buildWall(library(tie), wall('{ own: true, subjects: 4, limit: 2 }'), deps())).boards[0]!
    expect(b.shelves?.map(s => s.name)).toEqual(['Alder bend', 'Fen', 'Zebra reach', 'Éstuary'])
  })
  it('a shelf of the library\'s own notes lists no library by an empty name (V 3)', async () => {
    const b = (await buildWall(library(), wall('{ own: true, subjects: 3, limit: 2 }', 'atlas'), deps())).boards[0]!
    for (const s of b.shelves ?? []) expect(s.libraries, s.name).toEqual([])
  })
  it('a preview\'s table reads a subject from the note\'s own record, as its tiles do; a public one does not (V 3)', async () => {
    const hidden = [n('a', undefined, '2026-12-05', { domain: 'estuary' }), n('b', 'estuary', '2026-12-04')]
    const pre = (await buildWall(library(hidden), wall('{ own: true, subjects: 3, limit: 3 }'), deps({ preview: true }))).boards[0]!
    expect(pre.find?.find(r => r.title === 'Note a')?.subject).toBe('Estuary')
    const pub = (await buildWall(library(hidden), wall('{ own: true, subjects: 3, limit: 3 }'), deps())).boards[0]!
    expect(pub.find?.find(r => r.title === 'Note a')?.subject).toBeUndefined()
  })
  it('a board drawn only in a preview is no written source of a public build, which reads nothing for it (V 9)', async () => {
    const only = parseWallConfig(file('  - { kind: collections, heading: Its library, preview: true, source: { library: { own: true, subjects: 3 } } }\n  - { kind: list, heading: Join, source: { list: [{ title: Bring a bucket }] } }\n').replace('starter: library', 'starter: collection'), 'x')
    const { names: _n, ...none } = deps()
    expect((await buildWall(library(), only, none)).boards.map(b => b.heading)).toEqual(['Join'])
    await expect(buildWall(library(), only, { ...none, preview: true })).rejects.toThrow(/names list/)
  })
})

it('a file whose only board that reads other groups is drawn in a preview does not read them publicly (V 9)', () => {
  const w = parseWallConfig(`portal: 2\nstarter: collection\ntheme: meadow\ncopy: { title: Riverbend, headline: H. }\nboards:\n  - kind: collections\n    heading: Across the network\n    preview: true\n    source: { index: { subjects: 3, limit: 2 } }\n`, 'x')
  expect(drawsReadGroups(w)).toBe(false)
  expect(drawsReadGroups(w, { preview: true })).toBe(true)
})

describe('a label of nothing but separators (0.4.1, swarm A3 lead 4, ruled)', () => {
  it('is refused in the portal file\'s place, in its own words, not dropped; so is a slug of nothing but separators', () => {
    for (const label of ['"--"', '"_ -"', '"-\\t_"']) {
      expect(() => wall(`{ own: true, subjects: 2, limit: 2, labels: { delta: ${label} } }`)).toThrow('x.yaml: boards[0].source.library.labels.delta: a label of nothing but hyphens, underscores and spaces names no subject: write the words a page draws for it')
    }
    expect(() => wall('{ own: true, subjects: 2, limit: 2, labels: { "--": "The Delta" } }')).toThrow('boards[0].source.library.labels.--: a slug of nothing but hyphens, underscores and spaces is no subject\'s: name the subject a note carries')
  })
  it('a label with one word among separators is taken, as the page draws it', () => {
    expect(() => wall('{ own: true, subjects: 2, limit: 2, labels: { delta: "- The Delta -" } }')).not.toThrow()
  })
})

