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
