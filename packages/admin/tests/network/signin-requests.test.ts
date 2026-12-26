// The requests AT Proto's own client makes for a sign-in (0.7.9): each goes through AT Proto's own guard
// (`safeFetchWrap`), the GETs that find an account's server and the POSTs that speak to it alike. The real client runs
// here, as the Hub mounts it. Names are answered by this file, and whatever address a connection is let through to, it is
// one local server on this machine that takes it; what is recorded is that address. Synthetic names only.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import dns from 'node:dns'
import net from 'node:net'
import tls from 'node:tls'
import { createServer, type Server } from 'node:http'
import { syncBuiltinESMExports } from 'node:module'
import { generateKeyPairSync } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Hono } from 'hono'
import { FLOW_COOKIE, accountFetch, mountAtproto, readAtprotoConfig, type AtprotoConfig } from '../../server/session/atproto.ts'
import { openPrivateStore, type PrivateStore } from '../../server/private/store.ts'
import { makeFixtureRepo } from '../fixtures.ts'

const PUBLIC = '93.184.216.34'
const INSIDE = ['127.0.0.1', '10.0.0.7', '169.254.169.254', '::1', '::ffff:127.0.0.1', 'fd00::1']
const HANDLE = 'org.example-one.org', WEB = 'id.example-two.org', HOST = 'pds.example-three.org', AUTH = 'auth.example-four.org', FAR = 'far.example-five.org'
const PLC = 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa'

interface Page { status?: number; body?: unknown; to?: string; /** Its length said in the headers. */ measured?: boolean; endless?: { status: number; headers?: Record<string, string> } }
let server: Server, port = 0
let pages: Record<string, Page> = {}
/** What each name resolves to, one answer after another; the last one stays. */
let names: Record<string, string[]> = {}
/** The addresses connected to, and the requests that arrived (`<method> <host><path>`). */
let connected: string[] = [], asked: string[] = []
/** The connections on which an answer that never ends was begun, while they are open. */
const holding = new Set<net.Socket>()

type Found = { address: string; family: number }[]
const answer = (host: string): Found => {
  const list = names[host]
  if (!list) throw Object.assign(new Error(`ENOTFOUND ${host}`), { code: 'ENOTFOUND' })
  const address = list.length > 1 ? list.shift()! : list[0]!
  return [{ address, family: net.isIP(address) }]
}
const lookup = (host: string, o: { all?: boolean } | undefined, cb: (e: Error | null, a?: unknown, f?: number) => void) => {
  let found: Found
  try { found = answer(host) } catch (err) { cb(err as Error); return }
  if (o?.all) cb(null, found); else cb(null, found[0]!.address, found[0]!.family)
}
/** `tls.connect` and `net.connect` as this machine can serve them: the caller's own lookup asked at the connection (none
 *  for an address written as a number, as in Node), then the local server whatever address it let through. */
const dial = (event: 'secureConnect' | null) => (o: { host?: string; hostname?: string; lookup?: typeof lookup }) => {
  const socket = new net.Socket()
  const host = String(o.host ?? o.hostname).replace(/^\[|\]$/g, '')
  if (event) socket.once('connect', () => socket.emit(event))
  const to = (address: string) => { connected.push(address); socket.connect(port, '127.0.0.1') }
  if (net.isIP(host)) to(host)
  else (o.lookup ?? lookup)(host, { all: true }, (err, found) => { if (err) socket.destroy(err); else to((found as Found)[0]!.address) })
  return socket
}

const real = { lookup: dns.lookup, resolveTxt: dns.promises.resolveTxt, resolver: dns.promises.Resolver.prototype.resolveTxt, tls: tls.connect, net: net.connect }
beforeAll(async () => {
  server = createServer((q, r) => {
    const at = `${q.headers.host}${decodeURIComponent(q.url!)}`
    asked.push(`${q.method} ${at}`)
    q.resume()
    const page = pages[at]
    if (page?.endless) { holding.add(q.socket); q.socket.once('close', () => holding.delete(q.socket)); r.writeHead(page.endless.status, { 'content-type': 'application/json', ...page.endless.headers }); r.write('{'); return }
    if (page?.to) { r.writeHead(307, { location: page.to }); r.end(); return }
    const text = typeof page?.body === 'string' ? page.body : JSON.stringify(page?.body ?? {})
    r.writeHead(page ? page.status ?? 200 : 404, { 'content-type': typeof page?.body === 'string' ? 'text/plain' : 'application/json', ...(page?.measured ? { 'content-length': String(Buffer.byteLength(text)) } : {}) })
    r.end(text)
  })
  await new Promise<void>(done => server.listen(0, '127.0.0.1', done))
  port = (server.address() as net.AddressInfo).port
  const none = async () => { throw Object.assign(new Error('ENOTFOUND'), { code: 'ENOTFOUND' }) }
  Object.assign(dns, { lookup }); Object.assign(dns.promises, { resolveTxt: none }); Object.assign(dns.promises.Resolver.prototype, { resolveTxt: none })
  Object.assign(tls, { connect: dial('secureConnect') }); Object.assign(net, { connect: dial(null) })
  syncBuiltinESMExports()
})
afterAll(async () => {
  Object.assign(dns, { lookup: real.lookup }); Object.assign(dns.promises, { resolveTxt: real.resolveTxt }); Object.assign(dns.promises.Resolver.prototype, { resolveTxt: real.resolver })
  Object.assign(tls, { connect: real.tls }); Object.assign(net, { connect: real.net })
  syncBuiltinESMExports()
  server.closeAllConnections()
  await new Promise(done => server.close(done))
})
const open: PrivateStore[] = [], dirs: string[] = []
beforeEach(() => { connected = []; asked = [] })
afterEach(() => {
  for (const s of open.splice(0)) s.close()
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true })
  server.closeAllConnections()
})
const outside = () => connected.filter(a => a !== PUBLIC)

