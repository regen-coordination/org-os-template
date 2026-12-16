import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parseWallConfig } from '@org-os/portals/shape'
import { buildWall, type WallDeps } from '@org-os/portals/wall'
import type { AccountReader } from '@org-os/portals/sources/account'
import { DISK } from '../../src/disk.ts'
import { mkdtempSync } from './made.ts'

/** Catalunya 13 and its control (p7D, 16 Dec 2026): a preview without an index leaves out the boards that read one, and says
 *  so, only where the build asks for it (the command and the in-memory build: leaveUnindexed); a build that does not ask,
 *  as the Hub's never does, refuses as 0.3.0 did, so nothing the Hub answers changes. Every name is invented. */
const unread = new Proxy({}, { get: () => () => { throw new Error('read an account') } }) as unknown as AccountReader
const wall = parseWallConfig('portal: 2\nstarter: collection\ntheme: meadow\ncopy: { title: Riverbend, headline: H. }\nleave_off: "https://riverbend.example/leave"\nboards:\n  - { kind: collections, heading: Across the network, source: { index: { subjects: 3, limit: 2 } } }\n  - { kind: list, heading: Join, source: { list: [{ title: Bring a bucket }] } }\n', 'x')
const deps = (o: Partial<WallDeps>): WallDeps => ({ fetch: (() => { throw new Error('fetched') }) as unknown as typeof fetch, reader: unread, disk: DISK, names: () => () => true, ...o })
const repo = () => mkdtempSync(join(tmpdir(), 'portals-unindexed-'))

describe('a preview without an index (Catalunya 13), and its control', () => {
  it('asked for, the board that reads the index is left out and said', async () => {
    const said: string[] = []
    const m = await buildWall(repo(), wall, deps({ preview: true, leaveUnindexed: true, say: s => said.push(s) }))
    expect(m.boards.map(b => b.heading)).toEqual(['Join'])
    expect(said.join('\n')).toMatch(/1 board reads the network's index, which this preview was not given \(--index\), and is left out: “Across the network”/)
  })
  it('not asked for, as in the Hub, a preview refuses as 0.3.0 did, in the Hub\'s own sentence where it gives one', async () => {
    await expect(buildWall(repo(), wall, deps({ preview: true }))).rejects.toThrow(/reads the index; build with --index/)
    await expect(buildWall(repo(), wall, deps({ preview: true, noIndex: 'the Hub has no network index' }))).rejects.toThrow('the Hub has no network index')
  })
  it('a public build refuses, asked or not', async () => {
    await expect(buildWall(repo(), wall, deps({ leaveUnindexed: true }))).rejects.toThrow(/reads the index/)
  })
})
