// A real hosted house on a free port, with invented people, for the agents' sign-in tests (0.7.10): a browser with a cookie
// jar, and an agent's program with PKCE. Requests go to 127.0.0.1 addressed as the TLS proxy would (Host). No network.
import { createHash, randomBytes } from 'node:crypto'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { request, type IncomingHttpHeaders } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { vi } from 'vitest'
import { makeFixtureRepo, removeFixtureRepo } from '../fixtures.ts'
import { startServer, type Running, type ServeOptions } from '../../server/serve.ts'
import { readHostedConfig } from '../../server/hosted/config.ts'
import { recordingMailer } from '../../server/session/mail.ts'
import { issueSession } from '../../server/session/person.ts'
import { readSignInConfig } from '../../server/session/config.ts'
import { newPrivateJwk } from '../../scripts/house-session-key.ts'
import type { RolesPerson } from '../../server/private/store.ts'

export const HUB = 'https://hub.example.org', HOST = 'hub.example.org'
export const LIBRARY = 'https://docs.example.org/mcp', NOTES = 'https://notes.example.org/mcp'
export const ANA: RolesPerson = { id: 'example-org:person:ana', name: 'Ana Example', roles: ['steward'], nodes: ['north'] }
export const BEN: RolesPerson = { id: 'example-org:person:ben', name: 'Ben Example', roles: ['node-lead'], nodes: ['south'] }
export const CAI: RolesPerson = { id: 'example-org:person:cai', name: 'Cai Example', roles: [], nodes: [] }
export const MADE = { client_id: 'example-agent', redirect_uri: 'https://agent.example.com/cb' }
export const AGENTS_YAML = `ways: [made, document, registration]
resources:
  - { address: "${LIBRARY}", name: The library, reads: What your Role opens in the library. }
  - { address: "${NOTES}", name: The notes, reads: The notes your node keeps. }
agents:
  - { id: example-agent, name: Example agent, returns: ["${MADE.redirect_uri}", "http://localhost/callback"] }
  - { id: other-agent, name: Other agent, returns: ["https://other.example.com/cb"] }
`

export interface Answer { status: number; headers: IncomingHttpHeaders; text: string; json: any; cookies: string[] }
export interface Ask { headers?: Record<string, string>; form?: Record<string, string>; json?: unknown; body?: string }

export interface House {
  running: Running; repo: string; env: Record<string, string>
  call(method: string, path: string, o?: Ask): Promise<Answer>
  /** A signed-in person's browser. */
  browser(person?: RolesPerson): Promise<Browser>
  /** Loads the Roles whole, as `house:roles load` does. */
  load(...people: RolesPerson[]): Promise<void>
  writeAgents(text: string | null): void
  /** Stops the server and starts it again on the same store. */
  restart(): Promise<void>
  /** The same, with something done while it is stopped. */
  stopped(between: () => Promise<void>): Promise<void>
}

const cleanups: (() => void | Promise<void>)[] = []
const saved = { ...process.env }
export async function cleanHouses(): Promise<void> {
  for (const f of cleanups.splice(0).reverse()) await f()
  vi.unstubAllEnvs()
  for (const k of Object.keys(process.env)) if (!(k in saved)) delete process.env[k]
  Object.assign(process.env, saved)
  vi.useRealTimers()
  vi.restoreAllMocks()
}
const tmp = (prefix: string) => { const d = mkdtempSync(join(tmpdir(), prefix)); cleanups.push(() => rmSync(d, { recursive: true, force: true })); return d }

