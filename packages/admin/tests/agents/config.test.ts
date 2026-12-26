import { afterEach, describe, expect, it, vi } from 'vitest'
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readAgentKey, readAgentsFile } from '../../server/agents/config.ts'
import { newPrivateJwk } from '../../scripts/house-session-key.ts'
import { AGENTS_YAML, cleanHouses, LIBRARY, MADE, startHouse, signedIn, refresh } from './house.ts'

// house/agents.yaml and the agents' key (0.7.10): what turns the feature on, and that everything else leaves it off.
afterEach(cleanHouses)
const dirs: string[] = []
afterEach(() => { for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }) })
const repoWith = (text: string | null) => { const d = mkdtempSync(join(tmpdir(), 'agf-')); dirs.push(d); if (text !== null) { mkdirSync(join(d, 'house')); writeFileSync(join(d, 'house', 'agents.yaml'), text) } return d }
const read = (text: string | null, hosted = true) => readAgentsFile(repoWith(text), hosted)
const R = `resources: [{ address: "${LIBRARY}", name: L, reads: S }]`

describe('house/agents.yaml', () => {
  it('reads what it says', () => {
    expect(read(AGENTS_YAML)).toMatchObject({ kind: 'on', settings: { ways: ['made', 'document', 'registration'], resources: [{ address: LIBRARY, name: 'The library' }, {}], agents: [{ id: 'example-agent' }, {}] } })
    expect(read(`ways: [document]\n${R}`)).toMatchObject({ kind: 'on', settings: { ways: ['document'], agents: [] } })
  })
  it('is none only when it is not there', () => {
    expect(read(null)).toEqual({ kind: 'none' })
    const d = repoWith('x'); rmSync(join(d, 'house', 'agents.yaml')); expect(readAgentsFile(d, true)).toEqual({ kind: 'none' })
    symlinkSync(join(d, 'nowhere'), join(d, 'house', 'agents.yaml')); expect(readAgentsFile(d, true).kind).toBe('wrong')
  })
  const res = (o: Record<string, unknown>) => `ways: [made]\nresources: [${JSON.stringify({ address: LIBRARY, name: 'L', reads: 'S', ...o })}]`
  const agent = (o: Record<string, unknown>) => `ways: [made]\n${R}\nagents: [${JSON.stringify({ id: 'an-agent', name: 'A', returns: ['https://a.example.com/cb'], ...o })}]`
  it.each([
    ['an empty file', ''], ['not YAML', '{ ways: ['], ['a list', '- ways'], ['no ways', R], ['no way open', `ways: []\n${R}`], ['a way it does not know', `ways: [made, all]\n${R}`],
    ['a setting it does not know', `ways: [made]\n${R}\nway: [document]`], ['no resources', 'ways: [made]'], ['an empty list of them', 'ways: [made]\nresources: []'],
    ['http to a host elsewhere', res({ address: 'http://docs.example.org/mcp' })], ['http on this machine, hosted', res({ address: 'http://localhost:8080/mcp' })],
    ['an address with a query', res({ address: `${LIBRARY}?a=1` })], ['with a fragment', res({ address: `${LIBRARY}#a` })], ['with a login', res({ address: 'https://a:b@docs.example.org/mcp' })],
    ['a resource with no sentence', res({ reads: '' })], ['a sentence too long', res({ reads: 'x'.repeat(201) })], ['a name with a line break', res({ name: 'a\nb' })], ['a name that turns text around', res({ name: 'a\u202eb' })],
    ['one address twice, written two ways', `ways: [made]\nresources: [{ address: "${LIBRARY}", name: L, reads: S }, { address: "https://DOCS.example.org:443/mcp", name: M, reads: S }]`],
    ['an id that is an address', agent({ id: 'https://a.example.com/x' })], ['an id like a registered one', agent({ id: 'reg_abc' })], ['no return address', agent({ returns: [] })],
    ['a return over http elsewhere', agent({ returns: ['http://a.example.com/cb'] })], ['a return that is a script', agent({ returns: ['javascript:alert(1)'] })], ...['web+x:cb', 'chrome://settings', 'chrome-extension://abc/cb', 'moz-extension://abc/cb', 'edge://x', 'ms-msdt:/id', 'ms-settings:x', 'search-ms:query', 'x-apple.systempreferences:x', 'itms-apps://x', 'facetime:x', 'tel:1', 'smb://a/b', 'ssh://a', 'view-source:https://a.example.com/', 'c:/x', 'intent://x', 'shell:x', 'about:blank', 'data:,x', 'MS-MSDT:/x', 'WEB+x:y'].map((r): [string, string] => [`a return that is the browser's or the system's own (${r})`, agent({ returns: [r] })]),
    ...['https://a;sandbox/cb', 'https://a,b.example.com/', 'https://*/cb', 'https://*.example.com/cb', "https://a'b.example.com/"].map((r): [string, string] => [`a return at a host with a mark in it (${r})`, agent({ returns: [r] })]), ['a return with a fragment', agent({ returns: ['https://a.example.com/#x'] })],
    ['one id twice', `${agent({}).slice(0, -1)}, ${JSON.stringify({ id: 'an-agent', name: 'B', returns: ['https://b.example.com/cb'] })}]`],
    ['a file over 64 KB', `# ${'x'.repeat(66_000)}\n${AGENTS_YAML}`],
  ])('is wrong, and so off, with %s', (_what, text) => { expect(read(text).kind).toBe('wrong') })
  it('a house on this machine may name a resource on it', () => { expect(read(res({ address: 'http://localhost:8080/mcp' }), false).kind).toBe('on') })
})

