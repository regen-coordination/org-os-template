import { mkdirSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { WallPage } from '@org-os/portals/page/WallPage'
import { buildPortalSite } from '../../server/portal/site.ts'
import { parseWallConfig } from '@org-os/portals/shape'
import { openIndex } from '@org-os/portals/sources/index'
import { buildWall } from '../../server/portal/v2/wall.ts'
import { mkdtempSync } from './made.ts'

// No amounts (LD-2026-054 item 7), held as the default for every board that draws a note's title (product orchestrator, 29 Nov
// 2026, 21:38 UTC, until it is decided): a title that states an amount of money is not drawn on a page that is not the note's
// own group's, and the build says how many. Everything is invented.
const A = 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa', B = 'did:plc:bbbbbbbbbbbbbbbbbbbbbbbb'
const PAID = ['A grant of $5,000', 'It raised 18 ETH', '12,000 USDC went out']
function reading(notes: [string, string][]) {
  const dir = mkdtempSync(join(tmpdir(), 'portal-am-')), files: Record<string, string> = {}
  const put = (r: string, b: object) => { const t = JSON.stringify(b); mkdirSync(join(dir, r, '..'), { recursive: true }); writeFileSync(join(dir, r), t); files[r] = createHash('sha256').update(t).digest('hex') }
  put('records/n.json', { collection: 'xyz.example.kb.resource', records: notes.map(([did, title], i) => ({ uri: `at://n/${i}`, did, value: { title, domain: 'soil', public_use: 'ok-with-caveat', createdAt: `2026-11-${28 - i}T00:00:00Z` } })) })
  put('libraries/seeds.json', { name: 'seeds', title: 'Seed Library', home: 'https://lib.example', readAt: '2026-11-28T00:00:00Z', notes: notes.map(([, title], i) => ({ publicUse: 'ok-with-caveat', maturity: 'reviewed', review: 'reviewed', short: { title, group: 'Seed Library', link: `https://lib.example/${i}`, date: `2026-11-${28 - i}`, dateKind: 'reviewed' } })) })
  put('certified/groups.json', { groups: [{ did: A, name: 'Alder', place: {}, short: { link: 'https://certified.app/a' } }] }); put('certified/updates.json', { updates: [{ did: A, short: { date: '2026-11-27T00:00:00Z', link: 'https://certified.app/a/1' } }] })
  writeFileSync(join(dir, 'snapshot.json'), JSON.stringify({ readAt: new Date().toISOString(), accounts: [{ name: 'Alder', did: A }, { name: 'Birch', did: B }], files }))
  return openIndex(dir, { leaveOff: { dids: [], sites: [] } })
}
const offline = (() => { throw new Error('no fetch') }) as unknown as typeof fetch
const instance = () => { const r = mkdtempSync(join(tmpdir(), 'portal-ai-')); writeFileSync(join(r, 'kms.yaml'), 'portal: { people: people.yaml }\n'); writeFileSync(join(r, 'people.yaml'), 'people: []\n'); return r }
const file = (boards: string, o: { theme?: string; top?: string } = {}) => `portal: 2\nstarter: network\ntheme: ${o.theme ?? 'atlas'}\ncopy: { title: T, headline: H. }\n${o.top ?? ''}boards:\n${boards}`
const NOTES: [string, string][] = [[B, PAID[0]!], [B, 'How a seed room works'], [B, PAID[1]!], [B, 'A second one'], [B, PAID[2]!], [B, 'A third one']]
async function build(boards: string, o: { theme?: string; top?: string; notes?: [string, string][]; repo?: string; fetch?: typeof fetch } = {}) {
  const said: [string, number][] = [], m = await buildWall(o.repo ?? instance(), parseWallConfig(file(boards, o), 'x'), { fetch: o.fetch ?? offline, index: reading(o.notes ?? NOTES), amounts: (h, n) => said.push([h, n]) })
  return { said, m, page: renderToString(createElement(WallPage, { model: m })) + JSON.stringify(m) }
}
const BOARDS: [string, string][] = [
  ['latest', '  - { kind: latest, source: { index: { limit: 3 } } }\n'], ['notes', '  - { kind: notes, source: { index: { limit: 3 } } }\n'], ['a library’s tiles', '  - { kind: collections, source: { library: { name: seeds, limit: 3 } } }\n'],
  ['the record', '  - { kind: record, source: { certified: { show: updates, notes: 3 } } }\n'],
]
describe.each(BOARDS)('%s', (_n, board) => {
  it.each(['atlas', 'plain'])('in %s draws no title that states an amount, and is not shorter for it', async theme => {
    const { page } = await build(board, { theme }); for (const t of PAID) expect(page, t).not.toContain(t); for (const t of ['How a seed room works', 'A second one', 'A third one']) expect(page, t).toContain(t)
  })
  it('keeps to its limit, the newest of what is left', async () => { const { page } = await build(board, { notes: [...NOTES, [B, 'A fourth one']] }); expect(page).toContain('A third one'); expect(page).not.toContain('A fourth one') })
  it('tells the build how many were kept out, once', async () => { const { said } = await build(board); expect(said).toHaveLength(1); expect(said[0]![1]).toBe(3) })
  it('says nothing where there were none', async () => { expect((await build(board, { notes: [[B, 'How a seed room works'], [B, 'Live since 2026-06-16']] })).said).toEqual([]) })
  it('a board with nothing else is left out of the page, or has only what is not a note', async () => { const { m } = await build(board, { notes: PAID.map(t => [B, t] as [string, string]) }); expect(m.boards.flatMap(b => b.items).filter(i => JSON.stringify(i).match(/grant|raised|went/))).toEqual([]) })
})
describe('a commons’ subjects', () => {
  const shelves = `shelves: ${JSON.stringify([{ name: 'S', notes: [PAID[0], 'A plain one'].map(title => ({ title, library: 'Seed Library', how: 'site', read: '2026-11-28', href: 'https://lib.example/1' })) }])}\n`
  it.each(['collections', 'record'])('%s: the same, and it is counted nowhere', async k => {
    const { page, said, m } = await build(`  - { kind: ${k}, source: { shelves: true } }\n`, { theme: 'meadow', top: shelves + 'opening: boards\n' }); expect(page).not.toContain('5,000'); expect(page).toContain('A plain one'); expect(said[0]![1]).toBe(1)
    if (k === 'collections') expect(m.boards[0]!.shelves![0]!.count).toBe('1 note from 1 library')
  })
})
describe('the group’s own page', () => {
  it('its own library says what it says', async () => {
    const repo = instance(); mkdirSync(join(repo, 'data', 'kb'), { recursive: true }); mkdirSync(join(repo, 'public', 'api'), { recursive: true })
    const one = { id: 'a', title: PAID[0], public_use: 'ok-with-caveat', maturity: 'reviewed', last_reviewed: '2026-11-20' }
    writeFileSync(join(repo, 'data', 'kb', 'resource.yaml'), JSON.stringify({ entries: { a: one } })); writeFileSync(join(repo, 'public', 'api', 'resource.json'), JSON.stringify({ items: [one] }))
    const { page, said } = await build('  - { kind: collections, source: { library: { own: true } } }\n', { repo }); expect(page).toContain('5,000'); expect(said).toEqual([])
  })
  it('its own notes in the index do, and another group’s on the same page do not', async () => {
    const top = `about: "${B}"\n`, mine = `  - { kind: notes, source: { index: { limit: 9, member: "${B}" } } }\n`, theirs = `  - { kind: notes, source: { index: { limit: 9, member: "${A}" } } }\n`, all = '  - { kind: notes, source: { index: { limit: 9 } } }\n'
    expect((await build(mine, { top })).page).toContain('5,000'); expect((await build(theirs, { top, notes: [[A, PAID[0]!], [A, 'Other']] })).page).not.toContain('5,000'); expect((await build(all, { top })).page).not.toContain('5,000')
    expect((await build(mine)).page, 'no about, no own').not.toContain('5,000')
  })
})
describe('the counts and the report', () => {
  it('the counts at the top count what the page may draw', async () => { const o = (await build(BOARDS[0]![1], { top: 'opening: reads\n' })).m.opening!; expect(o.find(c => c.label === 'Libraries')!.n).toBe(6) }) // 3 of the account's 6, 3 of the library's 6
  it('the build’s own report says it, with the board by its place and how many, and none of the titles nor the heading (swarm K1 1)', async () => {
    const repo = instance(), appDist = mkdtempSync(join(tmpdir(), 'portal-ad-')); mkdirSync(join(repo, 'portals')); writeFileSync(join(repo, 'portals', 'net.yaml'), file(BOARDS[0]![1])); writeFileSync(join(appDist, 'index.html'), '<!doctype html><html lang="en"><head><title>x</title></head><body><div id="root"></div></body></html>')
    const r = await buildPortalSite({ repo, name: 'net', appDist, out: join(mkdtempSync(join(tmpdir(), 'portal-ao-')), 'o'), fetch: offline, audience: 'public', index: reading(NOTES) })
    const w = r.warnings.join('\n'); expect(w).toContain('board 1: 3 notes whose title states an amount of money are not drawn'); expect(w).not.toContain('Published lately'); for (const t of PAID) expect(w).not.toContain(t)
  })
})
