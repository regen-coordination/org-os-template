import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Hono } from 'hono'
import { afterAll, describe, expect, it } from 'vitest'
import { MEMBER_KINDS } from '../../lib/members.mjs'
import { HttpError } from '../../server/errors.ts'
import { mountWalls } from '../../server/portal/v2/hubRoutes.ts'
import { withRequest } from '../../server/request.ts'
import { mkdtempSync } from './made.ts'

// Who may change the list of those who asked not to be shown: a person of the group, and nobody else; and each change of it is written
// down, with who and when, beside the list and nowhere else. Every name and address is invented.
const A = 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa', B = 'did:plc:bbbbbbbbbbbbbbbbbbbbbbbb', GROVE = 'https://grove.example/kb'
const made: string[] = []
afterAll(() => { for (const d of made) rmSync(d, { recursive: true, force: true }) })
const tmp = () => { const d = mkdtempSync(join(tmpdir(), 'portal-who-')); made.push(d); return d }
const NOT_PERSONS = MEMBER_KINDS.filter((k: string) => k !== 'person')
function hub(as: string, o: { named?: string; membersFile?: string } = {}) {
  const repo = tmp(), state = join(tmp(), 'state')
  const git = (...a: string[]) => execFileSync('git', a, { cwd: repo, stdio: 'pipe' })
  git('init', '-q'); mkdirSync(join(repo, 'portals')); mkdirSync(join(repo, 'data'))
  const kinds = ['person', ...NOT_PERSONS]
  writeFileSync(join(repo, 'data', 'members.yaml'), o.membersFile ?? `members:\n${kinds.map(k => `  - { id: the-${k}, name: The ${k}, kind: ${k}, handles: { git: ${k}@example.org } }\n`).join('')}  - { id: unsaid, name: Unsaid, handles: { git: unsaid@example.org } }\n`)
  writeFileSync(join(repo, 'kms.yaml'), 'portal: { people: p.yaml }\n'); writeFileSync(join(repo, 'p.yaml'), 'people: []\n')
  writeFileSync(join(repo, 'portals', 'x.yaml'), 'portal: 2\nstarter: library\ntheme: linen\ncopy: { title: T, headline: H. }\nboards:\n  - { kind: joining, source: { list: [{ title: "Write to us" }] } }\n')
  const be = (who: string) => git('config', 'user.email', `${who}@example.org`); be(as)
  const appDist = tmp(); mkdirSync(join(appDist, 'assets')); writeFileSync(join(appDist, 'assets', 'index-a.css'), 'body{}'); writeFileSync(join(appDist, 'index.html'), '<!doctype html><head><link rel="stylesheet" href="/assets/index-a.css"></head><body><div id="root"></div></body>')
  const app = new Hono(); app.onError((e, c) => { const r = e as Error & { status?: number; body?: unknown }; return c.json((r.body as object | undefined) ?? { error: e.message }, (e instanceof HttpError || r.status ? r.status ?? 500 : 500) as 400) })
  app.use('/api/*', withRequest({ repo, hosted: false, membership: null }))
  mountWalls(app, { repo, state, appDist, fetch: (() => { throw new Error('no fetch') }) as never, ...(o.named ? { leaveOffNamed: o.named } : {}) })
  const post = async (path: string, body: unknown = {}) => { const r = await app.request(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); return { status: r.status, text: await r.text() } }
  const file = join(state, 'portals', 'leave-off.json'), book = join(state, 'portals', 'leave-off-changes.jsonl')
  const list = () => (existsSync(file) ? readFileSync(file, 'utf8') : null)
  const written = () => (existsSync(book) ? readFileSync(book, 'utf8') : '')
  return { app, repo, state, be, post, file, book, list, written, lines: () => written().split('\n').filter(Boolean).map(l => JSON.parse(l) as Record<string, unknown>) }
}
const ONLY = 'Only a person of the group changes the list of who asked not to be shown.'
const ACTS: [string, string, unknown][] = [['start', '/api/leave-off/start', {}], ['add', '/api/leave-off', { add: B }], ['take off', '/api/leave-off', { remove: A }], ['looked at', '/api/leave-off', { checked: GROVE }]]

