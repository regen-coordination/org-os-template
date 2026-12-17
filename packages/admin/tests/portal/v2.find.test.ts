import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { FIND_KINDS, FIND_SUBJECTS, variantsOf } from '@org-os/portals/model'
import { WallPage } from '@org-os/portals/page/WallPage'
import { parseWallConfig } from '@org-os/portals/shape'
import { buildWall } from '../../server/portal/v2/wall.ts'
import { mkdtempSync } from './made.ts'
/** Nobody has asked to be left off: an empty list is a list (0.4.0, swarm C1 F1: a build for anyone needs one). */
const NOBODY = { dids: [] as string[], sites: [] as string[] }

/** Search first, the drawing later (Luiz, 2 Dec 2026; spec 2026-11-29-portal-screen-design §12, 4): C2, a table narrowed by
 *  subject and kind, with no script. On a group's own library it holds all its notes; on a page of other groups' notes, only
 *  those the page already draws, so no whole table of another group's titles is made (§12, 2). Every name is invented. */
const offline = (() => { throw new Error('no fetch') }) as unknown as typeof fetch
const NOW = '2026-11-20T00:00:00.000Z'
function repo() {
  const r = mkdtempSync(join(tmpdir(), 'portal-find-'))
  for (const d of ['data/kb', 'public/api', 'portals', 'private']) mkdirSync(join(r, d), { recursive: true })
  writeFileSync(join(r, 'kms.yaml'), 'portal: { people: private/people.yaml }\npublish: { base_url: "https://lib.example" }\n')
  writeFileSync(join(r, 'private', 'people.yaml'), 'people:\n  - { handle: zed-h, title: Zed Quillon, full_name: Zed Quillon, consent_status: unasked, roles: [] }\n')
  return r
}
const note = (id: string, o: object = {}) => ({ id, title: `Own note ${id}`, public_use: 'reviewed-for-explanation', maturity: 'reviewed', ai_assisted: false, last_reviewed: NOW, ...o })
/** A group's own library: two kinds of note, three subjects (its records' domain), five notes in all, and one whose title names
 *  somebody who has not said yes (held back, on the table as on the board). */
