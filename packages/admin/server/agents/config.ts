// The instance's settings for its people's own AI agents (0.7.10), and the key their tokens are signed with. An instance
// carries `house/agents.yaml` to turn the feature on; nothing of any organisation is written into the framework.
//
//   ways: [made, document, registration]     # how an agent may make itself known; only what is listed is open
//   resources:                               # what an agent may be let into, one address each
//     - address: https://docs.example.org/mcp        # the `aud` of its tokens, letter for letter
//       name: The library                            # shown on the consent page
//       reads: What your Role opens in the library.  # shown under it: one plain sentence
//   agents:                                  # for the way `made`: agents given their id beforehand
//     - id: example-agent
//       name: Example agent
//       returns: [http://localhost/callback]
//
// No file: the feature is off. A file with anything wrong in it: off as well, and the log says what. It fails closed,
// unlike house/sign-in.yaml: a setting misread here would open a door. Read at every request, so an edit, or taking the
// file away, holds from the next one, with no restart.
import { createHash } from 'node:crypto'
import { lstatSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { parse } from 'yaml'
import { freshPair, keyPair } from '../session/config.ts'
import { LOOPBACK, returnProblem } from './addresses.ts'

export const AGENTS_FILE = join('house', 'agents.yaml')
export const AGENTS_FILE_MAX_BYTES = 64 * 1024
export const AGENT_KEY_ENV = 'HOUSE_AGENT_PRIVATE_JWK'
/** For a planned change of that key: the public half of the one before it, and until when it is served beside the new one. */
export const OLD_KEY_ENV = 'HOUSE_AGENT_OLD_PUBLIC_JWK'
export const OLD_UNTIL_ENV = 'HOUSE_AGENT_OLD_UNTIL'
export const AGENTS_ENV = [AGENT_KEY_ENV, OLD_KEY_ENV, OLD_UNTIL_ENV] as const
/** The longest an old key is served after a start: one forgotten in place would be a second key accepted for ever. */
export const OLD_KEY_MAX_MS = 24 * 3600_000

/** The three ways an agent makes itself known, in the order they are tried. */
export const AGENT_WAYS = ['made', 'document', 'registration'] as const
export type AgentWay = typeof AGENT_WAYS[number]
export const NAME_MAX = 60
export const READS_MAX = 200

export interface AgentResource { address: string; name: string; reads: string }
export interface MadeAgent { id: string; name: string; returns: string[] }
export interface AgentSettings { ways: AgentWay[]; resources: AgentResource[]; agents: MadeAgent[] }
export type AgentsFile = { kind: 'none' } | { kind: 'wrong'; why: string } | { kind: 'on'; settings: AgentSettings }

class Wrong extends Error {}
const wrong = (why: string): never => { throw new Wrong(why) }
const isMapping = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v)
/** A line break, a control character, or a mark that hides or turns text around. */
const UNPLAIN = /[\p{Cc}\p{Cf}\u2028\u2029]/u

function mapping(v: unknown, at: string, keys: string[]): Record<string, unknown> {
  if (!isMapping(v)) return wrong(`${at} is not a mapping of ${keys.join(', ')}.`)
  const other = Object.keys(v).find(k => !keys.includes(k))
  if (other !== undefined) wrong(`${at} has a setting it does not know (it knows ${keys.join(', ')}).`)
  return v
}
function list(v: unknown, at: string): unknown[] {
  return Array.isArray(v) && v.length > 0 ? v : wrong(`${at} is not a list with something in it.`)
}
function line(v: unknown, at: string, max: number): string {
  if (typeof v !== 'string' || v.trim() === '') return wrong(`${at} is not text.`)
  const t = v.trim()
  if (t.length > max) wrong(`${at} is longer than ${max} characters.`)
  if (UNPLAIN.test(t)) wrong(`${at} has a line break, a control character or a mark that turns text around.`)
  return t
}

/** Two ways of writing one address compare equal; the address itself is used as it is written. */
export const sameAddress = (address: string): string | null => { try { return new URL(address).href } catch { return null } }

