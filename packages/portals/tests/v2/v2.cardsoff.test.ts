import { createHash } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parseWallConfig } from '@org-os/portals/shape'
import { buildWall } from '@org-os/portals/wall'
import { openIndex } from '../../src/sources/index.ts'
import { mkdtempSync } from './made.ts'

/** p7D on the replay (17 Dec 2026): a note's card keeps a link (its address, where it came from) only when neither is on
 *  the list the build was given. Since the index says which list it applied and the wall refuses another (0.4.1), an
 *  index beside a list always applied that same list, so the card's own filter and the index's agree; this test holds
 *  that the links go, by either. Every name, host and account here is invented. */
const A = 'did:plc:cardsoffexampleaaaaaaaa'
function snapshot() {
  const dir = mkdtempSync(join(tmpdir(), 'cardsoff-')); mkdirSync(join(dir, 'records'))
  const note = (n: number, title: string, url: string, origin: string) => ({ uri: `at://${A}/xyz.example.kb.resource/${n}`, did: A, value: { title, domain: 'soil', url, provenance: { origin }, public_use: 'reviewed-for-explanation', maturity: 'reviewed', last_reviewed: '2026-12-10', createdAt: '2026-12-01T00:00:00Z' } })
  const t = JSON.stringify({ collection: 'xyz.example.kb.resource', records: [note(1, 'Kelp drying', 'https://kelp.example/n', 'https://kelp.example/src'), note(2, 'Marsh seeds', 'https://marsh.example/n', 'https://marsh.example/src')] })
  writeFileSync(join(dir, 'records', 'notes.json'), t)
  writeFileSync(join(dir, 'snapshot.json'), JSON.stringify({ readAt: new Date().toISOString(), accounts: [{ name: 'Tide Library', did: A }], files: { 'records/notes.json': createHash('sha256').update(t).digest('hex') } }))
  return dir
}
const WALL = parseWallConfig('portal: 2\nstarter: network\ntheme: meadow\ncopy: { title: T, headline: H. }\nboards:\n  - { kind: collections, source: { index: { subjects: 4, limit: 8 } } }\n', 'x')
const deps = (leaveOff?: { dids: string[]; sites: string[] }) => ({ fetch: (async () => { throw new Error('offline') }) as never, reader: {} as never, names: () => () => true, index: openIndex(snapshot(), { leaveOff: leaveOff ?? { dids: [], sites: [] } }), ...(leaveOff ? { leaveOff } : {}) })

describe('a note card\'s links and the leave-off list given', () => {
  it('a link on the list given is not on the card', async () => {
    const cards = async (lo?: { dids: string[]; sites: string[] }) => JSON.stringify((await buildWall(mkdtempSync(join(tmpdir(), 'cardsoff-r-')), WALL, deps(lo))).boards.map(b => b.cards ?? []))
    const all = await cards()
    expect(all).toContain('https://marsh.example/n')
    expect(all).toContain('https://marsh.example/src')
    const off = await cards({ dids: [], sites: ['https://marsh.example/n', 'https://marsh.example/src'] })
    expect(off).toContain('https://kelp.example/n')
    expect(off).not.toContain('https://marsh.example/n')
    expect(off).not.toContain('https://marsh.example/src')
  })
})
