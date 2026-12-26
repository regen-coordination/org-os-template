// The protocol library (oidc-provider, one exact version), as this house uses it (0.7.10). It is loaded here and nowhere
// else, and only when the instance turns the feature on. It keeps the protocol: codes, PKCE, rotation, the answers'
// form. Who the person is, what they agree to, what is kept and what is fetched are the house's own.
//
// What is switched off matters as much as what is on. The library fetches nothing: its own reading of metadata documents
// is off, and no field of an agent's that would make it fetch is ever handed to it. It remembers no person: every
// request is asked about again, on the house's page.
import { createHmac } from 'node:crypto'
import { AGENT_CLAIM } from '../../lib/house-tokens.mjs'
import type { PrivateStore } from '../private/store.ts'
import type { AgentKey, AgentResource, AgentSettings } from './config.ts'
import { OLD_KEY_OVER, sameAddress } from './config.ts'
import { agentFacts, LOOPBACK } from './addresses.ts'
import { isDocumentId } from './documents.ts'
import { libraryRefusal, pageHeaders } from './pages.ts'
import { ClientsFull, ConnectionOver, LONGEST_CONNECTION_S, UNUSED_CONNECTION_S, UsedTwice, type AgentRows, type SameAsker } from './rows.ts'

export const ROUTES = {
  authorization: '/agents/authorize', token: '/agents/token', jwks: '/agents/jwks', revocation: '/agents/revoke', registration: '/agents/register',
} as const
export const METADATA_PATH = '/.well-known/oauth-authorization-server'
/** Seconds a site may keep the key set for, and an agent the metadata, before it asks again. */
export const KEY_SET_AGE = 300
export const CONSENT_PREFIX = '/agents/consent/'
export const REGISTERED_PREFIX = 'reg_'
/** Seconds: an access token, a code, and a sign-in under way (the person may have to wait for a mail). The last goes with
 *  `REGISTRATIONS` (mount.ts, which says how) and `CLIENT_CAP` (rows.ts). */
export const TTL = { access: 900, code: 60, asking: 1800 } as const
/** The library's own session cookie. It never decides anything here, and never comes back in (mount.ts). */
export const LIBRARY_SESSION = 'house_agents_s'

/** How an answer may travel: in the address, never in a form the house would have to send. */
export const RESPONSE_MODES: readonly string[] = ['query', 'fragment']
/** What the metadata says and nothing else: the library would add an identity provider's fields. */
const METADATA = new Set([
  'issuer', 'authorization_endpoint', 'token_endpoint', 'jwks_uri', 'registration_endpoint', 'revocation_endpoint', 'scopes_supported',
  'response_types_supported', 'response_modes_supported', 'grant_types_supported', 'token_endpoint_auth_methods_supported',
  'code_challenge_methods_supported', 'authorization_response_iss_parameter_supported', 'client_id_metadata_document_supported',
])

/** An agents' address, named as the access log names it (never the request's own id in it), or null: exactly the addresses
 *  that are the house's from 0.7.10, and no other under /agents. */
export function agentRoute(path: string): string | null {
  if (path === METADATA_PATH || (Object.values(ROUTES) as string[]).includes(path)) return path
  for (const base of [CONSENT_PREFIX, `${ROUTES.authorization}/`]) if (path.startsWith(base) && /^[^/]+$/.test(path.slice(base.length))) return `${base}:id`
  return null
}

export interface ProviderDeps {
  store: PrivateStore
  rows: AgentRows
  key: AgentKey
  issuer: string
  /** The settings as they are now; null when the feature was turned off meanwhile. */
  settings: () => AgentSettings | null
  /** The same, as last looked at: what the metadata, answered from memory, is written from. */
  shown: () => AgentSettings | null
  /** Ids for agents that register themselves. */
  newId: () => string
}

/** The resource an agent names, as the instance lists it. */
export const listedResource = (settings: AgentSettings | null, named: unknown): AgentResource | null => {
  if (settings === null || typeof named !== 'string') return null
  const address = sameAddress(named)
  return address === null ? null : settings.resources.find(r => sameAddress(r.address) === address) ?? null
}

