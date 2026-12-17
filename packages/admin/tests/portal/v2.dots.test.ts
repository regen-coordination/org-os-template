import { createHash } from 'node:crypto'
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { WallPage } from '@org-os/portals/page/WallPage'
import { buildPortalSite } from '../../server/portal/site.ts'
import { openIndex } from '@org-os/portals/sources/index'
import { parseWallConfig } from '@org-os/portals/shape'
import { buildWall } from '../../server/portal/v2/wall.ts'
import { mkdtempSync } from './made.ts'

// Where a group is, to about 10 km (the operator, 29 Nov 2026): cut where the data is READ, to one decimal of a degree, and not
// where it is drawn. The walls take a point only already cut: a finer one is no point at all, so an older reading with exact
// ones shows none rather than being rounded here. No file of a built wall holds a finer one. Every point here is invented.
type P = [unknown, unknown]
function reading(points: P[]) {
  const dir = mkdtempSync(join(tmpdir(), 'portal-dt-')); mkdirSync(join(dir, 'certified')); const files: Record<string, string> = {}
  const put = (r: string, b: object) => { const t = JSON.stringify(b); writeFileSync(join(dir, r), t); files[r] = createHash('sha256').update(t).digest('hex') }
  const did = (i: number) => `did:plc:${String.fromCharCode(97 + (i % 26)).repeat(22)}${String.fromCharCode(97 + Math.floor(i / 26) % 26)}${String.fromCharCode(97 + Math.floor(i / 676) % 26)}`
  put('certified/groups.json', { groups: points.map(([lat, lon], i) => ({ did: did(i), name: `Group ${i}`, types: ['nonprofit'], place: { name: 'Kenya', lat, lon }, short: { link: `https://certified.app/${did(i)}` } })) })
  put('certified/updates.json', { updates: [] }); writeFileSync(join(dir, 'snapshot.json'), JSON.stringify({ readAt: new Date().toISOString(), accounts: [], files }))
  return openIndex(dir, { leaveOff: { dids: [], sites: [] } })
}
const at = (points: P[]) => reading(points).certified!('groups', 500).map(i => i.at)
const FILE = (o: { theme?: string; boards?: string } = {}) => `portal: 2\nstarter: network\ntheme: ${o.theme ?? 'atlas'}\ncopy: { title: T, headline: H. }\nboards:\n${o.boards ?? '  - kind: globe\n    source: { certified: { show: groups, limit: 500 } }\n'}`
const offline = (() => { throw new Error('no fetch') }) as unknown as typeof fetch
const wall = (points: P[], o = {}) => buildWall('/nowhere', parseWallConfig(FILE(o), 'x'), { fetch: offline, index: reading(points) })

describe('a point is taken only already cut', () => {
  it('one decimal of a degree, or none', () => { expect(at([[10.1, 20.6], [-1, 36], [0, 1], [-89.9, -179.9], [90, 180]])).toEqual([[10.1, 20.6], [-1, 36], [0, 1], [-89.9, -179.9], [90, 180]]) })
  it.each([[10.12, 20.6], [10.1, 20.57], [10.1234, 20.5678], [10.05, 20], [10.100001, 20.6], [10.1, 20.600000000000005]].map(p => [JSON.stringify(p), p as P]))('%s is finer, and is no point: the group is there without one', (_n, p) => {
    const items = reading([p]).certified!('groups', 5); expect(items).toHaveLength(1); expect(items[0]).not.toHaveProperty('at'); expect(items[0]!.title).toBe('Group 0')
  })
  it.each([['10.1', '20.6'], [null, 20.6], [NaN, 1], [Infinity, 1], [90.1, 0], [0, 180.1], [[10.1], 20.6], [{ d: 1 }, 2], [0, 0]].map(p => [JSON.stringify(p), p as P]))('%s is no point', (_n, p) => { expect(at([p])).toEqual([undefined]) })
})

