import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanHouses, connect, connectionsOf, later, MADE, parts, pkce, redeem, refresh, say, signedIn, startHouse, toConsent, type Browser, type House } from './house.ts'

// What an agent asks with, and where a refusal goes (0.7.10, Ruling 9).
afterEach(cleanHouses)
const Q = () => ({ ...MADE, code_challenge: pkce().challenge })
const FAR = 'https://phish.example.net/login', HERE = 'http://127.0.0.1:5123/cb'
const registered = async (h: House, u: string) => ({ client_id: (await h.call('POST', '/agents/register', { json: { client_name: 'x', redirect_uris: [u] } })).json.client_id as string, redirect_uri: u })

describe('the scope', () => {
  it.each([['none', { scope: undefined }], ['an identity\'s', { scope: 'openid read' }], ['one that writes', { scope: 'read write' }], ['a lasting one, asked aloud', { scope: 'read offline_access', prompt: 'consent' }],
    ['an identity\'s, with all that goes with it', { scope: 'openid', nonce: 'n', max_age: '0', acr_values: 'x', claims: '{"id_token":{"email":null}}', claims_locales: 'en', id_token_hint: 'x', login_hint: 'x' }]])('%s: one yes, and the answer names the one scope it got', async (_what, q) => {
    const h = await startHouse(), c = await connect(await h.browser(), { ...MADE, ...q } as typeof MADE), r = await redeem(h, c)
    expect([c.to!.searchParams.get('error'), r.status, r.json.scope]).toEqual([null, 200, 'read']); expect(parts(r.json.access_token).claims.scope).toBe('read'); expect(r.json).not.toHaveProperty('id_token')
    expect((await refresh(h, r.json.refresh_token)).json.scope).toBe('read'); expect(await connectionsOf(h)).toHaveLength(1)
  })
})

describe('an error before anybody was asked', () => {
  const WRONG: [string, Record<string, string | undefined>][] = [['no question may be put', { prompt: 'none' }], ['no challenge', { code_challenge: undefined }], ['no such resource', { resource: 'https://evil.example.com/mcp' }], ['another answer', { response_type: 'token' }], ['no resource', { resource: undefined }],
    ['a request object', { request: 'x' }], ['another request', { request_uri: 'https://evil.example.com/r' }], ['a registration', { registration: '{}' }], ['its answer in the fragment', { prompt: 'none', response_mode: 'fragment' }], ['its answer in a form', { prompt: 'none', response_mode: 'form_post' }], ['its answer in a form, else right', { response_mode: 'form_post' }], ['its answer some other way', { response_mode: 'web_message' }]]
  it.each(WRONG)('%s: an agent that is a stranger, at an address elsewhere, is not sent the person', async (_what, q) => {
    const h = await startHouse(), s = await toConsent(await h.browser(), { ...await registered(h, FAR), code_challenge: pkce().challenge, ...q })
    expect([s.at, s.first.status, s.first.headers.location]).toEqual([null, 400, undefined]); expect(s.first.text).toContain('The agent was not connected'); expect(s.first.text).not.toMatch(/<form|<script|http-equiv/); expect(s.first.text).not.toContain('phish')
    expect(s.first.headers['content-security-policy']).toContain("form-action 'self'"); expect(s.first.headers['cache-control']).toBe('no-store')
  })
  it('the same for one known by its own document', async () => {
    const id = 'https://app.example.com/a.json', doc = { client_id: id, client_name: 'x', redirect_uris: [FAR] }
    const h = await startHouse({ options: { agents: { net: { lookup: async () => ['93.184.216.34'], fetch: async () => ({ ok: true, status: 200, text: async () => JSON.stringify(doc), json: async () => doc }) as never } } } })
    const s = await toConsent(await h.browser(), { client_id: id, redirect_uri: FAR, code_challenge: pkce().challenge, prompt: 'none' }); expect([s.first.status, s.first.headers.location]).toEqual([400, undefined])
    expect((await toConsent(await h.browser(), { client_id: id, redirect_uri: FAR, code_challenge: pkce().challenge })).at).not.toBeNull()
  })
  it('one the house named, and one on the person\'s own machine, are told as the protocol says', async () => {
    const h = await startHouse(), b = await h.browser()
    for (const who of [MADE, await registered(h, HERE)]) { const s = await toConsent(b, { ...who, code_challenge: pkce().challenge, prompt: 'none' }); expect([s.first.status, s.first.headers.location?.startsWith(`${who.redirect_uri}?error=`)]).toEqual([303, true]) }
  })
  it('after the page, a No goes back to the agent: the person saw where', async () => {
    const h = await startHouse(), b = await h.browser(), r = await say(b, await toConsent(b, { ...await registered(h, FAR), code_challenge: pkce().challenge }), 'no')
    expect(r.to!.href.startsWith(`${FAR}?error=access_denied`)).toBe(true)
  })
  it('the way back without an answer leads to the page, never to the stranger', async () => {
    const h = await startHouse(), b = await h.browser(), s = await toConsent(b, { ...await registered(h, FAR), code_challenge: pkce().challenge }), on = await b.go('GET', s.at!.replace('consent', 'authorize'))
    expect(on.headers.location ?? '').not.toContain('phish')
  })
})

