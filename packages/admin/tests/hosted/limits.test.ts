// Rate limits when hosted (L9 spec §5.9, §10 `RATE`; Q-L9-7). In memory, token buckets per key, at most 10,000 keys.
// The client address is X-Real-IP only with ORG_OS_TRUST_PROXY on, else the socket's peer. A fresh fixture repository
// for the server test, no network (ruling S13). Addresses are documentation ranges (RFC 5737).
import { describe, it, expect, afterEach, vi } from 'vitest'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Hono } from 'hono'
import { WebSocket } from 'ws'
import { makeFixtureRepo, removeFixtureRepo } from '../fixtures.ts'
import { Buckets, clientAddress, countedAs, RATE, rateLimits, upgradeAddress, WS_PER_ADDRESS } from '../../server/hosted/limits.ts'
import { readHostedConfig, type HostedConfig } from '../../server/hosted/config.ts'
import { startServer, type Running } from '../../server/serve.ts'
import { createSession } from '../../server/session/sessions.ts'
import { cleanHouses, http, startHouse } from '../agents/house.ts'

const savedEnv = { ...process.env }
const restoreEnv = () => { for (const k of Object.keys(process.env)) if (!(k in savedEnv)) delete process.env[k]; Object.assign(process.env, savedEnv) }
afterEach(restoreEnv)

const A = '192.0.2.10', B = '198.51.100.20'

function app(o: { trustProxy?: boolean; now?: () => number; live?: (cookie: string | undefined) => boolean } = {}): Hono {
  const a = new Hono()
  a.use('*', rateLimits({ trustProxy: o.trustProxy ?? true, live: o.live ?? (() => true), ...(o.now ? { now: o.now } : {}) }))
  a.post('/api/session/nonce', c => c.json({ nonce: 'n' }))
  a.post('/api/session', c => c.json({ ok: true }))
  a.post('/api/session/atproto/start', c => c.json({ url: 'https://x.example/' }))
  a.get('/api/proposals/:id', c => c.json({ id: c.req.param('id') }))
  a.put('/api/registries/:name/:id', c => c.json({ ok: true }))
  return a
}
const from = (ip: string, extra: Record<string, string> = {}) => ({ 'x-real-ip': ip, ...extra })

describe('Buckets', () => {
  it('a bucket holds its burst, refills at its rate, and says how long to wait', () => {
    let t = 0
    const b = new Buckets({ ratePerMin: 10, burst: 5, now: () => t })
    for (let i = 0; i < 5; i++) expect(b.take('k')).toEqual({ ok: true })
    expect(b.take('k')).toEqual({ ok: false, retryAfterS: 6 })
    t += 6_000
    expect(b.take('k')).toEqual({ ok: true })
    expect(b.take('k')).toEqual({ ok: false, retryAfterS: 6 })
    t += 3_000
    expect(b.take('k')).toEqual({ ok: false, retryAfterS: 3 })
  })

  it('10,001 keys keep at most 10,000: the least recently used goes', () => {
    const b = new Buckets({ ratePerMin: 10, burst: 1, now: () => 0 })
    b.take('k-0')
    for (let i = 1; i <= 10_000; i++) b.take(`k-${i}`)
    expect(b.size).toBe(10_000)
    expect(b.take('k-0')).toEqual({ ok: true }) // dropped, so a fresh bucket
    expect(b.take('k-10000')).toMatchObject({ ok: false })
    const small = new Buckets({ ratePerMin: 10, burst: 1, maxKeys: 2, now: () => 0 })
    small.take('a'); small.take('b'); small.take('a'); small.take('c') // b is the least recently used
    expect(small.take('a')).toMatchObject({ ok: false })
    expect(small.take('b')).toEqual({ ok: true })
  })
})

describe('an address as the limits count it', () => {
  it.each([
    ['192.0.2.10', '192.0.2.10'], ['::ffff:192.0.2.10', '192.0.2.10'], ['::FFFF:c000:20a', '192.0.2.10'], ['2001:db8:1:2:3:4:5:6', '2001:db8:1:2'], ['2001:DB8:1:2::9', '2001:db8:1:2'],
    ['2001:db8::1', '2001:db8:0:0'], ['::1', '0:0:0:0'], ['fe80::1%en0', 'fe80:0:0:0'], ['2001:db8:0:0:1::', '2001:db8:0:0'], ['2001:db8::192.0.2.1', '2001:db8:0:0'], ['unknown', 'unknown'], ['not:an:address', 'not:an:address'], ['', ''],
  ])('%s is %s', (address, as) => { expect(countedAs(address)).toBe(as) })
  it('for a socket of the live updates as for a request, from the proxy or not', () => {
    const at = (real: string | undefined, peer: string, trust: boolean) => upgradeAddress({ headers: real ? { 'x-real-ip': real } : {}, socket: { remoteAddress: peer } } as never, trust)
    expect([at('2001:db8:1:2::9', B, true), at('2001:db8:1:2::9', B, false), at(undefined, '2001:db8:3:4::1', true)]).toEqual(['2001:db8:1:2', B, '2001:db8:3:4'])
  })
})

