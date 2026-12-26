import { afterEach, describe, expect, it } from 'vitest'
import { verifyAccess, verifySession } from '../../lib/house-tokens.mjs'
import { ANA, BEN, CAI, cleanHouses, connect, connectionsOf, HUB, keySet, LIBRARY, MADE, NOTES, parts, redeem, refresh, signedIn, startHouse, toConsent } from './house.ts'

// org-os 0.7.10: an agent signs in, from its discovery of the house to a refresh, on a real hosted server.
afterEach(cleanHouses)

describe('an agent signs in', () => {
  it('finds the house, asks, is let in by the person, and its token passes the published check with the Roles of now', async () => {
    const h = await startHouse()
    const meta = await h.call('GET', '/.well-known/oauth-authorization-server')
    expect(meta.status).toBe(200)
    expect(meta.headers['content-type']).toMatch(/^application\/json/)
    expect(meta.json).toEqual({
      issuer: HUB, authorization_endpoint: `${HUB}/agents/authorize`, token_endpoint: `${HUB}/agents/token`, jwks_uri: `${HUB}/agents/jwks`,
      registration_endpoint: `${HUB}/agents/register`, revocation_endpoint: `${HUB}/agents/revoke`, scopes_supported: ['read'],
      response_types_supported: ['code'], response_modes_supported: ['query', 'fragment'], grant_types_supported: ['authorization_code', 'refresh_token'],
      token_endpoint_auth_methods_supported: ['none'], revocation_endpoint_auth_methods_supported: ['none'], code_challenge_methods_supported: ['S256'],
      authorization_response_iss_parameter_supported: true, client_id_metadata_document_supported: true,
    })
    const { b, c, tokens } = await signedIn(h)
    expect(c.page!.status).toBe(200)
    for (const words of ['Ana Example', 'It says it is “Example agent”', '<strong>agent.example.com</strong>', 'The library', 'What your Role opens in the library.', 'the company that runs the agent']) expect(c.page!.text).toContain(words)
    expect(c.to!.origin + c.to!.pathname).toBe(MADE.redirect_uri)
    expect([c.to!.searchParams.get('iss'), c.to!.searchParams.get('state')]).toEqual([HUB, 'st'])
    expect([tokens.expires_in, tokens.scope]).toEqual([900, 'read'])

    const keys = await keySet(h), { header, claims } = parts(tokens.access_token)
    expect(keys.keys).toHaveLength(1)
    expect(keys.keys[0]).not.toHaveProperty('d')
    expect(header).toEqual({ alg: 'EdDSA', typ: 'at+jwt', kid: (keys.keys[0] as { kid: string }).kid })
    expect(Object.keys(claims).sort()).toEqual(['aud', 'client_id', 'exp', 'house', 'iat', 'iss', 'jti', 'scope', 'sub'])
    const access = verifyAccess(tokens.access_token, keys, new Date(), { iss: HUB, aud: LIBRARY })
    expect(access).toMatchObject({ iss: HUB, aud: LIBRARY, client_id: MADE.client_id, scope: ['read'], house: { roles: ['steward'], nodes: ['north'] } })
    expect(access!.sub).toMatch(/^conn_[A-Za-z0-9_-]{24}$/)
    expect(access!.exp - access!.iat).toBe(900)
    expect(verifyAccess(tokens.access_token, keys, new Date(), { iss: HUB, aud: NOTES })).toBeNull()
    expect(JSON.stringify(claims)).not.toContain('ana')
    // The house's own key does not open it, and the house takes it nowhere.
    expect(verifySession(tokens.access_token, keys.keys[0]!, new Date())).toBeNull()
    expect((await h.call('GET', '/api/session', { headers: { authorization: `Bearer ${tokens.access_token}`, cookie: `org_session_test=${tokens.access_token}` } })).json.signedIn).toBe(false)

    // The Roles at a refresh are the table's at that moment; the connection stays the same one.
    await h.load({ ...ANA, roles: ['network-member'], nodes: ['east'] }, BEN)
    const next = (await refresh(h, tokens.refresh_token)).json
    const after = verifyAccess(next.access_token, keys, new Date(), { iss: HUB, aud: LIBRARY })!
    expect(after.house).toEqual({ roles: ['network-member'], nodes: ['east'] })
    expect(after.sub).toBe(access!.sub)
    expect(next.refresh_token).not.toBe(tokens.refresh_token)
    // A new yes is a new connection.
    const again = parts((await redeem(h, await connect(b))).json.access_token).claims
    expect(again.sub).not.toBe(access!.sub)
    expect(await connectionsOf(h)).toHaveLength(2)
  })

  it('a person with no Role connects an agent that holds none', async () => {
    const h = await startHouse()
    const { tokens } = await signedIn(h, CAI)
    expect(parts(tokens.access_token).claims.house).toEqual({ roles: [], nodes: [] })
  })

  it('someone not signed in goes to the sign-in page and comes back to the same request', async () => {
    const h = await startHouse()
    const b = await h.browser(); const cookie = b.jar.get('org_session_test')!; b.jar.clear()
    const s = await toConsent(b, { ...MADE, code_challenge: 'x'.repeat(43), state: 'a@b %40 é' })
    expect(s.first.status).toBe(302)
    const at = new URL(s.first.headers.location!, HUB)
    expect(at.pathname).toBe('/sign-in')
    const next = at.searchParams.get('next')!
    expect(next).toMatch(/^\/agents\/authorize\?r=[A-Za-z0-9_-]+$/)
    b.jar.set('org_session_test', cookie)
    const back = await b.go('GET', next)
    expect(back.status).toBe(302)
    expect(new URL(back.headers.location!, HUB).searchParams.get('state')).toBe('a@b %40 é')
    expect((await b.go('GET', back.headers.location!)).headers.location).toMatch(/^\/agents\/consent\//)
  })

  it('a refresh works after a restart, and so does a consent page that was open', async () => {
    const h = await startHouse()
    const { b, tokens } = await signedIn(h)
    const open = await toConsent(b, { ...MADE, code_challenge: 'x'.repeat(43) })
    await h.restart()
    expect((await refresh(h, tokens.refresh_token)).status).toBe(200)
    expect((await b.go('GET', open.at!)).text).toContain(open.ticket)
  })
})
