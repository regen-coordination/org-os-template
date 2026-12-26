import { DatabaseSync } from 'node:sqlite'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { main } from '../../scripts/house-agents.ts'
import { AgentRows, LONGEST_CONNECTION_S } from '../../server/agents/rows.ts'
import { ANA, BEN, CAI, cleanHouses, connectionsOf, later, LIBRARY, MADE, NOTES, parts, refresh, signedIn, startHouse, type Answer, type House } from './house.ts'

// The lost answer (0.7.10, Ruling 7): the house renewed and its answer never arrived, so the agent sends the token it just
// spent again. For 60 seconds it gets the same successor, and never another; otherwise the connection ends.
afterEach(cleanHouses)
const rowsOf = (h: House) => h.running.privateStore!.agentRows()
type Inside = { db: { prepare(s: string): { all(...a: unknown[]): Record<string, unknown>[] } }; kept: Map<string, unknown> }
const sql = async (h: House) => (await rowsOf(h) as unknown as { db: DatabaseSync }).db
const inside = async (h: House) => (await rowsOf(h)) as unknown as Inside
const why = async (h: House) => (await inside(h)).db.prepare('SELECT why FROM agent_connections WHERE ended IS NOT NULL').all().map(r => r.why)
const unused = async (h: House) => (await inside(h)).db.prepare("SELECT id FROM agent_items WHERE model = 'RefreshToken' AND consumed IS NULL").all().length
const TWICE = 'a refresh token was used twice'
/** Signed in, renewed once, and the answer to that lost: `old` is what the agent still has. */
async function lost(h: House) { const { b, tokens } = await signedIn(h), old = tokens.refresh_token, next = (await refresh(h, old)).json; return { b, old, next: next as { access_token: string; refresh_token: string }, id: parts(next.access_token).claims.sub as string } }
const over = async (h: House, r: Answer, next: string) => {
  expect(r.json).toMatchObject({ error: 'invalid_grant' }); expect(r.json).not.toHaveProperty('access_token'); expect(r.json).not.toHaveProperty('refresh_token')
  expect((await refresh(h, next)).json.error).toBe('invalid_grant'); expect(await connectionsOf(h)).toEqual([])
}

