import { fork } from 'node:child_process'
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import type { AgentRows } from '../../server/agents/rows.ts'
import { ANA, cleanHouses, connect, connectionsOf, http, later, MADE, parts, pkce, redeem, refresh, signedIn, startHouse, toConsent, type Answer, type House } from './house.ts'

// Single use (0.7.10): a code and a refresh token work once, whoever asks and however close together. A code used twice ends
// its connection; a refresh token sent again gets the one successor it has, for a minute (lost-answer.test.ts), and after
// that ends it. From the trial's fourth script.
const ends: (() => void)[] = []
afterEach(async () => { for (const f of ends.splice(0)) f(); await cleanHouses() })
const all = <T>(n: number, f: (i: number) => Promise<T>) => Promise.all(Array.from({ length: n }, (_, i) => f(i)))
const won = (rs: Answer[]) => rs.filter(r => r.status === 200)
const others = (rs: Answer[]) => rs.filter(r => r.status !== 200).map(r => r.json?.error)
const rowsOf = (h: House) => h.running.privateStore!.agentRows()
const why = async (h: House) => ((await rowsOf(h)) as unknown as { db: { prepare(s: string): { all(): { why: string }[] } } }).db.prepare('SELECT DISTINCT why FROM agent_connections WHERE ended IS NOT NULL').all().map(r => r.why)

/** Holds every read of `model` until `width` of them have read it unused: the worst order, every time. */
function together(rows: AgentRows, model: string, width: number) {
  const find = rows.find.bind(rows); let n = 0, open!: () => void
  const gate = new Promise<void>(r => { open = r }); const timer = setTimeout(open, 3000)
  rows.find = async (m, v) => { const r = await find(m, v); if (m === model) { if (++n >= width) open(); await gate } return r }
  return () => { clearTimeout(timer); open(); rows.find = find; return n }
}

