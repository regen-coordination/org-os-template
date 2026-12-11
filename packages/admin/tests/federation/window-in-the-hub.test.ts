// The Hub reads one network index, resolved once (`networkIndexPath`): the window, the library across groups and the
// instance's portals all read it, or none does. Every case runs the real server: a Hub that mounted the window and forgot
// to hand it the index would pass every test that mounts the window by itself, and show an empty network as if it were so.
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { pathOf } from '../../app/src/frame/path.ts'
import { NO_INDEX } from '../../server/network-index/read.ts'
import { startServer, type Running } from '../../server/serve.ts'
import { makeFixtureRepo, removeFixtureRepo } from '../fixtures.ts'

const SEEDS = 'did:plc:seedlibraryaaaaaaaaaaaaa'
let root: string, repo: string, index: string, server: Running | undefined
const argv = process.argv

/** A snapshot of the network, as the network tab writes one: one account, one note on one subject. */
function snapshot(dir: string) {
  const text = JSON.stringify({ collection: 'xyz.example.kb.claimEvidence', records: [{ uri: `at://${SEEDS}/xyz.regencoordination.kb.claimEvidence/1`, did: SEEDS, cid: 'bafy-1', firstSeen: '2026-11-20T00:00:00.000Z', value: { $type: 'xyz.regencoordination.kb.claimEvidence', title: 'How a seed library runs', domain: 'seed-keeping', public_use: 'reviewed-for-explanation', maturity: 'reviewed', last_reviewed: '2026-11-20' } }] }).replace('xyz.example.kb', 'xyz.regencoordination.kb')
  const rel = 'records/xyz.regencoordination.kb.claimEvidence.json'
  mkdirSync(dirname(join(dir, rel)), { recursive: true }); writeFileSync(join(dir, rel), text)
  writeFileSync(join(dir, 'snapshot.json'), JSON.stringify({ readAt: new Date().toISOString(), accounts: [{ name: 'Seed Library', did: SEEDS, handle: null }], files: { [rel]: createHash('sha256').update(text).digest('hex') } }))
  return dir
}
const start = async (o: { networkIndex?: string | null } = {}) => { server = await startServer({ repo, port: 0, appDist: join(root, 'dist'), fetch: (() => { throw new Error('nothing is fetched here') }) as never, ...o } as never); return server }
async function get(path: string) { const r = await fetch(`http://127.0.0.1:${server!.port}${path}`); return { status: r.status, text: await r.text() } }
const windowView = async () => JSON.parse((await get('/api/federation/window')).text) as { index: { configured: boolean; problem?: string; records?: number } }
/** What the Hub's three readers of the index say. A wall's preview is its page, or the sentence it is refused with. */
async function readers() {
  const w = await windowView(), a = await get('/api/knowledge/across'), p = await get('/api/walls/net/preview')
  return { window: w.index, across: { status: a.status, held: a.text.includes('seed-keeping') }, wall: { status: p.status, drawn: p.text.includes('seed keeping') || p.text.includes('seed-keeping'), text: p.text } }
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'one-index-')); repo = makeFixtureRepo(); index = snapshot(join(root, 'reading'))
  mkdirSync(join(root, 'dist')); writeFileSync(join(root, 'dist', 'index.html'), '<!doctype html><html lang="en"><head><title>x</title></head><body><div id="root"></div></body></html>')
  mkdirSync(join(repo, 'portals')); writeFileSync(join(repo, 'portals', 'net.yaml'), 'portal: 2\nstarter: network\ntheme: plain\ncopy: { title: T, headline: H. }\nboards:\n  - kind: knows\n    source: { index: { limit: 5 } }\n')
  vi.stubEnv('ORG_OS_ADMIN_HOME', join(root, 'state')); vi.stubEnv('ORG_OS_NETWORK_INDEX', ''); vi.stubEnv('ORG_OS_NETWORK_LEAVE_OFF', '')
})
afterEach(async () => { await server?.close(); server = undefined; process.argv = argv; vi.unstubAllEnvs(); vi.restoreAllMocks(); removeFixtureRepo(repo); rmSync(root, { recursive: true, force: true }) })

const reads = (r: Awaited<ReturnType<typeof readers>>) => [r.window.configured, r.window.records, r.across.held, r.wall.drawn]

