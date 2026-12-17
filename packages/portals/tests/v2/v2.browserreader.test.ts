import { describe, expect, it } from 'vitest'
import { browserReader, hostRefusal } from '../../src/browserReader.ts'
import { accountReader } from '../../src/reader.ts'
import { hostRefusal as coreRefusal } from '../../src/core.ts'
import { nodeReached } from './graph.ts'
import { fileURLToPath } from 'node:url'

/** 0.2.0, item 5: the engine's reader for a browser, over fetch. A browser cannot ask DNS, so it guards by the address:
 *  https, a host name (never an address or a name no public host has), no redirect, no credentials, a time limit, the size
 *  cap read off the stream; the same limits and sentences as the core's reader. Every host and account here is invented. */
const DID = 'did:plc:abcdefghijklmnopqrstuvwx'
const guard = { fetch: globalThis.fetch }
const json = (v: unknown, init: ResponseInit = {}) => new Response(JSON.stringify(v), { status: 200, headers: { 'content-type': 'application/json' }, ...init })
const doc = { id: DID, service: [{ id: '#atproto_pds', type: 'AtprotoPersonalDataServer', serviceEndpoint: 'https://pds.tidepool.org' }] }
/** A body sent in pieces, with no length said: the cap is read off the stream. */
const streamed = (pieces: number, size: number) => new Response(new ReadableStream({ start(c) { for (let i = 0; i < pieces; i++) c.enqueue(new Uint8Array(size).fill(32)); c.close() } }), { status: 200 })