export async function startHouse(o: { agents?: string | null; env?: Record<string, string | undefined>; options?: Partial<ServeOptions>; appDist?: string } = {}): Promise<House> {
  vi.stubEnv('GIT_CONFIG_GLOBAL', '/dev/null'); vi.stubEnv('GIT_CONFIG_NOSYSTEM', '1')
  if (!vi.isMockFunction(console.log)) vi.spyOn(console, 'log').mockImplementation(() => {})
  if (!vi.isMockFunction(console.error)) vi.spyOn(console, 'error').mockImplementation(() => {})
  const repo = makeFixtureRepo(); cleanups.push(() => removeFixtureRepo(repo))
  const writeAgents = (text: string | null) => {
    mkdirSync(join(repo, 'house'), { recursive: true })
    if (text === null) rmSync(join(repo, 'house', 'agents.yaml'), { force: true }); else writeFileSync(join(repo, 'house', 'agents.yaml'), text)
  }
  if (o.agents !== null) writeAgents(o.agents ?? AGENTS_YAML)
  const env: Record<string, string> = {
    ORG_OS_HOSTED: '1', ORG_OS_PUBLIC_ORIGIN: HUB, ORG_OS_BIND: '127.0.0.1', ORG_OS_PRIVATE_DIR: tmp('ag-private-'), ORG_OS_ADMIN_HOME: tmp('ag-home-'), ORG_OS_PUSH: 'off',
    HOUSE_EMAIL_PEPPER: '0f'.repeat(32), HOUSE_SESSION_PRIVATE_JWK: JSON.stringify(newPrivateJwk()), HOUSE_AGENT_PRIVATE_JWK: JSON.stringify(newPrivateJwk()),
    SESSION_COOKIE_NAME: 'org_session_test', SESSION_COOKIE_DOMAIN: 'example.org', RESEND_API_KEY: 're_test_synthetic', MAIL_FROM: 'hub@example.org',
  }
  for (const [k, v] of Object.entries(o.env ?? {})) if (v === undefined) delete env[k]; else env[k] = v
  for (const [k, v] of Object.entries(env)) process.env[k] = v
  const read = readHostedConfig(env, repo)
  if ('refuse' in read) throw new Error(read.refuse)
  const start = () => startServer({ repo, port: 0, hosted: true, hostedConfig: read.config, mailer: recordingMailer(), ...(o.appDist ? { appDist: o.appDist } : {}), ...o.options })
  let running = await start()
  cleanups.push(() => running.close())
  const signIn = () => { const r = readSignInConfig(env, { hosted: true, origin: HUB }); if ('refuse' in r || !r.config) throw new Error('no sign-in'); return r.config }
  const call = (method: string, path: string, ask: Ask = {}) => http(running.port, method, path, ask)
  const load = (...people: RolesPerson[]) => running.privateStore!.replaceRoles({ roles_version: '2026-12-26', people: people.map((p, i) => ({ ...p, email_keys: [String(i).padStart(64, '0')] })) })
  await load(ANA, BEN, CAI)
  return {
    get running() { return running }, repo, env, call, load, writeAgents,
    async browser(person = ANA) {
      const b = new Browser(() => running.port)
      b.take(await issueSession(running.privateStore!, signIn(), { sub: person.id, roles: person.roles, nodes: person.nodes }, new Date()))
      return b
    },
    async restart() { await running.close(); running = await start() },
    async stopped(between) { await running.close(); await between(); running = await start() },
  }
}

export function http(port: number, method: string, path: string, { headers = {}, form, json, body }: Ask = {}): Promise<Answer> {
  const data = form ? new URLSearchParams(form).toString() : json !== undefined ? JSON.stringify(json) : body
  const type = form ? 'application/x-www-form-urlencoded' : json !== undefined || body !== undefined ? 'application/json' : undefined
  return new Promise((ok, bad) => {
    const r = request({ host: '127.0.0.1', port, method, path, agent: false, headers: { host: HOST, ...(type ? { 'content-type': type } : {}), ...(data !== undefined ? { 'content-length': String(Buffer.byteLength(data)) } : {}), ...headers } }, res => {
      const parts: Buffer[] = []
      res.on('data', c => parts.push(c as Buffer))
      res.on('end', () => {
        const text = Buffer.concat(parts).toString('utf8')
        let parsed: unknown = null
        try { parsed = JSON.parse(text) } catch { /* a page */ }
        ok({ status: res.statusCode ?? 0, headers: res.headers, text, json: parsed, cookies: res.headers['set-cookie'] ?? [] })
      })
    })
    r.on('error', bad)
    r.end(data)
  })
}

