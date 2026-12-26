// A house on this machine to try an agent's sign-in against (0.7.10), with invented people and nothing of anyone's:
//
//   npm run house:agents-test                                         a Steward, a Node Lead, a Network Member, a member with no Role
//   npm run house:agents-test -- --resource http://localhost:8080/mcp your own server as one more resource
//   npm run house:agents-test -- --file my-agents.yaml                 a house/agents.yaml of your own
//
// It is the real server, on http://localhost:4790, with two small helpers beside it, on this machine only: the people's
// page (4791), where one click signs a browser in as one of them, changes their Role or takes them off the records; and
// a resource (4792/mcp) that says what the token it was given says. What it keeps (the store, and keys made for it) is in
// one folder, so stopping and starting it again is a restart. --fresh starts empty. --port moves all three.
//
//   npm run house:agents-test -- --public https://localhost:4790       the same house as a hosted one, on this machine
//   npm run house:agents-test -- --public https://<address> --resource https://<service>/mcp --stop-after 2h
//
// --public starts the server as a hosted house at that address, with everything a hosted house adds, by the server's own
// rules: https only. At localhost the script holds the certificate itself (made at each start, removed at stop; a client
// is told of its file for that run). At any other address whatever stands in front holds it, and passes on to --port. Nobody is signed in by a
// cookie then: the people's page gives one-time links of the house's own kind. That page is on its own port, on this
// machine only, and behind a key said at the start, because behind a tunnel every request comes from this machine: never
// send anybody on to that port. --stop-after ends it. In a container (README.md says how): the house listens on PORT when
// there is no --port, and on --bind (0.0.0.0 there; 127.0.0.1 when not given), the people's page on 127.0.0.1 always, and
//
//   npm run -s house:agents-test -- --link steward                     prints a one-time link of the hosted one that is running
//
// --new-agents-key starts the same house with another key for agents' tokens, to see a key change from outside, as
// after a leak; with --old-key-too, a planned one: the old key is served beside it for 20 minutes.
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { createServer as createHttpsServer, get as httpsGet } from 'node:https'
import { connect as connectTo, type Server as NetServer, type Socket } from 'node:net'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { createServer as createTlsServer } from 'node:tls'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { parse, stringify } from 'yaml'
import { verifyAccess } from '../lib/house-tokens.mjs'
import { safeReturn } from '../lib/return-url.mjs'
import { AGENT_KEY_ENV, OLD_KEY_ENV, OLD_UNTIL_ENV, readAgentsFile } from '../server/agents/config.ts'
import { LOOPBACK } from '../server/agents/addresses.ts'
import { ROUTES } from '../server/agents/provider.ts'
import { readHostedConfig } from '../server/hosted/config.ts'
import { parseEvery } from '../server/private/backup.ts'
import type { Role, RolesPerson } from '../server/private/store.ts'
import { startServer, type Running } from '../server/serve.ts'
import { LOCAL_COOKIE_NAME, readSignInConfig, type SignInConfig } from '../server/session/config.ts'
import { LINK_TTL_MS } from '../server/session/email.ts'
import { issueSession } from '../server/session/person.ts'
import { tokenHash } from '../server/session/sessions.ts'
import { newPrivateJwk } from './house-session-key.ts'

export const TEST_PEOPLE: Record<string, RolesPerson> = {
  steward: { id: 'example-org:person:example-steward', name: 'Example Steward', roles: ['steward'], nodes: [] },
  'node-lead': { id: 'example-org:person:example-node-lead', name: 'Example Node Lead', roles: ['node-lead'], nodes: ['example-node'] },
  'network-member': { id: 'example-org:person:example-network-member', name: 'Example Network Member', roles: ['network-member'], nodes: [] },
  member: { id: 'example-org:person:example-member', name: 'Example Member', roles: [], nodes: [] },
}
/** What the people's page can do to one of them. */
type State = 'usual' | 'no-role' | 'gone'
const MARK = 'org-os-agents-test-house'
/** In a hosted test house's folder while it runs: the address of its people's page, key and all, for `--link`. */
const PEOPLE_FILE = 'people.address'
/** What this process keeps of the settings it was started with: what the system and git need, and
 *  VITEST, by which a test never reaches the network (server/net.ts). */
