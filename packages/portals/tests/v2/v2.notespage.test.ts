import { mkdtempSync } from './made.ts'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parseWallConfig } from '@org-os/portals/shape'
import { buildParts, buildWall, type WallDeps } from '@org-os/portals/wall'
import { drawBoard } from '../../src/page/draw.ts'
import { openIndex } from '../../src/sources/index.ts'
import type { AccountReader } from '@org-os/portals/sources/account'

/** 0.4.1, the design pass's bug (ELEMENTS.md, Board1; confirmed on 0.4.0): the own page of a board of notes drew every note
 *  as "posted an update", the group's name where the note's title goes. A note leads with its title, as the wall draws it.
 *  The shipped sample, every group and note invented. */
const SAMPLE = join(import.meta.dirname, '..', '..', 'samples', 'snapshot')
const NOBODY = { dids: [], sites: [] }
const wall = parseWallConfig('portal: 2\nstarter: network\ntheme: atlas\ncopy: { title: Tidepool, headline: H. }\nboards:\n  - kind: notes\n    heading: What its groups write\n    page: true\n    source: { index: { limit: 2 } }\n', 'x')

describe('a board of notes, on its own page', () => {
  it('draws each note by its title, never as an update', async () => {
    const deps: WallDeps = { fetch: (() => { throw new Error('fetched') }) as unknown as typeof fetch, reader: {} as never, names: () => () => true, preview: true, leaveOff: NOBODY, index: openIndex(SAMPLE, { leaveOff: NOBODY }) }
    const r = mkdtempSync(join(tmpdir(), 'portals-notes-')), model = await buildWall(r, wall, deps), parts = await buildParts(r, wall, model, deps)
    const notes = parts[0]!.board.items.filter(i => i.text !== undefined)
    expect(notes.length).toBeGreaterThan(2)
    const html = drawBoard({ title: 'Tidepool', part: parts[0]!, back: 'portal.html' })
    expect(html).not.toContain('posted an update')
    expect(html).not.toMatch(/<td>update<\/td>/)
    for (const it of notes) expect(html).toMatch(new RegExp(`<tr><td>(<a [^>]*>)?${it.text!.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(</a>)?</td>`))
  })
  it('read from a group\'s own account: each note by its title, never as an update', async () => {
    const DID = `did:plc:${'notespage'.padEnd(24, 'a')}`, KB = 'org.example.seeds.kb'
    const note = (id: string, day: string) => ({ id, title: `Note on ${id}`, public_use: 'reviewed-for-explanation', maturity: 'reviewed', last_reviewed: day })
    const all: Record<string, Record<string, unknown>[]> = { 'app.certified.actor.organization': [{ displayName: 'Example Seed Library' }], [`${KB}.resource`]: [note('soil', '2026-11-20'), note('rain', '2026-11-19'), note('seed', '2026-11-18'), note('frost', '2026-11-17')] }
    const reader: AccountReader = {
      async resolveDid() { return { pds: 'https://pds.example.org' } },
      async json(url) {
        const u = new URL(url), q = u.searchParams
        if (u.pathname.endsWith('describeRepo')) return { json: { did: DID, collections: Object.keys(all) } }
        const c = q.get('collection')!, rows = all[c] ?? []
        return { json: { records: rows.map((value, i) => ({ uri: `at://${DID}/${c}/${i}`, value })) } }
      },
      pageLimit: 100, listMaxBytes: 1024 * 1024,
    }
    const own = parseWallConfig(`portal: 2\nstarter: group\nabout: "${DID}"\ntheme: linen\ncopy: { title: Example, headline: H. }\nboards:\n  - kind: notes\n    heading: Its notes\n    page: true\n    source: { account: { did: "${DID}", limit: 2 } }\n`, 'x')
    const deps: WallDeps = { fetch: (() => { throw new Error('fetched') }) as unknown as typeof fetch, reader, names: () => () => true }
    const r = mkdtempSync(join(tmpdir(), 'portals-notes-')), model = await buildWall(r, own, deps), parts = await buildParts(r, own, model, deps)
    expect(parts.length).toBe(1)
    const html = drawBoard({ title: 'Example', part: parts[0]!, back: 'portal.html' })
    expect(html).not.toContain('posted an update')
    expect(html).not.toMatch(/<td>update<\/td>/)
    for (const t of ['soil', 'rain', 'seed', 'frost']) expect(html).toMatch(new RegExp(`<tr><td>(<a [^>]*>)?Note on ${t}(</a>)?</td>`))
    // everything else the note's row changes, each held (swarm H1, ruled): the count says notes, not lines; Whose is the
    // note's library; Kind is empty, never 'update'; It says is the note's review mark, here none
    expect(html).toContain('<p class="wall-shelf-n">4 notes</p>')
    expect(html).not.toContain('4 lines')
    const days: Record<string, string> = { soil: '20', rain: '19', seed: '18', frost: '17' }
    for (const [t, d] of Object.entries(days)) expect(html).toContain(`<tr><td>Note on ${t}</td><td>Example Seed Library</td><td></td><td></td><td>${d} Nov 2026</td><td></td></tr>`)
  })
})
