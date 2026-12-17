import { writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parseWallConfig } from '@org-os/portals/shape'
import { buildWall } from '@org-os/portals/wall'
import { openIndex } from '../../src/sources/index.ts'
import { mkdtempSync } from './made.ts'

/** The finding ruled (p7D, 17 Dec 2026): a build given the leave-off list and an index that did not apply one would draw
 *  the index's own groups unfiltered, the list reaching only what the page's file holds. Such a build is refused, a
 *  preview too. A snapshot opened with no list, for a build given none, is as it was. Every name here is invented. */
const snapshot = () => { const d = mkdtempSync(join(tmpdir(), 'indexlist-')); writeFileSync(join(d, 'snapshot.json'), JSON.stringify({ readAt: new Date().toISOString(), accounts: [], files: {} })); return d }
const WALL = parseWallConfig('portal: 2\nstarter: network\ntheme: atlas\ncopy: { title: T, headline: H. }\nboards:\n  - { kind: runs, source: { list: [{ title: Tide Board }] } }\n', 'x')
const LIST = { dids: [], sites: ['https://marsh.example'] }
const build = (o: object) => buildWall(mkdtempSync(join(tmpdir(), 'indexlist-r-')), WALL, { fetch: (async () => { throw new Error('offline') }) as never, reader: {} as never, ...o })
const SAID = 'the index was opened without the leave-off list this build was given'

describe('a leave-off list given with an index that did not apply it', () => {
  it('is refused in one sentence, for the public and in a preview', async () => {
    await expect(build({ leaveOff: LIST, index: openIndex(snapshot()) })).rejects.toThrow(SAID)
    await expect(build({ leaveOff: LIST, index: openIndex(snapshot()), preview: true })).rejects.toThrow(SAID)
  })
  it('the same index opened with the list builds; a snapshot with no list, for a build given none, builds as before', async () => {
    await expect(build({ leaveOff: LIST, index: openIndex(snapshot(), { leaveOff: LIST }) })).resolves.toBeDefined()
    await expect(build({ index: openIndex(snapshot()) })).resolves.toBeDefined()
    await expect(build({ index: openIndex(snapshot()), preview: true })).resolves.toBeDefined()
  })
})

/** The one thing left, ruled (p7D, 17 Dec 2026, 0.4.1): the index says which list it applied, as a sha256 of the list's
 *  canonical form and nothing of its content; the wall refuses a list that is not that one; a page made in memory or in
 *  a browser takes the list once and opens the index with it, so a caller cannot hand two. */
import { buildInMemory } from '../../src/memory.ts'
import { listSha } from '../../src/leaveOffJudge.ts'
const OTHER = 'the index was opened with another leave-off list than this build was given'
describe('the index says which list it applied, and the wall compares', () => {
  it('a sha256 of the list, the same for the same list in any order, never its words', async () => {
    const r = openIndex(snapshot(), { leaveOff: { dids: ['did:plc:bbbb', 'did:plc:aaaa'], sites: ['https://marsh.example', 'https://kelp.example'] } })
    expect(r.leftOffBy).toMatch(/^[0-9a-f]{64}$/)
    expect(r.leftOffBy).toBe(await listSha({ dids: ['did:plc:aaaa', 'did:plc:bbbb', 'did:plc:aaaa'], sites: ['https://kelp.example', 'https://marsh.example'] }))
    expect(r.leftOffBy).not.toBe(await listSha({ dids: [], sites: ['https://marsh.example'] }))
    expect(JSON.stringify(Object.entries(r).filter(([, v]) => typeof v !== 'function'))).not.toMatch(/marsh|kelp|aaaa/)
  })
  it('an index opened with another list is refused, a preview too; the same list (another object, another order) builds', async () => {
    const other = openIndex(snapshot(), { leaveOff: { dids: [], sites: [] } })
    await expect(build({ leaveOff: LIST, index: other })).rejects.toThrow(OTHER)
    await expect(build({ leaveOff: LIST, index: other, preview: true })).rejects.toThrow(OTHER)
    await expect(build({ leaveOff: { sites: ['https://marsh.example'], dids: [] }, index: openIndex(snapshot(), { leaveOff: LIST }) })).resolves.toBeDefined()
  })
  it('an index that says it applied a list and not which one is refused beside a list', async () => {
    await expect(build({ leaveOff: LIST, index: Object.assign(() => [], { leftOff: true as const, off: () => false }) })).rejects.toThrow(OTHER)
  })
})

describe('a page made in memory takes the list once and opens the index with it', () => {
  it('its index is an opener, handed the build\'s own list, once', async () => {
    const asked: unknown[] = []
    const opened = await buildInMemory({ wall: WALL, preview: true, fetch: (async () => { throw new Error('offline') }) as never, reader: {} as never, asset: async () => new Uint8Array(), leaveOff: LIST,
      openIndex: o => { asked.push(o.leaveOff); return openIndex(snapshot(), o) } }).catch(e => e)
    expect(asked).toEqual([LIST])
    expect(String(opened)).not.toContain(OTHER)
    // @ts-expect-error: an index already open is not taken beside the list any more
    const typed: Parameters<typeof buildInMemory>[0] = { wall: WALL, fetch: fetch, reader: {} as never, asset: async () => new Uint8Array(), index: openIndex(snapshot()) }
    expect(typed).toBeDefined()
  })
})