describe('within the minute', () => {
  it('the token just spent gets the same successor, however often, and a new access token with the Roles of that moment', async () => {
    const h = await startHouse(), { old, next } = await lost(h)
    await h.load({ ...ANA, roles: ['node-lead'], nodes: ['south'] }, BEN, CAI)
    for (let i = 0; i < 3; i++) {
      const r = await refresh(h, old); expect([r.status, r.json.refresh_token]).toEqual([200, next.refresh_token])
      expect(parts(r.json.access_token).claims).toMatchObject({ aud: LIBRARY, client_id: MADE.client_id, house: { roles: ['node-lead'], nodes: ['south'] } })
      expect(r.json.expires_in).toBe(900)
    }
    expect(await unused(h)).toBe(1); expect(await connectionsOf(h)).toHaveLength(1)
    const after = await refresh(h, next.refresh_token); expect(after.status).toBe(200); expect(after.json.refresh_token).not.toBe(next.refresh_token)
  })
  it('the resource may be named again', async () => {
    const h = await startHouse(), { old, next } = await lost(h)
    expect((await refresh(h, old, MADE.client_id, { resource: LIBRARY })).json.refresh_token).toBe(next.refresh_token)
  })
  it.each([2, 25])('%i repeats at once: one successor, the same for all', async n => {
    const h = await startHouse(), { old, next } = await lost(h)
    const rs = await Promise.all(Array.from({ length: n }, () => refresh(h, old)))
    expect(new Set(rs.map(r => r.json.refresh_token))).toEqual(new Set([next.refresh_token])); expect(await unused(h)).toBe(1); expect(await connectionsOf(h)).toHaveLength(1)
  })
  it('a repeat that arrives while the first is still being answered waits for it, and gets the same', async () => {
    const h = await startHouse(), { tokens } = await signedIn(h), rows = await rowsOf(h), put = rows.put.bind(rows); let go!: () => void, reached!: () => void
    const gate = new Promise<void>(r => { go = r }), there = new Promise<void>(r => { reached = r })
    rows.put = async (m, ...a) => { if (m === 'RefreshToken') { reached(); await gate } return put(m, ...a) }
    const first = refresh(h, tokens.refresh_token); await there
    const second = refresh(h, tokens.refresh_token); await new Promise(r => setTimeout(r, 150)); go()
    const [a, b] = await Promise.all([first, second]); expect([a.status, b.status]).toEqual([200, 200]); expect(b.json.refresh_token).toBe(a.json.refresh_token); expect(await unused(h)).toBe(1)
  })
  it('the first failed before it kept a successor: there is none to give, and the connection ends', async () => {
    const h = await startHouse(), { tokens } = await signedIn(h), rows = await rowsOf(h), put = rows.put.bind(rows)
    rows.put = async (m, ...a) => { if (m === 'RefreshToken') throw new Error('the disk is full'); return put(m, ...a) }
    expect((await refresh(h, tokens.refresh_token)).status).toBe(500); rows.put = put
    expect((await refresh(h, tokens.refresh_token)).json.error).toBe('invalid_grant'); expect(await why(h)).toEqual([TWICE]); expect((await inside(h)).kept.size).toBe(0)
  })
  it('two had read it unused, and the one that spent it kept no successor: the other ends the connection', async () => {
    const h = await startHouse(), { tokens } = await signedIn(h), rows = await rowsOf(h), find = rows.find.bind(rows); let n = 0, open!: () => void
    const both = new Promise<void>(r => { open = r })
    rows.find = async (...x) => { const r = await find(...x); if (x[0] === 'RefreshToken') { if (++n === 2) open(); await both } return r }
    rows.put = async () => { throw new Error('the disk is full') }
    const rs = await Promise.all([refresh(h, tokens.refresh_token), refresh(h, tokens.refresh_token)])
    expect(rs.map(r => r.status).sort()).toEqual([400, 500]); expect(await why(h)).toEqual([TWICE])
  })
  it('spending it failed at the last step: nothing is spent, nobody is left waiting, and it works a moment later', async () => {
    const h = await startHouse(), { tokens } = await signedIn(h), db = (await inside(h)).db as unknown as { exec(s: string): void }, exec = db.exec.bind(db); let broken = 0
    db.exec = s => { if (s === 'COMMIT' && broken === 1) { broken = 2; throw new Error('the disk is full') } exec(s) }
    broken = 1; const first = refresh(h, tokens.refresh_token), second = refresh(h, tokens.refresh_token)
    const rs = await Promise.all([first, second]); expect(rs.map(r => r.status).sort()).toEqual([200, 500]); expect(await unused(h)).toBe(1)
  }, 10_000)
})

