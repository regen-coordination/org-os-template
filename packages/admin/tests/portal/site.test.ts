/** `portal build`: the static site, assembled from a clean model; and the CLI's argument parser. */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { parsePortalConfig } from '../../server/portal/config.ts'
import { SanitiseError } from '../../server/portal/sanitise.ts'
import { assembleSite, buildPortalSite } from '../../server/portal/site.ts'
import { configFor, parsePortalArgs } from '../../scripts/portal.ts'
import { HANDLES, PORTAL_NOW, makePortalInstance, makeVendor, type PortalInstance } from './fixture.ts'

let vendor: { dir: string; cleanup: () => void }
let instance: PortalInstance | null = null
const temps: string[] = []
beforeAll(() => { vendor = makeVendor() })
afterAll(() => vendor.cleanup())
afterEach(() => { instance?.cleanup(); instance = null; while (temps.length) rmSync(temps.pop()!, { recursive: true, force: true }) })
const tmp = (): string => { const d = mkdtempSync(join(tmpdir(), 'portal-site-')); temps.push(d); return d }
const fakeApp = (index = true): string => {
  const d = tmp()
  if (index) writeFileSync(join(d, 'index.html'), '<html>app</html>')
  mkdirSync(join(d, 'assets'))
  writeFileSync(join(d, 'assets', 'app-1.js'), 'x')
  return d
}
const CONFIG = parsePortalConfig('centre: organization/home-a\n', 'test')

describe('assembleSite', () => {
  it('assembles the site', () => {
    const out = join(tmp(), 'site')
    const files = assembleSite({ json: '{"a":1}', audience: 'members', appDist: fakeApp(), out, realm: 'R' })
    expect(files).toEqual(['functions/_middleware.js', 'site/_headers', 'site/api/portal.json', 'site/assets/app-1.js', 'site/portal.html', 'site/robots.txt'])
    expect(readFileSync(join(out, 'site', 'robots.txt'), 'utf8')).toBe('User-agent: *\nDisallow: /\n')
    expect(readFileSync(join(out, 'site', 'portal.html'), 'utf8')).toBe('<html>app</html>')
    expect(readFileSync(join(out, 'site', 'api/portal.json'), 'utf8')).toBe('{"a":1}')
    expect(readFileSync(join(out, 'site', '_headers'), 'utf8')).toContain('X-Robots-Tag: noindex, nofollow')
  })
  it('a public site allows robots and sends only the referrer policy', () => {
    const out = join(tmp(), 'site')
    assembleSite({ json: '{}', audience: 'public', appDist: fakeApp(), out, realm: 'R' })
    expect(readFileSync(join(out, 'site', 'robots.txt'), 'utf8')).toBe('User-agent: *\nAllow: /\n')
    expect(readFileSync(join(out, 'site', '_headers'), 'utf8')).toBe('/*\n  Referrer-Policy: no-referrer\n')
  })
  it('refuses without a built app', () => {
    expect(() => assembleSite({ json: '{}', audience: 'members', appDist: fakeApp(false), out: join(tmp(), 's'), realm: 'R' })).toThrow(/npm run build/)
  })
  it('refuses a non-empty out dir', () => {
    const out = tmp()
    writeFileSync(join(out, 'keep.txt'), 'k')
    expect(() => assembleSite({ json: '{}', audience: 'members', appDist: fakeApp(), out, realm: 'R' })).toThrow(/not empty/)
    expect(readdirSync(out)).toEqual(['keep.txt'])
  })
})

describe('buildPortalSite', () => {
  it('builds the fixture instance\'s members site', async () => {
    const inst = (instance = makePortalInstance(vendor.dir))
    const out = join(tmp(), 'site')
    const r = await buildPortalSite({ repo: inst.dir, config: CONFIG, audience: 'members', appDist: fakeApp(), out, now: PORTAL_NOW })
    expect(r.files).toContain('site/api/portal.json')
    const text = readFileSync(join(out, 'site', 'api/portal.json'), 'utf8')
    expect(JSON.parse(text).view).toBe('members')
    for (const h of HANDLES) expect(text).not.toContain(h)
    expect(readFileSync(join(out, 'functions/_middleware.js'), 'utf8')).toContain('portal (members preview)')
  })
  it('refuses a leak and writes nothing', async () => {
    const inst = (instance = makePortalInstance(vendor.dir))
    const file = join(inst.dir, 'data', 'kb', 'project.yaml')
    writeFileSync(file, readFileSync(file, 'utf8').replace('    line: The alpha project.', '    line: led by h-q7'))
    const out = join(tmp(), 'site')
    const err = await buildPortalSite({ repo: inst.dir, config: CONFIG, audience: 'members', appDist: fakeApp(), out, now: PORTAL_NOW }).then(() => null, e => e)
    expect(err).toBeInstanceOf(SanitiseError)
    expect(String(err.message)).not.toContain('h-q7')
    expect(!existsSync(out) || readdirSync(out).length === 0).toBe(true)
  })
})

