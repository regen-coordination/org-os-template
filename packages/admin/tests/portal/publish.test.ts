import { notTextLine } from '@org-os/portals/site'
/** `portal publish`: build, deploy, check the login, print the link. Fakes only: no deploy, no network. */
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { parsePortalConfig } from '../../server/portal/config.ts'
import { checkPaths, publishPortal, wranglerDeploy, type PublishDeps } from '../../server/portal/publish.ts'
import { PORTAL_NOW, makePortalInstance, makeVendor, type PortalInstance } from './fixture.ts'
import { mkdtempSync } from './made.ts'

let vendor: { dir: string; cleanup: () => void }
let instance: PortalInstance | null = null
const temps: string[] = []
beforeAll(() => { vendor = makeVendor() })
afterAll(() => vendor.cleanup())
afterEach(() => { instance?.cleanup(); instance = null; while (temps.length) rmSync(temps.pop()!, { recursive: true, force: true }) })
const tmp = (): string => { const d = mkdtempSync(join(tmpdir(), 'portal-publish-')); temps.push(d); return d }
const fakeApp = (): string => {
  const d = tmp()
  writeFileSync(join(d, 'index.html'), '<html>app</html>')
  mkdirSync(join(d, 'assets'))
  writeFileSync(join(d, 'assets', 'app-1.js'), 'x')
  return d
}
const YAML = (publishes: string) => `centre: organization/home-a
audiences:
${publishes}
publish:
  host: cloudflare-pages
  project: test-portal
  branch: main
  url: https://test-portal.pages.dev
`
const CONFIG = parsePortalConfig(YAML('  members:\n    publish: true'), 'test')
const PASS = 'p'.repeat(24)
const AUTH = `Basic ${Buffer.from(`u:${PASS}`).toString('base64')}`

function deps(over: Partial<PublishDeps> = {}) {
  const lines: string[] = []
  const calls = { deploy: vi.fn(), fetch: vi.fn() }
  const inits: (RequestInit | undefined)[] = []
  const d: PublishDeps = {
    deploy: async (dir, target) => { calls.deploy(dir, target); return { deploymentUrl: 'https://abc123.test-portal.pages.dev' } },
    fetch: (async (url: string, init?: RequestInit & { headers?: Record<string, string> }) => {
      calls.fetch(url)
      inits.push(init)
      const u = new URL(url)
      const authed = init?.headers?.Authorization === AUTH
      const status = !authed ? 401 : u.pathname + u.search === '/' || u.pathname + u.search === '/portal' ? 302 : 200
      return { status } as Response
    }) as unknown as typeof fetch,
    env: {},
    log: l => lines.push(l),
    ...over,
  }
  return { d, lines, calls, inits }
}
const base = (inst: PortalInstance) => ({ repo: inst.dir, config: CONFIG, audience: 'members' as const, appDist: fakeApp(), out: join(tmp(), 'out'), now: PORTAL_NOW })

describe('checkPaths', () => {
  it('lists the members paths and the public paths', () => {
    const m = checkPaths('members', '/assets/app-1.js')
    expect(m.map(c => c.path)).toEqual(['/', '/portal', '/portal?view=members', '/api/portal', '/api/portal/members', '/robots.txt', '/assets/app-1.js'])
    expect(m.find(c => c.path === '/')!.want).toEqual({ without: [401], with: [302] })
    expect(m.find(c => c.path === '/api/portal')!.want).toEqual({ without: [401], with: [200] })
    const p = checkPaths('public', '/assets/app-1.js')
    expect(p.find(c => c.path === '/')!.want).toEqual({ without: [302] })
    expect(p.find(c => c.path === '/api/portal/members')!.want).toEqual({ without: [404] })
  })
})

