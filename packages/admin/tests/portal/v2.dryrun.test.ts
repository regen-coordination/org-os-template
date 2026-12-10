import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { dryRunWall } from '../../server/portal/v2/publishWall.ts'
import { mkdtempSync } from './made.ts'

function setup(extra = '') {
  const repo = mkdtempSync(join(tmpdir(), 'portal-dry-'))
  mkdirSync(join(repo, 'portals'))
  writeFileSync(join(repo, 'portals', 'org-os.yaml'), `portal: 2\nstarter: project\ntheme: plain\ncopy: { title: org-os, headline: "A group runs from its files." }\nboards:\n  - kind: offer\n    source: { list: [{ title: "Your structure." }] }\n${extra}`)
  const appDist = mkdtempSync(join(tmpdir(), 'portal-app-'))
  mkdirSync(join(appDist, 'assets'))
  writeFileSync(join(appDist, 'assets', 'index-abc.css'), 'body{}')
  writeFileSync(join(appDist, 'index.html'), '<!doctype html><html lang="en"><head><title>org-os admin</title><script type="module" src="/assets/index-abc.js"></script><link rel="stylesheet" href="/assets/index-abc.css"></head><body><div id="root"></div></body></html>')
  return { repo, appDist, out: join(mkdtempSync(join(tmpdir(), 'portal-dryout-')), 'o') }
}
const offline = (async () => { throw new TypeError('no network in a dry run test') }) as unknown as typeof fetch

describe('portal publish --dry-run, for a wall', () => {
  it('builds the wall, stages what would leave for GitHub Pages, and writes the manifest; nothing else', async () => {
    const { repo, appDist, out } = setup('publish: { target: github-pages, repo: example/org-os-portal, url: "https://example.github.io/org-os-portal/" }\n')
    const m = await dryRunWall({ repo, name: 'org-os', appDist, out, fetch: offline })
    expect(m.files.map(f => f.path)).toEqual(['.nojekyll', 'assets/index-abc.css', 'index.html', 'portal-arrangement.yaml', 'robots.txt'])
    expect(m.leftOut.map(l => l.path)).toEqual(['_headers', 'api/portal.json'])
    const page = readFileSync(join(out, 'dry', 'pages', 'index.html'), 'utf8')
    expect(page).toContain('data-skin="plain"'); expect(page).toContain('Your structure.'); expect(page).not.toContain('<script')
    expect(existsSync(join(out, 'dry', 'manifest.json'))).toBe(true)
    expect(existsSync(join(out, 'build', 'site', 'portal.html'))).toBe(true)
  })
  it('a file in the old shape is not a wall', async () => {
    const { repo, appDist, out } = setup()
    writeFileSync(join(repo, 'portals', 'river.yaml'), 'centre: organization/river\n')
    await expect(dryRunWall({ repo, name: 'river', appDist, out, fetch: offline })).rejects.toThrow('not a portal: 2 file')
  })
})
