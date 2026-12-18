import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { WallPage } from '@org-os/portals/page/WallPage'
import { LOOK_THEMES, type WallModel } from '@org-os/portals/model'
import { drawsReadGroups, parseWallConfig } from '@org-os/portals/shape'
import { layTies } from '@org-os/portals/page/ties'
import { openIndex } from '@org-os/portals/sources/index'
import { buildWall } from '../../server/portal/v2/wall.ts'
import { mkdtempSync } from './made.ts'
import { writeStates } from './states.ts'
/** Nobody has asked to be left off: an empty list is a list (0.4.0, swarm C1 F1: a build for anyone needs one). */
const NOBODY = { dids: [] as string[], sites: [] as string[] }

// What was asked for on 29 Nov 2026 (LD-2026-067) on comparing the built pages with wall5: the graph of how groups are tied (from the link
// records groups publish, and from nothing else), the Record's filter and side column, the commons' Record eight at a time, and
// Organisations that look like what they are. Every name is invented.
const A = 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa', B = 'did:plc:bbbbbbbbbbbbbbbbbbbbbbbb', C = 'did:plc:cccccccccccccccccccccccc', D = 'did:plc:dddddddddddddddddddddddd'
const NOTE = 'xyz.example.kb.resource'
type Link = [string, string]
function reading(o: { rec?: object; readAt?: string; certAt?: string; links?: Link[]; updates?: [string, string][]; notes?: [string, string, string, string?][]; off?: string[]; list?: boolean } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'portal-form-')), files: Record<string, string> = {}
  const put = (r: string, b: object) => { const t = JSON.stringify(b); mkdirSync(join(dir, r, '..'), { recursive: true }); writeFileSync(join(dir, r), t); files[r] = createHash('sha256').update(t).digest('hex') }
  const names: [string, string][] = [[A, 'Alder Commons'], [B, 'Birch Library'], [C, 'Cedar Group'], [D, 'Dogwood Circle']]
  put('certified/groups.json', { readAt: o.certAt ?? '2026-11-28T00:00:00Z', groups: names.map(([did, name]) => ({ did, name, types: ['nonprofit'], place: {}, short: { link: `https://certified.app/${did}` } })) })
  put('certified/updates.json', { readAt: o.certAt ?? '2026-11-28T00:00:00Z', updates: (o.updates ?? [[A, '2026-11-27'], [B, '2026-11-02'], [A, '2026-10-30']]).map(([did, d], i) => ({ did, short: { date: `${d}T10:00:00Z`, link: `https://certified.app/${did}/activity/${i}` } })) })
  put('records/n.json', { collection: NOTE, records: (o.notes ?? [[B, 'How a seed room works', '2026-11-20'], [B, 'Nobody read this one', '2026-11-25', 'source-linked-unreviewed']]).map(([did, title, d, use], i) => ({ uri: `at://n/${i}`, did, value: { title, domain: 'soil', public_use: use ?? 'ok-with-caveat', createdAt: `${d}T00:00:00Z`, ...o.rec } })) })
  put('records/l.json', { collection: 'org.orgosnetwork.link', records: (o.links ?? []).map(([a, b], i) => ({ uri: `at://${a}/org.orgosnetwork.link/${i}`, did: a, value: { subject: b, relation: 'peerOf', createdAt: '2026-11-20T00:00:00Z' } })) })
  writeFileSync(join(dir, 'snapshot.json'), JSON.stringify({ readAt: o.readAt ?? new Date().toISOString(), accounts: names.map(([did, name]) => ({ name, did })), files }))
  writeStates(dir)
  return openIndex(dir, o.off || o.list ? { leaveOff: { dids: o.off ?? [], sites: [] } } : {})
}
const offline = (() => { throw new Error('no fetch') }) as unknown as typeof fetch
const instance = (people = '[]') => { const r = mkdtempSync(join(tmpdir(), 'portal-fi-')); writeFileSync(join(r, 'kms.yaml'), 'portal: { people: people.yaml }\n'); writeFileSync(join(r, 'people.yaml'), `people: ${people}\n`); return r }
const cfg = (boards: string, o: { theme?: string; top?: string } = {}) => parseWallConfig(`portal: 2\nstarter: network\ntheme: ${o.theme ?? 'atlas'}\ncopy: { title: T, headline: H. }\n${o.top ?? ''}boards:\n${boards}`, 'x')
const build = (boards: string, o: { theme?: string; top?: string; index?: ReturnType<typeof reading>; people?: string; empty?: (h: string) => void } = {}) => buildWall(instance(o.people), cfg(boards, o), { fetch: offline, index: o.index ?? reading({ list: true }), ...(o.empty ? { empty: o.empty } : {}) })
const html = (m: WallModel) => renderToString(createElement(WallPage, { model: m })).replaceAll('<!-- -->', '')
/** One drawing of a page that has one board. */
const pane = (h: string, v: string) => { const i = h.indexOf(`wall-pane-${v}"`); expect(i, v).toBeGreaterThan(0); const j = h.indexOf('wall-pane wall-pane-', i + 10), c = h.indexOf('<aside class="wall-card"', i); return h.slice(i, j >= 0 ? j : c >= 0 ? c : h.indexOf('</main>', i)) }
const text = (h: string) => h.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')

