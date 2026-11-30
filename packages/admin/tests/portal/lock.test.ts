/** What stands between a stranger and a members' view. Cloudflare's Functions can be skipped (a free plan's day used up, "fail
 *  open"), so nothing private may be in the folder of static files; and nothing is sent whose lock has not been tried here. */
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { parsePortalConfig } from '../../server/portal/config.ts'
import { publishPortal, tryLock, type PublishDeps } from '../../server/portal/publish.ts'
import { builtSite, buildPortalSite } from '../../server/portal/site.ts'
import { PORTAL_NOW, makePortalInstance, makeVendor, type PortalInstance } from './fixture.ts'
import { mkdtempSync } from './made.ts'

let vendor: { dir: string; cleanup: () => void }, instance: PortalInstance | null = null
const temps: string[] = []
beforeAll(() => { vendor = makeVendor() }); afterAll(() => vendor.cleanup()); afterEach(() => { instance?.cleanup(); instance = null; while (temps.length) rmSync(temps.pop()!, { recursive: true, force: true }) })
const tmp = () => { const d = mkdtempSync(join(tmpdir(), 'portal-lock-')); temps.push(d); return d }
const app = () => { const d = tmp(); writeFileSync(join(d, 'index.html'), '<!doctype html><html><head><title>x</title></head><body><div id="root"></div></body></html>'); mkdirSync(join(d, 'assets')); writeFileSync(join(d, 'assets', 'app-1.js'), 'x'); return d }
const files = (dir: string, rel = ''): string[] => readdirSync(join(dir, rel)).flatMap(n => { const p = rel ? `${rel}/${n}` : n; return statSync(join(dir, p)).isDirectory() ? files(dir, p) : [p] })
const build = async (audience: 'members' | 'public') => { const inst = (instance ??= makePortalInstance(vendor.dir)), out = join(tmp(), 'o'); await buildPortalSite({ repo: inst.dir, audience, appDist: app(), out, now: PORTAL_NOW }); return out }
const WALL = 'portal: 2\nstarter: group\ntheme: plain\ncopy: { title: Wall of ours, headline: A headline only members read. }\naudience: members\nboards:\n  - kind: links\n    source: { list: [{ title: A link only members read }] }\n'
const wall = async () => { const r = tmp(), out = join(tmp(), 'o'); mkdirSync(join(r, 'portals')); writeFileSync(join(r, 'portals', 'w.yaml'), WALL); await buildPortalSite({ repo: r, name: 'w', audience: 'members', appDist: app(), out, fetch: (() => { throw new Error('no fetch') }) as never }); return out }
/** Every string of a model that says something: what must not be lying about. */
const words = (m: unknown): string[] => (typeof m === 'string' ? (m.length > 11 && !m.startsWith('/') && !/^\d{4}-/.test(m) ? [m] : []) : m !== null && typeof m === 'object' ? Object.values(m).flatMap(words) : [])
const spellings = (s: string) => [s, JSON.stringify(s).slice(1, -1), s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#x27;'), encodeURIComponent(s), Buffer.from(s).toString('base64')]
const USER = 'crew', PASS = 'a-long-enough-pass-1234', basic = (u: string, p: string) => `Basic ${btoa(`${u}:${p}`)}`
/** The Function's text as a module of its own, run as written and outside the runner's module graph, what it imports put in beside it. */
const asText = (out: string) => {
  const data = (t: string) => `data:text/javascript;base64,${Buffer.from(t).toString('base64')}`, beside = join(out, 'members.mjs')
  const src = readFileSync(join(out, 'functions', '_middleware.js'), 'utf8')
  return `${data(existsSync(beside) ? src.replace("'../members.mjs'", `'${data(readFileSync(beside, 'utf8'))}'`) : src)}#${Math.random()}`
}
/** The generated Function as it is written, with the files it imports beside it, and static files that answer everything. */
async function guard(out: string, o: { auth?: string; path: string; env?: object; method?: string }) {
  const asked: string[] = [], { onRequest } = await import(/* @vite-ignore */ asText(out))
  const statics = (u: string) => { const p = new URL(u).pathname, f = [p, `${p}.html`, `${p}.json`].map(x => join(out, 'site', x)).find(x => existsSync(x) && statSync(x).isFile()); asked.push(p); return new Response(f ? readFileSync(f, 'utf8') : 'nothing there', { status: f ? 200 : 404 }) }
  const r: Response = await onRequest({ request: new Request(`https://x.example${o.path}`, { method: o.method ?? 'GET', headers: o.auth ? { authorization: o.auth } : {} }), env: { ...(o.env ?? { SHARE_USER: USER, SHARE_PASS: PASS }), ASSETS: { fetch: async (u: unknown) => statics(String(u)) } }, next: async () => statics(`https://x.example${o.path}`) })
  return { status: r.status, text: await r.text(), headers: r.headers, asked }
}
const IN = basic(USER, PASS), BUILDS: [string, () => Promise<string>][] = [['the first shape', () => build('members')], ['a wall', wall]]

describe.each(BUILDS)('a members’ build of %s: nothing private lies in the static folder', (_n, make) => {
  it('no file that is sent as it is holds a word of the model or of the page', async () => {
    const out = await make(), model = JSON.parse((await guard(out, { path: '/api/portal/members', auth: IN })).text) as unknown, w = [...new Set(words(model))]; expect(w.length).toBeGreaterThan(1)
    for (const f of files(join(out, 'site'))) { const t = readFileSync(join(out, 'site', f), 'utf8'); for (const x of w) for (const s of spellings(x)) expect(t.includes(s), `${f} holds "${x.slice(0, 24)}"`).toBe(false) }
  })
  it('neither the page nor the model is there under any name', async () => { const out = await make(); expect(files(join(out, 'site')).filter(f => /portal|model|members/i.test(f))).toEqual([]) })
  it('with the Function skipped, a stranger finds none of it at any address', async () => { const out = await make(); for (const p of ['/', '/portal', '/portal.html', '/portal?view=members', '/api/portal', '/api/portal.json', '/api/portal/members', '/members.mjs', '/functions/_middleware.js', '/../members.mjs']) { const f = join(out, 'site', new URL(p, 'https://x.example').pathname); expect(['', '.html', '.json'].some(e => existsSync(f + e) && statSync(f + e).isFile()), p).toBe(false) } })
  it('what is not in the static folder is not uploaded: only site and functions are, and the module is the one the Function imports', async () => { const out = await make(); const src = readFileSync(join(out, 'functions', '_middleware.js'), 'utf8'); expect(src).toMatch(/^import .* from '\.\.\/members\.mjs'/m); expect(existsSync(join(out, 'members.mjs'))).toBe(true); expect(readdirSync(join(out, 'functions'))).toEqual(['_middleware.js']) })
  it.each(['/portal?view=members', '/api/portal', '/api/portal/members'])('%s: the right login is served from the module, the static files are not asked', async path => { const r = await guard(await make(), { path, auth: IN }); expect(r.status).toBe(200); expect(r.asked).toEqual([]); expect(r.headers.get('cache-control')).toBe('no-store'); expect(r.headers.get('x-robots-tag')).toBe('noindex, nofollow') })
  it.each([['no login', undefined], ['a wrong password', basic(USER, 'nope-nope-nope-nope')], ['a wrong user', basic('other', PASS)], ['half a header', 'Basic !!!']])('%s: 401 at every address, and not a word of it', async (_w, auth) => { const out = await make(); for (const path of ['/', '/portal', '/portal?view=members', '/api/portal', '/api/portal.json', '/api/portal/members', '/members.mjs', '/assets/app-1.js', '/robots.txt', '/x']) { const r = await guard(out, { path, ...(auth ? { auth } : {}) }); expect(r.status, path).toBe(401); expect(r.text).toBe('Sign in to see this portal.') } })
  it.each([['no secrets', {}], ['no password', { SHARE_USER: USER }], ['a short one', { SHARE_USER: USER, SHARE_PASS: 'x'.repeat(15) }]])('%s on the host: closed to everyone', async (_w, env) => { const out = await make(); for (const path of ['/portal?view=members', '/api/portal/members']) expect((await guard(out, { path, env, auth: IN })).status).toBe(401) })
  it('a page or a model with a quote, a backtick, a script’s end or a line separator is served as it was', async () => { const out = await make(), t = (await guard(out, { path: '/api/portal/members', auth: IN })).text; expect(() => JSON.parse(t)).not.toThrow(); expect((await guard(out, { path: '/portal?view=members', auth: IN })).text).toMatch(/^<!doctype html>/i) })
})
describe('a public build', () => {
  it('is as it was: page and model are static files, and no module', async () => { const out = await build('public'); expect(files(join(out, 'site'))).toEqual(expect.arrayContaining(['portal.html', 'api/portal.json'])); expect(existsSync(join(out, 'members.mjs'))).toBe(false); expect(readFileSync(join(out, 'functions', '_middleware.js'), 'utf8')).not.toContain('import ') })
})

const YAML = (a: string) => `centre: organization/home-a\naudiences:\n  ${a}:\n    publish: true\npublish:\n  host: cloudflare-pages\n  project: test-portal\n  branch: main\n  url: https://test-portal.pages.dev\n`
function publish(o: { audience?: 'members' | 'public'; env?: Record<string, string>; fetch?: unknown; dryRun?: boolean } = {}) {
  const inst = (instance ??= makePortalInstance(vendor.dir)), audience = o.audience ?? 'members', lines: string[] = [], deploy = vi.fn(async () => ({ deploymentUrl: 'https://abc123.test-portal.pages.dev' }))
  const answer = (async (url: string, init?: { headers?: Record<string, string> }) => { const u = new URL(url), p = u.pathname + u.search; if (audience === 'public') return { status: p === '/' ? 302 : p === '/api/portal/members' ? 404 : 200 }; return { status: init?.headers?.Authorization !== IN ? 401 : p === '/' || p === '/portal' ? 302 : 200 } }) as unknown as typeof fetch
  const d: PublishDeps = { deploy, fetch: (o.fetch ?? answer) as typeof fetch, env: o.env ?? { PORTAL_SHARE_USER: USER, PORTAL_SHARE_PASS: PASS }, log: l => { lines.push(l) } }
  return { run: () => publishPortal({ repo: inst.dir, config: parsePortalConfig(YAML(audience), 'test'), audience, dryRun: o.dryRun ?? false, appDist: app(), out: join(tmp(), 'o'), now: PORTAL_NOW }, d), lines, deploy }
}
describe('publishing a members’ view', () => {
  it.each([['no user and no password', {}], ['no password', { PORTAL_SHARE_USER: USER }], ['no user', { PORTAL_SHARE_PASS: PASS }], ['an empty one', { PORTAL_SHARE_USER: USER, PORTAL_SHARE_PASS: '' }], ['a short one', { PORTAL_SHARE_USER: USER, PORTAL_SHARE_PASS: 'x'.repeat(15) }]])('%s: refused before anything is sent, in a sentence without them', async (_n, env) => { const p = publish({ env }); await expect(p.run()).rejects.toThrow('PORTAL_SHARE_USER and PORTAL_SHARE_PASS'); expect(p.deploy).not.toHaveBeenCalled(); expect(p.lines.join('\n')).not.toMatch(/published|ok: true|xxxx/) })
  it('a dry run needs neither, and sends nothing', async () => { const p = publish({ env: {}, dryRun: true }); expect((await p.run()).ok).toBe(true); expect(p.deploy).not.toHaveBeenCalled() })
  it('is sent when the lock holds here, and is ok when it holds there', async () => { const p = publish(); expect((await p.run()).ok).toBe(true); expect(p.deploy).toHaveBeenCalledTimes(1) })
  it('is not sent, and not ok, when the lock does not hold here: a private line in the group’s own stylesheet, which anyone can read', async () => {
    const inst = (instance ??= makePortalInstance(vendor.dir)); mkdirSync(join(inst.dir, 'house'), { recursive: true }); writeFileSync(join(inst.dir, 'house', 'skin.css'), '/* The alpha project. */ :root { --ink: #111 }')
    for (const o of [{}, { env: {}, dryRun: true }]) { const p = publish(o); await expect(p.run()).rejects.toThrow('the lock'); expect(p.deploy).not.toHaveBeenCalled() }
  })
  it('is never ok where the check with the login did not answer', async () => { for (const bad of [async (_u: string, i?: { headers?: object }) => { if (i?.headers) throw new Error('offline'); return { status: 401 } }, async () => ({ status: 401 })]) { const p = publish({ fetch: bad }); const r = await p.run(); expect(r.ok).toBe(false); expect(r.checks.some(c => c.login)).toBe(true); expect(p.lines.join('\n')).not.toContain('published:') } })
  it('an address that is open after it is sent: not ok, said at once, and no promise that it can be deleted', async () => { const p = publish({ fetch: async () => ({ status: 200 }) }); expect((await p.run()).ok).toBe(false); const t = p.lines.join('\n'); expect(t).toContain('may be open'); expect(t).not.toMatch(/Deployments → … → Delete/); expect(t).toMatch(/secrets? of the project|Fail closed|roll back/i) })
})
describe('the lock, tried here before anything is sent', () => {
  it('holds on a build as it is made', async () => { await expect(tryLock(await build('members'))).resolves.toBeUndefined() })
  const broken: [string, (out: string) => void][] = [
    ['a lock that is always open', out => writeFileSync(join(out, 'functions', '_middleware.js'), 'export const onRequest = async () => new Response("all of it")')],
    ['one that lets one path through', out => { const f = join(out, 'functions', '_middleware.js'); writeFileSync(f, readFileSync(f, 'utf8').replace('if (MEMBERS && !(await loggedIn', "if (new URL(request.url).pathname !== '/api/portal' && MEMBERS && !(await loggedIn")) }],
    ['one that takes any password', out => { const f = join(out, 'functions', '_middleware.js'); writeFileSync(f, readFileSync(f, 'utf8').replace('return okUser && okPass', 'return okUser')) }],
    ['one that refuses everyone', out => writeFileSync(join(out, 'functions', '_middleware.js'), 'export const onRequest = async () => new Response("no", { status: 401 })')],
    ['one that does not run', out => writeFileSync(join(out, 'functions', '_middleware.js'), 'export const onRequest = (')], ['none at all', out => rmSync(join(out, 'functions'), { recursive: true })],
    ['a private word left in a static file', out => writeFileSync(join(out, 'site', 'left.txt'), readFileSync(join(out, 'members.mjs'), 'utf8'))], ['the page put back', out => writeFileSync(join(out, 'site', 'portal.html'), '<p>x</p>')],
    ['a second Function beside it', out => writeFileSync(join(out, 'functions', 'all.js'), 'export const onRequest = async () => new Response("all of it")')], ['routes that skip it', out => writeFileSync(join(out, 'site', '_routes.json'), '{"version":1,"include":["/x"],"exclude":["/*"]}')],
    ['redirects that skip it', out => writeFileSync(join(out, 'site', '_redirects'), '/* /x.txt 200')], ['an empty folder where the model was', out => mkdirSync(join(out, 'site', 'api'))],
    ['a private word in a page, as a page writes it', out => { const m = join(out, 'members.mjs'), word = "A grove's own words & seeds"; writeFileSync(m, readFileSync(m, 'utf8').replace(/^export const MODEL = .*$/m, () => `export const MODEL = ${JSON.stringify(JSON.stringify({ x: word }))}`)); writeFileSync(join(out, 'site', 'left.html'), '<p>A grove&#x27;s own words &amp; seeds</p>') }],
    ['one whose refusal says it all', out => writeFileSync(join(out, 'functions', '_middleware.js'), `import { PAGE, MODEL } from '../members.mjs'\nexport const onRequest = async ({ request, env }) => { const ok = env.SHARE_PASS && env.SHARE_PASS.length >= 16 && request.headers.get('Authorization') === 'Basic ' + btoa(env.SHARE_USER + ':' + env.SHARE_PASS); const m = new URL(request.url).pathname !== '/portal'; return new Response(m ? MODEL : PAGE, { status: ok ? 200 : 401 }) }`)],
    ['one that gives a member another page', out => { const f = join(out, 'functions', '_middleware.js'); writeFileSync(f, readFileSync(f, 'utf8').replace('return reply(PAGE,', "return reply('another page',")) }],
    ['a worker in its place', out => writeFileSync(join(out, 'site', '_worker.js'), 'export default {}')],
  ]
  it('the app’s own file is nobody’s only while it is the app’s: the same name with a private word in it is refused', async () => {
    const out = await build('members'), dist = app(), word = words(JSON.parse(builtSite(out).model)).find(w => /^[\w .,]+$/.test(w) && w !== 'Test Commons')!; expect(word).toBeTruthy()
    writeFileSync(join(dist, 'assets', 'app-1.js'), word); writeFileSync(join(out, 'site', 'assets', 'app-1.js'), word); await expect(tryLock(out, dist)).resolves.toBeUndefined()
    writeFileSync(join(dist, 'assets', 'app-1.js'), 'x'); await expect(tryLock(out, dist)).rejects.toThrow('the lock')
  })
  it('what it found is never repeated', async () => { const out = await build('members'), w = words(JSON.parse(builtSite(out).model)); writeFileSync(join(out, 'site', 'left.txt'), w.join('\n')); const e = await tryLock(out).catch(x => x as Error); for (const x of w) expect(String(e)).not.toContain(x) })
  it.each(broken)('%s: refused', async (_n, spoil) => { const out = await build('members'); spoil(out); await expect(tryLock(out)).rejects.toThrow('the lock') })
})
