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
// --new-agents-key starts the same house with another key for agents' tokens, to see a key change from outside, as
// after a leak; with --old-key-too, a planned one: the old key is served beside it for 20 minutes.
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { parse, stringify } from 'yaml'
import { verifyAccess } from '../lib/house-tokens.mjs'
import { AGENT_KEY_ENV, OLD_KEY_ENV, OLD_UNTIL_ENV, readAgentsFile } from '../server/agents/config.ts'
import { ROUTES } from '../server/agents/provider.ts'
import type { Role, RolesPerson } from '../server/private/store.ts'
import { startServer, type Running } from '../server/serve.ts'
import { LOCAL_COOKIE_NAME, readSignInConfig, type SignInConfig } from '../server/session/config.ts'
import { issueSession } from '../server/session/person.ts'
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

export interface TestHouse {
  issuer: string; keySet: string; people: string; resources: { address: string; name: string }[]
  running: Running; close(): Promise<void>
}
export interface TestHouseOptions { port?: number; file?: string; resource?: string; dir?: string; fresh?: boolean; newAgentsKey?: boolean; oldKeyToo?: boolean; say?: (line: string) => void }

const esc = (s: string) => s.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`)
const listen = (server: Server, port: number) => new Promise<void>((ok, bad) => { server.once('error', bad); server.listen(port, '127.0.0.1', () => ok()) })
const json = (res: ServerResponse, status: number, body: unknown, headers: Record<string, string> = {}) => { res.writeHead(status, { 'content-type': 'application/json', ...headers }); res.end(JSON.stringify(body)) }

export async function startTestHouse(o: TestHouseOptions = {}): Promise<TestHouse> {
  const port = o.port ?? 4790, say = o.say ?? (line => console.log(line))
  const issuer = `http://localhost:${port}`, peopleAt = `http://localhost:${port + 1}`, shelfAt = `http://localhost:${port + 2}/mcp`
  const dir = resolve(o.dir ?? join(tmpdir(), `${MARK}-${port}`)), repo = join(dir, 'instance'), mark = join(dir, MARK)
  if (existsSync(dir) && !existsSync(mark)) throw new Error(`${dir} is there and is not a test house's folder. Name another with --dir.`)
  if (o.fresh && existsSync(mark)) rmSync(dir, { recursive: true })
  for (const d of [join(repo, 'data'), join(repo, 'house'), join(dir, 'private'), join(dir, 'home')]) mkdirSync(d, { recursive: true, mode: 0o700 })
  writeFileSync(mark, 'A test house for agents\' sign-in. Everything in this folder is invented; delete it when you like.\n')

  const file = o.file ?? fileURLToPath(new URL('./agents-test.yaml', import.meta.url))
  const doc = parse(readFileSync(file, 'utf8')) as { resources?: { address?: string; name: string; reads: string }[] }
  for (const r of doc.resources ?? []) if (r.address === 'http://localhost:4792/mcp') r.address = shelfAt // it moves with --port
  if (o.resource) (doc.resources ??= []).push({ address: o.resource, name: 'Your own server', reads: 'Whatever the server you are testing answers.' })
  writeFileSync(join(repo, 'house', 'agents.yaml'), stringify(doc))
  const read = readAgentsFile(repo, false)
  if (read.kind !== 'on') throw new Error(`${file}: ${read.kind === 'wrong' ? read.why : 'it is not there.'}`)

  if (!existsSync(join(repo, '.git'))) {
    writeFileSync(join(repo, 'data', 'members.yaml'), 'schema_version: "2.0"\nmembers: []\n')
    writeFileSync(join(repo, 'federation.yaml'), 'version: "3.0"\nnetwork: example\nidentity:\n  name: Example Org\n')
    writeFileSync(join(repo, 'IDENTITY.md'), '# Example Org\n')
    execFileSync('git', ['init', '-q', '-b', 'main', repo], { stdio: 'ignore' })
  }
  const keyFile = join(dir, 'keys.json')
  if (!existsSync(keyFile)) writeFileSync(keyFile, JSON.stringify({ session: newPrivateJwk(), agents: newPrivateJwk() }), { mode: 0o600 })
  const keys = JSON.parse(readFileSync(keyFile, 'utf8')) as { session: JsonWebKey; agents: JsonWebKey }
  const old = o.newAgentsKey && o.oldKeyToo ? { [OLD_KEY_ENV]: JSON.stringify({ kty: 'OKP', crv: 'Ed25519', x: keys.agents.x }), [OLD_UNTIL_ENV]: new Date(Date.now() + 20 * 60_000).toISOString() } : {}
  if (o.newAgentsKey) { keys.agents = newPrivateJwk(); writeFileSync(keyFile, JSON.stringify(keys), { mode: 0o600 }) }

  // This process is the test house's alone: nothing a shell has set for a real one reaches it.
  for (const k of Object.keys(process.env)) if (/^(ORG_OS_|HOUSE_|SESSION_COOKIE|RESEND_|MAIL_FROM)/.test(k)) delete process.env[k]
  Object.assign(process.env, {
    ORG_OS_PRIVATE_DIR: join(dir, 'private'), ORG_OS_ADMIN_HOME: join(dir, 'home'),
    HOUSE_SESSION_PRIVATE_JWK: JSON.stringify(keys.session), [AGENT_KEY_ENV]: JSON.stringify(keys.agents), ...old,
  })
  const appDist = fileURLToPath(new URL('../app/dist', import.meta.url))
  const running = await startServer({
    repo, port, ...(existsSync(appDist) ? { appDist } : {}), agents: { signInPage: next => `${peopleAt}/?next=${encodeURIComponent(next)}` },
  })
  const store = running.privateStore
  if (!store) { await running.close(); throw new Error('The test house\'s store could not be opened.') }
  const signInRead = readSignInConfig(process.env, { hosted: false, origin: issuer })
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
    if (req.headers.host !== `localhost:${port + 1}` && req.headers.host !== `127.0.0.1:${port + 1}`) return json(res, 403, { error: 'not this machine\'s' })
    const u = new URL(req.url ?? '/', peopleAt), next = u.searchParams.get('next') ?? '/'
    const [, verb, who, what] = u.pathname.split('/')
    const person = who ? TEST_PEOPLE[who] : undefined
    if (verb === '' && req.method === 'GET') {
      const q = `?next=${encodeURIComponent(next)}`
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' })
      res.end(`<!doctype html><meta charset="utf-8"><title>Test people</title><style>body{font:16px/1.5 system-ui;max-width:44rem;margin:3rem auto;padding:0 1rem}li{margin:1rem 0}form{display:inline}</style>
<h1>Who are you, for this test?</h1><p>Invented people, on this machine only.${next === '/' ? '' : ' You come back to the agent\'s request after.'}</p><ul>${Object.entries(TEST_PEOPLE).map(([k, p]) =>
    `<li><a href="/as/${k}${q}"><b>Sign in as ${esc(p.name)}</b></a> (${states[k]}: ${states[k] === 'gone' ? 'not on the records' : esc(JSON.stringify({ roles: now(k).roles, nodes: now(k).nodes }))})<br>${
      (['usual', 'no-role', 'gone'] as const).map(s => `<form method="post" action="/set/${k}/${s}${q}"><button>${{ usual: 'As usual', 'no-role': 'Take the Role away', gone: 'Take off the records' }[s]}</button></form>`).join(' ')}</li>`).join('')}</ul>`)
      return
    }
    if (!person) return json(res, 404, { error: `one of ${Object.keys(TEST_PEOPLE).join(', ')}` })
    const session = () => issueSession(store!, signIn, { sub: person.id, roles: now(who!).roles, nodes: now(who!).nodes }, new Date())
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
      res.writeHead(303, { location: `/?next=${encodeURIComponent(next)}` }).end()
      return
    }
    json(res, 404, { error: 'GET /, GET /as/<who>, GET /cookie/<who>, POST /set/<who>/<usual|no-role|gone>' })
  }

  const shelf = createServer((req, res) => { void shelfAnswers(req, res).catch(err => json(res, 500, { error: String(err) })) })
  const about = `http://localhost:${port + 2}/.well-known/oauth-protected-resource/mcp`
  let kept: { keys: JsonWebKey[]; until: number } | null = null
  /** The house's key set, asked for once in five minutes (what the house's own cache header says). */
  async function keysNow(): Promise<{ keys: JsonWebKey[] }> {
    if (kept && kept.until > Date.now()) return kept
    const r = await fetch(`${issuer}${ROUTES.jwks}`)
    if (!r.ok) throw new Error(`the key set answered ${r.status}`)
    kept = { keys: (await r.json() as { keys: JsonWebKey[] }).keys, until: Date.now() + 300_000 }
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
  const close = async () => { for (const s of [people, shelf]) { s.closeAllConnections(); s.close() } await running.close() }
  try { await listen(people, port + 1); await listen(shelf, port + 2) } catch (err) { await close(); throw err }

  const { resources } = read.settings
  for (const line of [
    '', 'A test house is running. Everyone in it is invented; stop it with Ctrl-C.', '',
    `  issuer (iss)        ${issuer}`, `  its metadata        ${issuer}/.well-known/oauth-authorization-server`, `  its key set         ${issuer}${ROUTES.jwks}`,
    ...resources.map((r, i) => `  ${i === 0 ? 'resources (aud)   ' : '                  '}  ${r.address}  (${r.name})`),
    `  ways open           ${read.settings.ways.join(', ')}`, `  ids made beforehand ${read.settings.agents.map(a => a.id).join(', ') || 'none'}`, '',
    `Sign a browser in, change a Role, or take someone off the records: ${peopleAt}`,
    ...Object.entries(TEST_PEOPLE).map(([k, p]) => `  ${p.name.padEnd(18)}  ${peopleAt}/as/${k}`),
    `For a script, the cookie of one of them (${LOCAL_COOKIE_NAME}=…): curl ${peopleAt}/cookie/steward`, '',
    `Kept in ${dir} (start again: the same house; --fresh: an empty one).`, '',
  ]) say(line)
  return { issuer, keySet: `${issuer}${ROUTES.jwks}`, people: peopleAt, resources, running, close }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2), known = ['--port', '--file', '--resource', '--dir']
  const value = (flag: string) => { const i = args.indexOf(flag); return i >= 0 ? args[i + 1] : undefined }
  const strange = args.find((a, i) => a !== '--fresh' && a !== '--new-agents-key' && a !== '--old-key-too' && !known.includes(a) && !known.includes(args[i - 1] ?? ''))
  const from = process.env.INIT_CWD ?? process.cwd(), port = Number(value('--port') ?? 4790)
  if (strange !== undefined || !Number.isInteger(port) || port < 1024 || port > 65533) {
    console.error('Use: npm run house:agents-test -- [--resource <address>] [--file <agents.yaml>] [--port <number>] [--dir <folder>] [--fresh] [--new-agents-key [--old-key-too]]')
    process.exit(1)
  }
  try {
    const file = value('--file'), dir = value('--dir')
    const house = await startTestHouse({ port, resource: value('--resource'), ...(file ? { file: resolve(from, file) } : {}), ...(dir ? { dir: resolve(from, dir) } : {}), fresh: args.includes('--fresh'), newAgentsKey: args.includes('--new-agents-key'), oldKeyToo: args.includes('--old-key-too') })
    for (const s of ['SIGINT', 'SIGTERM'] as const) process.on(s, () => { void house.close().then(() => process.exit(0), () => process.exit(1)) })
  } catch (err) { console.error(err instanceof Error ? err.message : String(err)); process.exit(1) }
}
