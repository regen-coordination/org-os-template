import { mkdirSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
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
import { mkdtempSync } from './made.ts'
/** Nobody has asked to be left off: an empty list is a list (0.4.0, swarm C1 F1: a build for anyone needs one). */
const NOBODY = { dids: [] as string[], sites: [] as string[] }

const A = 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa', B = 'did:plc:bbbbbbbbbbbbbbbbbbbbbbbb', M = 'PRIVATE-MARKER', BOTH = 'its record says reviewed and drafted with AI'
type N = [string, string, string, string, object?]
const NOTES: N[] = [[A, 'Soil one', 'soil', '2026-11-20'], [B, 'Soil two', 'soil', '2026-11-22'], [A, 'Soil three', 'soil', '2026-11-21'], [A, 'Seed one', 'seed', '2026-11-19'], [A, 'Seed two', 'seed', '2026-11-18'], [B, 'Water one', 'water', '2026-11-17']]
function reading(notes = NOTES, off: object = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'portal-cd-')), files: Record<string, string> = {}, t = JSON.stringify({ collection: 'xyz.example.kb.resource', records: notes.map(([did, title, domain, d, o], i) => ({ uri: `at://${did}/n/${i}`, did, value: { title, domain, public_use: 'ok-with-caveat', createdAt: `${d}T00:00:00Z`, ...o } })) })
  mkdirSync(join(dir, 'records')); writeFileSync(join(dir, 'records', 'n.json'), t); files['records/n.json'] = createHash('sha256').update(t).digest('hex')
  writeFileSync(join(dir, 'snapshot.json'), JSON.stringify({ readAt: new Date().toISOString(), accounts: [{ name: 'Alder', did: A }, { name: 'Birch', did: B }], files })); return openIndex(dir, { leaveOff: { dids: [], sites: [], checked: [], ...off } as never })
}
const people = (p = '[]') => { const r = mkdtempSync(join(tmpdir(), 'portal-cp-')); writeFileSync(join(r, 'kms.yaml'), 'portal: { people: p.yaml }\n'); writeFileSync(join(r, 'p.yaml'), `people: ${p}\n`); return r }
const COLL = (o = 'subjects: 2, limit: 2') => `  - { kind: collections, source: { index: { ${o} } } }\n`
const cfg = (b: string, theme = 'atlas') => parseWallConfig(`portal: 2\nstarter: network\ntheme: ${theme}\ncopy: { title: T, headline: H. }\nboards:\n${b}`, 'x')
const build = (o: { b?: string; theme?: string; index?: ReturnType<typeof reading>; people?: string } = {}) => buildWall(people(o.people), cfg(o.b ?? COLL(), o.theme), { leaveOff: NOBODY, fetch: (() => { throw new Error('no fetch') }) as never, index: o.index ?? reading() })
const page = async (o: { b?: string; theme?: string; index?: ReturnType<typeof reading>; people?: string; shelves?: unknown } = {}) => renderToString(createElement(WallPage, { model: o.shelves ? await buildWall(people(), parseWallConfig(`portal: 2\nstarter: network\ntheme: ${o.theme}\ncopy: { title: T, headline: H. }\nshelves: ${JSON.stringify(o.shelves)}\nboards:\n  - { kind: collections, source: { shelves: true } }\n`, 'x'), { leaveOff: NOBODY, fetch: (() => { throw new Error('no fetch') }) as never }) : await build(o) })).replaceAll('<!-- -->', '')
const cards = (h: string) => [...h.matchAll(/<aside class="wall-card" popover="auto" id="([^"]+)"[^>]*>([\s\S]*?)<\/aside>/g)]
const one = async (o: object, off = {}) => page({ index: reading([[A, 'A note', 'soil', '2026-11-20', o]], off) })
const text = (h: string) => h.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')

