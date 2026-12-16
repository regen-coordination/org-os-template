import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative } from 'node:path'
import { Hono } from 'hono'
import { describe, expect, it } from 'vitest'
import { HttpError } from '../../server/errors.ts'
import { mountWalls } from '../../server/portal/v2/hubRoutes.ts'
import { buildPortalSite, pageCheckOf } from '../../server/portal/site.ts'
import { parseWallConfig } from '@org-os/portals/shape'
import { stageGithubPages } from '../../server/portal/v2/targets/githubPages.ts'
import { mkdtempSync } from './made.ts'

/** A library's own subject pages in the Hub (swarm V 2 and 10, U F5; p7D, 16 Dec 2026): on GitHub Pages every link of the
 *  staged folder finds its file, a subject's page included; the Hub's preview opens a subject's page as it opens a board's;
 *  and a page the Hub refuses says which file and which kind of place. Every name, note and address is invented. */
const offline = (() => { throw new Error('no fetch') }) as unknown as typeof fetch
const NOW = '2026-11-20T00:00:00.000Z'
const note = (id: string, o: object = {}) => ({ id, title: `Own note ${id}`, public_use: 'reviewed-for-explanation', maturity: 'reviewed', ai_assisted: false, last_reviewed: NOW, ...o })
function own(extra: object[] = []) {
  const r = mkdtempSync(join(tmpdir(), 'portal-subj-'))
  for (const d of ['data/kb', 'public/api', 'portals', 'private']) mkdirSync(join(r, d), { recursive: true })
  writeFileSync(join(r, 'kms.yaml'), 'portal: { people: private/people.yaml }\npublish: { base_url: "https://lib.example" }\n')
  writeFileSync(join(r, 'private', 'people.yaml'), 'people:\n  - { handle: zed-h, title: Zed Quillon, full_name: Zed Quillon, consent_status: unasked, roles: [] }\n')
  const notes = [note('1', { domain: 'lower-valley' }), note('2', { domain: 'lower-valley' }), note('3', { domain: 'estuary' }), ...extra]
  writeFileSync(join(r, 'data', 'kb', 'encyclopedia-entry.yaml'), JSON.stringify({ entries: Object.fromEntries(notes.map((n, i) => [`n${i}`, n])) }))
  writeFileSync(join(r, 'public', 'api', 'encyclopedia-entry.json'), JSON.stringify({ items: notes }))
  return r
}
const FILE = `portal: 2\nstarter: library\ntheme: linen\ncopy: { title: Riverbend Library, headline: H. }\nboards:\n  - { kind: collections, heading: Its subjects, source: { library: { own: true, subjects: 3, limit: 2 } } }\n`
async function built(repo: string, text = FILE) {
  writeFileSync(join(repo, 'portals', 'x.yaml'), text)
  const app = mkdtempSync(join(tmpdir(), 'portal-subj-a-')), out = join(mkdtempSync(join(tmpdir(), 'portal-subj-o-')), 'o')
  mkdirSync(join(app, 'assets')); writeFileSync(join(app, 'assets', 'i.css'), 'x{}'); writeFileSync(join(app, 'index.html'), '<!doctype html><html lang="en"><head><title>x</title></head><body><div id="root"></div></body></html>')
  await buildPortalSite({ repo, name: 'x', audience: 'public', appDist: app, out, fetch: offline } as never)
  return out
}
const walk = (d: string): string[] => readdirSync(d).flatMap(f => statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)])

describe('a subject\'s own page on GitHub Pages (swarm V 2)', () => {
  it('every link of every staged page finds its file, and a subject\'s page leads back to index.html', async () => {
    const out = await built(own()), site = join(out, 'site')
    expect(readdirSync(site)).toContain('board-1-1.html')
    const staged = join(mkdtempSync(join(tmpdir(), 'portal-subj-s-')), 'o')
    stageGithubPages({ wall: parseWallConfig(FILE, 'x'), site, out: staged })
    const pages = join(staged, 'pages'), html = walk(pages).filter(f => f.endsWith('.html'))
    expect(html.map(f => relative(pages, f)).sort()).toEqual(expect.arrayContaining(['board-1-1.html', 'board-1-2.html', 'index.html']))
    for (const f of html) {
      const t = readFileSync(f, 'utf8')
      for (const m of t.matchAll(/href="([^"#:]+\.html)(#[^"]*)?"/g)) expect(existsSync(join(pages, m[1]!)), `${relative(pages, f)} → ${m[1]}`).toBe(true)
      expect(t, relative(pages, f)).not.toContain('portal.html')
    }
    expect(readFileSync(join(pages, 'board-1-1.html'), 'utf8')).toContain('href="index.html#board-1"')
  })
})

describe('the Hub\'s preview of a subject\'s own page (swarm V 10)', () => {
  it('opens it under the address its tile names, leading back to the preview', async () => {
    const repo = own(); writeFileSync(join(repo, 'portals', 'x.yaml'), FILE)
    const app = new Hono(); app.onError((e, c) => c.json({ error: e.message }, (e instanceof HttpError ? e.status : 500) as 400))
    mountWalls(app, { repo, state: join(repo, '..', 's'), appDist: join(repo, 'none'), fetch: offline } as never)
    const preview = await (await app.request('/api/walls/x/preview')).text()
    expect(preview).toContain('href="board-1-1.html"')
    const r = await app.request('/api/walls/x/board-1-1.html'), t = await r.text()
    expect(r.status, t.slice(0, 200)).toBe(200)
    expect(t).toContain('Own note 1')
    expect(t).toContain('href="preview#board-1"')
    expect((await app.request('/api/walls/x/board-1-9.html')).status).toBe(404)
  })
})

describe('the Hub\'s page check says which file and which kind of place (swarm U, F5)', () => {
  const check = pageCheckOf({ people: [{ handle: 'zed-h', title: 'Zed Quillon', full_name: 'Zed Quillon' }] })
  it('a subject\'s page that would name somebody is refused as that file, its links and words counted, never the name', () => {
    const err = (() => { try { check('<h1>Estuary</h1><p>Zed Quillon</p><a href="https://kb.example/zed-quillon">x</a>', 'board-1-2.html') } catch (e) { return e as Error } })()
    expect(err?.message).toContain("a person's name in board-1-2.html: in its words (1), in links (1)")
    expect(err?.message).not.toMatch(/quillon/i)
  })
  it('the page itself is portal.html where no file is named, and a page without the name passes', () => {
    expect(() => check('<p title="by Zed Quillon">x</p>')).toThrow("a person's name in portal.html: in other attributes (1)")
    expect(() => check('<p>Estuary</p>', 'board-1-1.html')).not.toThrow()
  })
})
