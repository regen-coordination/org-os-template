import { DatabaseSync } from 'node:sqlite'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { STORE_FILE } from '../../server/private/paths.ts'
import { LONGEST_CONNECTION_S, UNUSED_CONNECTION_S, type AgentRows, type ClientWay } from '../../server/agents/rows.ts'
import { ANA, cleanHouses, connect, connectionsOf, later, pkce, redeem, refresh, startHouse, toConsent, type House } from './house.ts'

// An agent the house has forgotten, or is about to, and that comes back (0.7.10, Ruling 13). A day after its last connection
// ended nothing is kept of it, whether or not anybody used the house meanwhile.
afterEach(cleanHouses)
const DAY = 86_400, ID = 'https://agent.example.com/agent.json', U = 'https://agent.example.com/cb', AGAIN = 'Remove this house&#39;s sign-in in your agent, then add it again.'
const rowsOf = (h: House) => h.running.privateStore!.agentRows()
const plain = (html: string) => html.replaceAll('&#x27;', '\'').replaceAll('&#39;', '\'')
/** An agent of each open way, let in and then ended by the person. */
async function ended(way: ClientWay, after = 0) {
  const reads: string[] = [], text = JSON.stringify({ client_id: ID, client_name: 'An agent', redirect_uris: [U] })
  const h = await startHouse({ options: { agents: { net: { lookup: async () => ['93.184.216.34'], fetch: async (url: string) => { reads.push(url); return { ok: true, status: 200, headers: { get: () => null }, text: async () => text, json: async () => JSON.parse(text) as unknown } } } } } })
  const id = way === 'document' ? ID : (await h.call('POST', '/agents/register', { json: { client_name: 'An agent', redirect_uris: [U] } })).json.client_id as string
  const q = { client_id: id, redirect_uri: U }, b = await h.browser(), t = (await redeem(h, await connect(b, q), q)).json as { refresh_token: string }
  later(after); const [c] = await connectionsOf(h); await (await rowsOf(h)).endConnection(c!.id, 'by the person', ANA.id)
  return { h, q, t, reads, again: async () => { const b = await h.browser(), s = await toConsent(b, { ...q, code_challenge: pkce().challenge }); return { b, s } } }
}

