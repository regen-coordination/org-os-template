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
      openIndex: o => { asked.push(o.leaveOff); return openIndex(snapshot(), o) } })
    expect(asked).toEqual([LIST])
    expect([...opened.files.keys()]).toContain('index.html')
    // @ts-expect-error: an index already open is not taken beside the list any more
    const typed: Parameters<typeof buildInMemory>[0] = { wall: WALL, fetch: fetch, reader: {} as never, asset: async () => new Uint8Array(), index: openIndex(snapshot()) }
    expect(typed).toBeDefined()
  })
})

/** Swarm F2 on 0.4.1's E (17 Dec 2026): what a starter puts where a page shows it, said by its place; the line says
 *  which places when there are more than five, and how many it does not name. */
import { readFileSync } from 'node:fs'
import { starterWordsLeft, starterWordsLine, fillStarter } from '../../src/starter.ts'
describe('the starter words a build still finds', () => {
  const project = readFileSync(new URL('../../starters/project.yaml', import.meta.url), 'utf8')
  it('a standing board\'s today and next lines are starter words where a page shows them', () => {
    const left = starterWordsLeft(fillStarter(project, 'Tidepool'), [project])
    expect(left.filter(p => /\.today\[0\]$/.test(p))).toHaveLength(1)
    expect(left.filter(p => /\.next\[0\]$/.test(p))).toHaveLength(1)
  })
  it('more than five places: the first five named, and how many more', () => {
    const places = ['a', 'b', 'c', 'd', 'e', 'f', 'g']
    expect(starterWordsLine('portals/x.yaml', places)).toContain('in 7 places, the first five: a, b, c, d, e, and 2 more')
    expect(starterWordsLine('portals/x.yaml', places.slice(0, 2))).toContain('in 2 places (a, b)')
  })
})

/** F1 on H, ruled (p7D, 17 Dec 2026): a page that draws groups that did not ask to be on it, with no way to be left off,
 *  is refused for the public on its file alone, before anything is read or fetched; when it also reads an index it was
 *  not given, one sentence says both. Every name and host here is invented. */
const UNASKED = (index: boolean) => parseWallConfig(`portal: 2\nstarter: network\ntheme: linen\ncopy: { title: Tidepool, headline: H. }\nboards:\n  - kind: networks\n    heading: Near us\n    source: { list: [{ title: Kelp Commons, href: "https://kelp.example", read: "2026-12-01" }] }\n${index ? '  - { kind: latest, source: { index: { limit: 3 } } }\n' : ''}`, 'tidepool')
// an empty names list and a page check that passes, so the refusal asked here is H's alone (the names refusal comes first)
const NOTHING = { names: () => () => true, check: () => {}, fetch: (async () => { throw new Error('fetched') }) as never, reader: new Proxy({}, { get: () => () => { throw new Error('read') } }) as never, asset: async () => { throw new Error('asset read') } }
const NO_WAY = 'has no leave_off: the page says no way to be left off, so it is not built for the public'
describe('a page with no way to be left off, refused before anything is read', () => {
  it('in memory, for the public: the refusal, with nothing fetched or read', async () => {
    const e = await buildInMemory({ wall: UNASKED(false), preview: false, leaveOff: { dids: [], sites: [] }, ...NOTHING }).catch((x: Error) => x)
    expect(String(e)).toContain(NO_WAY)
    expect(String(e)).not.toContain('reads the network\'s index')
  })
  it('when it also reads an index it was not given, one sentence says both', async () => {
    const e = await buildInMemory({ wall: UNASKED(true), preview: false, leaveOff: { dids: [], sites: [] }, ...NOTHING }).catch((x: Error) => x)
    expect(String(e)).toContain(NO_WAY)
    expect(String(e)).toContain('; and it reads the network\'s index, which this build was not given (--index; ')
    expect(String(e)).toContain(': give leave_off in the file and the index, or build a preview (--preview)')
  })
  it('the index is opened only after the file is allowed: an opener that throws is never called for a refused page (swarm G1)', async () => {
    let called = 0
    const opener = () => { called++; throw new Error('opened') }
    const e = await buildInMemory({ wall: UNASKED(true), preview: false, leaveOff: { dids: [], sites: [] }, openIndex: opener, ...NOTHING }).catch((x: Error) => x)
    expect(String(e)).toContain(NO_WAY)
    expect(String(e)).not.toContain('opened')
    expect(called).toBe(0)
  })
  it('a page that passes (the same page, as a preview) opens it once, with the build\'s list (swarm G1)', async () => {
    const asked: unknown[] = []
    const out = await buildInMemory({ wall: UNASKED(true), preview: true, fetch: (async () => { throw new Error('offline') }) as never, reader: {} as never, asset: async () => new Uint8Array(), leaveOff: { dids: [], sites: [] }, names: () => () => true, check: () => {},
      openIndex: o => { asked.push(o.leaveOff); return openIndex(snapshot(), o) } })
    expect(asked).toEqual([{ dids: [], sites: [] }])
    expect([...out.files.keys()]).toContain('index.html')
  })
})