function own() {
  const r = repo()
  const files: Record<string, object[]> = { 'encyclopedia-entry': [note('1', { domain: 'soil' }), note('2', { domain: 'soil' }), note('3', { domain: 'water_rights' })], 'claim-evidence': [note('4', { domain: 'seed' }), note('5'), note('6', { title: 'Zed Quillon speaks', domain: 'seed' })] }
  for (const [kind, notes] of Object.entries(files)) {
    writeFileSync(join(r, 'data', 'kb', `${kind}.yaml`), JSON.stringify({ entries: Object.fromEntries(notes.map((n, i) => [`n${i}`, n])) }))
    writeFileSync(join(r, 'public', 'api', `${kind}.json`), JSON.stringify({ items: notes }))
  }
  return r
}
const SHELVES = [
  { name: 'Soil', notes: [{ title: 'Soil one', library: 'Alder', how: 'site', read: '2026-11-28', href: 'https://alder.example/1' }, { title: 'Soil two', library: 'Birch', how: 'site', read: '2026-11-28', href: 'https://birch.example/2' }] },
  { name: 'Water', notes: [{ title: 'Water one', library: 'Alder', how: 'site', read: '2026-11-28', href: 'https://alder.example/3' }] },
]
const wall = (board: string, o: { theme?: string; shelves?: unknown } = {}) => `portal: 2\nstarter: network\ntheme: ${o.theme ?? 'atlas'}\ncopy: { title: T, headline: H. }\n${o.shelves ? `shelves: ${JSON.stringify(o.shelves)}\n` : ''}boards:\n${board}`
const model = (r: string, text: string) => buildWall(r, parseWallConfig(text, 'x'), { leaveOff: NOBODY, fetch: offline })
const html = async (r: string, text: string) => renderToString(createElement(WallPage, { model: await model(r, text) })).replace(/<!-- -->/g, '')
/** The table's rows, in order, as the words of their cells. */
const rows = (h: string) => [...(/<div class="wall-pane wall-pane-table"[\s\S]*?<tbody>([\s\S]*?)<\/tbody>/.exec(h)?.[1] ?? '').matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].map(m => [...m[1]!.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map(c => c[1]!.replace(/<button[\s\S]*?<\/button>/g, '').replace(/<[^>]+>/g, '').trim()))
const rowTags = (h: string) => [...(/<div class="wall-pane wall-pane-table"[\s\S]*?<tbody>([\s\S]*?)<\/tbody>/.exec(h)?.[1] ?? '').matchAll(/<tr([^>]*)>/g)].map(m => m[1]!)

describe('a table narrowed by subject and kind, with no script', () => {
  it('is a drawing a Collections board has in the six themes, after the ones it had; a file may open with it', () => {
    for (const t of ['linen', 'atlas', 'meadow', 'commons', 'evening', 'refi']) expect(variantsOf('collections', t)).toEqual(['tiles', 'grid', 'rows', 'table'])
    expect(variantsOf('collections', 'plain')).toEqual(['rows', 'cards'])
    expect(parseWallConfig(wall('  - { kind: collections, variant: table, source: { shelves: true } }\n', { shelves: SHELVES }), 'x').boards[0]!.variant).toBe('table')
  })

  it('on a page of other groups\' notes it holds only the notes the page already draws, each with its subject and library', async () => {
    const r = repo(), text = wall('  - { kind: collections, source: { shelves: true } }\n', { shelves: SHELVES }), m = await model(r, text)
    expect(m.boards[0]!.find!.map(f => f.title)).toEqual(m.boards[0]!.items.map(i => i.title))
    const h = await html(r, text)
    // wall6 (7 Dec 2026): a note read from a site that names no kind is a site, here as on its face
    expect(rows(h)).toEqual([['Soil one', 'site', 'Soil', 'Alder', 'read 28 Nov 2026', ''], ['Soil two', 'site', 'Soil', 'Birch', 'read 28 Nov 2026', ''], ['Water one', 'site', 'Water', 'Alder', 'read 28 Nov 2026', '']])
    expect(h).toContain('<a href="https://alder.example/1">Soil one</a>')
    expect(h).not.toMatch(/<script|<style/)
  })

  it('narrows by subject: one radio for each subject, and all of them first; no kind to choose where all are one kind', async () => {
    const r = repo(), h = await html(r, wall('  - { kind: collections, source: { shelves: true } }\n', { shelves: SHELVES }))
    expect(h).toMatch(/<fieldset class="wall-find-f"><legend>Subject<\/legend><label><input type="radio" name="find-s-board-1" checked="" value="all"\/>All subjects<\/label><label><input type="radio" class="wall-fq-s0" name="find-s-board-1" value="Soil"\/>Soil<\/label><label><input type="radio" class="wall-fq-s1" name="find-s-board-1" value="Water"\/>Water<\/label><\/fieldset>/)
    expect(h).not.toContain('<legend>Kind</legend>')
    expect(rowTags(h)).toEqual([' class="wall-fr wall-fs-0 wall-fk-0"', ' class="wall-fr wall-fs-0 wall-fk-0"', ' class="wall-fr wall-fs-1 wall-fk-0"'])
  })

  it('on a group\'s own library it holds all its notes, more than the board draws, by subject and by kind', async () => {
    const r = own(), text = wall('  - { kind: collections, source: { library: { own: true, limit: 2 } } }\n', { theme: 'linen' })
    const m = await model(r, text)
    expect(m.boards[0]!.items).toHaveLength(2)
    expect(m.boards[0]!.find).toHaveLength(5)
    const h = await html(r, text)
    expect(rows(h).map(x => x.slice(0, 3)).sort()).toEqual([['Own note 1', 'encyclopedia entry', 'soil'], ['Own note 2', 'encyclopedia entry', 'soil'], ['Own note 3', 'encyclopedia entry', 'water rights'], ['Own note 4', 'claim evidence', 'seed'], ['Own note 5', 'claim evidence', '']])
    expect(rows(h).find(x => x[0] === 'Own note 1')).toEqual(['Own note 1', 'encyclopedia entry', 'soil', '', 'reviewed 20 Nov 2026', ''])
    expect(h).toContain('<legend>Kind</legend>')
    expect(h).toMatch(/<label><input type="radio" class="wall-fq-k0" name="find-k-board-1" value="claim evidence"\/>claim evidence<\/label><label><input type="radio" class="wall-fq-k1" name="find-k-board-1" value="encyclopedia entry"\/>encyclopedia entry<\/label>/)
    expect(h).toContain('<a href="https://lib.example/api/encyclopedia-entry/1.json">Own note 1</a>')
    expect(h).not.toContain('Zed Quillon')
  })

  it('the stylesheet narrows every subject and kind a table can have a radio for, and no more radios are drawn than it covers', async () => {
    const css = readFileSync(fileURLToPath(new URL('../../../portals/assets/portal.css', import.meta.url)), 'utf8')
    for (let i = 0; i < FIND_SUBJECTS; i++) expect(css, `subject ${i}`).toContain(`.wall-find:has(.wall-fq-s${i}:checked) .wall-fr:not(.wall-fs-${i})`)
    for (let i = 0; i < FIND_KINDS; i++) expect(css, `kind ${i}`).toContain(`.wall-find:has(.wall-fq-k${i}:checked) .wall-fr:not(.wall-fk-${i})`)
    expect(css).toContain('.wall-board:has(.wall-v-table:checked) .wall-pane:not(.wall-pane-table)')
    const shelves = Array.from({ length: FIND_SUBJECTS + 3 }, (_x, i) => ({ name: `Subject ${i}`, notes: [{ title: `Note ${i}`, library: 'Alder', how: 'site', read: '2026-11-28', href: `https://alder.example/n${i}` }] }))
    const h = await html(repo(), wall('  - { kind: collections, source: { shelves: true } }\n', { shelves }))
    expect((h.match(/class="wall-fq-s\d+"/g) ?? []).length).toBe(FIND_SUBJECTS)
    expect(rows(h)).toHaveLength(FIND_SUBJECTS + 3)
  })
})
