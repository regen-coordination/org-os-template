import { notTextLine } from '@org-os/portals/site'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Hono } from 'hono'
import { describe, expect, it } from 'vitest'
import { HttpError } from '../../server/errors.ts'
import { mountWalls } from '../../server/portal/v2/hubRoutes.ts'
import { mkdtempSync } from './made.ts'

// Build (spec 2026-11-29 §5): the public page, as it is saved, in a folder of the Hub's state and one zip of it, both holding exactly
// what a host serves; from a folder of a site as from its root; and what a first build needs, said before it is asked for.
const M = 'PRIVATE-MARKER', WALL = (o: { theme?: string; headline?: string; boards?: string; top?: string } = {}) => `portal: 2\nstarter: library\ntheme: ${o.theme ?? 'linen'}\ncopy: { title: Seed Library, headline: "${o.headline ?? 'What we know.'}" }\n${o.top ?? ''}boards:\n${o.boards ?? '  - { kind: joining, source: { list: [{ title: "Write to us", href: "https://seed.example/write" }] } }\n'}`
const MEMBER = '  - { kind: list, layer: member, heading: Decisions, source: { members: decisions } }\n', JOIN = '  - { kind: joining, source: { list: [{ title: "Write to us" }] } }\n'
function hub(files: Record<string, string> = { x: WALL() }, o: { app?: boolean; people?: string | null; off?: boolean } = {}) {
  const repo = mkdtempSync(join(tmpdir(), 'portal-br-')), appDist = mkdtempSync(join(tmpdir(), 'portal-bd-')), state = join(mkdtempSync(join(tmpdir(), 'portal-bs-')), 'state'); mkdirSync(join(repo, 'portals')); mkdirSync(join(repo, 'private', 'portal'), { recursive: true })
  writeFileSync(join(repo, 'private', 'portal', 'decisions.yaml'), `- { title: "${M} decision" }\n`)
  if (o.app !== false) { mkdirSync(join(appDist, 'assets')); writeFileSync(join(appDist, 'assets', 'index-a.css'), '@font-face{src:url(/assets/a.woff2)}'); writeFileSync(join(appDist, 'assets', 'a.woff2'), 'f'); writeFileSync(join(appDist, 'assets', 'index-a.js'), 'x'); writeFileSync(join(appDist, 'index.html'), '<!doctype html><html lang="en"><head><title>x</title><script type="module" src="/assets/index-a.js"></script><link rel="stylesheet" crossorigin href="/assets/index-a.css"></head><body><div id="root"></div></body></html>') }
  if (o.people !== null) { writeFileSync(join(repo, 'kms.yaml'), 'portal: { people: private/people.yaml }\n'); writeFileSync(join(repo, 'private', 'people.yaml'), o.people ?? 'people: []\n') }
  for (const [n, t] of Object.entries(files)) writeFileSync(join(repo, 'portals', `${n}.yaml`), t)
  const app = new Hono(); app.onError((e, c) => c.json({ error: e.message }, (e instanceof HttpError ? e.status : 500) as 400))
  mountWalls(app, { repo, state, appDist, fetch: (() => { throw new Error('no fetch') }) as never })
  const walk = (d: string, rel = ''): string[] => (existsSync(d) ? readdirSync(join(d, rel)).sort().flatMap(n => { const p = rel ? `${rel}/${n}` : n; return statSync(join(d, p)).isDirectory() ? walk(d, p) : [p] }) : [])
  const build = async (name = 'x', type = 'application/json') => { const r = await app.request(`/api/walls/${name}/build`, { method: 'POST', headers: { 'content-type': type }, body: '{}' }); const t = await r.text(); return { status: r.status, json: (t.startsWith('{') ? JSON.parse(t) : {}) as any } } // eslint-disable-line @typescript-eslint/no-explicit-any
  return { app, repo, state, build, walk, needs: async (n = 'x') => (await (await app.request(`/api/walls/${n}/needs`)).json()) as { needs: { what: string; words: string; href?: string }[] }, tree: () => walk(repo).map(f => `${f}\n${readFileSync(join(repo, f), 'utf8')}`).join('\n') }
}
const unzip = (bytes: Uint8Array) => { const d = mkdtempSync(join(tmpdir(), 'portal-bz-')), f = join(d, 'a.zip'); writeFileSync(f, bytes); const out = join(d, 'o'); execFileSync('unzip', ['-q', f, '-d', out]); return out }

