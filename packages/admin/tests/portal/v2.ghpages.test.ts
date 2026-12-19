import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parseWallConfig } from '@org-os/portals/shape'
import { WORDS } from '@org-os/portals/words'
import { stageGithubPages } from '../../server/portal/v2/targets/githubPages.ts'
import { mkdtempSync } from './made.ts'

const wall = (extra = '') => parseWallConfig(`portal: 2\nstarter: project\ntheme: plain\ncopy: { title: org-os, headline: H }\nboards:\n  - kind: offer\n    source: { list: [{ title: A }] }\n${extra}`, 'org-os')
/** A built wall site as buildWallSite leaves it (out/site). */
function site() {
  const dir = mkdtempSync(join(tmpdir(), 'portal-built-'))
  mkdirSync(join(dir, 'assets')); mkdirSync(join(dir, 'api'))
  writeFileSync(join(dir, 'portal.html'), '<!doctype html><title>org-os</title><link rel="stylesheet" crossorigin href="/assets/index-abc.css"><p>the wall</p>')
  writeFileSync(join(dir, 'assets', 'index-abc.css'), '@font-face{font-family:G;src:url(/assets/g.woff2) format("woff2")}body{}')
  writeFileSync(join(dir, 'assets', 'g.woff2'), 'font')
  writeFileSync(join(dir, 'assets', 'index-abc.js'), 'console.log(1)')
  writeFileSync(join(dir, 'assets', 'unused.woff2'), 'font')
  writeFileSync(join(dir, 'api', 'portal.json'), '{"name":"org-os","boards":[]}')
  writeFileSync(join(dir, '_headers'), '/*\n  Referrer-Policy: no-referrer\n')
  writeFileSync(join(dir, 'robots.txt'), 'User-agent: *\nAllow: /\n')
  return dir
}
const out = () => join(mkdtempSync(join(tmpdir(), 'portal-pages-')), 'dry')
const sha = (p: string) => createHash('sha256').update(readFileSync(p)).digest('hex')

