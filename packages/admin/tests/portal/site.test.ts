/** `portal build`: the static site, assembled from a clean model; and the CLI's argument parser. */
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { parsePortalConfig } from '../../server/portal/config.ts'
import { buildPortalModel } from '../../server/portal/build.ts'
import { peoplePath, readPeople } from '../../server/portal/people.ts'
import { SanitiseError, sanitise } from '../../server/portal/sanitise.ts'
import { assembleSite, builtSite, buildPortalSite, writeHead } from '../../server/portal/site.ts'
import { configFor, parsePortalArgs } from '../../scripts/portal.ts'
import { HANDLES, PORTAL_NOW, RC_PEOPLE_WORDS, RC_PORTAL, makePortalInstance, makeRcInstance, makeVendor, type PortalInstance } from './fixture.ts'
import { mkdtempSync } from './made.ts'

let vendor: { dir: string; cleanup: () => void }
let instance: PortalInstance | null = null
const temps: string[] = []
beforeAll(() => { vendor = makeVendor() })
afterAll(() => vendor.cleanup())
afterEach(() => { instance?.cleanup(); instance = null; while (temps.length) rmSync(temps.pop()!, { recursive: true, force: true }) })
const tmp = (): string => { const d = mkdtempSync(join(tmpdir(), 'portal-site-')); temps.push(d); return d }
const APP_PAGE = '<html>app<div id="root"></div></html>'
const fakeApp = (index = true): string => {
  const d = tmp()
  if (index) writeFileSync(join(d, 'index.html'), APP_PAGE)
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
    expect(readFileSync(join(out, 'site', 'portal.html'), 'utf8')).toBe(APP_PAGE)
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
    // what only members may read is in the module their Function imports, and in no static file
    expect(r.files).toEqual(['functions/_middleware.js', 'members.mjs', 'site/_headers', 'site/assets/app-1.js', 'site/robots.txt'])
    const text = builtSite(out).model
    expect(JSON.parse(text).view).toBe('members')
    for (const h of HANDLES) expect(text).not.toContain(h)
    expect(readFileSync(join(out, 'functions/_middleware.js'), 'utf8')).toContain('portal (members preview)')
  })
  it('hands back the line-length warnings by the config\'s limit, and writes none of them into the site', async () => {
    const inst = (instance = makePortalInstance(vendor.dir))
    const file = join(inst.dir, 'data', 'kb', 'project.yaml')
    writeFileSync(file, readFileSync(file, 'utf8').replace('    line: The alpha project.', `    line: ${'a'.repeat(170)}`))
    const out = join(tmp(), 'site')
    const r = await buildPortalSite({ repo: inst.dir, config: CONFIG, audience: 'members', appDist: fakeApp(), out, now: PORTAL_NOW })
    expect(r.warnings).toEqual(['project/alpha: line is 170 characters (over 160)'])
    expect(readFileSync(join(out, 'members.mjs'), 'utf8')).not.toContain('characters (over')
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
    expect(parsePortalArgs(['build', 'rkc', '--audience', 'public', '--repo', '/x'])).toEqual({ command: 'build', name: 'rkc', audience: 'public', preview: false, static: false, repo: '/x', dryRun: false })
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

describe('buildPortalSite: a people-free portal refuses a person\'s name', () => {
  const plant = (dir: string) => {
    const f = join(dir, 'data', 'kb', 'project.yaml')
    writeFileSync(f, readFileSync(f, 'utf8').replace('The first project, a tool built here.', 'Built by Ana Example, with a yes.'))
  }
  const asNone = () => parsePortalConfig(RC_PORTAL, 'rc')

  it('a config object with people none: the planted name is refused by path and nothing is written', async () => {
    const inst = (instance = makeRcInstance(vendor.dir))
    plant(inst.dir)
    const out = join(tmp(), 'site')
    const err = await buildPortalSite({ repo: inst.dir, config: asNone(), audience: 'public', appDist: fakeApp(), out, now: PORTAL_NOW }).then(() => null, e => e as Error)
    expect(err).toBeInstanceOf(SanitiseError)
    expect(err!.message).toMatch(/a person's name in projects\[\d+\]\./)
    expect(err!.message).not.toMatch(/Ana|Example/)
    expect(existsSync(out)).toBe(false)
  })

  it('the same through the named portal (the re-read path)', async () => {
    const inst = (instance = makeRcInstance(vendor.dir))
    plant(inst.dir)
    const out = join(tmp(), 'site')
    const err = await buildPortalSite({ repo: inst.dir, name: 'rc', audience: 'public', appDist: fakeApp(), out, now: PORTAL_NOW }).then(() => null, e => e as Error)
    expect(err).toBeInstanceOf(SanitiseError)
    expect(existsSync(out)).toBe(false)
  })

  it('an unplanted people-free portal builds', async () => {
    const inst = (instance = makeRcInstance(vendor.dir))
    const r = await buildPortalSite({ repo: inst.dir, name: 'rc', audience: 'public', appDist: fakeApp(), out: join(tmp(), 'site'), now: PORTAL_NOW })
    expect(r.files).toContain('site/api/portal.json')
  })

  it('fails closed: a people-free model whose config does not resolve to people none writes nothing', async () => {
    const inst = (instance = makeRcInstance(vendor.dir))
    // a config that says people none to the builder (its one read, build.ts) and nothing once the check reads it
    const cfg = asNone()
    let reads = 0
    const wrapped = { ...cfg, settings: new Proxy(cfg.settings, { get: (t, k, r) => (k === 'people' && ++reads > 1 ? undefined : Reflect.get(t, k, r)) }) } as typeof cfg
    const out = join(tmp(), 'site')
    await expect(buildPortalSite({ repo: inst.dir, config: wrapped, audience: 'public', appDist: fakeApp(), out, now: PORTAL_NOW })).rejects.toThrow(/name check cannot run/)
    expect(existsSync(out)).toBe(false)
  })
})

describe('the public preview', () => {
  const NOT_PUBLIC = '/*\n  Cache-Control: no-store\n  X-Robots-Tag: noindex, nofollow\n  Referrer-Policy: no-referrer\n'
  it('assembleSite: a preview has the members\' headers and robots, and the public middleware', () => {
    const out = join(tmp(), 'site')
    assembleSite({ json: '{}', audience: 'public', preview: true, appDist: fakeApp(), out, realm: 'R' })
    expect(readFileSync(join(out, 'site', '_headers'), 'utf8')).toBe(NOT_PUBLIC)
    expect(readFileSync(join(out, 'site', 'robots.txt'), 'utf8')).toBe('User-agent: *\nDisallow: /\n')
    expect(readFileSync(join(out, 'functions/_middleware.js'), 'utf8')).toContain('const MEMBERS = false')
  })
  it('a preview\'s page says noindex, nofollow in its own head, for a static server that ignores _headers (M6)', () => {
    const page = '<!doctype html><html><head><title>t</title></head><body><div id="root"></div></body></html>'
    const ROBOTS_META = '<meta name="robots" content="noindex, nofollow" />'
    expect(writeHead(page, { noindex: true })).toContain(`${ROBOTS_META}\n  </head>`)
    expect(writeHead(page, {})).not.toContain('name="robots"')
    const app = fakeApp(); writeFileSync(join(app, 'index.html'), page)
    const pre = join(tmp(), 'pre'); const pub = join(tmp(), 'pub')
    assembleSite({ json: '{}', audience: 'public', preview: true, appDist: app, out: pre, realm: 'R' })
    assembleSite({ json: '{}', audience: 'public', appDist: app, out: pub, realm: 'R' })
    expect(readFileSync(join(pre, 'site', 'portal.html'), 'utf8')).toContain(ROBOTS_META)
    expect(readFileSync(join(pub, 'site', 'portal.html'), 'utf8')).toBe(page)
  })
  it('a preview of the RC fixture holds p2 and y, no person, and is not indexable', async () => {
    const inst = (instance = makeRcInstance(vendor.dir))
    const out = join(tmp(), 'site')
    await buildPortalSite({ repo: inst.dir, name: 'rc', audience: 'public', preview: true, appDist: fakeApp(), out, now: PORTAL_NOW })
    const text = readFileSync(join(out, 'site', 'api/portal.json'), 'utf8')
    const m = JSON.parse(text)
    expect([m.view, m.preview, m.peopleMode]).toEqual(['public', true, 'none'])
    expect(m.projects.map((p: { id: string; confirmed: boolean }) => [p.id, p.confirmed])).toEqual([['project/p1', true], ['project/p2', false]])
    expect(m.organisations.map((o: { id: string }) => o.id)).toEqual(['organization/x', 'organization/y'])
    for (const w of RC_PEOPLE_WORDS) expect(text).not.toContain(w)
    expect(readFileSync(join(out, 'site', '_headers'), 'utf8')).toBe(NOT_PUBLIC)
    expect(readFileSync(join(out, 'site', 'robots.txt'), 'utf8')).toBe('User-agent: *\nDisallow: /\n')
  })
  it('a preview of a people: named config still has no people, and still refuses a planted name', async () => {
    const inst = (instance = makeRcInstance(vendor.dir))
    const named = parsePortalConfig(RC_PORTAL.replace('people: none', 'people: named'), 'rc')
    const ok = join(tmp(), 'ok')
    await buildPortalSite({ repo: inst.dir, config: named, audience: 'public', preview: true, appDist: fakeApp(), out: ok, now: PORTAL_NOW })
    const m = JSON.parse(readFileSync(join(ok, 'site', 'api/portal.json'), 'utf8'))
    expect(m.peopleMode).toBe('none')
    expect(m).not.toHaveProperty('people')
    const f = join(inst.dir, 'data', 'kb', 'project.yaml')
    writeFileSync(f, readFileSync(f, 'utf8').replace('The first project, a tool built here.', 'Built by Ana Example, with a yes.'))
    const out = join(tmp(), 'site')
    const err = await buildPortalSite({ repo: inst.dir, config: named, audience: 'public', preview: true, appDist: fakeApp(), out, now: PORTAL_NOW }).then(() => null, e => e as Error)
    expect(err).toBeInstanceOf(SanitiseError)
    expect(err!.message).not.toMatch(/Ana|Example/)
    expect(existsSync(out)).toBe(false)
  })
  it('a preview with no config at all still strips people and runs the strict check', async () => {
    const inst = (instance = makePortalInstance(vendor.dir))
    const out = join(tmp(), 'site')
    await buildPortalSite({ repo: inst.dir, audience: 'public', preview: true, appDist: fakeApp(), out, now: PORTAL_NOW })
    const m = JSON.parse(readFileSync(join(out, 'site', 'api/portal.json'), 'utf8'))
    expect([m.preview, m.peopleMode]).toEqual([true, 'none'])
  })
  it('a preview is a build of the public view only', async () => {
    const inst = (instance = makePortalInstance(vendor.dir))
    await expect(buildPortalSite({ repo: inst.dir, config: CONFIG, audience: 'members', preview: true, appDist: fakeApp(), out: join(tmp(), 's') })).rejects.toThrow(/public view only/)
  })
})

describe('parsePortalArgs: --preview', () => {
  it('is a build flag of the public view', () => {
    expect(parsePortalArgs(['build', '--audience', 'public', '--preview']).preview).toBe(true)
    expect(parsePortalArgs(['build', '--audience', 'public']).preview).toBe(false)
  })
  it('refuses a publish, and a build that is not public', () => {
    expect(() => parsePortalArgs(['publish', '--config', 'x', '--preview'])).toThrow(/--preview is a build of the public view only/)
    expect(() => parsePortalArgs(['publish', '--config', 'x', '--audience', 'public', '--preview'])).toThrow(/--preview is a build of the public view only/)
    expect(() => parsePortalArgs(['build', '--preview'])).toThrow(/--preview is a build of the public view only/)
    expect(() => parsePortalArgs(['build', '--audience', 'members', '--preview'])).toThrow(/--preview is a build of the public view only/)
  })
})

describe('the rc head', () => {
  // a real JPEG with an EXIF segment (0.4.8): the share picture is carried cleaned of it, so bytes that are no picture would
  // not be carried at all; CLEAN is the same picture without the segment
  const jb = (...parts: (number[] | string)[]) => Uint8Array.from(parts.flatMap(p => (typeof p === 'string' ? [...p].map(c => c.charCodeAt(0)) : p)))
  const seg = (marker: number, body: Uint8Array) => jb([0xff, marker, (body.length + 2) >> 8, (body.length + 2) & 255], [...body])
  const IMAGE = jb([...seg(0xdb, jb([0], new Array(64).fill(1)))], [...seg(0xc0, jb([8, 0, 1, 0, 1, 1, 1, 0x11, 0]))], [...seg(0xc4, jb([0], new Array(16).fill(0)))], [...seg(0xda, jb([1, 1, 0, 0, 0x3f, 0]))], [0x12, 0x34, 0xff, 0x00, 0x56, 0xff, 0xd9])
  const BANNER = jb([0xff, 0xd8], [...seg(0xe1, jb('Exif\0\0', 'MM\0*', [0, 0, 0, 8], 'taken at the test bench'))], [...IMAGE])
  const CLEAN = jb([0xff, 0xd8], [...IMAGE])
  const app = (): string => { const d = fakeApp(); writeFileSync(join(d, 'index.html'), '<!doctype html><html lang="en" dir="ltr"><head><title>org-os admin</title></head><body><div id="root"></div></body></html>'); return d }
  const withFiles = (inst: PortalInstance, extra = '') => {
    mkdirSync(join(inst.dir, 'brand'), { recursive: true })
    writeFileSync(join(inst.dir, 'brand', 'orb.svg'), '<svg xmlns="http://www.w3.org/2000/svg"/>')
    writeFileSync(join(inst.dir, 'brand', 'banner.jpg'), BANNER)
    return parsePortalConfig(RC_PORTAL + 'mark: brand/orb.svg\nog_image: brand/banner.jpg\n' + extra, 'rc')
  }
  const build = (inst: PortalInstance, config: ReturnType<typeof parsePortalConfig>, out = join(tmp(), 'site')) =>
    buildPortalSite({ repo: inst.dir, config, audience: 'public', appDist: app(), out, now: '2026-11-20T10:00:00Z' }).then(() => out)

  it('names its share picture by the address it is published at, kept, below a root as at one (0.3.2)', async () => {
    const inst = (instance = makeRcInstance(vendor.dir))
    const out = await build(inst, withFiles(inst, 'publish: { host: cloudflare-pages, project: commons, branch: main, url: "https://commons.example/rc/" }\n'))
    const html = readFileSync(join(out, 'site', 'portal.html'), 'utf8')
    expect(html).toContain('<meta property="og:url" content="https://commons.example/rc" />')
    expect(html).toContain('<meta property="og:image" content="https://commons.example/rc/assets/og.jpg" />')
    // the head's own addresses; the rest of a page in one of the Hub's own skins is the app's (ruled out of 0.3.2)
    expect(html).toContain('<link rel="icon" type="image/svg+xml" href="assets/mark.svg" />')
  })
  it('says how many files the names check did not read, not being text: the group\'s own share picture (p7D, 17 Dec 2026)', async () => {
    const inst = (instance = makeRcInstance(vendor.dir))
    const config = withFiles(inst)
    const r = await buildPortalSite({ repo: inst.dir, config, audience: 'public', appDist: app(), out: join(tmp(), 'site'), now: '2026-11-20T10:00:00Z' })
    expect(r.notText).toBe(1)
  })
  it('writes the skin on <html>, the title, description, og:image and favicon', async () => {
    const inst = (instance = makeRcInstance(vendor.dir))
    const out = await build(inst, withFiles(inst))
    const html = readFileSync(join(out, 'site', 'portal.html'), 'utf8')
    expect(html.startsWith('<!doctype html><html lang="en" dir="ltr" data-skin="rc" data-skin-lock="">')).toBe(true)
    expect(html).toContain('<title>Test Commons</title>')
    expect(html).toContain('<meta name="description" content="A commons of test projects.')
    // 0.3.2: the icon is named from the page's folder; the share picture is absolute or not at all, and this file names no
    // address it is published at, so it is left out (a root-relative one is wrong everywhere)
    expect(html).not.toContain('og:image')
    expect(html).toContain('<link rel="icon" type="image/svg+xml" href="assets/mark.svg" />')
    expect(readFileSync(join(out, 'site', 'assets', 'mark.svg'), 'utf8')).toContain('<svg')
    expect(Buffer.from(readFileSync(join(out, 'site', 'assets', 'og.jpg'))).equals(Buffer.from(CLEAN))).toBe(true)
    expect(JSON.parse(readFileSync(join(out, 'site', 'api', 'portal.json'), 'utf8')).org.mark).toBe('/assets/mark.svg')
  })
  it('copy.description is the hero line, the meta description and og:description (I1)', async () => {
    const inst = (instance = makeRcInstance(vendor.dir))
    const out = await build(inst, withFiles(inst, 'copy: { headline: Collaborative Pathways to Regeneration, description: We connect networks and their nodes. }\n'))
    const html = readFileSync(join(out, 'site', 'portal.html'), 'utf8')
    expect(html).toContain('<meta name="description" content="We connect networks and their nodes." />')
    expect(html).toContain('<meta property="og:description" content="We connect networks and their nodes." />')
    expect(html).toMatch(/<p class="portal-desc">We connect networks and their nodes\.<\/p>/)
    expect(html).not.toContain('A commons of test projects')
  })
  it('escapes what it writes into attributes', async () => {
    const inst = (instance = makeRcInstance(vendor.dir))
    const out = await build(inst, withFiles(inst, 'copy: { title: \'A "quoted" <b>\' }\n'))
    const html = readFileSync(join(out, 'site', 'portal.html'), 'utf8')
    expect(html).toContain('<title>A "quoted" &lt;b&gt;</title>')
    expect(html).toContain('content="A &quot;quoted&quot; &lt;b&gt;"')
  })
  it('a mark that is a link to a file inside the repository is taken as its bytes: no link leaves (swarm A1 F5)', async () => {
    const inst = (instance = makeRcInstance(vendor.dir))
    withFiles(inst)
    symlinkSync(join(inst.dir, 'brand', 'orb.svg'), join(inst.dir, 'brand', 'linked.svg'))
    const out = await build(inst, parsePortalConfig(RC_PORTAL + 'mark: brand/linked.svg\n', 'rc'))
    const at = join(out, 'site', 'assets', 'mark.svg')
    expect(lstatSync(at).isSymbolicLink()).toBe(false)
    expect(readFileSync(at, 'utf8')).toContain('<svg')
  })
  it('a mark or share picture that is a link out of the repository is refused in its place, nothing written (swarm A1 F5)', async () => {
    const inst = (instance = makeRcInstance(vendor.dir))
    const elsewhere = tmp()
    writeFileSync(join(elsewhere, 'orb.svg'), '<svg xmlns="http://www.w3.org/2000/svg"/>')
    writeFileSync(join(elsewhere, 'banner.jpg'), 'jpg')
    mkdirSync(join(inst.dir, 'brand'), { recursive: true })
    symlinkSync(join(elsewhere, 'orb.svg'), join(inst.dir, 'brand', 'away.svg'))
    symlinkSync(join(elsewhere, 'banner.jpg'), join(inst.dir, 'brand', 'away.jpg'))
    for (const [line, key] of [['mark: brand/away.svg\n', 'mark'], ['og_image: brand/away.jpg\n', 'og_image']] as const) {
      const out = join(tmp(), 'site')
      const err = await build(inst, parsePortalConfig(RC_PORTAL + line, 'rc'), out).then(() => null, e => e as Error)
      expect(err!.message, key).toBe(`${key}: ${line.slice(line.indexOf(' ') + 1).trim()} leads out of the repository: a file the page carries is the repository's own`)
      expect(existsSync(out), key).toBe(false)
    }
  })
  it('a word the portal file says must never show (deny) is looked for in every file of the set: one only in the mark refuses, naming the file, never the word (swarm A2 3)', async () => {
    const inst = (instance = makeRcInstance(vendor.dir))
    const config = withFiles(inst, 'deny: [Kelpmarsh]\n')
    writeFileSync(join(inst.dir, 'brand', 'orb.svg'), '<svg xmlns="http://www.w3.org/2000/svg"><title>Kelpmarsh</title></svg>')
    const out = join(tmp(), 'site')
    const err = await build(inst, config, out).then(() => null, e => e as Error)
    expect(err?.message).toMatch(/assets\/mark\.svg/)
    expect(err?.message).not.toContain('Kelpmarsh')
    expect(existsSync(out)).toBe(false)
    const allowed = withFiles(inst, 'deny: [Kelpmarsh]\nallow: [{ text: Kelpmarsh, reason: the place the group is named for }]\n')
    writeFileSync(join(inst.dir, 'brand', 'orb.svg'), '<svg xmlns="http://www.w3.org/2000/svg"><title>Kelpmarsh</title></svg>')
    await expect(build(inst, allowed)).resolves.toBeTypeOf('string')
  })
  it('a missing mark is an error and nothing is written', async () => {
    const inst = (instance = makeRcInstance(vendor.dir))
    const out = join(tmp(), 'site')
    const err = await build(inst, parsePortalConfig(RC_PORTAL + 'mark: brand/none.svg\n', 'rc'), out).then(() => null, e => e as Error)
    expect(err!.message).toBe('mark: brand/none.svg is not an svg in the repo')
    expect(existsSync(out)).toBe(false)
  })
  it('a portal that names no skin or title keeps portal.html as the app wrote it', async () => {
    const inst = (instance = makePortalInstance(vendor.dir))
    const out = join(tmp(), 'site')
    await buildPortalSite({ repo: inst.dir, config: CONFIG, audience: 'members', appDist: app(), out, now: PORTAL_NOW })
    expect(builtSite(out).page).toBe(readFileSync(join(app(), 'index.html'), 'utf8'))
  })
  it('names the licence: CC BY-SA 4.0, unless the instance LICENSE says another', async () => {
    const { buildPortalModel } = await import('../../server/portal/build.ts')
    const inst = (instance = makeRcInstance(vendor.dir))
    const cfg = withFiles(inst)
    expect((await buildPortalModel(inst.dir, { view: 'public', portal: cfg, now: PORTAL_NOW }))!.licence).toBeUndefined()
    writeFileSync(join(inst.dir, 'LICENSE'), '\nMIT License\n\nCopyright\n')
    expect((await buildPortalModel(inst.dir, { view: 'public', portal: cfg, now: PORTAL_NOW }))!.licence).toBe('MIT License')
  })
})

describe('the rc page, prerendered', () => {
  const app = (body = '<div id="root"></div>'): string => { const d = fakeApp(); writeFileSync(join(d, 'index.html'), `<!doctype html><html lang="en" dir="ltr"><head><title>org-os admin</title></head><body>${body}</body></html>`); return d }
  const HEADLINE = 'copy: { headline: Collaborative Pathways to Regeneration }\n'
  /** The page as a reader without script reads it: the tags gone, the entities read, the spaces collapsed. */
  const text = (html: string) => html.replace(/<[^>]*>/g, ' ').replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/\s+/g, ' ')
  const build = (inst: PortalInstance, config: ReturnType<typeof parsePortalConfig>, opts: { preview?: boolean; appDist?: string } = {}) => {
    const out = join(tmp(), 'site')
    return buildPortalSite({ repo: inst.dir, config, audience: 'public', ...(opts.preview ? { preview: true } : {}), appDist: opts.appDist ?? app(), out, now: PORTAL_NOW }).then(() => out)
  }
  const page = (out: string) => readFileSync(join(out, 'site', 'portal.html'), 'utf8')

  it('holds the hero line, every row title and the section names in the HTML, inside the root', async () => {
    const inst = (instance = makeRcInstance(vendor.dir))
    const html = page(await build(inst, parsePortalConfig(RC_PORTAL + HEADLINE, 'rc')))
    const body = text(html)
    expect(body).toContain('Collaborative Pathways to Regeneration')
    for (const t of ['P One', 'Org X', 'Gardens']) expect(body).toContain(t)
    for (const s of ['Projects', 'Tooling', 'Organisations']) expect(body).toContain(s)
    expect(html).toMatch(/<div id="root">(<link [^>]*>)*<div class="portal-page">/)
    expect(html.startsWith('<!doctype html><html lang="en" dir="ltr" data-skin="rc" data-skin-lock="">')).toBe(true)
    for (const w of RC_PEOPLE_WORDS) expect(body).not.toContain(w)
  })

  it('is drawn from the cleaned model that becomes api/portal.json', async () => {
    const inst = (instance = makeRcInstance(vendor.dir))
    const out = await build(inst, parsePortalConfig(RC_PORTAL + HEADLINE, 'rc'))
    const m = JSON.parse(readFileSync(join(out, 'site', 'api', 'portal.json'), 'utf8')) as { projects: { name: string }[]; organisations: { name: string }[] }
    const body = text(page(out))
    for (const r of [...m.projects, ...m.organisations]) expect(body).toContain(r.name)
    // the cleaning blanks a source that is not a web address: nothing of the repo path reaches the page
    expect(page(out)).not.toContain('repos/')
  })

  it('a preview carries its banner, first in <main>', async () => {
    const inst = (instance = makeRcInstance(vendor.dir))
    const html = page(await build(inst, parsePortalConfig(RC_PORTAL + HEADLINE, 'rc'), { preview: true }))
    expect(html).toMatch(/<main[^>]*><p class="portal-preview" role="note">Preview — not public\./)
  })

  it('an app page with no root to fill is an error and nothing is written', async () => {
    const inst = (instance = makeRcInstance(vendor.dir))
    const out = join(tmp(), 'site')
    const err = await buildPortalSite({ repo: inst.dir, config: parsePortalConfig(RC_PORTAL, 'rc'), audience: 'public', appDist: app(''), out, now: PORTAL_NOW }).then(() => null, e => e as Error)
    expect(err!.message).toMatch(/no <div id="root"><\/div> to prerender into/)
    expect(existsSync(out)).toBe(false)
  })

  it('the name check reads the page too: a full name only the render puts together is refused, and nothing is written', async () => {
    const inst = (instance = makeRcInstance(vendor.dir))
    // no one string in the model holds the name: the title ends with the first name and the headline opens with the
    // last, so only the drawn hero (the h1, then the line under it) reads them as one phrase
    const cfg = parsePortalConfig(RC_PORTAL + 'copy: { title: Studio Ana, headline: Example of a commons. }\n', 'rc')
    const ok = await buildPortalModel(inst.dir, { view: 'public', portal: cfg, now: PORTAL_NOW })
    expect(() => sanitise(ok!, readPeople(inst.dir, peoplePath(inst.dir)), { peopleNone: true })).not.toThrow() // the JSON check alone lets it through
    const out = join(tmp(), 'site')
    const err = await buildPortalSite({ repo: inst.dir, config: cfg, audience: 'public', appDist: app(), out, now: PORTAL_NOW }).then(() => null, e => e as Error)
    expect(err).toBeInstanceOf(SanitiseError)
    expect(err!.message).toMatch(/a person's name in portal\.html/)
    expect(err!.message).not.toMatch(/Ana|Example/)
    expect(existsSync(out)).toBe(false)
  })
})

describe('profile-table.md', () => {
  const app = (): string => { const d = fakeApp(); writeFileSync(join(d, 'index.html'), '<!doctype html><html lang="en" dir="ltr"><head><title>org-os admin</title></head><body><div id="root"></div></body></html>'); return d }
  const run = (inst: PortalInstance, extra = '', opts: { preview?: boolean; out?: string } = {}) => {
    const out = opts.out ?? join(tmp(), 'site')
    return buildPortalSite({ repo: inst.dir, config: parsePortalConfig(RC_PORTAL + extra, 'rc'), audience: 'public', ...(opts.preview ? { preview: true } : {}), appDist: app(), out, now: PORTAL_NOW }).then(() => out)
  }
  const PUB = 'publish: { host: cloudflare-pages, project: rc, branch: main, url: https://rc.example }\n'
  it('is written beside site/, from the model, with the config\'s address, and holds no person', async () => {
    const inst = (instance = makeRcInstance(vendor.dir))
    const out = await run(inst, PUB)
    const md = readFileSync(join(out, 'profile-table.md'), 'utf8')
    expect(md.startsWith('Start here → https://rc.example\n\n| Organisation | Projects | Tools |')).toBe(true)
    expect(md).toContain('| Org X | [P One](https://p1.test) (tool) | [Gardens](https://gardens.test) |')
    expect(md).not.toContain('Org Y') // unconsented, not in the public model
    for (const w of RC_PEOPLE_WORDS) expect(md).not.toContain(w)
    expect(existsSync(join(out, 'site', 'profile-table.md'))).toBe(false)
  })
  it('with no publish address, shows a visible placeholder', async () => {
    const inst = (instance = makeRcInstance(vendor.dir))
    const out = await run(inst, 'copy: { headline: Collaborative Pathways to Regeneration }\n')
    expect(readFileSync(join(out, 'profile-table.md'), 'utf8').split('\n')[0]).toBe('Start here → (address not set yet)')
  })
  it('a preview writes it with the preview comment first', async () => {
    const inst = (instance = makeRcInstance(vendor.dir))
    const out = await run(inst, PUB, { preview: true })
    const md = readFileSync(join(out, 'profile-table.md'), 'utf8')
    expect(md.split('\n')[0]).toBe('<!-- preview: not public, entries not yet confirmed -->')
    expect(md).toContain('Org Y')
  })
  it('a portal that writes no head (RKC) gets no profile-table.md', async () => {
    const inst = (instance = makePortalInstance(vendor.dir))
    const out = join(tmp(), 'site')
    await buildPortalSite({ repo: inst.dir, config: CONFIG, audience: 'members', appDist: app(), out, now: PORTAL_NOW })
    expect(existsSync(join(out, 'profile-table.md'))).toBe(false)
  })
  it('the strict name check reads it: a planted name that only the table holds refuses the build and leaves no out dir', async () => {
    const inst = (instance = makeRcInstance(vendor.dir))
    const out = join(tmp(), 'site')
    const err = await run(inst, 'deny: [not set yet]\n', { out }).then(() => null, e => e as Error)
    expect(err).toBeInstanceOf(SanitiseError)
    expect(existsSync(out)).toBe(false)
  })
})
