import { createHash } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { WallPage } from '@org-os/portals/page/WallPage'
import { LOOK_THEMES, variantsOf } from '@org-os/portals/model'
import { parseWallConfig } from '@org-os/portals/shape'
import { openIndex } from '@org-os/portals/sources/index'
import { buildWall } from '../../server/portal/v2/wall.ts'
import { wallText } from '@org-os/portals/write'
import { mkdtempSync } from './made.ts'
/** Nobody has asked to be left off: an empty list is a list (0.4.0, swarm C1 F1: a build for anyone needs one). */
const NOBODY = { dids: [] as string[], sites: [] as string[] }

const T = 'did:plc:tttttttttttttttttttttttt', G = 'did:plc:gggggggggggggggggggggggg'
const offline = (() => { throw new Error('no fetch') }) as never
const repo = () => { const r = mkdtempSync(join(tmpdir(), 'portal-ta-')); writeFileSync(join(r, 'kms.yaml'), 'portal: { people: p.yaml }\n'); writeFileSync(join(r, 'p.yaml'), 'people: []\n'); return r }
const text = (h: string) => h.replaceAll('<!-- -->', '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')

describe('a commons’ note read from a test account', () => {
  const note = (how: string, o: object = {}) => ({ title: `A ${how} note`, library: 'Grove Commons', how, read: '2026-11-28', account: T, ...o })
  const build = (how: string, theme = 'meadow', k = 'collections') => buildWall(repo(), parseWallConfig(`portal: 2\nstarter: network\ntheme: ${theme}\ncopy: { title: T, headline: H. }\nshelves: ${JSON.stringify([{ name: 'S', notes: [note(how)] }])}\nboards:\n  - { kind: ${k}, source: { shelves: true } }\n`, 'x'), { leaveOff: NOBODY, fetch: offline })
  it.each(LOOK_THEMES.flatMap(t => (['collections', 'record'] as const).map(k => [t, k] as const)))('%s, %s: every drawing says it, and none says its own account', async (t, k) => {
    const h = renderToString(createElement(WallPage, { model: await build('test', t, k) })); expect(text(h)).not.toMatch(/own account/)
    for (const v of variantsOf(k, t)) { const i = h.indexOf(`wall-pane-${v}"`), j = h.indexOf('wall-pane wall-pane-', i + 10); expect(text(h.slice(i, j < 0 ? h.indexOf('</details>', i) : j)), v).toContain('a test account') }
  })
  it.each(['site', 'files', 'account'])('no drawing calls one read another way a test: %s', async how => { for (const k of ['collections', 'record']) expect(text(renderToString(createElement(WallPage, { model: await build(how, 'meadow', k) })))).not.toContain('test account') })
  it('a caveat stands beside what the record says of review, and takes none of it away; and it states no amount', async () => {
    const f = (o: object) => parseWallConfig(`portal: 2\nstarter: network\ntheme: meadow\ncopy: { title: T, headline: H. }\nshelves: ${JSON.stringify([{ name: 'S', notes: [note('test', o)] }])}\nboards:\n  - { kind: record, source: { shelves: true } }\n`, 'x')
    const said = async (o: object) => text(renderToString(createElement(WallPage, { model: await buildWall(repo(), f(o), { leaveOff: NOBODY, fetch: offline }) })))
    for (const review of ['unreviewed', 'unclear']) { const t = await said({ review, caveat: 'proposed in 2024' }); expect(t).toContain('proposed in 2024'); expect(t).toContain(review === 'unreviewed' ? 'unreviewed' : 'its record says reviewed and drafted with AI') }
    await expect(said({ caveat: 'it cost $5,000' })).rejects.toThrow('amount')
  })
  it('both are kept when the file is written again', () => { const c = parseWallConfig(`portal: 2\nstarter: network\ntheme: meadow\ncopy: { title: T, headline: H. }\ntest_accounts: ["${T}"]\nshelves: ${JSON.stringify([{ name: 'S', notes: [note('test', { caveat: 'proposed in 2024' })] }])}\nboards:\n  - { kind: record, source: { shelves: true } }\n`, 'x'); expect(parseWallConfig(wallText(c), 'x')).toEqual(c); expect(wallText(c)).toContain('proposed in 2024') })
  it('the other three say what they said', async () => { for (const [how, words] of [['site', 'on its public site'], ['files', 'from its own files'], ['account', 'from its own account']] as const) expect(text(renderToString(createElement(WallPage, { model: await build(how) })))).toContain(`read ${words}`) })
  it('a note that says its own account, when the file calls that account a test, stops the build', () => {
    const f = (how: string, t: string) => `portal: 2\nstarter: network\ntheme: meadow\ncopy: { title: T, headline: H. }\ntest_accounts: ["${t}"]\nshelves: ${JSON.stringify([{ name: 'S', notes: [note(how)] }])}\nboards:\n  - { kind: record, source: { shelves: true } }\n`
    expect(() => parseWallConfig(f('account', T), 'x')).toThrow('shelves[0].notes[0].how')
    expect(() => parseWallConfig(f('test', T), 'x')).not.toThrow(); expect(() => parseWallConfig(f('account', 'did:plc:zzzzzzzzzzzzzzzzzzzzzzzz'), 'x')).not.toThrow()
  })
  it('a way of reading that is none is refused', () => { expect(() => parseWallConfig(`portal: 2\nstarter: network\ntheme: meadow\ncopy: { title: T, headline: H. }\nshelves: ${JSON.stringify([{ name: 'S', notes: [note('tests')] }])}\nboards:\n  - { kind: record, source: { shelves: true } }\n`, 'x')).toThrow('how') })
})

