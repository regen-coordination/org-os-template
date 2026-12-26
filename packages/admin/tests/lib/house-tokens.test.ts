import { describe, it, expect } from 'vitest'
import { generateKeyPairSync, createPrivateKey, sign } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { AGENT_CLAIM, verifyAccess, verifySession } from '../../lib/house-tokens.mjs'
import { newSessionClaims, signSession, verifySession as fromSessionFile } from '../../lib/session-token.mjs'

// org-os 0.7.10: the two checks a group's other sites use (Rulings 1 and 3): the session a person is signed in with, and
// the token of a person's own agent. Neither may take the other's.

const ISS = 'https://hub.example.org', AUD = 'https://docs.example.org/mcp'
const NOW = new Date('2026-12-26T12:00:00Z'), T = NOW.getTime() / 1000
const pair = () => {
  const j = generateKeyPairSync('ed25519').privateKey.export({ format: 'jwk' })
  return { priv: { kty: 'OKP', crv: 'Ed25519', d: j.d!, x: j.x! } as JsonWebKey, pub: { kty: 'OKP', crv: 'Ed25519', x: j.x! } as JsonWebKey }
}
const agents = pair(), session = pair(), other = pair()
const keySet = { keys: [{ ...other.pub, kid: 'old' }, { ...agents.pub, kid: 'k1', alg: 'EdDSA', use: 'sig' }] }
const b64 = (v: unknown) => Buffer.from(JSON.stringify(v)).toString('base64url')
function make(claims: unknown, header: unknown = { alg: 'EdDSA', typ: 'at+jwt', kid: 'k1' }, key = agents.priv): string {
  const input = `${b64(header)}.${b64(claims)}`
  return `${input}.${sign(null, Buffer.from(input), createPrivateKey({ key: key as never, format: 'jwk' })).toString('base64url')}`
}
const good = () => ({
  iss: ISS, sub: 'conn_abc', aud: AUD, client_id: 'made-1', scope: 'read', [AGENT_CLAIM]: { roles: ['steward'], nodes: ['north'] },
  iat: T - 10, exp: T + 890, jti: 'j1',
})
const at = (token: unknown, o: unknown = { iss: ISS, aud: AUD }, set: unknown = keySet, now = NOW) =>
  verifyAccess(token as string, set as never, now, o as never)

