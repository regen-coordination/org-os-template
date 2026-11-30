// One list of who asked not to be shown, for everything of this Hub that reads the network (the operator, 29 Nov: it is honoured
// everywhere). The one in force is the portals' own: the list named for the Hub, else the one a person keeps on the screen; asked at
// each reading, so nobody waits for a restart. Every case runs the real server. Every name is invented; nothing is fetched.
import { createHash } from 'node:crypto'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NO_LIST } from '../../server/network-index/read.ts'
import { listFile } from '../../server/portal/v2/leaveOffList.ts'
import { startServer, type Running } from '../../server/serve.ts'
import { stateDir } from '../../server/state.ts'
import { makeFixtureRepo, removeFixtureRepo } from '../fixtures.ts'
import { asGitRepo, makeKmsInstance } from '../server/knowledge/fixture.ts'

const SEEDS = 'did:plc:seedlibraryaaaaaaaaaaaaa', OTHER = 'did:plc:somebodyelseaaaaaaaaaaa', SITE = 'https://seeds.example'
const NOTE = 'xyz.example.kb.claimEvidence', PROFILE = 'org.orgosnetwork.profile'
const RECORDS = [
  { uri: `at://${SEEDS}/${NOTE}/1`, did: SEEDS, collection: NOTE, value: { $type: NOTE, title: 'A note on keeping seed', domain: 'seed-keeping', maturity: 'reviewed', public_use: 'reviewed-for-explanation', last_reviewed: '2026-11-19', createdAt: '2026-11-20T00:00:00.000Z' } },
  { uri: `at://${SEEDS}/${PROFILE}/self`, did: SEEDS, collection: PROFILE, value: { $type: PROFILE, name: 'Seed Library', homepage: SITE } },
]
let root: string, repo: string, server: Running | undefined

function snapshot(): string {
  const dir = join(root, 'reading'), files: Record<string, string> = {}
  for (const r of RECORDS) {
    const rel = `records/${r.collection}.json`, text = JSON.stringify({ collection: r.collection, records: [{ uri: r.uri, did: r.did, cid: 'bafy-1', firstSeen: '2026-11-20T00:00:00.000Z', value: r.value }] })
    mkdirSync(dirname(join(dir, rel)), { recursive: true }); writeFileSync(join(dir, rel), text); files[rel] = createHash('sha256').update(text).digest('hex')
  }
  writeFileSync(join(dir, 'snapshot.json'), JSON.stringify({ readAt: new Date().toISOString(), accounts: [{ name: 'Seed Library', did: SEEDS, handle: null }], files })); return dir
}
function keepers(): string {
  const p = join(root, 'index.sqlite'), db = new DatabaseSync(p)
  db.exec('CREATE TABLE members(name, did, handle); CREATE TABLE meta(key, value); CREATE TABLE records(uri, did, collection, rkey, cid, record_json, indexed_at)')
  db.prepare('INSERT INTO members VALUES (?,?,NULL)').run('Seed Library', SEEDS); db.prepare("INSERT INTO meta VALUES ('rebuilt_at', ?)").run(new Date().toISOString())
  for (const r of RECORDS) db.prepare('INSERT INTO records VALUES (?,?,?,?,?,?,NULL)').run(r.uri, r.did, r.collection, 'k', 'bafy-1', JSON.stringify(r.value))
  db.close(); return p
}
const start = async (networkIndex: string, at = repo) => { server = await startServer({ repo: at, port: 0, appDist: join(root, 'dist'), networkIndex, fetch: (() => { throw new Error('nothing is fetched here') }) as never } as never) }
const ask = async (path: string, init?: RequestInit) => { const r = await fetch(`http://127.0.0.1:${server!.port}${path}`, init); return { status: r.status, text: await r.text() } }
const post = (path: string, body: unknown = {}) => ask(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
/** Who of the Hub's readers shows the group: the window, the library across groups, one subject's shelf, a portal. */
async function shown() {
  const w = JSON.parse((await ask('/api/federation/window')).text) as { index: { configured: boolean; records?: number } }
  const across = await ask('/api/knowledge/across'), shelf = await ask('/api/knowledge/across/seed-keeping'), wall = await ask('/api/walls/net/preview')
  return { window: (w.index.records ?? 0) > 0, across: across.text.includes('seed-keeping'), shelf: shelf.text.includes('A note on keeping seed'), wall: wall.text.includes('seed keeping') || wall.text.includes('seed-keeping') }
}
const ALL = { window: true, across: true, shelf: true, wall: true }, NOBODY = { window: false, across: false, shelf: false, wall: false }
/** Where the screen keeps its list. */
const place = () => join(stateDir(repo), 'portals', 'leave-off.json')
const lay = (text: string) => { mkdirSync(dirname(place()), { recursive: true }); writeFileSync(place(), text) }
const named = (v: unknown) => { const f = join(root, 'named.json'); writeFileSync(f, JSON.stringify(v)); vi.stubEnv('ORG_OS_NETWORK_LEAVE_OFF', f) }

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'one-list-')); repo = makeFixtureRepo()
  mkdirSync(join(root, 'dist')); writeFileSync(join(root, 'dist', 'index.html'), '<!doctype html><html lang="en"><head><title>x</title></head><body><div id="root"></div></body></html>')
  mkdirSync(join(repo, 'portals')); writeFileSync(join(repo, 'portals', 'net.yaml'), 'portal: 2\nstarter: network\ntheme: plain\ncopy: { title: T, headline: H. }\nboards:\n  - kind: knows\n    source: { index: { limit: 5 } }\n')
  vi.stubEnv('ORG_OS_ADMIN_HOME', join(root, 'state')); vi.stubEnv('ORG_OS_NETWORK_INDEX', ''); vi.stubEnv('ORG_OS_NETWORK_LEAVE_OFF', '')
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(async () => {
  await server?.close(); server = undefined; const at = dirname(place()); if (existsSync(dirname(at)) && existsSync(at)) chmodSync(at, 0o700)
  vi.unstubAllEnvs(); vi.restoreAllMocks(); removeFixtureRepo(repo); rmSync(root, { recursive: true, force: true })
})

