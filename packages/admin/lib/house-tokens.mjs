// packages/admin/lib/house-tokens.mjs
//
// The check of what the house signs, for the group's other sites: copy this one file (it needs node:crypto and nothing
// else), never a part of it. Two kinds of token, two functions, and neither takes the other's:
//
//   verifySession(token, publicJwk, now, { iss })       the cookie a PERSON is signed in with. `sub` is the person.
//   verifyAccess(token, keySet, now, { iss, aud })      what a person's own AI AGENT sends (Authorization: Bearer). `sub`
//                                                       is the connection, and the Roles are at `house.roles`.
//
// Neither fetches anything and neither throws: the answer is the claims, or null.

import { createPublicKey, verify } from 'node:crypto'

/** The one claim of an agent's token that holds the Roles and nodes. */
export const AGENT_CLAIM = 'house'

/** @typedef {{ iss: string, sub: string, roles: string[], nodes: string[], iat: number, exp: number, jti: string }} SessionClaims */
/** @typedef {{ iss: string, sub: string, aud: string, client_id: string, scope: string[], house: { roles: string[], nodes: string[] }, iat: number, exp: number, jti: string }} AccessClaims */

const B64URL = /^[A-Za-z0-9_-]*$/
/** @param {unknown} v @returns {v is string[]} */
const strings = v => Array.isArray(v) && v.every(s => typeof s === 'string')
/** @param {unknown} v @returns {v is string} */
const text = v => typeof v === 'string' && v !== ''
/** @param {any} v @returns {v is Record<string, any>} */
const object = v => v !== null && typeof v === 'object' && !Array.isArray(v)
/** @param {string} part */
const parsed = part => JSON.parse(Buffer.from(part, 'base64url').toString('utf8'))

/** True when `c` has a session's claims (I5), each of its type.
 *  @param {any} c @returns {c is SessionClaims} */
export function sessionShaped(c) {
  return object(c)
    && text(c.iss) && text(c.sub) && strings(c.roles) && strings(c.nodes)
    && Number.isInteger(c.iat) && Number.isInteger(c.exp) && text(c.jti)
}

/** Whether a key of a key set may check a signature: one marked for something else may not. No mark is no objection.
 *  @param {Record<string, any>} k */
const forSigning = k => (!('use' in k) || k.use === 'sig')
  && (!('key_ops' in k) || (Array.isArray(k.key_ops) && k.key_ops.includes('verify')))
  && (!('alg' in k) || k.alg === 'EdDSA' || k.alg === 'Ed25519')

/** The header and claims of a compact JWS whose Ed25519 signature `keyOf(header)` verifies; null otherwise.
 *  @param {unknown} token @param {(header: Record<string, any>) => any} keyOf */
function opened(token, keyOf) {
  if (typeof token !== 'string') return null
  const parts = token.split('.')
  if (parts.length !== 3 || !parts.every(p => p !== '' && B64URL.test(p))) return null
  const [h, p, s] = /** @type {[string, string, string]} */ (parts)
  const header = parsed(h)
  if (!object(header) || header.alg !== 'EdDSA') return null
  const jwk = keyOf(header)
  if (!object(jwk) || jwk.kty !== 'OKP' || jwk.crv !== 'Ed25519' || typeof jwk.x !== 'string') return null
  const key = createPublicKey({ key: /** @type {any} */ ({ kty: 'OKP', crv: 'Ed25519', x: jwk.x }), format: 'jwk' })
  const sig = Buffer.from(s, 'base64url')
  if (sig.length !== 64 || !verify(null, Buffer.from(`${h}.${p}`), key, sig)) return null
  return { claims: parsed(p) }
}

/** The claims of a person's session `token`: a compact JWS whose header says `alg: EdDSA` and `typ: JWT`, whose Ed25519
 *  signature `publicJwk` verifies, whose claims have I5's shape with no `aud`, `client_id` or `scope` beside them (those
 *  are an agent's), that has not expired at `now` (`now < exp`), and, when `opts.iss` is given, that names that issuer.
 *  Null otherwise; never throws.
 *  @param {string} token @param {JsonWebKey} publicJwk @param {Date} now @param {{ iss?: string }} [opts]
 *  @returns {SessionClaims | null} */
export function verifySession(token, publicJwk, now, opts = {}) {
  try {
    const claims = opened(token, header => header.typ === 'JWT' ? publicJwk : null)?.claims
    if (!sessionShaped(claims)) return null
    if ('aud' in claims || 'client_id' in claims || 'scope' in claims) return null
    if (!(Math.floor(now.getTime() / 1000) < claims.exp)) return null
    if (opts.iss !== undefined && claims.iss !== opts.iss) return null
    return claims
  } catch {
    return null
  }
}

/** The claims of an agent's `token`, as issued (`scope` as a list), when all of this holds; null otherwise, never throws:
 *  - the header says `alg: EdDSA`, `typ: at+jwt` and a `kid` that names exactly one key of `keySet` (`{ keys: [...] }`, the
 *    house's `jwks_uri`), and no `crit`; that key is not marked for anything but signing;
 *  - that Ed25519 key verifies the signature;
 *  - `iss` is `opts.iss` and `aud` is `opts.aud`, letter for letter; both must be given;
 *  - every claim is there and of its type, the Roles and nodes inside `house`, with no `roles` or `nodes` outside it;
 *  - `now` is before `exp`, and not before `nbf` when there is one. No leeway.
 *  A site keeps the key set and, for a `kid` it does not know, may fetch it again, at most once every few minutes.
 *  To stop one token, name it by its `jti`: the text of a token can be written in more than one way that passes.
 *  `client_id` is what the agent says it is, never proof of who runs it; count and limit by `sub`.
 *  @param {string} token @param {{ keys: JsonWebKey[] }} keySet @param {Date} now @param {{ iss: string, aud: string }} opts
 *  @returns {AccessClaims | null} */
export function verifyAccess(token, keySet, now, opts) {
  try {
    if (!object(opts) || !text(opts.iss) || !text(opts.aud)) return null
    const c = opened(token, header => {
      if (header.typ !== 'at+jwt' || !text(header.kid) || 'crit' in header) return null
      const keys = object(keySet) && Array.isArray(keySet.keys) ? keySet.keys : []
      const named = keys.filter(k => object(k) && k.kid === header.kid)
      return named.length === 1 && forSigning(named[0]) ? named[0] : null
    })?.claims
    if (!object(c)) return null
    if (c.iss !== opts.iss || c.aud !== opts.aud) return null
    if (!text(c.sub) || !text(c.client_id) || !text(c.scope) || !text(c.jti) || !Number.isInteger(c.iat) || !Number.isInteger(c.exp)) return null
    if ('roles' in c || 'nodes' in c) return null
    const house = c[AGENT_CLAIM]
    if (!object(house) || !strings(house.roles) || !strings(house.nodes)) return null
    const at = Math.floor(now.getTime() / 1000)
    if (!(at < c.exp)) return null
    if ('nbf' in c && !(Number.isInteger(c.nbf) && at >= c.nbf)) return null
    return {
      iss: c.iss, sub: c.sub, aud: c.aud, client_id: c.client_id, scope: c.scope.split(' ').filter(s => s !== ''),
      [AGENT_CLAIM]: { roles: [...house.roles], nodes: [...house.nodes] }, iat: c.iat, exp: c.exp, jti: c.jti,
    }
  } catch {
    return null
  }
}