describe('otherwise the connection ends', () => {
  it('60 seconds after the renewal it is still given; 61 seconds after, not, and a repeat in between did not make it longer', async () => {
    const h = await startHouse(), a = await lost(h); later(59.5); expect((await refresh(h, a.old)).json.refresh_token).toBe(a.next.refresh_token)
    later(1.6); await over(h, await refresh(h, a.old), a.next.refresh_token); expect(await why(h)).toEqual([TWICE])
  })
  // The look at the store by itself: a later check would also refuse an ended connection, so only this shows that it is made.
  it.each([
    ['ended by the command, in the file alone', async (h: House) => { expect(await main(['end', '--all'], { repo: h.repo, env: h.env, out: () => {}, err: () => {} })).toBe(0) }],
    ['ended, its tokens still in the file', async (h: House) => { (await sql(h)).exec('UPDATE agent_connections SET ended = 1') }],
    ['a year old', async (h: House) => { (await sql(h)).exec(`UPDATE agent_connections SET created = created - ${LONGEST_CONNECTION_S}`) }],
    ['its person not on the records', async (h: House) => { (await sql(h)).exec('DELETE FROM roles') }],
  ] as const)('what is kept in memory is not given without a look at the store: %s', async (_what, end) => {
    const h = await startHouse(), a = await lost(h), rows = (await rowsOf(h)) as unknown as { kept: Map<string, unknown>; successor(v: string, same: () => boolean): Promise<{ next: string } | null> }, ask = async () => (await rows.successor(a.old, () => true))?.next
    expect(await ask()).toBe(a.next.refresh_token); await end(h); expect(rows.kept.size).toBe(1); expect(await ask()).toBeUndefined()
    const r = await refresh(h, a.old); expect([r.status, r.json.error]).toEqual([400, 'invalid_grant']); expect(r.json).not.toHaveProperty('access_token')
  })
  it('the clock was set back: not given', async () => { const h = await startHouse(), a = await lost(h); later(-30); await over(h, await refresh(h, a.old), a.next.refresh_token) })
  it('after the successor was used: not given, and what came after it ends too', async () => {
    const h = await startHouse(), a = await lost(h), third = (await refresh(h, a.next.refresh_token)).json
    await over(h, await refresh(h, a.old), third.refresh_token); expect(await why(h)).toEqual([TWICE])
  })
  it.each([['from another agent', 'other-agent', {}], ['for another resource', MADE.client_id, { resource: NOTES }], ['for an address that is no resource here', MADE.client_id, { resource: 'https://nowhere.example.com/' }]])('%s', async (_what, client, more) => {
    const h = await startHouse(), a = await lost(h); await over(h, await refresh(h, a.old, client, more), a.next.refresh_token); expect(await why(h)).toEqual([TWICE])
  })
  it('for two resources in one request', async () => {
    const h = await startHouse(), a = await lost(h), q = new URLSearchParams({ grant_type: 'refresh_token', refresh_token: a.old, client_id: MADE.client_id }); q.append('resource', LIBRARY); q.append('resource', NOTES)
    const r = await h.call('POST', '/agents/token', { body: q.toString(), headers: { 'content-type': 'application/x-www-form-urlencoded' } }); expect(r.json).not.toHaveProperty('access_token'); expect(r.json).not.toHaveProperty('refresh_token')
  })
  it.each(['used the successor', 'ended the connection'])('another process on the same store %s: nothing is given', async what => {
    const h = await startHouse(), a = await lost(h), db = new DatabaseSync(h.running.privateStore!.file); db.exec('PRAGMA busy_timeout = 5000')
    try {
      const there = await AgentRows.open(db, db, async f => f())
      if (what === 'used the successor') await there.consume('RefreshToken', a.next.refresh_token); else await there.endConnection(a.id, 'by the person', ANA.id)
    } finally { db.close() }
    expect((await inside(h)).kept.size).toBe(1); await over(h, await refresh(h, a.old), a.next.refresh_token)
  })
  it('after a restart: kept in memory only', async () => { const h = await startHouse(), a = await lost(h); await h.restart(); await over(h, await refresh(h, a.old), a.next.refresh_token); expect(await why(h)).toEqual([TWICE]) })
  it('the spent token at another address (revoke) gets nothing', async () => {
    const h = await startHouse(), a = await lost(h); await h.call('POST', '/agents/revoke', { form: { token: a.old, client_id: MADE.client_id } })
    expect(await connectionsOf(h)).toEqual([]); expect(await why(h)).toEqual([TWICE]); expect((await refresh(h, a.old)).json.error).toBe('invalid_grant')
  })
  it.each(['End', 'a Roles load without the person'])('after %s: nothing is given, and what was kept is dropped at once', async what => {
    const h = await startHouse(), a = await lost(h); expect((await inside(h)).kept.size).toBe(1)
    if (what === 'End') expect((await a.b.go('DELETE', `/api/session/agents/${a.id}`, { headers: { origin: 'https://hub.example.org' } })).status).toBe(204); else await h.load(BEN, CAI)
    expect((await inside(h)).kept.size).toBe(0); await over(h, await refresh(h, a.old), a.next.refresh_token); expect(await why(h)).not.toContain(TWICE)
  })
  it.each(['End', 'a Roles load without the person'])('%s while the repeat is being answered: no token goes out', async what => {
    const h = await startHouse(), a = await lost(h), rows = await rowsOf(h) as AgentRows, spend = rows.spend.bind(rows)
    rows.spend = async (...x) => { const r = await spend(...x); if (what === 'End') await rows.endConnection(a.id, 'by the person', ANA.id); else await h.load(BEN); return r }
    const r = await refresh(h, a.old); expect(r.status).toBe(400); expect(r.json.error).toBe('invalid_grant'); for (const k of ['access_token', 'refresh_token']) expect(r.json).not.toHaveProperty(k)
  })
})

