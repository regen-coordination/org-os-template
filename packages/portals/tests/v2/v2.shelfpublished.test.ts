import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parseWallConfig } from '@org-os/portals/shape'
import { buildWall, type WallDeps } from '@org-os/portals/wall'
import type { AccountReader } from '@org-os/portals/sources/account'
import { mkdtempSync } from './made.ts'

/** A shelf note may carry its own day, `published:`, so a record of shelves runs in publishing order (0.4.1, p7D's 04:52Z
 *  ruling 3). The day drawn stays the day it was read. Every name is invented. */
const note = (t: string, read: string, published?: string) => ({ title: t, library: 'Example Library', how: 'site', read, href: `https://library.example.org/${t.toLowerCase().replace(/\s+/g, '-')}`, ...(published ? { published } : {}) })
const file = (notes: object[], kind = 'record') => parseWallConfig(`portal: 2\nstarter: network\ntheme: meadow\ncopy: { title: T, headline: H. }\nshelves: ${JSON.stringify([{ name: 'Soil', notes }])}\nboards:\n  - { kind: ${kind}, source: { shelves: true } }\n`, 'x')
const deps: WallDeps = { fetch: (() => { throw new Error('fetched') }) as unknown as typeof fetch, reader: {} as AccountReader, names: () => () => true, leaveOff: { dids: [], sites: [] } }
const order = async (notes: object[], kind = 'record') => (await buildWall(mkdtempSync(join(tmpdir(), 'portals-shelfpub-')), file(notes, kind), deps)).boards[0]!.items.map(i => (kind === 'record' ? i.text : i.title))

describe('a shelf note\'s published day', () => {
  it('a record of shelves runs by the day each note was published, newest first, where a note gives one; by the day read where not', async () => {
    const notes = [note('Clay', '2026-12-01', '2025-03-01'), note('Loam', '2026-11-01', '2026-06-01'), note('Silt', '2026-10-01')]
    expect(await order(notes)).toEqual(['Silt', 'Loam', 'Clay'])
    expect(await order(notes.map(({ published: _p, ...n }: { published?: string }) => n)), 'none given: the day read, as before').toEqual(['Clay', 'Loam', 'Silt'])
  })
  it('the day drawn is still the day it was read', async () => {
    const b = (await buildWall(mkdtempSync(join(tmpdir(), 'portals-shelfpub-')), file([note('Clay', '2026-12-01', '2025-03-01')]), deps)).boards[0]!
    expect(b.items[0]!.date).toBe('2026-12-01'); expect(b.items[0]!.dated).toBe('read')
  })
  it('collections keep the file\'s own order', async () => {
    expect(await order([note('Clay', '2026-12-01', '2025-03-01'), note('Loam', '2026-11-01', '2026-06-01')], 'collections')).toEqual(['Clay', 'Loam'])
  })
  it('is a day, refused in the file\'s place where it is not one', () => {
    expect(() => file([note('Clay', '2026-12-01', 'last spring')])).toThrow(/shelves\[0\]\.notes\[0\]\.published/)
  })
})
