import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { WallPage } from '../../app/src/portal/wall/WallPage.tsx'
import { whyOf } from '../../server/portal/v2/membrane.ts'
import { dryRunWall } from '../../server/portal/v2/publishWall.ts'
import { parseWallConfig } from '../../server/portal/v2/shape.ts'
import { stageGithubPages } from '../../server/portal/v2/targets/githubPages.ts'
import { buildWall } from '../../server/portal/v2/wall.ts'
import { builtSite, buildPortalSite } from '../../server/portal/site.ts'
import { mkdtempSync } from './made.ts'

const M = 'PRIVATE-MARKER'
const HEAD = 'portal: 2\nstarter: network\ntheme: plain\ncopy: { title: T, headline: H. }\nboards:\n'
const OPEN = '  - kind: links\n    source: { list: [{ title: Public link, href: "https://example.org/1" }] }\n'
const MEMBER = '  - kind: list\n    layer: member\n    heading: Decisions\n    source: { members: decisions }\n'
const FILE = HEAD + OPEN + MEMBER
const DECISIONS = `- title: "${M} a decision"\n  text: "${M} what was settled"\n  date: "2026-11-20"\n  href: "https://example.org/${M}"\n  votes: "${M}"\n  person: "${M} name"\n`
function repo(priv = DECISIONS, name = 'decisions.yaml') {
  const r = mkdtempSync(join(tmpdir(), 'portal-layers-'))
  mkdirSync(join(r, 'portals')); mkdirSync(join(r, 'private', 'portal'), { recursive: true })
  writeFileSync(join(r, 'portals', 'net.yaml'), FILE); writeFileSync(join(r, 'private', 'portal', name), priv)
  return r
}
const offline = (() => { throw new Error('no fetch') }) as unknown as typeof fetch
const dist = () => { const d = mkdtempSync(join(tmpdir(), 'portal-ld-')); writeFileSync(join(d, 'index.html'), '<!doctype html><html lang="en"><head><title>x</title></head><body><div id="root"></div></body></html>'); return d }
const out = () => join(mkdtempSync(join(tmpdir(), 'portal-lo-')), 'o')
const files = (d: string): string[] => readdirSync(d).flatMap(n => { const p = join(d, n); return statSync(p).isDirectory() ? files(p) : [p] })
const site = (r: string, audience: 'public' | 'members', o = out()) => buildPortalSite({ repo: r, name: 'net', audience, appDist: dist(), out: o, fetch: offline }).then(() => o)

describe('a members\' board, in the file', () => {
  const bad = (b: string, why: string) => expect(() => parseWallConfig(HEAD + b, 'net'), b).toThrow(why)
  it('reads only the private file or a public calendar; its items are never in the portal file', () => {
    bad('  - kind: list\n    layer: member\n    source: { list: [{ title: A }] }\n', 'a members\' board reads members or calendar')
    bad('  - kind: cards\n    layer: member\n    source: { portals: [x] }\n', 'a members\' board reads members or calendar')
    expect(parseWallConfig(HEAD + '  - kind: calls\n    layer: member\n    source: { calendar: "https://cal.example/a.ics" }\n', 'net').boards[0]!.layer).toBe('member')
  })
  it('no board anyone sees may read the private file', () => bad('  - kind: list\n    source: { members: decisions }\n', 'only a board with layer: member reads members'))
  it('no list of people or groups is one', () => {
    for (const k of ['members', 'networks', 'facts', 'globe', 'record']) bad(`  - kind: ${k}\n    layer: member\n    source: { members: decisions }\n`, 'is not a kind a members\' board may be')
  })
  it('the layer is member or not there; a file name cannot leave its folder', () => {
    bad('  - kind: list\n    layer: anyone\n    source: { members: decisions }\n', 'must be one of member')
    for (const n of ['../x', 'a/b', '/etc/x', 'A', '']) bad(`  - kind: list\n    layer: member\n    source: { members: "${n}" }\n`, 'boards[0].source.members')
  })
})