describe('the metadata', () => {
  it('names only what works here, how a token is given back, and may be kept five minutes', async () => {
    const h = await startHouse(), m = await h.call('GET', '/.well-known/oauth-authorization-server')
    expect(m.json.response_modes_supported).toEqual(['query', 'fragment']); expect(m.json.revocation_endpoint_auth_methods_supported).toEqual(['none']); expect(m.headers['cache-control']).toBe('public, max-age=300')
  })
  it('an agent running in a web page is not meant: its request for a token is refused, and the library says nothing of it', async () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => {}), warn = vi.spyOn(console, 'warn').mockImplementation(() => {}), h = await startHouse(), { tokens } = await signedIn(h)
    const r = await h.call('POST', '/agents/token', { form: { grant_type: 'refresh_token', refresh_token: tokens.refresh_token, client_id: MADE.client_id }, headers: { origin: 'https://agent.example.com' } })
    expect(r.status).toBe(400); expect(r.headers['access-control-allow-origin']).toBeUndefined(); expect(info).not.toHaveBeenCalled(); expect(warn).not.toHaveBeenCalled()
    expect((await refresh(h, tokens.refresh_token)).status).toBe(200) // and it cost the person nothing
  })
})

describe('a year at most (Ruling 9)', () => {
  const YEAR = 365 * 86_400, own = async (b: Browser) => (await b.go('GET', '/api/session/agents')).json.agents
  it('renewed every fortnight, it ends a year after the yes and not a day before; the page and the list say when', async () => {
    const h = await startHouse(), b = await h.browser(), t0 = Date.now(), c = await connect(b), { tokens } = { tokens: (await redeem(h, c)).json }; let t = tokens.refresh_token
    expect(c.page!.text).toContain('It reads until you end it, and for a year at most.')
    const ends = (await own(b))[0].ends; expect(Math.abs(Date.parse(ends) - (t0 + YEAR * 1000))).toBeLessThan(5000)
    for (let i = 0; i < 26; i++) { later(14 * 86_400); const r = await refresh(h, t); expect([i, r.status]).toEqual([i, 200]); t = r.json.refresh_token }
    const b2 = await h.browser(); expect((await own(b2))[0].ends).toBe(ends)
    later((Date.parse(ends) - Date.now()) / 1000 - 60); const last = await refresh(h, t); expect(last.status).toBe(200)
    later(61); expect((await refresh(h, last.json.refresh_token)).json).toMatchObject({ error: 'invalid_grant' }); expect(await own(await h.browser())).toEqual([]); expect(await connectionsOf(h)).toEqual([])
    const why = ((await h.running.privateStore!.agentRows()) as unknown as { db: { prepare(s: string): { all(): { why: string | null }[] } } }).db.prepare('SELECT why FROM agent_connections').all().map(r => r.why); expect(why).toEqual(['its year is over'])
  })
  it('a lost answer asked for again just past the year gets nothing, by the library\'s way in or the store\'s own', async () => {
    const h = await startHouse(), { tokens } = await signedIn(h), rows = await h.running.privateStore!.agentRows(); let t = tokens.refresh_token
    for (let i = 0; i < 26; i++) { later(14 * 86_400 - 60); t = (await refresh(h, t)).json.refresh_token }
    const left = (await connectionsOf(h))[0]!.created + YEAR - Math.floor(Date.now() / 1000); later(left - 10); expect((await refresh(h, t)).status).toBe(200); later(20)
    await expect(rows.spend(t, () => true)).rejects.toThrow('already used'); expect((await refresh(h, t)).json.error).toBe('invalid_grant')
  })
  it('one that nobody asks for again is ended all the same, when anything else is written', async () => {
    const h = await startHouse(), rows = await h.running.privateStore!.agentRows(), { tokens } = await signedIn(h); let t = tokens.refresh_token
    for (let i = 0; i < 26; i++) { later(14 * 86_400 - 60); t = (await refresh(h, t)).json.refresh_token }
    later(2 * 86_400); await rows.putClient('x', 'registration', {})
    expect((rows as unknown as { db: { prepare(s: string): { all(): { why: string | null }[] } } }).db.prepare('SELECT why FROM agent_connections').all().map(r => r.why)).toEqual(['its year is over'])
  })
})