describe('verifyAccess: an agent\'s token', () => {
  it('answers the claims as issued, scope as a list, Roles and nodes inside the one claim', () => {
    expect(AGENT_CLAIM).toBe('house')
    expect(at(make(good()))).toEqual({
      iss: ISS, sub: 'conn_abc', aud: AUD, client_id: 'made-1', scope: ['read'], house: { roles: ['steward'], nodes: ['north'] },
      iat: T - 10, exp: T + 890, jti: 'j1',
    })
  })
  it('leaves out what it does not know: another claim, another key inside the one claim', () => {
    const got = at(make({ ...good(), extra: 1, house: { roles: [], nodes: [], leads: ['north'] } }))
    expect(got).not.toHaveProperty('extra')
    expect(got!.house).toEqual({ roles: [], nodes: [] })
    expect(at(make({ ...good(), scope: 'read write' }))!.scope).toEqual(['read', 'write'])
  })

  const no: [string, () => unknown][] = [
    ['a time in seconds', () => at(make(good()), undefined, undefined, T as never)],
    ['a time in milliseconds', () => at(make(good()), undefined, undefined, T * 1000 as never)],
    ['no time', () => verifyAccess(make(good()), keySet as never, undefined as never, { iss: ISS, aud: AUD })],
    ['no options', () => verifyAccess(make(good()), keySet as never, NOW, undefined as never)],
    ['no iss asked for', () => at(make(good()), { aud: AUD })],
    ['no aud asked for', () => at(make(good()), { iss: ISS })],
    ['an empty iss', () => at(make({ ...good(), iss: '' }), { iss: '', aud: AUD })],
    ['an empty aud', () => at(make({ ...good(), aud: '' }), { iss: ISS, aud: '' })],
    ['aud asked for as a list', () => at(make(good()), { iss: ISS, aud: [AUD] })],
    ['another issuer', () => at(make({ ...good(), iss: 'https://other.example.org' }))],
    ['the issuer with a slash', () => at(make({ ...good(), iss: `${ISS}/` }))],
    ['another audience', () => at(make({ ...good(), aud: 'https://other.example.org/mcp' }))],
    ['an audience one slash away', () => at(make({ ...good(), aud: `${AUD}/` }))],
    ['a list of audiences', () => at(make({ ...good(), aud: [AUD] }))],
    ['typ JWT', () => at(make(good(), { alg: 'EdDSA', typ: 'JWT', kid: 'k1' }))],
    ['typ in upper case', () => at(make(good(), { alg: 'EdDSA', typ: 'AT+JWT', kid: 'k1' }))],
    ['no typ', () => at(make(good(), { alg: 'EdDSA', kid: 'k1' }))],
    ['alg none', () => at(make(good(), { alg: 'none', typ: 'at+jwt', kid: 'k1' }))],
    ['alg HS256', () => at(make(good(), { alg: 'HS256', typ: 'at+jwt', kid: 'k1' }))],
    ['no kid', () => at(make(good(), { alg: 'EdDSA', typ: 'at+jwt' }))],
    ['no kid, and one key in the set', () => at(make(good(), { alg: 'EdDSA', typ: 'at+jwt' }), undefined, { keys: [{ ...agents.pub }] })],
    ['a kid that is no text', () => at(make(good(), { alg: 'EdDSA', typ: 'at+jwt', kid: 1 }))],
    ['an unknown kid', () => at(make(good(), { alg: 'EdDSA', typ: 'at+jwt', kid: 'k2' }))],
    ['the kid of another key', () => at(make(good(), { alg: 'EdDSA', typ: 'at+jwt', kid: 'old' }))],
    ['one kid held twice', () => at(make(good()), undefined, { keys: [keySet.keys[1], { ...other.pub, kid: 'k1' }] })],
    ['crit', () => at(make(good(), { alg: 'EdDSA', typ: 'at+jwt', kid: 'k1', crit: ['b64'] }))],
    ['a header that is a list', () => at(make(good(), ['at+jwt']))],
    ['the session\'s key', () => at(make(good(), undefined, session.priv))],
    ['a key set that is a list', () => at(make(good()), undefined, keySet.keys)],
    ['no key set', () => at(make(good()), undefined, null)],
    ['a key set with junk in it, and not our key', () => at(make(good()), undefined, { keys: [null, 'k1', { kid: 'k1' }] })],
    ['an RSA key under the kid', () => at(make(good()), undefined, { keys: [{ kty: 'RSA', n: 'x', e: 'AQAB', kid: 'k1' }] })],
    ['another curve under the kid', () => at(make(good()), undefined, { keys: [{ ...agents.pub, crv: 'X25519', kid: 'k1' }] })],
    ['top-level roles', () => at(make({ ...good(), roles: ['steward'] }))],
    ['top-level nodes', () => at(make({ ...good(), nodes: [] }))],
    ['the one claim missing', () => { const { house: _, ...c } = good() as Record<string, unknown>; return at(make(c)) }],
    ['the one claim a list', () => at(make({ ...good(), house: [] }))],
    ['no nodes in it', () => at(make({ ...good(), house: { roles: [] } }))],
    ['a Role that is no text', () => at(make({ ...good(), house: { roles: [1], nodes: [] } }))],
    ['roles as text', () => at(make({ ...good(), house: { roles: 'steward', nodes: [] } }))],
    ['expired, to the second', () => at(make({ ...good(), exp: T }))],
    ['nbf to come', () => at(make({ ...good(), nbf: T + 1 }))],
    ['nbf that is no number', () => at(make({ ...good(), nbf: 'soon' }))],
    ['a payload changed after it was signed', () => { const [h, , s] = make(good()).split('.'); return at(`${h}.${b64({ ...good(), house: { roles: ['steward'], nodes: ['all'] } })}.${s}`) }],
    ['a signature cut short', () => at(make(good()).slice(0, -4))],
    ['four parts', () => at(`${make(good())}.x`)],
    ['no text', () => at({})], ['nothing', () => at(undefined)], ['junk', () => at('a.b.c')],
    ['a clock that is no time', () => at(make(good()), undefined, keySet, new Date('x'))],
    ['a clock that is not there', () => verifyAccess(make(good()), keySet as never, undefined as never, { iss: ISS, aud: AUD })],
  ]
  it.each(no)('refuses %s', (_what, run) => { expect(run()).toBeNull() })
  for (const claim of ['iss', 'sub', 'aud', 'client_id', 'scope', 'iat', 'exp', 'jti'] as const) {
    it(`refuses a token without ${claim}, or with a ${claim} of the wrong type`, () => {
      const { [claim]: _gone, ...rest } = good()
      expect(at(make(rest))).toBeNull()
      for (const v of [null, {}, claim === 'iat' || claim === 'exp' ? String(T + 100) : 7]) expect(at(make({ ...good(), [claim]: v }))).toBeNull()
    })
  }
  it('is good one second before it expires', () => { expect(at(make({ ...good(), exp: T + 1 }))).not.toBeNull() })
  it('is good from its nbf on', () => { expect(at(make({ ...good(), nbf: T }))).not.toBeNull() })
})