describe('publishPortal', () => {
  it('a dry run builds and deploys nothing', async () => {
    const inst = (instance = makePortalInstance(vendor.dir))
    const { d, lines, calls } = deps()
    const r = await publishPortal({ ...base(inst), dryRun: true }, d)
    expect(calls.deploy).not.toHaveBeenCalled()
    expect(calls.fetch).not.toHaveBeenCalled()
    expect(lines.join('\n')).toMatch(/dry run: would deploy .* to Cloudflare Pages project test-portal \(branch main\)/)
    expect(r.ok).toBe(true)
    expect(r.checks).toEqual([])
    expect(r.link).toBe('https://test-portal.pages.dev/portal?view=members')
    expect(lines).toContain('dry run: the link would be https://test-portal.pages.dev/portal?view=members')
  })
  it('says how many files the names check did not read, not being text, as the build does (0.4.1, item 4)', async () => {
    const inst = (instance = makePortalInstance(vendor.dir))
    const { d, lines } = deps()
    await publishPortal({ ...base(inst), dryRun: true }, d)
    expect(lines.filter(l => l.includes('not read by the names check')), 'nothing unread, nothing said').toEqual([])
    // a real picture (0.4.8): the share picture is carried cleaned, so bytes that are no picture would not be carried at all
    const be32 = (n: number) => [n >>> 24, (n >> 16) & 255, (n >> 8) & 255, n & 255]
    const chunk = (type: string, body: number[]) => [...be32(body.length), ...Buffer.from(type, 'latin1'), ...body, 0, 0, 0, 0]
    writeFileSync(join(inst.dir, 'share.png'), new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...chunk('IHDR', [...be32(1), ...be32(1), 8, 2, 0, 0, 0]), ...chunk('IDAT', [7]), ...chunk('IEND', [])]))
    const pictured = parsePortalConfig(`${YAML('  members:\n    publish: true')}og_image: share.png\n`, 'test'), more = deps()
    const app = fakeApp(); writeFileSync(join(app, 'index.html'), '<html><head></head><body><div id="root"></div></body></html>')
    await publishPortal({ ...base(inst), config: pictured, appDist: app, dryRun: true }, more.d)
    expect(more.lines).toContain(notTextLine(1))
    // one the cleaner cannot take apart is not carried, and publish says it by its file name
    writeFileSync(join(inst.dir, 'share.png'), new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d, 0xff, 0xfe]))
    const junk = deps(), app2 = fakeApp(); writeFileSync(join(app2, 'index.html'), '<html><head></head><body><div id="root"></div></body></html>')
    await publishPortal({ ...base(inst), config: pictured, appDist: app2, dryRun: true }, junk.d)
    expect(junk.lines.some(l => /^share\.png is not carried: /.test(l))).toBe(true)
  })
  it('says where the built site is, and that it is to be deleted', async () => {
    const inst = (instance = makePortalInstance(vendor.dir))
    for (const dryRun of [true, false]) {
      const { d, lines } = deps({ env: { PORTAL_SHARE_USER: 'u', PORTAL_SHARE_PASS: PASS } })
      const o = { ...base(inst), dryRun }
      await publishPortal(o, d)
      expect(lines, String(dryRun)).toContain(`the built site is at ${o.out} (delete it when done)`)
    }
  })
  it('a publish that names no portal is refused before building', async () => {
    const inst = (instance = makePortalInstance(vendor.dir))
    const { config: _none, ...o } = { ...base(inst), dryRun: true }
    const err = await publishPortal(o, deps().d).then(() => null, e => e as Error)
    expect(err?.message).toMatch(/publish needs a portal/)
    expect(err?.message).not.toContain('portals/.yaml')
    expect(existsSync(o.out)).toBe(false)
  })
  it('a preview is never published: refused before building, and a preview model or site is refused too', async () => {
    const inst = (instance = makePortalInstance(vendor.dir))
    const o = { ...base(inst), audience: 'public' as const, dryRun: true, preview: true }
    await expect(publishPortal(o, deps().d)).rejects.toThrow(/preview/)
    expect(existsSync(o.out)).toBe(false)
    const { assertNotPreview } = await import('../../server/portal/publish.ts')
    expect(() => assertNotPreview({ preview: true })).toThrow(/never published/)
    expect(() => assertNotPreview({})).not.toThrow()
  })
  it('an audience the config does not publish is refused before building', async () => {
    const inst = (instance = makePortalInstance(vendor.dir))
    const o = { ...base(inst), audience: 'public' as const, dryRun: true }
    await expect(publishPortal(o, deps().d)).rejects.toThrow('the test portal does not publish its public view (set audiences.public.publish)')
    expect(existsSync(o.out)).toBe(false)
  })
  it('no publish block is refused', async () => {
    const inst = (instance = makePortalInstance(vendor.dir))
    const config = parsePortalConfig('centre: organization/home-a\naudiences:\n  members:\n    publish: true\n', 'test')
    const o = { ...base(inst), config, dryRun: true }
    await expect(publishPortal(o, deps().d)).rejects.toThrow(/publish:/)
    expect(existsSync(o.out)).toBe(false)
  })
  it('a clean deploy passes its checks', async () => {
    const inst = (instance = makePortalInstance(vendor.dir))
    const { d, lines, calls, inits } = deps({ env: { PORTAL_SHARE_USER: 'u', PORTAL_SHARE_PASS: PASS } })
    const r = await publishPortal({ ...base(inst), dryRun: false }, d)
    expect(r.ok).toBe(true)
    expect(r.checks).toHaveLength(28)
    expect(calls.fetch).toHaveBeenCalledWith('https://abc123.test-portal.pages.dev/assets/app-1.js')
    expect(lines.at(-1)).toBe('published: https://test-portal.pages.dev/portal?view=members')
    // every check is made without following a redirect: a 302 is an answer, never a hop with the login to elsewhere
    expect(inits).toHaveLength(28)
    for (const init of inits) expect(init?.redirect).toBe('manual')
    const all = lines.join('\n')
    expect(all).not.toContain(PASS)
    expect(all).not.toContain('Basic ')
  })
  it('an open path fails the publish', async () => {
    const inst = (instance = makePortalInstance(vendor.dir))
    const { d, lines } = deps({
      env: { PORTAL_SHARE_USER: 'u', PORTAL_SHARE_PASS: PASS },
      fetch: (async (url: string) => ({ status: new URL(url).pathname === '/api/portal/members' ? 200 : 401 })) as unknown as typeof fetch,
    })
    const r = await publishPortal({ ...base(inst), dryRun: false }, d)
    expect(r.ok).toBe(false)
    const all = lines.join('\n')
    expect(all).toContain('/api/portal/members (no login): got 200, want 401')
    expect(all).toContain('deployed, but these checks failed:')
    expect(all).not.toContain('published:')
    // the members' data may be open now: one line per host, saying what to do at once
    const open = (host: string) => `the members' data may be open at ${host} right now: roll back to the last good deployment in the Cloudflare Pages dashboard, or delete the project (the latest deployment of a branch cannot be deleted alone); look at the secrets of the project (SHARE_USER, SHARE_PASS) and set Settings → Runtime → Fail closed before sending it again`
    expect(lines.filter(l => l.startsWith("the members' data may be open"))).toEqual([open('https://abc123.test-portal.pages.dev'), open('https://test-portal.pages.dev')])
  })
  it('a check that fails only with the login does not say the data may be open', async () => {
    const inst = (instance = makePortalInstance(vendor.dir))
    const { d, lines } = deps({
      env: { PORTAL_SHARE_USER: 'u', PORTAL_SHARE_PASS: PASS },
      fetch: (async (_url: string, init?: { headers?: Record<string, string> }) => ({ status: init?.headers?.Authorization ? 500 : 401 })) as unknown as typeof fetch,
    })
    const r = await publishPortal({ ...base(inst), dryRun: false }, d)
    expect(r.ok).toBe(false)
    expect(lines.join('\n')).not.toContain('may be open')
  })
  it('without the login env nothing is sent: an ok with no login check run would be of a lock nobody tried', async () => {
    const inst = (instance = makePortalInstance(vendor.dir))
    const { d, calls } = deps()
    await expect(publishPortal({ ...base(inst), dryRun: false }, d)).rejects.toThrow('PORTAL_SHARE_USER and PORTAL_SHARE_PASS')
    expect(calls.deploy).not.toHaveBeenCalled()
  })
})

