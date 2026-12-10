import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { Hono } from 'hono'
import { describe, expect, it } from 'vitest'
import { HttpError } from '../../server/errors.ts'
import { mountWalls, NOT_SHOWN } from '../../server/portal/v2/hubRoutes.ts'
import { readLeaveOff } from '../../server/portal/v2/leaveOff.ts'
import { parseWallConfig } from '../../server/portal/v2/shape.ts'
import { openIndex } from '../../server/portal/v2/sources/index.ts'
import { buildWall } from '../../server/portal/v2/wall.ts'
import { mkdtempSync } from './made.ts'

// One rule for who asked to be left off, in the window and on the walls (org-os-network docs/LEAVE-OFF.md §1 and §1a; orders of 29
// Nov 2026, 22:24 UTC): the same list is read and refused, the keeper's database shows nobody where no list is named, a request by
// address reaches the account that publishes that address, a record that points at a group goes with it, and a snapshot past 14
// days shows nothing. Every name and address is invented.
const did = (n: string) => `did:plc:${n.padEnd(24, 'a')}`
const R = did('river'), F = did('forest'), NOTE = 'org.example.kb.claimEvidence', PROFILE = 'org.orgosnetwork.profile', ORG = 'app.certified.actor.organization', LINK = 'org.orgosnetwork.link'
type Rec = { did: string; collection: string; value: Record<string, unknown> }
const note = (d: string, title: string): Rec => ({ did: d, collection: NOTE, value: { title, domain: 'funding', public_use: 'ok-with-caveat', createdAt: '2026-11-20T00:00:00Z' } })
const RECS = (more: Rec[] = []): Rec[] => [note(R, 'A river note'), note(F, 'A forest note'), ...more]
const MEMBERS: [string, string][] = [['River Commons', R], ['Forest Commons', F]], NOW = Date.parse('2026-11-29T18:00:00Z'), READ = '2026-11-29T06:00:00.000Z'
const tmp = (n: string) => mkdtempSync(join(tmpdir(), `portal-${n}-`))
function database(more: Rec[] = []) {
  const dir = tmp('lb'); mkdirSync(join(dir, 'data')); const db = new DatabaseSync(join(dir, 'data', 'index.sqlite'))
  db.exec('CREATE TABLE members (name TEXT, did TEXT, handle TEXT, pds TEXT); CREATE TABLE records (uri TEXT PRIMARY KEY, did TEXT, collection TEXT, rkey TEXT, record_json TEXT)')
  for (const [n, d] of MEMBERS) db.prepare('INSERT INTO members VALUES (?, ?, NULL, NULL)').run(n, d)
  RECS(more).forEach((r, i) => db.prepare('INSERT INTO records VALUES (?, ?, ?, ?, ?)').run(`at://${r.did}/${r.collection}/${i}`, r.did, r.collection, String(i), JSON.stringify(r.value)))
  db.close(); return dir
}
function snapshot(more: Rec[] = [], o: { readAt?: unknown; groups?: object[]; libraries?: object } = {}) {
  const dir = tmp('ls'), files: Record<string, string> = {}
  const put = (rel: string, b: object) => { const t = JSON.stringify(b); mkdirSync(dirname(join(dir, rel)), { recursive: true }); writeFileSync(join(dir, rel), t); files[rel] = createHash('sha256').update(t).digest('hex') }
  for (const c of new Set(RECS(more).map(r => r.collection))) put(`records/${c}.json`, { collection: c, records: RECS(more).filter(r => r.collection === c).map((r, i) => ({ uri: `at://${r.did}/${c}/${i}`, did: r.did, value: r.value })) })
  put('certified/groups.json', { groups: o.groups ?? MEMBERS.map(([name, d]) => ({ did: d, name, types: [], place: {}, short: { link: `https://certified.app/${d}` } })) })
  put('certified/updates.json', { updates: MEMBERS.map(([, d]) => ({ did: d, short: { date: '2026-11-20T00:00:00Z', link: `https://certified.app/${d}/1` } })) })
  if (o.libraries) put('libraries/lib.json', o.libraries)
  writeFileSync(join(dir, 'snapshot.json'), JSON.stringify({ readAt: 'readAt' in o ? o.readAt : READ, accounts: MEMBERS.map(([name, d]) => ({ name, did: d })), files })); return dir
}
const KINDS = ['members', 'latest', 'notes', 'map', 'knows', 'libraries', 'networks', 'asks'] as const
const list = (o: object = {}) => ({ dids: [], sites: [], checked: [], ...o }) as never
/** Everything a wall could draw of an index. */
const shown = (dir: string, o: object = {}) => { const r = openIndex(dir, { now: NOW, leaveOff: list(o) }); return JSON.stringify([KINDS.map(k => r(k, { limit: 50 })), r.certified?.('groups', 50), r.certified?.('updates', 50), r.library?.('lib', 50)]) }
const both: [string, (more?: Rec[]) => string][] = [['the keeper’s database', database], ['a snapshot', snapshot]]
const rec = (d: string, collection: string, value: Record<string, unknown>): Rec => ({ did: d, collection, value })