describe('rateLimits', () => {
  it.each(['/api/session/nonce', '/api/session', '/api/session/atproto/start'])('%s: a hundred addresses of one IPv6 network have one allowance, and the next network its own', async path => {
    const a = app({ now: () => 0 }), ask = (ip: string) => a.request(path, { method: 'POST', headers: from(ip) }); let ok = 0
    for (let i = 1; i <= 100; i++) if ((await ask(`2001:db8:1:1::${i.toString(16)}`)).status === 200) ok++
    expect(ok).toBe(5); expect((await ask('2001:db8:1:2::1')).status).toBe(200)
  })
  it('reads and writes too', async () => {
    const a = app({ now: () => 0 }), seen = { GET: 0, PUT: 0 }
    for (let i = 1; i <= 200; i++) for (const method of ['GET', 'PUT'] as const) if ((await a.request(method === 'GET' ? '/api/proposals/1' : '/api/registries/a/b', { method, headers: from(`2001:db8:1:1::${i.toString(16)}`) })).status === 200) seen[method]++
    expect(seen).toEqual({ GET: 100, PUT: 20 })
  })
  it('the 11th nonce from one address in a minute is 429 with Retry-After and RATE(n) verbatim; another address is not affected', async () => {
    const a = app({ now: () => 0 })
    const statuses: number[] = []
    let last: Response | null = null
    for (let i = 0; i < 11; i++) {
      last = await a.request('/api/session/nonce', { method: 'POST', headers: from(A) })
      statuses.push(last.status)
    }
    expect(statuses.slice(0, 5)).toEqual([200, 200, 200, 200, 200]) // the burst
    expect(statuses[10]).toBe(429)
    expect(last!.headers.get('retry-after')).toBe('6')
    expect(await last!.json()).toEqual({ error: 'Too many requests from here in a short time. Wait 6 seconds, then try again.', code: 'RATE' })
    expect(RATE(6)).toBe('Too many requests from here in a short time. Wait 6 seconds, then try again.')
    expect((await a.request('/api/session/nonce', { method: 'POST', headers: from(B) })).status).toBe(200)
    // sign-in has its own bucket: the nonce's being spent does not spend it
    expect((await a.request('/api/session', { method: 'POST', headers: from(A) })).status).toBe(200)
  })

  // refi-dao-os network app spec §5.1 (B2): starting a Bluesky or Certified sign-in makes the Hub call another server,
  // so it is held to the sign-in's rate per address (10/min, burst 5), in a bucket of its own.
  it('the 6th AT Proto sign-in start from one address at once is 429; the nonce\'s bucket is not spent by it', async () => {
    const a = app({ now: () => 0 })
    const statuses: number[] = []
    for (let i = 0; i < 6; i++) statuses.push((await a.request('/api/session/atproto/start', { method: 'POST', headers: from(A) })).status)
    expect(statuses).toEqual([200, 200, 200, 200, 200, 429])
    expect((await a.request('/api/session/atproto/start', { method: 'POST', headers: from(B) })).status).toBe(200)
    expect((await a.request('/api/session/nonce', { method: 'POST', headers: from(A) })).status).toBe(200)
  })

  it('a made-up cookie opens no allowance of its own: writes with one count by the address too', async () => {
    const a = app({ now: () => 0, live: c => c === '__Host-house_session=real' }), put = async (ip: string, token: string) => (await a.request('/api/registries/projects/p-1', { method: 'PUT', headers: from(ip, { cookie: `__Host-house_session=${token}` }) })).status
    let ok = 0; for (let i = 0; i < 60; i++) if (await put(A, `made-up-${i}`) === 200) ok++
    expect(ok).toBe(20); expect(await put(A, 'real')).toBe(200); expect(await put(B, 'made-up-x')).toBe(200)
  })
  it('writes are limited per session, reads per address', async () => {
    const a = app({ now: () => 0 })
    const put = (ip: string, token: string) => a.request('/api/registries/projects/p-1', { method: 'PUT', headers: from(ip, { cookie: `__Host-house_session=${token}` }) })
    // one session from two addresses shares its 20
    for (let i = 0; i < 10; i++) expect((await put(A, 'SENTINEL-token-1')).status).toBe(200)
    for (let i = 0; i < 10; i++) expect((await put(B, 'SENTINEL-token-1')).status).toBe(200)
    expect((await put(A, 'SENTINEL-token-1')).status).toBe(429)
    // another session from the same address has its own
    expect((await put(A, 'SENTINEL-token-2')).status).toBe(200)
    // reads: 100 from one address, then refused; the same address's writes are not spent by them
    for (let i = 0; i < 100; i++) expect((await a.request(`/api/proposals/p-${i}`, { headers: from(B) })).status).toBe(200)
    expect((await a.request('/api/proposals/p-x', { headers: from(B) })).status).toBe(429)
    expect((await a.request('/api/proposals/p-x', { headers: from(A) })).status).toBe(200)
    expect((await put(B, 'SENTINEL-token-3')).status).toBe(200)
  })

  it('X-Real-IP is read only with trustProxy', async () => {
    const socket = (ip: string) => ({ incoming: { socket: { remoteAddress: ip } } })
    const off = app({ trustProxy: false, now: () => 0 })
    for (let i = 0; i < 5; i++) {
      // a different X-Real-IP each time, one socket peer: one bucket
      expect((await off.request('/api/session/nonce', { method: 'POST', headers: from(`203.0.113.${i}`) }, socket(A))).status).toBe(200)
    }
    expect((await off.request('/api/session/nonce', { method: 'POST', headers: from('203.0.113.99') }, socket(A))).status).toBe(429)
    expect((await off.request('/api/session/nonce', { method: 'POST' }, socket(B))).status).toBe(200)
    const c = (headers: Record<string, string>, env: unknown, trust: boolean) => {
      let seen = ''
      const h = new Hono()
      h.get('/', ctx => { seen = clientAddress(ctx, trust); return ctx.text('') })
      return Promise.resolve(h.request('/', { headers }, env)).then(() => seen)
    }
    expect(await c(from(B), socket(A), true)).toBe(B)
    expect(await c(from(B), socket(A), false)).toBe(A)
    expect(await c({}, socket(A), true)).toBe(A) // no header: the peer
  })
})

