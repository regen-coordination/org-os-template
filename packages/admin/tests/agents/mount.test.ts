import { execFile } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { connect as dial } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import diagnostics from 'node:diagnostics_channel'
import fs, { readdirSync, statSync } from 'node:fs'
import { syncBuiltinESMExports } from 'node:module'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { DatabaseSync } from 'node:sqlite'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanHouses, connect, HOST, HUB, later, MADE, pkce, redeem, refresh, signedIn, startHouse, toConsent } from './house.ts'

// The protocol library inside the house (0.7.10): beside its routes, fetching nothing, pinned, and not loaded while the
// feature is off. From the trial's first, second, sixth (b) and ninth scripts.
const dirs: string[] = []
afterEach(async () => { await cleanHouses(); for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }) })
const appDist = () => { const d = mkdtempSync(join(tmpdir(), 'agm-')); dirs.push(d); writeFileSync(join(d, 'index.html'), '<!doctype html><title>the app</title>'); return d }

describe('beside the house\'s own routes', () => {
  it('they answer as before, and none of the library\'s own addresses is open', async () => {
    const h = await startHouse({ appDist: appDist() })
    expect((await h.call('GET', '/api/session')).json.mode).toBe('hosted')
    for (const p of ['/auth', '/token', '/me', '/jwks', '/reg', '/session/end', '/interaction/x', '/agents', '/agentsmith']) expect([p, (await h.call('GET', p)).text]).toEqual([p, expect.stringContaining('the app')])
    expect((await h.call('POST', '/api/session/email', { form: { address: 'a@example.org' }, headers: { origin: HUB } })).status).toBe(415) // the guard still takes no form
    for (const [m, p] of [['PUT', '/agents/token'], ['GET', '/agents/token'], ['DELETE', '/agents/jwks'], ['POST', '/agents/authorize'], ['PUT', '/agents/consent/abcdefgh1234']] as const) expect([m, p, (await h.call(m, p)).status]).toEqual([m, p, 404])
  })
  it('a page the library writes has the consent page\'s headers, and says it in the house\'s words', async () => {
    const h = await startHouse(), r = await (await h.browser()).go('GET', '/agents/authorize?client_id=nobody')
    expect(r.status).toBe(400); expect(r.text).toContain('This house does not know the agent that sent you here.')
    expect(r.headers['content-security-policy']).toMatch(/frame-ancestors 'none'/); expect([r.headers['x-frame-options'], r.headers['x-content-type-options'], r.headers['cache-control']]).toEqual(['DENY', 'nosniff', 'no-store'])
  })
  it('agents that hang up, then a hundred at once: each gets its own answer, and nothing fails', async () => {
    const h = await startHouse(), failed = vi.spyOn(console, 'error')
    for (let i = 0; i < 15; i++) await new Promise<void>(ok => { const s = dial(h.running.port, '127.0.0.1', () => { s.write(`POST /agents/${i % 2 ? 'token' : 'register'} HTTP/1.1\r\nHost: ${HOST}\r\nContent-Type: application/${i % 2 ? 'x-www-form-urlencoded' : 'json'}\r\nContent-Length: 500\r\n\r\n{`); setTimeout(() => { s.destroy(); ok() }, 4) }) })
    const rs = await Promise.all(Array.from({ length: 100 }, (_, i) => h.call('GET', i % 2 ? '/api/session' : '/agents/jwks')))
    expect(rs.every((r, i) => r.status === 200 && (i % 2 ? r.json.mode === 'hosted' : r.json.keys.length === 1))).toBe(true)
    expect(failed.mock.calls.map(c => String(c[0])).filter(l => /failed|Error/.test(l))).toEqual([])
  })
  it.each([
    ['reading the metadata', 'GET', '/.well-known/oauth-authorization-server', 400, 503], ['reading the keys', 'GET', '/agents/jwks', 400, 429],
    ['asking for tokens', 'POST', '/agents/token', 200, 429], ['asking to sign in', 'GET', '/agents/authorize?client_id=nobody', 40, 429],
  ] as const)('%s, two clients behind one proxy: each has its own allowance, and over it the answer says when to come back', async (_what, method, path, burst, refused) => {
    const h = await startHouse({ env: { ORG_OS_TRUST_PROXY: 'on' } })
    const ask = (from: string) => h.call(method, path, { headers: { 'x-real-ip': from }, ...(method === 'POST' ? { form: { grant_type: 'refresh_token' } } : {}) })
    const first = await Promise.all(Array.from({ length: burst + 60 }, () => ask('192.0.2.1'))), over = first.filter(r => r.status === refused)
    expect(first.filter(r => r.status === (refused === 429 ? 503 : 429))).toHaveLength(0)
    expect(over.length).toBeGreaterThan(0); expect(first.length - over.length).toBeGreaterThanOrEqual(burst)
    if (!path.includes('authorize')) for (const r of over) expect(Number(r.headers['retry-after'])).toBeGreaterThan(0)
    expect((await Promise.all(Array.from({ length: burst - 10 }, () => ask('192.0.2.2')))).filter(r => r.status === 429 || r.status === 503)).toHaveLength(0)
  })
  it('a read of the metadata is refused as a limit, in words nobody takes for an outage; the log counts it as one', async () => {
    const h = await startHouse({ env: { ORG_OS_TRUST_PROXY: 'on' } }), log = vi.mocked(console.log), from = { headers: { 'x-real-ip': '192.0.2.9' } }
    const rs = await Promise.all(Array.from({ length: 460 }, () => h.call('GET', '/.well-known/oauth-authorization-server', from))), no = rs.find(r => r.status === 503)!
    expect(no.json).toEqual({ error: 'temporarily_unavailable', error_description: expect.stringMatching(/^This address has asked too often in a short time\. Nothing is wrong with the server\. Wait \d+ seconds, then try again\.$/) })
    expect(Number(no.headers['retry-after'])).toBeGreaterThan(0); expect(no.headers['cache-control']).toBe('no-store')
    await h.call('GET', '/agents/jwks', from)
    const lines = log.mock.calls.map(c => { try { return JSON.parse(String(c[0])) } catch { return {} } }), limited = lines.filter(l => l.status === 503)
    expect(limited.length).toBe(rs.filter(r => r.status === 503).length); expect(limited.every(l => l.limited === true)).toBe(true)
    expect(lines.filter(l => l.status === 200 && 'limited' in l)).toEqual([])
  })
  it('the metadata and the key set are answered from memory: no file, no store and no signature, however many ask', async () => {
    const h = await startHouse(), { tokens } = await signedIn(h), n = { file: 0, store: 0, signed: 0 }, undo: (() => void)[] = []
    const count = (o: object, k: string, what: keyof typeof n) => { const t = o as Record<string, (...a: unknown[]) => unknown>, was = t[k]!; t[k] = function (this: unknown, ...a) { n[what]++; return was.apply(this, a) }; undo.push(() => { t[k] = was }) }
    for (const k of ['readFileSync', 'readFile', 'statSync', 'lstatSync', 'stat', 'lstat', 'open', 'openSync', 'existsSync', 'readdirSync', 'realpathSync', 'accessSync']) count(fs, k, 'file')
    for (const k of ['readFile', 'stat', 'lstat', 'open', 'access']) count(fs.promises, k, 'file')
    syncBuiltinESMExports()
    count(DatabaseSync.prototype, 'prepare', 'store'); count(DatabaseSync.prototype, 'exec', 'store')
    const statement = Object.getPrototypeOf(new DatabaseSync(':memory:').prepare('SELECT 1')) as object; n.store = 0
    for (const k of ['get', 'all', 'run']) count(statement, k, 'store')
    count(Object.getPrototypeOf(globalThis.crypto.subtle) as object, 'sign', 'signed')
    try {
      expect((await refresh(h, tokens.refresh_token)).status).toBe(200) // the counters count: a renewal does all three
      expect([n.file > 0, n.store > 0, n.signed > 0]).toEqual([true, true, true])
      for (let last = -1; last !== n.file;) { last = n.file; await new Promise(r => setTimeout(r, 400)) } // the house's own work after its start is over
      later(2); for (const p of ['/agents/jwks', '/.well-known/oauth-authorization-server']) await h.call('GET', p) // looked at, and the clock stands still from here
      Object.assign(n, { file: 0, store: 0, signed: 0 })
      const rs = await Promise.all(Array.from({ length: 300 }, (_, i) => h.call(i % 7 ? 'GET' : 'HEAD', i % 2 ? '/agents/jwks' : '/.well-known/oauth-authorization-server')))
      expect(rs.every(r => r.status === 200)).toBe(true); expect(n).toEqual({ file: 0, store: 0, signed: 0 })
      later(4); await Promise.all(Array.from({ length: 50 }, () => h.call('GET', '/.well-known/oauth-authorization-server'))) // a second later the file is looked at again: once, for all
      const once = n.file; expect(once).toBeGreaterThan(0); later(8); await h.call('GET', '/.well-known/oauth-authorization-server'); expect(n.file).toBe(2 * once)
    } finally { for (const f of undo) f(); syncBuiltinESMExports() }
  })
  it.each(['on', 'off'])('an agent that guesses sends its refresh token to POST /token: with the feature %s, nobody reads it, keeps it or logs it', async feature => {
    const h = await startHouse({ appDist: appDist(), ...(feature === 'off' ? { agents: null } : {}) }), marker = `made-up-${feature}-${'k'.repeat(24)}`, unread: unknown[][] = [], said: string[] = []
    // Read when the answer is made; after it, Node and the server's library throw away what nobody read.
    const seen = (m: unknown) => { const { request: q, response: r } = m as { request: IncomingMessage; response: ServerResponse }, end = r.end.bind(r); r.end = ((...a: []) => { unread.push([q.url, q.readableDidRead]); return end(...a) }) as typeof r.end }
    diagnostics.subscribe('http.server.request.start', seen)
    const pipes = [process.stdout, process.stderr].map(s => vi.spyOn(s, 'write').mockImplementation(x => { said.push(String(x)); return true }))
    for (const k of ['info', 'warn', 'debug'] as const) vi.spyOn(console, k).mockImplementation((...a) => { said.push(a.join(' ')) })
    try {
      const asks = [{ form: { grant_type: 'refresh_token', refresh_token: marker, client_id: 'x' } }, { json: { grant_type: 'refresh_token', refresh_token: marker } }]
      const rs = [await h.call('POST', '/token', asks[0]), await h.call('POST', '/token', asks[1])]
      expect(rs.map(r => r.status)).toEqual([415, 404]); for (const r of rs) expect(r.text + JSON.stringify(r.headers)).not.toContain(marker)
      expect(unread).toEqual([['/token', false], ['/token', false]])
    } finally { diagnostics.unsubscribe('http.server.request.start', seen); for (const p of pipes) p.mockRestore() }
    said.push(...[console.log, console.error].flatMap(f => vi.mocked(f).mock.calls.flat().map(String)))
    expect(said.some(l => l.includes('"method":"POST"'))).toBe(true); expect(said.join('\n')).not.toContain(marker)
    const walk = (d: string): string[] => readdirSync(d).flatMap(n => { const p = join(d, n), s = statSync(p); return s.isDirectory() ? walk(p) : [p] })
    const files = [h.repo, h.env.ORG_OS_PRIVATE_DIR!, h.env.ORG_OS_ADMIN_HOME!].flatMap(walk); expect(files.length).toBeGreaterThan(10)
    for (const f of files) expect([f, readFileSync(f).includes(marker)]).toEqual([f, false])
  })
  it('the access log says the address and the status that was sent, and no id, code or person', async () => {
    const lines: string[] = [], log = vi.spyOn(console, 'log').mockImplementation(l => { lines.push(String(l)) }), h = await startHouse(), { c, tokens } = await signedIn(h)
    await refresh(h, 'nonsense'); log.mockRestore()
    const said = lines.filter(l => l.startsWith('{')).map(l => JSON.parse(l) as { method: string; route: string; status: number }).filter(l => l.route.startsWith('/agents')).map(l => `${l.method} ${l.route} ${l.status}`)
    expect(said).toEqual(['GET /agents/authorize 303', 'GET /agents/consent/:id 200', 'POST /agents/consent/:id 303', 'GET /agents/authorize/:id 303', 'POST /agents/token 200', 'POST /agents/token 400'])
    for (const s of [c.code, c.at!.split('/').at(-1)!, tokens.refresh_token, 'ana']) expect(lines.join('\n')).not.toContain(s)
  })
})

