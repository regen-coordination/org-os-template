// Who asked to be left off, for every reader of the network index in this Hub (org-os-network docs/LEAVE-OFF.md §1 and §1a; the
// operator's orchestrator, 29 Nov). One list for the Hub, applied in the one place the index is read, so a screen cannot forget
// it: members' screens too. What cannot be told, and a list that cannot be read, show nothing. Every name is invented; nothing
// is fetched.
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { leaveOffOf } from '../../../show-rule/src/leave-off.mjs'
import { BAD_LIST, NO_LIST, readNetworkIndex } from '../../server/network-index/read.ts'
import { acrossOf, shelfViewOf } from '../../server/knowledge/across.ts'
import { windowOf } from '../../server/federation/window.ts'
import { makeKmsInstance, type FixtureInstance } from '../server/knowledge/fixture.ts'

const FILE = new URL('./leave-off-cases.json', import.meta.url)
const { cases } = JSON.parse(readFileSync(FILE, 'utf8')) as { cases: [string, unknown[], unknown[], Record<string, string[]>, string][] }
const NOW = new Date('2026-11-29T18:00:00Z'), READ = '2026-11-29T06:00:00.000Z'
const did = (n: string) => `did:plc:${n.padEnd(24, 'a')}`
const R = did('river'), F = did('forest'), CE = 'org.example.kb.claimEvidence', PROFILE = 'org.orgosnetwork.profile', ORG = 'app.certified.actor.organization'
let dir: string, instance: FixtureInstance
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'left-off-')); instance = makeKmsInstance(); vi.stubEnv('ORG_OS_NETWORK_LEAVE_OFF', '') })
afterEach(() => { vi.unstubAllEnvs(); instance.cleanup(); rmSync(dir, { recursive: true, force: true }) })

const note = (o: string, k: string, title: string, more = {}) => ({ uri: `at://${o}/${CE}/${k}`, did: o, collection: CE, rkey: k, cid: 'c', value: { $type: CE, title, domain: 'funding-public-goods', maturity: 'reviewed', public_use: 'reviewed-for-explanation', last_reviewed: '2026-11-01', ...more } })
const rec = (o: string, c: string, value: Record<string, unknown>) => ({ uri: `at://${o}/${c}/self`, did: o, collection: c, rkey: 'self', cid: 'c', value: { $type: c, ...value } })
const records = (more: ReturnType<typeof rec>[] = []) => [note(R, 'n1', 'A river note'), note(F, 'n2', 'A forest note'), { ...rec(F, 'org.orgosnetwork.link', { subject: R }) }, ...more]
const MEMBERS = [{ name: 'River Commons', did: R }, { name: 'Forest Commons', did: F }]
function sqlite(more: ReturnType<typeof rec>[] = []): string {
  const p = join(dir, `i${Math.random()}.sqlite`); const db = new DatabaseSync(p)
  db.exec('CREATE TABLE members(name, did, handle); CREATE TABLE meta(key, value); CREATE TABLE records(uri, did, collection, rkey, cid, record_json, indexed_at)')
  for (const m of MEMBERS) db.prepare('INSERT INTO members VALUES (?,?,NULL)').run(m.name, m.did)
  db.prepare("INSERT INTO meta VALUES ('rebuilt_at', ?)").run(READ)
  for (const r of records(more)) db.prepare('INSERT INTO records VALUES (?,?,?,?,?,?,NULL)').run(r.uri, r.did, r.collection, r.rkey, r.cid, JSON.stringify(r.value))
  db.close(); return p
}
function snapshot(more: ReturnType<typeof rec>[] = [], readAt: unknown = READ): string {
  const p = join(dir, `s${Math.random()}`); mkdirSync(join(p, 'records'), { recursive: true })
  // snapshot.json lists the records file's sum, as the network tab writes it (portals 0.4.4: the Hub reads only listed files)
  const text = JSON.stringify({ records: records(more) })
  writeFileSync(join(p, 'records', 'all.json'), text)
  writeFileSync(join(p, 'snapshot.json'), JSON.stringify({ readAt, accounts: MEMBERS, files: { 'records/all.json': createHash('sha256').update(text).digest('hex') } })); return p
}
const list = (v: unknown, raw?: string): string => { const p = join(dir, `l${Math.random()}.json`); writeFileSync(p, raw ?? JSON.stringify(v)); return p }
const off = (o: Record<string, unknown> = {}) => list({ dids: [], sites: [], checked: [], ...o })
const read = (path: string, leaveOff: string | null = null) => readNetworkIndex(path, { now: NOW, leaveOff })
const shown = (got: ReturnType<typeof readNetworkIndex>) => JSON.stringify('index' in got ? [got.index.members, got.index.records] : [])
const both: [string, (more?: ReturnType<typeof rec>[]) => string][] = [['the keeper’s database', sqlite], ['a snapshot', snapshot]]

