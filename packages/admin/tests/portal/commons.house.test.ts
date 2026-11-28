/** A portal in its instance's own look (org-os 0.7.1's house seam, carried to the portal's static site): the shared
 *  bar from the portal config's `bar:` block, the themes from `house/themes.yaml`, and the skin, its themes' CSS and
 *  its images from `house/`, published beside the page at the addresses the skin names (`/instance-skin.css`,
 *  `/instance-assets/<file>`). Files copied as the instance keeps them; nothing of the instance written into the
 *  framework. An instance without `house/skin.css` builds exactly as before. */
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { parsePortalConfig, PortalConfigError } from '../../server/portal/config.ts'
import { buildPortalModel } from '../../server/portal/build.ts'
import { buildPortalSite } from '../../server/portal/site.ts'
import { readInstanceSkin } from '../../server/instanceSkin.ts'
import { HEALTH, commons } from './commons.fixture.ts'

const FILE = 'portals/river-commons.yaml'
const BAR = `bar:
  label: River DAO
  sites:
    - { label: Commons, href: "https://knowledge.river.example", note: "What the river knows" }
    - { label: Portal, href: /portal, current: true }
`
const CONFIG = `views: [commons]
commons: { name: River Knowledge Commons, root: commons, site: "https://knowledge.river.example", koi_health: "https://koi.river.example/health" }
audiences: { members: { publish: true }, public: { publish: false } }
${BAR}`

const temps: string[] = []
afterEach(() => { vi.unstubAllGlobals(); while (temps.length) rmSync(temps.pop()!, { recursive: true, force: true }) })
const tmp = (p: string) => { const d = mkdtempSync(join(tmpdir(), p)); temps.push(d); return d }
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3])
const SKIN = 'html:root[data-skin="house"] { --accent: #4571e1; --orb: url("/instance-assets/mark.png"); }\n'
const THEMES_CSS = 'html:root[data-skin][data-theme][data-org-theme="deep"] { --paper: #0b1015; }\n'

function instance(opts: { house?: boolean; config?: string } = {}): string {
  const repo = tmp('commons-house-')
  writeFileSync(join(repo, 'federation.yaml'), 'identity:\n  name: River DAO\n')
  mkdirSync(join(repo, 'portals'))
  writeFileSync(join(repo, 'portals', 'river-commons.yaml'), opts.config ?? CONFIG)
  const checkout = commons(); temps.push(checkout)
  symlinkSync(checkout, join(repo, 'commons'))
  if (opts.house !== false) {
    mkdirSync(join(repo, 'house'))
    writeFileSync(join(repo, 'house', 'skin.css'), SKIN)
    writeFileSync(join(repo, 'house', 'themes.css'), THEMES_CSS)
    writeFileSync(join(repo, 'house', 'themes.yaml'), 'themes:\n  - { id: cloud, label: Cloud, scheme: light, note: "Day." }\n  - { id: deep, label: Deep, scheme: dark }\n')
    writeFileSync(join(repo, 'house', 'mark.png'), PNG)
    writeFileSync(join(repo, 'house', 'wordmark-dark.svg'), '<svg xmlns="http://www.w3.org/2000/svg"/>')
    writeFileSync(join(repo, 'house', 'nav.yaml'), 'groups: []\n')
  }
  return repo
}
const APP_HTML = '<!doctype html><html><head><title>x</title></head><body></body></html>'
const fakeApp = () => {
  const d = tmp('commons-house-app-')
  writeFileSync(join(d, 'index.html'), APP_HTML)
  mkdirSync(join(d, 'assets')); writeFileSync(join(d, 'assets', 'app-1.js'), 'x')
  return d
}

