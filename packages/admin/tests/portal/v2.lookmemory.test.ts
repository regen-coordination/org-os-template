import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { buildPortalSite } from '../../server/portal/site.ts'
import { MEMBERS_MODULE } from '../../server/portal/middleware.ts'
import { mkdtempSync } from './made.ts'

/** 0.4.1: the Hub's build of a page in one of the six looks is made in memory by the engine and written into the fresh
 *  folder whole. What the Hub adds is in that folder before the gate: the Function beside a site that is not static, and
 *  the members' seal, made in memory too. Every name and address is invented. */
function instance() {
  const repo = mkdtempSync(join(tmpdir(), 'portal-lookmemory-')); mkdirSync(join(repo, 'portals'))
  writeFileSync(join(repo, 'kms.yaml'), 'portal: { people: people.yaml }\n'); writeFileSync(join(repo, 'people.yaml'), 'people: []\n')
  writeFileSync(join(repo, 'portals', 'tide.yaml'), 'portal: 2\nstarter: project\ntheme: linen\ncopy: { title: Tidepool, headline: "What the tide keeps." }\nboards:\n  - kind: offer\n    source: { list: [{ title: Bring a bucket }] }\n')
  return repo
}
const appDist = () => mkdtempSync(join(tmpdir(), 'portal-lookmemory-app-'))
const out = () => join(mkdtempSync(join(tmpdir(), 'portal-lookmemory-out-')), 'o')

describe('the Hub builds a look in memory', () => {
  it('a members\' build: the page and model sealed into the members\' module, none left in site/, the Function beside it', async () => {
    const o = out()
    const r = await buildPortalSite({ repo: instance(), name: 'tide', audience: 'members', appDist: appDist(), out: o })
    const sealed = readFileSync(join(o, MEMBERS_MODULE), 'utf8')
    expect(sealed).toMatch(/^export const PAGE = ".*Bring a bucket/m)
    expect(sealed).toMatch(/^export const MODEL = /m)
    expect(existsSync(join(o, 'site', 'portal.html'))).toBe(false)
    expect(existsSync(join(o, 'site', 'api'))).toBe(false)
    expect(r.files).toContain('functions/_middleware.js')
    expect(r.files).toContain('site/assets/wall.css')
  })
  it('a public static build: the page and its index, no model, no Function', async () => {
    const o = out()
    const r = await buildPortalSite({ repo: instance(), name: 'tide', audience: 'public', static: true, appDist: appDist(), out: o })
    expect(r.files).toEqual(expect.arrayContaining(['site/portal.html', 'site/index.html', 'site/_headers', 'site/robots.txt', 'site/assets/wall.css']))
    expect(readFileSync(join(o, 'site', 'index.html'), 'utf8')).toBe(readFileSync(join(o, 'site', 'portal.html'), 'utf8'))
    expect(r.files.some(f => f.startsWith('site/api/') || f.startsWith('functions/'))).toBe(false)
  })
  it('an out folder that is not empty is refused before anything is read, and kept as it was', async () => {
    const o = out(); mkdirSync(o, { recursive: true }); writeFileSync(join(o, 'theirs.txt'), 'x')
    await expect(buildPortalSite({ repo: instance(), name: 'tide', audience: 'public', static: true, appDist: appDist(), out: o })).rejects.toThrow(/not empty/)
    expect(readFileSync(join(o, 'theirs.txt'), 'utf8')).toBe('x')
  })
})