describe('the browser reader', () => {
  it('reaches nothing of Node', () => {
    expect(nodeReached(fileURLToPath(new URL('../..', import.meta.url)), ['src/browserReader.ts']).tainted).toEqual([])
  })

  it('asks with no redirect followed and no credentials, and reads a DID to its PDS', async () => {
    const asked: [string, RequestInit][] = []
    const r = browserReader({ fetch: (async (url: string, init: RequestInit) => { asked.push([url, init]); return json(doc) }) as typeof fetch })
    expect(await r.resolveDid(DID, guard)).toEqual({ pds: 'https://pds.tidepool.org' })
    expect(asked[0]![0]).toBe(`https://plc.directory/${DID}`)
    expect(asked[0]![1]).toMatchObject({ redirect: 'error', credentials: 'omit' })
    expect(asked[0]![1].signal).toBeInstanceOf(AbortSignal)
  })

  it('refuses before asking: not https, a login, an address, a name no public host has', async () => {
    let asked = 0
    const r = browserReader({ fetch: (async () => { asked++; return json({}) }) as typeof fetch })
    for (const [url, sentence] of [
      ['http://pds.tidepool.org/x', 'Not read: pds.tidepool.org is not a public https address.'],
      ['https://someone:secret@pds.tidepool.org/x', 'Not read: pds.tidepool.org is not a public https address.'],
      ['https://93.184.216.34/x', 'Not read: 93.184.216.34 is an address, not a public name.'],
      ['https://[2001:db8::1]/x', 'Not read: [2001:db8::1] is an address, not a public name.'],
      ['https://printer.local/x', 'Not read: printer.local is not a public name.'],
      ['https://localhost/x', 'Not read: localhost is not a public name.'],
      ['https://intranet/x', 'Not read: intranet is not a public name.'],
    ] as const) expect(await r.json(url, guard, { maxBytes: 1024 }), url).toEqual({ problem: sentence })
    expect(asked).toBe(0)
    expect(hostRefusal('pds.tidepool.org')).toBeNull()
  })

  it('a redirect, a status, a body past the cap (said or streamed), and a deadline, in the core\'s sentences', async () => {
    const one = (answer: () => Promise<Response>, o: { timeoutMs?: number } = {}) => browserReader({ fetch: answer as unknown as typeof fetch, ...o })
    const at = 'https://pds.tidepool.org/xrpc/x'
    expect(await one(async () => new Response(null, { status: 302, headers: { location: 'https://elsewhere.org' } })).json(at, guard, { maxBytes: 64 })).toEqual({ problem: 'Not read: pds.tidepool.org answered a redirect, which is not followed.' })
    expect(await one(async () => { throw new TypeError('Failed to fetch') }).json(at, guard, { maxBytes: 64 })).toEqual({ problem: 'Not read: pds.tidepool.org could not be reached.' })
    expect(await one(async () => json({}, { status: 404 })).json(at, guard, { maxBytes: 64 })).toEqual({ problem: 'Not read: pds.tidepool.org answered 404.' })
    expect(await one(async () => new Response('x'.repeat(10), { status: 200, headers: { 'content-length': '100' } })).json(at, guard, { maxBytes: 64 })).toEqual({ problem: 'Not read: pds.tidepool.org sent more than 64 bytes.' })
    expect(await one(async () => streamed(10, 10)).json(at, guard, { maxBytes: 64 })).toEqual({ problem: 'Not read: pds.tidepool.org sent more than 64 bytes.' })
    expect(await one(async () => new Response('not json', { status: 200 })).json(at, guard, { maxBytes: 64 })).toEqual({ problem: 'Not read: pds.tidepool.org did not answer JSON.' })
    const never = (_u: string, init: RequestInit) => new Promise<Response>((_, reject) => init.signal!.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError'))))
    expect(await one(never as never, { timeoutMs: 20 }).json(at, guard, { maxBytes: 64 })).toEqual({ problem: 'Not read: pds.tidepool.org took longer than 20 ms.' })
  })

  it('a body that stalls after its headers is cut at the deadline, whatever the stream does with the abort (0.4.1, item 2)', async () => {
    const stalled = (async () => new Response(new ReadableStream({ start(c) { c.enqueue(new Uint8Array([123])) } }), { status: 200 })) as unknown as typeof fetch
    expect(await browserReader({ fetch: stalled, timeoutMs: 20 }).json('https://pds.tidepool.org/xrpc/x', guard, { maxBytes: 64 })).toEqual({ problem: 'Not read: pds.tidepool.org took longer than 20 ms.' })
  }, 2000)
  it('refuses a DID document whose PDS is not a public https address (0.4.1, item 3)', async () => {
    for (const pds of ['http://pds.tidepool.org', 'https://10.0.0.7', 'https://printer.local', 'https://user:pw@pds.tidepool.org', 'pds.tidepool.org']) {
      const answer = (async () => json({ ...doc, service: [{ ...doc.service[0], serviceEndpoint: pds }] })) as unknown as typeof fetch
      expect(await browserReader({ fetch: answer }).resolveDid(DID, guard), pds).toEqual({ problem: `Not read: the PDS of ${DID} is not a public https address.` })
    }
  })
  it('refuses each name no public host has, on its own and under it (0.4.1, item 4)', () => {
    for (const s of ['localhost', 'local', 'internal', 'home.arpa', 'lan']) {
      expect(hostRefusal(s), s).toBe(`${s} is not a public name`)
      expect(hostRefusal(`nas.${s}`), `nas.${s}`).toBe(`nas.${s} is not a public name`)
      expect(hostRefusal(`${s}.tidepool.org`), `${s}.tidepool.org`).toBeNull()
    }
  })
  it('refuses the hosts the core refuses, in its words: the suffix list is a second copy, held equal here', () => {
    const hosts = ['', 'pds.tidepool.org', 'PDS.Tidepool.Org', 'pds.tidepool.org.', 'tidepool', 'localhost', 'LOCALHOST', 'localhost.', 'a.localhost',
      'printer.local', 'x.internal', 'router.home.arpa', 'home.arpa', 'nas.lan', 'lan', 'arpa.example.org', 'local.tidepool.org', 'tidepool.localx',
      '127.0.0.1', '10.0.0.1', '93.184.216.34', '1.2.3', '0', '[::1]', '[2001:db8::1]', '[::ffff:127.0.0.1]', '::1', 'fe80::1', 'abc:def',
      'xn--bcher-kva.example', 'a-b.c-d.org', 'deadbeef.cafe']
    for (const h of hosts) expect(hostRefusal(h), JSON.stringify(h)).toBe(coreRefusal(h))
  })

  it('a picture\'s bytes, with the type its answer says, under the same cap', async () => {
    const r = browserReader({ fetch: (async () => new Response(new Uint8Array([137, 80, 78, 71]), { status: 200, headers: { 'content-type': 'image/png' } })) as unknown as typeof fetch })
    expect(await r.bytes!('https://cdn.tidepool.org/p.png', guard, { maxBytes: 64 })).toEqual({ bytes: new Uint8Array([137, 80, 78, 71]), type: 'image/png' })
    expect(await r.bytes!('https://cdn.tidepool.org/p.png', guard, { maxBytes: 2 })).toEqual({ problem: 'Not read: cdn.tidepool.org sent more than 2 bytes.', reason: 'too-big' })
  })

  it('says what the Node reader says, for the same answers', async () => {
    const answers: [string, () => Response][] = [['a status', () => json({}, { status: 500 })], ['too big', () => new Response('y'.repeat(300), { status: 200 })], ['not JSON', () => new Response('<html>', { status: 200 })], ['another DID', () => json({ ...doc, id: 'did:plc:zzzzzzzzzzzzzzzzzzzzzzzz' })]]
    for (const [what, answer] of answers) {
      const b = browserReader({ fetch: (async () => answer()) as unknown as typeof fetch }), n = accountReader({ fetchImpl: (async () => answer()) as never, lookup: async () => ['93.184.216.34'] })
      expect(await b.resolveDid(DID, guard), what).toEqual(await n.resolveDid(DID, guard))
      expect(await b.json('https://pds.tidepool.org/x', guard, { maxBytes: 200 }), what).toEqual(await n.json('https://pds.tidepool.org/x', guard, { maxBytes: 200 }))
    }
  })
})