/** An Example account and the server it signs in at. */
function account(o: { did?: string; host?: string; auth?: string; ends?: Partial<Record<'par' | 'token' | 'revoke', string>> } = {}): void {
  const did = o.did ?? PLC, host = o.host ?? `https://${HOST}`, auth = o.auth ?? `https://${AUTH}`
  names = Object.fromEntries([HANDLE, WEB, HOST, AUTH, FAR, 'plc.directory', 'inside.example-six.org'].map(n => [n, [n.startsWith('inside') ? '10.0.0.7' : PUBLIC]]))
  const doc = { '@context': ['https://www.w3.org/ns/did/v1'], id: did, alsoKnownAs: [`at://${HANDLE}`], service: [{ id: '#atproto_pds', type: 'AtprotoPersonalDataServer', serviceEndpoint: host }] }
  const at = (url: string) => url.replace('https://', '')
  const end = { par: `${auth}/oauth/par`, token: `${auth}/oauth/token`, revoke: `${auth}/oauth/revoke`, ...o.ends }
  pages = {
    [`${HANDLE}/.well-known/atproto-did`]: { body: did },
    [`plc.directory/${PLC}`]: { body: doc },
    [`${did.startsWith('did:web:') ? did.slice(8) : WEB}/.well-known/did.json`]: { body: doc },
    [`${at(host)}/.well-known/oauth-protected-resource`]: { body: { resource: host, authorization_servers: [auth] } },
    [`${at(auth)}/.well-known/oauth-authorization-server`]: { body: {
      issuer: auth, authorization_endpoint: `${auth}/oauth/authorize`, token_endpoint: end.token, revocation_endpoint: end.revoke,
      pushed_authorization_request_endpoint: end.par, require_pushed_authorization_requests: true, client_id_metadata_document_supported: true,
      authorization_response_iss_parameter_supported: true, scopes_supported: ['atproto'], response_types_supported: ['code'], grant_types_supported: ['authorization_code', 'refresh_token'],
      code_challenge_methods_supported: ['S256'], dpop_signing_alg_values_supported: ['ES256'],
      token_endpoint_auth_methods_supported: ['none', 'private_key_jwt'], token_endpoint_auth_signing_alg_values_supported: ['ES256'],
    } },
    [at(end.par)]: { status: 201, body: { request_uri: 'urn:ietf:params:oauth:request_uri:example', expires_in: 300 } },
    [at(end.token)]: { body: { access_token: 'example-access', token_type: 'DPoP', scope: 'atproto', sub: did, expires_in: 3600 } },
    [at(end.revoke)]: { body: {} },
  }
}

const HOSTED = () => (readAtprotoConfig({ HOUSE_ATPROTO_PRIVATE_JWK: JSON.stringify({ ...generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey.export({ format: 'jwk' }), kid: 'k1' }) },
  { hosted: true, origin: 'https://hub.example.org' }) as { config: AtprotoConfig }).config