describe('a network page, of accounts the keeper says are tests', () => {
  function reading() {
    const dir = mkdtempSync(join(tmpdir(), 'portal-tb-')), files: Record<string, string> = {}, put = (r: string, b: object) => { const t = JSON.stringify(b); mkdirSync(join(dir, r, '..'), { recursive: true }); writeFileSync(join(dir, r), t); files[r] = createHash('sha256').update(t).digest('hex') }
    put('certified/groups.json', { groups: [{ did: G, name: 'Fern Group', types: [], place: {}, short: { link: 'https://certified.app/g' } }] }); put('certified/updates.json', { updates: [{ did: G, short: { date: '2026-11-27T00:00:00Z', link: 'https://certified.app/g/1' } }] })
    put('records/n.json', { collection: 'xyz.example.kb.resource', records: [[T, 'A note from over there', 0], [G, 'A note of a group', 1]].map(([did, title, i]) => ({ uri: `at://${did}/n/${i}`, did, value: { title, domain: 'soil', public_use: 'ok-with-caveat', createdAt: `2026-11-2${i}T00:00:00Z` } })) })
    writeFileSync(join(dir, 'snapshot.json'), JSON.stringify({ readAt: new Date().toISOString(), accounts: [{ name: 'Grove Commons', did: T }, { name: 'Fern Group', did: G }], files })); return openIndex(dir, { leaveOff: { dids: [], sites: [] } })
  }
  const file = (o: { top?: string; theme?: string; boards?: string } = {}) => `portal: 2\nstarter: network\ntheme: ${o.theme ?? 'atlas'}\ncopy: { title: T, headline: H. }\n${o.top ?? `test_accounts: ["${T}"]\n`}boards:\n${o.boards ?? '  - { kind: record, source: { certified: { show: updates, notes: 4 } } }\n  - { kind: latest, source: { index: {} } }\n  - { kind: knows, source: { index: {} } }\n  - { kind: members, source: { index: {} } }\n'}`
  const page = async (o = {}) => renderToString(createElement(WallPage, { model: await buildWall(repo(), parseWallConfig(file(o), 'x'), { leaveOff: NOBODY, fetch: offline, index: reading() }) }))
  it.each([...LOOK_THEMES, 'plain'])('%s: each note, the topic, the group and the library count say it, wherever it is named', async theme => { const t = text(await page({ theme })); expect(t).toContain('Grove Commons, from a test account'); expect(t.match(/Grove Commons(?!, from a test account)/g) ?? []).toEqual([]); expect(t).not.toMatch(/Grove Commons[^.]{0,30}via its library/); expect(t).toContain('Fern Group'); expect(t).not.toContain('Fern Group, from a test account') })
  it('without the key it is as it was', async () => { expect(text(await page({ top: '' }))).not.toContain('test account') })
  it.each(['test_accounts: grove', 'test_accounts: ["grove"]', 'test_accounts: [7]', 'test_accounts: []'])('refuses %s', l => { expect(() => parseWallConfig(file({ top: `${l}\n` }), 'x')).toThrow('test_accounts') })
  it('one that names an account the reading does not hold is said in the build, and stops nothing', async () => { expect(text(await page({ top: 'test_accounts: ["did:plc:zzzzzzzzzzzzzzzzzzzzzzzz"]\n' }))).toContain('A note of a group'); const said: string[] = []; await buildWall(repo(), parseWallConfig(file({ top: `test_accounts: ["did:plc:zzzzzzzzzzzzzzzzzzzzzzzz", "${T}"]\n` }), 'x'), { leaveOff: NOBODY, fetch: offline, index: reading(), say: x => said.push(x) }); expect(said).toEqual(['test_accounts names 1 account the reading does not hold']) })
  it('its own profile cannot take the words away', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'portal-tc-')), t = JSON.stringify({ collection: 'app.certified.actor.organization', records: [{ uri: `at://${T}/p/self`, did: T, value: { displayName: 'Grove Commons', urls: [] } }] }); mkdirSync(join(dir, 'records')); writeFileSync(join(dir, 'records', 'p.json'), t)
    writeFileSync(join(dir, 'snapshot.json'), JSON.stringify({ readAt: new Date().toISOString(), accounts: [{ name: 'Grove Commons', did: T }], files: { 'records/p.json': createHash('sha256').update(t).digest('hex') } }))
    const m = await buildWall(repo(), parseWallConfig(file({ boards: '  - { kind: members, source: { index: {} } }\n' }), 'x'), { leaveOff: NOBODY, fetch: offline, index: openIndex(dir) }); expect(m.boards[0]!.items.map(i => i.title)).toEqual(['Grove Commons, from a test account'])
  })
  it('a group of Certified by that account says it, with its updates', async () => { const t = text(await page({ top: `test_accounts: ["${G}"]\n`, boards: '  - { kind: globe, source: { certified: { show: groups } } }\n  - { kind: record, source: { certified: { show: updates } } }\n' })); expect(t).toContain('Fern Group, from a test account'); expect(t.match(/Fern Group(?!, from a test account)/g) ?? []).toEqual([]) })
  it('the account itself is on no page', async () => { expect(await page()).not.toContain(T) })
})

