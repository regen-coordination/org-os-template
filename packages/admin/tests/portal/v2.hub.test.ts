import { mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Hono } from 'hono'
import { describe, expect, it } from 'vitest'
import { HttpError } from '../../server/errors.ts'
import { mountWalls } from '../../server/portal/v2/hubRoutes.ts'
import { mkdtempSync } from './made.ts'

const WALL = (title: string, extra = '') => `portal: 2\nstarter: project\ntheme: plain\ncopy: { title: "${title}", headline: "A group runs from its files." }\nboards:\n  - kind: offer\n    source: { list: [{ title: "Your structure." }] }\n  - kind: fund\n    source: { list: [{ title: "How it is paid for" }] }\n${extra}`
function setup() {
  const repo = mkdtempSync(join(tmpdir(), 'portal-hub-'))
  mkdirSync(join(repo, 'portals'))
  writeFileSync(join(repo, 'portals', 'org-os.yaml'), WALL('org-os', 'publish: { target: github-pages, repo: example/org-os-portal, url: "https://example.github.io/org-os-portal/" }\n'))
  writeFileSync(join(repo, 'portals', 'inside.yaml'), WALL('Inside', 'audience: members\n'))
  writeFileSync(join(repo, 'portals', 'broken.yaml'), 'portal: 2\nstarter: shop\n')
  writeFileSync(join(repo, 'portals', 'river.yaml'), 'centre: organization/river\n')
  const appDist = mkdtempSync(join(tmpdir(), 'portal-app-'))
  mkdirSync(join(appDist, 'assets'))
  writeFileSync(join(appDist, 'assets', 'index-abc.css'), 'body{}')
  writeFileSync(join(appDist, 'index.html'), '<!doctype html><html lang="en"><head><title>org-os admin</title><script type="module" src="/assets/index-abc.js"></script><link rel="stylesheet" href="/assets/index-abc.css"></head><body><div id="root"></div></body></html>')
  const app = new Hono()
  app.onError((err, c) => c.json({ error: err.message }, err instanceof HttpError ? err.status as 400 : 500))
  mountWalls(app, { repo, appDist, fetch: (async () => { throw new TypeError('offline') }) as unknown as typeof fetch })
  return { app, repo }
}
const get = async (app: Hono, path: string) => { const r = await app.request(path); return { status: r.status, body: r.headers.get('content-type')?.includes('json') ? await r.json() : await r.text() } }

describe('the Hub\'s portals screen, its routes', () => {
  it('lists the instance\'s portals: each wall with what it is, a file of the old shape said so, a broken file with its reason', async () => {
    const { app } = setup()
    const { status, body } = await get(app, '/api/walls')
    expect(status).toBe(200)
    expect(body.portals).toEqual([
      { name: 'broken', shape: 2, error: expect.stringContaining('starter "shop" must be one of') },
      { name: 'inside', shape: 2, title: 'Inside', starter: 'project', theme: 'plain', audience: 'members', boards: 2, publish: null },
      { name: 'org-os', shape: 2, title: 'org-os', starter: 'project', theme: 'plain', audience: 'public', boards: 2, publish: { target: 'github-pages', repo: 'example/org-os-portal', url: 'https://example.github.io/org-os-portal/' } },
      { name: 'river', shape: 1 },
    ])
    expect(body.starters.map((s: { id: string }) => s.id)).toEqual(['project', 'group', 'network', 'library', 'collection'])
  })
  it('New: the starter\'s whole file for the tray to stage; never over a portal that is there', async () => {
    const { app } = setup()
    const ok = await get(app, '/api/walls/new?name=seed-bank&starter=group')
    expect(ok.status).toBe(200)
    expect(ok.body.path).toBe('portals/seed-bank.yaml')
    expect(ok.body.text).toContain('starter: group')
    expect(ok.body.text).toContain('title: "seed-bank"')
    expect((await get(app, '/api/walls/new?name=org-os&starter=project')).status).toBe(409)
    expect((await get(app, '/api/walls/new?name=Seed%20Bank&starter=project')).status).toBe(400)
    expect((await get(app, '/api/walls/new?name=x&starter=shop')).status).toBe(400)
  })
  it('preview: the wall drawn in its own theme, as a page of its own', async () => {
    const { app } = setup()
    const { status, body } = await get(app, '/api/walls/org-os/preview')
    expect(status).toBe(200)
    expect(body).toContain('data-skin="plain"')
    expect(body).toContain('A group runs from its files.')
    expect(body).toContain('What it gives your group')
    expect(body).not.toContain('<script')
    expect((await get(app, '/api/walls/nobody/preview')).status).toBe(404)
    expect((await get(app, '/api/walls/river/preview')).status).toBe(400)
  })
  it('preview, list and plan never hold what a members\' board reads', async () => {
    const { app, repo } = setup()
    mkdirSync(join(repo, 'private', 'portal'), { recursive: true })
    writeFileSync(join(repo, 'private', 'portal', 'decisions.yaml'), '- { title: PRIVATE-MARKER decision }\n')
    writeFileSync(join(repo, 'portals', 'inside.yaml'), 'portal: 2\nstarter: network\ntheme: plain\ncopy: { title: T, headline: H. }\nboards:\n  - kind: offer\n    source: { list: [{ title: Open }] }\n  - kind: list\n    layer: member\n    heading: PRIVATE-MARKER heading\n    source: { members: decisions }\n')
    for (const path of ['/api/walls', '/api/walls/inside/preview', '/api/walls/inside/plan']) {
      const { status, body } = await get(app, path)
      expect(status, path).toBe(200)
      expect(JSON.stringify(body), path).not.toContain('PRIVATE-MARKER')
    }
  })
  it('the publish plan: the dry run\'s manifest, and nothing pushed', async () => {
    const { app } = setup()
    const { status, body } = await get(app, '/api/walls/org-os/plan')
    expect(status).toBe(200)
    expect(body.manifest).toMatchObject({ target: 'github-pages', dryRun: true, named: true, repo: 'example/org-os-portal' })
    expect(body.manifest.files.map((f: { path: string }) => f.path)).toEqual(['.nojekyll', 'assets/index-abc.css', 'index.html', 'portal-arrangement.yaml', 'robots.txt'])
    expect((await get(app, '/api/walls/inside/plan')).body.error).toContain('members portal')
  })
  it('answers only GET: there is no publish route', async () => {
    const { app } = setup()
    for (const m of ['POST', 'PUT', 'DELETE']) expect((await app.request('/api/walls/org-os/plan', { method: m })).status).toBe(404)
    expect((await app.request('/api/walls/org-os/publish', { method: 'POST' })).status).toBe(404)
  })
})
