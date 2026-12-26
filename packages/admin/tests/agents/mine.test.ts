import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { AGENTS_YAML, ANA, BEN, CAI, cleanHouses, connect, connectionsOf, HUB, later, LIBRARY, MADE, NOTES, parts, pkce, redeem, refresh, signedIn, startHouse, toConsent } from './house.ts'
import { DatabaseSync } from 'node:sqlite'
import { main as houseBackup } from '../../scripts/house-backup.ts'
import { backup, createKey } from '../../server/private/backup.ts'

// A person's own list of the agents they let in, and End (0.7.10, Ruling 4), on a hosted house whose instance is read-only.
afterEach(cleanHouses)
const dirs: string[] = []
afterEach(() => { for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }) })
const LIST = '/api/session/agents'
const del = (b: { go: (m: string, u: string, o?: object) => Promise<{ status: number; text: string }> }, id: string, headers = { origin: HUB }) => b.go('DELETE', `${LIST}/${encodeURIComponent(id)}`, { headers })

describe('the person\'s own list', () => {
  it('says each agent as the consent page does, and nothing that opens anything', async () => {
    const h = await startHouse(); const { b, tokens } = await signedIn(h)
    await redeem(h, await connect(b, { client_id: 'other-agent', redirect_uri: 'https://other.example.com/cb', resource: NOTES }), { client_id: 'other-agent', redirect_uri: 'https://other.example.com/cb' })
    later(3 * 3600); await refresh(h, tokens.refresh_token)
    const r = await b.go('GET', LIST); expect(r.status).toBe(200); expect(r.headers['cache-control']).toBe('no-store')
    const [first, second] = r.json.agents
    expect(r.json.agents).toHaveLength(2)
    expect(first).toEqual({ id: parts(tokens.access_token).claims.sub, name: 'Example agent', host: 'agent.example.com', resource: 'The library', since: expect.stringMatching(/^\d{4}-.*Z$/), lastUsed: expect.stringMatching(/Z$/), ends: new Date(Date.parse(first.since) + 365 * 86_400_000).toISOString() })
    expect(Date.parse(first.lastUsed) - Date.parse(first.since)).toBeGreaterThanOrEqual(3 * 3600_000 - 2000)
    expect(second).toMatchObject({ name: 'Other agent', host: 'other.example.com', resource: 'The notes' })
    for (const secret of [tokens.refresh_token, tokens.access_token, MADE.client_id, ANA.id]) expect(r.text).not.toContain(secret)
  })
  it('End stops the next refresh at once, for a person with no Role too', async () => {
    const h = await startHouse()
    for (const person of [ANA, CAI]) {
      const { b, tokens } = await signedIn(h, person), id = (await b.go('GET', LIST)).json.agents[0].id
      expect((await del(b, id)).status).toBe(204)
      expect((await refresh(h, tokens.refresh_token)).json.error).toBe('invalid_grant')
      expect((await b.go('GET', LIST)).json.agents).toEqual([])
      expect((await del(b, id)).status).toBe(404)
    }
  })
  it('is each person\'s alone: another\'s connection answers exactly as an unknown one', async () => {
    const h = await startHouse(); const ana = await signedIn(h), ben = await signedIn(h, BEN)
    const hers = (await ana.b.go('GET', LIST)).json.agents[0].id
    expect((await ben.b.go('GET', LIST)).json.agents.map((a: { id: string }) => a.id)).not.toContain(hers)
    const a = await del(ben.b, hers), z = await del(ben.b, 'conn_AAAAAAAAAAAAAAAAAAAAAAAA')
    expect([a.status, a.text]).toEqual([z.status, z.text]); expect(a.status).toBe(404)
    expect((await refresh(h, ana.tokens.refresh_token)).status).toBe(200)
  })
  it('asks who it is, and takes an End only from the house\'s own page', async () => {
    const h = await startHouse(); const { b, tokens } = await signedIn(h), id = (await b.go('GET', LIST)).json.agents[0].id
    expect((await h.call('GET', LIST)).status).toBe(401)
    expect((await h.call('DELETE', `${LIST}/${id}`, { headers: { origin: HUB } })).status).toBe(401)
    expect((await h.call('GET', LIST, { headers: { authorization: `Bearer ${tokens.access_token}` } })).status).toBe(401)
    expect((await del(b, id, { origin: 'https://evil.example.com' })).status).toBe(403)
    expect(await connectionsOf(h)).toHaveLength(1)
  })
  it('one whose resource or way the instance has since closed is still there to end', async () => {
    const h = await startHouse(); const { b } = await signedIn(h)
    h.writeAgents(`ways: [document]\nresources: [{ address: "${NOTES}", name: The notes, reads: S. }]\n`)
    const [a] = (await b.go('GET', LIST)).json.agents; expect(a.resource).toBe(LIBRARY); expect((await del(b, a.id)).status).toBe(204)
  })
  it('off: its addresses are not there, and the house says nothing of agents to anyone', async () => {
    const h = await startHouse({ agents: null }); const b = await h.browser()
    expect((await b.go('GET', LIST)).status).toBe(404); expect((await del(b, 'conn_x')).status).toBe(404)
    for (const r of [await b.go('GET', '/api/session'), await h.call('GET', '/api/session')]) expect(r.json).not.toHaveProperty('agents')
    h.writeAgents(AGENTS_YAML)
    for (const r of [await b.go('GET', '/api/session'), await h.call('GET', '/api/session')]) expect(r.json.agents).toBe(true)
    h.writeAgents('ways: ['); expect((await b.go('GET', '/api/session')).json).not.toHaveProperty('agents'); expect((await b.go('GET', LIST)).status).toBe(404)
  })
  it('the consent page says where to end it', async () => {
    const h = await startHouse(); const s = await toConsent(await h.browser(), { ...MADE, code_challenge: pkce().challenge })
    expect(s.page!.text).toContain(`${HUB}/connected-agents`)
  })
})

