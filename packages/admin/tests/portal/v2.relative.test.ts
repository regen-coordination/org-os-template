import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'
import { drawsReadGroups, parseWallConfig } from '@org-os/portals/shape'
import { HEADERS } from '@org-os/portals/site'
import { relativeAddresses, stageGithubPages } from '../../server/portal/v2/targets/githubPages.ts'
import { buildStarters, type Built } from './starters-built.ts'
import { mkdtempSync } from './made.ts'

/** 0.3.2 (p7D, 16 Dec 2026): a look's addresses are made in one place, the engine; the GitHub Pages stage makes the rest
 *  (the Hub's own skins) work from any folder, as the screen build did alone before. Every page here is invented. */
const walk = (dir: string, rel = ''): string[] => readdirSync(join(dir, rel), { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(dir, `${rel}${e.name}/`) : [`${rel}${e.name}`])
let built: Built[] = []
beforeAll(async () => { built = await buildStarters(mkdtempSync) }, 120_000)

describe('the six starters, built alike for the engine and the Hub', () => {
  it('this folder\'s copy of the starters\' build is the engine\'s, byte for byte (read, not imported)', () => {
    expect(readFileSync(new URL('./starters-built.ts', import.meta.url), 'utf8')).toBe(readFileSync(new URL('../../../portals/tests/v2/starters-built.ts', import.meta.url), 'utf8'))
  })
})

describe('relativeAddresses over a page the engine wrote', () => {
  it('changes no byte of any page or sheet, in each of the six starters', () => {
    const changed: string[] = []
    for (const b of built) {
      const files = walk(b.site)
      for (const rel of files.filter(f => /\.(html|css)$/.test(f))) {
        const text = readFileSync(join(b.site, rel), 'utf8')
        if (relativeAddresses(rel, text, f => files.includes(f)) !== text) changed.push(`${b.starter} ${rel}`)
      }
    }
    expect(built).toHaveLength(6)
    expect(changed).toEqual([])
  })
})

describe('the stage\'s own folder: every address relative, and there, for a look and a Hub skin (the screen build\'s check)', () => {
  const skin = () => {
    const dir = mkdtempSync(join(tmpdir(), 'portal-built-')); mkdirSync(join(dir, 'assets'))
    writeFileSync(join(dir, 'portal.html'), '<!doctype html><title>org-os</title><link rel="stylesheet" crossorigin href="/assets/index-abc.css"><script type="module" crossorigin src="/assets/index-abc.js"></script><p>the wall</p>')
    writeFileSync(join(dir, 'assets', 'index-abc.css'), '@font-face{font-family:G;src:url(/assets/g.woff2) format("woff2")}body{}')
    writeFileSync(join(dir, 'assets', 'g.woff2'), 'font'); writeFileSync(join(dir, 'assets', 'index-abc.js'), 'console.log(1)')
    writeFileSync(join(dir, '_headers'), HEADERS.public); mkdirSync(join(dir, 'api')); writeFileSync(join(dir, 'api', 'portal.json'), '{"audience":"public","name":"org-os"}')
    return dir
  }
  const wall = (theme: string) => parseWallConfig(`portal: 2\nstarter: project\ntheme: ${theme}\ncopy: { title: org-os, headline: H }\npublish: { target: github-pages, repo: example/commons, url: "https://example.github.io/commons" }\nboards:\n  - kind: offer\n    source: { list: [{ title: A }] }\n`, 'org-os')
  const check = (folder: string) => {
    const files = walk(folder), bad: string[] = []
    for (const f of files.filter(x => /\.(html|css)$/.test(x))) {
      const t = readFileSync(join(folder, f), 'utf8')
      const refs = [...t.matchAll(/\s(?:href|src)="([^"#][^"]*)"/g), ...t.matchAll(/url\((['"]?)([^)'"]+)\1\)/g)].map(m => m[2] ?? m[1]!).filter(u => !/^(https:|data:|mailto:)/.test(u))
      for (const u of refs) if (u.startsWith('/') || !existsSync(join(folder, f, '..', u.split(/[?#]/)[0]!))) bad.push(`${f}: ${u}`)
    }
    return bad
  }
  it('a page in one of the Hub\'s own skins, at a project page', () => {
    const o = join(mkdtempSync(join(tmpdir(), 'portal-pages-')), 'dry')
    stageGithubPages({ wall: wall('plain'), site: skin(), out: o })
    expect(check(join(o, 'pages'))).toEqual([])
    expect(readFileSync(join(o, 'pages', 'index.html'), 'utf8')).toContain('href="assets/index-abc.css"')
  })
  it('each starter the stage takes as built (a file that draws other groups needs its leave_off first), at a project page: the stage changes none of the engine\'s bytes', () => {
    const staged: string[] = []
    for (const b of built) {
      const o = join(mkdtempSync(join(tmpdir(), 'portal-pages-')), 'dry')
      const w = parseWallConfig(readFileSync(b.file, 'utf8').replace(/^publish: .*$/m, 'publish: { target: github-pages, repo: example/commons, url: "https://example.github.io/commons" }'), 'tidepool')
      if (drawsReadGroups(w)) continue
      // the starters are built as previews, and statically, with no model: the stage takes a public build only, read from
      // the model the Hub's build leaves beside it, so the copy is given one (the stage does not ship it)
      const site = join(mkdtempSync(join(tmpdir(), 'portal-pub-')), 'site'); cpSync(b.site, site, { recursive: true }); writeFileSync(join(site, '_headers'), HEADERS.public)
      mkdirSync(join(site, 'api'), { recursive: true }); writeFileSync(join(site, 'api', 'portal.json'), JSON.stringify({ audience: 'public', name: w.name, ...(w.leaveOff ? { leaveOff: w.leaveOff } : {}) }))
      stageGithubPages({ wall: w, site, out: o })
      expect(check(join(o, 'pages')), b.starter).toEqual([])
      expect(readFileSync(join(o, 'pages', 'index.html'), 'utf8'), b.starter).toBe(readFileSync(join(site, 'portal.html'), 'utf8'))
      for (const f of walk(join(o, 'pages')).filter(x => x.endsWith('.css'))) expect(readFileSync(join(o, 'pages', f), 'utf8'), `${b.starter} ${f}`).toBe(readFileSync(join(site, f), 'utf8'))
      staged.push(b.starter)
    }
    // the group starter draws other groups as a collection does, so its file needs its leave_off before it is staged
    expect(staged).toEqual(['library', 'group-account', 'project'])
  })
})
