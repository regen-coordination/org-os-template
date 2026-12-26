import { createServer, request as httpRequest } from 'node:http'
import { isIP, type AddressInfo } from 'node:net'
import { afterEach, describe, expect, it } from 'vitest'
import { connectLookup, httpsFetch } from '../../server/net.ts'
import { isDocumentId } from '../../server/agents/documents.ts'
import { AGENTS_YAML, ANA, BEN, CAI, cleanHouses, connect, connectionsOf, later, pkce, redeem, refresh, startHouse, toConsent } from './house.ts'

// Metadata documents (0.7.10, Ruling 2): read by the house, once a person is signed in, through the one guard; kept; and
// never needed by a connection that is running.
afterEach(cleanHouses)
const ID = 'https://agent.example.com/agent.json', RETURN = 'https://agent.example.com/cb'
const DOC = { client_id: ID, client_name: 'An agent with a page', redirect_uris: [RETURN, 'http://localhost/callback'] }
type Page = () => { status?: number; body?: unknown; text?: string }

/** The internet of these tests: names and what is at each address. Every read is counted. */
function internet(o: { names?: Record<string, string[]>; pages?: Record<string, Page> } = {}) {
  const asked: string[] = [], fetched: string[] = []
  const names: Record<string, string[]> = { 'agent.example.com': ['93.184.216.34'], ...o.names }
  const pages: Record<string, Page> = { [ID]: () => ({ body: DOC }), ...o.pages }
  return {
    asked, fetched, pages, names,
    net: {
      lookup: async (host: string) => { asked.push(host); const a = names[host]; if (!a) throw new Error('ENOTFOUND'); return a },
      fetch: async (url: string) => {
        fetched.push(url); const p = pages[url]?.() ?? { status: 404 }, status = p.status ?? 200, text = p.text ?? JSON.stringify(p.body ?? '')
        return { ok: status >= 200 && status < 300, status, headers: { get: () => null }, text: async () => text, json: async () => JSON.parse(text) as unknown }
      },
    },
  }
}
const Q = (id = ID, to = RETURN) => ({ client_id: id, redirect_uri: to })