describe('a person, and nobody else', () => {
  it('there are kinds of member that are not a person', () => { expect(NOT_PERSONS).toContain('agent') })
  describe.each(NOT_PERSONS.map((k: string) => [k]))('%s', kind => {
    it.each(ACTS)('may not %s: 403, one sentence, nothing written', async (what, path, body) => {
      const h = hub('person'); if (what !== 'start') { await h.post('/api/leave-off/start'); await h.post('/api/leave-off', { add: A }) }
      const list = h.list(), written = h.written(); h.be(kind); const r = await h.post(path, body)
      expect(r.status).toBe(403); expect(r.text).toContain(ONLY); expect(r.text).not.toContain('did:'); expect(r.text).not.toContain('grove'); expect(h.list()).toBe(list); expect(h.written()).toBe(written)
    })
  })
  it.each(ACTS)('whom no member’s file knows may not %s either: nobody could be written down', async (what, path, body) => {
    const h = hub('person'); if (what !== 'start') { await h.post('/api/leave-off/start'); await h.post('/api/leave-off', { add: A }) }
    const list = h.list(), written = h.written(); h.be('stranger'); expect((await h.post(path, body)).status).toBe(403); expect(h.list()).toBe(list); expect(h.written()).toBe(written)
  })
  it('who asks is asked before what is asked: what was sent is not looked at', async () => {
    const h = hub('agent'); for (const b of [{ add: 'nonsense' }, {}, [A], { add: A, remove: B }]) expect((await h.post('/api/leave-off', b)).status).toBe(403)
    const r = await h.app.request('/api/leave-off', { method: 'POST', headers: { 'content-type': 'application/json' }, body: 'not json' }); expect(r.status).toBe(403)
  })
  it('nor the one named for the Hub', async () => { const f = join(tmp(), 'l.json'); writeFileSync(f, '{"dids":[]}'); const h = hub('agent', { named: f }); expect((await h.post('/api/leave-off', { add: A })).status).toBe(403); expect(readFileSync(f, 'utf8')).toBe('{"dids":[]}') })
  it.each(['person', 'unsaid'])('%s may do each of them (a member whose kind is not said is a person, as everywhere)', async who => {
    const h = hub(who); expect((await h.post('/api/leave-off/start')).status).toBe(200); for (const b of [{ add: A }, { add: GROVE }, { remove: A }, { checked: GROVE }]) expect((await h.post('/api/leave-off', b)).status).toBe(200)
    expect(JSON.parse(h.list()!)).toEqual({ dids: [], sites: [GROVE], checked: [GROVE] })
  })
  it('a member who was one and is no more may not: it is read when it is asked', async () => { const h = hub('person'); await h.post('/api/leave-off/start'); writeFileSync(join(h.repo, 'data', 'members.yaml'), 'members: []\n'); expect((await h.post('/api/leave-off', { add: A })).status).toBe(403) })
  it('an agent may still read how many are on it', async () => { const h = hub('person'); await h.post('/api/leave-off/start'); await h.post('/api/leave-off', { add: A }); h.be('agent'); expect(await (await h.app.request('/api/leave-off')).json()).toEqual({ where: 'here', count: 1 }) })
  it('an agent may Build, as a person may: it sends nothing', async () => { for (const who of ['agent', 'person']) { const r = await hub(who).post('/api/walls/x/build'); expect(r.status, r.text).toBe(200) } })
})

describe('each change is written down', () => {
  it('who, when and what was done, in the order it was done; never who is on the list', async () => {
    const h = hub('person'), from = Date.now(); await h.post('/api/leave-off/start'); await h.post('/api/leave-off', { add: A }); await h.post('/api/leave-off', { add: GROVE }); h.be('unsaid'); await h.post('/api/leave-off', { remove: A }); await h.post('/api/leave-off', { checked: GROVE })
    expect(h.lines().map(({ at: _at, ...l }) => l)).toEqual([{ by: 'the-person', did: 'start', count: 0 }, { by: 'the-person', did: 'add', count: 1 }, { by: 'the-person', did: 'add', count: 2 }, { by: 'unsaid', did: 'remove', count: 1 }, { by: 'unsaid', did: 'checked', count: 1 }])
    for (const l of h.lines()) { expect(new Date(l.at as string).toISOString()).toBe(l.at); expect(Date.parse(l.at as string)).toBeGreaterThanOrEqual(from); expect(Date.parse(l.at as string)).toBeLessThanOrEqual(Date.now()) }
    expect(h.written()).not.toMatch(/did:plc|grove|@|example/)
  })
  it('beside the list, for the one who runs the Hub to read, and in no answer and no file of the repository', async () => {
    const h = hub('person'); await h.post('/api/leave-off/start'); const r = await h.post('/api/leave-off', { add: A }); expect(JSON.parse(r.text)).toEqual({ where: 'here', count: 1 }); expect(statSync(h.book).mode & 0o077).toBe(0)
    for (const p of ['/api/leave-off', '/api/walls', '/api/walls/x/draft', '/api/walls/x/preview', '/api/walls/x/needs']) expect(await (await h.app.request(p)).text(), p).not.toContain('the-person')
    expect(execFileSync('git', ['status', '--short', '--untracked-files=all'], { cwd: h.repo, encoding: 'utf8' })).not.toContain('leave-off')
  })
  it('what was refused or changed nothing is not a change', async () => {
    const h = hub('person'); await h.post('/api/leave-off/start'); await h.post('/api/leave-off', { add: A }); const was = h.written(), at = statSync(h.file).mtimeMs
    for (const b of [{ add: A }, { remove: B }, { add: 'nonsense' }, {}]) await h.post('/api/leave-off', b); await h.post('/api/leave-off/start')
    expect(h.written()).toBe(was); expect(statSync(h.file).mtimeMs).toBe(at)
  })
  it('one that can’t be written down is not made, and says no path', async () => {
    const h = hub('person'); await h.post('/api/leave-off/start'); const was = h.list(); rmSync(h.book); mkdirSync(h.book)
    const r = await h.post('/api/leave-off', { add: A }); expect(r.status).toBe(409); expect(r.text).not.toContain(h.state); expect(r.text).not.toContain('did:'); expect(h.list()).toBe(was)
  })
  it('a list that can’t be started leaves no list and is not written down as started', async () => {
    const h = hub('person'); mkdirSync(join(h.state, 'portals'), { recursive: true }); mkdirSync(h.book); expect((await h.post('/api/leave-off/start')).status).toBe(409); expect(h.list()).toBe(null)
  })
  it('one from before, with nothing written down, is gone on with', async () => {
    const h = hub('person'); mkdirSync(join(h.state, 'portals'), { recursive: true }); writeFileSync(h.file, JSON.stringify({ dids: [A], sites: [], checked: [] })); expect((await h.post('/api/leave-off', { remove: A })).status).toBe(200); expect(h.lines()).toMatchObject([{ by: 'the-person', did: 'remove', count: 0 }])
  })
})
