// The account check reads addresses the way the federation reads do (0.7.9): the account's three addresses (its handle's
// host, its did:web host, its host's address) go through `guardedJson`, over the real `httpsFetch`. One local server
// answers for every name, plain HTTP on this machine; what is recorded is the address each connection was let through to.
// Synthetic names only; nothing leaves this machine.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { Agent, createServer, request as httpRequest, type Server } from 'node:http'
import { isIP, type AddressInfo } from 'node:net'
import { checkAccount, type CheckDeps } from '../../server/network/check.ts'
import { connectLookup, httpsFetch } from '../../server/net.ts'
import { guardedJson } from '../../server/federation/remote.ts'

const PUBLIC = '93.184.216.34'
const PLC = 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa'
const INSIDE = ['127.0.0.1', '10.0.0.7', '169.254.169.254', '::1', '::ffff:127.0.0.1', 'fd00::1']

let server: Server, port = 0
/** What each address answers (`<host><path>`): a body, where it redirects, or a head and one byte with no end. */
let pages: Record<string, { body?: string; to?: string; endless?: { status: number; headers?: Record<string, string> } }> = {}
/** What each name resolves to, one answer after another; the last one stays. */
let names: Record<string, string[]> = {}
/** The addresses connected to, and the requests that arrived (`<host><path>`). */
let connected: string[] = [], asked: string[] = []

beforeAll(async () => {
  server = createServer((q, r) => {
    const at = `${q.headers.host}${q.url}`
    asked.push(at)
    const page = pages[at]
    if (page?.endless) { r.writeHead(page.endless.status, page.endless.headers); r.write('x'); return }
    if (page?.to) { r.writeHead(302, { location: page.to }); r.end(); return }
    r.writeHead(page ? 200 : 404); r.end(page?.body ?? '')
  })
  await new Promise<void>(done => server.listen(0, '127.0.0.1', done))
  port = (server.address() as AddressInfo).port
})
afterAll(() => new Promise(done => { server.closeAllConnections(); server.close(() => done(undefined)) }))
beforeEach(() => { pages = {}; names = {}; connected = []; asked = [] })

const answer = (host: string): string[] => {
  const list = names[host]
  if (!list) throw Object.assign(new Error(`ENOTFOUND ${host}`), { code: 'ENOTFOUND' })
  return [list.length > 1 ? list.shift()! : list[0]!]
}
const resolve = ((host: string, _o: unknown, cb: (e: Error | null, a: { address: string; family: number }[]) => void) => {
  let found: string[]
  try { found = answer(host) } catch (err) { cb(err as Error, []); return }
  cb(null, found.map(address => ({ address, family: isIP(address) })))
}) as unknown as Parameters<typeof connectLookup>[0]

/** `https.request` as this machine can serve it: the same options, the caller's own lookup asked at the connection, then
 *  the local server whatever address it let through. An address written in the URL asks no lookup, as in Node. */
const agent = new Agent({ keepAlive: true })
const local = ((u: URL, o: Record<string, any>, cb: (res: unknown) => void) => {
  const host = u.hostname.replace(/^\[|\]$/g, '')
  if (isIP(host)) connected.push(host)
  return httpRequest({ ...o, agent: o.agent === undefined ? agent : o.agent, host: isIP(host) ? '127.0.0.1' : host, port, path: `${u.pathname}${u.search}`, setHost: false,
    headers: { ...o.headers, host: u.host },
    lookup: (h: string, opts: { all?: boolean }, done: (...a: any[]) => void) => o.lookup(h, { all: true }, (err: Error | null, found: { address: string }[]) => {
      if (err) { done(err); return }
      connected.push(found[0]!.address)
      if (opts.all) done(null, [{ address: '127.0.0.1', family: 4 }]); else done(null, '127.0.0.1', 4)
    }) }, cb as never)
}) as unknown as Parameters<typeof httpsFetch>[0]

const fetch = httpsFetch(local, connectLookup(resolve))
const init = () => ({ method: 'GET' as const, headers: {}, redirect: 'error' as const, signal: AbortSignal.timeout(5000) })
let txt: Record<string, string> = {}
const deps = { fetch, lookup: async (h: string) => answer(h), resolveTxt: async (n: string) => { if (txt[n]) return [[`did=${txt[n]}`]]; throw new Error('ENOTFOUND') } } as CheckDeps