describe('the WebSocket cap (a real hosted server)', () => {
  let repo: string
  let server: Running | null = null
  const sockets: WebSocket[] = []
  afterEach(async () => {
    for (const s of sockets.splice(0)) s.terminate()
    await server?.close(); server = null; removeFixtureRepo(repo)
  })

  function config(): HostedConfig {
    const r = readHostedConfig({ ORG_OS_PUBLIC_ORIGIN: 'https://hub.example.org', ORG_OS_BIND: '127.0.0.1', ORG_OS_PRIVATE_DIR: process.env.ORG_OS_PRIVATE_DIR! }, '/work/instance')
    if (!('config' in r)) throw new Error(r.refuse)
    return r.config
  }
  function upgrade(ip: string): Promise<string> {
    const ws = new WebSocket(`ws://127.0.0.1:${server!.port}/api/events`, { headers: { host: 'hub.example.org', origin: 'https://hub.example.org', 'x-real-ip': ip } })
    sockets.push(ws)
    return new Promise<string>(resolve => {
      ws.on('open', () => resolve('opened'))
      ws.on('unexpected-response', (_req, res) => resolve(`refused ${res.statusCode}`))
      ws.on('error', () => resolve('error'))
    })
  }

  it('the 11th WebSocket from one address is refused; another address opens; a closed one frees its place', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.spyOn(console, 'log').mockImplementation(() => {})
    repo = makeFixtureRepo()
    const appDist = join(repo, '.dist'); mkdirSync(appDist)
    writeFileSync(join(appDist, 'index.html'), '<!doctype html><title>admin</title>')
    server = await startServer({ repo, port: 0, appDist, hosted: true, hostedConfig: config(), fetch: async () => { throw new Error('no network in this test') } })
    expect(WS_PER_ADDRESS).toBe(10)
    for (let i = 0; i < 10; i++) expect(await upgrade(A)).toBe('opened')
    expect(await upgrade(A)).toBe('refused 429')
    // Its page still opens and reads by ordinary requests (0.7.10, Ruling 11).
    for (const path of ['/', '/api/status', '/api/resources']) expect([path, (await http(server.port, 'GET', path, { headers: { 'x-real-ip': A } })).status]).toEqual([path, 200])
    expect(await upgrade(B)).toBe('opened')
    const first = sockets[0]!
    await new Promise<void>(done => { first.on('close', () => done()); first.close() })
    for (let i = 0; i < 50 && (await upgrade(A)) !== 'opened'; i++) await new Promise(r => setTimeout(r, 20))
    expect(await upgrade(A)).toBe('refused 429')
  })
})

describe('the hosted server asks its own store whether a cookie is a session (0.7.10)', () => {
  afterEach(cleanHouses)
  it('a new made-up cookie each time: 401 twenty times, then 429; a live session at the same address goes on', async () => {
    const h = await startHouse({ env: { ORG_OS_TRUST_PROXY: '1' } }), post = async (token: string) => (await h.call('POST', '/api/proposals', { json: {}, headers: { 'x-real-ip': '192.0.2.1', cookie: `__Host-house_session=${token}` } })).status
    const { token } = await createSession(h.running.privateStore!, 'eip155:42220:0x0000000000000000000000000000000000000001', () => new Date()), seen: number[] = []; for (let i = 0; i < 40; i++) seen.push(await post(`made-up-${i}`))
    expect([seen.filter(s => s === 401).length, seen.filter(s => s === 429).length]).toEqual([20, 20]); expect(await post(token)).not.toBe(429)
  })
})