const SYSTEM = /^(PATH|USER|LOGNAME|TMPDIR|TMP|TEMP|TZ|LANG|LC_[A-Z]+|VITEST)$/
const folderOf = (port: number, hosted: boolean) => join(tmpdir(), `${MARK}-${port}${hosted ? '-hosted' : ''}`)

/** A one-time sign-in link of the hosted test house running from `dir`, for one of its people. */
export async function oneTimeLink(dir: string, who: string): Promise<string> {
  const file = join(dir, PEOPLE_FILE)
  if (!existsSync(file)) throw new Error(`No hosted test house is running from ${dir}. Name its folder with --dir, or its port with --port.`)
  const r = await fetch(`${readFileSync(file, 'utf8')}/link/${encodeURIComponent(who)}`), text = await r.text()
  if (!r.ok) throw new Error((JSON.parse(text) as { error: string }).error)
  return text
}

export interface TestHouse {
  issuer: string; keySet: string; people: string; resources: { address: string; name: string }[]
  /** The certificate a client must trust, for one started with `public` at localhost. */
  certificate: string | null
  running: Running; close(): Promise<void>
}
export interface TestHouseOptions {
  port?: number; file?: string; resource?: string; dir?: string; fresh?: boolean; newAgentsKey?: boolean; oldKeyToo?: boolean; say?: (line: string) => void
  /** Start it as a hosted house at this https address. */
  public?: string
  /** Where the house itself listens, with `public` at an address that is not localhost. */
  bind?: string
  stopAfterMs?: number; stopped?: () => void
  /** The built pages; the app's own when not given. */
  appDist?: string
}

const esc = (s: string) => s.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`)
const listen = (server: Server | NetServer, port: number) => new Promise<void>((ok, bad) => { server.once('error', bad); server.listen(port, '127.0.0.1', () => ok()) })
const json = (res: ServerResponse, status: number, body: unknown, headers: Record<string, string> = {}) => { res.writeHead(status, { 'content-type': 'application/json', ...headers }); res.end(JSON.stringify(body)) }

/** The address a hosted test house is given: https, a host and nothing after it. */
function publicAddress(text: string, port: number): { origin: string; here: boolean } {
  const u = URL.canParse(text) ? new URL(text) : null
  if (u === null || u.protocol !== 'https:' || u.username || u.password || u.search || u.hash || u.pathname !== '/') throw new Error('--public is an https:// address with nothing after its host. A hosted house takes no other, on this machine either (https://localhost:<port>).')
  const here = LOOPBACK.has(u.hostname)
  if (here && (u.hostname !== 'localhost' || u.port !== String(port))) throw new Error(`On this machine it is https://localhost:${port}, the port of --port.`)
  return { origin: u.origin, here }
}
/** A certificate for localhost, signed by itself, made anew at each start; `shut` removes it. Its key is on the disk only
 *  until it has been read here. Nothing puts it on a trusted list: a client is told of the file, for that run. */
function certificateIn(dir: string): { key: string; cert: string; file: string } {
  const key = join(dir, 'localhost.key'), file = join(dir, 'localhost.pem')
  for (const old of [key, file]) rmSync(old, { force: true })
  try {
    execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-sha256', '-days', '2', '-subj', '/CN=localhost', '-addext', 'subjectAltName=DNS:localhost,IP:127.0.0.1', '-keyout', key, '-out', file], { stdio: 'ignore' })
    return { key: readFileSync(key, 'utf8'), cert: readFileSync(file, 'utf8'), file }
  } finally { rmSync(key, { force: true }) }
}