function resourceOf(v: unknown, at: string, hosted: boolean): AgentResource {
  const m = mapping(v, at, ['address', 'name', 'reads'])
  const address = line(m.address, `${at}'s address`, 500)
  let u: URL
  try { u = new URL(address) } catch { return wrong(`${at}'s address is not an address.`) }
  if (u.username !== '' || u.password !== '' || address.includes('#') || address.includes('?')) wrong(`${at}'s address has a login, a ? or a #.`)
  // A house on this machine may name a resource on this machine, to try one out; a hosted house never does.
  if (u.protocol !== 'https:' && !(u.protocol === 'http:' && !hosted && LOOPBACK.has(u.hostname))) {
    wrong(`${at}'s address is not https://${hosted ? '' : ' (or http:// on this machine)'}.`)
  }
  return { address, name: line(m.name, `${at}'s name`, NAME_MAX), reads: line(m.reads, `${at}'s reads`, READS_MAX) }
}

function madeOf(v: unknown, at: string): MadeAgent {
  const m = mapping(v, at, ['id', 'name', 'returns'])
  const id = m.id
  if (typeof id !== 'string' || !/^[a-z0-9][a-z0-9-]{1,63}$/.test(id)) return wrong(`${at}'s id is not 2 to 64 lowercase letters, digits and hyphens.`)
  const returns = list(m.returns, `${at}'s returns`).map((r, i) => {
    const problem = returnProblem(r)
    return problem === null ? r as string : wrong(`${at}'s return address ${i + 1} ${problem}.`)
  })
  return { id, name: line(m.name, `${at}'s name`, NAME_MAX), returns }
}

function settingsOf(doc: unknown, hosted: boolean): AgentSettings {
  const m = mapping(doc, 'it', ['ways', 'resources', 'agents'])
  const named = list(m.ways, 'ways')
  if (!named.every(w => (AGENT_WAYS as readonly unknown[]).includes(w))) wrong(`ways names something else than ${AGENT_WAYS.join(', ')}.`)
  const ways = AGENT_WAYS.filter(w => named.includes(w))
  const resources = list(m.resources, 'resources').map((r, i) => resourceOf(r, `resource ${i + 1}`, hosted))
  if (new Set(resources.map(r => sameAddress(r.address))).size !== resources.length) wrong('two resources have one address.')
  const agents = m.agents === undefined || m.agents === null ? [] : (Array.isArray(m.agents) ? m.agents : wrong('agents is not a list.')).map((a, i) => madeOf(a, `agent ${i + 1}`))
  if (new Set(agents.map(a => a.id)).size !== agents.length) wrong('two agents have one id.')
  return { ways, resources, agents }
}

/** The file as it is now. Only no file at all is `none`; one that is there in name was meant to say something. */
export function readAgentsFile(repo: string, hosted: boolean): AgentsFile {
  const file = join(repo, AGENTS_FILE)
  try {
    const missing = { throwIfNoEntry: false } as const
    if (!lstatSync(join(repo, 'house'), missing) || !lstatSync(file, missing)) return { kind: 'none' }
    const st = statSync(file, missing)
    if (!st?.isFile()) return { kind: 'wrong', why: 'it is not a file.' }
    if (st.size > AGENTS_FILE_MAX_BYTES) return { kind: 'wrong', why: `it is larger than ${AGENTS_FILE_MAX_BYTES / 1024} KB.` }
    return { kind: 'on', settings: settingsOf(parse(readFileSync(file, 'utf8'), { logLevel: 'error' }), hosted) }
  } catch (err) {
    return { kind: 'wrong', why: err instanceof Wrong ? err.message : 'it could not be read.' }
  }
}

export interface OldKey { publicJwk: JsonWebKey & { kid: string }; until: number }
export interface AgentKey { privateJwk: JsonWebKey & { kid: string }; publicJwk: JsonWebKey & { kid: string }; old: OldKey | null }

/** A key's name in the key set: its RFC 7638 thumbprint, so it is the same at every start and another for another key. */
const kidOf = (x: string) => createHash('sha256').update(JSON.stringify({ crv: 'Ed25519', kty: 'OKP', x })).digest('base64url')