// order of 01:43 UTC: a note whose own line says to ask before showing is on no page, and the build says so in words.
describe('a note that says to ask before showing', () => {
  const file = (o: object) => `portal: 2\nstarter: network\ntheme: meadow\ncopy: { title: T, headline: H. }\nshelves: ${JSON.stringify([{ name: 'S', notes: [{ title: 'A plain note', library: 'Grove Commons', how: 'site', read: '2026-11-28', href: 'https://grove.example/a' }, { title: 'A held note', library: 'Grove Commons', how: 'test', read: '2026-11-28', account: T, ...o }] }])}\nboards:\n  - { kind: collections, source: { shelves: true } }\n`
  it.each([['who to ask', { ask: 'Grove Commons' }], ['in its caveat', { caveat: 'a v2 is before its council, so ask Grove Commons before showing' }], ['in capitals', { caveat: 'ASK THEM BEFORE SHOWING' }], ['over two lines', { caveat: 'ask\n them before\n showing' }], ['before publishing', { caveat: 'Ask the group before publishing it' }], ['not to be shown', { caveat: 'Do not show: they have not answered' }], ['with permission', { caveat: 'only with their permission' }], ['both', { ask: 'Grove Commons', caveat: 'x' }]])('%s: the build stops, says which note by its place and whom to ask, and draws nothing', (_n, o) => { let said = ''; try { parseWallConfig(file(o), 'x') } catch (e) { said = (e as Error).message } expect(said).toContain('shelves[0].notes[1]'); expect(said).toMatch(/ask|permission|not to be shown/i); expect(said).not.toContain('A held note') })
  // the seed's 01:43: a caveat of the case file is shown on the wall or the note stays off; "proposed in 2024" was neither
  it.each(LOOK_THEMES.flatMap(t => (['collections', 'record'] as const).flatMap(k => variantsOf(k, t).map(v => [t, k, v] as const))))('%s, %s, %s: a caveat that asks nothing is said beside its note, once', async (t, k, v) => {
    const f = file({ caveat: 'proposed in 2024' }).replace('theme: meadow', `theme: ${t}`).replace('kind: collections', `kind: ${k}`), h = renderToString(createElement(WallPage, { model: await buildWall(repo(), parseWallConfig(f, 'x'), { leaveOff: NOBODY, fetch: offline }) }))
    const i = h.indexOf(`wall-pane-${v}"`), j = h.indexOf('wall-pane wall-pane-', i + 10), c = h.indexOf('<aside class="wall-card"', i), p = text(h.slice(i, j < 0 ? (c < 0 ? h.indexOf('</main>', i) : c) : j)); // the cards come after the drawings
    expect(p.match(/proposed in 2024/g) ?? []).toHaveLength(1); expect(p.indexOf('proposed in 2024')).toBeGreaterThan(p.indexOf('A held note'))
  })
  it('a name nobody said yes to is in no caveat either: the build stops', async () => { const r = repo(); writeFileSync(join(r, 'p.yaml'), 'people:\n  - { handle: zed-q, title: Zed Quillon, full_name: Zed Quillon, consent_status: unasked, roles: [] }\n'); await expect(buildWall(r, parseWallConfig(file({ caveat: 'proposed by Zed Quillon' }), 'x'), { leaveOff: NOBODY, fetch: offline })).rejects.toThrow() })
  it.each([['one with the word in it', { caveat: 'it answers what people ask first' }], ['none', {}]])('%s: it is drawn', async (_n, o) => { expect(renderToString(createElement(WallPage, { model: await buildWall(repo(), parseWallConfig(file(o), 'x'), { leaveOff: NOBODY, fetch: offline }) }))).toContain('A held note') })
  it.each(['ask: ""', 'ask: 7', 'caveat: ""', 'caveat: [x]'])('refuses %s: a key that says nothing is not read as no', l => { const [k, v] = l.split(': ') as [string, string]; expect(() => parseWallConfig(file({ [k]: JSON.parse(v.replace('[x]', '["x"]')) }), 'x')).toThrow(k) })
  it('an item read from a public page is held to the same', () => { expect(() => parseWallConfig('portal: 2\nstarter: network\ntheme: meadow\ncopy: { title: T, headline: H. }\nboards:\n  - { kind: cards, source: { list: [{ title: A, href: "https://a.example", read: 2026-11-28, ask: Alder }] } }\n', 'x')).toThrow('ask') })
})