describe('the rule', () => {
  it('is the network’s own table, byte for byte', () => { expect(createHash('sha256').update(readFileSync(FILE)).digest('hex')).toBe('465c421b3d712c5611d7a591045d1b95fd708b23137dae37f26d4679bc103edd'); expect(cases.length).toBe(39) })
  it.each(cases.map(c => [c[0], c] as const))('%s', (_what, [, sites, dids, held, want]) => {
    expect(leaveOffOf({ dids: [], sites: [], checked: [], ...held })!.answer({ sites, dids })).toBe(want)
  })
  it.each([
    ['nothing', undefined], ['a list of names', []], ['text', 'x'], ['no accounts', { sites: [] }], ['a word it does not know', { dids: [], hosts: [] }],
    ['an account that is not one', { dids: ['river'] }], ['an address that is not whole', { dids: [], sites: ['river.example'] }], ['http', { dids: [], sites: ['http://river.example'] }],
    ['a host with no dot', { dids: [], sites: ['https://localhost'] }], ['checked that is not a list', { dids: [], checked: 'x' }], ['null in it', { dids: [null] }],
  ])('%s is not a list: never read as an empty one', (_n, v) => { expect(leaveOffOf(v)).toBeNull() })
  it('a note beside it is the keeper’s own', () => { expect(leaveOffOf({ dids: [R], note: 'asked by letter' })!.answer({ sites: [], dids: [R] })).toBe('off') })
})