describe('no list', () => {
  it('the keeper’s database shows nobody: it is not opened, in a sentence that says no path and no group', () => {
    const dir = database()
    for (const p of [dir, join(dir, 'data', 'index.sqlite')]) for (const o of [{}, { leaveOff: undefined }]) { let said = ''; try { openIndex(p, o as never) } catch (e) { said = (e as Error).message } expect(said).toContain('no list of who asked to be left off'); expect(said).not.toMatch(/river|forest|\/|did:/i) }
  })
  it('with an empty list it is read: an empty list is one', () => { expect(shown(database())).toContain('A river note') })
  it('a snapshot needs none: it was written with one', () => { expect(JSON.stringify(openIndex(snapshot(), { now: NOW })('latest', { limit: 5 }))).toContain('A river note') })
  it('in a Hub: a wall that reads the index is refused in a sentence, one that does not is drawn as it was', async () => {
    const repo = tmp('lr'); mkdirSync(join(repo, 'portals')); const wall = (src: string) => `portal: 2\nstarter: network\ntheme: plain\ncopy: { title: T, headline: H. }\nboards:\n  - ${src}\n`
    writeFileSync(join(repo, 'portals', 'reads.yaml'), wall('{ kind: latest, source: { index: {} } }')); writeFileSync(join(repo, 'portals', 'cert.yaml'), wall('{ kind: globe, source: { certified: { show: groups } } }')); writeFileSync(join(repo, 'portals', 'own.yaml'), wall('{ kind: links, source: { list: [{ title: A link of ours }] } }')); writeFileSync(join(repo, 'portals', 'counts.yaml'), wall('{ kind: links, source: { list: [{ title: A }] } }').replace('boards:', 'opening: reads\nboards:'))
    const app = new Hono(); app.onError((e, c) => c.json({ error: e.message }, e instanceof HttpError ? e.status as 400 : 500)); mountWalls(app, { repo, appDist: tmp('ld'), fetch: (() => { throw new Error('no fetch') }) as never, noIndex: NOT_SHOWN })
    for (const n of ['reads', 'cert', 'counts']) { const r = await app.request(`/api/walls/${n}/preview`), t = await r.text(); expect(r.status, n).toBe(400); expect(t, n).toContain(NOT_SHOWN); expect(t, n).not.toContain('--index') }
    const ok = await app.request('/api/walls/own/preview'); expect(ok.status).toBe(200); expect(await ok.text()).toContain('A link of ours')
    expect(NOT_SHOWN).toContain('who asked to be left off')
  })
  it('a Hub with no index at all says what it said', async () => {
    await expect(buildWall(tmp('lw'), parseWallConfig('portal: 2\nstarter: network\ntheme: plain\ncopy: { title: T, headline: H. }\nboards:\n  - { kind: latest, source: { index: {} } }\n', 'x'), { fetch: (() => { throw new Error('no fetch') }) as never })).rejects.toThrow('build with --index')
  })
})

describe('the list as a file: the same ones are refused as in the window', () => {
  const put = (text: string) => { const f = join(tmp('lf'), 'left-off.json'); writeFileSync(f, text); return f }
  const refused = (f: string) => { let said = ''; try { readLeaveOff(f) } catch (e) { said = (e as Error).message } expect(said).toContain('leave-off list'); expect(said).not.toMatch(/left-off\.json|portal-l|river|\/|PRIVATE/i) }
  it('a list is read', () => { expect(readLeaveOff(put(JSON.stringify({ dids: [R], sites: ['https://river.example'], note: 'x' })))).toEqual({ dids: [R], sites: ['https://river.example'], note: 'x' }) })
  it('one that is not there, a folder, text that is not JSON, an empty file', () => { for (const f of [join(tmp('lf'), 'none.json'), tmp('lf'), put('{ PRIVATE not json'), put('')]) refused(f) })
  it('one over a megabyte, however good', () => { const big = { dids: [] as string[], sites: [] as string[], note: 'x'.repeat(1024 * 1024) }; refused(put(JSON.stringify(big))); const edge = { dids: [], sites: [], note: '' }, room = 1024 * 1024 - JSON.stringify(edge).length; expect(() => readLeaveOff(put(JSON.stringify({ ...edge, note: 'x'.repeat(room) })))).not.toThrow(); refused(put(JSON.stringify({ ...edge, note: 'x'.repeat(room + 1) }))) })
  const NOT: [string, unknown][] = [['null', null], ['a list of names', []], ['text', 'x'], ['a number', 7], ['no accounts', { sites: [] }], ['a word it does not know', { dids: [], hosts: [] }], ['an account that is not one', { dids: ['river'] }], ['null in it', { dids: [null] }], ['an address that is not whole', { dids: [], sites: ['river.example'] }], ['http', { dids: [], sites: ['http://river.example'] }], ['a host with no dot', { dids: [], sites: ['https://localhost'] }], ['sites that are null', { dids: [], sites: null }], ['checked that is not a list', { dids: [], checked: 'x' }], ['a checked address that is not whole', { dids: [], checked: ['river.example'] }]]
  it.each(NOT)('%s', (_n, v) => { refused(put(JSON.stringify(v))); expect(() => openIndex(database(), { leaveOff: v as never })).toThrow('leave-off list'); expect(() => openIndex(snapshot(), { leaveOff: v as never, now: NOW })).toThrow('leave-off list') })
  it('an account of any method is one, as in the window', () => { expect(() => openIndex(database(), { leaveOff: list({ dids: ['did:key:zQ3sh', 'did:web:river.example'] }) })).not.toThrow() })
})

