import { afterEach, describe, expect, it } from 'vitest'
import { ANA, BEN, cleanHouses, connect, connectionsOf, MADE, parts, pkce, redeem, refresh, signedIn, startHouse, toConsent } from './house.ts'

// The Roles an agent has are the table's, read at the first token and at every one after it (0.7.10). From the trial's fifth script.
afterEach(cleanHouses)
const held = (t: { access_token: string }) => parts(t.access_token).claims.house

describe('Roles', () => {
  it('are read at the first token and at each refresh, not at the consent and not from the cookie', async () => {
    const h = await startHouse(), c = await connect(await h.browser())
    await h.load({ ...ANA, roles: ['node-lead'] }, BEN); let t = (await redeem(h, c)).json; expect(held(t)).toEqual({ roles: ['node-lead'], nodes: ['north'] })
    await h.load({ ...ANA, roles: [], nodes: ['south'] }, BEN); t = (await refresh(h, t.refresh_token)).json; expect(held(t)).toEqual({ roles: [], nodes: ['south'] })
    await h.load({ ...ANA, roles: ['steward'] }, BEN); t = (await refresh(h, t.refresh_token)).json; expect(held(t).roles).toEqual(['steward'])
    expect(parts(t.access_token).claims.exp - parts(t.access_token).claims.iat).toBe(900) // so a Role taken away counts for 15 minutes more at most
  })
  it('a load without the person ends all of theirs, and nobody else\'s', async () => {
    const h = await startHouse(), { b, tokens } = await signedIn(h), second = (await redeem(h, await connect(b))).json, waiting = await connect(b), ben = await signedIn(h, BEN)
    await h.load(BEN)
    expect(await connectionsOf(h)).toEqual([])
    for (const t of [tokens, second]) expect((await refresh(h, t.refresh_token)).json.error).toBe('invalid_grant')
    expect((await redeem(h, waiting)).json.error).toBe('invalid_grant')
    expect((await toConsent(b, { ...MADE, code_challenge: pkce().challenge })).at).toBeNull()
    expect((await refresh(h, ben.tokens.refresh_token)).status).toBe(200)
    await h.load(ANA, BEN); expect((await refresh(h, tokens.refresh_token)).json.error).toBe('invalid_grant') // coming back does not bring them back
  })
  it('a person gone with no load to say so: the next refresh ends all of theirs', async () => {
    const h = await startHouse(), { b, tokens } = await signedIn(h), second = (await redeem(h, await connect(b))).json
    const { db } = h.running.privateStore as unknown as { db: { prepare(s: string): { run(...a: unknown[]): unknown } } }
    db.prepare('DELETE FROM roles WHERE person_id = ?').run(ANA.id)
    expect((await refresh(h, tokens.refresh_token)).json.error).toBe('invalid_grant')
    await h.load(ANA, BEN); expect((await refresh(h, second.refresh_token)).json.error).toBe('invalid_grant')
  })
})