export class Browser {
  jar = new Map<string, { value: string; path: string; raw: string }>()
  seen: string[] = []
  constructor(private readonly port: () => number) {}
  take(set: string): void {
    const [pair, ...attrs] = set.split(/;\s*/) as [string, ...string[]]
    const eq = pair.indexOf('='), name = pair.slice(0, eq), value = pair.slice(eq + 1)
    const path = /(?:^|;)path=([^;]+)/i.exec(attrs.join(';'))?.[1] ?? '/'
    const key = path === '/' ? name : `${name} ${path}` // as a browser keeps them: one name may be there once per path
    if (value === '' || /expires=Thu, 01 Jan 1970|max-age=0/i.test(set)) { this.jar.delete(key); return }
    this.seen.push(value)
    this.jar.set(key, { value, path, raw: set })
  }
  async go(method: string, url: string, o: Ask = {}): Promise<Answer> {
    const u = new URL(url, HUB)
    const cookie = [...this.jar].filter(([, c]) => u.pathname.startsWith(c.path)).map(([k, c]) => `${k.split(' ')[0]}=${c.value}`).join('; ')
    const r = await http(this.port(), method, u.pathname + u.search, { ...o, headers: { ...(cookie ? { cookie } : {}), ...o.headers } })
    for (const c of r.cookies) this.take(c)
    return r
  }
}

export const pkce = () => { const verifier = randomBytes(32).toString('base64url'); return { verifier, challenge: createHash('sha256').update(verifier).digest('base64url') } }
type Q = Record<string, string | undefined>
export const authorizeUrl = (q: Q): string => `/agents/authorize?${new URLSearchParams(Object.entries({
  response_type: 'code', code_challenge_method: 'S256', scope: 'read', resource: LIBRARY, state: 'st', ...q }).filter((e): e is [string, string] => e[1] !== undefined))}`

/** Authorize, up to the consent page. */
export async function toConsent(b: Browser, q: Q) {
  const first = await b.go('GET', authorizeUrl(q))
  const at = first.headers.location ?? ''
  if (!at.startsWith('/agents/consent/')) return { first, at: null, page: null, ticket: '' }
  const page = await b.go('GET', at)
  return { first, at, page, ticket: /name="ticket" value="([^"]+)"/.exec(page.text)?.[1] ?? '' }
}
export async function say(b: Browser, s: { at: string | null; ticket: string }, answer: 'yes' | 'no' = 'yes', headers: Record<string, string> = { origin: HUB }) {
  if (answer === 'yes') later(2) // as long as a person takes at the least
  const posted = await b.go('POST', s.at!, { form: { ticket: s.ticket, answer, ...(answer === 'yes' ? { mine: 'yes' } : {}) }, headers })
  if (posted.status !== 303) return { posted, to: null, code: '' }
  const resumed = await b.go('GET', posted.headers.location!)
  const to = resumed.headers.location ? new URL(resumed.headers.location) : null
  return { posted, resumed, to, code: to?.searchParams.get('code') ?? '' }
}
export async function connect(b: Browser, q: Q & { client_id: string; redirect_uri: string } = MADE) {
  const k = pkce()
  const s = await toConsent(b, { code_challenge: k.challenge, ...q })
  if (!s.at) return { ...s, k, code: '', to: null }
  return { ...s, k, ...await say(b, s) }
}
export const redeem = (h: Pick<House, 'call'>, c: { code: string; k: { verifier: string } }, q: Q = MADE) =>
  h.call('POST', '/agents/token', { form: clean({ grant_type: 'authorization_code', code: c.code, code_verifier: c.k.verifier, client_id: q.client_id, redirect_uri: q.redirect_uri }) })
export const refresh = (h: Pick<House, 'call'>, token: string, client_id = MADE.client_id, more: Q = {}) =>
  h.call('POST', '/agents/token', { form: clean({ grant_type: 'refresh_token', refresh_token: token, client_id, ...more }) })
const clean = (q: Q) => Object.fromEntries(Object.entries(q).filter((e): e is [string, string] => e[1] !== undefined))
export const signedIn = async (h: House, person = ANA, q = MADE) => { const b = await h.browser(person); const c = await connect(b, q); return { b, c, tokens: (await redeem(h, c, q)).json as { access_token: string; refresh_token: string; expires_in: number; scope: string } } }
export const keySet = async (h: House) => (await h.call('GET', '/agents/jwks')).json as { keys: JsonWebKey[] }
export const parts = (jwt: string) => { const [h, p] = jwt.split('.') as [string, string]; return { header: JSON.parse(Buffer.from(h, 'base64url').toString()), claims: JSON.parse(Buffer.from(p, 'base64url').toString()) } }
/** The clock moved, for this process alone; sockets keep the real one. */
export const later = (seconds: number) => {
  const now = Date.now() + seconds * 1000
  if (!vi.isFakeTimers()) vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(now)
}
export const connectionsOf = async (h: House, person = ANA) => (await h.running.privateStore!.agentRows()).connectionsOf(person.id)
