import { mkdirSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Hono } from 'hono'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { HttpError } from '../../server/errors.ts'
import { mountWalls } from '../../server/portal/v2/hubRoutes.ts'
import { mkdtempSync } from './made.ts'

// The seed's finding of 30 Nov 2026 (04:54 UTC): Plan left its folder in the temporary place on every answer, and answered its path.
let before: string | undefined, tmp = ''
beforeEach(() => { before = process.env.TMPDIR; tmp = mkdtempSync(join(tmpdir(), 'portal-tmp-')); process.env.TMPDIR = tmp })
afterEach(() => { if (before === undefined) delete process.env.TMPDIR; else process.env.TMPDIR = before })
const hub = (app1 = true, wall = 'portal: 2\nstarter: library\ntheme: linen\ncopy: { title: T, headline: H. }\nboards:\n  - { kind: joining, source: { list: [{ title: One }] } }\n') => {
  const home = mkdtempSync(join('/tmp', 'portal-plan-')), repo = join(home, 'r'), appDist = join(home, 'd'); mkdirSync(join(repo, 'portals'), { recursive: true }); mkdirSync(join(appDist, 'assets'), { recursive: true }); writeFileSync(join(repo, 'portals', 'x.yaml'), wall)
  if (app1) writeFileSync(join(appDist, 'index.html'), '<!doctype html><html><head><title>x</title></head><body><div id="root"></div></body></html>')
  const app = new Hono(); app.onError((e, c) => c.json({ error: e.message }, (e instanceof HttpError ? e.status : 500) as 400)); mountWalls(app, { repo, state: join(home, 's'), appDist, fetch: (() => { throw new Error('no fetch') }) as never }); return app
}
it.each<[string, () => Hono, number]>([['a plan', () => hub(), 200], ['a Hub without its parts', () => hub(false, 'portal: 2\nstarter: library\ntheme: plain\ncopy: { title: T, headline: H. }\nboards:\n  - { kind: joining, source: { list: [{ title: One }] } }\n'), 409], ['a wall in a look, which needs nothing of the app', () => hub(false), 200], ['a page that may not be built', () => hub(true, 'portal: 2\nstarter: network\ntheme: linen\ncopy: { title: T, headline: H. }\nboards:\n  - { kind: latest, source: { index: {} } }\n'), 400]])('%s leaves nothing behind it, and answers no path of this machine', async (_n, make, status) => {
  const r = await make().request('/api/walls/x/plan'), t = await r.text(); expect(r.status, t).toBe(status); expect(readdirSync(tmp)).toEqual([]); expect(t).not.toContain(tmp); expect(t).not.toContain('/tmp/'); if (status === 200) expect(Object.keys(JSON.parse(t) as object)).toEqual(['manifest'])
})