describe.each([['a snapshot', snapshot], ['the keeper’s database', keepers]] as const)('%s', (_what, make) => {
  it.each([['an account', SEEDS], ['an address it publishes of itself', SITE]])('%s a person adds on the screen is gone from all four at once, and taken off it is back, with no restart', async (_n, who) => {
    await start(make()); expect((await post('/api/leave-off/start')).status).toBe(200); expect(await shown()).toEqual(ALL)
    expect((await post('/api/leave-off', { add: who })).status).toBe(200); expect(await shown()).toEqual(NOBODY)
    expect((await post('/api/leave-off', { remove: who })).status).toBe(200); expect(await shown()).toEqual(ALL)
  })
  it('a list on the screen that names somebody else leaves the others where they are', async () => {
    await start(make()); await post('/api/leave-off/start'); await post('/api/leave-off', { add: OTHER }); expect(await shown()).toEqual(ALL)
  })
  it.each([['is not JSON', '{"dids":'], ['is not a list', '{"hosts":[]}'], ['is empty', '']])('a list of the screen’s that %s shows nobody in any of the four', async (_n, text) => {
    lay(text); await start(make()); expect(await shown()).toEqual(NOBODY)
  })
  it('one that stops being readable while the Hub runs shows nobody, at the next reading', async () => {
    await start(make()); await post('/api/leave-off/start'); expect(await shown()).toEqual(ALL); writeFileSync(place(), '{"dids":'); expect(await shown()).toEqual(NOBODY)
  })
  it('one that can’t be looked at is not taken for none: a link to nothing', async () => {
    mkdirSync(dirname(place()), { recursive: true }); symlinkSync(join(root, 'not-there.json'), place()); await start(make()); expect(await shown()).toEqual(NOBODY)
  })
  it('one that can’t be looked at is not taken for none: a file where its folder should be', async () => {
    mkdirSync(dirname(dirname(place())), { recursive: true }); writeFileSync(dirname(place()), 'x'); await start(make()); expect(await shown()).toEqual(NOBODY)
  })
  it('one that can’t be looked at is not taken for none: its folder a link to nothing', async () => {
    mkdirSync(dirname(dirname(place())), { recursive: true }); symlinkSync(join(root, 'not-mounted'), dirname(place())); await start(make()); expect(await shown()).toEqual(NOBODY)
  })
  it('its folder a link to a folder that is there: the list in it is the list', async () => {
    mkdirSync(join(root, 'elsewhere')); writeFileSync(join(root, 'elsewhere', 'leave-off.json'), JSON.stringify({ dids: [SEEDS], sites: [], checked: [] }))
    mkdirSync(dirname(dirname(place())), { recursive: true }); symlinkSync(join(root, 'elsewhere'), dirname(place())); await start(make()); expect(await shown()).toEqual(NOBODY)
    writeFileSync(join(root, 'elsewhere', 'leave-off.json'), '{"dids":[]}'); expect(await shown()).toEqual(ALL)
  })
  it.runIf(process.getuid?.() !== 0)('one that can’t be looked at is not taken for none: a folder that is closed', async () => {
    lay('{"dids":[]}'); await start(make()); expect(await shown()).toEqual(ALL); chmodSync(dirname(place()), 0); expect(await shown()).toEqual(NOBODY)
  })
  it('the list named for the Hub wins in all four, whatever the screen’s holds', async () => {
    lay(JSON.stringify({ dids: [SEEDS], sites: [], checked: [] })); named({ dids: [], sites: [] }); await start(make()); expect(await shown()).toEqual(ALL)
  })
  it('the named one is asked at each reading too, and the screen’s does not bring back who is on it', async () => {
    lay(JSON.stringify({ dids: [], sites: [], checked: [] })); named({ dids: [SEEDS], sites: [] }); await start(make()); expect(await shown()).toEqual(NOBODY)
    named({ dids: [], sites: [] }); expect(await shown()).toEqual(ALL)
  })
  it('nobody on the list is said by any of them, nor where it lies', async () => {
    await start(make()); await post('/api/leave-off/start'); await post('/api/leave-off', { add: OTHER }); await post('/api/leave-off', { add: 'https://elsewhere.example' }); expect(readFileSync(place(), 'utf8')).toContain(OTHER)
    for (const p of ['/api/federation/window', '/api/knowledge/across', '/api/knowledge/across/seed-keeping', '/api/walls/net/preview']) { const { text } = await ask(p); for (const s of [OTHER, 'elsewhere.example', 'leave-off.json', stateDir(repo)]) expect(text, p).not.toContain(s) }
  })
})
describe('with no list at all', () => {
  it('a snapshot is shown: it was written with one', async () => { await start(snapshot()); expect(await shown()).toEqual(ALL) })
  it('the keeper’s database is not, in any of the four, and the window says why', async () => {
    await start(keepers()); expect(await shown()).toEqual(NOBODY); expect((await ask('/api/federation/window')).text).toContain(NO_LIST)
  })
})
describe('whether there is a list, asked of the place alone', () => {
  const at = () => join(root, 'hubs', 'one'), file = () => join(at(), 'portals', 'leave-off.json'), asked = () => listFile({ state: at() })
  it('nothing there at all: none', () => { expect(asked()).toBeUndefined() })
  it('the Hub’s folder and no list in it: none', () => { mkdirSync(join(at(), 'portals'), { recursive: true }); expect(asked()).toBeUndefined() })
  it('the Hub’s folder a link to one that is there, with no list in it: none', () => { mkdirSync(join(root, 'disk')); mkdirSync(dirname(at())); symlinkSync(join(root, 'disk'), at()); expect(asked()).toBeUndefined() })
  it('the Hub’s folder a link to nothing (a disk that is not there): there is one, and nobody can read it', () => { mkdirSync(dirname(at())); symlinkSync(join(root, 'disk'), at()); expect(asked()).toBe(file()) })
  it('the folder above it a link to nothing: the same', () => { symlinkSync(join(root, 'disk'), dirname(at())); expect(asked()).toBe(file()) })
  it('the folder above it a file: the same', () => { writeFileSync(dirname(at()), 'x'); expect(asked()).toBe(file()) })
  it('a link that turns round on itself: the same', () => { mkdirSync(dirname(at())); symlinkSync(at(), at()); expect(asked()).toBe(file()) })
  it('a folder where the list should be: there is one, and nobody can read it', () => { mkdirSync(file(), { recursive: true }); expect(asked()).toBe(file()) })
  it('the named one is the list, whatever stands there', () => { expect(listFile({ state: at(), named: '/x/l.json' })).toBe('/x/l.json') })
})
describe('an entry’s own shelf', () => {
  it('a group on the list is not beside an entry either', async () => {
    const mine = asGitRepo(makeKmsInstance())
    try {
      const file = join(mine.dir, 'data/kb/encyclopedia-entry.yaml'); writeFileSync(file, readFileSync(file, 'utf8').replace(/^( +)title: Living mulch$/m, '$1title: Living mulch\n$1domain: seed-keeping'))
      await start(snapshot(), mine.dir); const beside = async () => (await ask('/api/knowledge/across/entry/encyclopedia-entry/living-mulch')).text
      expect(await beside()).toContain('A note on keeping seed')
      const list = join(stateDir(mine.dir), 'portals', 'leave-off.json'); mkdirSync(dirname(list), { recursive: true }); writeFileSync(list, JSON.stringify({ dids: [SEEDS], sites: [], checked: [] }))
      expect(await beside()).not.toContain('A note on keeping seed'); writeFileSync(list, '{"dids":'); expect(await beside()).not.toContain('A note on keeping seed')
    } finally { await server?.close(); server = undefined; mine.cleanup() }
  })
})