describe.each(both)('%s, read', (kind, make) => {
  it('a group off by its account is absent: no name, no record, and no record that points at it', () => {
    expect(shown(read(make(), off()))).toMatch(/A river note/)
    const got = shown(read(make(), off({ dids: [R] })))
    expect(got).not.toMatch(/river/i); expect(got).toMatch(/A forest note/)
  })
  it.each([
    ['its profile’s site', rec(R, PROFILE, { homepage: 'https://river.example' })], ['its instance', rec(R, PROFILE, { instance: 'https://www.river.example/' })],
    ['its Certified organisation', rec(R, ORG, { urls: [{ url: 'https://else.example' }, { url: 'https://river.example/' }] })],
  ])('off by its address, where that is %s: the same', (_n, r) => {
    expect(shown(read(make([r]), off()))).toMatch(/A river note/)
    const got = shown(read(make([r]), off({ sites: ['https://river.example'] }))); expect(got).not.toMatch(/river/i); expect(got).toMatch(/A forest note/)
  })
  it.each([
    ['a record in its repository', `at://${R}/${CE}/n1`], ['its account, as an address', `at://${R}`], ['a reference to one', { uri: `at://${R}/${CE}/n1`, cid: 'c' }], ['a reference to its account', { uri: R }],
  ])('a record that points at %s goes with it', (_n, subject) => {
    const r = rec(F, 'org.example.kb.reply', { subject, title: 'Pointing' })
    expect(shown(read(make([r]), off()))).toMatch(/Pointing/)
    const got = shown(read(make([r]), off({ dids: [R] }))); expect(got).not.toMatch(/Pointing/); expect(got).toMatch(/A forest note/)
  })
  it.each([
    ['another group’s record', `at://${F}/${CE}/n2`], ['a longer account', `at://${R}b/${CE}/n1`], ['words that name it', `about ${R}`], ['a reference with no address', { cid: R }], ['nothing', null],
  ])('one that points at %s stays', (_n, subject) => {
    expect(shown(read(make([rec(F, 'org.example.kb.reply', { subject, title: 'Pointing' })]), off({ dids: [R] })))).toMatch(/Pointing/)
  })
  it('words that are not its own address reach nothing', () => {
    const r = rec(R, PROFILE, { homepage: 'not an address', instance: 7, description: 'https://river.example' }), o = rec(R, ORG, { urls: 'https://river.example' })
    expect(shown(read(make([r, o]), off({ sites: ['https://river.example'] })))).toMatch(/A river note/)
  })
  it('what cannot be told shows nothing at all, and names nobody', () => {
    const got = read(make([rec(R, PROFILE, { homepage: 'https://river.example/en' })]), off({ sites: ['https://river.example'] }))
    expect(got).toEqual({ problem: BAD_LIST }); expect(BAD_LIST).not.toMatch(/river|\//)
    expect(shown(read(make([rec(R, PROFILE, { homepage: 'https://river.example/en' })]), off({ sites: ['https://river.example'], checked: ['https://river.example/en'] })))).toMatch(/A river note/)
  })
  it.each([
    ['is not there', () => join(dir, 'missing.json')], ['is not JSON', () => list(null, '{')], ['is not a list', () => list({ hosts: [] })], ['is empty', () => list(null, '')],
    ['is a folder', () => dir], ['is too large', () => list(null, `{"dids":[]${' '.repeat(2 * 1024 * 1024)}}`)],
  ])('a list that %s: nothing is shown, never everything', (_n, at) => { expect(read(make(), at())).toEqual({ problem: BAD_LIST }) })
  it('a list that is a link to a readable one is read: it is the keeper’s own file', () => {
    const p = join(dir, 'link.json'); symlinkSync(off({ dids: [R] }), p); expect(shown(read(make(), p))).not.toMatch(/river/i)
  })
  it('the list the Hub names is used by itself, with nobody passing it', () => {
    vi.stubEnv('ORG_OS_NETWORK_LEAVE_OFF', off({ dids: [R] }))
    const got = shown(readNetworkIndex(make(), { now: NOW })); expect(got).not.toMatch(/river/i); expect(got).toMatch(/A forest note/)
  })
  it('a name with spaces around it, or none, is a list or none', () => {
    vi.stubEnv('ORG_OS_NETWORK_LEAVE_OFF', ` ${off({ dids: [R] })} `); expect(shown(readNetworkIndex(make(), { now: NOW }))).not.toMatch(/river/i)
    vi.stubEnv('ORG_OS_NETWORK_LEAVE_OFF', '  ')
    if (kind === 'a snapshot') expect(shown(readNetworkIndex(make(), { now: NOW }))).toMatch(/river/i)
    else expect(readNetworkIndex(make(), { now: NOW })).toEqual({ problem: NO_LIST })
  })
})

describe('what needs a list, and what does not', () => {
  it('the keeper’s database holds everyone: with no list nothing of it is shown, in a sentence', () => { expect(read(sqlite())).toEqual({ problem: NO_LIST }); expect(NO_LIST).toMatch(/\.$/) })
  it('a snapshot was written with one: it is shown without', () => { expect(shown(read(snapshot()))).toMatch(/A river note/) })
  it.each([['15 days old', '2026-11-14T06:00:00.000Z'], ['with no date', null], ['with a date that is not one', 'yesterday'], ['from the future by a year', '2027-11-29T06:00:00.000Z']])('a snapshot %s shows nobody; its date is still said', (_n, readAt) => {
    const got = read(snapshot([], readAt)); expect(shown(got)).toBe('[[],[]]')
    if ('index' in got) expect(got.index.rebuiltAt).toBe(typeof readAt === 'string' ? readAt : null)
  })
  it('14 days old is still shown', () => { expect(shown(read(snapshot([], '2026-11-15T19:00:00.000Z')))).toMatch(/A river note/) })
})

describe('every screen that reads the index', () => {
  const asked = async (path: string) => JSON.stringify([await acrossOf({ repo: instance.dir, indexPath: path, now: () => NOW }), await shelfViewOf({ repo: instance.dir, indexPath: path, now: () => NOW }, 'funding-public-goods'), await windowOf({ repo: instance.dir, indexPath: path, now: () => NOW } as never)])
  it.each(both)('%s: a group that is off is on none of them: not named, not counted, not offered', async (_k, make) => {
    vi.stubEnv('ORG_OS_NETWORK_LEAVE_OFF', off()); const all = make(); expect(await asked(all)).toMatch(/River Commons/)
    vi.stubEnv('ORG_OS_NETWORK_LEAVE_OFF', off({ dids: [R] }))
    const got = await asked(all); expect(got).not.toMatch(/river/i); expect(got).toMatch(/Forest Commons/); expect(got).toMatch(/"accounts":1/)
  })
  it('with no list, the database is on none of them, and each says why', async () => { const got = await asked(sqlite()); expect(got).not.toMatch(/River|Forest/); expect(got.split(JSON.stringify(NO_LIST).slice(1, -1)).length).toBeGreaterThan(2) })
})

// 30 Nov, the breaks: an address is a group's when the group says so of itself. A note that names somebody's site is not its own.
describe.each(both)('%s: an address in a note is not the address of who wrote it', (_n, make) => {
  it.each([['homepage', { homepage: 'https://river.example' }], ['instance', { instance: 'https://river.example' }], ['urls', { urls: [{ url: 'https://river.example' }] }]])('named in its %s', (_k, value) => {
    expect(shown(read(make([rec(F, CE, { title: 'A forest note on the river', ...value })]), off({ sites: ['https://river.example'] })))).toMatch(/A forest note/)
  })
})
