import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash, generateKeyPairSync } from 'node:crypto'
import { Hono } from 'hono'
import { makeFixtureRepo } from '../fixtures.ts'
import { openPrivateStore, type PrivateStore } from '../../server/private/store.ts'
import { ACCOUNT_NOT_OFFERED, ATPROTO_ENV, FLOW_COOKIE, PURPOSES, clientMetadata, mountAtproto, publicJwks, readAtprotoConfig, type AtprotoConfig } from '../../server/session/atproto.ts'
import { INSTANCE_WRITES } from '../../server/hosted/instance-writes.ts'
import { PUBLIC_READS } from '../../server/visibility/gate.ts'
import type { AtprotoIdentity } from '../../server/session/atproto.ts'

// The Hub's AT Proto OAuth client (refi-dao-os network app spec §5.1, Q12; plan task B2): sign-in with a Bluesky or
// Certified account, identity only. No network in these tests: every refusal happens before the client calls out.

const cleanup: string[] = []
const open: PrivateStore[] = []
afterEach(() => {
  for (const s of open.splice(0)) { try { s.close() } catch { /* closed */ } }
  for (const d of cleanup.splice(0)) rmSync(d, { recursive: true, force: true })
})
const store = async () => {
  const r = makeFixtureRepo(); cleanup.push(r)
  const dir = mkdtempSync(join(tmpdir(), 'atproto-store-')); cleanup.push(dir)
  const s = await openPrivateStore(r, { dir }); open.push(s); return s
}

const ORIGIN = 'https://steward.example.org'
function es256Jwk(kid = 'k1'): string {
  const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' })
  return JSON.stringify({ ...privateKey.export({ format: 'jwk' }), kid })
}
const hostedConfig = (jwk = es256Jwk()): AtprotoConfig => {
  const read = readAtprotoConfig({ HOUSE_ATPROTO_PRIVATE_JWK: jwk }, { hosted: true, origin: ORIGIN })
  if (!('config' in read) || !read.config) throw new Error('expected a config')
  return read.config
}
async function app(config: AtprotoConfig, s: PrivateStore) {
  const a = new Hono()
  mountAtproto(a, { config, store: s, hosted: true, personOf: () => null })
  return a
}

describe('the configuration', () => {
  it('names its variables: the key, and the colour of Certified\'s sign-in page', () => expect(ATPROTO_ENV).toEqual(['HOUSE_ATPROTO_PRIVATE_JWK', 'HOUSE_ATPROTO_BRAND_COLOR']))

  it('hosted without the key: not offered, and the server starts', () =>
    expect(readAtprotoConfig({}, { hosted: true, origin: ORIGIN })).toEqual({ config: null }))

  it('hosted with a key that is not an ES256 private JWK: refused, naming the variable, never the value', () => {
    for (const bad of ['nope', '{"kty":"OKP","crv":"Ed25519","d":"SECRETVALUE","x":"x"}', JSON.stringify({ kty: 'EC', crv: 'P-256', x: 'a', y: 'b' })]) {
      const read = readAtprotoConfig({ HOUSE_ATPROTO_PRIVATE_JWK: bad }, { hosted: true, origin: ORIGIN })
      expect(read).toHaveProperty('refuse')
      const text = (read as { refuse: string }).refuse
      expect(text).toMatch(/HOUSE_ATPROTO_PRIVATE_JWK/)
      expect(text).not.toMatch(/SECRETVALUE/)
    }
  })

  it('hosted needs an https origin for a confidential client', () =>
    expect(readAtprotoConfig({ HOUSE_ATPROTO_PRIVATE_JWK: es256Jwk() }, { hosted: true, origin: 'http://hub.example.org' })).toHaveProperty('refuse'))

  it('hosted with a key: a confidential client whose id is the metadata on the Hub\'s own address', () => {
    const c = hostedConfig()
    expect(c.kind).toBe('confidential')
    expect(c.clientId).toBe(`${ORIGIN}/oauth/client-metadata.json`)
  })

  it('local on http: a loopback client, no key needed, redirecting to 127.0.0.1 on the same port', () => {
    const read = readAtprotoConfig({}, { hosted: false, origin: 'http://localhost:4419' })
    expect(read).toHaveProperty('config')
    const c = (read as { config: AtprotoConfig }).config
    expect(c.kind).toBe('loopback')
    expect(c.redirectUri).toBe('http://127.0.0.1:4419/api/session/atproto/callback')
    expect(c.clientId).toBe(`http://localhost?redirect_uri=${encodeURIComponent('http://127.0.0.1:4419/api/session/atproto/callback')}&scope=atproto`)
  })
})