describe('the agents\' key', () => {
  const session = newPrivateJwk(), agents = newPrivateJwk(), pub = { kty: 'OKP', crv: 'Ed25519', x: session.x }
  it('keeps its name in the key set at every start, and is not published whole', () => {
    const a = readAgentKey({ HOUSE_AGENT_PRIVATE_JWK: JSON.stringify(agents) }, { hosted: true, sessionKey: pub }), b = readAgentKey({ HOUSE_AGENT_PRIVATE_JWK: JSON.stringify(agents) }, { hosted: true, sessionKey: null })
    if ('refuse' in a || 'refuse' in b) throw new Error('refused')
    expect(a.key!.publicJwk).toEqual({ kty: 'OKP', crv: 'Ed25519', x: agents.x, kid: b.key!.publicJwk.kid })
  })
  it('the house does not start with one key for both, with the file or without, nor when the x is left out', async () => {
    for (const text of [JSON.stringify(session), JSON.stringify({ ...session, x: undefined }), ` ${JSON.stringify({ ...session, kid: 'other', use: 'sig' })} `]) {
      const r = readAgentKey({ HOUSE_AGENT_PRIVATE_JWK: text }, { hosted: true, sessionKey: pub })
      expect(r).toHaveProperty('refuse'); expect(JSON.stringify(r)).not.toContain(session.d)
    }
    for (const file of [AGENTS_YAML, null]) {
      await expect(startHouse({ agents: file, env: { HOUSE_SESSION_PRIVATE_JWK: JSON.stringify(session), HOUSE_AGENT_PRIVATE_JWK: JSON.stringify(session) } })).rejects.toThrow(/same key/)
    }
  })
  it('nor with one that is no key, and the words do not repeat it', () => {
    for (const bad of ['secret-ish', JSON.stringify({ kty: 'OKP', crv: 'Ed25519', x: agents.x }), JSON.stringify({ ...agents, x: session.x })]) {
      const r = readAgentKey({ HOUSE_AGENT_PRIVATE_JWK: bad }, { hosted: true, sessionKey: null })
      expect(r).toHaveProperty('refuse'); expect(JSON.stringify(r)).not.toMatch(/secret-ish/)
    }
  })
  it('not set: none when hosted, one made for the run on this machine', () => {
    expect(readAgentKey({}, { hosted: true, sessionKey: null })).toEqual({ key: null })
    expect((readAgentKey({}, { hosted: false, sessionKey: null }) as { key: unknown }).key).not.toBeNull()
  })
})