const TIES = '  - { kind: map, heading: How the groups are tied, source: { index: {} } }\n'
describe('how the groups are tied', () => {
  it.each(LOOK_THEMES)('%s: draws only the groups a link touches, and nobody else the reading holds', async t => {
    const m = await build(TIES, { theme: t, index: reading({ links: [[A, B]] }) })
    expect(m.boards[0]!.items.filter(i => i.caption === 'node').map(i => i.title)).toEqual(['Alder Commons', 'Birch Library'])
    expect(text(html(m))).not.toMatch(/Cedar|Dogwood/)
  })
  it.each(LOOK_THEMES)('%s: with no link there is no board, and the build says so', async t => {
    const said: string[] = [], m = await build(TIES, { theme: t, index: reading(), empty: h => said.push(h) })
    expect(m.boards).toEqual([]); expect(said).toEqual(['board 1'])
  })
  it('a link with a group that is off the page goes, and a group left with no link goes with it', async () => {
    const m = await build(TIES, { index: reading({ links: [[A, B], [B, C], [C, B], [D, A]], off: [A] }) })
    expect(m.boards[0]!.items.map(i => [i.caption, i.title, i.text, i.meta])).toEqual([['node', 'Birch Library', undefined, 'publishes notes'], ['node', 'Cedar Group', undefined, 'publishes'], ['edge', 'Birch Library', 'Cedar Group', 'both published']])
  })
  it('a plain theme draws every group, as it did', async () => {
    const m = await build(TIES, { theme: 'plain', index: reading({ links: [[A, B]] }) })
    expect(m.boards[0]!.items.filter(i => i.caption === 'node')).toHaveLength(4)
  })
  it('a link one side published runs from the group that says it, whichever comes first in the roster', async () => {
    const edges = async (l: Link[]) => (await build(TIES, { index: reading({ links: l }) })).boards[0]!.items.filter(i => i.caption === 'edge').map(i => [i.title, i.text, i.meta])
    expect(await edges([[B, A]])).toEqual([['Birch Library', 'Alder Commons', 'one side published']])
    expect(await edges([[A, B]])).toEqual([['Alder Commons', 'Birch Library', 'one side published']])
    expect(await edges([[B, A], [A, B]])).toEqual([['Alder Commons', 'Birch Library', 'both published']])
  })
  // Luiz, 10 Dec 2026: "Yes, Constellation" (wall6 board 07, drawn for his pick on 8 Dec), the Ledger on phones.
  it('the graph is a constellation: a curve for each tie, heavy where both name it, a head toward the one named where one does; a name for each group', async () => {
    const p = pane(html(await build(TIES, { index: reading({ links: [[A, B], [B, A], [C, A]] }) })), 'map')
    const ties = p.match(/<g class="wall-tie[^"]*" data-a="n\d+" data-b="n\d+">[\s\S]*?<\/g>/g) ?? []
    expect(ties).toHaveLength(2)
    const two = ties.filter(l => l.includes('wall-tie-both')), one = ties.filter(l => !l.includes('wall-tie-both'))
    expect(two).toHaveLength(1); expect(two[0]).toMatch(/<path d="M[\d.]+ [\d.]+ Q[\d.]+ [\d.]+ [\d.]+ [\d.]+"/); expect(two[0]).not.toContain('wall-tie-head')
    expect(one[0]).toMatch(/<path class="wall-tie-head" d="M-4 -3.2 L3.5 0 L-4 3.2z" transform="translate\([\d.]+ [\d.]+\) rotate\(-?[\d.]+\)"/)
    for (const n of ['Alder Commons', 'Birch Library', 'Cedar Group']) expect(p.match(new RegExp(`<text[^>]*>${n}</text>`, 'g')), n).toHaveLength(1)
    expect(text(p)).toContain('named from both sides'); expect(text(p)).toContain('named from one side, toward the one named')
    expect(text(p)).toContain('2 ties between 3 groups; 1 said by both sides.')
    expect(p).not.toContain('<script')
  })
  it('one tie is said in the singular, and a kind of line that is not drawn is not in the key', async () => {
    const t = text(pane(html(await build(TIES, { index: reading({ links: [[A, B]] }) })), 'map'))
    expect(t).toContain('1 tie between 2 groups; none said by both sides yet.'); expect(t).not.toContain('named from both sides')
  })
  it('a group is drawn by what it publishes: larger for more ties, hollow where it is only named, a ring where it publishes notes', async () => {
    const p = pane(html(await build(TIES, { index: reading({ links: [[A, B], [A, C], [A, D]], notes: [] }) })), 'map')
    const r = (n: string) => Number(new RegExp(`<g class="(wall-tie-g[^"]*)" data-n="n\\d+" tabindex="0" aria-label="${n}[^"]*">[\\s\\S]*?<circle class="wall-tie-node" cx="[\\d.]+" cy="[\\d.]+" r="([\\d.]+)"`).exec(p)![2])
    expect(r('Alder Commons')).toBeGreaterThan(r('Birch Library'))
    for (const n of ['Birch Library', 'Cedar Group', 'Dogwood Circle']) expect(p, n).toMatch(new RegExp(`<g class="wall-tie-g wall-tie-named" data-n="n\\d+" tabindex="0" aria-label="${n}, named by 1, publishes nothing yet">`))
    expect(p).toMatch(/<g class="wall-tie-g" data-n="n\d+" tabindex="0" aria-label="Alder Commons, names 3">/)
    expect(p).not.toContain('wall-tie-ring'); expect(text(p)).toContain('named by a group, publishes nothing yet')
    const q = pane(html(await build(TIES, { index: reading({ links: [[A, B]] }) })), 'map')
    expect(q).toMatch(/aria-label="Birch Library, named by 1, publishes notes">[\s\S]*?<circle class="wall-tie-ring"/)
    expect(text(q)).toContain('publishes notes to the index'); expect(text(q), 'a kind no group is drawn as is not in the key').not.toContain('named by a group')
  })
  it('hovering or focusing a group lights it, its ties and the groups at their other end, with no script', async () => {
    const p = pane(html(await build(TIES, { index: reading({ links: [[A, B], [C, D]] }) })), 'map')
    const id = /<div class="wall-ties-f" id="([^"]+)"/.exec(p)![1]!, n = (name: string) => new RegExp(`data-n="(n\\d+)" tabindex="0" aria-label="${name}`).exec(p)![1]!
    const [a, b, c] = [n('Alder Commons'), n('Birch Library'), n('Cedar Group')]
    expect(p).toContain(`#${id}:has([data-n=${a}]:is(:hover, :focus-visible)) :is([data-a=${a}], [data-b=${a}], [data-n=${a}], [data-n=${b}]) { --wall-lit: 1; }`)
    expect(p).not.toMatch(new RegExp(`#${id}:has\\(\\[data-n=${a}\\][^}]*\\[data-n=${c}\\]`))
    const css = readFileSync(fileURLToPath(new URL('../../../portals/assets/wall.css', import.meta.url)), 'utf8')
    expect(css).toMatch(/\[data-wall\] \.wall-ties-f:has\(\.wall-tie-g:is\(:hover, :focus-visible\)\) :is\(\.wall-tie, \.wall-tie-g\) \{[^}]*opacity: var\(--wall-lit, \.14\)/)
  })
  it('on a phone it is a ledger: a row for each group, most tied first, saying in words whom it names and who names it', async () => {
    const p = pane(html(await build(TIES, { index: reading({ links: [[A, B], [B, A], [C, A]] }) })), 'map')
    const rows = [...p.matchAll(/<li class="wall-tie-row[^"]*">([\s\S]*?)<\/li>/g)].map(m => text(m[1]!).trim())
    expect(rows).toEqual(['Alder Commons names 1 · named by 2 · 1 both sides', 'Birch Library names 1 · named by 1 · 1 both sides', 'Cedar Group names 1'])
    expect(p).toMatch(/<div class="wall-tie-ledger"[^>]*><svg class="wall-tie-gutter"[^>]*aria-hidden="true">/)
    const css = readFileSync(fileURLToPath(new URL('../../../portals/assets/wall.css', import.meta.url)), 'utf8')
    expect(css).toMatch(/\[data-wall\] \.wall-tie-ledger \{[^}]*display: none/)
    expect(css).toMatch(/@media \(max-width: 760px\) \{[^@]*\[data-wall\] \.wall-ties \.wall-ties-f \{ display: none; \}[^@]*\[data-wall\] \.wall-tie-ledger \{ display: grid;/)
  })
  it('each group stands inside the drawing, apart from the others, and where it stands is the same in every build', async () => {
    const many: Link[] = [[A, B], [A, C], [A, D], [B, C]], draw = async () => pane(html(await build(TIES, { index: reading({ links: many }) })), 'map')
    const p = await draw(); expect(await draw()).toBe(p)
    const at = [...p.slice(0, p.indexOf('wall-tie-ledger')).matchAll(/<circle class="wall-tie-node" cx="([\d.]+)" cy="([\d.]+)"/g)].map(x => [Number(x[1]), Number(x[2])] as const); expect(at).toHaveLength(4)
    for (const [x, y] of at) { expect(x).toBeGreaterThanOrEqual(90); expect(x).toBeLessThanOrEqual(910); expect(y).toBeGreaterThanOrEqual(40); expect(y).toBeLessThanOrEqual(500) }
    for (const [i, a] of at.entries()) for (const b of at.slice(i + 1)) expect(Math.hypot(a[0] - b[0], a[1] - b[1])).toBeGreaterThan(60)
  })
  it('rows say it in words: who names whom, or that both say it', async () => {
    const t = text(pane(html(await build(TIES, { index: reading({ links: [[A, B], [B, A], [C, A]] }) })), 'rows'))
    expect(t).toContain('Alder Commons and Birch Library both sides say it'); expect(t).toContain('Cedar Group names Alder Commons one side says it'); expect(t).not.toMatch(/edge|node/)
  })
  it('its drawing is called Graph in the form, and Map where it was', async () => {
    const i = reading({ links: [[A, B]] }); expect(html(await build(TIES, { index: i }))).toMatch(/value="map"[^>]*>Graph</); expect(html(await build(TIES, { theme: 'plain', index: i }))).toMatch(/value="map"[^>]*>Map</)
  })
  it('shows nothing a link record holds but the two groups', async () => {
    const h = html(await build(TIES, { index: reading({ links: [[A, B]] }) })); for (const x of ['peerOf', 'did:plc', 'at://']) expect(h, x).not.toContain(x)
  })
})

const REC = (notes?: number) => `  - { kind: record, source: { certified: { show: updates, limit: 12${notes === undefined ? '' : `, notes: ${notes}`} } } }\n`
describe('the Record of a network: updates and notes', () => {
  it('a file that asks for no notes has none, and no filter', async () => {
    const m = await build(REC()); expect(m.boards[0]!.items).toHaveLength(3); const h = html(m); expect(h).not.toMatch(/wall-filter|How a seed room/); expect(h).not.toContain('wall-f-')
  })
  it.each(['0', '51', '1.5', '"two"', 'true'])('refuses notes: %s', n => { expect(() => cfg(`  - { kind: record, source: { certified: { show: updates, notes: ${n} } } }\n`)).toThrow('notes') })
  it('only a record of updates may have notes', () => {
    expect(() => cfg('  - { kind: globe, source: { certified: { show: groups, notes: 3 } } }\n')).toThrow('notes'); expect(() => cfg('  - { kind: record, source: { certified: { show: groups, notes: 3 } } }\n')).toThrow('notes')
  })
  it('draws them together, newest first, each note with its library, its title, its mark and the day it gives itself', async () => {
    const m = await build(REC(6)), b = m.boards[0]!
    expect(b.items.map(i => i.date)).toEqual(['2026-11-27', '2026-11-25', '2026-11-20', '2026-11-02', '2026-10-30'])
    const t = text(pane(html(m), 'stream'))
    expect(t).toContain('Birch Library via its library added a resource'); expect(t).toContain('dated 20 Nov 2026'); expect(t).toContain('How a seed room works')
    expect(t).toMatch(/Nobody read this one · unreviewed/); expect(t).toContain('Alder Commons via Certified posted an update')
    expect(t).not.toMatch(/Birch Library via its library posted/)
  })
  it('the ledger says the same of a note', async () => {
    const t = text(pane(html(await build(REC(6))), 'ledger')); expect(t).toContain('How a seed room works'); expect(t).toMatch(/Nobody read this one · unreviewed/); expect(t).toContain('November 2026 · 4')
  })
  it('its notes are limited to how many it asked for, the newest', async () => { expect((await build(REC(1))).boards[0]!.items.filter(i => i.text).map(i => i.text)).toEqual(['Nobody read this one']) })
  it('a name nobody said yes to is in no note', async () => {
    const m = await build(REC(6), { index: reading({ notes: [[B, 'A talk with Zed Quillon', '2026-11-20'], [B, 'Another', '2026-11-19']] }), people: '[{ handle: zed-q, title: Zed Quillon, full_name: Zed Quillon, consent_status: unasked, roles: [] }]' })
    expect(html(m)).not.toContain('Quillon'); expect(html(m)).toContain('Another')
  })
  it('a note for nobody outside is in none', async () => { expect(html(await build(REC(6), { index: reading({ notes: [[B, 'Kept back', '2026-11-20', 'internal'], [B, 'Open', '2026-11-19']] }) }))).not.toContain('Kept back') })
  it('a group left off has neither its updates nor its notes', async () => { expect(text(html(await build(REC(6), { index: reading({ off: [B] }) })))).not.toContain('Birch') })
  it('a filter with three choices, no script, that hides in both drawings what is not chosen; with one kind there is none', async () => {
    const h = html(await build(REC(6)))
    expect([...h.matchAll(/<input[^>]*class="wall-f-([a-z]+)"[^>]*>/g)].map(x => x[1])).toEqual(['all', 'updates', 'notes']); expect(h).not.toContain('<script')
    expect(h).toMatch(/class="wall-f-all"[^>]*checked/); expect(h).toMatch(/<legend[^>]*>Show<\/legend>/)
    for (const v of ['stream', 'ledger']) { const p = pane(h, v); expect(p.match(/data-of="update"/g), v).toHaveLength(3); expect(p.match(/data-of="note"/g), v).toHaveLength(2) }
    expect(html(await build(REC(6), { index: reading({ notes: [] }) }))).not.toContain('wall-f-')
    expect(html(await build(REC(6), { index: reading({ updates: [] }) }))).not.toContain('wall-f-')
  })
  it('two boards have each its own filter', async () => { const h = html(await build(REC(6) + REC(6))); const names = [...h.matchAll(/class="wall-f-all"[^>]*/g)].map(x => /name="([^"]+)"/.exec(x[0]!)?.[1] ?? ''); expect(names).toHaveLength(2); expect(new Set(names).size).toBe(2) })
  it('a side column: who posted lately, each once, newest first, with initials and never a picture; and how a line reads', async () => {
    const p = pane(html(await build(REC(6))), 'stream'), s = p.slice(p.indexOf('<aside')); expect(p).toContain('class="wall-side"')
    expect(text(s)).toContain('Posting lately'); expect([...s.matchAll(/<span class="wall-face-n">([^<]*)</g)].map(x => x[1])).toEqual(['Alder Commons', 'Birch Library'])
    expect(text(s)).toContain('How a line reads'); expect(s).not.toContain('<img')
  })
  it('the side column never says a library posted: only who posted an update is in it', async () => {
    const p = pane(html(await build(REC(6), { index: reading({ updates: [[A, '2026-11-27']] }) })), 'stream'), s = p.slice(p.indexOf('<aside'))
    expect([...s.matchAll(/<span class="wall-face-n">([^<]*)</g)].map(x => x[1])).toEqual(['Alder Commons'])
  })
  it('a board that draws notes says where both were read, and the foot says what of them is left out', async () => {
    const m = await build(REC(6)); expect(m.boards[0]!.from!.words).toBe('Certified and libraries'); expect(m.foot!.leftOut).toContain('Notes not marked for public use')
    const n = await build(REC()); expect(n.boards[0]!.from!.words).toBe('Certified'); expect(n.foot!.leftOut).not.toContain('Notes not marked for public use')
  })
  it('a plain theme draws both as it draws its rows', async () => { const t = text(html(await build(REC(6), { theme: 'plain' }))); expect(t).toContain('How a seed room works'); expect(t).toContain('Alder Commons'); expect(html(await build(REC(6), { theme: 'plain' }))).not.toMatch(/wall-f-|wall-filter/) })
})

describe('what looking at the real pages found', () => {
  // all 1,607 notes of the real reading are both reviewed and drafted with AI, and the network's boards marked none of them
  const AI = { maturity: 'reviewed', ai_assisted: true, last_reviewed: '2026-11-20' }, WORDS = 'its record says reviewed and drafted with AI'
  it.each(['stream', 'ledger'])('a note whose record says both says so in the %s', async v => {
    const p = text(pane(html(await build(REC(6), { index: reading({ rec: AI, notes: [[B, 'How a seed room works', '2026-11-20']] }) })), v)); expect(p).toContain(`How a seed room works · ${WORDS}`)
  })
  it.each([[{ maturity: 'reviewed', ai_assisted: false }], [{ maturity: 'reviewed' }], [{ ai_assisted: 'true', maturity: 'reviewed' }]])('%j has no such mark', async rec => { expect(html(await build(REC(6), { index: reading({ rec }) }))).not.toContain(WORDS) })
  it('unreviewed stays the word of a note that is, whatever else it says', async () => { const h = html(await build(REC(6), { index: reading({ rec: AI, notes: [[B, 'One', '2026-11-20', 'source-linked-unreviewed']] }) })); expect(text(h)).toContain('One · unreviewed'); expect(h).not.toContain(WORDS) })
  it.each(['latest', 'notes'])('the %s board says it too', async k => { expect(html(await build(`  - { kind: ${k}, source: { index: {} } }\n`, { index: reading({ rec: AI }) }))).toContain(`Birch Library · ${WORDS}`) })
  it('a library is one library in the counts, whatever its notes are marked', async () => {
    const o = (await build(REC(6), { top: 'opening: reads\n', index: reading({ rec: AI }) })).opening!; expect(o.find(c => c.label === 'Libraries')!.text).toBe('From 1 library, each note in its own place.')
  })
  it.each(['A grant of $5,000 was paid', 'It raised 18 ETH', 'A pool of €2.5m', '12,000 USDC went out', 'R$ 300 each', 'About 40k dollars', 'It cost 5000 DAI', 'They asked for £80', '25 thousand euros', 'USD 4000 a year', '300 BREAD in all', 'It raised 2.5m cUSD', 'EUR 40 a head', '1 million dollars'])('a note whose title states an amount is in no record: %s', async t => {
    const h = html(await build(REC(6), { index: reading({ notes: [[B, t, '2026-11-20'], [B, 'Another note', '2026-11-19']] }) })); expect(h).toContain('Another note'); expect(h).not.toContain(t.replace(/'/g, '&#x27;')); expect(h).not.toContain(t.slice(0, 12))
  })
  it.each(['Live since 2026-06-16', 'The first 90 days', '6 ways to begin', 'GG21 and what followed', 'A method in 3 steps', 'Ethereum mainnet', 'Celo 2.0 and what it changes', '15 op-eds on soil', '12 bread ovens', 'Earth Day 2026', '250k tonnes of carbon', '100M hectares restored'])('a number that is no amount stays: %s', async t => { expect(html(await build(REC(6), { index: reading({ notes: [[B, t, '2026-11-20']] }) }))).toContain(t) })
  it('those kept out do not use up how many it asked for', async () => { expect((await build(REC(1), { index: reading({ notes: [[B, 'It cost $5', '2026-11-25'], [B, 'An older one', '2026-11-01']] }) })).boards[0]!.items.filter(i => i.text).map(i => i.text)).toEqual(['An older one']) })
  it('a record of two readings is dated by the older of them, whichever it is', async () => {
    const day = async (certAt: string, readAt: string) => (await build(REC(6), { index: reading({ certAt, readAt }) })).boards[0]!.from!.at
    const a = new Date(Date.now() - 2 * 86400000).toISOString(), b = new Date(Date.now() - 86400000).toISOString(); expect(await day(a, b)).toBe(a); expect(await day(b, a)).toBe(a)
  })
  it('an update has no kind where there is nothing to tell it from', async () => { expect(html(await build(REC()))).not.toContain('data-of') })
  it('a card keeps the day it was read on one line', async () => { expect(pane(html(await build(ORGS())), 'cards')).toMatch(/<span class="wall-nowrap">· read 28 Nov 2026<\/span>/) })
})

describe('the drawing of the ties', () => {
  const names = ['Alder Commons', 'Birch Library', 'Cedar Seed Cooperative', 'Dogwood Circle', 'Elm River Assembly', 'Fern Valley Network', 'Grove Knowledge Commons', 'Hazel Workshop', 'Juniper Coast Hub']
  const ties = ([[5, 0, 1], [5, 1, 1], [5, 2, 0], [5, 3, 0], [4, 5, 0], [6, 1, 1], [6, 7, 0], [8, 5, 1], [3, 4, 0], [7, 0, 0]] as const).map(([a, b, both]) => ({ a: names[a]!, b: names[b]!, both: both === 1 }))
  const SETS: [string, string[], typeof ties][] = [['nine', names, ties], ['two', names.slice(0, 2), [{ a: names[0]!, b: names[1]!, both: true }]], ['three in a row', names.slice(0, 3), [{ a: names[0]!, b: names[1]!, both: false }, { a: names[1]!, b: names[2]!, both: false }]], ['a star', names, names.slice(1).map(b => ({ a: names[0]!, b, both: false }))]]
  // drawings where a name placed without looking lies on another or on a mark: found by trying 54 of them
  const MORE = ['Alder', 'Birch Library', 'Cedar Seed Cooperative', 'Dogwood', 'Elm River Assembly', 'Fern Valley Network', 'Grove Knowledge Commons', 'Hazel Workshop', 'Ivy', 'Juniper Coast Hub', 'Kelp Forest Guild', 'Linden Street Kitchen', 'Maple', 'Nettle Farm', 'Oak Assembly', 'Pine Tool Library']
  for (const n of [6, 11, 14, 15, 16]) for (const [k, ring] of [['a line', false], ['a ring', true], ['pairs', null]] as const) SETS.push([`${n} in ${k}`, MORE.slice(0, n), MORE.slice(0, n).flatMap((a, i, all) => (ring === null ? (i % 2 ? [{ a: all[i - 1]!, b: a, both: false }] : []) : i + 1 < n || ring ? [{ a, b: all[(i + 1) % n]!, both: false }] : []))])
  const box = (n: string, l: { x: number; y: number; anchor: string }) => { const w = n.length * 9.2, x0 = l.anchor === 'start' ? l.x : l.anchor === 'end' ? l.x - w : l.x - w / 2; return { x0, x1: x0 + w, y0: l.y - 13, y1: l.y + 4 } }
  it.each(SETS)('%s: no name lies on another, on a group, or outside the frame', (_n, ns, ts) => {
    const at = layTies(ns, ts), boxes = ns.map(n => box(n, at.get(n)!.label))
    for (const [i, b] of boxes.entries()) {
      expect(b.x0, ns[i]).toBeGreaterThanOrEqual(0); expect(b.x1, ns[i]).toBeLessThanOrEqual(1000); expect(b.y0, ns[i]).toBeGreaterThanOrEqual(0); expect(b.y1, ns[i]).toBeLessThanOrEqual(540)
      for (const [j, c] of boxes.entries()) if (j > i) expect(b.x0 < c.x1 && c.x0 < b.x1 && b.y0 < c.y1 && c.y0 < b.y1, `${ns[i]} on ${ns[j]}`).toBe(false)
      for (const n of ns) { const p = at.get(n)!; expect(p.x + 9 > b.x0 && p.x - 9 < b.x1 && p.y + 9 > b.y0 && p.y - 9 < b.y1, `${ns[i]} on the mark of ${n}`).toBe(false) }
    }
  })
  it('on a phone it is as wide as can be read, and scrolls in its own frame, by keyboard too', async () => {
    const p = pane(html(await build(TIES, { index: reading({ links: [[A, B]] }) })), 'map'); expect(p).toMatch(/<div class="wall-ties-f" id="[^"]+" tabindex="0" role="group" aria-label="The drawing, which scrolls sideways where it is wider than the page">\s*<svg/)
    const css = readFileSync(fileURLToPath(new URL('../../../portals/assets/wall.css', import.meta.url)), 'utf8'); expect(css).toMatch(/\.wall-ties-f \{[^}]*overflow-x: auto/); expect(css).toMatch(/@media[^{]*\{[^@]*\.wall-ties svg \{ min-width: 7\d\dpx/)
  })
  it('uses its frame: nine groups reach across most of it', () => { const P = [...layTies(names, ties).values()], x = P.map(p => p.x), y = P.map(p => p.y); expect(Math.max(...x) - Math.min(...x)).toBeGreaterThan(640); expect(Math.max(...y) - Math.min(...y)).toBeGreaterThan(360) })
  it('a name is crossed by few lines: in nine groups and ten ties, at most two', () => {
    const at = layTies(names, ties), hit = (b: ReturnType<typeof box>, p: { x: number; y: number }, q: { x: number; y: number }) => Array.from({ length: 101 }, (_x, k) => ({ x: p.x + (q.x - p.x) * k / 100, y: p.y + (q.y - p.y) * k / 100 })).some(o => o.x > b.x0 && o.x < b.x1 && o.y > b.y0 && o.y < b.y1)
    expect(names.flatMap(n => ties.filter(t => hit(box(n, at.get(n)!.label), at.get(t.a)!, at.get(t.b)!))).length).toBeLessThanOrEqual(2)
  })
})

const n = (i: number, o: object = {}) => ({ title: `Note ${i}`, library: i % 2 ? 'Reed Library' : 'Grove Commons', how: 'site', read: '2026-11-28', href: `https://reed.example/${i}`, ...o })
const shelves = (count: number, o: object = {}) => `shelves: ${JSON.stringify([{ name: 'Starting a place', notes: Array.from({ length: count }, (_x, i) => n(i + 1, o)) }])}\n`
const BOTH = '  - { kind: collections, source: { shelves: true } }\n  - { kind: record, source: { shelves: true } }\n', JUST = '  - { kind: record, source: { shelves: true } }\n'
describe('the Record of a commons', () => {
  it('shows eight, the rest behind a fold that says how many, and draws every one of them', async () => {
    const p = pane(html(await build(JUST, { top: shelves(11), theme: 'meadow' })), 'stream'), i = p.indexOf('<details')
    expect(p.slice(0, i).match(/<article/g)).toHaveLength(8); expect(p.slice(i).match(/<article/g)).toHaveLength(3); expect(text(p.slice(i))).toContain('3 more')
  })
  it('eight or fewer have no fold', async () => { for (const c of [1, 8]) expect(pane(html(await build(JUST, { top: shelves(c), theme: 'meadow' })), 'stream'), String(c)).not.toContain('<details') })
  it('the ledger has them all, unfolded', async () => { const p = pane(html(await build(JUST, { top: shelves(11), theme: 'meadow' })), 'ledger'); expect(p).not.toContain('<details'); expect(p.match(/wall-lrow"/g)).toHaveLength(11) })
  it('a note is its title, large, and a link that says open the note; one with no address has no link', async () => {
    const p = pane(html(await build(JUST, { top: shelves(1), theme: 'meadow' })), 'stream'); expect(p).toMatch(/<h3 class="wall-post-h">Note 1/); expect(p).toMatch(/<a href="https:\/\/reed\.example\/1"[^>]*>Open the note/)
    const q = pane(html(await build(JUST, { top: shelves(1, { href: undefined, how: 'account', account: A }), theme: 'meadow' })), 'stream'); expect(q).toContain('Note 1'); expect(q).not.toContain('Open the note'); expect(q).not.toContain('<a href="https')
  })
  it('two notes’ links can be told apart by ear', async () => { const p = pane(html(await build(JUST, { top: shelves(2), theme: 'meadow' })), 'stream'); expect(p).toContain('aria-label="Open the note: Note 1"'); expect(p).toContain('aria-label="Open the note: Note 2"') })
  it('its subject leads to the Collections board where the page has one, and is only words where it has not', async () => {
    expect(pane(html(await build(BOTH, { top: shelves(1), theme: 'meadow' })).slice(0), 'stream')).toContain('<a href="#board-1">Starting a place</a>')
    const p = pane(html(await build(JUST, { top: shelves(1), theme: 'meadow' })), 'stream'); expect(p).toContain('Starting a place'); expect(p).not.toContain('href="#board')
  })
})

describe('the Collections board of a commons', () => {
  it('says how many notes each library has', async () => {
    const b = (await build(BOTH, { top: shelves(3), theme: 'meadow' })).boards[0]!; expect(b.shelves![0]!.libraries).toEqual([{ name: 'Reed Library', notes: 2 }, { name: 'Grove Commons', notes: 1 }])
    const t = text(html(await build(BOTH, { top: shelves(3), theme: 'meadow' }))); expect(t).toContain('Reed Library · 2'); expect(t).toContain('Grove Commons · 1')
  })
  it('the drawing it opens with is first in its switch', async () => {
    const h = html(await build(BOTH, { top: shelves(1), theme: 'meadow' })), i = h.indexOf('<fieldset'), f = h.slice(i, h.indexOf('</fieldset>', i)); expect([...f.matchAll(/value="([a-z]+)"/g)].map(x => x[1])).toEqual(['tiles', 'grid', 'rows', 'table']) // tiles first since wall6 (7 Dec 2026); rows first until then
  })
})

describe('one way to write a day, in the form', () => {
  it.each(LOOK_THEMES)('%s', async t => {
    const l = '  - { kind: links, source: { list: [{ title: One, date: 2026-11-28 }] } }\n  - { kind: cards, source: { list: [{ title: Two, date: 2026-11-28 }] } }\n'
    const h = html(await build(BOTH + l, { top: shelves(2), theme: t })).replace(/dateTime="[^"]*"/gi, ''); expect(h).not.toMatch(/\d{4}-\d{2}-\d{2}/); expect(h).toContain('28 Nov 2026')
  })
  it('a plain theme writes it as it did', async () => { expect(html(await build('  - { kind: links, source: { list: [{ title: One, date: 2026-11-28 }] } }\n', { theme: 'plain' }))).toContain('2026-11-28'); const h = html(await build('  - { kind: links, source: { list: [{ title: One, date: 2026-11-28 }] } }\n', { theme: 'plain' })); for (const v of ['rows', 'cards']) { expect(pane(h, v), v).toContain('2026-11-28'); expect(pane(h, v), v).not.toContain('28 Nov') } })
})

const ORGS = (o = '') => `  - { kind: cards, heading: Organisations, source: { list: [{ title: Alder Commons, text: "“We keep seed.”", caption: its own words, href: "https://www.alder.example/about", read: 2026-11-28 }${o}] } }\n`
describe('a group read from its own public page', () => {
  it('is an item of a list with the day it was read; a day that is none, or one with no address, is refused', () => {
    expect((cfg(ORGS()).boards[0]!.source as { list: object[] }).list[0]).toMatchObject({ read: '2026-11-28' })
    expect(() => cfg('  - { kind: cards, source: { list: [{ title: A, href: "https://a.example", read: soon }] } }\n')).toThrow('read'); expect(() => cfg('  - { kind: cards, source: { list: [{ title: A, href: "https://a.example", read: 2026-13-45 }] } }\n')).toThrow('read')
    expect(() => cfg('  - { kind: cards, source: { list: [{ title: A, read: 2026-11-28 }] } }\n')).toThrow('href')
    expect(() => cfg('  - { kind: cards, source: { list: [{ title: A, href: "https://a.example", date: 2026-11-28, read: 2026-11-28 }] } }\n')).toThrow('read')
  })
  it.each(LOOK_THEMES)('%s: its card has its initials, its name as a link, the address it was read at, the day, and its words', async t => {
    const p = pane(html(await build(ORGS(), { theme: t })), 'cards')
    expect(p).toContain('<span class="wall-av" aria-hidden="true">AC</span>'); expect(p).toMatch(/<a class="wall-link wall-link-out" href="https:\/\/www\.alder\.example\/about">Alder Commons<\/a>/)
    expect(text(p)).toContain('alder.example · read 28 Nov 2026'); expect(text(p)).not.toContain('www.alder'); expect(text(p)).toContain('“We keep seed.”'); expect(text(p)).toContain('its own words'); expect(p).not.toContain('<img')
  })
  it('its row says it too', async () => { const t = text(pane(html(await build(ORGS())), 'rows')); for (const x of ['Alder Commons', '“We keep seed.”', 'alder.example', 'read 28 Nov 2026']) expect(t, x).toContain(x) })
  it('the board, and the foot, say where it was read; a board with one item that was not read says this portal’s file', async () => {
    const m = await build(ORGS()); expect(m.boards[0]!.from!.words).toBe('their public pages'); expect(m.foot!.read).toEqual(['their public pages'])
    expect((await build(ORGS(', { title: Other }'))).boards[0]!.from!.words).toBe('this portal’s file')
  })
  it('the counts say "in their own words" only where every one is, and "read" where every one was read', async () => {
    const top = 'opening: boards\n', one = async (b: string) => (await build(b, { top })).opening![0]!
    expect(await one(ORGS())).toMatchObject({ n: 1, unit: 'in its own words', text: 'Read from its public page.' })
    expect(await one(ORGS(', { title: B, text: "“B.”", href: "https://b.example", read: 2026-11-28 }'))).toMatchObject({ n: 2, unit: 'in their own words', text: 'Read from each one’s public page.' })
    expect(await one(ORGS(', { title: B, text: "What we say of it.", href: "https://b.example", read: 2026-11-28 }'))).toMatchObject({ n: 2, unit: 'read', text: 'Read from each one’s public page.' })
    expect(await one(ORGS(', { title: B }'))).toEqual({ label: 'Organisations', n: 2, unit: 'on this page', from: undefined })
  })
  it('did not ask to be here: the page needs the way to be left off, and the keeper’s list reaches it', async () => {
    expect(drawsReadGroups(cfg(ORGS(', { title: Ours }')))).toBe(true); expect(drawsReadGroups(cfg(ORGS()))).toBe(true); expect(drawsReadGroups(cfg('  - { kind: cards, source: { list: [{ title: A, href: "https://a.example" }] } }\n'))).toBe(false)
    const index = Object.assign(() => [], { leftOff: true as const, off: (h: string) => h === 'https://www.alder.example/about' }) as never
    expect((await build(ORGS(', { title: Other, href: "https://o.example", read: 2026-11-28 }'), { index })).boards[0]!.items.map(i => i.title)).toEqual(['Other'])
    const stop = Object.assign(() => [], { leftOff: true as const, off: () => { throw new Error('entry 1') } }) as never; await expect(build(ORGS(), { index: stop })).rejects.toThrow('entry 1')
  })
  it('an item of the file’s own that names the same address stays: the file speaks for its group', async () => {
    const index = Object.assign(() => [], { leftOff: true as const, off: () => true }) as never; expect((await build('  - { kind: cards, source: { list: [{ title: A, href: "https://a.example" }] } }\n', { index })).boards[0]!.items).toHaveLength(1)
  })
})

describe('the leave-off list reaches a note that has no address', () => {
  const one = (o: object) => `shelves: ${JSON.stringify([{ name: 'S', notes: [n(1, o), n(2, { title: 'Other' })] }])}\n`
  it('a note has an address or an account, or it is refused: one with neither could never be left off', () => {
    expect(() => cfg(JUST, { top: one({ href: undefined }) })).toThrow('account'); expect(() => cfg(JUST, { top: one({ href: undefined, account: 'alder' }) })).toThrow('account'); expect(() => cfg(JUST, { top: one({ href: undefined, account: A }) })).not.toThrow()
  })
  it('by its account: it is drawn nowhere and counted nowhere, in either board', async () => {
    for (const o of [{ href: undefined, account: A }, { account: A }]) { const m = await build(BOTH, { top: 'opening: boards\n' + one(o), index: reading({ off: [A] }), theme: 'meadow' }); expect(JSON.stringify(m) + html(m)).not.toContain('Note 1'); expect(m.opening![0]!.text).toBe('1 note from 1 library, each in its own place.') }
  })
  it('another account’s stays, and the account itself is on no page', async () => {
    const m = await build(BOTH, { top: one({ href: undefined, account: A }), index: reading({ off: [B] }), theme: 'meadow' }); expect(html(m)).toContain('Note 1'); expect(html(m) + JSON.stringify(m)).not.toContain(A)
  })
  it('a group that said it itself, connecting: nobody, is left off here too, with no list at all', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'portal-fq-')); writeFileSync(join(dir, 'snapshot.json'), JSON.stringify({ readAt: new Date().toISOString(), accounts: [{ name: 'Alder', did: A, connecting: 'nobody' }], files: {} }))
    // with no list at all, only a preview is built now (0.4.0, swarm C1 F1): the group's own word still leaves it off
    const m = await buildWall(instance(), cfg(BOTH, { top: one({ href: undefined, account: A }), theme: 'meadow' }), { fetch: offline, index: openIndex(dir), preview: true }); expect(html(m)).not.toContain('Note 1')
  })
})

describe('a note that is both reviewed and drafted with AI', () => {
  it('says so in the words chosen on 29 Nov, and "review unclear" nowhere', async () => {
    const t = text(html(await build(BOTH, { top: shelves(1, { review: 'unclear' }), theme: 'meadow' }))); expect(t).toContain('its record says reviewed and drafted with AI'); expect(t).not.toContain('review unclear')
  })
})

describe("what it runs on: the tools it reads, and a second row of those that work with the same accounts (wall6, 8 Dec 2026)", () => {
  const RUNS = (more = '') => `  - kind: runs\n    source: { list: [{ title: Ledger Tool, text: Keeps the records., href: "https://ledger.example" }, { title: Loom, text: A tool for finding partners., caption: nothing read }] }\n${more}`
  const ALONG = '    alongside:\n      - { title: Field App, text: Sightings by the people who keep the sites., href: "https://field.example" }\n      - { title: Board Maker, text: Who built what. }\n'
  it('a runs board may name the apps beside it, and draws them as a second row under their own words, in the same board', async () => {
    const h = html(await build(RUNS(ALONG)))
    const i = h.indexOf('Ledger Tool'), j = h.indexOf('Works with the same accounts'), k = h.indexOf('Field App')
    expect(i).toBeGreaterThan(0); expect(j).toBeGreaterThan(i); expect(k).toBeGreaterThan(j)
    expect(h.slice(j, k)).not.toContain('<section')
    expect(text(h)).toContain('Works with the same accounts · not read by this page yet')
    expect(h).toContain('href="https://field.example"'); expect(text(h)).toContain('nothing read')
  })
  it('a board with none draws no second row', async () => { expect(text(html(await build(RUNS())))).not.toContain('Works with the same accounts') })
  it('only a runs board has them, and each is an item as a list has', () => {
    expect(() => cfg(`  - kind: joining\n    source: { list: [{ title: A }] }\n${ALONG}`)).toThrow('only a runs board has alongside')
    expect(() => cfg(RUNS('    alongside: []\n'))).toThrow('alongside')
    expect(() => cfg(RUNS('    alongside:\n      - { title: X, href: "http://x.example" }\n'))).toThrow('https://')
  })
})

// Luiz, 8 Dec 2026, looking at the engine's pages beside the mock-ups: "quite a few elements I'm seeing seem to be not as nicely
// designed as in the previous mockups - ie the knowledge collection board, toggles/details on the boards, blocks in boards 8
// and 9". Each board below is drawn as wall6 (docs/temp/2026-12-07-wall6) draws it; the words stay the file's.
describe('the boards drawn as wall6 draws them (8 Dec 2026)', () => {
  const css = readFileSync(fileURLToPath(new URL('../../../portals/assets/wall.css', import.meta.url)), 'utf8')
  const RUNS = `  - kind: runs\n    source: { list: [{ title: org-os, text: Files a group owns., href: "https://org-os.example" }, { title: The network index, text: Reads what groups publish. }, { title: Libraries (kms), text: Notes for public use. }, { title: Certified, text: Accounts and updates., href: "https://certified.example" }, { title: Loom, text: A tool for partners., caption: nothing read }] }\n    alongside:\n      - { title: Field App, text: Sightings., href: "https://field.example" }\n`
  it('what it runs on is one joined grid of its tools, each a link where it has an address, its source marked, its own line at its foot', async () => {
    const h = html(await build(RUNS))
    expect(h.match(/<ul class="wall-apps">/g)).toHaveLength(2)
    expect(h).toMatch(/<li class="wall-app"><a class="wall-app-a" href="https:\/\/org-os\.example">/)
    expect(h).toMatch(/<li class="wall-app"><div class="wall-app-a">[\s\S]*?The network index/)
    expect([...h.matchAll(/data-src="([a-z]+)"/g)].map(m => m[1])).toEqual(['files', 'index', 'library', 'certified'])
    expect(h).toContain('<span class="wall-app-n">nothing read</span>')
    expect(h).toMatch(/<li class="wall-app wall-app-along"><a class="wall-app-a" href="https:\/\/field\.example">/)
    expect(html(await build(RUNS, { theme: 'plain' }))).not.toContain('wall-apps')
    expect(h, 'one drawing, so no switch, as wall6 has none').not.toContain('name="variant-board-1"')
    expect(css).toMatch(/\[data-wall\] \.wall-apps \{[^}]*grid-template-columns: repeat\(auto-fill, minmax\(230px, 1fr\)\);[^}]*border-block-start: 1px solid var\(--edge\);/)
  })
  // Luiz, 10 Dec 2026: "bring the boxes to 7. Being in it as in 6. What it runs on - let's use reusable formats as much as possible"
  it('being in it is drawn in what it runs on\'s boxes: one grid, a box per item, a link in the file\'s words where it has an address', async () => {
    const h = html(await build(`  - kind: joining\n    source: { list: [{ title: Publish, text: From your own account. }, { title: Run it, text: org-os is open., href: "https://org-os.example", caption: See org-os }] }\n`))
    expect(h).toContain('<ul class="wall-apps">'); expect(h).not.toContain('wall-joins'); expect(h).not.toContain('name="variant-board-1"')
    expect(h).toMatch(/<li class="wall-app"><div class="wall-app-a"><h3 class="wall-app-t">Publish<\/h3>/)
    expect(h).toMatch(/<li class="wall-app"><a class="wall-app-a" href="https:\/\/org-os\.example"><h3 class="wall-app-t">Run it<\/h3>[\s\S]*?<span class="wall-app-n">See org-os<\/span>/)
    expect(h, 'a step of joining is no source, so it carries no source mark').not.toContain('data-src=')
  })
  it('asked and offered names the eight kinds of support, money one of them, while it waits', async () => {
    const h = html(await build(`  - kind: asks\n    source: { index: {} }\n    waits: { text: Nothing is read yet. }\n`))
    const strip = h.slice(h.indexOf('wall-kinds'), h.indexOf('wall-waits'))
    expect([...strip.matchAll(/<b>([A-Z][a-z])<\/b>/g)].map(m => m[1])).toEqual(['Li', 'Ma', 'In', 'Ex', 'So', 'Fi', 'Cu', 'Sp'])
    expect(text(strip)).toContain('Money')
    expect(html(await build(`  - kind: asks\n    source: { index: {} }\n    waits: { text: Nothing is read yet. }\n`, { theme: 'plain' }))).not.toContain('wall-kinds')
  })
  // Luiz, 10 Dec 2026: "collections cards are still not clickable/openable". A button placed absolutely keeps its own size
  // (it is sized like a form control, not stretched by its insets), so with no text it was a point: it is given the tile's size.
  it('a tile opens its card from anywhere on it: the button is the tile\'s own size, not a chip in its caption', () => {
    const rule = /\[data-wall\] \.wall-tile > \.wall-open \{([^}]*)\}/.exec(css)?.[1] ?? ''
    for (const d of ['position: absolute', 'inset-block-start: 0', 'inset-inline-start: 0', 'inline-size: 100%', 'block-size: 100%', 'z-index: 1']) expect(rule, d).toContain(d)
    expect(css).toMatch(/\[data-wall\] \.wall-tile \.wall-face a \{[^}]*z-index: 2;/)
    expect(css).toMatch(/\[data-wall\] \.wall-tile:has\(> \.wall-open:focus-visible\) \.wall-face \{[^}]*outline/)
  })
  // Luiz, 10 Dec 2026: "the board/header chevron seems better designed in the mockups ie they are together in an element ...
  // let's also consider showing where the board is pulling from right away".
  it('a board\'s head holds its number and its chevron in one element, and says where it reads from while folded', async () => {
    const h = html(await build(RUNS)), head = /<summary class="wall-board-h">([\s\S]*?)<\/summary>/.exec(h)![1]!
    expect(head).toMatch(/^<span class="wall-fold" aria-hidden="true"><span class="portal-sec-no">01<\/span><svg [^>]*viewBox="0 0 12 12"/)
    expect(head).toMatch(/<p class="wall-from" data-from="file">Read from <b>this portal’s file<\/b><\/p>$/)
    expect(css).toMatch(/\[data-wall\] \.wall-fold \{[^}]*border: 1px solid var\(--edge-2\);[^}]*border-radius: 12px;/)
    expect(css).toMatch(/\[data-wall\] \.wall-board:not\(\[open\]\) \.wall-fold svg \{[^}]*transform: rotate\(-90deg\)/)
    expect(css).toMatch(/\[data-wall\] \.wall-board-h:has\(> \.wall-fold\)::after \{[^}]*content: none/)
    const plain = html(await build(RUNS, { theme: 'plain' }))
    expect(plain, 'the plain themes keep their head').not.toContain('wall-fold'); expect(plain).not.toContain('wall-from')
  })
  it('the record\'s filter reads as wall6\'s chips', () => {
    expect(css).toMatch(/\[data-wall\] \.wall-filter label:has\(input:checked\) \{[^}]*border-color: var\(--ink\); color: var\(--ink\);/)
  })
})