describe('no file of a wall holds a finer one', () => {
  const every = (d: string): string[] => readdirSync(d).flatMap(f => { const p = join(d, f); return statSync(p).isDirectory() ? every(p) : [p] })
  const FINE: P = [12.3456, 65.4321], CUT: P[] = [[10.1, 20.6], [-33.9, -70.7], [55.3, 12.7], [0.1, 0.2]]
  it.each(['atlas', 'refi', 'plain'])('%s: the page, its data and everything beside them', async theme => {
    const repo = mkdtempSync(join(tmpdir(), 'portal-dr-')), appDist = mkdtempSync(join(tmpdir(), 'portal-dd-')), out = join(mkdtempSync(join(tmpdir(), 'portal-do-')), 'o'); mkdirSync(join(repo, 'portals')); writeFileSync(join(repo, 'portals', 'net.yaml'), FILE({ theme }))
    // 0.4.0 (p7D, 16 Dec 2026): a build that leaves the Hub needs a people file; an empty one is a list
    writeFileSync(join(repo, 'kms.yaml'), 'portal: { people: people.yaml }\n'); writeFileSync(join(repo, 'people.yaml'), 'people: []\n')
    writeFileSync(join(appDist, 'index.html'), '<!doctype html><html lang="en"><head><title>x</title></head><body><div id="root"></div></body></html>')
    await buildPortalSite({ repo, name: 'net', audience: 'public', preview: false, appDist, out, fetch: offline, index: reading([FINE, ...CUT]) })
    const files = every(out).filter(f => /\.(html|json|js|css|txt|xml)$/.test(f)); expect(files.length).toBeGreaterThan(1); let points = 0
    for (const f of files) {
      const t = readFileSync(f, 'utf8'); for (const n of ['12.3456', '65.4321', '12.35', '65.43']) expect(t.includes(n), `${f} ${n}`).toBe(false)
      for (const m of t.matchAll(/data-(?:lat|lon|turn)="([^"]*)"|"at":\s*\[([^\]]*)\]|\bc[xy]="([^"]*)"/g)) for (const n of (m[1] ?? m[2] ?? m[3])!.split(',')) { points++; expect(n.trim(), `${f}: ${m[0]}`).toMatch(/^-?\d+(\.\d)?$/) }
    }
    // a finer one is not shown cut here either: the group is there, with no point ('12.3' itself is in the drawn land)
    const model = readFileSync(join(out, 'site', 'api', 'portal.json'), 'utf8'); expect(model).toContain('Group 0')
    expect([...model.matchAll(/"at":\s*\[([^\]]*)\]/g)].map(m => m[1]!.replace(/\s/g, ''))).toEqual(CUT.map(p => p.join(',')))
    expect(readFileSync(join(out, 'site', 'portal.html'), 'utf8')).not.toMatch(/data-l(at|on)="(12\.3|65\.4)"|c[xy]="(245\.4|77\.7)"/)
    expect(points, 'points were looked at').toBeGreaterThan(12)
  })
  it('nor does arithmetic make one: every tenth of a degree is drawn at a tenth', async () => {
    const all: P[] = []; for (let i = -900; i <= 900; i += 7) all.push([i / 10, (i * 2) / 10 > 180 ? 180 : (i * 2) / 10])
    const m = await wall(all.slice(0, 250)), h = renderToString(createElement(WallPage, { model: m })); const n = [...h.matchAll(/\bc[xy]="([^"]*)"/g)].map(x => x[1]!); expect(n.length).toBeGreaterThan(100)
    for (const x of n) expect(x).toMatch(/^-?\d+(\.\d)?$/)
  })
})

describe('the page says so', () => {
  it('the foot: what is left out is a place finer than about 10 km, where the page shows places and nowhere else', async () => {
    expect((await wall([[10.1, 20.6]])).foot!.leftOut).toContain('Where a group is, closer than about 10 km')
    expect((await wall([[10.1, 20.6]], { boards: '  - kind: record\n    source: { certified: { show: updates, limit: 5 } }\n  - kind: links\n    source: { list: [{ title: One }] }\n' })).foot!.leftOut.join(' ')).not.toMatch(/10 km/)
  })
  it('and under the map, how many have a point', async () => { expect(renderToString(createElement(WallPage, { model: await wall([[10.1, 20.6], [10.12, 20.6]]) })).replace(/<!-- -->/g, '')).toContain('1 of 2 have a point on the map, to about 10 km.') })
})
