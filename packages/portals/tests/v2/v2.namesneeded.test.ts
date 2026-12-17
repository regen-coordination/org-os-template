import { mkdirSync, writeFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { run, type Io } from '@org-os/portals/cli'
import { parseWallConfig, type BoardSpec, type WallConfig } from '@org-os/portals/shape'
import type { AccountReader } from '@org-os/portals/sources/account'
import { buildInMemory } from '../../src/memory.ts'
import { writtenSourcesOf } from '../../src/wallCore.ts'
import { drawsReadGroups } from '../../src/shape.ts'
import { mkdtempSync } from './made.ts'

/** The README's promise, kept in 0.3.0 (p7D, 16 Dec 2026): a public build of a page with a board drawn from notes or
 *  records people wrote is refused without a names list to check them against, before anything is read; an empty list is
 *  a list. In the shared core, so the command, the page made in memory and the browser agree. Everything is invented. */
const DID = `did:plc:${'namesneeded'.padEnd(24, 'a')}`
const base = parseWallConfig(`portal: 2\nstarter: library\ntheme: linen\ncopy: { title: Riverbend Commons, headline: What the river keeps. }\nboards:\n  - { kind: joining, source: { list: [{ title: Bring a net }] } }\n`, 'riverbend')
const LEAVE_OFF = 'https://riverbend.example/leave-off'
const wallWith = (board: BoardSpec, more: Partial<WallConfig> = {}): WallConfig => ({ ...base, boards: [...base.boards, board], ...more })
const COVERED: [string, BoardSpec][] = [
  ['account', { kind: 'notes', source: { account: { did: DID } } } as unknown as BoardSpec],
  ['account', { kind: 'cards', source: { account: { did: DID, reads: 'datasets' } } } as unknown as BoardSpec],
  ['index', { kind: 'latest', source: { index: { limit: 1 } } } as unknown as BoardSpec],
  ['library', { kind: 'collections', source: { library: { own: true, limit: 1 } } } as unknown as BoardSpec],
  ['library', { kind: 'collections', source: { library: { name: 'seeds', limit: 1 } } } as unknown as BoardSpec],
  ['certified', { kind: 'record', source: { certified: { show: 'updates', limit: 1 } } } as unknown as BoardSpec],
  ['shelves', { kind: 'record', source: { shelves: true } } as unknown as BoardSpec],
  // words somebody else wrote: an event's summary, a call's name, a release's tag (p7D, 16 Dec 2026)
  ['calendar', { kind: 'calendar', source: { calendar: 'https://cal.example/days.ics' } } as unknown as BoardSpec],
  ['funding', { kind: 'pools', source: { funding: { show: 'pools', limit: 1 } } } as unknown as BoardSpec],
  ['repository', { kind: 'build', source: { repository: 'example-org/tidepool' } } as unknown as BoardSpec],
]
/** Not covered: the instance's own words (list, development, portals) and what a public build never reads (members, space). */
const NOT_COVERED: BoardSpec[] = [
  { kind: 'standing', source: { development: 'tidepool' } } as unknown as BoardSpec,
  { kind: 'with', source: { portals: ['other'] } } as unknown as BoardSpec,
  { kind: 'list', source: { members: 3 } } as unknown as BoardSpec,
]
const asset = (path: string) => readFile(join(new URL('../..', import.meta.url).pathname, 'assets', path)).then(b => new Uint8Array(b))
const untouched = (() => { throw new Error('read before the names list was asked for') }) as unknown as typeof fetch
const unread = new Proxy({}, { get: () => () => { throw new Error('read before the names list was asked for') } }) as unknown as AccountReader
const SAID = /draws notes or records people wrote .* and this build was given no names list to check them against/

describe('a page with notes or records people wrote is built only with a names list', () => {
  it('knows which sources those are, and that a page with none needs no list', () => {
    for (const [source, board] of COVERED) expect(writtenSourcesOf(wallWith(board))).toEqual([source])
    expect(writtenSourcesOf(base)).toEqual([])
    for (const board of NOT_COVERED) expect(writtenSourcesOf(wallWith(board))).toEqual([])
    expect(writtenSourcesOf({ ...base, opening: 'reads' } as WallConfig)).toEqual(['index'])
  })
  it('the page made in memory, as a browser makes it, is refused for each, before anything is read', async () => {
    // the page says how to be left off, so the refusal met is the one this test is about (p7D, 17 Dec 2026)
    for (const [source, board] of COVERED) {
      const got = buildInMemory({ wall: wallWith(board, { leaveOff: LEAVE_OFF }), preview: false, fetch: untouched, reader: unread, asset })
      await expect(got).rejects.toThrow(SAID)
      await expect(buildInMemory({ wall: wallWith(board, { leaveOff: LEAVE_OFF }), preview: false, fetch: untouched, reader: unread, asset })).rejects.toThrow(`(${source})`)
    }
  })
  it('when the page also says no way to be left off, that refusal on its file alone comes first, and nothing is read (the order, ruled 17 Dec 2026)', async () => {
    const both = COVERED.filter(([, board]) => drawsReadGroups(wallWith(board)))
    expect(both.length).toBeGreaterThan(0)
    for (const [, board] of both) {
      const e = await buildInMemory({ wall: wallWith(board), preview: false, fetch: untouched, reader: unread, asset }).catch((x: Error) => x)
      expect(String(e)).toContain('has no leave_off: the page says no way to be left off, so it is not built for the public')
      expect(String(e)).not.toMatch(SAID)
    }
  })
  it('the page made in memory with a names list but no page check is refused too: no silent empty check (p7D, 16 Dec 2026)', async () => {
    for (const [, board] of COVERED) {
      await expect(buildInMemory({ wall: wallWith(board), preview: false, fetch: untouched, reader: unread, names: () => () => true, asset })).rejects.toThrow(/draws notes or records people wrote .* and this build was given no page check/)
    }
  })
  it('the command refuses it without --names, and builds it with an empty names file', async () => {
    const r = mkdtempSync(join(tmpdir(), 'portals-names-')); mkdirSync(join(r, 'portals'))
    writeFileSync(join(r, 'portals', 'riverbend.yaml'), 'portal: 2\nstarter: library\ntheme: linen\ncopy: { title: Riverbend Commons, headline: What the river keeps. }\nboards:\n  - { kind: collections, source: { library: { own: true, limit: 3 } } }\n')
    const said = { out: [] as string[], err: [] as string[] }, o: Io = { out: l => said.out.push(l), err: l => said.err.push(l), cwd: r, now: () => '2026-12-16T00:00:00.000Z' }
    expect(await run(['build', 'riverbend', '--out', 'out'], o)).toBe(1)
    expect(said.err.join('\n')).toMatch(SAID)
    writeFileSync(join(r, 'names.txt'), '')
    expect(await run(['build', 'riverbend', '--out', 'out2', '--names', 'names.txt'], o)).toBe(0)
  })
})