describe('the people file', () => {
  it('one kms.yaml names but that is missing refuses the build and writes nothing', async () => {
    const inst = (instance = makePortalInstance(vendor.dir))
    rmSync(join(inst.dir, 'data', 'private', 'people.yaml'))
    const out = join(tmp(), 'site')
    await expect(buildPortalSite({ repo: inst.dir, config: CONFIG, audience: 'members', appDist: fakeApp(), out, now: PORTAL_NOW }))
      .rejects.toThrow('the people file named in kms.yaml (portal.people) is missing: the handle check cannot run')
    expect(!existsSync(out) || readdirSync(out).length === 0).toBe(true)
  })
  it('the builder and the check read the one file kms.yaml names', async () => {
    const { peoplePath, peoplePathOf } = await import('../../server/portal/people.ts')
    const inst = (instance = makePortalInstance(vendor.dir))
    expect(peoplePath(inst.dir)).toBe('data/private/people.yaml')
    expect(peoplePathOf({ portal: { people: ' data/private/people.yaml ' } })).toBe('data/private/people.yaml')
    expect(peoplePathOf({ portal: { people: '' } })).toBeUndefined()
    expect(peoplePathOf({})).toBeUndefined()
    expect(peoplePath(tmp())).toBeUndefined()
  })
})

describe('configFor', () => {
  it('reads --config, named by --name or the file', () => {
    const d = tmp()
    writeFileSync(join(d, 'rkc.yaml'), 'centre: organization/home-a\n')
    const a = parsePortalArgs(['build', '--repo', '/x', '--config', join(d, 'rkc.yaml')])
    expect(configFor(a)?.name).toBe('rkc')
    expect(configFor({ ...a, name: 'other' })?.name).toBe('other')
    expect(configFor({ ...a, config: undefined })).toBeUndefined()
    writeFileSync(join(d, 'bad.yaml'), 'centre: nope\n')
    expect(() => configFor({ ...a, config: join(d, 'bad.yaml') })).toThrow(/centre/)
  })
  it('labels the config by the path as given', () => {
    const d = tmp()
    writeFileSync(join(d, 'rkc.yaml'), 'centre: organization/home-a\n')
    expect(configFor({ config: join(d, 'rkc.yaml') })?.file).toBe(join(d, 'rkc.yaml'))
  })
})

describe('parsePortalArgs', () => {
  it('reads a command, a name and flags', () => {
    expect(parsePortalArgs(['build', 'rkc', '--audience', 'public', '--repo', '/x'])).toEqual({ command: 'build', name: 'rkc', audience: 'public', repo: '/x', dryRun: false })
    expect(parsePortalArgs(['publish', 'rkc', '--dry-run', '--repo', '/x']).dryRun).toBe(true)
    expect(parsePortalArgs(['build', '--repo', '/x']).audience).toBe('members')
  })
  it('refuses an unknown command, flag or audience', () => {
    expect(() => parsePortalArgs(['deploy'])).toThrow(/usage/i)
    expect(() => parsePortalArgs(['build', '--wat'])).toThrow(/usage/i)
    expect(() => parsePortalArgs(['build', '--audience', 'everyone'])).toThrow(/usage/i)
  })
  it('refuses a publish that names no portal, with the usage line', () => {
    const err = (() => { try { parsePortalArgs(['publish', '--dry-run', '--repo', '/x']); return null } catch (e) { return e as Error } })()
    expect(err?.message).toMatch(/^publish needs a portal name or --config <file>\nusage: portal/)
    expect(err?.message).not.toContain('portals/.yaml')
    expect(parsePortalArgs(['publish', '--config', 'p.yaml', '--repo', '/x']).config).toBe('p.yaml')
    expect(parsePortalArgs(['build', '--repo', '/x']).name).toBeUndefined()
  })
})
