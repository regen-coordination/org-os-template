// The agents' addresses on the house (0.7.10): what an agent's program, and the person's browser, ask here. Mounted before
// the request guard, which takes no form, with the guard's own question about the Host asked first; before the hosted
// headers, whose policy would stop the browser's way back to the agent; and with limits of its own.
//
// Off, every address of the feature answers as one that is not there (`notThere`). The house itself takes no agent's token
// anywhere: it only gives them.
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { IncomingMessage, type ServerResponse } from 'node:http'
import type { Context, MiddlewareHandler } from 'hono'
import { RESPONSE_ALREADY_SENT } from '@hono/node-server/utils/response'
import { CONNECTED_AGENTS } from '../../lib/connected-agents.mjs'
import type { GuardDeps } from '../federation/remote.ts'
import { refusal, type GuardScope } from '../guard.ts'
import { LIMITED } from '../hosted/access.ts'
import { Buckets, clientAddress, RATE } from '../hosted/limits.ts'
import type { PrivateStore, RolesPerson } from '../private/store.ts'
import { orgName } from '../resources/util.ts'
import type { SignInConfig } from '../session/config.ts'
import { readPersonCookie } from '../session/person.ts'
import { agentFacts, LOOPBACK, placeOf, placeWords } from './addresses.ts'
import { AGENT_KEY_ENV, AGENTS_FILE, OLD_KEY_OVER, readAgentsFile, type AgentKey, type AgentSettings } from './config.ts'
import { isDocumentId, keepDocument } from './documents.ts'
import { consentPage, NOT_CONNECTED, NOT_TICKED, pageHeaders, refusedPage, START_AGAIN, TOO_SOON } from './pages.ts'
import { agentRoute, CONSENT_PREFIX, derived, knownAgent, LIBRARY_SESSION, listedResource, makeProvider, METADATA_PATH, REGISTERED_PREFIX, RESPONSE_MODES, ROUTES } from './provider.ts'
import { ConnectionOver, CONNECTIONS_MAX, newConnectionId, TooMany, type AgentRows } from './rows.ts'

export interface AgentsDeps {
  repo: string
  hosted: boolean
  store: PrivateStore | null
  signIn: SignInConfig | null
  /** `readAgentKey`'s: null when it is not set. */
  key: AgentKey | null
  /** The house's origin, with no slash at its end: `iss`, as the session's is. */
  issuer: string
  guard: GuardScope
  trustProxy: boolean
  /** What metadata documents are read with: `fetch`, and the names' addresses. */
  net: GuardDeps
  /** Where someone not signed in goes, to come back to `next`. Default: the house's sign-in page. */
  signInPage?: (next: string) => string
}

export interface Agents {
  middleware: MiddlewareHandler
  /** After the hosted headers: while the feature is off, the answer of each address of it, the person's list included,
   *  whatever the method: the one an unknown address under /.well-known/ gets, which says nothing of agents. */
  notThere: MiddlewareHandler
  /** The settings while agents can sign in here; null while they cannot, whatever keeps it off. */
  settings(): AgentSettings | null
  /** Reads the file and, when it turns the feature on, loads what it needs; whatever keeps it off is said in the log. */
  start(): Promise<void>
}

interface On { settings: AgentSettings; provider: Library; rows: AgentRows }
/** What is used of the protocol library here. */
interface Library {
  callback(): (req: IncomingMessage, res: ServerResponse) => Promise<void>
  interactionDetails(req: IncomingMessage, res: ServerResponse): Promise<{ uid: string; params: Record<string, unknown> }>
  interactionResult(req: IncomingMessage, res: ServerResponse, result: Record<string, unknown>): Promise<string>
  Grant: new (o: { jti: string; accountId: string; clientId: string }) => { addResourceScope(resource: string, scope: string): void; save(): Promise<string> }
}
type Node = { incoming: IncomingMessage; outgoing: ServerResponse }

/** What an address that is not here answers, an unknown one under /.well-known/ (serve.ts) and these while off alike. */
export const NOT_HERE = { error: 'not found' } as const
const LIST = /^\/api\/session\/agents(?:\/[^/]+)?$/
const QUERY_MAX = 6000
/** What an agent has travel with the person and back (`state`), in bytes: it is kept with every sign-in under way. */
const STATE_MAX = 1024
/** A yes sooner than this after the house served the page was not read first. */
const READ_MS = 2000
/** What an agent asks an identity provider, which this is not. */
const NOT_OURS = ['nonce', 'max_age', 'acr_values', 'claims', 'claims_locales', 'id_token_hint']
const HELD_MS = 1000
const ASKED_TOO_OFTEN = (s: number) => `This address has asked too often in a short time. Nothing is wrong with the server. Wait ${s} seconds, then try again.`
const BODY_MAX = 8 * 1024
/** Registrations in the whole house. It takes 31 minutes and 20 seconds at this limit to push out an agent that just
 *  registered (`CLIENT_CAP`), and a sign-in is open for 30 (`TTL.asking`). So an agent whose sign-in opens within 80 seconds of
 *  registering stays while it is open; one that opens it later may be pushed out, and so may any in a house with more than
 *  some 40 registered agents in use, since those are counted and never make room. Never change one of the three alone. */