describe('the client metadata and keys', () => {
  it('asks for identity only: scope exactly atproto, private_key_jwt, the Hub\'s own callback and keys', () => {
    const m = clientMetadata(hostedConfig()) as Record<string, unknown>
    expect(m.scope).toBe('atproto')
    expect(String(m.scope)).not.toMatch(/transition|include:|repo:|blob:/)
    expect(m).toMatchObject({
      client_id: `${ORIGIN}/oauth/client-metadata.json`, client_uri: ORIGIN, application_type: 'web',
      redirect_uris: [`${ORIGIN}/api/session/atproto/callback`], grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'], token_endpoint_auth_method: 'private_key_jwt', token_endpoint_auth_signing_alg: 'ES256',
      jwks_uri: `${ORIGIN}/oauth/jwks.json`, dpop_bound_access_tokens: true,
    })
  })

  // Certified's sign-in page (ePDS client metadata, hypercerts-org/ePDS docs/tutorial.md): `epds_handle_login_url` adds a
  // "Sign in with Atmosphere" button whose typed handle comes to that URL as ?handle=. It lands on a Hub page that only
  // fills the handle in, never on a start: a round-trip starts by a click on a Hub page (final review of B8).
  it('Certified\'s page sends a typed Bluesky handle to the Hub\'s /sign-in/atmosphere page; no colour unless set', () => {
    const m = clientMetadata(hostedConfig()) as Record<string, unknown>
    expect(m.epds_handle_login_url).toBe(`${ORIGIN}/sign-in/atmosphere`)
    expect(m).not.toHaveProperty('brand_color')
  })

  it('HOUSE_ATPROTO_BRAND_COLOR: a #rrggbb colour colours Certified\'s page; anything else is left out', () => {
    const colour = (v: string) => clientMetadata((readAtprotoConfig({ HOUSE_ATPROTO_PRIVATE_JWK: es256Jwk(), HOUSE_ATPROTO_BRAND_COLOR: v }, { hosted: true, origin: ORIGIN }) as { config: AtprotoConfig }).config) as Record<string, unknown>
    expect(colour('#325ac2').brand_color).toBe('#325ac2')
    expect(colour(' #325AC2 ').brand_color).toBe('#325ac2')
    for (const bad of ['325ac2', '#fff', 'red', '#325ac2;x', 'url(x)', '']) expect(colour(bad)).not.toHaveProperty('brand_color')
  })

  it('a local (loopback) client carries neither: its metadata is never served', () => {
    const c = (readAtprotoConfig({ HOUSE_ATPROTO_BRAND_COLOR: '#325ac2' }, { hosted: false, origin: 'http://localhost:4419' }) as { config: AtprotoConfig }).config
    const m = clientMetadata(c) as Record<string, unknown>
    expect(m).not.toHaveProperty('brand_color')
    expect(m).not.toHaveProperty('epds_handle_login_url')
  })

  it('the published keys are public: no private part', () => {
    const jwks = publicJwks(hostedConfig()) as { keys: Record<string, unknown>[] }
    expect(jwks.keys).toHaveLength(1)
    expect(jwks.keys[0]).toMatchObject({ kty: 'EC', crv: 'P-256', kid: 'k1', alg: 'ES256', use: 'sig' })
    expect(jwks.keys[0]).not.toHaveProperty('d')
  })

  it('the private key never appears in any answer', async () => {
    const jwk = es256Jwk()
    const d = JSON.parse(jwk).d as string
    const s = await store()
    const a = await app(hostedConfig(jwk), s)
    const answers = [
      await a.request('/oauth/client-metadata.json'), await a.request('/oauth/jwks.json'),
      await a.request('/api/session/atproto/start', { method: 'POST', body: JSON.stringify({ purpose: 'nope' }), headers: { 'content-type': 'application/json' } }),
      await a.request('/api/session/atproto/callback?state=unknown&code=x&iss=https%3A%2F%2Fx.example'),
    ]
    for (const r of answers) expect(await r.text()).not.toContain(d)
    expect((await a.request('/oauth/client-metadata.json')).headers.get('content-type')).toMatch(/application\/json/)
  })
})