describe('off', () => {
  const ALL: [string, string][] = [['GET', '/.well-known/oauth-authorization-server'], ['GET', '/agents/jwks'], ['GET', '/agents/authorize'], ['POST', '/agents/token'], ['POST', '/agents/revoke'], ['POST', '/agents/register'], ['GET', '/agents/consent/abcdefgh1234']]
  const all404 = async (h: Awaited<ReturnType<typeof startHouse>>) => { for (const [m, p] of ALL) expect([p, (await h.call(m, p, m === 'POST' ? { form: { a: 'b' } } : {})).status]).toEqual([p, 404]) }
  it.each<[string, Parameters<typeof startHouse>[0], RegExp | null]>([
    ['no file', { agents: null }, null],
    ['a wrong file', { agents: 'ways: [made]' }, /agents\.yaml is not used: /],
    ['no key', { env: { HOUSE_AGENT_PRIVATE_JWK: undefined } }, /HOUSE_AGENT_PRIVATE_JWK is not set/],
  ])('with %s, every address answers 404, and the log says why once', async (_what, o, why) => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    const h = await startHouse(o)
    await all404(h)
    const lines = log.mock.calls.map(c => String(c[0])).filter(l => /[Aa]gents/.test(l))
    if (why === null) expect(lines).toEqual([]); else { expect(lines).toHaveLength(1); expect(lines[0]).toMatch(why) }
    // Nothing of it is in the store.
    if (why === null) expect(() => (h.running.privateStore as unknown as { db: { prepare(s: string): unknown } }).db.prepare('SELECT * FROM agent_connections')).toThrow(/no such table/)
  })
  it('off, each address this release adds answers as an unknown one under /.well-known/ does, whatever the method, and says nothing of agents', async () => {
    const THEIRS = ['/.well-known/oauth-authorization-server', '/agents/authorize', '/agents/authorize/abcdefgh1234', '/agents/consent/abcdefgh1234', '/agents/token', '/agents/revoke', '/agents/register', '/agents/jwks', '/api/session/agents', '/api/session/agents/conn_abc']
    const seen = (r: Awaited<ReturnType<Awaited<ReturnType<typeof startHouse>>['call']>>) => { const { date: _d, 'keep-alive': _k, ...headers } = r.headers; return { status: r.status, text: r.text, headers } }
    for (const agents of [null, 'ways: [']) {
      const h = await startHouse({ agents }), b = await h.browser(), unknown = seen(await h.call('GET', '/.well-known/nobody-has-this'))
      expect(unknown).toMatchObject({ status: 404, text: '{"error":"not found"}' }); expect(unknown.headers['content-security-policy']).toContain("frame-ancestors 'none'")
      for (const p of THEIRS) for (const [m, o] of [['GET', {}], ['POST', { form: { a: 'b' } }], ['POST', { json: {} }], ['PUT', { json: {} }], ['PATCH', { json: {} }], ['DELETE', {}], ['OPTIONS', {}], ['POST', { headers: { origin: 'https://evil.example.com' } }]] as const) for (const who of [h.call, b.go.bind(b)]) {
        const a = seen(await who(m, p, o)); if (p.startsWith('/api/')) { expect(a.headers['cache-control']).toBe('no-store'); delete a.headers['cache-control'] }
        expect([m, p, a]).toEqual([m, p, unknown])
      }
    }
  }, 30_000)
  it('and no address beside them is taken: the app\'s, with the feature on or off', async () => {
    const appDist = mkdtempSync(join(tmpdir(), 'agd-')); dirs.push(appDist); writeFileSync(join(appDist, 'index.html'), '<!doctype html><title>the app</title>')
    for (const agents of [null, AGENTS_YAML]) { const h = await startHouse({ agents, appDist }); for (const p of ['/agents', '/agents/', '/agents/anything', '/agents/token/x', '/agents/consent', '/agents/consent/a/b', '/agentsmith']) expect([p, (await h.call('GET', p)).text]).toEqual([p, expect.stringContaining('the app')]) }
  })
  it('an unknown address under /.well-known/ is not the app\'s page, in a house without agents too; every other one still is', async () => {
    const appDist = mkdtempSync(join(tmpdir(), 'agd-')); dirs.push(appDist); writeFileSync(join(appDist, 'index.html'), '<!doctype html><title>the app</title>')
    const h = await startHouse({ agents: null, appDist })
    for (const p of ['/.well-known/oauth-authorization-server', '/.well-known/openid-configuration', '/.well-known/anything/at/all']) {
      const r = await h.call('GET', p); expect([p, r.status, r.json]).toEqual([p, 404, { error: 'not found' }])
    }
    for (const p of ['/', '/registries', '/connected-agents']) expect((await h.call('GET', p)).text).toContain('the app')
  })
  it('taking the file away, or breaking it, stops what is running at the next request; putting it back brings it back', async () => {
    const h = await startHouse(); const { tokens } = await signedIn(h)
    for (const broken of [null, 'ways: [']) { h.writeAgents(broken); await all404(h); expect((await refresh(h, tokens.refresh_token)).status).toBe(404) }
    h.writeAgents(AGENTS_YAML)
    expect((await refresh(h, tokens.refresh_token)).status).toBe(200)
  })
  it('a resource, an agent or a way taken out stops what rested on it', async () => {
    const h = await startHouse(); const { tokens } = await signedIn(h)
    h.writeAgents(AGENTS_YAML.replace(LIBRARY, 'https://elsewhere.example.org/mcp')); expect((await refresh(h, tokens.refresh_token)).json.error).toBe('invalid_target')
    h.writeAgents(AGENTS_YAML.replace(MADE.client_id, 'someone-else')); expect((await refresh(h, tokens.refresh_token)).json.error).toBe('invalid_client')
    h.writeAgents(AGENTS_YAML.replace('[made, ', '[')); expect((await refresh(h, tokens.refresh_token)).json.error).toBe('invalid_client')
    h.writeAgents(AGENTS_YAML); expect((await refresh(h, tokens.refresh_token)).status).toBe(200)
  })
})
