import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { startTestHouse, type TestHouse } from '../../scripts/house-agents-test.ts'
import { verifyAccess } from '../../lib/house-tokens.mjs'
import { cleanHouses, LIBRARY, parts, pkce } from './house.ts'

// npm run house:agents-test: the house other tabs and other services test against, on this machine only.
const dirs: string[] = []; let house: TestHouse | null = null
const saved = { ...process.env }
afterEach(async () => {
  await house?.close(); house = null
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true })
  await cleanHouses()
  for (const k of Object.keys(process.env)) if (!(k in saved)) delete process.env[k]
  Object.assign(process.env, saved)
})
const folder = () => { const d = mkdtempSync(join(tmpdir(), 'ath-')); dirs.push(d); return join(d, 'house') }
const port = () => 20_000 + Math.floor(Math.random() * 20_000)

/** A whole sign-in as one of the people, over plain fetch, with a jar of name=value. */
async function connect(h: TestHouse, who: string, resource: string, answer = 'yes') {
  const jar = new Map<string, string>()
  const go = async (to: string, o: RequestInit = {}) => {
    const r = await fetch(new URL(to, h.issuer), { redirect: 'manual', ...o, headers: { cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; '), ...o.headers as object } })
    for (const c of r.headers.getSetCookie()) { const [pair] = c.split(';') as [string]; const i = pair.indexOf('='); if (i < pair.length - 1) jar.set(pair.slice(0, i), pair.slice(i + 1)); else jar.delete(pair.slice(0, i)) }
    return r
  }
  const k = pkce(), back = 'http://localhost:51234/callback'
  let r = await go(`/agents/authorize?${new URLSearchParams({ response_type: 'code', client_id: 'test-agent', redirect_uri: back, resource, scope: 'read', state: 's', code_challenge: k.challenge, code_challenge_method: 'S256' })}`)
  const people = new URL(r.headers.get('location')!)
  expect(people.origin).toBe(h.people)
  r = await go(`${h.people}/as/${who}?next=${encodeURIComponent(people.searchParams.get('next')!)}`)
  while (r.headers.get('location')) r = await go(r.headers.get('location')!)
  const html = await r.text(); await new Promise(ok => setTimeout(ok, 2050)) // the page is not answered sooner
  r = await go(/action="([^"]+)"/.exec(html)![1]!, { method: 'POST', body: new URLSearchParams({ ticket: /name="ticket" value="([^"]+)"/.exec(html)![1]!, answer, mine: 'yes' }), headers: { origin: h.issuer } })
  const to = new URL((await go(r.headers.get('location')!)).headers.get('location')!)
  const token = async (f: Record<string, string>) => (await fetch(`${h.issuer}/agents/token`, { method: 'POST', body: new URLSearchParams({ client_id: 'test-agent', ...f }) })).json() as Promise<{ access_token: string; refresh_token: string; error?: string }>
  return { tokens: await token({ grant_type: 'authorization_code', code: to.searchParams.get('code')!, code_verifier: k.verifier, redirect_uri: back }), refresh: (t: string) => token({ grant_type: 'refresh_token', refresh_token: t }) }
}
const set = (h: TestHouse, who: string, what: string) => fetch(`${h.people}/set/${who}/${what}`, { method: 'POST', redirect: 'manual' })