export const REGISTRATIONS = { ratePerMin: 30, burst: 60 } as const
const LIBRARY_PATHS: Record<string, string[]> = {
  [METADATA_PATH]: ['GET', 'HEAD', 'OPTIONS'], [ROUTES.jwks]: ['GET', 'HEAD', 'OPTIONS'],
  [ROUTES.token]: ['POST', 'OPTIONS'], [ROUTES.revocation]: ['POST', 'OPTIONS'],
}
const RESUMED = new RegExp(`^${ROUTES.authorization}/[A-Za-z0-9_-]{8,64}$`)
const ASKED = new RegExp(`^${CONSENT_PREFIX}([A-Za-z0-9_-]{8,64})$`)

export function agentSignIn(d: AgentsDeps): Agents {
  const { host, protocol } = new URL(d.issuer)
  const signInPage = d.signInPage ?? (next => `/sign-in?next=${encodeURIComponent(next)}`)
  const limits = {
    // Per address. A company's servers refresh for many people from one address, so the token's is wide; and an agent reads
    // the metadata before each refresh, so reading is twice as wide: it is never what stops a refresh.
    ask: new Buckets({ ratePerMin: 60, burst: 40 }), token: new Buckets({ ratePerMin: 600, burst: 200 }), read: new Buckets({ ratePerMin: 1200, burst: 400 }),
    register: new Buckets({ ratePerMin: 1, burst: 10 }), registerAll: new Buckets(REGISTRATIONS),
    // Per person: each may make the house read another host.
    document: new Buckets({ ratePerMin: 6, burst: 6 }),
  }

  let said: string | null = null
  const off = (why: string | null): null => {
    if (why !== said && why !== null) console.error(`org-os admin: ${why} Agents cannot sign in here.`)
    said = why
    return null
  }
  let library: Promise<Library> | null = null
  const settingsNow = (): AgentSettings | null => { const f = readAgentsFile(d.repo, d.hosted); return f.kind === 'on' ? f.settings : null }

  /** The metadata and the key set are answered from memory: whatever the number of requests, the file is looked at again
   *  for them once a second at most. Every other address looks each time. */
  let held: { at: number; state: Promise<On | null>; settings: AgentSettings | null } | null = null
  const onHeld = (): Promise<On | null> => {
    const age = held === null ? Infinity : Date.now() - held.at
    if (age >= 0 && age < HELD_MS) return held!.state
    const now = { at: Date.now(), state: on(), settings: null as AgentSettings | null }
    now.state = now.state.then(s => { now.settings = s?.settings ?? null; return s }, err => { if (held === now) held = null; throw err })
    held = now
    return now.state
  }

  async function on(): Promise<On | null> {
    const file = readAgentsFile(d.repo, d.hosted)
    if (file.kind === 'none') return off(null)
    if (file.kind === 'wrong') return off(`${AGENTS_FILE} is not used: ${file.why}`)
    if (d.key === null) return off(`${AGENTS_FILE} is there and ${AGENT_KEY_ENV} is not set.`)
    if (d.signIn === null) return off(`${AGENTS_FILE} is there and sign-in by email, whose sessions it rests on, is not set up.`)
    if (d.store === null) return off(`${AGENTS_FILE} is there and the private store could not be opened.`)
    const { store, key } = d
    const rows = await store.agentRows()
    library ??= (makeProvider({
      store, rows, key, issuer: d.issuer, settings: settingsNow, shown: () => held?.settings ?? null, newId: () => `${REGISTERED_PREFIX}${randomBytes(12).toString('hex')}`,
    }) as Promise<Library>).catch(err => { library = null; throw err })
    const provider = await library
    said = null
    return { settings: file.settings, provider, rows }
  }

  /** Hands the request to the library as it came, but for what only this house may say: its own address, never the
   *  request's; and the library's session cookie, taken out, so that nobody is remembered. `instead`: a body this house
   *  has read and gives in its own words. */
  async function toLibrary(c: Context, provider: Library, instead?: string): Promise<Response> {
    const { incoming: came, outgoing } = c.env as Node
    const incoming = instead === undefined ? came : asking(came, instead)
    const h = incoming.headers
    for (const k of Object.keys(h)) if (k === 'forwarded' || k.startsWith('x-forwarded-')) delete h[k]
    h.host = h['x-forwarded-host'] = host
    h['x-forwarded-proto'] = protocol.slice(0, -1)
    if (h.cookie) h.cookie = h.cookie.split(';').map(p => p.trim()).filter(p => !p.startsWith(LIBRARY_SESSION)).join('; ')
    for (const [k, v] of Object.entries(pageHeaders())) if (k !== 'Cache-Control') outgoing.setHeader(k, v)
    await provider.callback()(incoming, outgoing)
    return RESPONSE_ALREADY_SENT
  }

  const show = (c: Context, html: string, status: 200 | 400 | 401 | 403 | 429, formTo: string | null = null) => c.html(html, status, pageHeaders(formTo))
  const no = (c: Context, sentences: string[], status: 400 | 401 | 403 | 429 = 400) => show(c, refusedPage(NOT_CONNECTED, sentences), status)
  const over = (c: Context) => no(c, ['This request is over, or it was started in another browser.', START_AGAIN])
  const none = (c: Context) => c.json(NOT_HERE, 404)

  /** Who is signed in, or the answer for someone who is not: to the sign-in page and back, or, for a sign-in that is no
   *  person's on the records (a wallet's, a guest's), why it does not do. */
  function whoAsks(c: Context, next: string): { person: RolesPerson; session: string } | Response {
    const read = readPersonCookie(d.store!, d.signIn!, c.req.header('cookie'), () => new Date())
    if (read?.kind === 'person') return { person: read.person, session: read.claims.jti }
    if (read?.kind === 'guest') return no(c, ['You are signed in with an account that belongs to nobody on this organisation\'s records, so there is nothing an agent could read as you.', 'Sign out, sign in with your email address, and start again from your agent.'], 403)
    return c.redirect(signInPage(next), 302)
  }

  async function authorize(c: Context, { settings, provider, rows }: On): Promise<Response> {
    const query = new URL(c.req.url).search.slice(1)
    if (query.length > QUERY_MAX) return no(c, ['The agent\'s request is too long.', START_AGAIN])
    const q = new URLSearchParams(query)
    // Back from the sign-in page: the request as it first came, which travelled in letters no address rule stops at.
    const kept = q.get('r')
    if (kept !== null) return c.redirect(`${ROUTES.authorization}?${Buffer.from(kept, 'base64url').toString('utf8').replace(/[^\x21-\x7e]/g, '')}`, 302)
    const who = whoAsks(c, `${ROUTES.authorization}?r=${Buffer.from(query, 'utf8').toString('base64url')}`)
    if (who instanceof Response) return who
    const id = q.get('client_id') ?? ''
    if (settings.ways.includes('document') && isDocumentId(id) && !settings.agents.some(a => a.id === id)) {
      if (!limits.document.take(who.person.id).ok) return no(c, ['You have asked for too many agents in a short time.', 'Wait a minute, then start again from your agent.'], 429)
      const problem = await keepDocument(rows, id, d.net)
      if (problem !== null) return no(c, [problem, START_AGAIN])
    }
    if (q.getAll('state').some(s => Buffer.byteLength(s) > STATE_MAX)) return no(c, ['The agent\'s request is too long.', START_AGAIN])
    const mode = q.get('response_mode')
    if (mode !== null && !RESPONSE_MODES.includes(mode)) return no(c, ['The agent asked for its answer in a way this house does not give one.', START_AGAIN])
    // There is one thing to agree to, whatever an agent asks for, and the answer names it.
    for (const k of NOT_OURS) q.delete(k)
    q.set('scope', 'read')
    ;(c.env as Node).incoming.url = `${ROUTES.authorization}?${q}`
    return toLibrary(c, provider)
  }

  /** The consent page's own token: only this house can make it, for this request, this person, this sign-in and the time
   *  the page was served, which it says first. */
  const ticketOf = (uid: string, who: { person: RolesPerson; session: string }, served: string) =>
    `${served}.${createHmac('sha256', derived(d.key!, 'consent')).update(JSON.stringify([uid, who.person.id, who.session, served])).digest('base64url')}`
  const same = (a: string, b: string) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y) }

  async function asked(c: Context, { settings, provider, rows }: On, uid: string): Promise<Response> {
    const { incoming, outgoing } = c.env as Node
    const posted = c.req.method === 'POST'
    if (posted) {
      const origin = c.req.header('origin')
      if (origin !== undefined && origin !== d.issuer) return no(c, ['That answer did not come from this house\'s own page.', START_AGAIN], 403)
    }
    const who = whoAsks(c, `${CONSENT_PREFIX}${uid}`)
    if (who instanceof Response) return who
    let under: { uid: string; params: Record<string, unknown> }
    try { under = await provider.interactionDetails(incoming, outgoing) } catch { return over(c) }
    if (under.uid !== uid) return over(c)
    const { client_id: id, redirect_uri: to, resource } = under.params
    const agent = typeof id === 'string' ? knownAgent(rows, settings, id) : undefined
    const listed = listedResource(settings, resource)
    if (agent === undefined || listed === null || typeof to !== 'string') return over(c)
    const place = placeOf(to), name = String(agent.client_name ?? ''), endAt = `${d.issuer}${CONNECTED_AGENTS}`
    const tooMany = () => no(c, [`You have ${CONNECTIONS_MAX} connected agents, which is as many as one person can have here.`, `End one you no longer use at ${endAt}, then start again from your agent.`], 403)
    if (rows.full(who.person.id) && rows.answered(uid) === null) return tooMany()
    const ask = (again?: string) => show(c, consentPage({
      org: orgName(d.repo), person: who.person.name.trim() || who.person.id, name, describedAt: isDocumentId(id as string) ? new URL(id as string).host : null,
      place: placeWords(place.shown), here: LOOPBACK.has(new URL(to).hostname), resource: listed, endAt, action: `${CONSENT_PREFIX}${uid}`, ticket: ticketOf(uid, who, Date.now().toString(36)), ...(again ? { again } : {}),
    }), 200, place.source)
    if (!posted) return ask()
    const form = await bodyOf(incoming)
    const answer = new URLSearchParams(form ?? '')
    const ticket = answer.get('ticket') ?? '', served = ticket.split('.')[0]!
    if (!/^[0-9a-z]{1,11}$/.test(served) || !same(ticket, ticketOf(uid, who, served))) return no(c, ['That answer did not come from this house\'s own page.', START_AGAIN], 403)
    let result: Record<string, unknown> = { error: 'access_denied', error_description: 'the person said no' }, back: string
    if (answer.get('answer') === 'yes') {
      if (answer.get('mine') !== 'yes') return ask(NOT_TICKED)
      if (!(Date.now() - parseInt(served, 36) >= READ_MS)) return ask(TOO_SOON)
    }
    try {
      if (answer.get('answer') === 'yes') {
        const connection = await rows.addConnection({ id: newConnectionId(), person: who.person.id, client: id as string, name, host: place.shown, resource: listed.address }, uid)
        const grant = new provider.Grant({ jti: connection, accountId: who.person.id, clientId: id as string })
        grant.addResourceScope(resource as string, 'read')
        await grant.save()
        result = { login: { accountId: who.person.id, remember: false }, consent: { grantId: connection } }
      }
      back = await provider.interactionResult(incoming, outgoing, result)
    } catch (err) {
      if (err instanceof TooMany) return tooMany()
      if (err instanceof ConnectionOver || !rows.waiting(uid)) return over(c) // ended at this very moment (`house:agents`)
      throw err
    }
    return c.body(null, 303, { ...pageHeaders(place.source), Location: back })
  }

  async function register(c: Context, { settings, provider }: On): Promise<Response> {
    if (!settings.ways.includes('registration')) return none(c)
    if (c.req.method === 'OPTIONS') return toLibrary(c, provider)
    const mine = limits.register.take(clientAddress(c, d.trustProxy)), all = mine.ok ? limits.registerAll.take('all') : mine
    if (!all.ok) return c.json({ error: 'temporarily_unavailable', error_description: RATE(all.retryAfterS) }, 429, { 'Retry-After': String(all.retryAfterS) })
    const { incoming } = c.env as Node
    const text = await bodyOf(incoming)
    if (text === null) return c.json({ error: 'invalid_client_metadata', error_description: 'the description is larger than 8 KB' }, 413)
    let said: unknown
    try { said = JSON.parse(text) } catch { return c.json({ error: 'invalid_client_metadata', error_description: 'the description is not JSON' }, 400) }
    const read = agentFacts(said)
    if ('error' in read) return c.json({ error: read.error, error_description: read.why }, 400)
    return toLibrary(c, provider, JSON.stringify(read.facts))
  }

  const answer = async (c: Context, state: On): Promise<Response> => {
    const { path, method } = c.req
    const tooMany = (b: Buckets) => { const t = b.take(clientAddress(c, d.trustProxy)); return t.ok ? null : t.retryAfterS }
    const wait = (s: number) => c.json({ error: 'temporarily_unavailable', error_description: RATE(s) }, 429, { 'Retry-After': String(s) })
    const uid = ASKED.exec(path)?.[1]
    if (path === ROUTES.authorization || RESUMED.test(path) || uid !== undefined) {
      if (method !== 'GET' && !(method === 'POST' && uid !== undefined)) return none(c)
      const s = tooMany(limits.ask)
      if (s !== null) return no(c, [RATE(s)], 429)
      return uid !== undefined ? asked(c, state, uid) : path === ROUTES.authorization ? authorize(c, state) : toLibrary(c, state.provider)
    }
    if (path === ROUTES.registration && (method === 'POST' || method === 'OPTIONS')) return register(c, state)
    if (!LIBRARY_PATHS[path]?.includes(method)) return none(c)
    const s = tooMany(method === 'POST' ? limits.token : limits.read)
    if (s !== null && path === METADATA_PATH) {
      // Not 429: an agent takes a 4xx here for "no metadata", guesses addresses, and sends its refresh token to one.
      c.set(LIMITED, true)
      return c.json({ error: 'temporarily_unavailable', error_description: ASKED_TOO_OFTEN(s) }, 503, { 'Retry-After': String(s), 'Cache-Control': 'no-store' })
    }
    return s !== null ? wait(s) : toLibrary(c, state.provider)
  }

  const settings = () => d.key === null || d.signIn === null || d.store === null ? null : settingsNow()
  /** On every answer of an agents' address, and on the sign-in page when it leads to one: another site that opened the
   *  window keeps no hold of it, so it cannot open the consent page early, let its two seconds pass behind, and bring it
   *  forward under a click. Written on the answer itself, before anything answers: the library's pages and every step on
   *  the way have it like the house's own. Browsers heed it over https and on the person's own machine. */
  const alone = (c: Context) => { (c.env as Node).outgoing.setHeader('Cross-Origin-Opener-Policy', 'same-origin') }
  const leadsHere = (url: string): boolean => {
    const u = new URL(url), to = /^\/sign-in\/?$/.test(u.pathname) ? u.searchParams.get('next') : null
    return to !== null && URL.canParse(to, d.issuer) && new URL(to, d.issuer).pathname.startsWith('/agents/')
  }
  /** Requests for an agents' address that found the feature off. */
  const away = new WeakSet<Request>()
  return {
    async start() { if (d.key?.old && d.key.old.until <= Date.now()) console.error(`org-os admin: ${OLD_KEY_OVER}`); await on() },
    settings,
    middleware: async (c, next) => {
      if (agentRoute(c.req.path) === null) {
        if (leadsHere(c.req.url) && settings() !== null) alone(c)
        return next()
      }
      const refused = refusal({ method: 'GET', host: c.req.header('host') ?? new URL(c.req.url).host, origin: undefined, contentType: undefined }, d.guard)
      if (refused) return c.json({ error: refused.error }, refused.status)
      const state = await (c.req.path === METADATA_PATH || c.req.path === ROUTES.jwks ? onHeld() : on())
      if (state === null) { away.add(c.req.raw); return next() }
      alone(c)
      return answer(c, state)
    },
    notThere: async (c, next) => away.has(c.req.raw) || (LIST.test(c.req.path) && settings() === null) ? c.json(NOT_HERE, 404) : next(),
  }
}

/** The same request with another body, as a stream not yet read: a body read here is gone from the one that came, and the
 *  library, finding that one empty, would look for a parser's leftovers on it and warn. */
function asking(came: IncomingMessage, body: string): IncomingMessage {
  const r = new IncomingMessage(came.socket)
  const bytes = Buffer.from(body, 'utf8')
  Object.assign(r, { method: came.method, url: came.url, httpVersion: came.httpVersion, httpVersionMajor: came.httpVersionMajor, httpVersionMinor: came.httpVersionMinor, complete: true })
  r.headers = { ...came.headers, 'content-type': 'application/json', 'content-length': String(bytes.length) }
  delete r.headers['transfer-encoding']
  r.push(bytes); r.push(null)
  return r
}

/** A request's body as text; null when it is over 8 KB. */
async function bodyOf(incoming: IncomingMessage): Promise<string | null> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of incoming) {
    size += (chunk as Buffer).length
    if (size > BODY_MAX) return null
    chunks.push(chunk as Buffer)
  }
  return Buffer.concat(chunks).toString('utf8')
}
