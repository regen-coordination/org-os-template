import { execFile, execFileSync, spawn } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { request as httpRequest, type IncomingHttpHeaders } from 'node:http'
import { request as httpsRequest } from 'node:https'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { oneTimeLink, startTestHouse, type TestHouse } from '../../scripts/house-agents-test.ts'
import { verifyAccess } from '../../lib/house-tokens.mjs'
import { cleanHouses, later, LIBRARY, parts, pkce } from './house.ts'

// npm run house:agents-test: the house other tabs and other services test against, on this machine only.
const dirs: string[] = []; let house: TestHouse | null = null
const saved = { ...process.env }
afterEach(async () => {
  await house?.close(); house = null
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true })
  await cleanHouses()
  for (const k of Object.keys(process.env)) if (!(k in saved)) delete process.env[k]
  Object.assign(process.env, saved)
})
const folder = () => { const d = mkdtempSync(join(tmpdir(), 'ath-')); dirs.push(d); return join(d, 'house') }
const port = () => 20_000 + Math.floor(Math.random() * 20_000)

/** A whole sign-in as one of the people, over plain fetch, with a jar of name=value. */
async function connect(h: TestHouse, who: string, resource: string, answer = 'yes') {
  const jar = new Map<string, string>()
  const go = async (to: string, o: RequestInit = {}) => {
    const r = await fetch(new URL(to, h.issuer), { redirect: 'manual', ...o, headers: { cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; '), ...o.headers as object } })
    for (const c of r.headers.getSetCookie()) { const [pair] = c.split(';') as [string]; const i = pair.indexOf('='); if (i < pair.length - 1) jar.set(pair.slice(0, i), pair.slice(i + 1)); else jar.delete(pair.slice(0, i)) }
    return r
  }
  const k = pkce(), back = 'http://localhost:51234/callback'
  let r = await go(`/agents/authorize?${new URLSearchParams({ response_type: 'code', client_id: 'test-agent', redirect_uri: back, resource, scope: 'read', state: 's', code_challenge: k.challenge, code_challenge_method: 'S256' })}`)
  const people = new URL(r.headers.get('location')!)
  expect(people.origin).toBe(h.people)
  r = await go(`${h.people}/as/${who}?next=${encodeURIComponent(people.searchParams.get('next')!)}`)
  while (r.headers.get('location')) r = await go(r.headers.get('location')!)
  const html = await r.text(); await new Promise(ok => setTimeout(ok, 2050)) // the page is not answered sooner
  r = await go(/action="([^"]+)"/.exec(html)![1]!, { method: 'POST', body: new URLSearchParams({ ticket: /name="ticket" value="([^"]+)"/.exec(html)![1]!, answer, mine: 'yes' }), headers: { origin: h.issuer } })
  const to = new URL((await go(r.headers.get('location')!)).headers.get('location')!)
  const token = async (f: Record<string, string>) => (await fetch(`${h.issuer}/agents/token`, { method: 'POST', body: new URLSearchParams({ client_id: 'test-agent', ...f }) })).json() as Promise<{ access_token: string; refresh_token: string; error?: string }>
  return { tokens: await token({ grant_type: 'authorization_code', code: to.searchParams.get('code')!, code_verifier: k.verifier, redirect_uri: back }), refresh: (t: string) => token({ grant_type: 'refresh_token', refresh_token: t }) }
}
const set = (h: TestHouse, who: string, what: string) => fetch(`${h.people}/set/${who}/${what}`, { method: 'POST', redirect: 'manual' })

