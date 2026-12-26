import { afterEach, describe, expect, it } from 'vitest'
import { ANA, authorizeUrl, BEN, CAI, cleanHouses, connect, connectionsOf, HUB, later, LIBRARY, MADE, pkce, redeem, refresh, say, startHouse, toConsent } from './house.ts'
import { statedName } from '../../server/agents/pages.ts'

// The consent page (0.7.10): asked every time, by this house's own page, of the person who is signed in, and never framed.
afterEach(cleanHouses)
const Q = () => ({ ...MADE, code_challenge: pkce().challenge })

describe('the consent page', () => {
  it('cannot be framed or scripted, and its form leads only here and to the agent', async () => {
    const h = await startHouse(); const s = await toConsent(await h.browser(), Q())
    const csp = s.page!.headers['content-security-policy']!
    expect(csp).toMatch(/^default-src 'none'; style-src 'sha256-[^']+'; frame-ancestors 'none'; base-uri 'none'; form-action 'self' https:\/\/agent\.example\.com$/)
    expect([s.page!.headers['x-frame-options'], s.page!.headers['cache-control'], s.page!.headers['referrer-policy']]).toEqual(['DENY', 'no-store', 'same-origin'])
    expect(s.page!.text).not.toMatch(/<script|<iframe|<img/)
  })
  it('a forged, borrowed or repeated answer connects nothing', async () => {
    const h = await startHouse(); const ana = await h.browser(ANA), ben = await h.browser(BEN)
    const s = await toConsent(ana, Q()), other = await toConsent(ana, Q()), bens = await toConsent(ben, Q())
    const post = async (o: Parameters<typeof ana.go>[2], b = ana, at = s.at!) => (await b.go('POST', at, o)).status
    expect(await post({ form: { answer: 'yes' } })).toBe(403)
    expect(await post({ form: { ticket: '', answer: 'yes' } })).toBe(403)
    expect(await post({ form: { ticket: other.ticket, answer: 'yes' } })).toBe(403) // another request's
    expect(await post({ form: { ticket: bens.ticket, answer: 'yes' } })).toBe(403) // another person's
    for (const origin of ['https://evil.example.com', 'null', `${HUB}.evil.example.com`, 'http://hub.example.org']) expect(await post({ form: { ticket: s.ticket, answer: 'yes' }, headers: { origin } })).toBe(403)
    expect(await post({ form: { ticket: s.ticket, answer: 'yes' } }, ben)).toBe(400) // another browser: the request is not theirs
    expect(await post({ json: { ticket: s.ticket, answer: 'yes' } })).toBe(403)
    // The same person, signed in again: the page was another sign-in's.
    const again = await h.browser(ANA); for (const [k, v] of ana.jar) if (k !== 'org_session_test') again.jar.set(k, v)
    expect(await post({ form: { ticket: s.ticket, answer: 'yes' } }, again)).toBe(403)
    expect(await connectionsOf(h)).toEqual([])
    const yes = await say(ana, s); expect(yes.code).not.toBe('')
    expect(await post({ form: { ticket: s.ticket, answer: 'yes' } })).toBe(400)
  })
  it('no is no, and anything but yes is no', async () => {
    const h = await startHouse(); const b = await h.browser()
    for (const answer of ['no', 'maybe'] as const) {
      const r = await say(b, await toConsent(b, Q()), answer as 'no')
      expect([r.code, r.to!.searchParams.get('error'), r.to!.searchParams.get('iss')]).toEqual(['', 'access_denied', HUB])
    }
  })
  it('asks again every time, and nothing in the request skips it', async () => {
    const h = await startHouse(); const b = await h.browser()
    expect((await connect(b)).code).not.toBe('')
    expect((await toConsent(b, Q())).ticket).not.toBe('')
    const none = await toConsent(b, { ...Q(), prompt: 'none' }); expect(none.at).toBeNull(); expect(none.first.headers.location).toMatch(/error=(login|consent|interaction)_required/)
    expect((await toConsent(b, { ...Q(), prompt: 'login' })).ticket).not.toBe('')
  })
  it('reads the house\'s own sign-in at the answer: a person taken off the records meanwhile connects nothing', async () => {
    const h = await startHouse(); const b = await h.browser(); const s = await toConsent(b, Q())
    await h.load(BEN, CAI)
    expect((await b.go('POST', s.at!, { form: { ticket: s.ticket, answer: 'yes' }, headers: { origin: HUB } })).headers.location).toMatch(/^\/sign-in\?next=/)
    expect(await connectionsOf(h)).toEqual([])
  })
  it('two people, one browser: the connection is whose sign-in it is now; signed out, or with a cookie not the house\'s, nobody is', async () => {
    const h = await startHouse(), b = await h.browser(); await connect(b)
    const ben = await h.browser(BEN), mine = b.jar.get('org_session_test')!; b.jar.set('org_session_test', ben.jar.get('org_session_test')!)
    const s = await toConsent(b, Q()); expect(s.page!.text).toContain('Ben Example'); await redeem(h, { ...(await say(b, s)), k: pkce() })
    await redeem(h, await connect(b)); expect([(await connectionsOf(h, BEN)).length, (await connectionsOf(h)).length]).toEqual([1, 0])
    b.jar.set('org_session_test', { ...mine, value: `${mine.value.slice(0, -6)}AAAAAA` }); expect((await toConsent(b, Q())).first.headers.location).toMatch(/^\/sign-in/)
    b.jar.delete('org_session_test'); expect((await toConsent(b, Q())).first.headers.location).toMatch(/^\/sign-in/)
  })
  it('going on without an answer leads to the page again, never to a code', async () => {
    const h = await startHouse(), b = await h.browser(), s = await toConsent(b, Q())
    expect((await b.go('GET', s.at!.replace('consent', 'authorize'))).headers.location).toMatch(/^\/agents\/consent\//); expect(await connectionsOf(h)).toEqual([])
  })
  it('its cookies are kept from scripts, from http and from other sites', async () => {
    const h = await startHouse(), b = await h.browser(); await toConsent(b, Q()); const mine = [...b.jar].filter(([k]) => k.startsWith('house_agents_'))
    expect(mine.length).toBeGreaterThan(0); for (const [, c] of mine) for (const a of [/httponly/i, /secure/i, /samesite=lax/i]) expect(c.raw).toMatch(a)
  })
  it('a stranger\'s name is one short plain line, and never markup', async () => {
    expect(statedName('  A\u202e\u200b\n na\u2060me  ')).toBe('A name')
    expect(statedName('x'.repeat(80))).toBe(`${'x'.repeat(40)}…`)
    const h = await startHouse(); const b = await h.browser()
    const reg = (await h.call('POST', '/agents/register', { json: { client_name: '<b>Bank</b>" onload="x', redirect_uris: ['http://127.0.0.1/cb'] } })).json
    const s = await toConsent(b, { client_id: reg.client_id, redirect_uri: 'http://127.0.0.1:5123/cb', code_challenge: pkce().challenge })
    expect(s.page!.text).toContain('&#60;b&#62;Bank&#60;/b&#62;&#39; onload=&#39;x'); expect(s.page!.text).not.toContain('<b>Bank')
    expect(s.page!.text).toContain('<strong>127.0.0.1:5123</strong><p class="k">A program on this computer.</p>')
  })
})

describe('what an agent must ask with', () => {
  it('one listed resource, S256, a known return address; anything else gives no page to agree on', async () => {
    const h = await startHouse(); const b = await h.browser()
    for (const q of [{ resource: undefined }, { resource: 'https://evil.example.com/mcp' }, { resource: `${LIBRARY}/more` }, { code_challenge: undefined }, { code_challenge: undefined, code_challenge_method: undefined }, { code_challenge_method: 'plain' }, { redirect_uri: 'https://agent.example.com/other' }, { client_id: 'nobody' }, { response_type: 'token' }]) {
      const s = await toConsent(b, { ...Q(), ...q }); expect([q, s.at]).toEqual([q, null])
    }
    const two = await b.go('GET', `${authorizeUrl(Q())}&resource=${encodeURIComponent('https://notes.example.org/mcp')}`)
    expect(two.headers.location).toMatch(/error=invalid_target/)
    expect(await connectionsOf(h)).toEqual([])
  })
  it('the audience is the address as the instance writes it, however the agent wrote it', async () => {
    const h = await startHouse(); const b = await h.browser()
    const c = await connect(b, { ...MADE, resource: 'https://DOCS.example.org:443/mcp' }), t = (await redeem(h, c)).json
    expect(JSON.parse(Buffer.from(t.access_token.split('.')[1], 'base64url').toString()).aud).toBe(LIBRARY)
  })
  it('a wrong Host is refused, and never repeated', async () => {
    const h = await startHouse()
    expect((await h.call('GET', '/.well-known/oauth-authorization-server', { headers: { host: 'evil.example.com' } })).status).toBe(403)
    expect((await h.call('GET', '/.well-known/oauth-authorization-server', { headers: { 'x-forwarded-host': 'evil.example.com', 'x-forwarded-proto': 'http', forwarded: 'host=evil.example.com' } })).text).not.toContain('evil')
  })
  it('a connection unused for 30 days is over; one used on day 29 is not', async () => {
    const h = await startHouse(); const b = await h.browser(); let t = (await redeem(h, await connect(b))).json
    const start = Date.now()
    later(29 * 86_400); let r = await refresh(h, t.refresh_token); expect(r.status).toBe(200); t = r.json
    later(29 * 86_400); r = await refresh(h, t.refresh_token); expect(r.status).toBe(200); t = r.json
    expect(Date.now() - start).toBeGreaterThan(57 * 86_400_000)
    later(30 * 86_400 + 1); expect(await connectionsOf(h)).toEqual([]); expect((await refresh(h, t.refresh_token)).json.error).toBe('invalid_grant')
  })
})