export async function startTestHouse(o: TestHouseOptions = {}): Promise<TestHouse> {
  const port = o.port ?? 4790, say = o.say ?? (line => console.log(line))
  const pub = o.public === undefined ? null : publicAddress(o.public, port), here = pub === null || pub.here
  if (o.bind !== undefined && here) throw new Error('--bind goes with --public and an address that is not localhost.')
  // Under a path that no house serves, so that the same address asked of the house itself is not there.
  const under = pub === null ? '' : `/.well-known/test-people/${randomBytes(16).toString('hex')}`
  const issuer = pub?.origin ?? `http://localhost:${port}`, peopleAt = `http://localhost:${port + 1}${under}`, shelfAt = `${pub === null ? 'http' : 'https'}://localhost:${port + 2}/mcp`
  const dir = resolve(o.dir ?? folderOf(port, pub !== null)), repo = join(dir, 'instance'), mark = join(dir, MARK)
  if (existsSync(dir) && !existsSync(mark)) throw new Error(`${dir} is there and is not a test house's folder. Name another with --dir.`)
  if (o.fresh && existsSync(mark)) rmSync(dir, { recursive: true })
  for (const d of [join(repo, 'data'), join(repo, 'house'), join(dir, 'private'), join(dir, 'home')]) mkdirSync(d, { recursive: true, mode: 0o700 })
  writeFileSync(mark, 'A test house for agents\' sign-in. Everything in this folder is invented; delete it when you like.\n')

  const file = o.file ?? fileURLToPath(new URL('./agents-test.yaml', import.meta.url))
  const doc = parse(readFileSync(file, 'utf8')) as { resources?: { address?: string; name: string; reads: string }[] }
  for (const r of doc.resources ?? []) if (r.address === 'http://localhost:4792/mcp') r.address = shelfAt // it moves with --port
  if (!here) { // this script's own resource is on this machine, where nobody who comes to that address is
    doc.resources = (doc.resources ?? []).filter(r => r.address !== shelfAt)
    if (doc.resources.length === 0 && !o.resource) throw new Error('At a public address the house needs the service it lets agents read: --resource https://<service>/mcp, or your own --file.')
  }
  if (o.resource) (doc.resources ??= []).push({ address: o.resource, name: 'Your own server', reads: 'Whatever the server you are testing answers.' })
  writeFileSync(join(repo, 'house', 'agents.yaml'), stringify(doc))
  const read = readAgentsFile(repo, pub !== null)
  if (read.kind !== 'on') throw new Error(`${file}: ${read.kind === 'wrong' ? read.why : 'it is not there.'}`)

  // This process is the test house's alone: nothing a shell has set for a real one reaches it, or git.
  for (const k of Object.keys(process.env)) if (!SYSTEM.test(k)) delete process.env[k]
  Object.assign(process.env, {
    GIT_OPTIONAL_LOCKS: '0', GIT_TERMINAL_PROMPT: '0', // as the server set them when it was loaded (server/git.ts)
    HOME: join(dir, 'home'), GIT_CONFIG_NOSYSTEM: '1', // git reads this house's own settings and no person's or machine's
  })
  if (!existsSync(join(repo, '.git'))) {
    writeFileSync(join(repo, 'data', 'members.yaml'), 'schema_version: "2.0"\nmembers: []\n')
    writeFileSync(join(repo, 'federation.yaml'), 'version: "3.0"\nnetwork: example\nidentity:\n  name: Example Org\n')
    writeFileSync(join(repo, 'IDENTITY.md'), '# Example Org\n')
    execFileSync('git', ['init', '-q', '-b', 'main', repo], { stdio: 'ignore' })
  }
  const keyFile = join(dir, 'keys.json')
  if (!existsSync(keyFile)) writeFileSync(keyFile, JSON.stringify({ session: newPrivateJwk(), agents: newPrivateJwk(), pepper: randomBytes(32).toString('hex'), for: issuer }), { mode: 0o600 })
  const keys = JSON.parse(readFileSync(keyFile, 'utf8')) as { session: JsonWebKey; agents: JsonWebKey; pepper?: string; for?: string }
  if (pub !== null && (keys.for !== issuer || !keys.pepper)) throw new Error(`The keys in ${dir} were made for another address. Start with --fresh, or name another folder with --dir.`)
  const old = o.newAgentsKey && o.oldKeyToo ? { [OLD_KEY_ENV]: JSON.stringify({ kty: 'OKP', crv: 'Ed25519', x: keys.agents.x }), [OLD_UNTIL_ENV]: new Date(Date.now() + 20 * 60_000).toISOString() } : {}
  if (o.newAgentsKey) { keys.agents = newPrivateJwk(); writeFileSync(keyFile, JSON.stringify(keys), { mode: 0o600 }) }

  Object.assign(process.env, {
    ORG_OS_PRIVATE_DIR: join(dir, 'private'), ORG_OS_ADMIN_HOME: join(dir, 'home'),
    HOUSE_SESSION_PRIVATE_JWK: JSON.stringify(keys.session), [AGENT_KEY_ENV]: JSON.stringify(keys.agents), ...old,
  })
  const appDist = o.appDist ?? fileURLToPath(new URL('../app/dist', import.meta.url)), inner = pub?.here ? port + 3 : port
  let running: Running
  if (pub === null) {
    running = await startServer({
      repo, port, ...(existsSync(appDist) ? { appDist } : {}), agents: { signInPage: next => `${peopleAt}/?next=${encodeURIComponent(next)}` },
    })
  } else {
    if (!existsSync(join(appDist, 'index.html'))) throw new Error('A hosted house signs people in on its own pages, and they are not built: npm run build, then start again.')
    // No header is trusted for where a request comes from: everyone counts as one address, which is right for a test.
    // The mail settings are only there because a hosted house asks for them; the mailer below sends nothing.
    Object.assign(process.env, {
      ORG_OS_HOSTED: '1', ORG_OS_PUBLIC_ORIGIN: issuer, ORG_OS_BIND: o.bind ?? '127.0.0.1', PORT: String(inner), ORG_OS_TRUST_PROXY: 'off', ORG_OS_PUSH: 'off', ORG_OS_PORTAL_EVERY: 'off',
      ORG_OS_PORTAL_DIR: join(dir, 'portal'), ORG_OS_BACKUP_DIR: join(dir, 'backups'), HOUSE_EMAIL_PEPPER: keys.pepper!, SESSION_COOKIE_NAME: 'org_os_test_house', RESEND_API_KEY: 'none', MAIL_FROM: 'house@example.org',
    })
    const config = readHostedConfig(process.env, repo)
    if ('refuse' in config) throw new Error(config.refuse)
    running = await startServer({ repo, port: inner, appDist, hosted: true, hostedConfig: config.config, mailer: { send: async () => {} } })
  }
  const store = running.privateStore
  if (!store) { await running.close(); throw new Error('The test house\'s store could not be opened.') }
  const signInRead = readSignInConfig(process.env, { hosted: pub !== null, origin: issuer })
  if ('refuse' in signInRead) throw new Error(signInRead.refuse)
  const signIn = signInRead.config as SignInConfig

  const states: Record<string, State> = Object.fromEntries(Object.keys(TEST_PEOPLE).map(k => [k, 'usual']))
  const now = (who: string): RolesPerson => states[who] === 'no-role' ? { ...TEST_PEOPLE[who]!, roles: [] as Role[], nodes: [] } : TEST_PEOPLE[who]!
  const load = () => store.replaceRoles({
    roles_version: 'test', people: Object.keys(TEST_PEOPLE).filter(k => states[k] !== 'gone').map((k, i) => ({ ...now(k), email_keys: [String(i + 1).padStart(64, '0')] })),
  })
  await load()

  const people = createServer((req, res) => { void peoplePage(req, res).catch(err => json(res, 500, { error: String(err) })) })
  async function peoplePage(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const mine = req.headers.host === `localhost:${port + 1}` || req.headers.host === `127.0.0.1:${port + 1}`
    if (!mine && pub === null) return json(res, 403, { error: 'not this machine\'s' })
    const u = new URL(req.url ?? '/', `http://localhost:${port + 1}`), next = u.searchParams.get('next') ?? '/'
    // Coming from this machine says nothing of who asks, so with `public` it is the key that opens this page.
    if (!mine || !`${u.pathname}/`.startsWith(`${under}/`)) return json(res, 404, { error: 'not found' })
    const [, verb = '', who, what] = u.pathname.slice(under.length).split('/')
    const person = who ? TEST_PEOPLE[who] : undefined
    if (verb === '' && req.method === 'GET') {
      const q = `?next=${encodeURIComponent(next)}`
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' })
      res.end(`<!doctype html><meta charset="utf-8"><title>Test people</title><style>body{font:16px/1.5 system-ui;max-width:44rem;margin:3rem auto;padding:0 1rem}li{margin:1rem 0}form{display:inline}</style>
<h1>Who are you, for this test?</h1><p>Invented people, on this machine only.${pub === null ? '' : ` Each link signs one browser in at ${esc(issuer)}, once, within 15 minutes.`}${next === '/' ? '' : ' You come back to the agent\'s request after.'}</p><ul>${Object.entries(TEST_PEOPLE).map(([k, p]) =>
    `<li><a href="${under}/as/${k}${q}"><b>Sign in as ${esc(p.name)}</b></a> (${states[k]}: ${states[k] === 'gone' ? 'not on the records' : esc(JSON.stringify({ roles: now(k).roles, nodes: now(k).nodes }))})<br>${
      (['usual', 'no-role', 'gone'] as const).map(s => `<form method="post" action="${under}/set/${k}/${s}${q}"><button>${{ usual: 'As usual', 'no-role': 'Take the Role away', gone: 'Take off the records' }[s]}</button></form>`).join(' ')}</li>`).join('')}</ul>`)
      return
    }
    if (!person) return json(res, 404, { error: `one of ${Object.keys(TEST_PEOPLE).join(', ')}` })
    const session = () => issueSession(store!, signIn, { sub: person.id, roles: now(who!).roles, nodes: now(who!).nodes }, new Date())
    /** A link of the house's own kind, as its mail carries it: the browser that opens it first is signed in. */
    const link = async () => {
      const token = randomBytes(32).toString('base64url'), at = Date.now(), returnTo = safeReturn(next, issuer, null)
      await store!.putLink({ tokenHash: tokenHash(token), personId: person.id, returnTo, created: new Date(at).toISOString(), expires: new Date(at + LINK_TTL_MS).toISOString() })
      return `${issuer}/sign-in/link?token=${token}`
    }
    if (pub !== null && req.method === 'GET' && (verb === 'as' || verb === 'link')) {
      if (verb === 'as') res.writeHead(302, { location: await link(), 'cache-control': 'no-store' }).end(); else res.writeHead(200, { 'content-type': 'text/plain', 'cache-control': 'no-store' }).end(await link())
      return
    }
    if (pub !== null && verb !== 'set') return json(res, 404, { error: 'not found' })
    if (verb === 'as' && req.method === 'GET') {
      const to = next.startsWith('/') && !next.startsWith('//') && !next.includes('\\') ? next : '/'
      res.writeHead(302, { 'set-cookie': await session(), location: `${issuer}${to}` }).end()
      return
    }
    if (verb === 'cookie' && req.method === 'GET') { res.writeHead(200, { 'content-type': 'text/plain' }).end((await session()).split(';')[0]); return }
    if (verb === 'set' && req.method === 'POST' && (what === 'usual' || what === 'no-role' || what === 'gone')) {
      if (req.headers.origin !== undefined && req.headers.origin !== `http://${req.headers.host}`) return json(res, 403, { error: 'not from this page' })
      states[who!] = what
      await load()
      res.writeHead(303, { location: `${under}/?next=${encodeURIComponent(next)}` }).end()
      return
    }
    json(res, 404, { error: 'GET /, GET /as/<who>, GET /cookie/<who>, POST /set/<who>/<usual|no-role|gone>' })
  }

  const cert = pub?.here ? certificateIn(dir) : null, answers = (req: IncomingMessage, res: ServerResponse) => { void shelfAnswers(req, res).catch(err => json(res, 500, { error: String(err) })) }
  const shelf = cert ? createHttpsServer({ key: cert.key, cert: cert.cert }, answers) : createServer(answers)
  // At localhost this stands where a hosted house's proxy does: it holds the certificate and passes on every byte.
  const open = new Set<Socket>(), front = cert === null ? null : createTlsServer({ key: cert.key, cert: cert.cert }, s => {
    const to = connectTo(inner, '127.0.0.1'); for (const [a, b] of [[s, to], [to, s]] as const) { open.add(a); a.on('close', () => { open.delete(a); b.destroy() }); a.on('error', () => b.destroy()); a.pipe(b) }
  })
  const about = `${new URL(shelfAt).origin}/.well-known/oauth-protected-resource/mcp`
  let kept: { keys: JsonWebKey[]; until: number } | null = null
  /** The house's key set, asked for once in five minutes (what the house's own cache header says). */
  async function keysNow(): Promise<{ keys: JsonWebKey[] }> {
    if (kept && kept.until > Date.now()) return kept
    const at = `${issuer}${ROUTES.jwks}`, r = cert === null ? await fetch(at).then(async a => ({ status: a.status, text: await a.text() }))
      : await new Promise<{ status: number; text: string }>((ok, bad) => { httpsGet(at, { ca: cert.cert }, a => { let text = ''; a.setEncoding('utf8').on('data', d => { text += d }).on('end', () => ok({ status: a.statusCode ?? 0, text })) }).on('error', bad) })
    if (r.status !== 200) throw new Error(`the key set answered ${r.status}`)
    kept = { keys: (JSON.parse(r.text) as { keys: JsonWebKey[] }).keys, until: Date.now() + 300_000 }
    return kept
  }
  /** The least a resource does: says where to sign in, checks the token with the published file, answers one tool. */
  async function shelfAnswers(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const { pathname } = new URL(req.url ?? '/', shelfAt)
    if (pathname.startsWith('/.well-known/oauth-protected-resource')) return json(res, 200, { resource: shelfAt, authorization_servers: [issuer], scopes_supported: ['read'], bearer_methods_supported: ['header'] })
    if (pathname !== '/mcp') return json(res, 404, { error: 'not found' })
    const keySet = await keysNow()
    const access = verifyAccess(/^Bearer (.+)$/.exec(req.headers.authorization ?? '')?.[1] ?? '', keySet, new Date(), { iss: issuer, aud: shelfAt })
    if (!access) return json(res, 401, { error: 'invalid_token' }, { 'www-authenticate': `Bearer resource_metadata="${about}"` })
    if (req.method !== 'POST') return json(res, 405, { error: 'POST only' }, { allow: 'POST' })
    const chunks: Buffer[] = []
    for await (const c of req) chunks.push(c as Buffer)
    const m = JSON.parse(Buffer.concat(chunks).toString('utf8')) as { id?: unknown; method?: string; params?: { protocolVersion?: string } }
    if (m.id === undefined) { res.writeHead(202).end(); return }
    const result = m.method === 'initialize' ? { protocolVersion: m.params?.protocolVersion ?? '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'test-shelf', version: '1' } }
      : m.method === 'tools/list' ? { tools: [{ name: 'what_was_i_given', description: 'Says what the access token of this connection says: its Roles, its nodes, its connection and when it ends.', inputSchema: { type: 'object', properties: {} } }] }
        : m.method === 'tools/call' ? { content: [{ type: 'text', text: JSON.stringify(access) }] } : m.method === 'ping' ? {} : null
    json(res, 200, result === null ? { jsonrpc: '2.0', id: m.id, error: { code: -32601, message: 'no such method' } } : { jsonrpc: '2.0', id: m.id, result })
  }
  let timer: NodeJS.Timeout | undefined
  let closing: Promise<void> | null = null
  const close = () => closing ??= shut()
  const shut = async () => { clearTimeout(timer); for (const f of [join(dir, PEOPLE_FILE), ...(cert ? [cert.file] : [])]) rmSync(f, { force: true }); for (const s of [people, shelf]) { s.closeAllConnections(); s.close() } front?.close(); for (const s of open) s.destroy(); await running.close() }
  try { await listen(people, port + 1); if (here) await listen(shelf, port + 2); if (front) await listen(front, port) } catch (err) { await close(); throw err }
  if (pub !== null) { rmSync(join(dir, PEOPLE_FILE), { force: true }); writeFileSync(join(dir, PEOPLE_FILE), peopleAt, { mode: 0o600 }) } // one left behind would keep its own mode
  if (o.stopAfterMs !== undefined) timer = setTimeout(() => { say('Its time is over: the test house has stopped.'); void close().finally(() => o.stopped?.()) }, o.stopAfterMs)

  const { resources } = read.settings
  for (const line of [
    '', `A test house is running${pub === null ? '' : ', as a hosted house'}. Everyone in it is invented; stop it with Ctrl-C.`,
    ...(o.stopAfterMs === undefined ? [] : [`It stops by itself at ${new Date(Date.now() + o.stopAfterMs).toISOString()}.`]), '',
    ...(here ? [] : [`ANYONE WHO HAS THE ADDRESS ${issuer} CAN REACH THIS HOUSE UNTIL IT IS STOPPED.`, `Send only port ${port} on to it, never ${port + 1}: that one hands out sign-ins.`, '']),
    ...(cert === null ? [] : [`Its certificate is its own, for this run only: ${cert.file}. A browser warns about it. Tell a client of the file for its run (for Node: NODE_EXTRA_CA_CERTS); never add it to a trusted list.`, '']),
    `  issuer (iss)        ${issuer}`, `  its metadata        ${issuer}/.well-known/oauth-authorization-server`, `  its key set         ${issuer}${ROUTES.jwks}`,
    ...resources.map((r, i) => `  ${i === 0 ? 'resources (aud)   ' : '                  '}  ${r.address}  (${r.name})`),
    `  ways open           ${read.settings.ways.join(', ')}`, `  ids made beforehand ${read.settings.agents.map(a => a.id).join(', ') || 'none'}`, '',
    // At a public address what is printed may be a hosting service's log, so the people's page and its key are not in it.
    ...(here ? [`Sign a browser in, change a Role, or take someone off the records: ${peopleAt}`, ...Object.entries(TEST_PEOPLE).map(([k, p]) => `  ${p.name.padEnd(18)}  ${peopleAt}/as/${k}`)]
      : [`Its people: ${Object.keys(TEST_PEOPLE).join(', ')}. The address of their page is in ${join(dir, PEOPLE_FILE)}, until the house stops.`]),
    pub === null ? `For a script, the cookie of one of them (${LOCAL_COOKIE_NAME}=…): curl ${peopleAt}/cookie/steward` : `${here ? 'Each is a one-time link, good for 15 minutes' : 'Each signs in by a one-time link, good for 15 minutes'}. To print one, from a shell on this machine: npm run -s house:agents-test -- --link steward${o.dir ? ` --dir ${dir}` : port === 4790 ? '' : ` --port ${port}`}`, '',
    `Kept in ${dir} (start again: the same house; --fresh: an empty one).`, '',
  ]) say(line)
  return { issuer, keySet: `${issuer}${ROUTES.jwks}`, people: peopleAt, resources, certificate: cert?.file ?? null, running, close }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2), known = ['--port', '--file', '--resource', '--dir', '--public', '--bind', '--stop-after', '--link']
  const value = (flag: string) => { const i = args.indexOf(flag); return i >= 0 ? args[i + 1] : undefined }
  const strange = args.find((a, i) => a !== '--fresh' && a !== '--new-agents-key' && a !== '--old-key-too' && !known.includes(a) && !known.includes(args[i - 1] ?? ''))
  const from = process.env.INIT_CWD ?? process.cwd(), given = value('--public'), port = Number(value('--port') ?? (given !== undefined || args.includes('--link') ? process.env.PORT : undefined) ?? 4790)
  const stopAfter = value('--stop-after'), stopAfterMs = stopAfter === undefined ? undefined : parseEvery(stopAfter)
  if (strange !== undefined || !Number.isInteger(port) || port < 1024 || port > 65532 || stopAfterMs === null || (stopAfterMs ?? 0) > 86_400_000 || known.some(k => args.includes(k) && value(k) === undefined)) {
    console.error('Use: npm run house:agents-test -- [--resource <address>] [--file <agents.yaml>] [--port <number>] [--dir <folder>] [--fresh] [--new-agents-key [--old-key-too]] [--public <https address> [--bind <ip>]] [--stop-after <time, such as 2h, a day at most>], or -- --link <steward|node-lead|network-member|member> [--port <number>] [--dir <folder>]')
    process.exit(1)
  }
  try {
    const file = value('--file'), dir = value('--dir'), pub = given, bind = value('--bind'), who = value('--link')
    if (who !== undefined) { console.log(await oneTimeLink(dir ? resolve(from, dir) : folderOf(port, true), who)); process.exit(0) }
    const house = await startTestHouse({ port, resource: value('--resource'), ...(file ? { file: resolve(from, file) } : {}), ...(dir ? { dir: resolve(from, dir) } : {}), fresh: args.includes('--fresh'), newAgentsKey: args.includes('--new-agents-key'), oldKeyToo: args.includes('--old-key-too'), ...(pub !== undefined ? { public: pub } : {}), ...(bind !== undefined ? { bind } : {}), ...(stopAfterMs ? { stopAfterMs, stopped: () => process.exit(0) } : {}) })
    for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) process.on(s, () => { void house.close().then(() => process.exit(0), () => process.exit(1)) })
  } catch (err) { console.error(err instanceof Error ? err.message : String(err)); process.exit(1) }
}