describe('an agent known by its metadata document', () => {
  it('signs in; the page says what the document says; a refresh long after, with the site gone, still works', async () => {
    const net = internet(); const h = await startHouse({ options: { agents: { net: net.net } } }); const b = await h.browser()
    const c = await connect(b, Q()); expect(c.page!.text).toContain('It says it is “An agent with a page”'); expect(c.page!.text).toContain('It describes itself at agent.example.com')
    const t = (await redeem(h, c, Q())).json; expect(t.access_token).toBeTruthy()
    net.pages[ID] = () => ({ status: 503 }); later(3 * 86_400)
    expect((await refresh(h, t.refresh_token, ID)).status).toBe(200)
    expect(net.fetched).toEqual([ID])
  })
  it('is read only for someone signed in, never at the token or revocation address, and not when the way is closed', async () => {
    const net = internet(); const h = await startHouse({ options: { agents: { net: net.net } } })
    const stranger = await h.browser(); stranger.jar.clear()
    const first = (await toConsent(stranger, { ...Q(), code_challenge: pkce().challenge })).first
    expect(first.status).toBe(302); expect(first.headers.location).toMatch(/^\/sign-in/); expect(net.fetched).toEqual([])
    await h.call('POST', '/agents/token', { form: { grant_type: 'refresh_token', refresh_token: 'x', client_id: ID } }); await h.call('POST', '/agents/revoke', { form: { token: 'x', client_id: ID } })
    h.writeAgents(AGENTS_YAML.replace('document, ', '')); expect((await toConsent(await h.browser(), { ...Q(), code_challenge: pkce().challenge })).at).toBeNull()
    expect((await h.call('GET', '/.well-known/oauth-authorization-server')).json).not.toHaveProperty('client_id_metadata_document_supported')
    expect([net.asked, net.fetched]).toEqual([[], []])
  })
  it('is read again a day later, and what it says then is what the next page says; a running connection goes on', async () => {
    const net = internet(); const h = await startHouse({ options: { agents: { net: net.net } } }); let b = await h.browser()
    const t = (await redeem(h, await connect(b, Q()), Q())).json
    net.pages[ID] = () => ({ body: { ...DOC, client_name: 'Renamed', redirect_uris: ['https://agent.example.com/new'] } })
    expect((await toConsent(b, { ...Q(), code_challenge: pkce().challenge })).page!.text).toContain('An agent with a page'); expect(net.fetched).toHaveLength(1)
    later(86_401); b = await h.browser()
    expect((await toConsent(b, { ...Q(), code_challenge: pkce().challenge })).at).toBeNull() // its old address is no longer its own
    expect((await toConsent(b, { ...Q(ID, 'https://agent.example.com/new'), code_challenge: pkce().challenge })).page!.text).toContain('Renamed')
    expect(net.fetched).toHaveLength(2); expect((await refresh(h, t.refresh_token, ID)).status).toBe(200)
  })
  it.each<[string, Record<string, string[]>, Page | undefined, number]>([
    ['a name inside', { 'agent.example.com': ['127.0.0.1'] }, undefined, 0], ['one address of two inside', { 'agent.example.com': ['93.184.216.34', '10.0.0.1'] }, undefined, 0],
    ['a cloud\'s metadata address', { 'agent.example.com': ['169.254.169.254'] }, undefined, 0], ['v6, mapped', { 'agent.example.com': ['::ffff:127.0.0.1'] }, undefined, 0], ['no such name', { 'agent.example.com': [] }, undefined, 0],
    ['a redirect', {}, () => ({ status: 302 }), 1], ['a fault', {}, () => ({ status: 500 }), 1], ['a page over 5 KB', {}, () => ({ body: { ...DOC, more: 'x'.repeat(5200) } }), 1], ['no JSON', {}, () => ({ text: '<html>' }), 1],
  ])('%s: refused, in the same words, and nothing kept', async (_what, names, page, fetches) => {
    const net = internet({ names, ...(page ? { pages: { [ID]: page } } : {}) }); const h = await startHouse({ options: { agents: { net: net.net } } })
    const s = await toConsent(await h.browser(), { ...Q(), code_challenge: pkce().challenge })
    expect([s.first.status, s.at]).toEqual([400, null]); expect(s.first.text).toMatch(/could not be read/)
    expect(net.fetched).toHaveLength(fetches); expect((await h.running.privateStore!.agentRows()).client(ID)).toBeNull()
  })
  it.each<[string, unknown]>([
    ['another\'s id', { ...DOC, client_id: 'https://other.example.com/agent.json' }], ['no id', { ...DOC, client_id: undefined }], ['a secret', { ...DOC, client_secret: 's' }], ['a way with a secret', { ...DOC, token_endpoint_auth_method: 'client_secret_basic' }],
    ['no address', { ...DOC, redirect_uris: [] }], ['http elsewhere', { ...DOC, redirect_uris: [RETURN, 'http://agent.example.com/cb'] }], ['a script', { ...DOC, redirect_uris: ['javascript:alert(1)'] }], ['a list', [DOC]], ['nothing', null],
  ])('a document with %s is not used', async (_what, body) => {
    const net = internet({ pages: { [ID]: () => ({ text: JSON.stringify(body) }) } }); const h = await startHouse({ options: { agents: { net: net.net } } })
    expect((await toConsent(await h.browser(), { ...Q(), code_challenge: pkce().challenge })).at).toBeNull(); expect(await connectionsOf(h)).toEqual([])
  })
  it('one shaped as a widely used client writes its own signs in on any port: two loopback returns, native, no secret, a client_uri', async () => {
    const page = { client_id: ID, client_name: 'A coding tool', client_uri: 'https://agent.example.com', redirect_uris: ['http://localhost/callback', 'http://127.0.0.1/callback'], grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], application_type: 'native', token_endpoint_auth_method: 'none' }
    const net = internet({ pages: { [ID]: () => ({ body: page }) } }), h = await startHouse({ options: { agents: { net: net.net } } }), q = { ...Q(), redirect_uri: 'http://localhost:63849/callback' }, c = await connect(await h.browser(), q)
    const t = (await redeem(h, c, q)).json; expect((await refresh(h, t.refresh_token, ID)).status).toBe(200)
  })
  it('a document that names other addresses sends the house to none of them', async () => {
    const more = { sector_identifier_uri: 'https://agent.example.com/s', jwks_uri: 'https://agent.example.com/k', logo_uri: 'https://agent.example.com/l', policy_uri: 'https://agent.example.com/p' }
    const net = internet({ pages: { [ID]: () => ({ body: { ...DOC, ...more } }) } }), h = await startHouse({ options: { agents: { net: net.net } } }), c = await connect(await h.browser(), Q())
    expect((await redeem(h, c, Q())).status).toBe(200); expect(net.fetched).toEqual([ID])
  })
  it('over the house\'s real reader: read at a public name; at one inside, by name or number, or one that turns inward before the connection, or by a redirect, no connection is made', async () => {
    const connected: string[] = [], asked: string[] = [], names: Record<string, string[]> = {}
    const server = createServer((q, r) => { asked.push(`${q.headers.host}${q.url}`); if (q.url === '/away.json') { r.writeHead(302, { location: 'https://inside.example.com/agent.json' }); r.end(); return } const id = `https://${q.headers.host}${q.url}`; r.end(JSON.stringify({ ...DOC, client_id: id })) })
    await new Promise<void>(ok => { server.listen(0, '127.0.0.1', ok) }); const { port } = server.address() as AddressInfo
    const next = (h: string) => { const l = names[h]; if (!l) throw new Error('ENOTFOUND'); return l.length > 1 ? l.shift()! : l[0]! }
    const resolve = ((h: string, _o: unknown, cb: (e: Error | null, a: { address: string; family: number }[]) => void) => { let a: string; try { a = next(h) } catch (e) { cb(e as Error, []); return } cb(null, [{ address: a, family: isIP(a) }]) }) as unknown as Parameters<typeof connectLookup>[0]
    // `https.request` as this machine can serve it: the caller's own lookup asked at the connection, then the local server.
    const local = ((u: URL, o: Record<string, any>, cb: (r: unknown) => void) => { const host = u.hostname.replace(/^\[|\]$/g, ''); if (isIP(host)) connected.push(host)
      return httpRequest({ ...o, host: isIP(host) ? '127.0.0.1' : host, port, path: u.pathname, setHost: false, headers: { ...o.headers, host: u.host }, lookup: (h: string, opts: { all?: boolean }, done: (...a: any[]) => void) => o.lookup(h, { all: true }, (e: Error | null, a: { address: string }[]) => { if (e) { done(e); return } connected.push(a[0]!.address); if (opts.all) done(null, [{ address: '127.0.0.1', family: 4 }]); else done(null, '127.0.0.1', 4) }) }, cb as never) }) as unknown as Parameters<typeof httpsFetch>[0]
    try {
      const net = { fetch: httpsFetch(local, connectLookup(resolve)), lookup: async (h: string) => [next(h)] }, h = await startHouse({ options: { agents: { net } } })
      let tries = 0; const people = [ANA, BEN, CAI] // each person's own limit is six a minute
      const at = async (host: string, path = '/agent.json') => { const s = await toConsent(await h.browser(people[tries++ % 3]), { ...Q(`https://${host}${path}`), code_challenge: pkce().challenge }); expect(s.first.status).not.toBe(429); return s.at }
      names['agent.example.com'] = ['93.184.216.34']; expect(await at('agent.example.com')).not.toBeNull(); expect(connected).toEqual(['93.184.216.34']) // it can reach the server at all
      names['turns.example.com'] = ['93.184.216.34', '127.0.0.1']; names['inside.example.com'] = ['127.0.0.1']; names['v6.example.com'] = ['::ffff:10.0.0.1']
      for (const host of ['turns.example.com', 'inside.example.com', 'v6.example.com', '127.0.0.1', '127.1', '2130706433', '0x7f.1', '[::1]', '[::ffff:127.0.0.1]', 'localhost']) expect([host, await at(host)]).toEqual([host, null])
      expect(connected).toHaveLength(1); expect(await at('agent.example.com', '/away.json')).toBeNull()
      expect(asked).toEqual(['agent.example.com/agent.json', 'agent.example.com/away.json'])
    } finally { server.closeAllConnections(); server.close() }
  })
  it('one person cannot make the house read many', async () => {
    const net = internet(); const h = await startHouse({ options: { agents: { net: net.net } } }); const b = await h.browser(); const got: number[] = []
    for (let i = 0; i < 12; i++) got.push((await toConsent(b, { ...Q(`https://agent.example.com/${i}`), code_challenge: pkce().challenge })).first.status)
    expect(net.fetched).toHaveLength(6); expect(got.slice(6)).toEqual(Array(6).fill(429))
  })
  it('only an https address with a path, written the way it is read, is a document\'s', () => {
    expect(isDocumentId(ID)).toBe(true)
    for (const no of ['https://agent.example.com', 'https://agent.example.com/', 'http://agent.example.com/a', 'https://agent.example.com:8443/a', 'https://a:b@agent.example.com/a', 'https://agent.example.com/a?b', 'https://agent.example.com/a#b', 'https://agent.example.com/a/../b', 'https://AGENT.example.com/a', 'https://agent.example.com/a b', 'example-agent', '']) expect([no, isDocumentId(no)]).toEqual([no, false])
  })
})