/** The key agents' tokens are signed with, or the sentence that stops the start: a value that is no key, or that is the
 *  key sessions are signed with, whether or not the feature is on. Not set: null when hosted; locally a key made for the
 *  run. Never says the value. */
export function readAgentKey(env: Record<string, string | undefined>, o: { hosted: boolean; sessionKey: JsonWebKey | null; now?: Date }): { key: AgentKey | null } | { refuse: string } {
  const text = env[AGENT_KEY_ENV]?.trim()
  const old = readOldKey(env, o.sessionKey, (o.now ?? new Date()).getTime())
  if (old !== null && 'refuse' in old) return old
  if (!text && o.hosted) return { key: null }
  const pair = text ? keyPair(text) : freshPair()
  if (pair === null) return { refuse: `${AGENT_KEY_ENV} is not an Ed25519 private key as a JWK (kty OKP, crv Ed25519, d and its x). Make one with npm run house:session-key -- new.` }
  if (o.sessionKey !== null && pair.publicJwk.x === o.sessionKey.x) {
    return { refuse: `${AGENT_KEY_ENV} and HOUSE_SESSION_PRIVATE_JWK are the same key. An agent's token must never be signed with the key people's sign-ins are: make another with npm run house:session-key -- new.` }
  }
  const kid = kidOf(pair.publicJwk.x!)
  if (old?.publicJwk.kid === kid) return { refuse: `${OLD_KEY_ENV} is the agents' current key. It holds the public half of the key before it, for a planned change; with no change under way, remove it and ${OLD_UNTIL_ENV}.` }
  return { key: { privateJwk: { ...pair.privateJwk, kid }, publicJwk: { ...pair.publicJwk, kid }, old } }
}

/** The key before the current one, public half only, and when it stops being served; or why the house does not start. */
function readOldKey(env: Record<string, string | undefined>, sessionKey: JsonWebKey | null, now: number): OldKey | { refuse: string } | null {
  const text = env[OLD_KEY_ENV]?.trim(), time = env[OLD_UNTIL_ENV]?.trim()
  if (!text && !time) return null
  if (!text) return { refuse: `${OLD_UNTIL_ENV} is set and ${OLD_KEY_ENV} is not. Set both for a planned change of the agents' key, or neither.` }
  let jwk: Record<string, unknown> | null = null
  try { const v: unknown = JSON.parse(text); if (isMapping(v)) jwk = v } catch { /* said below */ }
  if (jwk !== null && 'd' in jwk) return { refuse: `${OLD_KEY_ENV} holds a private half. Only the public half belongs there: npm run -s house:session-key -- public prints it.` }
  const x = jwk?.x
  if (jwk === null || jwk.kty !== 'OKP' || jwk.crv !== 'Ed25519' || typeof x !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(x)) return { refuse: `${OLD_KEY_ENV} is not an Ed25519 public key as a JWK (kty OKP, crv Ed25519, x).` }
  if (x === sessionKey?.x) return { refuse: `${OLD_KEY_ENV} is the public half of HOUSE_SESSION_PRIVATE_JWK. The key people's sign-ins are signed with is never one an agent's token passes with.` }
  const until = time && /^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d(\.\d+)?)?(Z|[+-]\d\d:\d\d)$/.test(time) ? Date.parse(time) : NaN
  if (Number.isNaN(until)) return { refuse: `${OLD_UNTIL_ENV} must say when the old key stops being served, as a time with its zone (2027-01-31T18:00:00Z). ${OLD_KEY_ENV} is not used without it.` }
  if (until > now + OLD_KEY_MAX_MS) return { refuse: `${OLD_UNTIL_ENV} is more than 24 hours from now. An agent's token lasts 15 minutes, so an hour is enough.` }
  return { publicJwk: { kty: 'OKP', crv: 'Ed25519', x, kid: kidOf(x) }, until }
}

/** The sentence for an old key whose time is over. */
export const OLD_KEY_OVER = `${OLD_KEY_ENV} is no longer served: the time in ${OLD_UNTIL_ENV} is over. Remove both.`
