import { afterEach, describe, expect, it, vi } from 'vitest'
import { verifyAccess } from '../../lib/house-tokens.mjs'
import { newPrivateJwk } from '../../scripts/house-session-key.ts'
import { cleanHouses, HUB, keySet, later, LIBRARY, parts, refresh, signedIn, startHouse } from './house.ts'

// The agents' key is changed (0.7.10): the variable is set to a new one and the house starts again.
afterEach(cleanHouses)
const at = { iss: HUB, aud: LIBRARY }

describe('a changed agents\' key', () => {
  it('the key set has the new key alone; running connections go on; a token signed before stops passing with the new set', async () => {
    const h = await startHouse(); const { b, tokens } = await signedIn(h), before = await keySet(h)
    process.env.HOUSE_AGENT_PRIVATE_JWK = JSON.stringify(newPrivateJwk()); await h.restart()
    const after = await keySet(h)
    expect(after.keys).toHaveLength(1); expect((after.keys[0] as { kid: string }).kid).not.toBe((before.keys[0] as { kid: string }).kid)
    // The agent's token of a moment ago: a site that fetched the new set no longer takes it, one that has not does until it ends.
    expect(verifyAccess(tokens.access_token, after, new Date(), at)).toBeNull()
    expect(verifyAccess(tokens.access_token, before, new Date(), at)).not.toBeNull()
    // Its refresh token is no signed thing: the connection is the same one, and its next token is under the new key.
    const next = await refresh(h, tokens.refresh_token); expect(next.status).toBe(200)
    expect(verifyAccess(next.json.access_token, after, new Date(), at)!.sub).toBe(parts(tokens.access_token).claims.sub)
    expect(verifyAccess(next.json.access_token, before, new Date(), at)).toBeNull()
    expect((await b.go('GET', '/api/session')).json.signedIn).toBe(true) // and nobody is signed out of the house
  })
})

const half = (k: JsonWebKey) => JSON.stringify({ kty: 'OKP', crv: 'Ed25519', x: k.x })
const inHours = (n: number) => new Date(Date.now() + n * 3600_000).toISOString()