describe('at the same moment', () => {
  it.each([2, 5, 25])('%i requests with one code, all having read it unused: at most one is answered, and the connection is over', async width => {
    const h = await startHouse(), rows = await rowsOf(h), c = await connect(await h.browser()), release = together(rows, 'AuthorizationCode', width)
    const rs = await all(width, () => redeem(h, c)); expect(release()).toBeGreaterThanOrEqual(width)
    expect(won(rs).length).toBeLessThanOrEqual(1); expect(new Set(others(rs))).toEqual(new Set(['invalid_grant'])); expect(await connectionsOf(h)).toEqual([])
    for (const r of won(rs)) expect((await refresh(h, r.json.refresh_token)).json.error).toBe('invalid_grant')
    expect(await why(h)).toEqual(['a code was used twice'])
  })
  it.each([2, 5, 25])('%i requests with one refresh token, all having read it unused: one successor, and the connection goes on', async width => {
    const h = await startHouse(), rows = await rowsOf(h), { tokens } = await signedIn(h), release = together(rows, 'RefreshToken', width)
    const rs = await all(width, () => refresh(h, tokens.refresh_token)); expect(release()).toBeGreaterThanOrEqual(width)
    expect(won(rs)).toHaveLength(width); expect(new Set(rs.map(r => r.json.refresh_token)).size).toBe(1); expect(await connectionsOf(h)).toHaveLength(1)
    expect((await refresh(h, rs[0]!.json.refresh_token)).status).toBe(200)
  })
  it('40 rounds with nothing holding them: never two answered with one code, never two successors to one refresh token', async () => {
    const h = await startHouse(), b = await h.browser()
    for (let i = 0; i < 40; i++) {
      const c = await connect(b), n = 2 + i % 5
      const t = i % 2 ? '' : (await redeem(h, c)).json.refresh_token as string
      const rs = await all(n, () => t ? refresh(h, t) : redeem(h, c)), next = new Set(won(rs).map(r => r.json.refresh_token as string))
      if (t) { expect([won(rs).length, next.size]).toEqual([n, 1]); later(61); await refresh(h, t) } else expect(won(rs).length).toBeLessThanOrEqual(1)
      expect(await connectionsOf(h)).toEqual([]); for (const r of next) expect((await refresh(h, r)).status).toBe(400)
    }
  })
  it('two server processes on one store: one keeps nothing for the other, so a token used at both ends the connection, and never two successors', async () => {
    const h = await startHouse(), b = await h.browser()
    const d = mkdtempSync(join(tmpdir(), 'ag-two-')); ends.push(() => rmSync(d, { recursive: true, force: true })); cpSync(h.repo, d, { recursive: true })
    const child = fork(fileURLToPath(new URL('./second-house.mts', import.meta.url)), [d], { execArgv: ['--import', 'tsx'], env: { ...process.env, ...h.env }, stdio: ['ignore', 'ignore', 'inherit', 'ipc'] })
    ends.push(() => { child.disconnect() })
    const port = await new Promise<number>((ok, bad) => { child.once('message', m => ok(m as number)); child.once('exit', code => bad(new Error(`it stopped: ${code}`))) })
    const second = { call: (m: string, p: string, o?: object) => http(port, m, p, o) }; const winners = new Set<string>()
    for (let i = 0; i < 24 || (winners.size < 2 && i < 160); i++) {
      const c = await connect(b), t = i % 2 ? '' : (await redeem(h, c)).json.refresh_token as string
      const rs = await all(4, async j => { const at = (i + j) % 2 ? second : h; if ((at === h) === (i % 4 < 2)) await new Promise(ok => { setTimeout(ok, i % 5 * 4) }); const r = await (t ? refresh(at, t) : redeem(at, c)); if (r.status === 200) winners.add(at === h ? 'first' : 'second'); return r })
      expect(new Set(won(rs).map(r => r.json.refresh_token)).size).toBeLessThanOrEqual(1); if (!t) expect(won(rs).length).toBeLessThanOrEqual(1); expect(await connectionsOf(h)).toEqual([])
    }
    expect(winners.size).toBe(2) // they did meet: each won some
  })
  it.each(['End', 'a Roles load without the person'])('%s, after the old refresh token is spent and before the new one is kept: no token goes out', async what => {
    const h = await startHouse(), { b: _b, tokens } = await signedIn(h), rows = await rowsOf(h), spend = rows.spend.bind(rows)
    rows.spend = async (...x) => { const r = await spend(...x); if (what === 'End') await rows.endConnection(parts(tokens.access_token).claims.sub, 'by the person', ANA.id); else await h.load(); return r }
    const r = await refresh(h, tokens.refresh_token); expect(r.json).toMatchObject({ error: 'invalid_grant' }); expect(r.json).not.toHaveProperty('access_token')
  })
  it('one yes whose way back is asked for five times at once opens one connection at most', async () => {
    const h = await startHouse(), b = await h.browser(), k = pkce(), s = await toConsent(b, { ...MADE, code_challenge: k.challenge })
    const posted = await b.go('POST', s.at!, { form: { ticket: s.ticket, answer: 'yes' } }), cookie = [...b.jar].map(([n, c]) => `${n.split(' ')[0]}=${c.value}`).join('; ')
    const codes = (await all(5, () => h.call('GET', posted.headers.location!, { headers: { cookie } }))).map(r => new URL(r.headers.location ?? '/', 'https://x.example.com').searchParams.get('code')).filter(c => c !== null)
    for (const code of codes) await redeem(h, { code, k }); expect((await connectionsOf(h)).length).toBeLessThanOrEqual(1)
  })
})

