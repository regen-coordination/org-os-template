import { afterEach, describe, expect, it, vi } from 'vitest'
import { readAccount } from '@org-os/portals/sources/account'
import { ACCOUNT_READER } from '../../server/portal/v2/accountReader.ts'

/** The `account` source reads one account's records from its own PDS. It goes from the DID to the PDS the way the Hub's
 *  resolver does (server/federation/atproto/resolve.ts, remote.ts), not by a reading of its own (6 Dec 2026, from the
 *  integrations read, fault 1). Every host, DID and record here is invented, and no test reaches the network: the fetch
 *  and the DNS lookup are fakes. */
const DID = 'did:plc:abcdefghijklmnopqrstuvwx'
const PDS = 'https://pds.example.org'
const PUBLIC = ['93.184.216.34']
const NEED = 'org.orgosnetwork.need'
const doc = (over: Record<string, unknown> = {}) => ({ id: DID, alsoKnownAs: ['at://riverbend.example.org'], service: [{ id: '#atproto_pds', type: 'AtprotoPersonalDataServer', serviceEndpoint: PDS }], ...over })
const list = (collection: string, limit: number) => `${PDS}/xrpc/com.atproto.repo.listRecords?${new URLSearchParams({ repo: DID, collection, limit: String(limit) })}`
const profile = { records: [{ uri: `at://${DID}/org.orgosnetwork.profile/self`, cid: 'c1', value: { name: 'Riverbend Seed Library' } }] }
const needs = { records: [{ uri: `at://${DID}/${NEED}/1`, cid: 'c2', value: { title: 'Cold storage advice', status: 'open', createdAt: '2026-11-22T10:10:00Z' } }] }

type Route = { status?: number; body: unknown }
function net(routes: Record<string, Route>, hosts: Record<string, string[]> = {}) {
  const seen: { url: string; redirect?: string; auth: string | null }[] = []
  const fetch = (async (url: string, init?: { redirect?: string; headers?: Record<string, string> }) => {
    seen.push({ url, redirect: init?.redirect, auth: new Headers(init?.headers).get('authorization') })
    const r = routes[url]
    return r ? new Response(typeof r.body === 'string' ? r.body : JSON.stringify(r.body), { status: r.status ?? 200 }) : new Response('', { status: 404 })
  }) as unknown as typeof globalThis.fetch
  const lookup = async (host: string) => hosts[host] ?? PUBLIC
  return { deps: { fetch, lookup, reader: ACCOUNT_READER }, seen }
}
const whole = (over: Record<string, Route> = {}) => ({
  [`https://plc.directory/${DID}`]: { body: doc() },
  [list('org.orgosnetwork.profile', 1)]: { body: profile },
  [list(NEED, 10)]: { body: needs },
  ...over,
})
const read = (n: ReturnType<typeof net>, did = DID) => readAccount({ did, collection: NEED, limit: 10 }, n.deps)

afterEach(() => { vi.useRealTimers() })

describe('the account source, read as the Hub reads an account', () => {
  it('reads the collection from the PDS its DID document names, with no login, and refuses any redirect', async () => {
    const n = net(whole())
    expect(await read(n)).toEqual([{ title: 'need', text: 'Cold storage advice', meta: 'Riverbend Seed Library', date: '2026-11-22' }])
    expect(n.seen.length).toBe(3)
    expect(n.seen.every(s => s.redirect === 'error' && s.auth === null)).toBe(true)
  })
  it('refuses a DID it cannot resolve before reading anything', async () => {
    const n = net(whole())
    await expect(read(n, 'did:plc:short')).rejects.toThrow('is not a did:plc or did:web identifier')
    expect(n.seen).toEqual([])
  })
  it('refuses a DID document that is for another DID', async () => {
    const n = net(whole({ [`https://plc.directory/${DID}`]: { body: doc({ id: 'did:plc:zzzzzzzzzzzzzzzzzzzzzzzz' }) } }))
    await expect(read(n)).rejects.toThrow('is for another DID')
    expect(n.seen.length).toBe(1)
  })
  it('takes the PDS entry only when both its id and its type say so', async () => {
    for (const service of [[{ id: '#atproto_pds', serviceEndpoint: PDS }], [{ id: '#other', type: 'AtprotoPersonalDataServer', serviceEndpoint: PDS }]]) {
      const n = net(whole({ [`https://plc.directory/${DID}`]: { body: doc({ service }) } }))
      await expect(read(n), JSON.stringify(service)).rejects.toThrow('names no PDS')
      expect(n.seen.length).toBe(1)
    }
  })
  it('refuses a PDS that is not a public https address', async () => {
    for (const end of ['http://pds.example.org', 'https://10.0.0.5', 'https://localhost', 'https://pds.internal']) {
      const n = net(whole({ [`https://plc.directory/${DID}`]: { body: doc({ service: [{ id: '#atproto_pds', type: 'AtprotoPersonalDataServer', serviceEndpoint: end }] }) } }))
      await expect(read(n), end).rejects.toThrow('not a public https address')
      expect(n.seen.length, end).toBe(1)
    }
  })
  it('refuses a PDS whose name resolves to a private address, and never asks it', async () => {
    const n = net(whole(), { 'pds.example.org': ['10.1.2.3'] })
    await expect(read(n)).rejects.toThrow('does not resolve to a public address')
    expect(n.seen.map(s => new URL(s.url).host)).toEqual(['plc.directory'])
  })
  it('refuses an answer larger than its cap, before parsing it', async () => {
    const big = 'x'.repeat(300 * 1024)
    await expect(read(net(whole({ [`https://plc.directory/${DID}`]: { body: doc({ padding: big }) } })))).rejects.toThrow('sent more than')
    await expect(read(net(whole({ [list(NEED, 10)]: { body: { records: [], padding: big } } })))).rejects.toThrow('sent more than')
  })
  it('refuses records its PDS answers for another repository', async () => {
    const other = { records: [{ uri: `at://did:plc:zzzzzzzzzzzzzzzzzzzzzzzz/${NEED}/1`, cid: 'c', value: { title: 'Not theirs', status: 'open' } }] }
    await expect(read(net(whole({ [list(NEED, 10)]: { body: other } })))).rejects.toThrow('answered for another repository')
  })
  it('gives up on a host that does not answer within the time limit', async () => {
    vi.useFakeTimers()
    const n = net(whole())
    const stuck = { ...n.deps, fetch: (() => new Promise(() => {})) as unknown as typeof fetch }
    const p = readAccount({ did: DID, collection: NEED, limit: 10 }, stuck)
    const done = expect(p).rejects.toThrow('took longer than 10 seconds')
    await vi.advanceTimersByTimeAsync(10_001)
    await done
  })
  it('asks for no more than one page of a hundred', async () => {
    const n = net(whole({ [list(NEED, 100)]: { body: needs } }))
    await readAccount({ did: DID, collection: NEED, limit: 500 }, n.deps)
    expect(n.seen.at(-1)!.url).toBe(list(NEED, 100))
  })
  it('names the account in every refusal, so the build says which board stopped', async () => {
    await expect(read(net({}))).rejects.toThrow(`account ${DID}: Not read: plc.directory answered 404.`)
  })
})
