import { describe, expect, it } from 'vitest'
import { listPortals, readPortalFile } from '../../server/portal/config.ts'
import { openFunding } from '../../server/portal/v2/sources/funding.ts'
import { openIndex } from '../../server/portal/v2/sources/index.ts'
import { buildWall } from '../../server/portal/v2/wall.ts'

/** An instance's own walls, read and built from its files (PORTAL_REPO, an instance checkout; skipped without it):
 *  every source resolves (each development id, each portal named) and no board is left empty by mistake. GitHub is
 *  answered by a stand-in that knows only that a public repository is public: no network is used. */
const repo = process.env.PORTAL_REPO
/** The network's index folder and co-fund's dataset, for walls that read them (PORTAL_INDEX, PORTAL_FUNDING); a wall
 *  that needs one not given is reported and skipped, never passed. */
const index = process.env.PORTAL_INDEX ? openIndex(process.env.PORTAL_INDEX) : undefined
const funding = process.env.PORTAL_FUNDING ? openFunding(process.env.PORTAL_FUNDING) : undefined
const fakeGitHub = (async (url: string) => {
  const m = /^https:\/\/api\.github\.com\/repos\/([^/]+\/[^/]+)$/.exec(url)
  return m ? new Response(JSON.stringify({ html_url: `https://github.com/${m[1]}`, full_name: m[1], private: false, license: { spdx_id: 'MIT' } }), { status: 200 }) : new Response('', { status: 404 })
}) as unknown as typeof fetch

describe.skipIf(!repo)('the instance\'s walls', () => {
  it('each reads, and builds with every board it names', async () => {
    const names = listPortals(repo!)
    expect(names.length).toBeGreaterThan(0)
    for (const name of names) {
      const read = readPortalFile(repo!, name)
      if (read.shape !== 2) continue
      const needs = read.wall.boards.some(b => 'index' in b.source) && !index ? 'PORTAL_INDEX' : read.wall.boards.some(b => 'funding' in b.source) && !funding ? 'PORTAL_FUNDING' : undefined
      if (needs) { console.log(`skipped ${name}: it reads what ${needs} names`); continue }
      const model = await buildWall(repo!, read.wall, { fetch: fakeGitHub, ...(index ? { index } : {}), ...(funding ? { funding } : {}) })
      // a board whose source is the instance's own (the file, its project record, its portals, a repository) must show;
      // one that reads the index, an account, co-fund or a calendar may be left out when that source has nothing
      const outside = (b: (typeof read.wall.boards)[number]) => ['index', 'funding', 'account', 'calendar'].some(k => k in b.source)
      let at = 0
      for (const b of read.wall.boards) {
        const m = model.boards[at]
        if (m && m.kind === b.kind && (!b.heading || m.heading === b.heading)) { at++; continue }
        expect(outside(b), `${name}: the ${b.heading ?? b.kind} board is missing`).toBe(true)
        console.log(`${name}: ${b.heading ?? b.kind} left out (its source has nothing to show)`)
      }
      expect(at, `${name}: boards out of order`).toBe(model.boards.length)
    }
  })
})