describe('one after the other', () => {
  it('a refresh token used again ends its connection and every token after it, and no other connection', async () => {
    const h = await startHouse(), { b, tokens } = await signedIn(h), other = (await redeem(h, await connect(b))).json
    const second = (await refresh(h, tokens.refresh_token)).json, third = (await refresh(h, second.refresh_token)).json
    expect(third.access_token).toBeTruthy()
    expect((await refresh(h, tokens.refresh_token)).json.error).toBe('invalid_grant')
    expect((await refresh(h, third.refresh_token)).json.error).toBe('invalid_grant')
    expect((await refresh(h, other.refresh_token)).status).toBe(200)
  })
  it('a code used again ends what it opened, after its minute too; unused, it is dead after its minute', async () => {
    const h = await startHouse(), b = await h.browser()
    const c = await connect(b), t = (await redeem(h, c)).json; await redeem(h, c); expect((await refresh(h, t.refresh_token)).json.error).toBe('invalid_grant')
    const c2 = await connect(b), t2 = (await redeem(h, c2)).json, unused = await connect(b)
    later(62); expect((await redeem(h, unused)).json.error).toBe('invalid_grant')
    expect(await connectionsOf(h)).toHaveLength(1); expect((await redeem(h, c2)).json.error).toBe('invalid_grant')
    expect(await connectionsOf(h)).toEqual([]); expect((await refresh(h, t2.refresh_token)).json.error).toBe('invalid_grant')
  })
  it('a code is bound to its agent, return address, verifier and resource; a wrong try does not spend it', async () => {
    const h = await startHouse(), b = await h.browser(), c = await connect(b)
    const wrong: [string, Promise<Answer>][] = [
      ['another agent', redeem(h, c, { ...MADE, client_id: 'other-agent' })], ['another return address', redeem(h, c, { ...MADE, redirect_uri: 'http://localhost:1/callback' })], ['another verifier', redeem(h, { ...c, k: pkce() })],
      ['no verifier', h.call('POST', '/agents/token', { form: { grant_type: 'authorization_code', code: c.code, ...MADE } })],
    ]
    for (const [what, r] of wrong) expect([what, (await r).json.error]).toEqual([what, 'invalid_grant'])
    expect((await redeem(h, c)).status).toBe(200)
    // Its own agent, right in everything but the resource: nothing is given, and it starts again.
    const c2 = await connect(b), r = await h.call('POST', '/agents/token', { form: { grant_type: 'authorization_code', code: c2.code, code_verifier: c2.k.verifier, ...MADE, resource: 'https://notes.example.org/mcp' } })
    expect(r.json).toMatchObject({ error: 'invalid_target' }); expect(r.json).not.toHaveProperty('access_token')
    const t = (await redeem(h, await connect(b))).json
    expect((await refresh(h, t.refresh_token, 'other-agent')).json.error).toBe('invalid_grant')
    expect((await refresh(h, t.refresh_token, MADE.client_id, { resource: 'https://notes.example.org/mcp' })).json.error).toBe('invalid_target')
  })
  it('an agent may end its own connection, and no other agent\'s', async () => {
    const h = await startHouse(), { tokens } = await signedIn(h)
    await h.call('POST', '/agents/revoke', { form: { token: tokens.refresh_token, client_id: 'other-agent' } }); expect(await connectionsOf(h)).toHaveLength(1)
    expect((await h.call('POST', '/agents/revoke', { form: { token: tokens.refresh_token, client_id: MADE.client_id } })).status).toBe(200)
    expect(await connectionsOf(h)).toEqual([]); expect((await refresh(h, tokens.refresh_token)).json.error).toBe('invalid_grant')
  })
  it('no code, token or cookie of it is in the store\'s file', async () => {
    const h = await startHouse(), { b, c, tokens } = await signedIn(h), open = await connect(b)
    const secrets = [c.code, open.code, tokens.refresh_token, tokens.access_token, ...b.seen].filter(x => x.length > 20), file = h.running.privateStore!.file
    const raw = ['', '-wal'].filter(x => existsSync(file + x)).map(x => readFileSync(file + x).toString('latin1')).join('')
    expect(secrets.length).toBeGreaterThan(6); expect(raw).toContain(parts(tokens.access_token).claims.sub)
    for (const s of secrets) for (const v of [s, s.split('.').at(-1)!]) expect(raw.includes(v)).toBe(false)
  })
})
