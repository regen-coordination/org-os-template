import { mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { WallPage } from '@org-os/portals/page/WallPage'
import { LOOK_THEMES, variantsOf, type WallModel } from '@org-os/portals/model'
import { drawsReadGroups, parseWallConfig } from '@org-os/portals/shape'
import { buildWall } from '../../server/portal/v2/wall.ts'
import { mkdtempSync } from './made.ts'
/** Nobody has asked to be left off: an empty list is a list (0.4.0, swarm C1 F1: a build for anyone needs one). */
const NOBODY = { dids: [] as string[], sites: [] as string[] }

// A commons' wall, as decided on 29 Nov 2026 (spec 2026-11-29 §9, LD-2026-061): ONE Collections board holds every subject, each
// with its left column (the subject, how many notes, the libraries they were read from); rows by default; a Record of the
// notes behind them, newest reading first. A subject points to notes; the file keeps where each was read and when. Names are
// invented. Nothing here says a group posted or was asked.
const NOTE = (t: string, o: Record<string, unknown> = {}) => ({ title: t, library: 'Reed Library', how: 'site', read: '2026-11-28', href: 'https://reed.example/note', ...o })
const SHELVES = [
  { name: 'Starting a place', lead: 'What someone starting needs.', notes: [NOTE('What a place is'), NOTE('Is yours ready', { read: '2026-11-20' }), NOTE('Founding team', { library: 'Grove Commons', how: 'files', review: 'unclear', href: undefined, account: 'did:plc:gggggggggggggggggggggggg' })] },
  { name: 'Money', notes: [NOTE('Four ways to fund', { library: 'Grove Commons', read: '2026-11-29', review: 'unreviewed', href: 'https://grove.example/four' }), NOTE('A pool for tools', { read: '2026-11-25' })] },
]
const yaml = (o: { theme?: string; opening?: string; shelves?: unknown; boards?: string; leave?: string } = {}) => `portal: 2\nstarter: network\ntheme: ${o.theme ?? 'meadow'}\ncopy: { title: T, headline: H. }\n${o.leave ? `leave_off: ${o.leave}\n` : ''}${o.opening ? `opening: ${o.opening}\n` : ''}shelves: ${JSON.stringify(o.shelves ?? SHELVES)}\nboards:\n${o.boards ?? '  - { kind: collections, source: { shelves: true } }\n  - { kind: record, source: { shelves: true } }'}\n`
const cfg = (o = {}) => parseWallConfig(yaml(o), 'x')
const PEOPLE = 'people: []\n'
const repo = (people = PEOPLE) => { const r = mkdtempSync(join(tmpdir(), 'portal-shelves-')); mkdirSync(join(r, 'private')); writeFileSync(join(r, 'kms.yaml'), 'portal: { people: private/people.yaml }\n'); writeFileSync(join(r, 'private', 'people.yaml'), people); return r }
const offline = (() => { throw new Error('no fetch') }) as unknown as typeof fetch
const build = async (o = {}, people?: string) => buildWall(repo(people), cfg(o), { leaveOff: NOBODY, fetch: offline })
const html = (m: WallModel) => renderToString(createElement(WallPage, { model: m })).replaceAll('<!-- -->', '')
const board = async (kind: 'collections' | 'record', o = {}) => (await build(o)).boards.find(b => b.kind === kind)!

describe('the file', () => {
  it('a subject has a name, perhaps a lead, and notes', () => {
    expect(cfg().shelves).toEqual(SHELVES.map(s => ({ ...s, notes: s.notes.map(n => Object.fromEntries(Object.entries(n).filter(([, v]) => v !== undefined))) })))
  })
  it.each([
    ['no shelves at all', 'shelves: []'], ['not a list', 'shelves: 7'], ['a name that is missing', 'shelves: [{ notes: [] }]'], ['no notes', 'shelves: [{ name: A, notes: [] }]'],
    ['a key that is not one', 'shelves: [{ name: A, owner: x, notes: [{ title: t, library: l, how: site, read: 2026-11-28 }] }]'],
    ['a person in a note', 'shelves: [{ name: A, notes: [{ title: t, library: l, how: site, read: 2026-11-28, by: x }] }]'],
    ['a way of reading that is none', 'shelves: [{ name: A, notes: [{ title: t, library: l, how: asked, read: 2026-11-28 }] }]'],
    ['no way of reading', 'shelves: [{ name: A, notes: [{ title: t, library: l, read: 2026-11-28 }] }]'],
    ['a word of review that is none', 'shelves: [{ name: A, notes: [{ title: t, library: l, how: site, read: 2026-11-28, review: reviewed }] }]'],
    ['a day that is none', 'shelves: [{ name: A, notes: [{ title: t, library: l, how: site, read: soon }] }]'],
    ['an address that is not https', 'shelves: [{ name: A, notes: [{ title: t, library: l, how: site, read: 2026-11-28, href: "http://a.example" }] }]'],
    ['no library', 'shelves: [{ name: A, notes: [{ title: t, how: site, read: 2026-11-28 }] }]'],
  ])('refuses %s', (_n, line) => {
    expect(() => parseWallConfig(`portal: 2\nstarter: network\ntheme: meadow\ncopy: { title: T, headline: H. }\n${line}\nboards:\n  - { kind: collections, source: { shelves: true } }\n`, 'x')).toThrow()
  })
  it('two subjects of one name are refused', () => { expect(() => cfg({ shelves: [SHELVES[0], SHELVES[0]] })).toThrow('Starting a place') })
  it('a board that reads subjects needs them, and only a collections or a record board does', () => {
    expect(() => parseWallConfig('portal: 2\nstarter: network\ntheme: meadow\ncopy: { title: T, headline: H. }\nboards:\n  - { kind: collections, source: { shelves: true } }\n', 'x')).toThrow('shelves')
    expect(() => cfg({ boards: '  - { kind: list, source: { shelves: true } }' })).toThrow('reads')
    expect(() => cfg({ boards: '  - { kind: collections, source: { shelves: false } }' })).toThrow('shelves')
  })
  it('a file that has no shelves is as it was', () => { expect('shelves' in parseWallConfig('portal: 2\nstarter: network\ntheme: meadow\ncopy: { title: T, headline: H. }\nboards:\n  - { kind: links, source: { list: [{ title: A }] } }\n', 'x')).toBe(false) })
  it('it draws notes it read from others who never asked: a page with one needs a page to be left off, and the build says so where it has none', async () => {
    expect(drawsReadGroups(cfg())).toBe(true); expect((await build()).leaveOff).toBeUndefined(); expect(cfg({ leave: 'https://left.example/ask' }).leaveOff).toBe('https://left.example/ask')
  })
})

describe('the Collections board', () => {
  // it opened on rows until 7 Dec 2026: wall6 opens on tiles, a row for each subject (the operator, item 3 of its ITEMS.md)
  it('is one board, whatever the subjects, opens with tiles in every theme of the form, and rows are still there', async () => {
    for (const t of LOOK_THEMES) { const b = await board('collections', { theme: t }); expect(b.variant, t).toBe('tiles'); expect(variantsOf('collections', t), t).toContain('rows') }
    const m = await build(); expect(m.boards.filter(b => b.kind === 'collections')).toHaveLength(1); expect(m.boards.map(b => b.kind)).toEqual(['collections', 'record'])
  })
  it('each subject: its name, its lead, its count and the libraries its notes were read from', async () => {
    const b = await board('collections')
    expect(b.shelves).toEqual([{ name: 'Starting a place', lead: 'What someone starting needs.', count: '3 notes from 2 libraries', libraries: [{ name: 'Reed Library', notes: 2 }, { name: 'Grove Commons', notes: 1 }] }, { name: 'Money', count: '2 notes from 2 libraries', libraries: [{ name: 'Grove Commons', notes: 1 }, { name: 'Reed Library', notes: 1 }] }])
    expect(b.items.map(i => [i.shelf, i.title])).toEqual([['Starting a place', 'What a place is'], ['Starting a place', 'Is yours ready'], ['Starting a place', 'Founding team'], ['Money', 'Four ways to fund'], ['Money', 'A pool for tools']])
  })
  it('one note, one library are said in the singular', async () => {
    const b = await board('collections', { shelves: [{ name: 'A', notes: [NOTE('One note')] }] }); expect(b.shelves![0]!.count).toBe('1 note from 1 library')
  })
  it('each note: its title, its library, how it was read, when it was read, its mark', async () => {
    const i = (await board('collections')).items
    expect(i[0]).toMatchObject({ title: 'What a place is', text: 'Reed Library · read on its public site', date: '2026-11-28', dated: 'read', href: 'https://reed.example/note' })
    expect(i[2]).toMatchObject({ title: 'Founding team', text: 'Grove Commons · read from its own files', meta: 'its record says reviewed and drafted with AI' }); expect((await board('collections', { shelves: [{ name: 'A', notes: [NOTE('From an account', { how: 'account' })] }] })).items[0]!.text).toBe('Reed Library · read from its own account'); expect(i[2]).not.toHaveProperty('href')
    expect(i[3]).toMatchObject({ meta: 'unreviewed' }); expect(i[0]).not.toHaveProperty('meta')
  })
  it('draws each subject in its own section, its left column first, so that a phone reads it above the notes', async () => {
    const h = html(await build()); const a = h.indexOf('Starting a place'), c = h.indexOf('What a place is'), d = h.indexOf('Money')
    expect(h).toContain('wall-shelf'); expect(a).toBeLessThan(c); expect(c).toBeLessThan(d)
    expect((h.match(/class="wall-shelf"/g) ?? []).length).toBe(2 * variantsOf('collections', 'meadow').filter(v => v !== 'table').length) // the table is one, narrowed by subject
    for (const s of ['3 notes from 2 libraries', 'Reed Library', 'Grove Commons', 'What someone starting needs.']) expect(h, s).toContain(s)
  })
  it('plain themes draw it too, each note under its subject', async () => { const h = html(await build({ theme: 'plain' })); expect(h).toContain('Starting a place'); expect(h).toContain('3 notes from 2 libraries') })
  it('a subject all of whose notes were held back is not drawn, and a board with nothing is left out', async () => {
    const gone = { name: 'Gone', notes: [NOTE('Zed Quillon speaks')] }, people = 'people:\n  - { handle: zed-q, title: Zed Quillon, full_name: Zed Quillon, consent_status: unasked, roles: [] }\n'
    const m = await build({ shelves: [gone, ...SHELVES] }, people); expect(m.boards[0]!.shelves!.map(s => s.name)).toEqual(['Starting a place', 'Money']); expect(html(m)).not.toMatch(/Gone|Quillon/)
    const all = await build({ shelves: [gone] }, people); expect(all.boards).toEqual([])
  })
})

describe('the Record of the notes behind them', () => {
  it('is newest reading first; notes read the same day keep the file\'s order; each is in the library it belongs to', async () => {
    const r = await board('record')
    expect(r.items.map(i => [i.title, i.text, i.date])).toEqual([['Grove Commons', 'Four ways to fund', '2026-11-29'], ['Reed Library', 'What a place is', '2026-11-28'], ['Grove Commons', 'Founding team', '2026-11-28'], ['Reed Library', 'A pool for tools', '2026-11-25'], ['Reed Library', 'Is yours ready', '2026-11-20']])
    expect(r.variant).toBe('stream')
  })
  it('says read, never posted, in every drawing; a title links to where the note is', async () => {
    for (const t of LOOK_THEMES) { const h = html(await build({ theme: t })); expect(h, t).toContain('read'); expect(h, t).not.toMatch(/posted an update|via Certified|posted/) }
    const h = html(await build({ shelves: [{ name: 'A', notes: [NOTE('From a site'), NOTE('From files', { how: 'files' }), NOTE('From an account', { how: 'account' })] }] })); for (const s of ['via its public site', 'via its own files', 'via its own account']) expect(h, s).toContain(s)
    expect(html(await build())).toContain('href="https://reed.example/note"'); expect(h).not.toMatch(/read on its public site in/)
    const h2 = html(await build()); expect(h2).toContain('href="https://reed.example/note"')
    for (const s of ['Four ways to fund', 'Grove Commons']) expect(h2).toContain(s)
  })
  it('names people nobody said yes to from no title', async () => {
    const m = await build({ shelves: [{ name: 'A', notes: [NOTE('A talk with Zed Quillon'), NOTE('Another note')] }] }, 'people:\n  - { handle: zed-q, title: Zed Quillon, full_name: Zed Quillon, consent_status: unasked, roles: [] }\n')
    expect(m.boards.flatMap(b => b.items).map(i => i.title + (i.text ?? '')).join('|')).not.toContain('Quillon'); expect(m.boards[0]!.shelves![0]!.count).toBe('1 note from 1 library')
  })
})

describe('the keeper\'s leave-off list', () => {
  const index = (off: (h: string) => boolean) => Object.assign(() => [], { leftOff: true as const, off }) as never
  it('a note at an address it names is drawn nowhere and counted nowhere', async () => {
    const m = await buildWall(repo(), cfg({ opening: 'boards' }), { leaveOff: NOBODY, fetch: offline, index: index(h => h === 'https://reed.example/note') })
    const said = html(m) + JSON.stringify(m); for (const t of ['What a place is', 'Is yours ready', 'A pool for tools']) expect(said, t).not.toContain(t)
    expect(m.boards[0]!.items.map(i => i.title)).toEqual(['Founding team', 'Four ways to fund']); expect(m.opening![0]!.text).toBe('2 notes from 1 library, each in its own place.')
  })
  it('where it can\'t be told, the build stops, and nothing is drawn', async () => {
    await expect(buildWall(repo(), cfg(), { leaveOff: NOBODY, fetch: offline, index: index(() => { throw new Error('the leave-off list: entry 1') }) })).rejects.toThrow('entry 1')
  })
  it('no list, nothing is left off', async () => { expect((await build()).boards[0]!.items).toHaveLength(5) })
})

describe('every drawing says the same of a note', () => {
  const only = [{ name: 'A', notes: [NOTE('A marked note', { library: 'Grove Commons', how: 'account', review: 'unclear' }), NOTE('A plain note')] }]
  // one board, one drawing at a time: a pane is a drawing, and every pane is in the page
  const pane = (h: string, v: string) => { const i = h.indexOf(`wall-pane-${v}"`); expect(i, v).toBeGreaterThan(0); const j = h.indexOf('wall-pane wall-pane-', i + 10), c = h.indexOf('<aside class="wall-card"', i); return h.slice(i, j >= 0 ? j : c >= 0 ? c : h.indexOf('</details>', i)) }
  it.each(LOOK_THEMES.flatMap(t => (['collections', 'record'] as const).flatMap(k => variantsOf(k, t).map(v => [t, k, v] as const))))('%s, %s, %s: the mark, the library and the day of reading', async (t, k, v) => {
    const h = html(await build({ theme: t, shelves: only, boards: `  - { kind: ${k}, source: { shelves: true } }` })), p = pane(h, v)
    expect(p, 'mark').toContain('its record says reviewed and drafted with AI'); expect(p, 'library').toContain('Grove Commons'); expect(p, 'note').toContain('A marked note'); expect(p, 'day').toMatch(/28 Nov|2026-11-28/); expect((p.match(/its record says reviewed and drafted with AI/g) ?? []).length, 'once').toBe(1)
    if (v === 'tiles' || v === 'grid') expect(p, 'the tile says its library').toMatch(/wall-cap">[^<]*Grove Commons/) // the subject's own column names it too
  })
})

describe('the counts at the top', () => {
  it('say how many subjects, and of how many notes and libraries, in words', async () => {
    const o = (await build({ opening: 'boards' })).opening!
    expect(o[0]).toEqual({ label: 'Collections', n: 2, unit: 'collections', text: '5 notes from 2 libraries, each in its own place.' }); expect(JSON.stringify(o)).not.toContain('from"')
  })
  it('in the singular too', async () => { const o = (await build({ opening: 'boards', shelves: [{ name: 'A', notes: [NOTE('One')] }] })).opening!; expect(o[0]).toEqual({ label: 'Collections', n: 1, unit: 'collection', text: '1 note from 1 library, each in its own place.' }) })
  it('does not count the record again, and counts the other boards as it did', async () => {
    const o = (await build({ opening: 'boards', boards: '  - { kind: collections, source: { shelves: true } }\n  - { kind: record, source: { shelves: true } }\n  - { kind: links, source: { list: [{ title: L1 }, { title: L2 }] } }' })).opening!
    expect(o.map(c => c.label)).toEqual(['Collections', 'Links']); expect(o[1]).toMatchObject({ n: 2 })
  })
})

describe('a wall that has no shelves', () => {
  it('draws collections and record as before', async () => { const m = await buildWall(repo(), parseWallConfig('portal: 2\nstarter: network\ntheme: plain\ncopy: { title: T, headline: H. }\nboards:\n  - { kind: links, source: { list: [{ title: A }] } }\n', 'x'), { leaveOff: NOBODY, fetch: offline }); expect(m.boards[0]).not.toHaveProperty('shelves') })
})
