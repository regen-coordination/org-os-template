import { mkdirSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { WallPage } from '../../app/src/portal/wall/WallPage.tsx'
import { LOOK_THEMES } from '../../app/src/portal/wall/wall.model.ts'
import { parseWallConfig } from '../../server/portal/v2/shape.ts'
import { openIndex } from '../../server/portal/v2/sources/index.ts'
import { wallText } from '../../server/portal/v2/write.ts'
import { buildWall } from '../../server/portal/v2/wall.ts'
import { mkdtempSync } from './made.ts'

const A = 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa'
const group = (n: number, o: object = {}) => ({ did: `did:plc:g${String(n).padStart(23, 'a')}`, name: `Group ${n}`, types: [], place: {}, short: { link: `https://certified.app/${n}` }, ...o })
function reading(groups: object[]) {
  const dir = mkdtempSync(join(tmpdir(), 'portal-pi-')), files: Record<string, string> = {}, put = (rel: string, b: object) => { const t = JSON.stringify(b); mkdirSync(join(dir, rel, '..'), { recursive: true }); writeFileSync(join(dir, rel), t); files[rel] = createHash('sha256').update(t).digest('hex') }
  put('records/n.json', { collection: 'xyz.example.kb.resource', records: [{ uri: `at://${A}/n/1`, did: A, value: { title: 'An alder note', domain: 'd', public_use: 'ok-with-caveat', createdAt: '2026-11-20T00:00:00Z' } }] })
  put('certified/groups.json', { groups }); put('certified/updates.json', { updates: [{ did: (groups[0] as { did: string }).did, short: { date: '2026-11-21T00:00:00Z', link: 'https://certified.app/u' } }] })
  writeFileSync(join(dir, 'snapshot.json'), JSON.stringify({ readAt: new Date().toISOString(), accounts: [{ name: 'Alder', did: A }], files })); return openIndex(dir, { leaveOff: { dids: [], sites: [], checked: [] } })
}
const people = () => { const r = mkdtempSync(join(tmpdir(), 'portal-pp-')); writeFileSync(join(r, 'kms.yaml'), 'portal: { people: p.yaml }\n'); writeFileSync(join(r, 'p.yaml'), 'people: []\n'); return r }
const FILE = (b: string, theme = 'atlas') => `portal: 2\nstarter: network\ntheme: ${theme}\ncopy: { title: T, headline: H. }\nboards:\n${b}`
const JOIN = (o = '') => `  - { kind: joining, heading: Being in it, ${o}source: { list: [{ title: One }] } }\n`
const GROUPS = [group(1, { place: { name: 'Peru', lat: -12, lon: -77 } }), group(2), group(3, { place: { name: 'Kenya' } })]
const page = async (b: string, theme = 'atlas', groups: object[] = GROUPS) => renderToString(createElement(WallPage, { model: await buildWall(people(), parseWallConfig(FILE(b, theme), 'x'), { fetch: (() => { throw new Error('no fetch') }) as never, index: reading(groups) }) })).replaceAll('<!-- -->', '')
const GLOBE = '  - { kind: globe, source: { certified: { show: groups, limit: 500 } } }\n', RECORD = '  - { kind: record, source: { certified: { show: updates, limit: 5, notes: 3 } } }\n'

describe('the ways in, in words', () => {
  it('a board says what its way is; one that says none is called by its heading', async () => { const h = await page(JOIN('way: Read how to join, ') + RECORD); const ways = /<p class="wall-ways">([\s\S]*?)<\/p>/.exec(h)![1]!; expect(ways).toContain('>Read how to join</a>'); expect(ways).toContain('>The record</a>'); expect(ways).not.toContain('>Being in it</a>') })
  it('its heading, and its place in the bar, stay its own', async () => { const h = await page(JOIN('way: Read how to join, ') + RECORD); expect(h).toMatch(/<h2[^>]*>Being in it<\/h2>/); expect(/<nav[\s\S]*?<\/nav>/.exec(h)![0]).toContain('Being in it') })
  it.each(['way: ""', 'way: 7', 'way: [x]', `way: ${'x'.repeat(61)}`])('refuses %s', o => { expect(() => parseWallConfig(FILE(JOIN(`${o}, `)), 'x')).toThrow('way') })
  it('it is kept when the file is written again', () => { const c = parseWallConfig(FILE(JOIN('way: Read how to join, ')), 'x'); expect(parseWallConfig(wallText(c), 'x')).toEqual(c); expect(c.boards[0]!.way).toBe('Read how to join') })
  it('a name in it stops the build like any of the page’s words', async () => { const r = people(); writeFileSync(join(r, 'p.yaml'), 'people:\n  - { handle: zed-h, title: Zed Quillon, full_name: Zed Quillon, consent_status: unasked, roles: [] }\n'); const { drawDraft } = await import('../../server/portal/v2/screen.ts'); await expect(drawDraft(r, parseWallConfig(FILE(JOIN('way: Ask Zed Quillon, ') + JOIN()), 'x'), { fetch: (() => { throw new Error('no fetch') }) as never })).rejects.toThrow('name') })
  it.each(['plain', 'house', 'bare'])('%s draws as it did', async t => { expect(await page(JOIN('way: Read how to join, ') + RECORD, t)).not.toContain('Read how to join') })
})
describe('where each line was read', () => {
  it.each(LOOK_THEMES.map(t => [t]))('%s: in a record of updates and notes, each line carries the mark of its own reading, and says it in words', async t => {
    const h = await page(RECORD, t), lines = [...h.matchAll(/<(article|li) class="(wall-post|wall-lrow)"[^>]*data-read="([a-z]+)"[\s\S]*?<\/\1>/g)]; expect(new Set(lines.map(m => m[3]))).toEqual(new Set(['certified', 'index'])); for (const m of lines) expect(m[0]).toMatch(/<span class="sr-only">read from (Certified|the network index)<\/span>/)
  })
  it.each([['stream', 'article'], ['ledger', 'li']])('in the %s, a note is of the index and an update of Certified, every one', async (v, tag) => {
    const h = await page(RECORD), i = h.indexOf(`wall-pane-${v}"`), j = h.indexOf('wall-pane wall-pane-', i + 10), p = h.slice(i, j < 0 ? h.length : j), lines = [...p.matchAll(new RegExp(`<${tag} class="(?:wall-post|wall-lrow)"([^>]*)>([\\s\\S]*?)</${tag}>`, 'g'))]
    const said = lines.map(l => [/data-of="(\w+)"/.exec(l[1]!)?.[1], /data-read="(\w+)"/.exec(l[1]!)?.[1], /sr-only">read from ([^<]+)</.exec(l[2]!)?.[1]]); expect(said.length).toBe(2); expect(said.sort()).toEqual([['note', 'index', 'the network index'], ['update', 'certified', 'Certified']])
  })
  it('a record of updates alone marks none of them', async () => { const h = await page('  - { kind: record, source: { certified: { show: updates, limit: 5 } } }\n'); expect(h).toContain('posted an update'); expect(h).not.toContain('data-read'); expect(h).not.toContain('read from Certified</span>') })
  it('a board of one reading says it once, as before', async () => { expect(await page(GLOBE)).not.toContain('data-read=') })
  it('a plain theme draws as it did', async () => { expect(await page(RECORD, 'plain')).not.toContain('data-read') })
})
describe('the groups with no point', () => {
  const under = (h: string) => /<div class="wall-noplace">([\s\S]*?)<\/div><!--\/noplace-->|<details class="wall-noplace">([\s\S]*?)<\/details>/.exec(h)
  it('are under the map, by their names and initials, with where they are read, and how many', async () => { const m = under(await page(GLOBE)); expect(m).not.toBeNull(); const t = m![0]; expect(t).toContain('2 with no point on the map'); for (const n of ['Group 2', 'Group 3']) expect(t).toContain(n); expect(t).not.toContain('Group 1'); expect(t).toContain('href="https://certified.app/2"') })
  it('are folded, so that a page of many is not a page of them', async () => { expect(under(await page(GLOBE))![0]).toMatch(/^<details class="wall-noplace">/) })
  it('where every group has one, the line is not there', async () => { expect(await page(GLOBE, 'atlas', [group(1, { place: { name: 'Peru', lat: -12, lon: -77 } })])).not.toContain('no point') })
  it('no country is said of them there: what is not on the map is not put on it in words', async () => { expect(under(await page(GLOBE))![0]).not.toContain('Kenya') })
})
