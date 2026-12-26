import { afterEach, describe, expect, it } from 'vitest'
import { AGENTS_YAML, authorizeUrl, cleanHouses, connect, HUB, pkce, redeem, startHouse, toConsent } from './house.ts'

// Return addresses (0.7.10): letter for letter, but for the port of one on the person's own machine. From the trial's seventh script.
afterEach(cleanHouses)
const AGENTS = `ways: [made, registration]
${AGENTS_YAML.split('\n').slice(1, 4).join('\n')}
agents:
  - { id: native, name: N, returns: ["http://127.0.0.1/callback", "http://localhost/callback", "http://127.0.0.1:7000/fixed?a=1", "https://agent.example.com/cb", "com.example.app:/cb"] }
`
const house = async () => { const h = await startHouse({ agents: AGENTS }); return { h, b: await h.browser() } }
const Q = (u: string) => ({ client_id: 'native', redirect_uri: u })

describe('where the answer goes', () => {
  it('on the person\'s own machine, any port; to exactly there, with iss', async () => {
    const { h, b } = await house()
    for (const u of ['http://127.0.0.1:53122/callback', 'http://localhost:1/callback', 'http://localhost:65535/callback', 'http://127.0.0.1/callback', 'http://127.0.0.1:9999/fixed?a=1', 'https://agent.example.com/cb']) {
      const c = await connect(b, Q(u)); expect([u, c.to?.href.startsWith(u.split('?')[0]!), c.to?.searchParams.get('iss')]).toEqual([u, true, HUB])
      expect((await redeem(h, c, Q(u))).status).toBe(200)
    }
    expect((await connect(b, Q('com.example.app:/cb'))).code).not.toBe('')
  })
  it('anything else changed: refused on the house\'s own page, and sent nowhere', async () => {
    const { b } = await house()
    for (const u of ['http://127.0.0.1:53122/callback/', 'http://127.0.0.1:53122/Callback', 'http://127.0.0.1:53122/callback?x=1', 'http://127.0.0.1:53122/callback#f', 'http://127.0.0.1:53122/a/../callback', 'http://127.0.0.1:53122/%63allback', 'http://127.0.0.1:53122', 'https://127.0.0.1:53122/callback', 'http://127.0.0.2:53122/callback', 'http://[::1]:53122/callback', 'http://0.0.0.0:53122/callback', 'http://127.1:53122/callback', 'http://2130706433:53122/callback', 'http://LOCALHOST:53122/callback', 'HTTP://localhost:53122/callback', 'http://localhost.:53122/callback', 'http://localhost:53122@evil.example.com/callback', 'http://user@127.0.0.1:53122/callback', 'http://localhost.evil.example.com:53122/callback', 'http://evil.example.com:53122/callback', 'http://127.0.0.1:53122\\@evil.example.com/callback', 'http://127.0.0.1:53122/callback\n', '\thttp://127.0.0.1:53122/callback', 'http://127.0.0.1:0x50/callback', 'http://127.0.0.1:99999/callback', 'http://127.0.0.1:9999/fixed?a=2', 'http://127.0.0.1:9999/fixed', 'https://agent.example.com:8443/cb', 'https://agent.example.com/cb/', 'https://agent.example.com/cb?x', 'com.example.app:/cb2', 'com.example.app://cb', '', 'javascript:alert(1)']) {
      const s = await toConsent(b, { ...Q(u), code_challenge: pkce().challenge }); expect([u, s.at, s.first.status, s.first.headers.location]).toEqual([u, null, 400, undefined])
    }
  }, 60_000)
  it('said twice or not at all: refused', async () => {
    const { b } = await house(), one = { client_id: 'native', code_challenge: pkce().challenge }
    for (const url of [`${authorizeUrl({ ...one, redirect_uri: 'http://127.0.0.1:1/callback' })}&redirect_uri=https%3A%2F%2Fevil.example.com%2F`, authorizeUrl(one)]) { const r = await b.go('GET', url); expect([r.status, r.headers.location]).toEqual([400, undefined]) }
  })
  it('an agent that registers without saying its kind signs in, whichever of the usual shapes it has', async () => {
    const { h, b } = await house()
    for (const [uris, use] of [[['http://localhost/callback', 'http://127.0.0.1/callback'], 'http://localhost:40404/callback'], [['http://127.0.0.1/', 'https://editor.example.com/redirect'], 'http://127.0.0.1:33418/']] as const) {
      const reg = (await h.call('POST', '/agents/register', { json: { client_name: 'x', redirect_uris: uris } })).json, c = await connect(b, { client_id: reg.client_id, redirect_uri: use })
      expect([use, c.code !== '']).toEqual([use, true])
    }
  })
  it('one that says it is a web site keeps its port', async () => {
    const { h, b } = await house(), reg = (await h.call('POST', '/agents/register', { json: { client_name: 'x', application_type: 'web', redirect_uris: ['https://agent.example.com/cb', 'http://localhost:3000/callback'] } })).json
    if (reg.client_id) expect((await toConsent(b, { client_id: reg.client_id, redirect_uri: 'http://localhost:3001/callback', code_challenge: pkce().challenge })).at).toBeNull()
    else expect(reg.error).toMatch(/^invalid_/)
  })
})