describe('the portal config’s bar', () => {
  it('reads the label and the sites, one of them current', () => {
    expect(parsePortalConfig(CONFIG, 'river-commons').bar).toEqual({
      label: 'River DAO',
      sites: [
        { label: 'Commons', href: 'https://knowledge.river.example', current: false, note: 'What the river knows' },
        { label: 'Portal', href: '/portal', current: true },
      ],
    })
  })
  const refuses: [string, string, RegExp][] = [
    ['an unknown key', 'bar: { label: L, sites: [], colour: red }', /bar: unknown key "colour"/],
    ['a site whose address is not a link', 'bar: { label: L, sites: [{ label: A, href: "javascript:x" }] }', /bar\.sites\[0\]\.href must be an http\(s\) address or a path from \//],
    ['two current sites', 'bar: { label: L, sites: [{ label: A, href: /a, current: true }, { label: B, href: /b, current: true }] }', /bar\.sites: only one site may be current/],
    ['more sites than fit a row', `bar: { label: L, sites: [${Array.from({ length: 9 }, (_, i) => `{ label: S${i}, href: /s${i} }`).join(', ')}] }`, /bar\.sites holds 9 sites; at most 8 fit/],
  ]
  for (const [what, yaml, why] of refuses) {
    it(`refuses ${what}, naming the file`, () => {
      const text = CONFIG.replace(BAR, `${yaml}\n`)
      expect(() => parsePortalConfig(text, 'river-commons')).toThrow(PortalConfigError)
      expect(() => parsePortalConfig(text, 'river-commons')).toThrow(new RegExp(`^${FILE.replace(/[.]/g, '\\.')}: ${why.source}`))
    })
  }
})

describe('the model carries the bar and the instance’s themes', () => {
  it('from the config and house/themes.yaml', async () => {
    vi.stubGlobal('fetch', async () => Response.json(HEALTH))
    const m = await buildPortalModel(instance(), { view: 'members' })
    expect(m!.bar?.label).toBe('River DAO')
    expect(m!.org.mark).toBe('/instance-assets/mark.png')
    expect(m!.themes).toEqual([{ id: 'cloud', label: 'Cloud', scheme: 'light', note: 'Day.' }, { id: 'deep', label: 'Deep', scheme: 'dark' }])
  })
  it('neither when the config has no bar and the instance no themes', async () => {
    vi.stubGlobal('fetch', async () => Response.json(HEALTH))
    const m = await buildPortalModel(instance({ house: false, config: CONFIG.replace(BAR, '') }), { view: 'members' })
    expect(m).not.toHaveProperty('bar')
    expect(m).not.toHaveProperty('themes')
    expect(m!.org.mark).toBeNull()
  })
})

describe('the site carries the instance’s look', () => {
  it('publishes the skin with its themes, its images, and links the skin from the page', async () => {
    vi.stubGlobal('fetch', async () => Response.json(HEALTH))
    const repo = instance()
    const out = join(tmp('commons-house-out-'), 'site')
    const r = await buildPortalSite({ repo, name: 'river-commons', audience: 'members', appDist: fakeApp(), out })
    expect(readFileSync(join(out, 'site', 'instance-skin.css'), 'utf8')).toBe(readInstanceSkin(repo))
    expect(readFileSync(join(out, 'site', 'instance-skin.css'), 'utf8')).toContain(THEMES_CSS.trim())
    expect(readdirSync(join(out, 'site', 'instance-assets')).sort()).toEqual(['mark.png', 'wordmark-dark.svg'])
    expect(readFileSync(join(out, 'site', 'instance-assets', 'mark.png')).equals(PNG)).toBe(true)
    const page = readFileSync(join(out, 'site', 'portal.html'), 'utf8')
    expect(page).toContain('<link rel="stylesheet" href="/instance-skin.css" /></head>')
    expect(r.files).toEqual(expect.arrayContaining(['site/instance-skin.css', 'site/instance-assets/mark.png']))
  })

  it('adds nothing for an instance without house/skin.css', async () => {
    vi.stubGlobal('fetch', async () => Response.json(HEALTH))
    const out = join(tmp('commons-house-out-'), 'site')
    await buildPortalSite({ repo: instance({ house: false }), name: 'river-commons', audience: 'members', appDist: fakeApp(), out })
    expect(existsSync(join(out, 'site', 'instance-skin.css'))).toBe(false)
    expect(existsSync(join(out, 'site', 'instance-assets'))).toBe(false)
    // only the page's title is the instance's own (titlePage); no skin is linked
    expect(readFileSync(join(out, 'site', 'portal.html'), 'utf8')).toBe(APP_HTML.replace('<title>x</title>', '<title>River DAO</title>'))
  })
})
