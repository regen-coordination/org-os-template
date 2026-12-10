/** The generated Pages middleware, run as the Workers runtime would: imported from the text `middlewareSource` makes. */
import { describe, expect, it } from 'vitest'
import { middlewareSource } from '../../server/portal/middleware.ts'
import type { Audience } from '../../server/portal/config.ts'

let n = 0
const REALM = 'Test "Commons" portal (members preview)'
async function load(audience: Audience, realmOf = REALM) {
  // a data: URL, so the text is run as written, outside the test runner's module graph
  const data = (t: string) => `data:text/javascript;base64,${Buffer.from(t).toString('base64')}`
  const beside = data(`export const PAGE = 'page'\nexport const MODEL = '{"ok":1}'`)
  const url = `${data(middlewareSource({ audience, realm: realmOf }).replace("'../members.mjs'", `'${beside}'`))}#${n++}`
  return (await import(/* @vite-ignore */ url)).onRequest as (c: any) => Promise<Response>
}
const basic = (u: string, p: string) => `Basic ${btoa(`${u}:${p}`)}`
const GOOD = 'a-long-enough-pass-1234'
const call = async (audience: Audience, path: string, o: { realm?: string; method?: string; auth?: string | null; env?: Record<string, string> } = {}) => {
  const onRequest = await load(audience, o.realm)
  const headers: Record<string, string> = {}
  if (o.auth) headers.authorization = o.auth
  const env = {
    ...(o.env ?? { SHARE_USER: 'crew', SHARE_PASS: GOOD }),
    ASSETS: { fetch: async () => new Response('{"ok":1}') },
  }
  return onRequest({ request: new Request(`https://x.example${path}`, { method: o.method ?? 'GET', headers }), env, next: async () => new Response('page') })
}
const login = basic('crew', GOOD)

describe('members middleware', () => {
  it('asks for a login, with the realm, when there is none', async () => {
    const r = await call('members', '/portal?view=members')
    expect(r.status).toBe(401)
    expect(r.headers.get('www-authenticate')).toBe(`Basic realm=${JSON.stringify(REALM)}, charset="UTF-8"`)
    expect(r.headers.get('cache-control')).toBe('no-store')
  })
  it('makes a realm with non-Latin characters header-safe', async () => {
    const r = await call('members', '/portal', { realm: 'Ré—gen 社区 "x" \\' })
    expect(r.status).toBe(401)
    const h = r.headers.get('www-authenticate')!
    expect(h).toContain('Basic realm="')
    expect([...h].every(c => c.charCodeAt(0) <= 0xff)).toBe(true)
    expect(h).toContain('x')
  })
  it('refuses a wrong password, a short one and missing secrets', async () => {
    expect((await call('members', '/api/portal/members', { auth: basic('crew', 'nope-nope-nope-nope') })).status).toBe(401)
    expect((await call('members', '/api/portal/members', { auth: basic('crew', 'x'.repeat(15)), env: { SHARE_USER: 'crew', SHARE_PASS: 'x'.repeat(15) } })).status).toBe(401)
    expect((await call('members', '/api/portal/members', { auth: login, env: {} })).status).toBe(401)
    expect((await call('members', '/api/portal/members', { auth: login, env: { SHARE_USER: 'crew' } })).status).toBe(401)
    expect((await call('members', '/api/portal/members', { auth: 'Basic !!!' })).status).toBe(401)
  })
  it('serves the model, redirects, and passes the page through on a good login', async () => {
    const api = await call('members', '/api/portal/members', { auth: login })
    expect(api.status).toBe(200)
    expect(api.headers.get('content-type')).toContain('application/json')
    expect(await api.json()).toEqual({ ok: 1 })
    expect((await call('members', '/api/portal', { auth: login })).status).toBe(200)
    const root = await call('members', '/', { auth: login })
    expect([root.status, root.headers.get('location')]).toEqual([302, '/portal?view=members'])
    const bare = await call('members', '/portal', { auth: login })
    expect([bare.status, bare.headers.get('location')]).toEqual([302, '/portal?view=members'])
    const page = await call('members', '/portal?view=members', { auth: login })
    expect(await page.text()).toBe('page')
    expect(page.headers.get('x-robots-tag')).toBe('noindex, nofollow')
    expect(page.headers.get('referrer-policy')).toBe('no-referrer')
    expect(page.headers.get('cache-control')).toBe('no-store')
  })
  it('answers only GET and HEAD', async () => {
    expect((await call('members', '/portal', { auth: login, method: 'POST' })).status).toBe(405)
    expect((await call('members', '/portal', { method: 'POST' })).status).toBe(401)
  })
})

describe('public middleware', () => {
  it('needs no login and serves the model', async () => {
    const r = await call('public', '/api/portal', { env: {} })
    expect(r.status).toBe(200)
    expect(await r.json()).toEqual({ ok: 1 })
    expect(r.headers.get('referrer-policy')).toBe('no-referrer')
    expect(r.headers.get('x-robots-tag')).toBeNull()
  })
  it('has no members endpoint', async () => {
    expect((await call('public', '/api/portal/members')).status).toBe(404)
  })
  it('redirects / to the page and answers only GET and HEAD', async () => {
    const r = await call('public', '/')
    expect([r.status, r.headers.get('location')]).toEqual([302, '/portal'])
    expect((await call('public', '/portal', { method: 'DELETE' })).status).toBe(405)
    expect(await (await call('public', '/portal')).text()).toBe('page')
  })
})