describe('renewals in a row that needed a repeat (Ruling 9)', () => {
  /** A renewal by the agent, then a repeat of the same token `apart` seconds later: what the repeat got. */
  const twice = async (h: House, token: string, apart = 30) => { later(870); const a = await refresh(h, token); later(apart); const b = await refresh(h, token); return { a, b, next: a.json.refresh_token as string } }
  it('three are answered; at the fourth in a row the connection ends, within the hour, whoever comes first', async () => {
    const h = await startHouse(); let { tokens: { refresh_token: t } } = await signedIn(h); const t0 = Date.now()
    for (let i = 0; i < 3; i++) { const r = await twice(h, t); expect([i, r.b.status, r.b.json.refresh_token]).toEqual([i, 200, r.next]); t = r.next }
    const r = await twice(h, t); expect(r.a.status).toBe(200); await over(h, r.b, r.next); expect(await why(h)).toEqual([TWICE]); expect(Date.now() - t0).toBeLessThan(3_605_000)
  })
  it('several repeats of one renewal count once', async () => {
    const h = await startHouse(), { old, next } = await lost(h); for (let i = 0; i < 8; i++) expect((await refresh(h, old)).status).toBe(200)
    expect((await twice(h, next.refresh_token)).b.status).toBe(200)
  })
  it('a renewal that needed none sets the count back to nothing: an agent on a line that drops answers now and then goes on', async () => {
    const h = await startHouse(); let { tokens: { refresh_token: t } } = await signedIn(h)
    for (let i = 0; i < 6; i++) { for (let k = 0; k < 3; k++) { const r = await twice(h, t); expect(r.b.status).toBe(200); t = r.next } later(870); t = (await refresh(h, t)).json.refresh_token; expect(t).toBeTruthy() }
    expect(await connectionsOf(h)).toHaveLength(1)
  })
  it('the count is in the store: a restart between renewals does not begin it again', async () => {
    const h = await startHouse(); let { tokens: { refresh_token: t } } = await signedIn(h)
    for (let i = 0; i < 3; i++) { t = (await twice(h, t)).next; await h.restart() }
    const r = await twice(h, t); await over(h, r.b, r.next)
  })
  it('a repeat that is refused for another reason is not counted', async () => {
    const h = await startHouse(); let { tokens: { refresh_token: t } } = await signedIn(h)
    for (let i = 0; i < 4; i++) { later(870); const next = (await refresh(h, t)).json.refresh_token; expect((await refresh(h, t, MADE.client_id, { scope: 'x' })).json.error).toBe('invalid_scope'); t = next }
    expect((await twice(h, t)).b.status).toBe(200)
  })
})

describe('what is kept, and said', () => {
  it('the successor is forgotten when it is used, and when its minute is over', async () => {
    const timed = vi.spyOn(globalThis, 'setTimeout'), h = await startHouse(), a = await lost(h), { kept } = await inside(h), minutes = () => timed.mock.calls.filter(c => c[1] === 60_000)
    expect([kept.size, minutes().length]).toEqual([1, 1])
    await refresh(h, a.next.refresh_token); expect([kept.size, minutes().length]).toEqual([1, 2]) // its own successor's, not it
    for (const [f] of minutes()) (f as () => void)(); expect(kept.size).toBe(0)
  })
  it('the log names the connection at each hand-out again and at each ending by reuse, and no token', async () => {
    const h = await startHouse(), a = await lost(h), said = () => vi.mocked(console.error).mock.calls.map(c => String(c[0])).filter(l => l.includes(a.id))
    await refresh(h, a.old); await refresh(h, a.old); expect(said()).toHaveLength(2); expect(said()[0]).toMatch(/given again/)
    await refresh(h, a.next.refresh_token); await refresh(h, a.old); expect(said()).toHaveLength(3); expect(said()[2]).toMatch(/ended.*used twice/)
    for (const l of vi.mocked(console.error).mock.calls.flat().map(String)) for (const t of [a.old, a.next.refresh_token]) expect(l).not.toContain(t)
  })
  it('what it costs: a repeat by someone else shares the successor; its second use ends the connection, unless that too is within its own minute', async () => {
    const h = await startHouse(), a = await lost(h), thief = (await refresh(h, a.old)).json; expect(thief.refresh_token).toBe(a.next.refresh_token)
    const agent = (await refresh(h, a.next.refresh_token)).json // the agent's own next renewal
    expect((await refresh(h, thief.refresh_token)).json.refresh_token).toBe(agent.refresh_token)
    later(61); await over(h, await refresh(h, thief.refresh_token), agent.refresh_token)
  })
})
