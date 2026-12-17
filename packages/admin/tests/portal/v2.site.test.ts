import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { buildPortalSite } from '../../server/portal/site.ts'
import { mkdtempSync } from './made.ts'

const WALL = (extra = '') => `portal: 2
starter: project
theme: plain
copy: { title: org-os, eyebrow: Organise, headline: "A group gives itself a structure and runs from it." }
boards:
  - kind: offer
    source: { list: [{ title: "Your structure, in files you own.", text: "Members and roles." }] }
  - kind: fund
    source: { list: [{ title: How the three tools get further development, href: "https://example.org/fund" }] }
${extra}`
function setup(wall = WALL()) {
  const repo = mkdtempSync(join(tmpdir(), 'portal-site2-'))
  // 0.4.0 (p7D, 16 Dec 2026): a build that leaves the Hub needs a people file; an empty one is a list
  writeFileSync(join(repo, 'kms.yaml'), 'portal: { people: people.yaml }\n'); writeFileSync(join(repo, 'people.yaml'), 'people: []\n')
  mkdirSync(join(repo, 'portals'))
  writeFileSync(join(repo, 'portals', 'org-os.yaml'), wall)
  const appDist = mkdtempSync(join(tmpdir(), 'portal-app-'))
  mkdirSync(join(appDist, 'assets'))
  writeFileSync(join(appDist, 'assets', 'index-abc.css'), 'body{}')
  writeFileSync(join(appDist, 'assets', 'index-abc.js'), 'console.log(1)')
  writeFileSync(join(appDist, 'index.html'), '<!doctype html><html lang="en"><head><title>org-os admin</title><link rel="stylesheet" href="/instance-skin.css" /><script type="module" crossorigin src="/assets/index-abc.js"></script><link rel="stylesheet" crossorigin href="/assets/index-abc.css"></head><body><div id="root"></div></body></html>')
  const out = join(mkdtempSync(join(tmpdir(), 'portal-out-')), 'o')
  return { repo, appDist, out }
}
const offline = (async () => { throw new TypeError('no network in this test') }) as unknown as typeof fetch

describe('portal build, for a wall', () => {
  it('writes the page drawn on the server, in its theme, served without the app script', async () => {
    const { repo, appDist, out } = setup()
    const r = await buildPortalSite({ repo, name: 'org-os', audience: 'public', appDist, out, fetch: offline, lookup: async () => ['93.184.216.34'] })
    expect(r.files).toContain('site/portal.html')
    expect(r.files).toContain('site/api/portal.json')
    const html = readFileSync(join(out, 'site', 'portal.html'), 'utf8')
    expect(html).toContain('data-skin="plain"')
    expect(html).toContain('<title>org-os</title>')
    expect(html).toContain('A group gives itself a structure and runs from it.')
    expect(html).toContain('What it gives your group')
    expect(html).toContain('If you fund')
    expect(html).toContain('href="/assets/index-abc.css"')
    expect(html).not.toContain('<script')
    expect(html).not.toContain('instance-skin.css') // only a wall in the instance's own theme links it
    expect(html).toContain('<link rel="icon" href="data:," />') // declares its icon, so a browser asks for no /favicon.ico
    expect(JSON.parse(readFileSync(join(out, 'site', 'api', 'portal.json'), 'utf8')).boards).toHaveLength(2)
  })

  it('a members wall is not built for the public, and nothing is written', async () => {
    const { repo, appDist, out } = setup(WALL('audience: members\n'))
    await expect(buildPortalSite({ repo, name: 'org-os', audience: 'public', appDist, out, fetch: offline, lookup: async () => ['93.184.216.34'] })).rejects.toThrow('members portal')
    expect(existsSync(out) && readdirSync(out).length > 0).toBe(false)
  })

  it('a source that stops the build leaves nothing written', async () => {
    const { repo, appDist, out } = setup(WALL('  - kind: build\n    source: { repository: a/b }\n'))
    await expect(buildPortalSite({ repo, name: 'org-os', audience: 'public', appDist, out, fetch: offline, lookup: async () => ['93.184.216.34'] })).rejects.toThrow('could not reach GitHub')
    expect(existsSync(out) && readdirSync(out).length > 0).toBe(false)
  })
})