describe('the local test house', () => {
  it('signs in each of its people for its own resource and for a second one, and its helpers do what they say', async () => {
    const at = port(), dir = folder(), lines: string[] = [], mine = `http://127.0.0.1:${at + 7}/mcp`
    vi.spyOn(console, 'log').mockImplementation(() => {}); vi.spyOn(console, 'error').mockImplementation(() => {})
    process.env.HOUSE_SESSION_PRIVATE_JWK = 'a real house\'s, set in this shell'
    house = await startTestHouse({ port: at, dir, resource: mine, say: l => lines.push(l) })
    for (const words of [house.issuer, house.keySet, mine, '/as/steward', '/as/node-lead', '/as/member']) expect(lines.join('\n')).toContain(words)
    const keys = await (await fetch(house.keySet)).json() as { keys: JsonWebKey[] }
    const rolesOf = (t: string, aud: string) => verifyAccess(t, keys, new Date(), { iss: house!.issuer, aud })?.house
    expect(rolesOf((await connect(house, 'steward', mine)).tokens.access_token, mine)).toEqual({ roles: ['steward'], nodes: [] })
    expect(rolesOf((await connect(house, 'member', mine)).tokens.access_token, mine)).toEqual({ roles: [], nodes: [] })
    expect(rolesOf((await connect(house, 'network-member', mine)).tokens.access_token, mine)).toEqual({ roles: ['network-member'], nodes: [] })
    const shelf = house.resources[0]!.address, lead = await connect(house, 'node-lead', shelf)
    expect(rolesOf(lead.tokens.access_token, shelf)).toEqual({ roles: ['node-lead'], nodes: ['example-node'] })

    // Its own resource answers a call with the token, and without one says where to sign in.
    const call = (auth: Record<string, string>) => fetch(shelf, { method: 'POST', headers: auth, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'what_was_i_given' } }) })
    expect(await (await call({ authorization: `Bearer ${lead.tokens.access_token}` })).text()).toContain('example-node')
    const none = await call({}); expect(none.status).toBe(401)
    const about = /resource_metadata="([^"]+)"/.exec(none.headers.get('www-authenticate')!)![1]!
    expect(await (await fetch(about)).json()).toMatchObject({ resource: shelf, authorization_servers: [house.issuer] })

    // A Role taken away is gone at the next refresh; a restart changes nothing.
    await set(house, 'node-lead', 'no-role')
    const r1 = await lead.refresh(lead.tokens.refresh_token); expect(parts(r1.access_token).claims.house).toEqual({ roles: [], nodes: [] })
    await house.close(); house = await startTestHouse({ port: at, dir, resource: mine, say: () => {} })
    const r2 = await lead.refresh(r1.refresh_token); expect(parts(r2.access_token).claims.sub).toBe(parts(lead.tokens.access_token).claims.sub)
    // Started with a new agents' key: another key set, and the same connection goes on.
    await house.close(); house = await startTestHouse({ port: at, dir, resource: mine, newAgentsKey: true, say: () => {} })
    const after = await (await fetch(house.keySet)).json() as { keys: JsonWebKey[] }, r3 = await lead.refresh(r2.refresh_token)
    expect(after.keys[0]!.x).not.toBe(keys.keys[0]!.x); expect(verifyAccess(r3.access_token, after, new Date(), { iss: house.issuer, aud: shelf })?.sub).toBe(parts(r2.access_token).claims.sub)
    expect(verifyAccess(r2.access_token, after, new Date(), { iss: house.issuer, aud: shelf })).toBeNull()
    // And a planned change: what was signed before passes still.
    await house.close(); house = await startTestHouse({ port: at, dir, resource: mine, newAgentsKey: true, oldKeyToo: true, say: () => {} })
    const planned = await (await fetch(house.keySet)).json() as { keys: JsonWebKey[] }
    expect(planned.keys).toHaveLength(2); expect(verifyAccess(r3.access_token, planned, new Date(), { iss: house.issuer, aud: shelf })).not.toBeNull()
    // Someone taken off the records has no connection left.
    await set(house, 'node-lead', 'gone')
    expect((await lead.refresh(r3.refresh_token)).error).toBe('invalid_grant')
  })
  it('does not use a folder that is not its own, nor a file the house would not', async () => {
    const d = mkdtempSync(join(tmpdir(), 'ath-')); dirs.push(d); writeFileSync(join(d, 'mine.txt'), 'x')
    await expect(startTestHouse({ port: port(), dir: d, fresh: true, say: () => {} })).rejects.toThrow(/not a test house's folder/)
    await expect(startTestHouse({ port: port(), dir: folder(), resource: 'http://docs.example.org/mcp', say: () => {} })).rejects.toThrow()
    const f = join(d, 'agents.yaml'); writeFileSync(f, `ways: [made]\nresources: [{ address: "${LIBRARY}", name: L }]\n`)
    await expect(startTestHouse({ port: port(), dir: folder(), file: f, say: () => {} })).rejects.toThrow(/reads/)
  })
})