describe('the local test house', () => {
  it('signs in each of its people for its own resource and for a second one, and its helpers do what they say', async () => {
    const at = port(), dir = folder(), lines: string[] = [], mine = `http://127.0.0.1:${at + 7}/mcp`
    vi.spyOn(console, 'log').mockImplementation(() => {}); vi.spyOn(console, 'error').mockImplementation(() => {})
    process.env.HOUSE_SESSION_PRIVATE_JWK = 'a real house\'s, set in this shell'
    house = await startTestHouse({ port: at, dir, resource: mine, say: l => lines.push(l) })
    for (const words of [house.issuer, house.keySet, mine, '/as/steward', '/as/node-lead', '/as/member']) expect(lines.join('\n')).toContain(words)
    const keys = await (await fetch(house.keySet)).json() as { keys: JsonWebKey[] }
    const rolesOf = (t: string, aud: string) => verifyAccess(t, keys, new Date(), { iss: house!.issuer, aud })?.house
    expect(rolesOf((await connect(house, 'steward', mine)).tokens.access_token, mine)).toEqual({ roles: ['steward'], nodes: [] })
    expect(rolesOf((await connect(house, 'member', mine)).tokens.access_token, mine)).toEqual({ roles: [], nodes: [] })
    expect(rolesOf((await connect(house, 'network-member', mine)).tokens.access_token, mine)).toEqual({ roles: ['network-member'], nodes: [] })
    const shelf = house.resources[0]!.address, lead = await connect(house, 'node-lead', shelf)
    expect(rolesOf(lead.tokens.access_token, shelf)).toEqual({ roles: ['node-lead'], nodes: ['example-node'] })

    // Its own resource answers a call with the token, and without one says where to sign in.
    const call = (auth: Record<string, string>) => fetch(shelf, { method: 'POST', headers: auth, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'what_was_i_given' } }) })
    expect(await (await call({ authorization: `Bearer ${lead.tokens.access_token}` })).text()).toContain('example-node')
    const none = await call({}); expect(none.status).toBe(401)
    const about = /resource_metadata="([^"]+)"/.exec(none.headers.get('www-authenticate')!)![1]!
    expect(await (await fetch(about)).json()).toMatchObject({ resource: shelf, authorization_servers: [house.issuer] })

    // A Role taken away is gone at the next refresh; a restart changes nothing.
    await set(house, 'node-lead', 'no-role')
    const r1 = await lead.refresh(lead.tokens.refresh_token); expect(parts(r1.access_token).claims.house).toEqual({ roles: [], nodes: [] })
    await house.close(); house = await startTestHouse({ port: at, dir, resource: mine, say: () => {} })
    const r2 = await lead.refresh(r1.refresh_token); expect(parts(r2.access_token).claims.sub).toBe(parts(lead.tokens.access_token).claims.sub)
    // Started with a new agents' key: another key set, and the same connection goes on.
    await house.close(); house = await startTestHouse({ port: at, dir, resource: mine, newAgentsKey: true, say: () => {} })
    const after = await (await fetch(house.keySet)).json() as { keys: JsonWebKey[] }, r3 = await lead.refresh(r2.refresh_token)
    expect(after.keys[0]!.x).not.toBe(keys.keys[0]!.x); expect(verifyAccess(r3.access_token, after, new Date(), { iss: house.issuer, aud: shelf })?.sub).toBe(parts(r2.access_token).claims.sub)
    expect(verifyAccess(r2.access_token, after, new Date(), { iss: house.issuer, aud: shelf })).toBeNull()
    // And a planned change: what was signed before passes still.
    await house.close(); house = await startTestHouse({ port: at, dir, resource: mine, newAgentsKey: true, oldKeyToo: true, say: () => {} })
    const planned = await (await fetch(house.keySet)).json() as { keys: JsonWebKey[] }
    expect(planned.keys).toHaveLength(2); expect(verifyAccess(r3.access_token, planned, new Date(), { iss: house.issuer, aud: shelf })).not.toBeNull()
    // Someone taken off the records has no connection left.
    await set(house, 'node-lead', 'gone')
    expect((await lead.refresh(r3.refresh_token)).error).toBe('invalid_grant')
  })
  it('does not use a folder that is not its own, nor a file the house would not', async () => {
    const d = mkdtempSync(join(tmpdir(), 'ath-')); dirs.push(d); writeFileSync(join(d, 'mine.txt'), 'x')
    await expect(startTestHouse({ port: port(), dir: d, fresh: true, say: () => {} })).rejects.toThrow(/not a test house's folder/)
    await expect(startTestHouse({ port: port(), dir: folder(), resource: 'http://docs.example.org/mcp', say: () => {} })).rejects.toThrow()
    const f = join(d, 'agents.yaml'); writeFileSync(f, `ways: [made]\nresources: [{ address: "${LIBRARY}", name: L }]\n`)
    await expect(startTestHouse({ port: port(), dir: folder(), file: f, say: () => {} })).rejects.toThrow(/reads/)
  })
})
