import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { WallPage } from '@org-os/portals/page/WallPage'
import { buildPortalSite } from '../../server/portal/site.ts'
import { newPortal } from '@org-os/portals/new'
import { dryRunWall } from '../../server/portal/v2/publishWall.ts'
import { parseWallConfig } from '@org-os/portals/shape'
import { openIndex } from '@org-os/portals/sources/index'
import { buildWall } from '../../server/portal/v2/wall.ts'
import { mkdtempSync } from './made.ts'

const A = 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa'
function reads() {
  const dir = mkdtempSync(join(tmpdir(), 'portal-runs-')), files: Record<string, string> = {}
  const put = (rel: string, body: object) => { const t = JSON.stringify(body); mkdirSync(join(dir, rel, '..'), { recursive: true }); writeFileSync(join(dir, rel), t); files[rel] = createHash('sha256').update(t).digest('hex') }
  put('certified/groups.json', { groups: [{ did: A, name: 'Seed Library', place: { name: 'Exampletown, Kenya' }, short: { link: `https://certified.app/${A}` } }] })
  put('certified/updates.json', { updates: [{ did: A, short: { date: '2026-11-27T10:00:00Z', group: 'Seed Library', link: `https://certified.app/${A}/activity/1` } }] })
  writeFileSync(join(dir, 'snapshot.json'), JSON.stringify({ readAt: new Date().toISOString(), accounts: [], files }))
  return openIndex(dir, { leaveOff: { dids: [], sites: [] } })
}
const HEAD = 'portal: 2\nstarter: network\ntheme: plain\ncopy: { title: T, headline: H. }\n'
const RECORD = 'boards:\n  - kind: record\n    source: { certified: { show: updates } }\n'
const PLAIN = 'boards:\n  - kind: links\n    source: { list: [{ title: One, href: "https://example.org/1" }] }\n'
const ASK = 'leave_off: "https://example.org/leave"\n'
const offline = (() => { throw new Error('no fetch') }) as unknown as typeof fetch
const wall = (t: string) => buildWall(mkdtempSync(join(tmpdir(), 'portal-rw-')), parseWallConfig(t, 'x'), { fetch: offline, index: reads() })
const page = async (t: string) => renderToString(createElement(WallPage, { model: await wall(t) }))
function site(t: string) {
  const repo = mkdtempSync(join(tmpdir(), 'portal-rs-')), appDist = mkdtempSync(join(tmpdir(), 'portal-rd-'))
  // 0.4.0 (p7D, 16 Dec 2026): a build that leaves the Hub needs a people file; an empty one is a list
  writeFileSync(join(repo, 'kms.yaml'), 'portal: { people: people.yaml }\n'); writeFileSync(join(repo, 'people.yaml'), 'people: []\n')
  mkdirSync(join(repo, 'portals')); writeFileSync(join(repo, 'portals', 'net.yaml'), t)
  writeFileSync(join(appDist, 'index.html'), '<!doctype html><html lang="en"><head><title>x</title></head><body><div id="root"></div></body></html>')
  return { repo, name: 'net', appDist, out: join(mkdtempSync(join(tmpdir(), 'portal-ro-')), 'o'), fetch: offline, index: reads() }
}

describe('what it runs on', () => {
  it('is a board of the tools, as cards or rows, from the file', async () => {
    const h = await page(`${HEAD}boards:\n  - kind: runs\n    source: { list: [{ title: org-os, href: "https://example.org/os", text: "Each group keeps its own files." }] }\n`)
    for (const s of ['What it runs on', 'org-os', 'https://example.org/os', 'data-variant="cards"', 'data-variant="rows"']) expect(h, s).toContain(s)
  })
  it('reads only the file', () => { expect(() => parseWallConfig(`${HEAD}boards:\n  - kind: runs\n    source: { index: {} }\n`, 'x')).toThrow('runs reads list') })
})

describe('the way to be left off', () => {
  it('is a plain line and a link, at the foot of a page that draws groups', async () => {
    const h = await page(HEAD + ASK + RECORD)
    expect(h).toContain('Is your group here and would rather not be?')
    expect(h).toContain('href="https://example.org/leave"')
    expect(h.indexOf('would rather not be')).toBeGreaterThan(h.indexOf('</details>'))
  })
  it('is not on the page without a contact, and the build says so', async () => {
    expect(await page(HEAD + RECORD)).not.toContain('would rather not be')
    const r = await buildPortalSite({ ...site(HEAD + RECORD), audience: 'public' })
    expect(r.warnings.join()).toContain('no leave_off')
  })
  it('a page that draws no group read from Certified has the line where its file gives the address (0.5.0), and no warning without it', async () => {
    expect(await page(HEAD + ASK + PLAIN)).toContain('would rather not be')
    expect(await page(HEAD + PLAIN)).not.toContain('would rather not be')
    expect((await buildPortalSite({ ...site(HEAD + PLAIN), audience: 'public' })).warnings).toEqual([])
  })
  it('a page that draws groups is not staged for publishing without it', async () => {
    await expect(dryRunWall(site(HEAD + RECORD))).rejects.toThrow('leave_off')
    expect((await dryRunWall(site(HEAD + ASK + RECORD))).files.map(f => f.path)).toContain('index.html')
    expect((await dryRunWall(site(HEAD + PLAIN))).files.map(f => f.path)).toContain('index.html')
  })
  it('promises nothing about when, and holds no address: an https page only', async () => {
    expect(await page(HEAD + ASK + RECORD)).not.toMatch(/same day|within|hours/i)
    for (const bad of ['mailto:someone@example.org', 'someone@example.org', 'http://example.org', 'tel:+1']) expect(() => parseWallConfig(`${HEAD}leave_off: "${bad}"\n${RECORD}`, 'x'), bad).toThrow('leave_off')
  })
})

describe('the network starter', () => {
  it('writes the record, what they know, the places, what it runs on and joining, and no members board', () => {
    const repo = mkdtempSync(join(tmpdir(), 'portal-rn-'))
    const t = readFileSync(join(repo, newPortal(repo, 'the-network', 'network')), 'utf8'), w = parseWallConfig(t, 'the-network')
    expect(w.boards.map(b => b.kind)).toEqual(['record', 'knows', 'asks', 'globe', 'map', 'runs', 'joining'])
    expect(w.boards[1]!.heading).toBe('Collections')
    expect(t).toContain('leave_off')
    expect(w.leaveOff).toBeUndefined() // a prompt in a comment: nobody's contact is written for them
  })
})
