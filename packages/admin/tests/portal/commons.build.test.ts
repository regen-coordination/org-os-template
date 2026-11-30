/** A commons-only portal (refi-dao-os `docs/agent-plans/2026-11-16-commons-portal.md`, A1 + A2): a config whose
 *  `views` is exactly `[commons]` needs no centre and no network-map pack. Its model is the instance's name and the
 *  commons the config points at, read from its checkout and its node's /health; the site is built and checked as any
 *  other portal's. Every other config keeps today's rules. */
import { mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { parsePortalConfig, PortalConfigError } from '../../server/portal/config.ts'
import { buildPortalModel } from '../../server/portal/build.ts'
import { builtSite, buildPortalSite } from '../../server/portal/site.ts'
import { HEALTH, commons } from './commons.fixture.ts'
import { mkdtempSync } from './made.ts'

const FILE = 'portals/river-commons.yaml'
const parse = (yaml: string) => parsePortalConfig(yaml, 'river-commons')
const COMMONS_ONLY = `views: [commons]
commons:
  name: River Knowledge Commons
  root: commons
  site: https://knowledge.river.example
  koi_health: https://koi.river.example/health
  peers:
    - { name: Upstream KOI, line: their coordinator, state: proposed }
  asks:
    - { title: The coordinator edge, text: Its node RID and the handshake URL. }
audiences: { members: { publish: true }, public: { publish: false } }
copy: { title: River Knowledge Commons, headline: "What the river knows, open to its peers." }
publish: { host: cloudflare-pages, project: river-commons-portal, branch: main, url: https://river-commons-portal.pages.dev }
`

const temps: string[] = []
afterEach(() => { vi.unstubAllGlobals(); while (temps.length) rmSync(temps.pop()!, { recursive: true, force: true }) })
const tmp = (p: string) => { const d = mkdtempSync(join(tmpdir(), p)); temps.push(d); return d }

/** An instance with no kms and no pack: a federation.yaml, a portals/ config and a `commons` symlink to a checkout. */
function instance(yaml = COMMONS_ONLY): string {
  const repo = tmp('commons-instance-')
  writeFileSync(join(repo, 'federation.yaml'), 'identity:\n  name: River DAO\n  description: A river. It flows.\n')
  mkdirSync(join(repo, 'portals'))
  writeFileSync(join(repo, 'portals', 'river-commons.yaml'), yaml)
  const checkout = commons()
  temps.push(checkout)
  symlinkSync(checkout, join(repo, 'commons'))
  return repo
}
const fakeApp = () => {
  const d = tmp('commons-app-')
  writeFileSync(join(d, 'index.html'), '<html>app</html>')
  mkdirSync(join(d, 'assets'))
  writeFileSync(join(d, 'assets', 'app-1.js'), 'x')
  return d
}

describe('a commons-only portal config', () => {
  it('needs no centre, and carries the commons block', () => {
    const c = parse(COMMONS_ONLY)
    expect(c.settings.views).toEqual(['commons'])
    expect(c.settings.centre).toBeUndefined()
    expect(c.commons).toMatchObject({ name: 'River Knowledge Commons', root: 'commons', site: 'https://knowledge.river.example', koiHealth: 'https://koi.river.example/health' })
    expect(c.commons?.peers).toHaveLength(1)
  })

  const refuses: [string, string, RegExp][] = [
    ['the commons view without a commons block', 'views: [commons]\n', /commons is required when views holds commons/],
    ['a commons block without the commons view', 'centre: organization/a\ncommons: { name: N, root: c, site: https://s.example }\n', /commons is set but views does not hold commons/],
    ['the commons view beside another view', 'centre: organization/a\nviews: [commons, board]\ncommons: { name: N, root: c, site: https://s.example }\n', /views: commons is a view of its own/],
    ['a bad commons block, as the block parser says', 'views: [commons]\ncommons: { name: N, root: ../c, site: https://s.example }\n', /commons\.root must be a path inside the repository/],
  ]
  for (const [what, yaml, why] of refuses) {
    it(`refuses ${what}, naming the file`, () => {
      expect(() => parse(yaml)).toThrow(PortalConfigError)
      expect(() => parse(yaml)).toThrow(new RegExp(`^${FILE.replace(/[.]/g, '\\.')}: ${why.source}`))
    })
  }

  it('keeps today’s rules for every other config: a centre is still required', () => {
    expect(() => parse('views: [board]\n')).toThrow(/centre is required/)
    expect(() => parse('{}\n')).toThrow(/centre is required/)
  })
})

describe('buildPortalModel, commons only', () => {
  it('builds without kms or the pack: the org’s name from the copy, the commons read live', async () => {
    vi.stubGlobal('fetch', async () => Response.json(HEALTH))
    const repo = instance()
    const m = await buildPortalModel(repo, { view: 'members', now: '2026-11-19T12:00:00.000Z' })
    expect(m).not.toBeNull()
    expect(m!.org.name).toBe('River Knowledge Commons')
    expect(m!.org.tagline).toBe('What the river knows, open to its peers.')
    expect(m!.org.kind).toBe(m!.commons?.name)
    expect(m!.org.since).toBe('')
    expect(m!.commons?.koi.status).toBe('live')
    expect(m!.commons?.total).toBe(11)
    expect(m!.commons?.peers).toEqual([{ name: 'Upstream KOI', line: 'their coordinator', state: 'proposed' }])
    expect(m!.portal?.views).toEqual(['commons'])
    expect(m!.projects).toBeUndefined()
    expect(JSON.stringify(m)).not.toContain(repo)
  })

  it('is a snapshot, never live, when the node cannot be read', async () => {
    vi.stubGlobal('fetch', async () => { throw new TypeError('fetch failed') })
    const m = await buildPortalModel(instance(), { view: 'members' })
    expect(m!.commons?.koi.status).toBe('snapshot')
  })

  it('names the missing checkout by the config, not by a local path', async () => {
    vi.stubGlobal('fetch', async () => Response.json(HEALTH))
    const repo = instance(COMMONS_ONLY.replace('root: commons', 'root: nowhere'))
    await expect(buildPortalModel(repo, { view: 'members' })).rejects.toThrow(/portals\/river-commons\.yaml: commons: cannot read app\/public\/\.well-known\/koi-manifest\.json/)
    await expect(buildPortalModel(repo, { view: 'members' })).rejects.not.toThrow(repo)
  })
})

describe('buildPortalSite, commons only', () => {
  it('builds the members site: the model passes the sanitiser and carries no local path', async () => {
    vi.stubGlobal('fetch', async () => Response.json(HEALTH))
    const repo = instance()
    const out = join(tmp('commons-out-'), 'site')
    const r = await buildPortalSite({ repo, name: 'river-commons', audience: 'members', appDist: fakeApp(), out })
    expect(r.files).toContain('members.mjs'); expect(r.files).not.toContain('site/api/portal.json')
    const json = builtSite(out).model
    expect(JSON.parse(json).commons.koi.rid).toBe(HEALTH.node_rid)
    expect(json).not.toContain(repo)
    expect(r.stats).toEqual({ blankedSources: 0, droppedSources: 0, droppedGroup: [] })
  })

  it('titles the page with the commons’ name, not the app’s, and asks the login for the portal, not a preview', async () => {
    vi.stubGlobal('fetch', async () => Response.json(HEALTH))
    const app = fakeApp()
    writeFileSync(join(app, 'index.html'), '<html><head><title>org-os admin</title></head><body></body></html>')
    const out = join(tmp('commons-out-'), 'site')
    await buildPortalSite({ repo: instance(), name: 'river-commons', audience: 'members', appDist: app, out })
    expect(builtSite(out).page).toContain('<title>River Knowledge Commons</title>')
    const mw = readFileSync(join(out, 'functions', '_middleware.js'), 'utf8')
    expect(mw).toContain('River Knowledge Commons portal')
    expect(mw).not.toContain('members preview')
  })
})
