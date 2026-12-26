import { afterEach, describe, expect, it, vi } from 'vitest'
import { REGISTRATIONS } from '../../server/agents/mount.ts'
import { TTL } from '../../server/agents/provider.ts'
import { CLIENT_CAP } from '../../server/agents/rows.ts'
import { AGENTS_YAML, cleanHouses, connect, later, pkce, redeem, refresh, startHouse, toConsent, type House } from './house.ts'

// Agents that register themselves (0.7.10): the one place a stranger writes into the house's store, so limited, capped and
// forgotten when unused. From the trial's eighth script.
afterEach(cleanHouses)
const U = 'https://agent.example.com/cb'
const reg = (h: House, more: object = {}, ip?: string) => h.call('POST', '/agents/register', { json: { client_name: 'x', redirect_uris: [U], ...more }, ...(ip ? { headers: { 'x-real-ip': ip } } : {}) })
const kept = async (h: House) => ((await h.running.privateStore!.agentRows()) as unknown as { db: { prepare(s: string): { get(): { n: number } } } }).db.prepare('SELECT count(*) AS n FROM agent_clients').get().n
const proxied = { env: { ORG_OS_TRUST_PROXY: '1' } }

describe('registration', () => {
  it('gives an id and nothing to keep secret; a chosen id and what the house has no use for are dropped', async () => {
    const h = await startHouse(), warn = vi.spyOn(console, 'warn')
    const r = await reg(h, { client_id: 'example-agent', scope: 'read', jwks_uri: 'https://a.example.com/', logo_uri: 'https://a.example.com/x.png', sector_identifier_uri: 'https://a.example.com/s', admin: true })
    expect(r.status).toBe(201); expect(r.json.client_id).toMatch(/^reg_[0-9a-f]{24}$/); expect(r.json.token_endpoint_auth_method).toBe('none')
    for (const k of ['client_secret', 'registration_access_token', 'registration_client_uri', 'jwks_uri', 'logo_uri', 'sector_identifier_uri', 'admin']) expect(r.json).not.toHaveProperty(k)
    for (const m of ['GET', 'PUT', 'DELETE']) expect((await h.call(m, `/agents/register/${r.json.client_id}`, { json: {} })).status).toBeGreaterThanOrEqual(400)
    expect(warn).not.toHaveBeenCalled() // the library finds the body where it looks for it
  })
  it.each<[string, object]>([
    ['a way with a secret', { token_endpoint_auth_method: 'client_secret_basic' }], ['a secret', { client_secret: 's' }], ['a script', { redirect_uris: ['javascript:alert(1)'] }], ['http elsewhere', { redirect_uris: ['http://evil.example.com/cb'] }],
    ['http elsewhere, native', { application_type: 'native', redirect_uris: ['http://evil.example.com/cb'] }], ['no address', { redirect_uris: [] }], ['implicit', { response_types: ['token'] }], ['another grant', { grant_types: ['client_credentials'] }],
    ['an address that is no list', { redirect_uris: U }], ['a name that is no text', { client_name: { a: 1 } }],
  ])('%s: refused, and nothing kept', async (_what, more) => { const h = await startHouse(); expect((await reg(h, more)).status).toBe(400); expect(await kept(h)).toBe(0) })
  it('one with no name is taken, and the person is told that it gives none', async () => {
    const h = await startHouse(), r = await h.call('POST', '/agents/register', { json: { redirect_uris: [U] } }); expect(r.status).toBe(201); expect(r.json).not.toHaveProperty('client_name')
    const q = { client_id: r.json.client_id, redirect_uri: U }, c = await connect(await h.browser(), q); expect(c.page!.text).toContain('It gives no name.'); expect((await redeem(h, c, q)).status).toBe(200)
  })
  it.each(['com.example.app:/cb', 'editor://agent/cb', 'claude.ai://cb', 'web+x:cb', 'ms-msdt:/id', 'chrome://settings', 'x:y'])('an app\'s own address (%s) is not for one that describes itself: the house names it', async u => {
    const h = await startHouse(), r = await reg(h, { redirect_uris: [u] }); expect([r.status, r.json.error]).toEqual([400, 'invalid_redirect_uri']); expect(r.json.error_description).toMatch(/not https:\/\/ or on the person's own machine/)
  })
  it('a body over 8 KB, or none that is JSON: refused', async () => {
    const h = await startHouse(); expect((await h.call('POST', '/agents/register', { body: `{"client_name":"${'x'.repeat(9000)}"}` })).status).toBe(413)
    for (const body of ['', '{', 'null', '[]']) expect((await h.call('POST', '/agents/register', { body })).status).toBe(400)
  })
})

describe('a flood', () => {
  it('from one address: 10, then 429 with when to come back; another address is not held by it', async () => {
    const h = await startHouse(proxied), rs = await Promise.all(Array.from({ length: 40 }, () => reg(h, {}, '192.0.2.1')))
    expect(rs.filter(r => r.status === 201)).toHaveLength(10); const no = rs.filter(r => r.status === 429); expect(no).toHaveLength(30); expect(Number(no[0]!.headers['retry-after'])).toBeGreaterThan(0)
    expect((await reg(h, {}, '192.0.2.2')).status).toBe(201)
  })
  it('three numbers that only work together: with few registered agents in use, one whose sign-in opens within 80 seconds of registering is not pushed out while it is open', () => {
    const toPushOut = (CLIENT_CAP - REGISTRATIONS.burst) / REGISTRATIONS.ratePerMin * 60; expect(toPushOut - TTL.asking).toBeGreaterThanOrEqual(80) // seconds
  })
  it('from 200 addresses at once: 60 in all', async () => {
    const h = await startHouse(proxied), rs = await Promise.all(Array.from({ length: 200 }, (_, i) => reg(h, {}, `192.0.2.${i}`)))
    expect(rs.filter(r => r.status === 201)).toHaveLength(60); expect(await kept(h)).toBe(60)
  })
  it.each(['registration', 'document'] as const)('never more than the cap are kept (%s): the oldest nobody said yes to makes room, however close together they come', async way => {
    const h = await startHouse(), rows = await h.running.privateStore!.agentRows()
    await rows.putClient('old', way, {}); later(1); await Promise.all(Array.from({ length: CLIENT_CAP - 1 }, (_, i) => rows.putClient(`x_${i}`, way, {}))); later(1)
    await Promise.all(Array.from({ length: 5 }, (_, i) => rows.putClient(`new_${i}`, way, {}))); expect(await kept(h)).toBe(CLIENT_CAP)
    expect(rows.client('old')).toBeNull(); for (let i = 0; i < 5; i++) expect(rows.client(`new_${i}`)).not.toBeNull()
  })
  it('one somebody said yes to never makes room, used or only just agreed to; with nothing else, the new one is told so', async () => {
    const h = await startHouse(), rows = await h.running.privateStore!.agentRows(), b = await h.browser()
    const used = { client_id: (await reg(h)).json.client_id, redirect_uri: U }, agreed = { client_id: (await reg(h)).json.client_id, redirect_uri: U }
    const t = (await redeem(h, await connect(b, used), used)).json, c = await connect(b, agreed); later(1)
    await expect(rows.putClient('reg_y', 'registration', {}, 2)).rejects.toThrow('no more agents')
    for (let i = 0; i < 4; i++) await rows.putClient(`reg_x${i}`, 'registration', {}, 3)
    expect(await kept(h)).toBe(3); expect((await redeem(h, c, agreed)).status).toBe(200); expect((await refresh(h, t.refresh_token, used.client_id)).status).toBe(200)
  })
  it('a full house takes a new agent that a stranger filled it before', async () => {
    const h = await startHouse(), rows = await h.running.privateStore!.agentRows(); await Promise.all(Array.from({ length: CLIENT_CAP }, (_, i) => rows.putClient(`reg_${i}`, 'registration', {})))
    expect((await reg(h)).status).toBe(201); later(86_401); expect((await reg(h)).status).toBe(201); expect(await kept(h)).toBe(1)
  })
})

describe('unused, and used', () => {
  it('one nobody said yes to is gone in a day, its page only looked at; one in use stays', async () => {
    const h = await startHouse(); let b = await h.browser(); const a = (await reg(h)).json.client_id, z = (await reg(h)).json.client_id
    expect((await toConsent(b, { client_id: z, redirect_uri: U, code_challenge: pkce().challenge })).at).not.toBeNull()
    const q = { client_id: a, redirect_uri: U }, t = (await redeem(h, await connect(b, q), q)).json
    later(86_401); b = await h.browser()
    expect((await toConsent(b, { client_id: z, redirect_uri: U, code_challenge: pkce().challenge })).at).toBeNull(); expect((await refresh(h, t.refresh_token, a)).status).toBe(200)
  })
  it('left out by the instance: not offered, not there, and those who came by it stop', async () => {
    const h = await startHouse(), b = await h.browser(), q = { client_id: (await reg(h)).json.client_id, redirect_uri: U }, t = (await redeem(h, await connect(b, q), q)).json
    h.writeAgents(AGENTS_YAML.replace(', registration', ''))
    expect((await h.call('GET', '/.well-known/oauth-authorization-server')).json).not.toHaveProperty('registration_endpoint'); expect((await reg(h)).status).toBe(404)
    expect((await refresh(h, t.refresh_token, q.client_id)).json.error).toBe('invalid_client')
  })
})
