import { readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { INDEX_MADE, openIndex } from '../../src/sources/index.ts'
import { mkdtempSync } from './made.ts'
import { parseWallConfig } from '@org-os/portals/shape'
import { buildWall, type WallDeps } from '@org-os/portals/wall'
import { SAMPLE_SAID } from '../../src/indexMade.ts'

/** The commons pilot (p7D, 16 Dec 2026): the README and the refusal for a missing index named two different commands, in
 *  a place neither runs. Both now say the one sentence: the portals repository's root, index:rebuild, then index:snapshot. */
describe('where an index is made, said one way', () => {
  it('the refusal for a missing index and the README say the same sentence', () => {
    expect(INDEX_MADE).toBe("in the portals repository, at its root, `npm run index:rebuild` makes the network's index and `npm run index:snapshot` then a snapshot of it")
    expect(() => openIndex(mkdtempSync(join(tmpdir(), 'portals-noindex-')))).toThrow(INDEX_MADE)
    const readme = readFileSync(join(import.meta.dirname, '..', '..', 'README.dist.md'), 'utf8').replace(/\s+/g, ' ')
    expect(readme).toContain(INDEX_MADE)
    expect(readme).not.toMatch(/in its `index\/` folder/)
  })
})

/** 0.4.1, item I: what a build says when a board needs an index it was not given names the snapshot, how it is made,
 *  and the package's sample for a first look. */
describe('without an index, the build says where one comes from', () => {
  const offline = (() => { throw new Error('fetched') }) as unknown as typeof fetch
  const deps = (o: Partial<WallDeps> = {}): WallDeps => ({ fetch: offline, reader: {} as never, names: () => () => true, ...o })
  const wall = (y: string) => parseWallConfig(`portal: 2\nstarter: network\ntheme: atlas\ncopy: { title: T, headline: H. }\n${y}`, 'x')
  it('a public build of a board that reads the index, the snapshot, or opening: reads: each refusal names both', async () => {
    for (const w of [wall('boards:\n  - { kind: knows, source: { index: { limit: 4 } } }\n'), wall('boards:\n  - { kind: record, source: { certified: { show: updates, limit: 4 } } }\n'), wall('opening: reads\nboards:\n  - { kind: runs, source: { list: [{ title: A }] } }\n')]) {
      const e = await buildWall(mkdtempSync(join(tmpdir(), 'portals-ni-')), w, deps({ audience: 'public' })).then(() => undefined, (x: Error) => x.message)
      expect(e).toContain(INDEX_MADE)
      expect(e).toContain(SAMPLE_SAID)
    }
  })
  it('a preview that leaves a board out for it says both too', async () => {
    const said: string[] = []
    await buildWall(mkdtempSync(join(tmpdir(), 'portals-ni-')), wall('boards:\n  - { kind: knows, source: { index: { limit: 4 } } }\n  - { kind: runs, source: { list: [{ title: A }] } }\n'), deps({ preview: true, leaveUnindexed: true, say: x => said.push(x) }))
    const line = said.find(x => x.includes('left out'))!
    expect(line).toContain(INDEX_MADE)
    expect(line).toContain(SAMPLE_SAID)
  })
  it('a preview whose opening reads counts it was not given says both (swarm F3, 4)', async () => {
    const said: string[] = []
    await buildWall(mkdtempSync(join(tmpdir(), 'portals-ni-')), wall('opening: reads\nboards:\n  - { kind: runs, source: { list: [{ title: A }] } }\n'), deps({ preview: true, leaveUnindexed: true, say: x => said.push(x) }))
    const line = said.find(x => x.includes('opening: reads counts'))!
    expect(line).toContain(INDEX_MADE)
    expect(line).toContain(SAMPLE_SAID)
  })
  it('the sentence for the sample names its folder in the package and that it is a preview only', () => {
    expect(SAMPLE_SAID).toBe("to see the page before the network's members publish, this package's `samples/snapshot` folder builds a preview (--preview)")
  })
})