it('a key marked for anything but signing opens nothing, and one with no mark or the right one does', () => {
  const set = (more: object) => ({ keys: [{ ...agents.pub, kid: 'k1', ...more }] }), t = make(good())
  for (const more of [{}, { use: 'sig' }, { key_ops: ['verify'] }, { alg: 'EdDSA' }, { alg: 'Ed25519' }]) expect([more, at(t, undefined, set(more)) !== null]).toEqual([more, true])
  for (const more of [{ use: 'enc' }, { use: null }, { use: ['sig'] }, { key_ops: ['encrypt'] }, { key_ops: [] }, { key_ops: 'verify' }, { alg: 'ES256' }, { alg: 'ECDH-ES' }]) expect([more, at(t, undefined, set(more))]).toEqual([more, null])
})

describe('the two do not pass for each other', () => {
  const claims = newSessionClaims({ iss: ISS, sub: 'example-org:person:ana', roles: ['steward'], nodes: ['north'] }, NOW)
  it('a session of today passes verifySession unchanged, from either file', () => {
    const cookie = signSession(claims, session.priv)
    expect(verifySession(cookie, session.pub, NOW, { iss: ISS })).toEqual(claims)
    expect(fromSessionFile).toBe(verifySession)
  })
  it('verifyAccess refuses a session, even one signed with the agents\' key and naming its kid', () => {
    expect(at(signSession(claims, session.priv))).toBeNull()
    expect(at(signSession(claims, agents.priv))).toBeNull()
    expect(at(make(claims, { alg: 'EdDSA', typ: 'JWT', kid: 'k1' }))).toBeNull()
    expect(at(make({ ...claims, aud: AUD, client_id: 'x', scope: 'read' }))).toBeNull()
  })
  it('verifySession refuses an agent\'s token, whichever key it was given', () => {
    for (const key of [agents, session]) expect(verifySession(make(good(), undefined, key.priv), key.pub, NOW, { iss: ISS })).toBeNull()
  })
  it('verifySession refuses the session\'s own claims under any typ but JWT', () => {
    for (const typ of ['at+jwt', 'jwt', 'application/at+jwt', '', null, undefined]) {
      expect(verifySession(make(claims, { alg: 'EdDSA', typ }, session.priv), session.pub, NOW)).toBeNull()
    }
  })
  it('verifySession refuses the session\'s own claims with aud, client_id or scope beside them', () => {
    for (const more of [{ aud: AUD }, { client_id: 'x' }, { scope: 'read' }, { aud: null }, { scope: '' }]) {
      expect(verifySession(make({ ...claims, ...more }, { alg: 'EdDSA', typ: 'JWT' }, session.priv), session.pub, NOW)).toBeNull()
    }
  })
})

it('the file asks for nothing but node:crypto, so a site can copy it alone', () => {
  const text = readFileSync(fileURLToPath(new URL('../../lib/house-tokens.mjs', import.meta.url)), 'utf8')
  expect([...text.matchAll(/\b(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g)].map(m => m[1])).toEqual(['node:crypto'])
})
