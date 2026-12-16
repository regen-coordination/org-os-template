import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Hono } from 'hono'
import { describe, expect, it } from 'vitest'
import { LOOK_THEMES } from '@org-os/portals/model'
import { HttpError } from '../../server/errors.ts'
import { mountWalls } from '../../server/portal/v2/hubRoutes.ts'
import { buildPortalSite } from '../../server/portal/site.ts'
import { parseWallConfig } from '@org-os/portals/shape'
import { openIndex } from '@org-os/portals/sources/index'
import { stageGithubPages } from '../../server/portal/v2/targets/githubPages.ts'
import { wallText } from '@org-os/portals/write'
import { mkdtempSync } from './made.ts'

// A board's own page (LD-2026-051 item 1, spec 2026-11-29 §11): everything the board draws from, in one table, under every rule the
// page is under. It is a file of the public build and of nothing else. Every name is invented.
const A = 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa', B = 'did:plc:bbbbbbbbbbbbbbbbbbbbbbbb', BOTH = 'its record says reviewed and drafted with AI'
const day = (i: number) => `2026-11-${String(1 + (i % 28)).padStart(2, '0')}T00:00:00Z`
function reading(extra: object[] = [], more: object[] = []) {
  const dir = mkdtempSync(join(tmpdir(), 'portal-bp-')), files: Record<string, string> = {}, put = (rel: string, b: object) => { const t = JSON.stringify(b); mkdirSync(join(dir, rel, '..'), { recursive: true }); writeFileSync(join(dir, rel), t); files[rel] = createHash('sha256').update(t).digest('hex') }
  put('records/n.json', { collection: 'xyz.example.kb.resource', records: [...Array.from({ length: 30 }, (_x, i) => ({ uri: `at://${i % 2 ? B : A}/n/${i}`, did: i % 2 ? B : A, value: { title: `Note ${i}`, domain: i < 20 ? 'soil' : `thing-${i}`, public_use: 'ok-with-caveat', createdAt: day(i), ...(i === 3 ? { ai_assisted: true, maturity: 'reviewed', last_reviewed: '2026-11-10' } : {}) } })), ...extra] })
  put('certified/groups.json', { groups: [{ did: A, name: 'Alder', types: [], place: {}, short: { link: 'https://certified.app/a' } }] }); put('certified/updates.json', { updates: Array.from({ length: 12 }, (_x, i) => ({ did: A, short: { date: day(i), link: `https://certified.app/u/${i}` } })) })
  writeFileSync(join(dir, 'snapshot.json'), JSON.stringify({ readAt: new Date().toISOString(), accounts: [{ name: 'Alder', did: A }, { name: 'Birch', did: B }, ...more], files })); return dir
}
const repoOf = (files: Record<string, string>, people = '[]') => { const r = mkdtempSync(join(tmpdir(), 'portal-br-')); mkdirSync(join(r, 'portals')); writeFileSync(join(r, 'kms.yaml'), 'portal: { people: p.yaml }\n'); writeFileSync(join(r, 'p.yaml'), `people: ${people}\n`); for (const [n, t] of Object.entries(files)) writeFileSync(join(r, 'portals', `${n}.yaml`), t); return r }
const COLL = '  - { kind: collections, heading: What is known, page: true, source: { index: { subjects: 1, limit: 2 } } }\n', REC = '  - { kind: record, page: true, source: { certified: { show: updates, limit: 3, notes: 2 } } }\n', JOIN = '  - { kind: joining, source: { list: [{ title: One }] } }\n'
const FILE = (b: string, theme = 'atlas') => `portal: 2\nstarter: network\ntheme: ${theme}\ncopy: { title: A network, headline: H. }\nleave_off: "https://n.example/leave"\nboards:\n${b}`
async function site(b: string, o: { theme?: string; audience?: 'public' | 'members'; off?: object; extra?: object[]; more?: object[]; people?: string } = {}) {
  const app = mkdtempSync(join(tmpdir(), 'portal-ba-')), out = join(mkdtempSync(join(tmpdir(), 'portal-bo-')), 'o'); mkdirSync(join(app, 'assets')); writeFileSync(join(app, 'assets', 'i.css'), 'x{}'); writeFileSync(join(app, 'index.html'), '<!doctype html><html lang="en"><head><title>x</title><link rel="stylesheet" href="/assets/i.css"></head><body><div id="root"></div></body></html>')
  await buildPortalSite({ repo: repoOf({ x: FILE(b, o.theme) }, o.people), name: 'x', audience: o.audience ?? 'public', appDist: app, out, fetch: (() => { throw new Error('no fetch') }) as never, index: openIndex(reading(o.extra, o.more), { leaveOff: { dids: [], sites: [], checked: [], ...o.off } as never }) })
  const read = (f: string) => (existsSync(join(out, 'site', f)) ? readFileSync(join(out, 'site', f), 'utf8') : ''); return { out, files: readdirSync(join(out, 'site')), read }
}
const rows = (h: string) => [...(/<tbody>([\s\S]*?)<\/tbody>/.exec(h)?.[1] ?? '').matchAll(/<tr>([\s\S]*?)<\/tr>/g)].map(m => m[1]!.replace(/<[^>]+>/g, '|').replace(/\|+/g, '|'))