describe('the github-pages target, a dry run', () => {
  it('stages what would leave, and a manifest of it, in a temp folder only', () => {
    const o = out()
    const m = stageGithubPages({ wall: wall('publish: { target: github-pages, repo: example/org-os-portal, url: "https://example.github.io/org-os-portal/" }\n'), site: site(), out: o, now: '2026-11-28T05:00:00Z' })
    // the manifest names the address in its one kept form, as the record does (p7D, 16 Dec 2026)
    expect(m).toMatchObject({ target: 'github-pages', portal: 'org-os', repo: 'example/org-os-portal', branch: 'gh-pages', url: 'https://example.github.io/org-os-portal', named: true, dryRun: true, at: '2026-11-28T05:00:00Z' })
    expect(m.files.map(f => f.path)).toEqual(['.nojekyll', 'assets/g.woff2', 'assets/index-abc.css', 'index.html', 'robots.txt'])
    expect(m.leftOut).toEqual([
      { path: '_headers', why: 'GitHub Pages does not read it' }, { path: 'api/portal.json', why: 'the page already holds what it says' },
      { path: 'assets/index-abc.js', why: 'the page does not use it' }, { path: 'assets/unused.woff2', why: 'the page does not use it' },
    ])
    for (const f of m.files) { expect(f.sha256).toBe(sha(join(o, 'pages', f.path))); expect(f.bytes).toBe(readFileSync(join(o, 'pages', f.path)).length) }
    expect(readFileSync(join(o, 'pages', 'index.html'), 'utf8')).toContain('the wall')
    expect(JSON.parse(readFileSync(join(o, 'manifest.json'), 'utf8'))).toEqual(m)
    expect(readFileSync(join(o, 'manifest.md'), 'utf8')).toMatch(/^# What would leave: org-os → example\/org-os-portal \(gh-pages\)/)
    expect(readdirSync(o).sort()).toEqual(['manifest.json', 'manifest.md', 'pages'])
  })
  it('writes a CNAME for an address of its own, and none on github.io', () => {
    const o = out()
    const m = stageGithubPages({ wall: wall('publish: { target: github-pages, repo: example/org-os-portal, url: "https://portal.example.org/" }\n'), site: site(), out: o })
    expect(m.files.map(f => f.path)).toContain('CNAME')
    expect(readFileSync(join(o, 'pages', 'CNAME'), 'utf8')).toBe('portal.example.org\n')
  })
  it('a wall that names no repository yet is staged against a placeholder, and the manifest says so', () => {
    const m = stageGithubPages({ wall: wall(), site: site(), out: out() })
    expect(m).toMatchObject({ named: false, repo: '<owner>/<public-repository>', url: 'https://<owner>.github.io/<public-repository>/' })
    expect(m.note).toContain('names no public repository yet')
  })
  it('refuses a wall whose publish is an address alone, in the engine\'s own sentence: the page is the group\'s to host there (portals 0.3.0)', () => {
    const w = wall('publish: { url: "https://example.org/org-os/" }\n')
    expect(() => stageGithubPages({ wall: w, site: site(), out: out() })).toThrow(`portals/org-os.yaml: ${WORDS.en.addressOnly('https://example.org/org-os')}`)
  })
  it('the well-known file leaves only for an address that is its domain\'s root; a project page gets the exact address instead (p7D, 16 Dec 2026)', () => {
    const MINE = 'at://did:plc:aaaaaaaaaaaaaaaaaaaaaaaa/site.standard.publication/3mabcdefghijk'
    const withFile = () => { const d = site(); mkdirSync(join(d, '.well-known')); writeFileSync(join(d, '.well-known', 'site.standard.publication'), MINE); return d }
    const project = stageGithubPages({ wall: wall(`publish: { target: github-pages, repo: example/org-os-portal, url: "https://example.github.io/org-os-portal/" }\npublication: "${MINE}"\n`), site: withFile(), out: out() })
    const at = 'https://example.github.io/.well-known/site.standard.publication/org-os-portal'
    expect(project.files.map(f => f.path)).not.toContain('.well-known/site.standard.publication')
    expect(project.leftOut).toContainEqual({ path: '.well-known/site.standard.publication', why: WORDS.en.wellKnownElsewhere(at, MINE) })
    expect(project.wellKnown).toEqual({ at, inPages: false, holds: MINE })
    expect(project.record?.value.url).toBe('https://example.github.io/org-os-portal')
    const o = out()
    const own = stageGithubPages({ wall: wall(`publish: { target: github-pages, repo: example/org-os-portal, url: "https://portal.example.org/" }\npublication: "${MINE}"\n`), site: withFile(), out: o })
    expect(own.files.map(f => f.path)).toContain('.well-known/site.standard.publication')
    expect(readFileSync(join(o, 'pages', '.well-known', 'site.standard.publication'), 'utf8')).toBe(MINE)
    expect(own.wellKnown).toEqual({ at: 'https://portal.example.org/.well-known/site.standard.publication', inPages: true, holds: MINE })
    expect(own.record?.value.url).toBe('https://portal.example.org')
    expect(readFileSync(join(o, 'manifest.md'), 'utf8')).toContain('https://portal.example.org/.well-known/site.standard.publication')
  })
  it('refuses an own domain with a path, and a github.io address that is no owner\'s site nor a project\'s (GitHub serves an own domain at its root; p7D, 16 Dec 2026)', () => {
    const at = (url: string) => wall(`publish: { target: github-pages, repo: example/org-os-portal, url: "${url}" }\n`)
    for (const url of ['https://portal.example.org/commons', 'https://portal.example.org/groups/commons/']) {
      const o = out()
      expect(() => stageGithubPages({ wall: at(url), site: site(), out: o })).toThrow(/is served at that domain's root: give https:\/\/portal\.example\.org/)
      expect(existsSync(o)).toBe(false)
    }
    expect(() => stageGithubPages({ wall: at('https://example.github.io/org-os-portal/more'), site: site(), out: out() })).toThrow(/a github\.io address is <owner>\.github\.io itself or <owner>\.github\.io\/<repository>/)
    // the swarm's read N, F8 (p7D, 16 Dec 2026): the host by its name, never with its port; one owner label before github.io
    for (const url of ['https://a.b.github.io/', 'https://a.b.github.io/org-os-portal', 'https://github.io/']) expect(() => stageGithubPages({ wall: at(url), site: site(), out: out() })).toThrow(/a github\.io address is <owner>\.github\.io itself or <owner>\.github\.io\/<repository>/)
    for (const url of ['https://example.github.io:8443/', 'https://portal.example.org:8443/']) expect(() => stageGithubPages({ wall: at(url), site: site(), out: out() })).toThrow(/GitHub Pages serves no port: give the address without :8443/)
    for (const url of ['https://portal.example.org/', 'https://example.github.io/', 'https://example.github.io/org-os-portal']) expect(() => stageGithubPages({ wall: at(url), site: site(), out: out() })).not.toThrow()
  })
  it('refuses a members wall: GitHub Pages cannot gate', () => {
    const o = out()
    expect(() => stageGithubPages({ wall: wall('audience: members\n'), site: site(), out: o })).toThrow('members portal')
    expect(existsSync(o)).toBe(false)
  })
  it('refuses a folder that is not empty, and a site with no page', () => {
    const o = out(); mkdirSync(o); writeFileSync(join(o, 'x'), '1')
    expect(() => stageGithubPages({ wall: wall(), site: site(), out: o })).toThrow('not empty')
    expect(() => stageGithubPages({ wall: wall(), site: mkdtempSync(join(tmpdir(), 'empty-')), out: out() })).toThrow('no portal.html')
  })
})

/** Explore and a page named from an ordinary profile (0.4.3, Q21 x Explore, ruled by p7D on 19 Dec 2026): the stage is told
 *  by the build it stages which case held; for a page named from its account's ordinary profile the record's showInDiscover
 *  is true only where the file says listed: true, and the manifest says which case held and why. */
describe('the github-pages target and a page named from an ordinary profile (0.4.3)', () => {
  const at = 'publish: { target: github-pages, repo: example/org-os-portal, url: "https://example.github.io/org-os-portal/" }\n'
  it('named from the ordinary profile, the file silent: not listed, and the manifest says why', () => {
    const o = out(), m = stageGithubPages({ wall: wall(at), site: site(), out: o, named: 'ordinary' })
    expect(m.record!.value.preferences.showInDiscover).toBe(false)
    expect(m.listed).toBe(WORDS.en.listing(true, false))
    expect(readFileSync(join(o, 'manifest.md'), 'utf8')).toContain(WORDS.en.listing(true, false))
  })
  it('with listed: true it is listed; without the ordinary profile, as before', () => {
    expect(stageGithubPages({ wall: wall(at + 'listed: true\n'), site: site(), out: out(), named: 'ordinary' }).record!.value.preferences.showInDiscover).toBe(true)
    const m = stageGithubPages({ wall: wall(at), site: site(), out: out() })
    expect(m.record!.value.preferences.showInDiscover).toBe(true)
    expect(m.listed).toBe(WORDS.en.listing(false, true))
  })
})
