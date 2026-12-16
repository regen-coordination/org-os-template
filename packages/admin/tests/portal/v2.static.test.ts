import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'
import { buildPortalSite } from '../../server/portal/site.ts'
import { parsePortalArgs } from '../../scripts/portal.ts'
import { mkdtempSync } from './made.ts'

/** A public wall shown by a link before it is published (3 Dec 2026, ship-portals Q2): plain static files, with no Function
 *  beside them, served by any host as they are. Every name and address is invented. */
const URL_ = 'https://forge.example/commons/issues/new'
const WORDS = 'To be left off, or to change how your group is described: open an issue on the commons repository, or say so on the call.'
const LINK = 'open an issue on the commons repository'
const HEAD = 'portal: 2\nstarter: network\ntheme: plain\ncopy: { title: A commons, eyebrow: "A preview, not published", headline: H. }\n'
const BOARDS = 'boards:\n  - kind: cards\n    heading: Organisations\n    source: { list: [{ title: Alder Group, text: "Its own words.", href: "https://alder.example/" }] }\n'
const LEAVE = `leave_off: "${URL_}"\n`
const WORDED = `${LEAVE}leave_off_words: { text: "${WORDS}", link: "${LINK}" }\n`

const offline = (() => { throw new Error('no fetch') }) as unknown as typeof fetch
const dist = () => { const d = mkdtempSync(join(tmpdir(), 'portal-pl-d-')); writeFileSync(join(d, 'index.html'), '<!doctype html><html lang="en"><head><title>x</title><script type="module" src="/assets/i.js"></script></head><body><div id="root"></div></body></html>'); return d }
function repo(file: string) { const r = mkdtempSync(join(tmpdir(), 'portal-pl-r-')); mkdirSync(join(r, 'portals')); writeFileSync(join(r, 'portals', 'c.yaml'), file); return r }
const files = (d: string): string[] => readdirSync(d).flatMap(n => { const p = join(d, n); return statSync(p).isDirectory() ? files(p) : [p] })
const build = async (file: string, o: { preview?: boolean; static?: boolean; audience?: 'public' | 'members' } = {}) => {
  const out = join(mkdtempSync(join(tmpdir(), 'portal-pl-o-')), 'o')
  await buildPortalSite({ repo: repo(file), name: 'c', audience: o.audience ?? 'public', preview: o.preview ?? true, ...(o.static ? { static: true } : {}), appDist: dist(), out, fetch: offline })
  return out
}

describe('a public wall built as plain static files', () => {
  it('built as plain static files: no Function beside the site, and the page answers at the root', async () => {
    const out = await build(HEAD + WORDED + BOARDS, { static: true })
    expect(existsSync(join(out, 'functions'))).toBe(false)
    expect(files(out).map(f => relative(out, f)).filter(f => !f.startsWith('site/'))).toEqual([])
    expect(readFileSync(join(out, 'site', 'index.html'), 'utf8')).toBe(readFileSync(join(out, 'site', 'portal.html'), 'utf8'))
    expect(readFileSync(join(out, 'site', 'robots.txt'), 'utf8')).toBe('User-agent: *\nDisallow: /\n')
  })

  it('holds only what the page uses: its stylesheet and what that names, not the app\'s script, not a font nobody names, not the model', async () => {
    const d = mkdtempSync(join(tmpdir(), 'portal-st-d-')); mkdirSync(join(d, 'assets'))
    writeFileSync(join(d, 'index.html'), '<!doctype html><html lang="en"><head><title>x</title><script type="module" src="/assets/app.js"></script><link rel="stylesheet" href="/assets/s.css"></head><body><div id="root"></div></body></html>')
    writeFileSync(join(d, 'assets', 'app.js'), 'the app'); writeFileSync(join(d, 'assets', 's.css'), '@font-face{src:url(/assets/f.woff2)}'); writeFileSync(join(d, 'assets', 'f.woff2'), 'f'); writeFileSync(join(d, 'assets', 'g.woff2'), 'g')
    const at = (o: { static?: boolean }) => { const out = join(mkdtempSync(join(tmpdir(), 'portal-st-o-')), 'o'); return buildPortalSite({ repo: repo(HEAD + WORDED + BOARDS), name: 'c', audience: 'public', preview: true, ...o, appDist: d, out, fetch: offline }).then(() => files(join(out, 'site')).map(f => relative(join(out, 'site'), f)).sort()) }
    expect(await at({ static: true })).toEqual(['_headers', 'assets/f.woff2', 'assets/s.css', 'index.html', 'portal.html', 'robots.txt'])
    expect(await at({})).toEqual(['_headers', 'api/portal.json', 'assets/app.js', 'assets/f.woff2', 'assets/g.woff2', 'assets/s.css', 'portal.html', 'robots.txt'])
  })

  it('a build without it keeps its Function, as before', async () => {
    expect(existsSync(join(await build(HEAD + BOARDS), 'functions', '_middleware.js'))).toBe(true)
  })

  it('only a public wall is built that way: never a members\' build, never a portal of the first shape', async () => {
    await expect(build(HEAD + BOARDS + 'audience: members\n', { static: true, preview: false, audience: 'members' })).rejects.toThrow('only a public wall')
    const old = mkdtempSync(join(tmpdir(), 'portal-pl-old-'))
    await expect(buildPortalSite({ repo: old, audience: 'public', preview: true, static: true, appDist: dist(), out: join(old, 'o'), fetch: offline })).rejects.toThrow('only a public wall')
  })

  it('the command line asks for it by name, and only for a public build', () => {
    expect(parsePortalArgs(['build', 'c', '--audience', 'public', '--preview', '--static']).static).toBe(true)
    expect(parsePortalArgs(['build', 'c', '--audience', 'public']).static).toBe(false)
    expect(() => parsePortalArgs(['build', 'c', '--static'])).toThrow('--static is a build of the public view only')
    expect(() => parsePortalArgs(['publish', 'c', '--audience', 'public', '--static'])).toThrow('--static is a build of the public view only')
  })
})

describe('the well-known file in the Hub\'s static public build (portals 0.3.0, p7D\'s ruling A(i) as amended)', () => {
  const MINE = 'at://did:plc:aaaaaaaaaaaaaaaaaaaaaaaa/site.standard.publication/3mabcdefghijk'
  const LOOK = `portal: 2\nstarter: library\ntheme: linen\npublish: { url: "https://riverbend.example/" }\npublication: "${MINE}"\ncopy: { title: Riverbend Commons, headline: What the river keeps. }\nboards:\n  - { kind: joining, source: { list: [{ title: Bring a net }] } }\n`
  it('writes the record\'s address there, as the portals command does, with the same _headers', async () => {
    const out = await build(LOOK, { static: true, preview: false })
    expect(readFileSync(join(out, 'site', '.well-known', 'site.standard.publication'), 'utf8')).toBe(MINE)
    expect(readFileSync(join(out, 'site', '_headers'), 'utf8')).toBe('/*\n  Referrer-Policy: no-referrer\n/.well-known/site.standard.publication\n  Content-Type: text/plain; charset=utf-8\n')
  })
  it('never in a preview, nor in a build that is not static', async () => {
    for (const o of [{ static: true, preview: true }, { static: false, preview: false }]) {
      const out = await build(LOOK, o)
      expect(existsSync(join(out, 'site', '.well-known'))).toBe(false)
    }
  })
})