describe('a network’s collections', () => {
  it('are the subjects with most notes, each with its count, its libraries and its newest notes', async () => {
    const b = (await build()).boards[0]!
    expect(b.shelves).toEqual([{ name: 'soil', count: '3 notes from 2 libraries', libraries: [{ name: 'Alder', notes: 2 }, { name: 'Birch', notes: 1 }] }, { name: 'seed', count: '2 notes from 1 library', libraries: [{ name: 'Alder', notes: 2 }] }])
    expect(b.items.map(i => [i.shelf, i.title])).toEqual([['soil', 'Soil two'], ['soil', 'Soil three'], ['seed', 'Seed one'], ['seed', 'Seed two']])
  })
  it.each(['subjects: 0', 'subjects: 51', 'subjects: 1.5', 'subjects: "two"', 'subjects: 2, member: "x"'])('refuses %s', o => { expect(() => cfg(COLL(o))).toThrow() })
  it('only collections may ask for subjects', () => { expect(() => cfg('  - { kind: latest, source: { index: { subjects: 2 } } }\n')).toThrow('subjects') })
  it('counts only what the page may draw: not an amount, not a name nobody said yes to, not a group left off', async () => {
    const n: N[] = [...NOTES, [A, 'It cost $5,000', 'soil', '2026-11-25'], [A, 'A talk with Zed Quillon', 'soil', '2026-11-24']]
    const p = '[{ handle: zed-q, title: Zed Quillon, full_name: Zed Quillon, consent_status: unasked, roles: [] }]'
    expect((await build({ index: reading(n), people: p })).boards[0]!.shelves![0]!.count).toBe('3 notes from 2 libraries'); expect((await build({ index: reading(n, { dids: [B] }), people: p })).boards[0]!.shelves![0]!.count).toBe('2 notes from 1 library')
  })
})
describe('a note’s card', () => {
  it.each(LOOK_THEMES.flatMap(t => variantsOf('collections', t).map(v => [t, v] as const)))('%s, %s: every note leads to a card that is there, once', async (t, v) => {
    const h = await page({ theme: t }), i = h.indexOf(`wall-pane-${v}"`), p = h.slice(i, h.indexOf('wall-pane wall-pane-', i + 10) < 0 ? undefined : h.indexOf('wall-pane wall-pane-', i + 10))
    const to = [...p.matchAll(/popovertarget="([^"]+)"/gi)].map(m => m[1]!); expect(new Set(to).size).toBe(4); const ids = [...h.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]!); for (const x of to) expect(ids.filter(y => y === x), x).toHaveLength(1); expect(h).not.toContain('<script')
  })
  it('two boards that draw one note share no id', async () => { const h = await page({ b: COLL() + COLL() }); const ids = [...h.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]!); expect(new Set(ids).size).toBe(ids.length) })
  it('says its title, library, subject, kind, how and when it was read, and its review', async () => { const c = text(cards(await one({ maturity: 'reviewed', ai_assisted: true, last_reviewed: '2026-11-10' }))[0]![2]!); for (const x of ['A note', 'Alder', 'soil', 'resource', 'the network index', BOTH, '10 Nov 2026']) expect(c, x).toContain(x) })
  it('a note with no review says unreviewed, and no day of one', async () => { const c = text(cards(await one({ ai_assisted: true, last_reviewed: '2026-11-10' }))[0]![2]!); expect(c).toContain('unreviewed'); expect(c).not.toContain('10 Nov 2026') })
  it.each(['summary', 'claim', 'evidence', 'caveat', 'steward', 'podcast_episode', 'short_description', 'proposed_intervention', 'toolkit_usage', 'contact', 'reviewed_by', 'authorship'])('never says its %s', async k => { expect(await one({ [k]: M, provenance: { [k]: M, authorship: M, transformation: M } })).not.toContain(M) })
  it('where it is, only as a web address', async () => { expect(cards(await one({ url: 'https://alder.example/a' }))[0]![2]).toContain('href="https://alder.example/a"'); for (const url of ['http://alder.example', 'javascript:alert(1)', 'at://x', 7]) expect(cards(await one({ url }))[0]![2], String(url)).not.toContain('href=') })
  it('what it was made from, by its host, as a link', async () => { const c = cards(await one({ provenance: { origin: 'https://www.source.example/deep/page?x=1' } }))[0]![2]!; expect(text(c)).toContain('made from source.example'); expect(c).toContain('href="https://www.source.example/deep/page?x=1"'); expect(text(c)).not.toMatch(/by source/i) })
  it.each(['http://source.example', 'https://10.0.0.1/a', 'https://source.example:8443', 'https://u:p@source.example', 'not an address', 7, null])('not from %s', async origin => { expect(text(await one({ provenance: { origin } }))).not.toContain('made from') })
  it('a source that asked to be left off is not said; where it can’t be told, the build stops', async () => { const o = { provenance: { origin: 'https://source.example/a' } }; const h = await one(o, { sites: ['https://source.example/a'] }); expect(text(h)).not.toContain('made from'); expect(h).toContain('A note'); await expect(one(o, { sites: ['https://source.example'] })).rejects.toThrow('entry 1') })
  it('how it was read is under How, and is not said twice', async () => { const c = cards(await one({}))[0]![2]!; expect(c).toMatch(/<dt>How<\/dt><dd>read from the network index/); expect(c).not.toContain('<dt>Read</dt>') })
  it('words in it are words: nothing in a title opens a tag', async () => { const h = await page({ index: reading([[A, '<img src=x onerror=1>"', 'soil', '2026-11-20']]) }); expect(h).not.toContain('<img') })
  it('where it is asks the list too: at an address that is off, no address; where it can’t be told, the build stops', async () => { const o = { url: 'https://source.example/a' }; expect(cards(await one(o, { sites: ['https://source.example/a'] }))[0]![2]).not.toContain('source.example'); await expect(one(o, { sites: ['https://source.example'] })).rejects.toThrow('entry 1') })
  it('a test account is said in its card, and its library is never its own', async () => { const h = renderToString(createElement(WallPage, { model: await buildWall(people(), parseWallConfig(`portal: 2\nstarter: network\ntheme: atlas\ncopy: { title: T, headline: H. }\ntest_accounts: ["${A}"]\nboards:\n${COLL()}`, 'x'), { leaveOff: NOBODY, fetch: (() => { throw new Error('no fetch') }) as never, index: reading() }) })); for (const c of cards(h).filter(c => /Alder/.test(c[2]!))) expect(text(c[2]!)).toContain('Alder, from a test account') })
  it.each(['record', 'latest'])('a %s of the network has them too: every note there leads to its card', async k => { const h = await page({ b: k === 'latest' ? '  - { kind: latest, source: { index: { limit: 3 } } }\n' : COLL() }), to = [...h.matchAll(/popovertarget="([^"]+)"/gi)].map(m => m[1]!); expect(cards(h).length).toBeGreaterThan(0); for (const x of to) expect(h).toContain(`id="${x}"`) })
  it('a commons’ note has one: its library, how and when it was read, what stands beside it, and where it is', async () => {
    const h = await page({ b: '' , theme: 'meadow', index: undefined, shelves: [{ name: 'S', notes: [{ title: 'A commons note', library: 'Grove', how: 'test', read: '2026-11-28', account: A, review: 'unclear', caveat: 'proposed in 2024' }, { title: 'Another', library: 'Fern', how: 'site', read: '2026-11-27', href: 'https://fern.example/1' }] }] })
    const c = cards(h).map(x => text(x[2]!)); expect(c).toHaveLength(2); for (const x of ['A commons note', 'Grove', 'read from a test account', '28 Nov 2026', BOTH, 'proposed in 2024']) expect(c[0], x).toContain(x); expect(cards(h)[1]![2]).toContain('href="https://fern.example/1"')
  })
  it('nothing of a card is said by hover alone or needs a script: it has a close of its own, and it is where its board is', async () => { const h = await page(); for (const c of cards(h)) expect(c[2]).toMatch(/<button[^>]*popovertarget="[^"]+"[^>]*popovertargetaction="hide"/i); expect(h).not.toMatch(/onclick|onmouseover/i) })
  it('a note kept out has no card', async () => { const h = await page({ index: reading([[A, 'It cost $5,000', 'soil', '2026-11-20'], [A, 'Kept', 'soil', '2026-11-19']]) }); expect(cards(h)).toHaveLength(1); expect(h).not.toContain('5,000') })
  it('a plain theme has no cards, and draws as it did', async () => { const h = await page({ theme: 'plain' }); expect(h).not.toContain('popover'); expect(h).toContain('Soil two') })
})