describe('a backup put back', () => {
  it('brings no connection back: neither one that was ended since, nor one that was running', async () => {
    const h = await startHouse(); const { b, tokens } = await signedIn(h), other = await signedIn(h, BEN)
    const d = mkdtempSync(join(tmpdir(), 'ag-backup-')); dirs.push(d); const keyFile = join(d, 'key'); createKey(keyFile)
    const made = await backup(h.running.privateStore!, { dir: join(d, 'out'), keyFile, now: new Date() })
    await del(b, (await b.go('GET', LIST)).json.agents[0].id)
    await h.stopped(async () => {
      const said: string[] = [], code = await houseBackup(['restore', made.file], { repo: h.repo, out: t => said.push(t), err: t => said.push(t), env: { ORG_OS_PRIVATE_DIR: h.env.ORG_OS_PRIVATE_DIR!, ORG_OS_BACKUP_KEY_FILE: keyFile } })
      expect([code, said.join('\n')]).toEqual([0, expect.stringContaining('2 agents\' connections were ended. Each person lets their agent in again.')])
      // In the file itself, before any house has opened it.
      const db = new DatabaseSync(join(h.env.ORG_OS_PRIVATE_DIR!, 'house.db'), { readOnly: true })
      try { expect(db.prepare('SELECT (SELECT count(*) FROM agent_connections WHERE ended IS NULL) AS live, (SELECT count(*) FROM agent_connections) AS kept, (SELECT count(*) FROM agent_items) AS items').get()).toEqual({ live: 0, kept: 2, items: 0 }) } finally { db.close() }
    })
    for (const t of [tokens, other.tokens]) expect((await refresh(h, t.refresh_token)).json.error).toBe('invalid_grant')
    expect(await connectionsOf(h)).toEqual([]); expect(await connectionsOf(h, BEN)).toEqual([])
    later(1); expect((await signedIn(h)).tokens.access_token).toBeTruthy()
  })
})
