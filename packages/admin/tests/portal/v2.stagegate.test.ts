import { existsSync, lstatSync, mkdirSync, readdirSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parseWallConfig } from '@org-os/portals/shape'
import { buildPortalSite, pageCheckOf } from '../../server/portal/site.ts'
import { stageGithubPages } from '../../server/portal/v2/targets/githubPages.ts'
import { peopleOfNames } from '@org-os/portals/names'
import { notTextLine } from '@org-os/portals/site'
import { readFileSync } from 'node:fs'
import { mkdtempSync } from './made.ts'

/** 0.4.0, GATE.md part 4: the GitHub Pages stage changes what it copies (addresses, the page's name) and adds its own files
 *  (CNAME, .nojekyll), so what it would push passes the gate too, before any of it is written. Every name is invented. */
const WALL = 'portal: 2\nstarter: project\ntheme: linen\npublish: { target: github-pages, repo: example/tide, url: "https://wren-halvorsen.example" }\ncopy: { title: Tidepool, headline: "What the tide keeps." }\nboards:\n  - kind: offer\n    source: { list: [{ title: Bring a bucket }] }\n'
async function built() {
  const repo = mkdtempSync(join(tmpdir(), 'portal-stagegate-')); mkdirSync(join(repo, 'portals'))
  writeFileSync(join(repo, 'kms.yaml'), 'portal: { people: people.yaml }\n'); writeFileSync(join(repo, 'people.yaml'), 'people: []\n')
  writeFileSync(join(repo, 'portals', 'tide.yaml'), WALL)
  const out = join(mkdtempSync(join(tmpdir(), 'portal-stagegate-b-')), 'o')
  await buildPortalSite({ repo, name: 'tide', audience: 'public', appDist: mkdtempSync(join(tmpdir(), 'portal-stagegate-app-')), out })
  return join(out, 'site')
}
const wall = parseWallConfig(WALL, 'tide')

describe('the GitHub Pages stage passes the gate', () => {
  it('a name in a file only the stage writes (its CNAME) refuses the stage, and nothing is staged', async () => {
    const site = await built(), out = join(mkdtempSync(join(tmpdir(), 'portal-stagegate-o-')), 'dry')
    const check = pageCheckOf({ people: [{ handle: 'wren-h', title: 'Wren Halvorsen', full_name: 'Wren Halvorsen', consent_status: 'unasked', roles: [] }] } as never)
    expect(() => stageGithubPages({ wall, site, out, check })).toThrow(/CNAME/)
    expect(existsSync(out)).toBe(false)
    expect(readdirSync(join(out, '..'))).toEqual([])
  })
  it('a link in the built folder refuses the stage, naming its path, and nothing is staged (swarm A1 F5)', async () => {
    const site = await built(), away = mkdtempSync(join(tmpdir(), 'portal-stagegate-away-')), out = join(mkdtempSync(join(tmpdir(), 'portal-stagegate-o-')), 'dry')
    writeFileSync(join(away, 'note.txt'), 'Wren Halvorsen')
    symlinkSync(join(away, 'note.txt'), join(site, 'assets', 'note.txt'))
    expect(() => stageGithubPages({ wall, site, out, check: () => {} })).toThrow(/assets\/note\.txt: a link/)
    expect(existsSync(out)).toBe(false)
  })
  it('what it stages is files, never a link', async () => {
    const site = await built(), out = join(mkdtempSync(join(tmpdir(), 'portal-stagegate-o-')), 'dry')
    const m = stageGithubPages({ wall, site, out, check: () => {} })
    for (const f of m.files) expect(lstatSync(join(out, 'pages', f.path)).isSymbolicLink(), f.path).toBe(false)
  })
  it('with nothing to refuse, it is staged whole, with nothing left beside it', async () => {
    const site = await built(), out = join(mkdtempSync(join(tmpdir(), 'portal-stagegate-o-')), 'dry')
    const m = stageGithubPages({ wall, site, out, check: () => {} })
    expect(m.files.map(f => f.path)).toContain('CNAME')
    expect(readdirSync(join(out, '..'))).toEqual(['dry'])
  })
  it('says how many staged files the gate did not read, not being text, in its manifest and its summary (0.4.1, item 4)', async () => {
    const site = await built(), out = join(mkdtempSync(join(tmpdir(), 'portal-stagegate-o-')), 'dry')
    writeFileSync(join(site, 'assets', 'mark.png'), new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d, 0xff, 0xfe]))
    writeFileSync(join(site, 'portal.html'), readFileSync(join(site, 'portal.html'), 'utf8').replace('</body>', '<img src="assets/mark.png" alt=""></body>'))
    const m = stageGithubPages({ wall, site, out, check: () => {} })
    const strict = new TextDecoder('utf-8', { fatal: true }), notText = m.files.filter(f => { const b = readFileSync(join(out, 'pages', f.path)); if (b.includes(0)) return true; try { strict.decode(b); return false } catch { return true } }).length
    expect(m.files.map(f => f.path)).toContain('assets/mark.png')
    expect(notText).toBeGreaterThan(0)
    expect(m.notRead).toBe(notText)
    expect(readFileSync(join(out, 'manifest.md'), 'utf8')).toContain(notTextLine(notText)!)
    const bare = stageGithubPages({ wall, site, out: join(mkdtempSync(join(tmpdir(), 'portal-stagegate-o-')), 'dry') })
    expect(bare.notRead, 'no gate, no count').toBeUndefined()
  })
})