describe('an agent that comes back after its last connection ended', () => {
  it('a day and a minute later, described by a document: it is read again, and works at the first try', async () => {
    const e = await ended('document'); later(DAY + 60); expect(e.reads).toHaveLength(1)
    const c = await connect(await e.h.browser(), e.q); expect(c.code).not.toBe(''); expect((await redeem(e.h, c, e.q)).status).toBe(200); expect(e.reads).toHaveLength(2)
  })
  it('the same when the document was read again in between, for a sign-in nobody answered', async () => {
    const e = await ended('document', 23 * 3600); later(2 * 3600); expect((await e.again()).s.at).not.toBeNull(); expect(e.reads).toHaveLength(2); later(22 * 3600 + 60)
    const c = await connect(await e.h.browser(), e.q); expect(c.code).not.toBe(''); expect((await redeem(e.h, c, e.q)).status).toBe(200); expect(e.reads).toHaveLength(3)
  })
  it('a day and a minute later, registered: the right page at once, which says what to do', async () => {
    const e = await ended('registration'); later(DAY + 60)
    for (let i = 0; i < 2; i++) { const { s } = await e.again(); expect([s.at, s.first.status, s.first.headers.location]).toEqual([null, 400, undefined]); expect(plain(s.first.text)).toContain('This house does not know the agent that sent you here.'); expect(plain(s.first.text)).toContain(plain(AGAIN)) }
  })
  it.each(['document', 'registration'] as const)('a day and a minute later, its old refresh token first (%s): 401 invalid_client', async way => {
    const e = await ended(way); later(DAY + 60); const r = await refresh(e.h, e.t.refresh_token, e.q.client_id); expect([r.status, r.json.error]).toEqual([401, 'invalid_client'])
  })
  it.each(['document', 'registration'] as const)('inside the day it is known, and works (%s)', async way => {
    const e = await ended(way); later(DAY - 60); const c = await connect(await e.h.browser(), e.q); expect((await redeem(e.h, c, e.q)).status).toBe(200)
  })
  it('what is answered of an agent is what the next sweep does, whatever its connections are', async () => {
    const h = await startHouse(), rows = await rowsOf(h), sql = (rows as unknown as { db: DatabaseSync }).db, now = () => Math.floor(Date.now() / 1000), t = now(), old = t - 400 * DAY
    const D = [0, 60, DAY - 60, DAY + 60, UNUSED_CONNECTION_S + 60, UNUSED_CONNECTION_S + DAY + 60, LONGEST_CONNECTION_S + 60]; const ids: string[] = []
    const agent = (id: string, created: number, used: number | null) => { ids.push(id); sql.prepare("INSERT INTO agent_clients (id, way, payload, created, read_at, used) VALUES (?, 'registration', '{}', ?, ?, ?)").run(id, created, created, used) }
    const connection = (client: string, created: number, last: number | null, over: number | null) => sql.prepare("INSERT INTO agent_connections (id, person, client, name, host, resource, created, last_used, ended) VALUES (?, ?, ?, '', '', '', ?, ?, ?)").run(`conn_${ids.length}_${created}_${last}_${over}`, ANA.id, client, created, last, over)
    for (const d of D) for (const used of [null, t - d]) agent(`alone-${d}-${used}`, t - d, used)
    for (const made of D) for (const last of [null, ...D]) for (const over of [null, ...D]) { const id = `one-${made}-${last}-${over}`; agent(id, old, old); connection(id, t - made, last === null ? null : t - last, over === null ? null : t - over) }
    agent('two', old, old); connection('two', old, old, t - 5 * DAY); connection('two', t - 9 * DAY, t - 60, null)
    const said = ids.filter(id => rows.client(id) !== null); await (rows as unknown as { tx(f: () => void): Promise<void> }).tx(() => (rows as unknown as { sweep(t: number): void }).sweep(now()))
    const left = new Set((sql.prepare('SELECT id FROM agent_clients').all() as { id: string }[]).map(r => r.id)); expect(said).toEqual(ids.filter(id => left.has(id))); expect(said.length).toBeGreaterThan(10); expect(ids.length - said.length).toBeGreaterThan(10); expect(said).toContain('two')
  })
})

describe('a store made before renewals in a row were counted', () => {
  it('has the index that finds an agent\'s connections, new or from before it', async () => {
    const h = await startHouse(), file = join(h.env.ORG_OS_PRIVATE_DIR!, STORE_FILE), has = () => { const db = new DatabaseSync(file); try { return db.prepare("SELECT name FROM pragma_index_list('agent_connections')").all().map(r => (db.prepare('SELECT group_concat(name) AS c FROM pragma_index_info(?)').get(r.name as string) as { c: string }).c).includes('client') } finally { db.close() } }
    expect(has()).toBe(true)
    await h.stopped(async () => { const db = new DatabaseSync(file); try { db.exec('DROP INDEX agent_connections_client') } finally { db.close() }; expect(has()).toBe(false) })
    expect(has()).toBe(true)
  })
  it('is given the count when the house starts: a renewal and a lost answer work, and the fourth in a row ends it', async () => {
    const h = await startHouse()
    await h.stopped(async () => {
      const db = new DatabaseSync(join(h.env.ORG_OS_PRIVATE_DIR!, STORE_FILE))
      try { db.exec('ALTER TABLE agent_items DROP COLUMN repeats'); expect(db.prepare('PRAGMA table_info(agent_items)').all().map(c => c.name)).not.toContain('repeats') } finally { db.close() }
    })
    const b = await h.browser(); let t = (await redeem(h, await connect(b))).json.refresh_token as string
    for (let i = 0; i < 4; i++) { const next = (await refresh(h, t)).json.refresh_token as string; expect(next).toBeTruthy(); const r = await refresh(h, t); expect([i, r.status]).toEqual([i, i < 3 ? 200 : 400]); t = next }
    expect(await connectionsOf(h)).toEqual([])
  })
})
