import { afterEach, describe, expect, it } from 'vitest'
import { issueSession } from '../../server/session/person.ts'
import { readSignInConfig } from '../../server/session/config.ts'
import { MEMBERS_ONLY } from '../../server/visibility/gate.ts'
import { ANA, BEN, Browser, cleanHouses, connectionsOf, HUB, signedIn, startHouse, type House } from '../agents/house.ts'
import { ASKERS_OWN } from '../visibility/session-routes.ts'

// What is the asker's own under /api/session/ (0.7.10, Ruling 6), on a hosted house: refused signed out and to a Guest, and
// never another person's. Every route of the second list is asked, so one added there without a thing to ask for fails.
afterEach(cleanHouses)
const REFUSED = { error: MEMBERS_ONLY, code: 'SIGN_IN' }, DID = 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa', GUEST = 'did:plc:gggggggggggggggggggggggg'

/** A house where Ana has one of each thing. `there` is whether it still is; `path`, the route with hers in it. */
async function withThings(agents?: string | null) {
  const h = await startHouse(agents === undefined ? {} : { agents }), store = h.running.privateStore!
  await store.putAccountLink({ did: DID, personId: ANA.id, handle: 'ana.example.org', linked: '2026-12-26T00:00:00.000Z' })
  const ana = agents === null ? { b: await h.browser() } : await signedIn(h)
  const [connection] = agents === null ? [] : (await ana.b.go('GET', '/api/session/agents')).json.agents as { id: string }[]
  const things: Record<string, { id: string; there: () => Promise<boolean> }> = {
    '/api/session/atproto/links': { id: DID, there: async () => store.accountLink(DID)?.personId === ANA.id },
    '/api/session/agents': { id: connection?.id ?? 'conn_x', there: async () => agents === null || (await connectionsOf(h)).length === 1 },
  }
  const own = ASKERS_OWN.map(r => { const [method, route] = r.split(' ') as [string, string], base = route.replace(/\/:\w+$/, ''), t = things[base]; if (!t) throw new Error(`no proof for ${r}`); return { r, method, path: route === base ? base : `${base}/${encodeURIComponent(t.id)}`, base, ...t } })
  return { h, own, ana: ana.b }
}
async function guest(h: House): Promise<Browser> {
  const store = h.running.privateStore!, read = readSignInConfig(h.env, { hosted: true, origin: HUB }), b = new Browser(() => h.running.port)
  if ('refuse' in read || !read.config) throw new Error('no sign-in')
  await store.putGuest(GUEST, 'guest.example.org', new Date()); b.take(await issueSession(store, read.config, { sub: `guest:${GUEST}`, roles: [], nodes: [] }, new Date()))
  return b
}

describe('the asker\'s own things', () => {
  it('signed out: 401, whatever the method, and the thing is still there', async () => {
    const { h, own } = await withThings()
    for (const o of own) { const a = await h.call(o.method, o.path, { headers: { origin: HUB } }); expect([o.r, a.status, a.json, await o.there()]).toEqual([o.r, 401, REFUSED, true]) }
  })
  it('a Guest, who is on nobody\'s records: the same', async () => {
    const { h, own } = await withThings(), b = await guest(h); expect((await b.go('GET', '/api/session')).json.signedIn).toBe(true) // signed in, as a Guest
    for (const o of own) { const a = await b.go(o.method, o.path, { headers: { origin: HUB } }); expect([o.r, a.status, a.json, await o.there()]).toEqual([o.r, 401, REFUSED, true]) }
  })
  it('another person: never receives it, and cannot change it; told what they would be of one that does not exist', async () => {
    const { h, own } = await withThings(), ben = await h.browser(BEN)
    for (const o of own) {
      const a = await ben.go(o.method, o.path, { headers: { origin: HUB } }); expect([o.r, await o.there()]).toEqual([o.r, true])
      if (o.method === 'GET') { expect(a.status).toBe(200); expect(a.text).not.toContain(o.id) }
      else { const none = await ben.go(o.method, `${o.base}/nobody-has-this`, { headers: { origin: HUB } }); expect([o.r, a.status, a.text]).toEqual([o.r, 404, none.text]) }
    }
  })
  it('the person: receives it, and ends it', async () => {
    const { own, ana } = await withThings()
    for (const o of own.filter(x => x.method === 'GET')) expect((await ana.go('GET', o.path)).text).toContain(o.id)
    for (const o of own.filter(x => x.method !== 'GET')) { expect([o.r, (await ana.go(o.method, o.path, { headers: { origin: HUB } })).status]).toEqual([o.r, 204]); expect(await o.there()).toBe(false) }
  })
  it('End refuses what another site sends exactly as Unlink does', async () => {
    const { own, ana } = await withThings(), [unlink, end] = ['/api/session/atproto/links', '/api/session/agents'].map(base => own.find(o => o.base === base && o.method === 'DELETE')!)
    const sent: Record<string, string>[] = [{ origin: 'https://evil.example.com' }, { origin: 'null' }, { origin: 'http://hub.example.org' }, { origin: 'https://docs.example.org' }]
    for (const headers of sent) {
      const [u, e] = [await ana.go('DELETE', unlink!.path, { headers }), await ana.go('DELETE', end!.path, { headers })]
      expect([headers, e.status, e.text]).toEqual([headers, u.status, u.text]); expect(e.status).toBe(403); expect([await unlink!.there(), await end!.there()]).toEqual([true, true])
    }
    // A page elsewhere can send a form, and that is a POST: neither has one.
    for (const o of [unlink!, end!]) expect((await ana.go('POST', o.path, { form: { a: 'b' }, headers: { origin: 'https://evil.example.com' } })).status).toBeGreaterThanOrEqual(400)
    expect([await unlink!.there(), await end!.there()]).toEqual([true, true])
  })
  it('while agents are off, theirs are not there for anyone; the linked accounts are as before', async () => {
    const { h, own, ana } = await withThings(null)
    for (const o of own.filter(x => x.base === '/api/session/agents')) for (const a of [await h.call(o.method, o.path), await ana.go(o.method, o.path, { headers: { origin: HUB } })]) expect([o.r, a.status, a.text]).toEqual([o.r, 404, '{"error":"not found"}'])
    for (const o of own.filter(x => x.base !== '/api/session/agents')) expect([o.r, (await h.call(o.method, o.path, { headers: { origin: HUB } })).status]).toEqual([o.r, 401])
  })
})
