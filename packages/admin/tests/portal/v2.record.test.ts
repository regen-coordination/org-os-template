import { createHash } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { WallPage } from '../../app/src/portal/wall/WallPage.tsx'
import { parseWallConfig } from '../../server/portal/v2/shape.ts'
import { openIndex } from '../../server/portal/v2/sources/index.ts'
import { buildWall } from '../../server/portal/v2/wall.ts'
import { mkdtempSync } from './made.ts'

const M = 'PRIVATE-MARKER', A = 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa'
function snapshot() {
  const dir = mkdtempSync(join(tmpdir(), 'portal-record-')), files: Record<string, string> = {}
  const put = (rel: string, body: object) => { const t = JSON.stringify(body); mkdirSync(join(dir, rel, '..'), { recursive: true }); writeFileSync(join(dir, rel), t); files[rel] = createHash('sha256').update(t).digest('hex') }
  put('certified/groups.json', { groups: [{ did: A, name: 'Seed <b>Library</b>', types: ['nonprofit'], place: { name: 'Exampletown, Kenya', lat: 1, lon: 35 }, short: { link: `https://certified.app/${A}` }, publicEmail: M, asPublished: { about: `${M} led by a person` } }] })
  put('certified/updates.json', { updates: [
    { did: A, short: { date: '2026-11-20T10:00:00Z', group: 'Seed <b>Library</b>', link: `https://certified.app/${A}/activity/old`, title: M }, title: M, text: M, asPublished: { title: M, text: M } },
    { did: A, short: { date: '2026-11-27T10:00:00Z', group: 'Seed <b>Library</b>', link: `https://certified.app/${A}/activity/new`, title: M }, asPublished: { title: M, text: M } },
  ] })
  put('libraries/seeds.json', { notes: [
    { publicUse: 'reviewed-for-explanation', review: 'reviewed', maturity: 'reviewed', short: { date: '2026-11-20', group: 'Seeds Library', link: 'https://lib.example/1', title: 'A <i>reviewed</i> note' }, asPublished: { title: M, summary: M } },
    { publicUse: 'source-linked-unreviewed', review: 'unreviewed', short: { date: '2026-11-22', group: 'Seeds Library', link: 'https://lib.example/2', title: 'Nobody reviewed this' }, asPublished: { title: M, summary: M } },
  ] })
  writeFileSync(join(dir, 'snapshot.json'), JSON.stringify({ readAt: new Date().toISOString(), accounts: [], files }))
  return openIndex(dir)
}
const FILE = `portal: 2\nstarter: network\ntheme: plain\ncopy: { title: T, headline: H. }\nboards:\n  - kind: record\n    source: { certified: { show: updates } }\n  - kind: collections\n    source: { library: { name: seeds } }\n`
const instance = () => { const r = mkdtempSync(join(tmpdir(), 'portal-r-')); mkdirSync(join(r, 'private')); writeFileSync(join(r, 'kms.yaml'), 'portal: { people: private/people.yaml }\n'); writeFileSync(join(r, 'private', 'people.yaml'), 'people: []\n'); return r }
const wall = () => buildWall(instance(), parseWallConfig(FILE, 'x'), { fetch: (() => { throw new Error('no fetch') }) as unknown as typeof fetch, index: snapshot() })
const pane = (h: string, board: string, v: string) => { const s = h.slice(h.indexOf(`id="${board}"`)); const at = s.indexOf(`data-variant="${v}"`); const next = s.indexOf('data-variant="', at + 1); const end = s.indexOf('</details>', at); return s.slice(at, next > 0 && next < end ? next : end) }

describe('the record and the collections, drawn', () => {
  it('newest first; every item in every variant has its publisher, its date and a link to its own place', async () => {
    const h = renderToString(createElement(WallPage, { model: await wall() }))
    for (const v of ['rows', 'cards']) {
      const p = pane(h, 'board-1', v)
      expect(p.indexOf('activity/new'), v).toBeGreaterThan(-1)
      expect(p.indexOf('activity/new'), v).toBeLessThan(p.indexOf('activity/old'))
      expect(p.match(/Seed &lt;b&gt;Library/g), v).toHaveLength(2)
      for (const d of ['2026-11-27', '2026-11-20']) expect(p, `${v} ${d}`).toContain(d)
      const q = pane(h, 'board-2', v)
      for (const t of ['https://lib.example/1', 'https://lib.example/2', 'Seeds Library', '2026-11-22', 'unreviewed']) expect(q, `${v} ${t}`).toContain(t)
    }
  })
  it('nothing a group wrote about its own work is on the page or in its data, and markup is text', async () => {
    const m = await wall(), h = renderToString(createElement(WallPage, { model: m }))
    expect(JSON.stringify(m)).not.toContain(M)
    expect(h).not.toContain(M)
    expect(h).not.toContain('<b>Library')
    expect(h).not.toContain('<i>reviewed')
  })
  it('a note nobody reviewed says so, and one that was reviewed does not', async () => {
    const h = renderToString(createElement(WallPage, { model: await wall() }))
    const q = pane(h, 'board-2', 'rows')
    expect(q.match(/unreviewed/g)).toHaveLength(1)
  })
})