describe('building', () => {
  it.each(['linen', 'atlas', 'meadow', 'commons', 'evening', 'refi', 'plain', 'house', 'bare'])('%s: the folder is in the state, holds what a host serves and nothing else, and says each file and its size', async theme => {
    const h = hub({ x: WALL({ theme }) }), before = h.tree(), r = await h.build(); expect(r.status, JSON.stringify(r.json)).toBe(200); expect(h.tree()).toBe(before)
    expect(r.json.folder.startsWith(join(h.state, 'portals', 'x'))).toBe(true); const files = h.walk(r.json.folder); expect(files).toEqual(expect.arrayContaining(['.nojekyll', 'index.html'])); expect(files.filter(f => /\.js$|manifest|portal\.json|_headers|functions|members/.test(f))).toEqual([])
    expect(r.json.files.map((f: { path: string }) => f.path).sort()).toEqual(files.sort()); for (const f of r.json.files) expect(statSync(join(r.json.folder, f.path)).size).toBe(f.bytes)
    expect(readFileSync(join(r.json.folder, 'index.html'), 'utf8')).toContain('What we know.')
  })
  it.each(['linen', 'plain'])('%s: every address inside it is relative, and is there: it works from a folder of a site, from its root and at a group’s own domain', async theme => {
    const h = hub({ x: WALL({ theme }) }), { json } = await h.build()
    for (const f of h.walk(json.folder).filter(f => /\.(html|css)$/.test(f))) {
      const t = readFileSync(join(json.folder, f), 'utf8'); const refs = [...t.matchAll(/(?:href|src)="([^"#][^"]*)"/g), ...t.matchAll(/url\((['"]?)([^)'"]+)\1\)/g)].map(m => m[2] ?? m[1]!).filter(u => !/^(https:|data:|mailto:)/.test(u)); if (f.endsWith('portal.css')) expect(refs, 'the portal sheet names no file').toEqual([]); else expect(refs.length, f).toBeGreaterThan(0)
      for (const u of refs) { expect(u.startsWith('/'), `${f}: ${u}`).toBe(false); expect(existsSync(join(json.folder, f, '..', u.split(/[?#]/)[0]!)), `${f}: ${u}`).toBe(true) }
    }
  })
  it.each(['linen', 'plain'])('%s: nothing in the page asks to be loaded across origins, which a browser refuses to a page opened from a folder', async theme => { const { json } = await hub({ x: WALL({ theme }) }).build(); const t = readFileSync(join(json.folder, 'index.html'), 'utf8'); expect(t).toContain(theme === 'plain' ? 'assets/index-a.css' : 'assets/page.css'); expect(t).not.toMatch(/crossorigin/i) })
  it('the zip holds the same files, byte for byte, .nojekyll with them', async () => {
    const h = hub(), { json } = await h.build(), r = await h.app.request(json.zip); expect(r.status).toBe(200); expect(r.headers.get('content-type')).toBe('application/zip'); expect(r.headers.get('content-disposition')).toMatch(/attachment; filename="x-\d/)
    const out = unzip(new Uint8Array(await r.arrayBuffer())); expect(h.walk(out)).toEqual(h.walk(json.folder)); for (const f of h.walk(out)) expect(readFileSync(join(out, f)).equals(readFileSync(join(json.folder, f))), f).toBe(true)
  })
  it('a members’ board is in none of it, nor in the zip, nor in what is said', async () => { const h = hub({ x: WALL({ boards: JOIN + MEMBER }) }), { json } = await h.build(); for (const f of h.walk(json.folder)) { const t = readFileSync(join(json.folder, f), 'utf8'); expect(t).not.toContain(M); expect(t).not.toContain('Decisions') } expect(JSON.stringify(json)).not.toContain(M); const out = unzip(new Uint8Array(await (await h.app.request(json.zip)).arrayBuffer())); for (const f of h.walk(out)) expect(readFileSync(join(out, f), 'utf8')).not.toContain(M) })
  it('a members’ portal is not built', async () => { const h = hub({ x: WALL({ top: 'audience: members\n' }) }); expect((await h.build()).status).toBe(400); expect(h.walk(h.state)).toEqual([]) })
  it('a name of the people file stops it, is not said, and leaves nothing', async () => { const h = hub({ x: WALL({ headline: 'A talk with Zed Quillon' }) }, { people: 'people:\n  - { handle: zed-h, title: Zed Quillon, full_name: Zed Quillon, consent_status: unasked, roles: [] }\n' }), r = await h.build(); expect(r.status).toBe(400); expect(JSON.stringify(r.json)).not.toContain('Quillon'); expect(h.walk(h.state)).toEqual([]) })
  it('what it says carries how many files the names check did not read, not being text, where any (0.4.1, item 4)', async () => {
    const { json } = await hub().build(), strict = new TextDecoder('utf-8', { fatal: true })
    const notText = (json.files as { path: string }[]).filter(f => { const b = readFileSync(join(json.folder, f.path)); if (b.includes(0)) return true; try { strict.decode(b); return false } catch { return true } }).length
    const line = notTextLine(notText)
    if (line) expect(json.said).toContain(line)
    else expect((json.said as string[]).some(l => l.includes('not read by the names check'))).toBe(false)
    expect(notText, 'the look ships a font, which is not text').toBeGreaterThan(0)
  })
  it('a board with nothing to show is said to be left out', async () => { const h = hub({ x: WALL({ boards: JOIN + '  - { kind: collections, heading: Our notes, source: { library: { own: true } } }\n' }) }); expect((await h.build()).json.said.join(' ')).toMatch(/board 2 had nothing to show/) })
  it('it keeps the last three, and takes away no folder it did not make', async () => {
    const h = hub(), home = join(h.state, 'portals', 'x'); mkdirSync(join(home, 'mine'), { recursive: true }); writeFileSync(join(home, 'mine', 'keep.txt'), 'x'); mkdirSync(join(home, '20200101T000000Z')); writeFileSync(join(home, '20200101T000000Z', 'a.txt'), 'x'); mkdirSync(join(home, 'copy of mine')); writeFileSync(join(home, 'copy of mine', '.made-by-the-hub'), '')
    const made: string[] = []; for (let i = 0; i < 5; i++) made.push((await h.build()).json.folder); expect(new Set(made).size).toBe(5); expect(made.map(f => existsSync(f))).toEqual([false, false, true, true, true]); expect(existsSync(join(home, 'mine', 'keep.txt'))).toBe(true); expect(existsSync(join(home, '20200101T000000Z', 'a.txt'))).toBe(true); expect(existsSync(join(home, 'copy of mine', '.made-by-the-hub'))).toBe(true)
  })
  it.each(['..', '..%2f..%2fx', '%2e%2e', 'nope', '20200101T000000Z'])('a zip of %j is of nothing the Hub made', async t => { const h = hub(); await h.build(); expect((await h.app.request(`/api/walls/x/builds/${t}/zip`)).status).toBeGreaterThanOrEqual(400) })
  it('a zip somebody put there is not given either', async () => { const h = hub(), at = join(h.state, 'portals', 'x', '20200101T000000Z'); await h.build(); mkdirSync(at); writeFileSync(join(at, 'page.zip'), 'theirs'); const r = await h.app.request('/api/walls/x/builds/20200101T000000Z/zip'); expect(r.status).toBe(404); expect(await r.text()).not.toContain('theirs') })
  it('nothing it worked in is left, built or refused', async () => { const h = hub(); await h.build(); expect(readdirSync(h.state)).toEqual(['portals']); const bad = hub({ x: WALL({ headline: 'A talk with Zed Quillon' }) }, { people: 'people:\n  - { handle: zed-h, title: Zed Quillon, full_name: Zed Quillon, consent_status: unasked, roles: [] }\n' }); await bad.build(); expect(readdirSync(bad.state)).toEqual([]) })
  it('a portal that is not there, or a name that is none, builds nothing', async () => { const h = hub(); for (const n of ['nope', 'X', '%2e%2e', 'a%2fb']) expect((await h.build(n)).status).toBeGreaterThanOrEqual(400); expect(h.walk(h.state)).toEqual([]) })
  it('a page of another site can start none', async () => { const h = hub(); expect((await h.build('x', 'text/plain')).status).toBe(400); expect(h.walk(h.state)).toEqual([]) })
})
describe('what a first build needs', () => {
  it('nothing, where all of it is there', async () => { expect((await hub().needs()).needs).toEqual([]) })
  it('the Hub’s own built parts: not the group’s to fix', async () => { const h = hub(undefined, { app: false }), n = (await h.needs()).needs; expect(n.map(x => x.what)).toEqual(['parts']); expect(n[0]!.words).toContain('started without'); const b = await h.build(); expect(b.status).toBe(409); expect(b.json.error).toContain('started without'); expect(h.walk(h.state)).toEqual([]) })
  it('a people file: why, and it asks for nobody', async () => { const n = (await hub(undefined, { people: null }).needs()).needs; expect(n.map(x => x.what)).toEqual(['people']); expect(n[0]!.words).toContain('people who are not listed') })
  it('the library’s public files, with where to close it', async () => { const n = (await hub({ x: WALL({ boards: JOIN + '  - { kind: collections, source: { library: { own: true } } }\n' }) }).needs()).needs; expect(n.map(x => x.what)).toEqual(['library']); expect(n[0]!.href).toBe('/knowledge') })
  it('for a page that draws groups: the page to ask on, the reading and the list', async () => { const n = (await hub({ x: WALL({ boards: '  - { kind: latest, source: { index: { limit: 3 } } }\n' }) }).needs()).needs; expect(n.map(x => x.what)).toEqual(['leave-off-page', 'reading', 'leave-off-list']) })
  it('a library’s own page is asked for none of those', async () => { expect((await hub().needs()).needs.map(x => x.what)).not.toContain('leave-off-list') })
})