describe('the routes', () => {
  it('start refuses an unknown purpose', async () => {
    const a = await app(hostedConfig(), await store())
    const r = await a.request('/api/session/atproto/start', { method: 'POST', body: JSON.stringify({ purpose: 'write-posts' }), headers: { 'content-type': 'application/json' } })
    expect(r.status).toBe(400)
    expect(PURPOSES).toEqual(['sign-in', 'link', 'add-node', 'withdraw-node'])
  })

  it('start refuses add-node and withdraw-node without a node id', async () => {
    const a = await app(hostedConfig(), await store())
    for (const purpose of ['add-node', 'withdraw-node']) {
      const r = await a.request('/api/session/atproto/start', { method: 'POST', body: JSON.stringify({ purpose }), headers: { 'content-type': 'application/json' } })
      expect(r.status).toBe(400)
    }
  })

  it('start refuses link for someone not signed in as a person', async () => {
    const a = await app(hostedConfig(), await store())
    const r = await a.request('/api/session/atproto/start', { method: 'POST', body: JSON.stringify({ purpose: 'link' }), headers: { 'content-type': 'application/json' } })
    expect(r.status).toBe(401)
  })

  it('the callback refuses a state it did not issue, and signs nobody in', async () => {
    const a = await app(hostedConfig(), await store())
    const r = await a.request('/api/session/atproto/callback?state=never-issued&code=x&iss=https%3A%2F%2Fx.example')
    expect(r.status).toBe(400)
    // The only cookie it sets is the round-trip's own, cleared: no sign-in cookie of any kind.
    const set = r.headers.getSetCookie()
    expect(set).toHaveLength(1)
    expect(set[0]).toMatch(new RegExp(`^${FLOW_COOKIE}=; .*Max-Age=0`))
  })

  it('the callback refuses a state started in another browser (no flow cookie, or another one), and spends it', async () => {
    const s = await store()
    const a = await app(hostedConfig(), s)
    const flow = 'flow-nonce-of-the-starting-browser'
    const appState = JSON.stringify({ purpose: 'link', flow: createHash('sha256').update(flow).digest('base64url'), by: 'org:person:a' })
    const { stateStore } = s.oauthStores()
    for (const cookie of [undefined, `${FLOW_COOKIE}=someone-elses`]) {
      await stateStore.set('st-1', { iss: 'https://x.example', appState, verifier: 'v', authMethod: { method: 'none' }, dpopJwk: {} } as never)
      const r = await a.request('/api/session/atproto/callback?state=st-1&code=x&iss=https%3A%2F%2Fx.example', cookie ? { headers: { cookie } } : {})
      expect(r.status).toBe(400)
      expect(await stateStore.get('st-1')).toBe(undefined)
    }
  })

  it('the client metadata and keys are not served for a loopback client', async () => {
    const read = readAtprotoConfig({}, { hosted: false, origin: 'http://localhost:4419' }) as { config: AtprotoConfig }
    const a = new Hono()
    mountAtproto(a, { config: read.config, store: await store(), hosted: false, personOf: () => null })
    expect((await a.request('/oauth/client-metadata.json')).status).toBe(404)
  })

  it('not configured (hosted without the key): the routes are there and say it is not offered', async () => {
    const a = new Hono()
    mountAtproto(a, { config: null, store: await store(), hosted: true, personOf: () => null })
    const r = await a.request('/api/session/atproto/start', { method: 'POST', body: JSON.stringify({ purpose: 'sign-in' }), headers: { 'content-type': 'application/json' } })
    expect(r.status).toBe(404)
    expect((await r.json()).error).toMatch(/not offered/)
    expect((await a.request('/api/session/atproto/callback?state=x')).status).toBe(404)
    expect((await a.request('/oauth/client-metadata.json')).status).toBe(404)
  })

  it('the one new write route is named in INSTANCE_WRITES, as a session write', () => {
    expect(INSTANCE_WRITES).toContainEqual({ method: 'POST', path: '/api/session/atproto/start', class: 'session' })
  })
})