describe('the Hub reads one network index', () => {
  it('given to startServer: the window, the library across groups and a portal all read it', async () => {
    await start({ networkIndex: index }); expect(reads(await readers())).toEqual([true, 1, true, true])
  })
  it('named in the environment: the same three', async () => {
    vi.stubEnv('ORG_OS_NETWORK_INDEX', index); await start(); expect(reads(await readers())).toEqual([true, 1, true, true])
  })
  it('named by the flag: the same three', async () => {
    process.argv = [...argv, '--network-index', index]; await start(); expect(reads(await readers())).toEqual([true, 1, true, true])
  })
  it('the flag wins over the environment, for all three', async () => {
    vi.stubEnv('ORG_OS_NETWORK_INDEX', join(root, 'not-there')); process.argv = [...argv, '--network-index', index]
    await start(); expect(reads(await readers())).toEqual([true, 1, true, true])
  })
  it('none, said outright: none of the three reads what the environment names, and each says so', async () => {
    vi.stubEnv('ORG_OS_NETWORK_INDEX', index); await start({ networkIndex: null }); const r = await readers()
    expect(r.window).toMatchObject({ configured: false, problem: NO_INDEX })
    expect([r.across.held, r.wall.drawn, r.wall.status]).toEqual([false, false, 400]); expect(r.wall.text).toContain('index')
  })
  it('none set at all: the window says so; it is not shown as an empty network', async () => {
    await start(); expect((await windowView()).index).toMatchObject({ configured: false, problem: NO_INDEX })
  })
  it('a leave-off list that cannot be read shows nobody, in a portal and in the window alike', async () => {
    const said = vi.spyOn(console, 'error').mockImplementation(() => {})
    writeFileSync(join(root, 'bad.json'), '{ not json'); vi.stubEnv('ORG_OS_NETWORK_LEAVE_OFF', join(root, 'bad.json'))
    await start({ networkIndex: index }); const r = await readers()
    expect([r.window.configured, r.across.held, r.wall.drawn]).toEqual([false, false, false]); expect(r.wall.text).toContain('left off'); expect(said.mock.calls.flat().join(' ')).toContain('leave-off')
  })
  it('a group on the leave-off list is not in a portal', async () => {
    writeFileSync(join(root, 'off.json'), JSON.stringify({ dids: [SEEDS], sites: [] })); vi.stubEnv('ORG_OS_NETWORK_LEAVE_OFF', join(root, 'off.json'))
    await start({ networkIndex: index }); const r = await readers(); expect([r.window.configured, r.wall.drawn]).toEqual([true, false])
  })
  it('a list named with a space or a line end beside it is the list, for all three', async () => {
    writeFileSync(join(root, 'off.json'), JSON.stringify({ dids: ['did:plc:somebodyelseaaaaaaaaaaa'], sites: [] })); vi.stubEnv('ORG_OS_NETWORK_LEAVE_OFF', ` ${join(root, 'off.json')} \n`)
    await start({ networkIndex: index }); expect(reads(await readers())).toEqual([true, 1, true, true])
  })
  it('a wall that has its index and is refused for another reason says that reason, not that there is no list', async () => {
    const keeper = join(root, 'keeper'); mkdirSync(join(keeper, 'data'), { recursive: true }); const db = new DatabaseSync(join(keeper, 'data', 'index.sqlite'))
    db.exec('CREATE TABLE members (name TEXT, did TEXT, handle TEXT, pds TEXT); CREATE TABLE records (uri TEXT, did TEXT, collection TEXT, rkey TEXT, record_json TEXT)'); db.close()
    writeFileSync(join(root, 'off.json'), JSON.stringify({ dids: [], sites: [] })); vi.stubEnv('ORG_OS_NETWORK_LEAVE_OFF', join(root, 'off.json'))
    writeFileSync(join(repo, 'portals', 'net.yaml'), 'portal: 2\nstarter: network\ntheme: plain\nopening: reads\ncopy: { title: T, headline: H. }\nboards:\n  - kind: knows\n    source: { index: { limit: 5 } }\n')
    await start({ networkIndex: keeper }); const p = await get('/api/walls/net/preview'); expect(p.status).toBe(400); expect(p.text).toContain('opening: reads counts'); expect(p.text).not.toContain('left off')
  })
})

describe('the Hub has every page of both', () => {
  const app = readFileSync(fileURLToPath(new URL('../../app/src/App.tsx', import.meta.url)), 'utf8')
  const at = (path: string) => app.indexOf(`path="${path}"`)
  it('each page has a route, and those under knowledge come before the one that takes any two words', () => {
    for (const p of ['/network', '/portals', '/c/knowledge/across', '/c/knowledge/across/:subject', '/c/knowledge/review', '/c/knowledge/load']) expect(at(p), p).toBeGreaterThan(-1)
    for (const p of ['/c/knowledge/across', '/c/knowledge/across/:subject', '/c/knowledge/review', '/c/knowledge/load']) expect(at(p), p).toBeLessThan(at('/c/knowledge/:type/:slug'))
    for (const p of ['/network', '/portals']) expect(at(p), p).toBeLessThan(at('/:section'))
    expect(app).toContain('<PortalRoute'); for (const i of ['Network', 'Across', 'Shelf', 'Portals']) expect(app, i).toContain(`import ${i} from './pages/${i}.tsx'`)
  })
  it('each has its place in the path', () => {
    for (const [href, label] of [['/network', 'Network'], ['/c/knowledge/across', 'Across groups'], ['/portals', 'Portals'], ['/federation', 'Federation']]) expect(pathOf(href!, {}).at(-1), href).toEqual({ label, href })
  })
  it('the server has every route of both', async () => {
    await start({ networkIndex: index }); const routes = server!.app.routes.map(r => r.path)
    for (const p of ['/api/federation/window', '/api/knowledge/across', '/api/walls', '/api/walls/:name/preview', '/api/portal']) expect(routes, p).toContain(p)
  })
})