describe('what it may not do', () => {
  it('it fetches nothing, in a whole sign-in and for an agent that names addresses to read', async () => {
    const fetched = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('no network in this test')), h = await startHouse(), { b, tokens } = await signedIn(h); await refresh(h, tokens.refresh_token)
    const more = { sector_identifier_uri: 'https://inside.example.com/s', jwks_uri: 'https://inside.example.com/k', request_uris: ['https://inside.example.com/r'] }
    const id = (await h.call('POST', '/agents/register', { json: { client_name: 'x', redirect_uris: ['https://agent.example.com/cb'], ...more } })).json.client_id
    const q = { client_id: id, redirect_uri: 'https://agent.example.com/cb' }; expect((await redeem(h, await connect(b, q), q)).status).toBe(200)
    await toConsent(b, { ...MADE, code_challenge: pkce().challenge, request_uri: 'https://inside.example.com/r' })
    expect(fetched).not.toHaveBeenCalled()
  })
  it('it is one exact version, with no install script anywhere in what it brings', () => {
    const root = new URL('../../', import.meta.url), pkg = JSON.parse(readFileSync(new URL('package.json', root), 'utf8')), lock = JSON.parse(readFileSync(new URL('package-lock.json', root), 'utf8')).packages as Record<string, { version: string; dependencies?: Record<string, string>; hasInstallScript?: boolean }>
    expect(pkg.dependencies['oidc-provider']).toBe('9.16.3'); expect(lock['node_modules/oidc-provider']!.version).toBe('9.16.3')
    const seen = new Set<string>(), walk = (at: string) => {
      if (seen.has(at)) return; seen.add(at)
      for (const d of Object.keys(lock[at]!.dependencies ?? {})) { let from = at; while (!lock[`${from}/node_modules/${d}`] && from.includes('/node_modules/')) from = from.slice(0, from.lastIndexOf('/node_modules/')); walk(lock[`${from}/node_modules/${d}`] ? `${from}/node_modules/${d}` : `node_modules/${d}`) }
    }
    walk('node_modules/oidc-provider'); expect(seen.size).toBeGreaterThan(20); expect([...seen].filter(k => lock[k]!.hasInstallScript)).toEqual([])
  })
  it('a house without the file never loads a line of it', async () => {
    const files = async (agents: string | null | undefined) => {
      const h = await startHouse(agents === undefined ? {} : { agents }), env = { ...process.env, ...h.env, ORG_OS_PRIVATE_DIR: mkdtempSync(join(tmpdir(), 'agl-')) }; dirs.push(env.ORG_OS_PRIVATE_DIR)
      const { stdout } = await promisify(execFile)(process.execPath, ['--import', 'tsx', fileURLToPath(new URL('./loaded.mts', import.meta.url)), h.repo], { env })
      return (JSON.parse(stdout.trim().split('\n').at(-1)!) as { files: number }).files
    }
    expect(await files(null)).toBe(0); expect(await files('ways: [')).toBe(0); expect(await files(undefined)).toBeGreaterThan(50)
  })
})
