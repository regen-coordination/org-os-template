import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Hono } from 'hono'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { HttpError } from '../../server/errors.ts'
import { mountWalls } from '../../server/portal/v2/hubRoutes.ts'
import { openIndex } from '../../server/portal/v2/sources/index.ts'
import { withRequest } from '../../server/request.ts'
import { readLeaveOff } from '../../server/portal/v2/leaveOff.ts'
import { mkdtempSync } from './made.ts'

// The keeper's list from the screen (spec 2026-11-29 §4): in the Hub's own state folder and never in the repository; how many are on
// it and never who; none until someone starts one; the one named for the Hub wins. Every name and address is invented.
const A = 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa', B = 'did:plc:bbbbbbbbbbbbbbbbbbbbbbbb'
afterEach(() => { vi.restoreAllMocks() })
function reading() {
  const dir = mkdtempSync(join(tmpdir(), 'portal-ll-')), t = JSON.stringify({ collection: 'xyz.example.kb.resource', records: [[A, 'An alder note'], [B, 'A birch note']].map(([did, title], i) => ({ uri: `at://${did}/n/${i}`, did, value: { title, domain: 'd', public_use: 'ok-with-caveat', createdAt: '2026-11-20T00:00:00Z' } })) })
  mkdirSync(join(dir, 'records')); writeFileSync(join(dir, 'records', 'n.json'), t)
  writeFileSync(join(dir, 'snapshot.json'), JSON.stringify({ readAt: new Date().toISOString(), accounts: [{ name: 'Alder', did: A }, { name: 'Birch', did: B }], files: { 'records/n.json': createHash('sha256').update(t).digest('hex') } })); return dir
}
const FILE = 'portal: 2\nstarter: network\ntheme: atlas\ncopy: { title: T, headline: H. }\nleave_off: "https://example.org/leave"\nboards:\n  - { kind: latest, source: { index: { limit: 5 } } }\n'
function hub(named?: string) {
  const repo = mkdtempSync(join(tmpdir(), 'portal-lr-')), state = join(mkdtempSync(join(tmpdir(), 'portal-ls-')), 'state'), dir = reading(); mkdirSync(join(repo, 'portals')); writeFileSync(join(repo, 'portals', 'x.yaml'), FILE)
  writeFileSync(join(repo, 'kms.yaml'), 'portal: { people: p.yaml }\n'); writeFileSync(join(repo, 'p.yaml'), 'people: []\n')
  for (const a of [['init', '-q'], ['config', 'user.email', 'keeper@example.org']]) execFileSync('git', a, { cwd: repo, stdio: 'pipe' })
  mkdirSync(join(repo, 'data')); writeFileSync(join(repo, 'data', 'members.yaml'), 'members:\n  - { id: keeper, name: Keeper, kind: person, handles: { git: keeper@example.org } }\n')
  const app = new Hono(); app.onError((e, c) => c.json({ error: e.message }, (e instanceof HttpError ? e.status : 500) as 400))
  app.use('/api/*', withRequest({ repo, hosted: false, membership: null }))
  mountWalls(app, { repo, state, appDist: join(repo, 'none'), fetch: (() => { throw new Error('no fetch') }) as never, ...(named ? { leaveOffNamed: named } : {}), open: file => ({ index: openIndex(dir, file ? { leaveOff: readLeaveOff(file) } : {}) }) })
  const post = async (path: string, body: unknown = {}, type = 'application/json') => { const r = await app.request(path, { method: 'POST', headers: { 'content-type': type }, body: JSON.stringify(body) }); const text = await r.text(); return { status: r.status, text, json: text.startsWith('{') ? JSON.parse(text) : undefined } }
  const get = async (path: string) => { const r = await app.request(path); return { status: r.status, text: await r.text() } }
  const tree = () => { const out: string[] = []; const walk = (d: string) => { for (const f of readdirSync(d).sort()) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else out.push(`${p}\n${readFileSync(p, 'utf8')}`) } }; walk(repo); return out.join('\n') }
  return { repo, state, post, get, tree, list: async () => JSON.parse((await get('/api/leave-off')).text) as { where: string; count: number | null } }
}
describe('there is no list until somebody starts one', () => {
  it('says there is none, and a page that reads groups is looked at and not built', async () => { const h = hub(); expect(await h.list()).toEqual({ where: 'none', count: null }); expect((await h.get('/api/walls/x/plan')).status).toBe(400) })
  it('starting one is an act: an empty list, in the state folder, readable by its owner only', async () => {
    const h = hub(); expect((await h.post('/api/leave-off/start')).status).toBe(200); expect(await h.list()).toEqual({ where: 'here', count: 0 })
    const f = join(h.state, 'portals', 'leave-off.json'); expect(JSON.parse(readFileSync(f, 'utf8'))).toEqual({ dids: [], sites: [], checked: [] }); expect(statSync(f).mode & 0o077).toBe(0)
  })
  it('it is not started twice, and an add does not start it', async () => { const h = hub(); expect((await h.post('/api/leave-off', { add: A })).status).toBe(409); expect((await h.list()).where).toBe('none'); await h.post('/api/leave-off/start'); await h.post('/api/leave-off', { add: A }); expect((await h.post('/api/leave-off/start')).status).toBe(409); expect((await h.list()).count).toBe(1) })
})
describe('who is on it', () => {
  it('an account and a whole address are added, and taken off by writing them again; the page drops them at once', async () => {
    const h = hub(); await h.post('/api/leave-off/start'); expect((await h.get('/api/walls/x/preview')).text).toContain('An alder note')
    expect((await h.post('/api/leave-off', { add: A })).json).toEqual({ where: 'here', count: 1 }); expect((await h.get('/api/walls/x/preview')).text).not.toContain('An alder note'); expect((await h.get('/api/walls/x/preview')).text).toContain('A birch note')
    expect((await h.post('/api/leave-off', { add: 'https://grove.example/kb' })).json.count).toBe(2); expect((await h.post('/api/leave-off', { remove: A })).json.count).toBe(1); expect((await h.get('/api/walls/x/preview')).text).toContain('An alder note')
  })
  it('the same one twice is one; one that is not there is said so, without its name', async () => { const h = hub(); await h.post('/api/leave-off/start'); await h.post('/api/leave-off', { add: A }); expect((await h.post('/api/leave-off', { add: A })).json.count).toBe(1); const r = await h.post('/api/leave-off', { remove: B }); expect(r.status).toBe(404); expect(r.text).not.toContain(B) })
  it('an address the keeper looked at is kept as looked at', async () => { const h = hub(); await h.post('/api/leave-off/start'); expect((await h.post('/api/leave-off', { checked: 'https://grove.example/kb' })).json.count).toBe(0); expect(JSON.parse(readFileSync(join(h.state, 'portals', 'leave-off.json'), 'utf8')).checked).toEqual(['https://grove.example/kb']) })
  it.each(['', 'grove', 'grove.example', 'http://grove.example', 'https://localhost', 'someone@grove.example', 'https://zed@grove.example/', 'https://grove.example/a b', '+1 555 0100', 'javascript:alert(1)', `${A} ${B}`, 'did:plc:', 7, null, ['x'], { a: 1 }])('%j is neither, and is not repeated', async v => { const h = hub(); await h.post('/api/leave-off/start'); const r = await h.post('/api/leave-off', { add: v }); expect(r.status).toBe(400); if (typeof v === 'string' && v.length > 5) expect(r.text).not.toContain(v); expect((await h.list()).count).toBe(0) })
  it('one thing at a time, and no other key', async () => { const h = hub(); await h.post('/api/leave-off/start'); for (const b of [{}, { add: A, remove: A }, { add: A, note: 'x' }, { dids: [A] }, { note: A }, { dids: A }, [A]]) expect((await h.post('/api/leave-off', b)).status).toBe(400) })
  it('a page of another site can send nothing', async () => { const h = hub(); for (const t of ['text/plain', 'application/x-www-form-urlencoded']) expect((await h.post('/api/leave-off/start', {}, t)).status).toBe(400); expect((await h.list()).where).toBe('none') })
})
describe('nobody on it is said', () => {
  it('by no route, no page, no log and no file of the repository', async () => {
    const said: string[] = []; for (const k of ['log', 'error', 'warn', 'info'] as const) vi.spyOn(console, k).mockImplementation((...x) => { said.push(x.join(' ')) })
    const h = hub(), before = h.tree(); await h.post('/api/leave-off/start'); await h.post('/api/leave-off', { add: A }); await h.post('/api/leave-off', { add: 'https://grove.example/kb' })
    const texts = [(await h.get('/api/leave-off')).text, (await h.get('/api/walls')).text, (await h.get('/api/walls/x/draft')).text, (await h.get('/api/walls/x/preview')).text, (await h.get('/api/walls/x/needs')).text, (await h.get('/api/walls/x/plan')).text, ...said]
    for (const t of texts) { expect(t).not.toContain(A); expect(t).not.toContain('grove.example'); expect(t).not.toContain(h.state) } expect(h.tree()).toBe(before)
  })
})
describe('the list named for the Hub wins', () => {
  const named = (text: string) => { const f = join(mkdtempSync(join(tmpdir(), 'portal-ln-')), 'l.json'); writeFileSync(f, text); return f }
  it('it is the one read and counted, and the screen changes nothing of it', async () => { const f = named(JSON.stringify({ dids: [A], sites: ['https://grove.example'] })), h = hub(f); expect(await h.list()).toEqual({ where: 'named', count: 2 }); expect((await h.get('/api/walls/x/preview')).text).not.toContain('An alder note'); for (const [p, b] of [['/api/leave-off/start', {}], ['/api/leave-off', { add: B }]] as const) expect((await h.post(p, b)).status).toBe(409); expect(readFileSync(f, 'utf8')).toBe(JSON.stringify({ dids: [A], sites: ['https://grove.example'] })) })
  it('a list of the screen’s own from before stays as it is: what is written now would be read by nobody', async () => { const h = hub(named('{"dids":[]}')), f = join(h.state, 'portals', 'leave-off.json'), was = JSON.stringify({ dids: [B], sites: [], checked: [] }); mkdirSync(join(h.state, 'portals'), { recursive: true }); writeFileSync(f, was); const r = await h.post('/api/leave-off', { add: A }); expect(r.status).toBe(409); expect(r.text).toContain('ORG_OS_NETWORK_LEAVE_OFF'); expect(readFileSync(f, 'utf8')).toBe(was); expect(await h.list()).toEqual({ where: 'named', count: 0 }) })
  it('one that can’t be read shows nobody, and is never taken for none', async () => { const h = hub(named('{"dids":')); expect(await h.list()).toEqual({ where: 'named', count: null }); const p = await h.get('/api/walls/x/preview'); expect(p.text).not.toContain('note'); expect((await h.post('/api/leave-off/start')).status).toBe(409) })
  it('so does one in the state folder: it is not written over', async () => { const h = hub(); await h.post('/api/leave-off/start'); const f = join(h.state, 'portals', 'leave-off.json'); writeFileSync(f, '{"dids":'); expect(await h.list()).toEqual({ where: 'here', count: null }); expect((await h.post('/api/leave-off', { add: A })).status).toBe(409); expect(readFileSync(f, 'utf8')).toBe('{"dids":'); expect((await h.get('/api/walls/x/preview')).text).not.toContain('An alder note') })
})