/** An Example account: its handle says its DID over HTTPS, its document names its host, and its host answers. */
const HANDLE = 'org.example-one.org', HOST = 'pds.example-two.org', WEB = 'id.example-three.org'
function account(o: { did?: string; host?: string } = {}): { handle: string; did: string } {
  const did = o.did ?? PLC, host = o.host ?? `https://${HOST}`
  names = { [HANDLE]: [PUBLIC], [HOST]: [PUBLIC], [WEB]: [PUBLIC], 'plc.directory': [PUBLIC], 'public.api.bsky.app': [PUBLIC], 'elsewhere.example-four.org': ['127.0.0.1'] }
  txt = {}
  const doc = JSON.stringify({ id: did, alsoKnownAs: [`at://${HANDLE}`], service: [{ id: '#atproto_pds', type: 'AtprotoPersonalDataServer', serviceEndpoint: host }] })
  const describe_ = JSON.stringify({ did, collections: ['app.bsky.actor.profile', 'app.certified.actor.profile'] })
  const web = did.startsWith('did:web:') ? did.slice('did:web:'.length) : WEB
  pages = {
    [`${HANDLE}/.well-known/atproto-did`]: { body: `${did}\n` },
    [`plc.directory/${PLC}`]: { body: doc },
    [`${web}/.well-known/did.json`]: { body: doc },
    [`${host.replace('https://', '')}/xrpc/com.atproto.repo.describeRepo?repo=${encodeURIComponent(did)}`]: { body: describe_ },
    [`elsewhere.example-four.org/`]: { body: describe_ },
  }
  return { handle: HANDLE, did }
}
/** How many connections the local server holds once those that are closing have closed: 0, or what is left after 1 s. */
async function left(): Promise<number> {
  let n = -1
  for (let i = 0; i < 40 && n !== 0; i++) {
    await new Promise(done => setTimeout(done, 25))
    n = await new Promise<number>((done, bad) => server.getConnections((err, c) => (err ? bad(err) : done(c))))
  }
  return n
}
const outside = () => connected.filter(a => a !== PUBLIC)

describe('the account check', () => {
  it('passes an account whose three addresses are public, did:plc or did:web', async () => {
    for (const did of [PLC, `did:web:${WEB}`]) {
      connected = []
      expect(await checkAccount(account({ did }), deps)).toEqual({ check: 'pass', did, handle: HANDLE, on: ['bluesky', 'certified'], reason: null })
      expect(connected).toEqual([PUBLIC, PUBLIC, PUBLIC])
    }
  })

  /** The same account with one of its addresses giving no answer at all: what every other case must say. */
  const steps = {
    'the handle\'s host': { host: HANDLE, did: PLC, reason: 'handle does not resolve', page: () => `${HANDLE}/.well-known/atproto-did` },
    'the did:web host': { host: WEB, did: `did:web:${WEB}`, reason: 'DID document not found', page: () => `${WEB}/.well-known/did.json` },
    'the account\'s host': { host: HOST, did: PLC, reason: 'the account\'s host did not answer', page: () => Object.keys(pages).find(k => k.startsWith(HOST))! },
  }
  for (const [what, step] of Object.entries(steps)) {
    const unreachable = async () => { const rec = account({ did: step.did }); delete names[step.host]; return checkAccount(rec, deps) }
    it(`${what}, not a public one: no connection to it, and the answer of one that gives none`, async () => {
      const none = await unreachable()
      expect(none).toMatchObject({ check: 'fail', reason: step.reason })
      for (const address of INSIDE) {
        const rec = account({ did: step.did })
        names[step.host] = [address]; connected = []
        expect([address, await checkAccount(rec, deps), outside()]).toEqual([address, none, []])
      }
    })
    it(`${what}, public when asked and not when connected to: the same`, async () => {
      const none = await unreachable()
      const rec = account({ did: step.did })
      names[step.host] = [PUBLIC, '127.0.0.1']; connected = []
      expect([await checkAccount(rec, deps), outside()]).toEqual([none, []])
    })
    it(`${what}, redirecting: not followed, and the same answer`, async () => {
      const none = await unreachable()
      for (const to of ['https://elsewhere.example-four.org/', 'https://127.0.0.1/']) {
        const rec = account({ did: step.did })
        pages[step.page()] = { to }; connected = []; asked = []
        expect([to, await checkAccount(rec, deps), outside(), asked.filter(a => /elsewhere|127/.test(a))]).toEqual([to, none, [], []])
      }
    })
  }
  it('an address written as a number: no connection, and the answer of one that gives none', async () => {
    for (const n of ['127.0.0.1', '127.1', '2130706433', '0', '10.0.0.7', PUBLIC]) {
      const did = `did:web:${n}`
      const rec = account({ did }); connected = []
      expect([n, await checkAccount(rec, deps), connected]).toEqual([n, { check: 'fail', did, handle: HANDLE, on: [], reason: 'DID document not found' }, [PUBLIC]])
    }
    for (const host of ['https://127.0.0.1', 'https://127.1', 'https://[::1]', 'https://[::ffff:7f00:1]', 'https://2130706433']) {
      const rec = account({ host }); connected = []
      expect([host, (await checkAccount(rec, deps)).reason, outside()]).toEqual([host, 'the account\'s host did not answer', []])
    }
    // A handle is a name: a number is no handle, and nothing is asked.
    connected = []
    expect((await checkAccount({ handle: '127.0.0.1' }, deps)).reason).toBe('the account has no checked handle')
    expect(connected).toEqual([])
  })
  it('a port of its own, or an answer past its size: the same', async () => {
    const port_ = account({ host: `https://${HOST}:8443` }); connected = []
    expect([(await checkAccount(port_, deps)).reason, connected]).toEqual(['the account\'s host did not answer', [PUBLIC, PUBLIC]])
    const big = account()
    pages[Object.keys(pages).find(k => k.startsWith(HOST))!]!.body = JSON.stringify({ collections: [], pad: 'x'.repeat(2 * 1024 * 1024) })
    expect((await checkAccount(big, deps)).reason).toBe('the account\'s host did not answer')
  })
})