describe('what it has', () => {
  it.each(LOOK_THEMES.map(t => [t]))('%s: everything the board reads, in one table, newest first, and the page says how many', async theme => { const s = await site(COLL, { theme }), h = s.read('board-1.html'); expect(rows(h)).toHaveLength(30); expect(h).toContain('30 notes'); expect(s.read('portal.html')).toContain('<a class="wall-all" href="board-1.html">All 30, in one table</a>') })
  it('a row says what, whose, of what subject and kind, when, and what it says of review', async () => { const r = rows((await site(COLL)).read('board-1.html')).find(x => x.includes('Note 3|'))!; for (const w of ['Note 3', 'Birch', 'soil', 'resource', '4 Nov 2026', BOTH]) expect(r, w).toContain(w) })
  it('a record’s: the updates and the notes, each with the reading it is of', async () => { const r = rows((await site(REC)).read('board-1.html')); expect(r).toHaveLength(42); expect(r.filter(x => x.includes('posted an update'))).toHaveLength(12) })
  it('newest first, all the way down', async () => { const at = rows((await site(COLL)).read('board-1.html')).map(r => Date.parse(/\|(\d{1,2} \w{3} \d{4})/.exec(r)![1]!)); expect(at).toEqual([...at].sort((a, b) => b - a)); expect(new Set(at).size).toBeGreaterThan(20) })
  it('its table has its columns named, its heading, and the way back', async () => { const h = (await site(COLL)).read('board-1.html'); expect([...h.matchAll(/<th scope="col">([^<]+)<\/th>/g)].map(m => m[1])).toEqual(['What', 'Whose', 'Subject', 'Kind', 'When', 'It says']); expect(h).toMatch(/<h1[^>]*>What is known<\/h1>/); expect(h).toContain('href="portal.html#board-1"') })
  it('it wears the page’s own theme and is titled for the board', async () => { const h = (await site(COLL, { theme: 'meadow' })).read('board-1.html'); expect(h).toMatch(/<html[^>]*data-wall="meadow"/); expect(h).toContain('assets/wall.css'); expect(h).toContain('<title>What is known · A network</title>') })
  it('the line where a group asks to be left off is on it too', async () => { expect((await site(COLL)).read('board-1.html')).toContain('href="https://n.example/leave"') })
  it('what a host is sent has it too, and its way back leads to the page as the host has it', async () => { const s = await site(COLL), out = join(mkdtempSync(join(tmpdir(), 'portal-bs-')), 'o'), m = stageGithubPages({ wall: parseWallConfig(FILE(COLL), 'x'), site: join(s.out, 'site'), out }); expect(m.files.map(f => f.path)).toContain('board-1.html'); const h = readFileSync(join(out, 'pages', 'board-1.html'), 'utf8'); expect(h).toContain('href="index.html#board-1"'); expect(h).not.toContain('portal.html') })
  it('a board that draws all it has needs none, and has none', async () => { const s = await site('  - { kind: collections, page: true, source: { index: { subjects: 50, limit: 50 } } }\n'); expect(s.files).not.toContain('board-1.html'); expect(s.read('portal.html')).not.toContain('in one table') })
})
describe('every rule of the page is a rule of it', () => {
  const N = (o: object, i = 99) => ({ uri: `at://${A}/n/${i}`, did: A, value: { domain: 'soil', public_use: 'ok-with-caveat', createdAt: day(1), ...o } })
  it('no title that states an amount, none that names somebody who has not said yes', async () => { const h = (await site(COLL, { extra: [N({ title: 'It cost $5,000' }, 90), N({ title: 'A talk with Zed Quillon' }, 91)], people: '[{ handle: zed-q, title: Zed Quillon, full_name: Zed Quillon, consent_status: unasked, roles: [] }]' })).read('board-1.html'); expect(h).not.toContain('5,000'); expect(h).not.toContain('Quillon'); expect(rows(h)).toHaveLength(30) })
  it('a note drawn under a name of the people file is left out, as one whose own words hold it, and the page is built (swarm U, F2)', async () => { const C = 'did:plc:cccccccccccccccccccccccc', o = { extra: [{ uri: `at://${C}/n/1`, did: C, value: { title: 'An old one', domain: 'far', public_use: 'ok-with-caveat', createdAt: '2020-01-01T00:00:00Z' } }], more: [{ name: 'Zed Quillon', did: C }], people: '[{ handle: zed-q, title: Zed Quillon, full_name: Zed Quillon, consent_status: unasked, roles: [] }]' }; const b = (await site(COLL, o)).read('board-1.html'); expect(b).toContain('Note 0'); expect(b).not.toContain('Quillon'); expect(b).not.toContain('An old one'); expect((await site(COLL.replace('page: true, ', ''), o)).read('portal.html')).not.toContain('Quillon') })
  it('nobody who asked to be left off', async () => { const h = (await site(COLL, { off: { dids: [B] } })).read('board-1.html'); expect(h).not.toContain('Birch'); expect(rows(h)).toHaveLength(15) })
  it('nothing a note is not published for, and nothing it says', async () => { const h = (await site(COLL, { extra: [N({ title: 'Held back', public_use: 'internal-only' }, 92), N({ title: 'Known', summary: 'PRIVATE-MARKER', steward: 'PRIVATE-MARKER' }, 93)] })).read('board-1.html'); expect(h).not.toContain('Held back'); expect(h).not.toContain('PRIVATE-MARKER'); expect(rows(h)).toHaveLength(31) })
  it('an update’s own title and text are not on it', async () => { expect((await site(REC)).read('board-1.html')).not.toMatch(/asPublished|PRIVATE/) })
  it('words in it are words', async () => { const h = (await site(COLL, { extra: [N({ title: '<script>alert(1)</script>' }, 94)] })).read('board-1.html'); expect(h).not.toContain('<script>alert') })
  it('it loads no script', async () => { expect((await site(COLL)).read('board-1.html')).not.toContain('<script') })
  it('a members’ build makes none, and says none', async () => { const s = await site(COLL + JOIN, { audience: 'members' }); expect(s.files.filter(f => f.startsWith('board-'))).toEqual([]); expect(readFileSync(join(s.out, 'members.mjs'), 'utf8')).not.toContain('in one table') })
  it('a plain theme has none', async () => { const s = await site(COLL, { theme: 'plain' }); expect(s.files.filter(f => f.startsWith('board-'))).toEqual([]) })
})
describe('the key', () => {
  it.each(['page: 1', 'page: "yes"', 'page: false', 'page: []'])('refuses %s', k => { expect(() => parseWallConfig(FILE(`  - { kind: record, ${k}, source: { certified: { show: updates, limit: 3 } } }\n`), 'x')).toThrow('page') })
  it.each([['a list', JOIN.replace('kind: joining,', 'kind: joining, page: true,')], ['a members’ board', '  - { kind: list, layer: member, page: true, source: { members: d } }\n'], ['a record of the file’s own subjects', '  - { kind: record, page: true, source: { shelves: true } }\n'], ['the map', '  - { kind: map, page: true, source: { index: {} } }\n']])('%s has no page of its own', (_n, b) => { expect(() => parseWallConfig(FILE(b).replace('boards:', 'shelves: [{ name: S, notes: [{ title: N, library: L, how: site, read: "2026-11-28", href: "https://l.example/1" }] }]\nboards:'), 'x')).toThrow('.page') })
  it('is kept when the file is written again', () => { const c = parseWallConfig(FILE(COLL), 'x'); expect(parseWallConfig(wallText(c), 'x')).toEqual(c); expect(c.boards[0]!.page).toBe(true) })
})
it('the Hub’s preview gives it under the same address, and no other', async () => {
  const repo = repoOf({ x: FILE(COLL + REC + JOIN) }), app = new Hono(); app.onError((e, c) => c.json({ error: e.message }, (e instanceof HttpError ? e.status : 500) as 400)); mountWalls(app, { repo, state: join(repo, '..', 's'), appDist: join(repo, 'none'), fetch: (() => { throw new Error('no fetch') }) as never, index: openIndex(reading(), { leaveOff: { dids: [], sites: [], checked: [] } as never }) })
  const get = async (p: string) => { const r = await app.request(p); return { status: r.status, text: await r.text() } }
  expect((await get('/api/walls/x/preview')).text).toContain('href="board-1.html"'); const b = await get('/api/walls/x/board-1.html'); expect(b.status).toBe(200); expect(rows(b.text)).toHaveLength(30); expect(b.text).toContain('href="preview#board-1"'); expect(b.text).toContain('noindex'); for (const n of ['board-3.html', 'board-0.html', 'board-99.html', 'board-1']) expect((await get(`/api/walls/x/${n}`)).status, n).toBeGreaterThanOrEqual(400)
})