describe('two builds of one wall', () => {
  it('the public build drops the board before its source is read', async () => {
    let read = 0
    const members = () => { read++; throw new Error('a members\' source was read') }
    const m = await buildWall(repo(), parseWallConfig(FILE, 'net'), { fetch: offline, members })
    expect(m.boards.map(b => b.heading)).toEqual(['Links'])
    expect(read).toBe(0)
    expect(JSON.stringify(m) + renderToString(createElement(WallPage, { model: m }))).not.toContain('Decisions')
    await expect(buildWall(repo(), parseWallConfig(FILE, 'net'), { fetch: offline, members, audience: 'members' })).rejects.toThrow('a members\' source was read')
  })
  it('a build that is not told who it is for is the public one', async () => {
    expect(JSON.stringify(await buildWall(repo(), parseWallConfig(FILE, 'net'), { fetch: offline }))).not.toContain(M)
  })
  it('the members\' build has the board, display fields only, admitted for members', async () => {
    const m = await buildWall(repo(), parseWallConfig(FILE, 'net'), { fetch: offline, audience: 'members' })
    expect(m.boards.map(b => b.heading)).toEqual(['Links', 'Decisions'])
    expect(m.boards[1]!.items).toEqual([{ title: `${M} a decision`, text: `${M} what was settled`, date: '2026-11-20', href: `https://example.org/${M}` }])
    expect(whyOf(m.boards[1]!.items[0]!)).toBe('for members only')
    expect(m.audience).toBe('members')
  })
  it('nothing of it is in any file of the public site', async () => {
    const o = await site(repo(), 'public')
    for (const f of files(o)) expect(readFileSync(f, 'utf8'), f).not.toMatch(new RegExp(`${M}|Decisions|private/portal`))
  })
  it('the members\' site is behind the login and not indexed, and its page has the board', async () => {
    const o = await site(repo(), 'members')
    expect(readFileSync(join(o, 'functions', '_middleware.js'), 'utf8')).toContain('const MEMBERS = true')
    expect(readFileSync(join(o, 'site', '_headers'), 'utf8')).toMatch(/noindex/)
    expect(builtSite(o).page).toContain(`${M} a decision`)
    for (const f of files(join(o, 'site'))) expect(readFileSync(f, 'utf8'), f).not.toContain(M)
  })
})

describe('publishing', () => {
  it('a members\' build is refused by GitHub Pages, whatever its file says', async () => {
    const r = repo(), o = await site(r, 'members')
    expect(() => stageGithubPages({ wall: parseWallConfig(FILE, 'net'), site: join(o, 'site'), out: out() })).toThrow('members')
  })
  it('the dry run stages the public build: nothing for members leaves', async () => {
    const o = out()
    await dryRunWall({ repo: repo(), name: 'net', appDist: dist(), out: o, fetch: offline })
    expect(existsSync(join(o, 'dry', 'pages', 'index.html'))).toBe(true)
    for (const f of files(o)) expect(readFileSync(f, 'utf8'), f).not.toContain(M)
  })
})

describe('the private file', () => {
  const build = (r: string) => buildWall(r, parseWallConfig(FILE, 'net'), { fetch: offline, audience: 'members' })
  it('is left out when there is none', async () => { expect((await build(repo(DECISIONS, 'other.yaml'))).boards.map(b => b.heading)).toEqual(['Links']) })
  it('is refused when it is a link to somewhere else', async () => {
    const r = repo(DECISIONS, 'other.yaml'), elsewhere = join(mkdtempSync(join(tmpdir(), 'portal-else-')), 'x.yaml')
    writeFileSync(elsewhere, DECISIONS); symlinkSync(elsewhere, join(r, 'private', 'portal', 'decisions.yaml'))
    await expect(build(r)).rejects.toThrow('private/portal')
  })
  it('that is not a list, or not YAML, stops the members\' build without repeating what it holds', async () => {
    for (const bad of [`title: ${M}`, `- [${M}`, `- ${M}`, `- { text: ${M} }`, `- { title: [${M}] }`, `- title: ${M}\n- ${M}`]) {
      const said = await build(repo(bad)).then(() => 'built', e => String((e as Error).message))
      expect(said, bad).toContain('private/portal/decisions.yaml')
      expect(said.includes(M), bad).toBe(false)
    }
  })
})