describe('guardedJson', () => {
  it('closes its connection when it returns, however the answer was refused and whether or not it ends', async () => {
    names[HOST] = [PUBLIC]
    expect(await left()).toBe(0)
    for (const [status, headers, problem] of [
      [404, {}, `Not read: ${HOST} answered 404.`],
      [302, { location: 'https://elsewhere.example-four.org/' }, `Not read: ${HOST} answered 302.`],
      [200, { 'content-length': '5000000' }, `Not read: ${HOST} sent more than 1 KB.`],
    ] as const) {
      pages[`${HOST}/x`] = { endless: { status, headers } }
      const read = () => guardedJson(`https://${HOST}/x`, { fetch, lookup: async h => answer(h) }, { maxBytes: 1000 })
      expect(await Promise.all([read(), read(), read()])).toEqual([{ problem }, { problem }, { problem }])
      expect([status, await left()]).toEqual([status, 0])
    }
  })
  it('so does the account check, at each of its three addresses', async () => {
    for (const [did, page] of [[PLC, () => `${HANDLE}/.well-known/atproto-did`], [`did:web:${WEB}`, () => `${WEB}/.well-known/did.json`], [PLC, () => Object.keys(pages).find(k => k.startsWith(HOST))!]] as const) {
      const rec = account({ did })
      pages[page()] = { endless: { status: 404 } }
      expect((await checkAccount(rec, deps)).check).toBe('fail')
      expect([page(), await left()]).toEqual([page(), 0])
    }
  })
})

describe('httpsFetch', () => {
  it('judges an address written in the URL like a looked-up one', async () => {
    for (const host of ['127.0.0.1', '127.1', '2130706433', '0x7f.1', '127.0.0.1.', '0.0.0.0', '10.0.0.7', '169.254.169.254', '[::1]', '[::ffff:127.0.0.1]', '[fd00::1]']) {
      await expect(fetch(`https://${host}/x`, init()), host).rejects.toThrow(/a non-public address/)
    }
    expect(connected).toEqual([])
    pages[`${PUBLIC}/x`] = { body: 'here' }
    expect(await (await fetch(`https://${PUBLIC}/x`, init())).text!()).toBe('here')
  })
  it('opens a socket of its own each time, so the address is judged at every fetch', async () => {
    names['kept.example-five.org'] = [PUBLIC, '127.0.0.1']
    pages['kept.example-five.org/x'] = { body: 'here' }
    // A connection to that name already open in this process, kept by an agent.
    expect(await (await fetch('https://kept.example-five.org/x', init())).text!()).toBe('here')
    await new Promise(done => setTimeout(done, 30))
    await expect(fetch('https://kept.example-five.org/x', init())).rejects.toThrow(/a non-public address/)
    expect(connected).toEqual([PUBLIC])
  })
  it('guardedJson refuses a port that is not https\'s own when asked to', async () => {
    names[HOST] = [PUBLIC]
    pages[`${HOST}:8443/x`] = { body: '{}' }; pages[`${HOST}/x`] = { body: '{}' }
    const read = (url: string, defaultPort?: true) => guardedJson(url, { fetch, lookup: async h => answer(h) }, { maxBytes: 1000, ...(defaultPort ? { defaultPort } : {}) })
    expect(await read(`https://${HOST}:8443/x`, true)).toEqual({ problem: `Not read: ${HOST} is not a public https address.` })
    expect(await read(`https://${HOST}:443/x`, true)).toEqual({ json: {} })
    expect(await read(`https://${HOST}:8443/x`)).toEqual({ json: {} })
  })
})