describe('the same house started as a hosted one (Ruling 15)', () => {
  type Said = { status: number; headers: IncomingHttpHeaders; text: string }
  /** Over https with the house's own certificate, or plain to a port, with any Host. */
  const ask = (at: { port: number; ca?: string }, method: string, path: string, headers: Record<string, string> = {}, body?: string) => new Promise<Said>((ok, bad) => {
    const go = at.ca ? httpsRequest : httpRequest, o = { host: 'localhost', port: at.port, method, path, headers: { ...headers, ...(body === undefined ? {} : { 'content-length': String(Buffer.byteLength(body)) }) }, ...(at.ca ? { ca: at.ca } : {}) }
    go(o, r => { let text = ''; r.setEncoding('utf8').on('data', d => { text += d }).on('end', () => ok({ status: r.statusCode!, headers: r.headers, text })) }).on('error', bad).end(body)
  })
  /** Stands in for the built pages: the tests run without a build. */
  const pages = () => { const d = mkdtempSync(join(tmpdir(), 'ath-')); dirs.push(d); writeFileSync(join(d, 'index.html'), '<!doctype html><title>house</title>'); return d }
  const quiet = () => { vi.spyOn(console, 'log').mockImplementation(() => {}); vi.spyOn(console, 'error').mockImplementation(() => {}) }
  const get = async (url: string) => { const r = await fetch(url, { redirect: 'manual' }); return { status: r.status, at: r.headers.get('location') ?? '', cookies: r.headers.getSetCookie(), text: await r.text() } }

  it('at localhost: a one-time link signs a browser in, an agent signs in, its resource takes the token; https, a Secure cookie, the hosted headers', async () => {
    quiet(); const at = port(), lines: string[] = [], dir = folder(); process.env.HOUSE_EMAIL_PEPPER = 'a real house\'s'
    house = await startTestHouse({ port: at, appDist: pages(), dir, public: `https://localhost:${at}`, say: l => lines.push(l) }); const ca = readFileSync(house.certificate!, 'utf8'), h = { port: at, ca }, origin = `https://localhost:${at}`
    expect([house.issuer, house.resources[0]!.address]).toEqual([origin, `https://localhost:${at + 2}/mcp`]); expect(lines.join('\n')).toContain('as a hosted house'); expect(lines.join('\n')).not.toContain('ANYONE')
    const jar = new Map<string, string>(), go = async (method: string, path: string, body?: string, type = 'application/json') => {
      const r = await ask(h, method, path, { cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; '), ...(body === undefined ? {} : { origin, 'content-type': type }) }, body)
      for (const c of r.headers['set-cookie'] ?? []) { const [pair] = c.split(';') as [string], i = pair.indexOf('='); jar.set(pair.slice(0, i), pair.slice(i + 1)); expect(c).toMatch(/; secure/i) }
      return r
    }
    const k = pkce(), back = 'http://localhost:51234/callback', resource = house.resources[0]!.address
    const way = `/agents/authorize?${new URLSearchParams({ response_type: 'code', client_id: 'test-agent', redirect_uri: back, resource, scope: 'read', state: 's', code_challenge: k.challenge, code_challenge_method: 'S256' })}`
    let r = await go('GET', way); expect(r.headers.location).toMatch(/^\/sign-in\?next=/); expect(r.headers['cross-origin-opener-policy']).toBe('same-origin'); const next = new URL(r.headers.location!, origin).searchParams.get('next')!
    r = await go('GET', r.headers.location!); expect([r.status, r.headers['cross-origin-opener-policy']]).toEqual([200, 'same-origin']); expect(r.headers['content-security-policy']).toContain('default-src \'self\'')
    const to = new URL((await get(`${house.people}/as/node-lead?next=${encodeURIComponent(next)}`)).at); expect(to.origin + to.pathname).toBe(`${origin}/sign-in/link`); expect((await go('GET', to.pathname + to.search)).status).toBe(200)
    const token = JSON.stringify({ token: to.searchParams.get('token') }); r = await go('POST', '/api/session/link', token); expect(r.status).toBe(200); expect(JSON.parse(r.text).return).toBe(next); expect((await go('POST', '/api/session/link', token)).status).toBe(401) // once
    r = await go('GET', next); while (r.headers.location) r = await go('GET', r.headers.location); expect(r.text).toContain('Example Node Lead'); await new Promise(ok => setTimeout(ok, 2050))
    r = await go('POST', /action="([^"]+)"/.exec(r.text)![1]!, new URLSearchParams({ ticket: /name="ticket" value="([^"]+)"/.exec(r.text)![1]!, answer: 'yes', mine: 'yes' }).toString(), 'application/x-www-form-urlencoded'); expect(r.status).toBe(303)
    const code = new URL((await go('GET', new URL(r.headers.location!, origin).pathname)).headers.location!).searchParams.get('code')!
    const t = await ask(h, 'POST', '/agents/token', { 'content-type': 'application/x-www-form-urlencoded' }, new URLSearchParams({ grant_type: 'authorization_code', client_id: 'test-agent', code, code_verifier: k.verifier, redirect_uri: back }).toString())
    const access = JSON.parse(t.text).access_token as string; expect(parts(access).claims).toMatchObject({ iss: origin, aud: resource, house: { roles: ['node-lead'], nodes: ['example-node'] } })
    const call = await ask({ port: at + 2, ca }, 'POST', '/mcp', { authorization: `Bearer ${access}` }, JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'what_was_i_given' } })); expect(call.text).toContain('example-node')
    // The link from a shell, as in a container.
    expect(await oneTimeLink(dir, 'steward')).toMatch(new RegExp(`^${origin}/sign-in/link\\?token=[\\w-]{43}$`)); await expect(oneTimeLink(dir, 'nobody')).rejects.toThrow('one of')
    await house.close(); await expect(oneTimeLink(dir, 'steward')).rejects.toThrow('No hosted test house'); house = null
  })
  it('the people\'s page is not on the house\'s own port, whatever Host is sent; and on its own port nobody gets anything without its key', async () => {
    quiet(); later(0); const at = port(), dir = folder(), pub = 'https://house.example.com', lines: string[] = []
    house = await startTestHouse({ port: at, appDist: pages(), dir, public: pub, resource: 'https://docs.example.org/mcp', say: l => lines.push(l) }); const under = new URL(house.people).pathname, all = lines.join('\n')
    expect(house.resources.map(r => r.address)).toEqual(['https://docs.example.org/mcp']); expect(all).toContain(`ANYONE WHO HAS THE ADDRESS ${pub} CAN REACH THIS HOUSE UNTIL IT IS STOPPED.`); expect(all).toContain(`never ${at + 1}`)
    // What it prints may be a hosting service's log: no key and no link in it, but where the page's address is, and how to get a link.
    const printed = `${all}\n${JSON.stringify([vi.mocked(console.log).mock.calls, vi.mocked(console.error).mock.calls])}`; expect(printed).not.toContain(under); expect(printed).not.toContain('token='); expect(all).toContain('--link steward'); expect(all).toContain(join(dir, 'people.address')); expect(readFileSync(join(dir, 'people.address'), 'utf8')).toBe(house.people)
    const paths = ['/', '/as/steward', '/link/steward', '/cookie/steward', '/set/steward/gone'], hosts = ['house.example.com', `localhost:${at}`, `localhost:${at + 1}`, `127.0.0.1:${at + 1}`, 'localhost', 'other.example.com']
    // An address nobody made, asked once for each Host and way and kept. The clock goes on a second before each request, so that no answer is the limit's.
    const kept = new Map<string, Said>(), sent = (host: string, m: string, p: string) => { later(1); return ask({ port: at }, m, p, { host, 'x-forwarded-for': '127.0.0.1', 'x-real-ip': '127.0.0.1', ...(m === 'POST' ? { 'content-type': 'application/json' } : {}) }, m === 'POST' ? '{}' : undefined) }
    const unheard = async (host: string, m: string, at: string) => { const k = `${host} ${m} ${at}`; if (!kept.has(k)) kept.set(k, await sent(host, m, at)); return kept.get(k)! }
    for (const p of [...paths.map(p => under + p), ...paths.slice(1)]) for (const host of hosts) for (const m of ['GET', 'POST']) {
      const r = await sent(host, m, p), none = await unheard(host, m, p.startsWith(under) ? '/.well-known/never/heard/of' : '/never/heard/of')
      expect([p, host, m, r.headers['set-cookie'], r.headers.location, /token=|Who are you/.test(r.text)]).toEqual([p, host, m, undefined, undefined, false])
      expect([p, host, m, r.status, r.text]).toEqual([p, host, m, none.status, none.text]); expect(r.status).not.toBe(429)
      if (host !== hosts[0]) expect([p, host, m, r.status]).toEqual([p, host, m, 403]) // not this house's address, whatever is asked
      else if (p.startsWith(under)) expect([p, host, m, r.status]).toEqual([p, host, m, 404]) // the others are page addresses: the app's own page, as for any
    }
    const people = { port: at + 1 }, local = { host: `localhost:${at + 1}` }
    for (const p of paths) for (const [path, headers] of [[p, local], [`/.well-known/test-people/${'0'.repeat(32)}${p}`, local], [`${under}x${p}`, local], [under + p, { host: 'house.example.com' }]] as const) expect([path, (await ask(people, 'GET', path, headers)).status]).toEqual([path, 404])
    expect((await ask(people, 'GET', `${under}/cookie/steward`, local)).status).toBe(404); expect((await ask(people, 'GET', `${under}/link/steward`, local)).text).toContain(`${pub}/sign-in/link?token=`)
  })
  it.each(['local', 'hosted'])('%s: gets the settings the script sets, and of the shell\'s only what the system needs', async kind => {
    quiet(); const at = port(), dir = folder(), src = fileURLToPath(new URL('../../server', import.meta.url))
    // Every setting the server's source names today, and some it does not: whatever is added to it later is left out the same way.
    const named = new Set((readdirSync(src, { recursive: true }) as string[]).filter(f => /\.m?ts$/.test(f)).flatMap(f => [...readFileSync(join(src, f), 'utf8').matchAll(/\benv\.([A-Z][A-Z0-9_]+)|'((?:ORG_OS|HOUSE|SESSION|RESEND|MAIL|ATPROTO)_[A-Z0-9_]+)'/g)].map(m => (m[1] ?? m[2])!)))
    for (const k of ['ATPROTO_APP_PASSWORD', 'ORG_OS_RPC', 'HOUSE_EMAIL_PEPPER', 'RESEND_API_KEY']) expect(named).toContain(k)
    for (const k of [...named, 'PORT', 'GIT_SSH_COMMAND', 'NODE_TLS_REJECT_UNAUTHORIZED', 'SOMETHING_ADDED_LATER']) if (k !== 'VITEST') process.env[k] = 'the operator\'s own'
    house = await startTestHouse({ port: at, appDist: pages(), dir, ...(kind === 'hosted' ? { public: `https://localhost:${at}` } : {}), say: () => {} })
    expect(Object.entries(process.env).filter(([, v]) => v === 'the operator\'s own')).toEqual([])
    expect(process.env.HOME).toBe(join(dir, 'home'))
    const set = ['GIT_CONFIG_NOSYSTEM', 'GIT_OPTIONAL_LOCKS', 'GIT_TERMINAL_PROMPT', 'HOME', 'HOUSE_AGENT_PRIVATE_JWK', 'HOUSE_SESSION_PRIVATE_JWK', 'ORG_OS_ADMIN_HOME', 'ORG_OS_PRIVATE_DIR', ...(kind === 'hosted' ? ['GIT_AUTHOR_EMAIL', 'GIT_AUTHOR_NAME', 'GIT_COMMITTER_EMAIL', 'GIT_COMMITTER_NAME', 'HOUSE_EMAIL_PEPPER', 'MAIL_FROM', 'ORG_OS_BACKUP_DIR', 'ORG_OS_BIND', 'ORG_OS_HOSTED', 'ORG_OS_PORTAL_DIR', 'ORG_OS_PORTAL_EVERY', 'ORG_OS_PUBLIC_ORIGIN', 'ORG_OS_PUSH', 'ORG_OS_TRUST_PROXY', 'PORT', 'RESEND_API_KEY', 'SESSION_COOKIE_NAME'] : [])]
    expect(Object.keys(process.env).filter(k => !/^(PATH|USER|LOGNAME|TMPDIR|TMP|TEMP|TZ|LANG|LC_[A-Z]+|VITEST)$/.test(k)).sort()).toEqual(set.sort())
  })
  it('nothing of the operator\'s own git reaches it: no route tells anybody their address, and no hook comes along', async () => {
    quiet(); later(0); const at = port(), dir = folder(), theirs = mkdtempSync(join(tmpdir(), 'ath-')), git = (...p: string[]) => join(theirs, ...p), config = `[user]\n  email = operator@example.org\n[init]\n  templateDir = ${git('template')}\n`; dirs.push(theirs)
    for (const d of [git('xdg', 'git'), git('template', 'hooks')]) mkdirSync(d, { recursive: true })
    for (const f of [git('.gitconfig'), git('xdg', 'git', 'config'), git('other')]) writeFileSync(f, config); writeFileSync(git('template', 'hooks', 'pre-commit'), '#!/bin/sh\n', { mode: 0o755 })
    Object.assign(process.env, { HOME: theirs, XDG_CONFIG_HOME: git('xdg'), GIT_CONFIG_GLOBAL: git('other'), GIT_CONFIG_SYSTEM: git('other'), GIT_TEMPLATE_DIR: git('template'), GIT_AUTHOR_EMAIL: 'operator@example.org', EMAIL: 'operator@example.org' })
    house = await startTestHouse({ port: at, appDist: pages(), dir, public: `https://localhost:${at}`, say: () => {} }); const h = { port: at, ca: readFileSync(house.certificate!, 'utf8') }
    const cookieOf = async (who: string) => { const token = new URL(await oneTimeLink(dir, who)).searchParams.get('token'), s = await ask(h, 'POST', '/api/session/link', { origin: house!.issuer, 'content-type': 'application/json' }, JSON.stringify({ token })); return s.headers['set-cookie']!.map(c => c.split(';')[0]).join('; ') }
    const routes = [...new Set(house.running.app.routes.filter(r => r.method === 'GET' && !r.path.endsWith('*')).map(r => r.path.replace(/:[A-Za-z]+(\{[^}]*\})?/g, 'x')))]; expect(routes.length).toBeGreaterThan(60); expect(routes).toContain('/api/bootstrap/claim')
    /** What it says within half a second: a live connection never ends by itself. */
    const said = (path: string, cookie: string) => new Promise<{ status: number; text: string }>((ok, bad) => {
      later(1); let text = '', status = 0; const done = () => { ok({ status, text }); q.destroy() }, q = httpsRequest({ host: 'localhost', port: at, path, ca: h.ca, agent: false, headers: { cookie } }, r => { status = r.statusCode!; text = JSON.stringify(r.headers); r.setEncoding('utf8').on('data', d => { text += d }).on('end', done).on('error', done); setTimeout(done, 500) }); q.on('error', e => status ? done() : bad(e)).end()
    })
    const told: string[] = [], answered: Record<string, number> = {}
    for (const [who, cookie] of [['signed out', ''], ['steward', await cookieOf('steward')], ['member', await cookieOf('member')]] as const) for (const path of routes) {
      const r = await said(path, cookie); expect([who, path, r.status]).not.toEqual([who, path, 429]); if (r.status === 200) answered[who] = (answered[who] ?? 0) + 1; if (/operator/.test(r.text)) told.push(`${who} ${path}`)
      if (who === 'steward' && path === '/api/bootstrap/claim') expect(r.status).toBe(200)
    }
    expect(told).toEqual([]); expect(answered.steward).toBeGreaterThan(answered['signed out']!)
    expect(existsSync(join(dir, 'instance', '.git'))).toBe(true); expect(existsSync(join(dir, 'instance', '.git', 'hooks', 'pre-commit'))).toBe(false)
    expect(execFileSync('git', ['-C', join(dir, 'instance'), 'config', '--list', '--show-origin'], { encoding: 'utf8' }).split('\n').filter(l => l !== '' && !l.startsWith('file:.git/config'))).toEqual([]) // git reads the instance's own file and no other
  })
  it('the file with the people\'s address is its owner\'s alone, whatever was there before', async () => {
    quiet(); const at = port(), dir = folder(), file = join(dir, 'people.address'), start = () => startTestHouse({ port: at, appDist: pages(), dir, public: `https://localhost:${at}`, say: () => {} })
    house = await start(); await house.close(); writeFileSync(file, 'left by a house that was killed', { mode: 0o644 }); chmodSync(file, 0o644); house = await start(); expect(statSync(file).mode & 0o777).toBe(0o600); expect(readFileSync(file, 'utf8')).toBe(house.people)
  })
  it.each(['SIGINT', 'SIGTERM', 'SIGHUP'] as const)('%s stops it in order, a closed terminal included', async signal => {
    const at = port(), child = spawn(process.execPath, ['--import', 'tsx', 'scripts/house-agents-test.ts', '--port', String(at), '--dir', folder()], { cwd: fileURLToPath(new URL('../..', import.meta.url)), stdio: ['ignore', 'pipe', 'ignore'] })
    try { await new Promise<void>((ok, bad) => { let out = ''; child.stdout.on('data', d => { out += d; if (out.includes('start again: the same house')) ok() }); child.on('exit', () => bad(new Error('it ended by itself'))) }); await new Promise(ok => setTimeout(ok, 200)); const end = new Promise(ok => child.on('exit', (code, by) => ok([code, by]))); child.kill(signal); expect(await end).toEqual([0, null]) } finally { child.kill('SIGKILL') }
  }, 30_000)
  it('takes https and nothing else, only a folder it made, for the address it made it for, and not the resource on this machine', async () => {
    quiet(); const at = port(), dir = folder(), start = (o: object) => startTestHouse({ port: at, appDist: pages(), dir, say: () => {}, ...o })
    for (const bad of ['http://house.example.com', `http://localhost:${at}`, 'house.example.com', 'https://house.example.com/x', 'https://a:b@house.example.com', 'https://house.example.com?x', '']) await expect(start({ public: bad })).rejects.toThrow(/https:\/\//)
    await expect(start({ public: 'https://localhost' })).rejects.toThrow(String(at)); await expect(start({ public: `https://127.0.0.1:${at}` })).rejects.toThrow(/localhost/)
    await expect(start({ public: 'https://house.example.com' })).rejects.toThrow(/--resource/); await expect(start({ public: 'https://house.example.com', resource: 'http://localhost:8080/mcp' })).rejects.toThrow(/https/)
    await expect(start({ public: `https://localhost:${at}`, bind: '0.0.0.0' })).rejects.toThrow(/--bind/); await expect(start({ bind: '0.0.0.0' })).rejects.toThrow(/--bind/)
    const real = mkdtempSync(join(tmpdir(), 'ath-')); dirs.push(real); writeFileSync(join(real, 'house.db'), 'x'); await expect(start({ dir: real, public: `https://localhost:${at}` })).rejects.toThrow(/not a test house's folder/); await expect(start({ dir: real, fresh: true, public: `https://localhost:${at}` })).rejects.toThrow(/not a test house's folder/)
    house = await start({ public: `https://localhost:${at}` }); const keys = () => JSON.parse(readFileSync(join(dir, 'keys.json'), 'utf8')) as { session: { d: string }; agents: { d: string }; pepper: string }, one = keys(); await house.close(); house = null
    await expect(start({ public: 'https://house.example.com', resource: 'https://docs.example.org/mcp' })).rejects.toThrow(/another address/)
    house = await start({ public: 'https://house.example.com', resource: 'https://docs.example.org/mcp', fresh: true }); const two = keys(); expect(new Set([one.session.d, one.agents.d, two.session.d, two.agents.d]).size).toBe(4); expect(two.pepper).not.toBe(one.pepper)
  })
  it('makes its certificate anew at each start and removes it at stop; its key is never left on the disk; a program trusts it by the extra-certificate setting alone', async () => {
    quiet(); const at = port(), dir = folder(), lines: string[] = [], start = () => startTestHouse({ port: at, appDist: pages(), dir, public: `https://localhost:${at}`, say: l => lines.push(l) }), left = () => readdirSync(dir).filter(f => /localhost|\.pem|\.key|\.address/.test(f))
    house = await start(); const file = house.certificate!, one = readFileSync(file, 'utf8'); expect(file.startsWith(dir)).toBe(true); expect(lines.join('\n')).toContain(file); expect(left().sort()).toEqual(['localhost.pem', 'people.address'])
    const program = (more: object) => new Promise<string>(ok => { const { NODE_EXTRA_CA_CERTS: _a, NODE_TLS_REJECT_UNAUTHORIZED: _b, ...env } = process.env; execFile(process.execPath, ['-e', `fetch('${house!.keySet}').then(r => console.log(r.status), e => console.log(e.cause.code))`], { env: { ...env, ...more } as NodeJS.ProcessEnv }, (_e, out) => ok(out.trim())) })
    expect(await program({})).toMatch(/SELF_SIGNED/); expect(await program({ NODE_EXTRA_CA_CERTS: file })).toBe('200')
    await house.close(); expect(left()).toEqual([]); writeFileSync(file, 'left by a house that was killed'); writeFileSync(join(dir, 'localhost.key'), 'as before')
    house = await start(); expect(readFileSync(file, 'utf8')).toContain('BEGIN CERTIFICATE'); expect(readFileSync(file, 'utf8')).not.toBe(one); expect(left()).not.toContain('localhost.key')
  })
  it('stops by itself at its time, and says when', async () => {
    quiet(); const at = port(), dir = folder(), lines: string[] = [], over = new Promise<void>(stopped => { void startTestHouse({ port: at, appDist: pages(), dir, public: `https://localhost:${at}`, say: l => lines.push(l), stopAfterMs: 1500, stopped }).then(h => { house = h }) }); await over
    expect(lines.join('\n')).toMatch(/It stops by itself at \d{4}-/); expect(lines.at(-1)).toContain('has stopped'); expect(existsSync(house!.certificate!)).toBe(false); expect(existsSync(join(dir, 'localhost.key'))).toBe(false); for (const p of [at, at + 1, at + 2, at + 3]) await expect(ask({ port: p }, 'GET', '/')).rejects.toThrow()
  })
})