describe('wranglerDeploy', () => {
  it('runs pages deploy from the out dir and reads the URL', async () => {
    const run = vi.fn(async () => ({ stdout: '✨ Deployment complete! Take a peek over at https://abc123.test-portal.pages.dev\n' }))
    const r = await wranglerDeploy(run)('/the/out', { host: 'cloudflare-pages', project: 'test-portal', branch: 'main', url: 'https://test-portal.pages.dev' })
    expect(r.deploymentUrl).toBe('https://abc123.test-portal.pages.dev')
    expect(run).toHaveBeenCalledWith('npx', ['wrangler', 'pages', 'deploy', 'site', '--project-name', 'test-portal', '--branch', 'main', '--commit-dirty=true'], { cwd: '/the/out' })
  })
  it('takes only a pages.dev host, never a pages.dev path on another host', async () => {
    const run = async () => ({ stdout: 'see https://other.host/x.pages.dev first\nthen https://abc123.test-portal.pages.dev\n' })
    const r = await wranglerDeploy(run)('/o', { host: 'cloudflare-pages', project: 'test-portal', branch: 'main', url: 'https://test-portal.pages.dev' })
    expect(r.deploymentUrl).toBe('https://abc123.test-portal.pages.dev')
    const only = async () => ({ stdout: 'see https://other.host/x.pages.dev and https://x.pages.dev.evil.example\n' })
    await expect(wranglerDeploy(only)('/o', { host: 'cloudflare-pages', project: 'p', branch: 'main', url: 'https://p.pages.dev' })).rejects.toThrow(/no deployment URL/)
  })
  it('throws when wrangler prints no URL', async () => {
    const run = async () => ({ stdout: 'nothing here' })
    await expect(wranglerDeploy(run)('/o', { host: 'cloudflare-pages', project: 'p', branch: 'main', url: 'https://p.pages.dev' })).rejects.toThrow(/no deployment URL/)
  })
})