describe('the rule is the network’s own table, byte for byte', () => {
  const FILE = new URL('../network-index/leave-off-cases.json', import.meta.url), { cases } = JSON.parse(readFileSync(FILE, 'utf8')) as { cases: [string, unknown[], string[], Record<string, string[]>, string][] }
  it('the file is the one both repositories hold', () => { expect(createHash('sha256').update(readFileSync(FILE)).digest('hex')).toBe('465c421b3d712c5611d7a591045d1b95fd708b23137dae37f26d4679bc103edd'); expect(cases.length).toBe(39) })
  it.each(cases.flatMap(c => (c[1].length + c[2].length ? both.map(b => [`${c[0]} (${b[0]})`, c, b[1]] as const) : [])))('%s', (_n, [, sites, dids, held, want], make) => {
    // the thing of the case is the river group: its account, or an account that publishes those addresses of itself
    const dir = make([rec(R, ORG, { urls: sites.map(url => ({ url })) })]), o = { sites: held.sites ?? [], checked: held.checked ?? [], dids: (held.dids ?? []).map(d => (dids.includes(d) ? R : did('other'))) }
    let said = ''; try { said = shown(dir, o) } catch (e) { said = `STOPPED ${(e as Error).message}` }
    const got = said.startsWith('STOPPED') ? 'ask' : said.includes('A river note') ? 'no' : 'off'; expect(got).toBe(want)
    if (got === 'off') { expect(said).not.toMatch(/river/i); expect(said).toContain('A forest note') } if (got === 'ask') expect(said).not.toMatch(/example|river/i)
  })
})

describe.each(both)('%s: a request by address reaches the account that publishes it', (_n, make) => {
  const ASK = { sites: ['https://river.example'] }
  it.each([['its profile’s site', rec(R, PROFILE, { name: 'River', homepage: 'https://river.example' })], ['its instance', rec(R, PROFILE, { name: 'River', instance: 'https://www.river.example/' })], ['its Certified organisation', rec(R, ORG, { urls: [{ url: 'https://else.example' }, { url: 'https://river.example/' }] })], ['an address written without its key', rec(R, ORG, { urls: ['https://river.example'] })]])('%s', (_w, r) => {
    expect(shown(make([r]))).toMatch(/River/); const s = shown(make([r]), ASK); expect(s).not.toMatch(/river/i); expect(s).toContain('A forest note')
  })
  it('an address that is only in its words is not its address', () => { expect(shown(make([rec(R, PROFILE, { name: 'River', description: 'See https://river.example' }), rec(R, NOTE, { title: 'Words', url: 'https://river.example', public_use: 'ok-with-caveat', createdAt: '2026-11-21T00:00:00Z' })]), ASK)).toContain('A river note') })
  it('where it can’t be told, nothing is opened, and what the keeper looked at is', () => {
    const r = rec(R, PROFILE, { name: 'River', homepage: 'https://river.example/kb' }); expect(() => shown(make([r]), ASK)).toThrow('entry 1'); expect(shown(make([r]), { ...ASK, checked: ['https://river.example/kb'] })).toContain('A river note')
  })
  it('only what a group says of itself gives its address: one note of its own that has the address in it does not take the group off', () => { const s = shown(make([{ ...note(F, 'A note on a place'), value: { ...note(F, 'A note on a place').value, homepage: 'https://river.example', urls: [{ url: 'https://river.example' }] } }]), ASK); expect(s).toContain('A forest note') })
  it.each([['a DID', R], ['an at:// address', `at://${R}/${PROFILE}/self`], ['an at:// address with no path', `at://${R}`], ['a reference', { uri: `at://${R}/${PROFILE}/self`, cid: 'c' }]])('a record that points at it by %s goes with it, whoever published it', (_w, subject) => {
    const r = rec(F, NOTE, { title: 'About a neighbour', subject, public_use: 'ok-with-caveat', createdAt: '2026-11-22T00:00:00Z' })
    expect(shown(make([r]))).toContain('About a neighbour'); expect(shown(make([r]), { dids: [R] })).not.toContain('About a neighbour'); expect(shown(make([r, rec(R, PROFILE, { homepage: 'https://river.example' })]), ASK)).not.toContain('About a neighbour')
  })
  it.each([['another group', F], ['nobody', undefined], ['a thing that is no reference', { name: R }], ['words that only name it', `see ${R}`]])('one that points at %s stays', (_w, subject) => { expect(shown(make([rec(F, NOTE, { title: 'About a neighbour', subject, public_use: 'ok-with-caveat', createdAt: '2026-11-22T00:00:00Z' })]), { dids: [R] })).toContain('About a neighbour') })
  it('a group that says it is not to be connected takes the same with it', () => { const s = shown(make([rec(R, PROFILE, { name: 'River', connecting: 'nobody' }), rec(F, NOTE, { title: 'About a neighbour', subject: { uri: `at://${R}/x/y` }, public_use: 'ok-with-caveat', createdAt: '2026-11-22T00:00:00Z' })])); expect(s).not.toMatch(/river|About a neighbour/i) })
})