const LOCAL = () => (readAtprotoConfig({}, { hosted: false, origin: 'http://localhost:4419' }) as { config: AtprotoConfig }).config
/** The Hub's two routes over a fresh client, and a round trip through them as a browser makes it. */
async function hub(config = HOSTED(), fetch?: typeof globalThis.fetch) {
  const repo = makeFixtureRepo(), dir = mkdtempSync(join(tmpdir(), 'signin-requests-')); dirs.push(repo, dir)
  const store = await openPrivateStore(repo, { dir }); open.push(store)
  const a = new Hono(), proven: string[] = []
  mountAtproto(a, { config, store, hosted: config.kind === 'confidential', personOf: () => null, ...(fetch ? { fetch } : {}), onIdentity: { 'add-node': (c, who) => { proven.push(`${who.did} ${who.handle}`); return c.text('ok') } } })
  // The state the client sent to the server, which a browser would bring back.
  const states: string[] = [], put = store.oauthStores.bind(store)
  store.oauthStores = () => { const s = put(); const set = s.stateStore.set.bind(s.stateStore); return { ...s, stateStore: { ...s.stateStore, set: async (k: string, v: never) => { states.push(k); return set(k, v) }, get: s.stateStore.get.bind(s.stateStore), del: s.stateStore.del.bind(s.stateStore) } } as never }
  const start = async () => {
    const r = await a.request('/api/session/atproto/start', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ purpose: 'add-node', node: 'n1', handle: HANDLE }) })
    return { status: r.status, body: await r.json() as { url?: string; error?: string }, flow: /^atproto_flow=([^;]+)/.exec(r.headers.getSetCookie()[0] ?? '')?.[1] }
  }
  const back = async (flow: string, auth = `https://${AUTH}`) => {
    const r = await a.request(`/api/session/atproto/callback?state=${states.at(-1)}&code=c&iss=${encodeURIComponent(auth)}`, { headers: { cookie: `${FLOW_COOKIE}=${flow}` } })
    return { status: r.status, text: await r.text() }
  }
  return { start, back, proven }
}
/** A whole round trip: what the start said, and what the return said when there was one. */
async function trip(h?: Awaited<ReturnType<typeof hub>>) {
  // Nothing kept from the trip before: each connection is asked for anew.
  server.closeAllConnections()
  await new Promise(done => setTimeout(done, 10))
  const at = h ?? await hub()
  const s = await at.start()
  return s.status === 200 ? { start: 200, back: await at.back(s.flow!), proven: at.proven } : { start: s.status, said: s.body.error }
}

/** Each request the client makes to an address an account chooses: how the account names it, and what it is. */
const STEPS: Record<string, { host: string; set: (url: string) => Parameters<typeof account>[0]; page: string; at: 'start' | 'return' | 'after' }> = {
  'GET the handle\'s answer': { host: HANDLE, set: () => ({}), page: `${HANDLE}/.well-known/atproto-did`, at: 'start' },
  'GET the did:web document': { host: WEB, set: u => ({ did: `did:web:${u.replace('https://', '').replace(':', '%3A')}` }), page: `${WEB}/.well-known/did.json`, at: 'start' },
  'GET the account\'s host': { host: HOST, set: u => ({ host: u }), page: `${HOST}/.well-known/oauth-protected-resource`, at: 'start' },
  'GET its sign-in server': { host: AUTH, set: u => ({ auth: u }), page: `${AUTH}/.well-known/oauth-authorization-server`, at: 'start' },
  'POST the request': { host: FAR, set: u => ({ ends: { par: `${u}/par` } }), page: `${FAR}/par`, at: 'start' },
  'POST the exchange': { host: FAR, set: u => ({ ends: { token: `${u}/token` } }), page: `${FAR}/token`, at: 'return' },
  'POST the sign-out': { host: FAR, set: u => ({ ends: { revoke: `${u}/revoke` } }), page: `${FAR}/revoke`, at: 'after' },
}
const NONE = `No Bluesky or Certified account answers to ${HANDLE}. Check the handle and try again.`
const expected = (at: 'start' | 'return' | 'after') => at === 'start' ? { start: 400, said: NONE }
  : at === 'return' ? { start: 200, back: { status: 400, text: expect.stringMatching(/did not complete/) }, proven: [] }
    : { start: 200, back: { status: 200, text: 'ok' }, proven: [`${PLC} ${HANDLE}`] }

