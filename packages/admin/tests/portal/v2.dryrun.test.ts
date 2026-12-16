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
  it('prepares the record readers would find the portal by, shows it, and sends it nowhere (LD-2026-077)', async () => {
    const did = 'did:plc:abcdefghijklmnopqrstuvwx', asked: string[] = []
    const { repo, appDist, out } = setup(`about: "${did}"\npublish: { target: github-pages, repo: example/org-os-portal, url: "https://example.github.io/org-os-portal/" }\n`)
    const m = await dryRunWall({ repo, name: 'org-os', appDist, out, fetch: (async (u: string | URL, init?: RequestInit) => { asked.push(`${init?.method ?? 'GET'} ${String(u)}`); throw new TypeError('offline') }) as unknown as typeof fetch })
    // the record keeps the address with no trailing slash (standard.site; p7D, 16 Dec 2026)
    const value = { $type: 'site.standard.publication', url: 'https://example.github.io/org-os-portal', name: 'org-os', description: 'A group runs from its files.', preferences: { showInDiscover: true } }
    expect(m.record).toEqual({ collection: 'site.standard.publication', account: did, address: null, value, sent: false })
    const md = readFileSync(join(out, 'dry', 'manifest.md'), 'utf8'); expect(md).toContain('Not sent.'); expect(md).toContain('Key: minted at first publish'); expect(md).toContain(JSON.stringify(value, null, 2))
    expect(asked.filter(a => !a.startsWith('GET '))).toEqual([]) // nothing is written anywhere
    expect(m.files.map(f => f.path)).not.toContain('.well-known/site.standard.publication') // its address is known only once it is written
  })
  it('a file that keeps the address of its record shows that one: the same record is updated', async () => {
    const kept = 'at://did:plc:abcdefghijklmnopqrstuvwx/site.standard.publication/3mabcdefghijk'
    const { repo, appDist, out } = setup(`publication: "${kept}"\npublish: { target: github-pages, repo: example/org-os-portal, url: "https://example.github.io/org-os-portal/" }\n`)
    const m = await dryRunWall({ repo, name: 'org-os', appDist, out, fetch: offline }), md = readFileSync(join(out, 'dry', 'manifest.md'), 'utf8')
    expect(m.record?.address).toBe(kept); expect(md).toContain(`Key: kept, ${kept}`); expect(md).not.toContain('minted')
  })
  it('a file that names no address has no such record, and the manifest says so', async () => {
    const { repo, appDist, out } = setup(); const m = await dryRunWall({ repo, name: 'org-os', appDist, out, fetch: offline })
    expect(m.record).toBeNull(); expect(readFileSync(join(out, 'dry', 'manifest.md'), 'utf8')).toContain('None yet: portals/org-os.yaml names no address to publish at.')
  })
  it('a file in the old shape is not a wall', async () => {
    const { repo, appDist, out } = setup()
    writeFileSync(join(repo, 'portals', 'river.yaml'), 'centre: organization/river\n')
    await expect(dryRunWall({ repo, name: 'river', appDist, out, fetch: offline })).rejects.toThrow('not a portal: 2 file')
  })
})