describe('one request, one group, every file of a snapshot', () => {
  const ASK = { sites: ['https://river.example'] }, lib = (o: object = {}) => ({ name: 'lib', title: 'A library', home: 'https://lib.example', notes: [{ publicUse: 'ok-with-caveat', maturity: 'reviewed', review: 'reviewed', short: { title: 'A listed note', group: 'A library', link: 'https://lib.example/api/x/1.json' } }], ...o })
  it('a group whose Certified page gives that address is off by its account: its notes and its updates too', () => { const s = shown(snapshot([], { groups: [{ did: R, name: 'River Commons', site: 'https://river.example', types: [], place: {}, short: { link: 'https://certified.app/r' } }, { did: F, name: 'Forest Commons', types: [], place: {}, short: { link: 'https://certified.app/f' } }] }), ASK); expect(s).not.toMatch(/river/i); expect(s).toContain('Forest Commons') })
  it('an account whose profile gives it takes its Certified group with it', () => { expect(shown(snapshot([rec(R, PROFILE, { homepage: 'https://river.example' })]), ASK)).not.toMatch(/river/i) })
  it('a library listed under that account goes, and one that is not stays', () => { expect(shown(snapshot([], { libraries: lib({ did: R }) }), { dids: [R] })).not.toContain('A listed note'); expect(shown(snapshot([], { libraries: lib({ did: F }) }), { dids: [R] })).toContain('A listed note') })
  it('a request that names a library’s address takes off the library and not its group’s other records', () => { const s = shown(snapshot([], { libraries: lib({ did: R }) }), { sites: ['https://lib.example'] }); expect(s).not.toContain('A listed note'); expect(s).toContain('A river note') })
  it('a request that names a library’s address takes off the notes it keeps elsewhere too', () => { const l = lib(), n = { ...l.notes[0]!, short: { ...l.notes[0]!.short, link: 'https://kept.example/1.json' } }; expect(shown(snapshot([], { libraries: { ...l, notes: [n] } }))).toContain('A listed note'); expect(shown(snapshot([], { libraries: { ...l, notes: [n] } }), { sites: ['https://lib.example'] })).not.toContain('A listed note') })
})

describe('a snapshot past its days shows nothing at all', () => {
  const open = (readAt: unknown) => openIndex(snapshot([], { readAt }), { now: NOW, leaveOff: list() })
  it.each(KINDS)('%s', k => { expect(() => open('2026-11-14T00:00:00Z')(k, { limit: 5 })).toThrow('15 days old'); expect(() => open('2026-11-15T18:00:00Z')(k, { limit: 5 })).not.toThrow() })
  it.each([['no day', undefined], ['a word', 'soon'], ['nothing', '']])('%s is past its days', (_n, readAt) => { for (const k of KINDS) expect(() => open(readAt)(k, { limit: 5 })).toThrow('no date') })
  it('one from days ahead is no day either', () => { expect(() => open('2026-12-05T00:00:00Z')('latest', { limit: 5 })).toThrow('no date'); expect(() => open('2026-11-30T10:00:00Z')('latest', { limit: 5 })).not.toThrow() })
  it('and it is counted nowhere', () => { expect(() => open('2026-11-14T00:00:00Z').counts!(() => true)).toThrow('days old') })
})