describe('the sign-in client\'s own requests', () => {
  it('a real account\'s shape goes through, hosted and on a local Hub: did:plc and did:web, four GETs and three POSTs', async () => {
    for (const config of [HOSTED(), LOCAL()]) {
      for (const did of [PLC, `did:web:${WEB}`]) {
        account({ did }); connected = []; asked = []
        expect(await trip(await hub(config))).toEqual({ start: 200, back: { status: 200, text: 'ok' }, proven: [`${did} ${HANDLE}`] })
        for (const line of [`GET ${HOST}/.well-known/oauth-protected-resource`, `GET ${AUTH}/.well-known/oauth-authorization-server`, `POST ${AUTH}/oauth/par`, `POST ${AUTH}/oauth/token`, `POST ${AUTH}/oauth/revoke`]) expect(asked).toContain(line)
        expect(outside()).toEqual([])
      }
    }
  })
  for (const [what, step] of Object.entries(STEPS)) {
    describe(what, () => {
      const url = `https://${step.host}`
      it('a name that is not public: no connection to it', async () => {
        for (const address of INSIDE) {
          account(step.set(url)); names[step.host] = [address]; connected = []; asked = []
          expect([address, await trip(), outside(), asked.filter(a => a.includes(step.page))]).toEqual([address, expected(step.at), [], []])
        }
      })
      it('a name that changes its address: connected to only at a public one', async () => {
        for (const list of [[PUBLIC, '127.0.0.1'], ['127.0.0.1', PUBLIC]]) {
          account(step.set(url)); names[step.host] = [...list]; connected = []
          await trip()
          expect([list, outside()]).toEqual([list, []])
        }
      })
      if (step.host !== HANDLE) {
        it('a number, or a port of its own: no connection to it', async () => {
          for (const host of ['https://93.184.216.35', 'https://[2606:2800:220:1::1]', 'https://127.0.0.1', 'https://10.0.0.7', 'https://127.1', 'https://2130706433', 'https://[::1]', 'https://[::ffff:7f00:1]', 'https://10.0.0.7:8443', `https://${step.host}:8443`]) {
            if (step.page.endsWith('did.json') && host.includes('[')) continue // no did:web is written so
            account(step.set(host)); connected = []; asked = []
            const got = await trip()
            expect([host, outside(), asked.filter(a => a.includes(':8443'))]).toEqual([host, [], []])
            // The client itself refuses some of these where the server's description names them, at the start.
            if (got.start !== 400) expect([host, got]).toEqual([host, expected(step.at)])
          }
        })
      }
      it('a redirect, at each hop: no connection to a place that is not public', async () => {
        for (const to of ['https://inside.example-six.org/x', 'https://127.0.0.1/x', 'https://10.0.0.7:8443/x', `https://${WEB}:8443/x`, 'http://inside.example-six.org/x', 'http://127.0.0.1/x', `http://${FAR}/plain`, 'https://93.184.216.35/x']) {
          for (const hops of [[to], [`https://${FAR}/hop`, to]]) {
            account(step.set(url)); connected = []; asked = []
            pages[step.page] = { to: hops[0]! }
            if (hops[1]) pages[`${FAR}/hop`] = { to: hops[1] }
            const got = await trip()
            expect([hops, got, outside(), asked.filter(a => /inside|127\.0|10\.0|8443|plain|216\.35/.test(a))]).toEqual([hops, expected(step.at), [], []])
          }
        }
      }, 30_000)
      if (step.at !== 'after' && step.host !== HANDLE) { // what the sign-out answers is not read; the handle's answer is one short line
        it('an answer over 512 KB is not taken, whether or not it says its length; one under it is', async () => {
          for (const measured of [true, false]) {
            for (const [size, taken] of [[500 * 1024, true], [530 * 1024, false]] as const) {
              account(step.set(url))
              const page = pages[step.page]!
              pages[step.page] = { ...page, body: { ...page.body as object, pad: 'x'.repeat(size) }, measured }
              const got = await trip()
              if (taken) expect([measured, size, got]).toMatchObject([measured, size, { start: 200, back: { status: 200, text: 'ok' } }])
              else expect([measured, size, got]).toEqual([measured, size, expected(step.at)])
            }
          }
        })
      }
      it('an answer that never ends is cut, and its connection closed', async () => {
        for (const endless of [{ status: 200 }, { status: 404 }, { status: 200, headers: { 'content-length': '50000000' } }]) {
          account(step.set(url)); pages[step.page] = { endless }; asked = []
          const got = await trip(await hub(HOSTED(), accountFetch({ timeout: 250 })))
          expect([endless, got]).toEqual([endless, expected(step.at)])
          expect(asked.some(a => a.endsWith(step.page))).toBe(true)
          for (let i = 0; i < 60 && holding.size > 0; i++) await new Promise(done => setTimeout(done, 25))
          expect([endless, holding.size]).toEqual([endless, 0])
        }
      }, 30_000)
    })
  }
  it('as the Hub makes it, the client waits 10 seconds for an answer to end, and no longer', async () => {
    account(); pages[`${HOST}/.well-known/oauth-protected-resource`] = { endless: { status: 200 } }
    const h = await hub()
    const turns = async (n = 50) => { for (let i = 0; i < n; i++) await new Promise(done => setImmediate(done)) }
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      let answered: number | null = null
      const start = h.start().then(r => { answered = r.status })
      while (holding.size === 0) await turns(1)
      await turns()
      await vi.advanceTimersByTimeAsync(9_990)
      await turns()
      expect([answered, holding.size]).toEqual([null, 1])
      await vi.advanceTimersByTimeAsync(10)
      await start
      expect(answered).toBe(400)
      for (let i = 0; i < 200 && holding.size > 0; i++) await turns()
      expect(holding.size).toBe(0)
    } finally { vi.useRealTimers() }
  }, 20_000)
})