// B8, after the final review: every round-trip starts from a Hub page by a click (POST, Origin-guarded); a link
// from another site cannot start one. The browser comes back to where it started (the I6 return rule).
describe('starting a round-trip, and coming back', () => {
  const NET = 'https://network.example.org/refi-x/'
  async function seamApp(o: { onIdentity?: (who: AtprotoIdentity) => void } = {}) {
    const s = await store()
    const started: { input: string; state: Record<string, unknown> }[] = []
    const a = new Hono()
    mountAtproto(a, {
      config: hostedConfig(), store: s, hosted: true, personOf: () => null, returnDomain: 'example.org',
      oauth: {
        authorize: async (input, appState) => { started.push({ input, state: JSON.parse(appState) as Record<string, unknown> }); return new URL('https://auth.example.net/authorize?x=1') },
        callback: async () => ({ did: 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa', scope: 'atproto', handle: 'refi-x.org' }),
      },
      onIdentity: { 'add-node': (c, who) => { o.onIdentity?.(who); return c.text('ok') } },
    })
    const start = (body: Record<string, unknown>) => a.request('/api/session/atproto/start', { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } })
    return { a, s, started, start }
  }

  it('there is no GET start: a link from another page cannot start a round-trip', async () => {
    const { a, started } = await seamApp()
    for (const q of ['purpose=withdraw-node&node=refi-x', 'purpose=sign-in&handle=x.bsky.social']) {
      expect((await a.request(`/api/session/atproto/go?${q}`)).status, q).toBe(404)
    }
    expect(started).toEqual([])
  })

  it('a handle must be a handle (an @handle or a profile link is read as one); an address is refused, never followed', async () => {
    const { start, started } = await seamApp()
    for (const handle of ['https://evil.example', 'evil.example/path', 'http://x.bsky.social', 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa', 'not a handle']) {
      expect((await start({ purpose: 'sign-in', handle })).status, handle).toBe(400)
    }
    expect(started).toEqual([])
    await start({ purpose: 'sign-in', handle: '@X.bsky.social' })
    await start({ purpose: 'sign-in', handle: 'https://bsky.app/profile/y.bsky.social' })
    expect(started.map(s => s.input)).toEqual(['x.bsky.social', 'y.bsky.social'])
  })

  it('the start keeps a return on the org\'s domain; one off it is the Hub\'s root (never an open redirect)', async () => {
    const { start, started } = await seamApp()
    await start({ purpose: 'withdraw-node', node: 'refi-x', return: NET })
    await start({ purpose: 'sign-in', return: 'https://evil.example.com/' })
    expect(started[0]).toMatchObject({ input: 'https://certified.one', state: { purpose: 'withdraw-node', node: 'refi-x', by: null, return: NET } })
    expect(started[1]?.state).toMatchObject({ purpose: 'sign-in', return: `${ORIGIN}/` })
  })

  it('the callback hands the return on to what the purpose does', async () => {
    let seen: AtprotoIdentity | null = null
    const { a, s, started, start } = await seamApp({ onIdentity: who => { seen = who } })
    const go = await start({ purpose: 'add-node', node: 'refi-x', return: NET })
    const flow = /^atproto_flow=([^;]+)/.exec(go.headers.getSetCookie()[0]!)![1]!
    // What the client keeps under the state key it sent to the authorization server (the seam stands in for both).
    await s.oauthStores().stateStore.set('st-1', { appState: JSON.stringify(started[0]!.state) } as never)
    const r = await a.request('/api/session/atproto/callback?state=st-1&code=c&iss=https%3A%2F%2Fauth.example.net', { headers: { cookie: `${FLOW_COOKIE}=${flow}` } })
    expect(await r.text()).toBe('ok')
    expect(seen).toMatchObject({ did: 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa', handle: 'refi-x.org', purpose: 'add-node', node: 'refi-x', return: NET })
  })

  it('the callback is a public read (a signed-out browser lands on it); no GET start is', () => {
    expect(PUBLIC_READS).toContain('/api/session/atproto/callback')
    expect(PUBLIC_READS).not.toContain('/api/session/atproto/go')
  })
})

// 0.7.8 (house/sign-in.yaml, `offer`): where the instance does not offer sign-in by account, the server refuses it too,
// at the start and at the return, before anything about the account is asked. The other purposes go on.
describe('sign-in by account, not offered by the instance', () => {
  const REFUSED = { error: ACCOUNT_NOT_OFFERED, code: 'ACCOUNT_NOT_OFFERED' }
  const LINKED = 'did:plc:llllllllllllllllllllllll'
  /** The Hub's routes over a store that records what is asked of it; `offered` is read at each request. */
  async function offerApp() {
    const s = await store()
    await s.putAccountLink({ did: LINKED, personId: 'example-org:person:example-steward', handle: 'linked.bsky.social', linked: '2026-12-18T10:00:00.000Z' })
    const asked: string[] = []
    const recording = new Proxy(s, {
      get(target, prop) {
        const v = Reflect.get(target, prop, target) as unknown
        if (typeof v !== 'function') return v
        return (...args: unknown[]) => { asked.push(String(prop)); return (v as (...a: unknown[]) => unknown).apply(target, args) }
      },
    }) as PrivateStore
    const state = { offered: true, did: LINKED, during: () => {} }
    const out: string[] = []
    const proven: string[] = []
    const a = new Hono()
    const handler = (c: { text(t: string): Response }, who: AtprotoIdentity) => { proven.push(`${who.purpose} ${who.did}`); return c.text('ok') }
    mountAtproto(a, {
      config: hostedConfig(), store: recording, hosted: true, personOf: () => 'example-org:person:example-steward', accountOffered: () => state.offered,
      oauth: {
        authorize: async (input, appState) => {
          out.push(`authorize ${input}`)
          await s.oauthStores().stateStore.set('st-1', { appState } as never)
          return new URL('https://auth.example.net/authorize?x=1')
        },
        callback: async () => { out.push('callback'); state.during(); return { did: state.did, scope: 'atproto', handle: 'someone.bsky.social' } },
      },
      onIdentity: { 'sign-in': handler, link: handler, 'add-node': handler, 'withdraw-node': handler },
    })
    const start = (body: Record<string, unknown>) => a.request('/api/session/atproto/start', { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } })
    const flowOf = (r: Response) => /^atproto_flow=([^;]+)/.exec(r.headers.getSetCookie()[0]!)![1]!
    const back = (flow: string, q = 'state=st-1&code=c&iss=https%3A%2F%2Fauth.example.net') => a.request(`/api/session/atproto/callback?${q}`, { headers: { cookie: `${FLOW_COOKIE}=${flow}` } })
    const kept = () => s.oauthStores().stateStore.get('st-1')
    return { s, state, asked, out, proven, start, back, flowOf, kept }
  }
  const whole = async (r: Response) => ({ status: r.status, headers: [...r.headers].sort(), body: await r.text() })

  it('the start: one fixed answer, the same for a linked account, an unlinked one, none and a handle that is not one; nothing is asked of the store or the network', async () => {
    const h = await offerApp()
    h.state.offered = false
    const answers = []
    for (const body of [{ handle: 'linked.bsky.social' }, { handle: 'stranger.bsky.social' }, {}, { handle: 'not a handle' }, { return: 'https://network.example.org/' }]) {
      answers.push(await whole(await h.start({ purpose: 'sign-in', ...body })))
    }
    expect(answers[0]).toMatchObject({ status: 409, body: JSON.stringify(REFUSED) })
    for (const a of answers) expect(a).toEqual(answers[0])
    expect(answers[0]!.headers.some(([k]) => k === 'set-cookie')).toBe(false)
    expect([h.asked, h.out]).toEqual([[], []])
  })

  it('the return: a flow begun before the setting makes no session; its state is spent, its cookie cleared, and the account is never asked for', async () => {
    const answers = []
    for (const did of [LINKED, 'did:plc:ssssssssssssssssssssssss']) {
      const h = await offerApp()
      h.state.did = did
      const flow = h.flowOf(await h.start({ purpose: 'sign-in' }))
      h.state.offered = false
      h.asked.length = 0; h.out.length = 0
      const r = await h.back(flow)
      expect(r.headers.getSetCookie()).toHaveLength(1)
      expect(r.headers.getSetCookie()[0]).toMatch(new RegExp(`^${FLOW_COOKIE}=; .*Max-Age=0`))
      answers.push(await whole(r))
      expect(await h.kept()).toBe(undefined)
      expect([h.out, h.proven]).toEqual([[], []])
      expect(h.asked.filter(m => m !== 'oauthStores')).toEqual([])
      // Offered again: the same return is not known any more.
      h.state.offered = true
      expect((await h.back(flow)).status).toBe(400)
      expect(h.proven).toEqual([])
    }
    expect(answers[0]).toMatchObject({ status: 409, body: ACCOUNT_NOT_OFFERED })
    expect(answers[1]).toEqual(answers[0])
  })

  it('the return: one that came back refused or cancelled gets the same answer', async () => {
    const h = await offerApp()
    const flow = h.flowOf(await h.start({ purpose: 'sign-in' }))
    h.state.offered = false
    const r = await h.back(flow, 'state=st-1&error=access_denied&iss=https%3A%2F%2Fauth.example.net')
    expect([r.status, await r.text()]).toEqual([409, ACCOUNT_NOT_OFFERED])
  })

  it('a forged return for that purpose makes no session: no state of ours, or another browser\'s', async () => {
    const h = await offerApp()
    await h.start({ purpose: 'sign-in' })
    h.state.offered = false
    expect((await h.back('x', 'state=forged&code=c')).status).toBe(400)
    expect((await h.back('someone-elses')).status).toBe(400)
    expect([h.out.filter(o => o === 'callback'), h.proven]).toEqual([[], []])
  })

  it('the return: the setting made while the account\'s server was being asked still ends it, the same for everyone; a link goes on', async () => {
    const answers = []
    for (const did of [LINKED, 'did:plc:ssssssssssssssssssssssss']) {
      const h = await offerApp()
      h.state.did = did
      h.state.during = () => { h.state.offered = false }
      const r = await h.back(h.flowOf(await h.start({ purpose: 'sign-in' })))
      expect(r.headers.getSetCookie()).toHaveLength(1)
      answers.push(await whole(r))
      expect(h.out).toContain('callback')
      expect(h.proven).toEqual([])
      expect(h.asked.filter(m => m !== 'oauthStores')).toEqual([])
      expect(await h.kept()).toBe(undefined)
      expect(await (await h.back(h.flowOf(await h.start({ purpose: 'link' })))).text()).toBe('ok')
    }
    expect(answers[0]).toMatchObject({ status: 409, body: ACCOUNT_NOT_OFFERED })
    expect(answers[1]).toEqual(answers[0])
  })

  it('link, add-node and withdraw-node go on, start and return', async () => {
    const h = await offerApp()
    h.state.offered = false
    for (const body of [{ purpose: 'link' }, { purpose: 'add-node', node: 'node-one' }, { purpose: 'withdraw-node', node: 'node-one' }]) {
      const started = await h.start({ ...body, handle: 'linked.bsky.social' })
      expect(started.status, body.purpose).toBe(200)
      expect(await (await h.back(h.flowOf(started))).text(), body.purpose).toBe('ok')
    }
    expect(h.proven).toEqual([`link ${LINKED}`, `add-node ${LINKED}`, `withdraw-node ${LINKED}`])
  })

  it('offered: the sign-in goes on as before', async () => {
    const h = await offerApp()
    expect(await (await h.back(h.flowOf(await h.start({ purpose: 'sign-in' })))).text()).toBe('ok')
    expect(h.proven).toEqual([`sign-in ${LINKED}`])
  })

  it('the sentence never names the protocol', () => expect(ACCOUNT_NOT_OFFERED).not.toMatch(/at ?proto/i))
})