/** An agent, by its id: one made beforehand, one whose document is kept, one that registered; each only while its way is
 *  open. Closing a way so stops the agents that came by it. */
export function knownAgent(rows: AgentRows, settings: AgentSettings | null, id: string): Record<string, unknown> | undefined {
  if (settings === null) return undefined
  const made = settings.agents.find(a => a.id === id)
  if (made) {
    if (!settings.ways.includes('made')) return undefined
    const read = agentFacts({ client_name: made.name, redirect_uris: made.returns }, 'the house')
    return 'facts' in read ? { ...read.facts, client_id: id } : undefined
  }
  const way = isDocumentId(id) ? 'document' : id.startsWith(REGISTERED_PREFIX) ? 'registration' : null
  if (way === null || !settings.ways.includes(way)) return undefined
  const kept = rows.client(id)
  return kept?.way === way ? kept.payload : undefined
}

/* The library has no types of its own; what crosses this line is checked by the house's code on both sides. */
/* eslint-disable @typescript-eslint/no-explicit-any */
export async function makeProvider(d: ProviderDeps): Promise<any> {
  const { default: Provider, errors, interactionPolicy } = await import('oidc-provider')
  const { rows, store } = d
  /** Renewals under way, by request: the token this one spent, or the successor an earlier one gave it (a lost answer). */
  const spent = new WeakMap<object, string>(), told = new WeakMap<object, { next: string; connection: string }>()
  const sameAsker = (ctx: any): SameAsker => c => {
    const named = ctx.oidc.params.resource
    return c.client === ctx.oidc.client?.clientId && (named === undefined || (typeof named === 'string' && sameAddress(named) === sameAddress(c.resource)))
  }

  /** The house's refusals in the library's words; anything else is a fault and stays one. */
  const inItsWords = (err: unknown): never => {
    if (err instanceof UsedTwice || err instanceof ConnectionOver) throw new errors.InvalidGrant(err.message)
    if (err instanceof ClientsFull) throw new errors.CustomOIDCProviderError('temporarily_unavailable', err.message)
    throw err
  }
  const adapter = (model: string) => model === 'Client'
    ? {
      find: async (id: string) => knownAgent(rows, d.settings(), id),
      upsert: async (id: string, payload: Record<string, unknown>) => {
        const read = agentFacts(payload)
        if ('error' in read) throw new errors.InvalidClientMetadata(read.why)
        await rows.putClient(id, 'registration', { ...read.facts, client_id: id }).catch(inItsWords)
      },
      destroy: async () => { /* an agent's registration goes when it is unused, never on the agent's word */ },
    }
    : {
      find: async (id: string) => {
        const ctx = Provider.ctx
        return rows.find(model, id, model === 'RefreshToken' && ctx?.oidc?.route === 'token' ? sameAsker(ctx) : undefined)
      },
      findByUid: async (uid: string) => rows.findByUid(model, uid),
      upsert: async (id: string, payload: Record<string, unknown>, ttl: number) => {
        await rows.put(model, id, payload, ttl).catch(inItsWords)
        const before = model === 'RefreshToken' && Provider.ctx ? spent.get(Provider.ctx) : undefined
        if (before !== undefined) rows.succeed(before, id)
      },
      consume: async (id: string) => {
        if (model === 'RefreshToken' && Provider.ctx && spent.get(Provider.ctx) === id) return // spent below, by this request
        await rows.consume(model, id).catch(inItsWords)
      },
      destroy: async (id: string) => { if (model === 'Grant') await rows.endConnection(id, 'by the agent'); else await rows.drop(model, id) },
      revokeByGrantId: async (id: string) => rows.dropOf(model, id),
    }

  const { base, Check } = interactionPolicy
  const policy = base()
  const login = policy.get('login')
  login.checks.clear()
  login.checks.add(new Check('house_person', 'the house reads its own sign-in', (ctx: any) => !ctx.oidc.result?.login))
  policy.get('consent').checks.add(new Check('house_consent', 'the person is asked every time', 'consent_required', (ctx: any) => !ctx.oidc.result?.consent))

  const { kid } = d.key.privateJwk
  const provider = new Provider(d.issuer, {
    adapter,
    jwks: { keys: [{ ...d.key.privateJwk, alg: 'EdDSA', use: 'sig' }] },
    clientAuthMethods: ['none'], responseTypes: ['code'], scopes: ['offline_access'], claims: {}, subjectTypes: ['public'],
    clientDefaults: {
      token_endpoint_auth_method: 'none', grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], id_token_signed_response_alg: 'EdDSA',
    },
    enabledJWA: { idTokenSigningAlgValues: ['EdDSA'] },
    pkce: { required: () => true },
    allowOmittingSingleRegisteredRedirectUri: false,
    // An agent that runs in a web page is not meant: no page of another site reads a token's answer.
    clientBasedCORS: () => false,
    routes: ROUTES,
    discovery: { client_id_metadata_document_supported: true },
    features: {
      devInteractions: { enabled: false }, userinfo: { enabled: false }, rpInitiatedLogout: { enabled: false }, dPoP: { enabled: false },
      pushedAuthorizationRequests: { enabled: false },
      revocation: { enabled: true, allowedPolicy: (_ctx: any, client: any, token: any) => token.clientId === client.clientId },
      registration: { enabled: true, issueRegistrationAccessToken: false, idFactory: d.newId },
      resourceIndicators: {
        enabled: true,
        defaultResource: () => { throw new errors.InvalidTarget('resource is required: one address this house lists') },
        useGrantedResource: () => true,
        getResourceServerInfo: (ctx: any, named: string) => {
          const asked = ctx.oidc.params.resource
          const listed = Array.isArray(asked) && asked.length > 1 ? null : listedResource(d.settings(), named)
          if (listed === null) throw new errors.InvalidTarget('resource must be one address this house lists')
          return { scope: 'read', audience: listed.address, accessTokenTTL: TTL.access, accessTokenFormat: 'jwt', jwt: { sign: { alg: 'EdDSA', kid } } }
        },
      },
    },
    findAccount: async (_ctx: any, id: string) => {
      const person = store.person(id)
      if (person) return { accountId: person.id, claims: async () => ({ sub: person.id }) }
      await rows.endConnectionsOf(id, 'the person is no longer on the records')
      return undefined
    },
    // The Roles as the table has them at this moment, at the first token and at every one after it.
    extraTokenClaims: (_ctx: any, token: any) => {
      const person = store.person(token.accountId)
      if (!person) throw new errors.InvalidGrant('the person is no longer on the records')
      return { [AGENT_CLAIM]: { roles: [...person.roles], nodes: [...person.nodes] } }
    },
    // The token names the connection, never the person (Ruling 3).
    formats: { customizers: { jwt: (_ctx: any, token: any, jwt: any) => { jwt.payload.sub = token.grantId } } },
    loadExistingGrant: (ctx: any) => { const id = ctx.oidc.result?.consent?.grantId; return id ? ctx.oidc.provider.Grant.find(id) : undefined },
    issueRefreshToken: () => true,
    // Where a refresh token is spent, so that one sent again after a lost answer is told its successor and makes no other.
    rotateRefreshToken: async (ctx: any) => {
      const value = ctx.oidc.entities.RefreshToken.jti as string
      const before = await rows.spend(value, sameAsker(ctx)).catch(inItsWords) as Awaited<ReturnType<AgentRows['spend']>>
      if (before === null) spent.set(ctx, value); else told.set(ctx, before)
      return before === null
    },
    expiresWithSession: () => false, revokeGrantPolicy: () => true,
    interactions: { policy, url: (_ctx: any, asking: any) => `${CONSENT_PREFIX}${asking.uid}` },
    // Made from the agents' key, so a restart in the middle of a sign-in loses nothing and there is no other secret to set.
    cookies: { names: { session: LIBRARY_SESSION, interaction: 'house_agents_i', resume: 'house_agents_r' }, keys: [derived(d.key, 'cookies')] },
    ttl: {
      AccessToken: TTL.access, AuthorizationCode: TTL.code, RefreshToken: UNUSED_CONNECTION_S, Interaction: TTL.asking, Session: TTL.asking,
      // The connection's own end is the store's to keep (rows.ts).
      Grant: LONGEST_CONNECTION_S,
    },
    renderError: (ctx: any, out: any) => { ctx.type = 'html'; ctx.body = libraryRefusal(out) },
    fetch: async () => { throw new Error('the protocol library fetches nothing here') },
  })
  provider.proxy = true // mount.ts writes the forwarded headers itself, over whatever was sent
  let overSaid = false
  provider.use(async (ctx: any, next: () => Promise<void>) => {
    try { await next() } finally { const value = spent.get(ctx); if (value !== undefined) rows.settle(value) }
    const before = told.get(ctx)
    if (before !== undefined && ctx.body?.refresh_token) {
      if (rows.liveConnection(before.connection) !== null) ctx.body.refresh_token = before.next
      else { ctx.status = 400; ctx.body = { error: 'invalid_grant', error_description: 'the connection has ended' } }
    }
    // An error before anybody was asked would send the person, who has seen nothing yet, on to an address a stranger chose:
    // the house's own page says it instead. An agent the house named, or one on the person's own machine, is told.
    const to = ctx.oidc?.route === 'authorization' ? String(ctx.response.get('Location') ?? '') : ''
    if (to !== '' && !to.startsWith(CONSENT_PREFIX)) {
      const id = ctx.oidc.client?.clientId, u = new URL(to)
      if (!d.settings()?.agents.some(a => a.id === id) && !(u.protocol === 'http:' && LOOPBACK.has(u.hostname))) {
        const said = new URLSearchParams(u.search || u.hash.slice(1))
        ctx.remove('Location'); ctx.set(pageHeaders()); ctx.status = 400; ctx.type = 'html'
        ctx.body = libraryRefusal({ error: said.get('error'), error_description: said.get('error_description') })
      }
    }
    if (ctx.oidc?.route === 'jwks' && ctx.body?.keys) {
      ctx.set('Cache-Control', `public, max-age=${KEY_SET_AGE}`)
      const { old } = d.key
      if (old !== null && Date.now() < old.until) ctx.body = { keys: [...ctx.body.keys, { ...old.publicJwk, alg: 'EdDSA', use: 'sig' }] }
      else if (old !== null && !overSaid) { overSaid = true; console.error(`org-os admin: ${OLD_KEY_OVER}`) }
    }
    if (ctx.oidc?.route === 'discovery' && ctx.body?.issuer) {
      const open = d.shown()?.ways ?? []
      for (const k of Object.keys(ctx.body)) if (!METADATA.has(k)) delete ctx.body[k]
      ctx.body.scopes_supported = ['read']
      ctx.body.response_modes_supported = [...RESPONSE_MODES]
      ctx.body.revocation_endpoint_auth_methods_supported = ['none']
      ctx.set('Cache-Control', `public, max-age=${KEY_SET_AGE}`)
      if (!open.includes('registration')) delete ctx.body.registration_endpoint
      if (!open.includes('document')) delete ctx.body.client_id_metadata_document_supported
    }
  })
  // Its own faults, in one line each. Without a listener the server under it prints a stack for every agent that hangs up.
  provider.on('error', () => {})
  provider.on('server_error', (_ctx: any, err: any) => { console.error(`org-os admin: an agent's request failed: ${err instanceof Error ? err.message : String(err)}`) })
  return provider
}

/** A secret for one use, made from the agents' key. */
export const derived = (key: AgentKey, use: string): string => createHmac('sha256', Buffer.from(key.privateJwk.d!, 'base64url')).update(`org-os agents ${use}`).digest('hex')