describe('a planned change: the old key\'s public half beside the new one, until a time', () => {
  it('a token signed before passes with the served set until then and fails after; the log then says to remove both', async () => {
    const h = await startHouse(), { tokens } = await signedIn(h), old = JSON.parse(h.env.HOUSE_AGENT_PRIVATE_JWK!) as JsonWebKey, before = await keySet(h)
    Object.assign(process.env, { HOUSE_AGENT_PRIVATE_JWK: JSON.stringify(newPrivateJwk()), HOUSE_AGENT_OLD_PUBLIC_JWK: half(old), HOUSE_AGENT_OLD_UNTIL: inHours(0.2) }); await h.restart()
    const log = vi.mocked(console.error); const said = () => log.mock.calls.map(c => String(c[0])).filter(l => l.includes('HOUSE_AGENT_OLD'))
    const both = await keySet(h); expect(both.keys).toHaveLength(2); expect(both.keys[1]).toEqual(before.keys[0]); expect(JSON.stringify(both)).not.toContain('"d"')
    expect(verifyAccess(tokens.access_token, both, new Date(), at)).not.toBeNull()
    const next = (await refresh(h, tokens.refresh_token)).json; expect(parts(next.access_token).header.kid).toBe((both.keys[0] as { kid: string }).kid) // new tokens under the new key alone
    expect(verifyAccess(next.access_token, both, new Date(), at)).not.toBeNull(); expect(said()).toEqual([])
    later(0.2 * 3600 + 1); const after = await keySet(h); await keySet(h)
    expect(after.keys).toEqual([both.keys[0]]); expect(verifyAccess(tokens.access_token, after, new Date(), at)).toBeNull()
    expect(said()).toEqual([expect.stringMatching(/HOUSE_AGENT_OLD_PUBLIC_JWK.*HOUSE_AGENT_OLD_UNTIL.*[Rr]emove both/)])
  })
  it('a time already past at the start: not served, and the log says to remove both', async () => {
    const h = await startHouse({ env: { HOUSE_AGENT_OLD_PUBLIC_JWK: half(newPrivateJwk()), HOUSE_AGENT_OLD_UNTIL: inHours(-1) } })
    expect((await keySet(h)).keys).toHaveLength(1); expect(vi.mocked(console.error).mock.calls.join('\n')).toMatch(/[Rr]emove both/)
  })
  it('the set may be kept five minutes, and any site\'s page may read it', async () => {
    const h = await startHouse(), r = await h.call('GET', '/agents/jwks', { headers: { origin: 'https://docs.example.org' } }); expect(r.headers['cache-control']).toBe('public, max-age=300'); expect(r.headers['access-control-allow-origin']).toBeTruthy()
  })
  const old = newPrivateJwk(), session = newPrivateJwk(), agents = newPrivateJwk()
  it.each<[string, Record<string, string | undefined>, RegExp]>([
    ['a private half', { HOUSE_AGENT_OLD_PUBLIC_JWK: JSON.stringify(old) }, /private half/],
    ['the agents\' current key', { HOUSE_AGENT_OLD_PUBLIC_JWK: half(agents) }, /current key/],
    ['the session key', { HOUSE_AGENT_OLD_PUBLIC_JWK: half(session) }, /HOUSE_SESSION_PRIVATE_JWK/],
    ['what is no key', { HOUSE_AGENT_OLD_PUBLIC_JWK: 'secret-ish' }, /not an Ed25519 public key/],
    ['a key with a short x', { HOUSE_AGENT_OLD_PUBLIC_JWK: JSON.stringify({ kty: 'OKP', crv: 'Ed25519', x: 'AAAA' }) }, /not an Ed25519 public key/],
    ['no time', { HOUSE_AGENT_OLD_UNTIL: undefined }, /HOUSE_AGENT_OLD_UNTIL/], ['a time with no zone', { HOUSE_AGENT_OLD_UNTIL: '2026-12-27T10:00:00' }, /HOUSE_AGENT_OLD_UNTIL/], ['a day only', { HOUSE_AGENT_OLD_UNTIL: '2026-12-27' }, /HOUSE_AGENT_OLD_UNTIL/],
    ['more than 24 hours', { HOUSE_AGENT_OLD_UNTIL: inHours(24.1) }, /24 hours/], ['a time and no key', { HOUSE_AGENT_OLD_PUBLIC_JWK: undefined }, /HOUSE_AGENT_OLD_PUBLIC_JWK/],
  ])('the house does not start with %s, with the feature on or off, and does not repeat it', async (_what, env, why) => {
    for (const file of [undefined, null]) {
      const err = await startHouse({ ...(file === null ? { agents: null } : {}), env: { HOUSE_SESSION_PRIVATE_JWK: JSON.stringify(session), HOUSE_AGENT_PRIVATE_JWK: JSON.stringify(agents), HOUSE_AGENT_OLD_PUBLIC_JWK: half(old), HOUSE_AGENT_OLD_UNTIL: inHours(1), ...env } }).then(() => null, e => String(e))
      expect(err).toMatch(why); expect(err).not.toContain(old.d!); expect(err).not.toContain('secret-ish')
    }
  })
  it('a private half is refused after its time too, and while no agents\' key is set', async () => {
    for (const env of [{ HOUSE_AGENT_OLD_UNTIL: inHours(-1) }, { HOUSE_AGENT_OLD_UNTIL: inHours(1), HOUSE_AGENT_PRIVATE_JWK: undefined }]) await expect(startHouse({ env: { HOUSE_AGENT_OLD_PUBLIC_JWK: JSON.stringify(old), ...env } })).rejects.toThrow(/private half/)
  })
})
