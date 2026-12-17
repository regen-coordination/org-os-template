import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parseWallConfig } from '@org-os/portals/shape'
import { buildWall, type WallDeps } from '@org-os/portals/wall'
import type { AccountReader } from '@org-os/portals/sources/account'
import { drawWall } from '../../src/page/draw.ts'
import { pageProblemsOf, peopleOfNames, titleRuleOf } from '../../src/nameRules.ts'
import { mkdtempSync } from './made.ts'

/** 0.4.0, GATE.md part 3a: the item rule, asked once before an item is drawn, of every string it carries (drawn or not), for
 *  every item of a board that reads words people wrote, not only notes; and one answer for one record on every board.
 *  Every account, record and name is invented. */
const DID = `did:plc:${'itemrule'.padEnd(24, 'a')}`, KB = 'org.example.seeds.kb', NEED = 'org.orgosnetwork.need'
const note = (id: string, o: object = {}) => ({ id, title: `Note ${id}`, public_use: 'reviewed-for-explanation', maturity: 'reviewed', last_reviewed: '2026-11-20', ...o })
function reader(all: Record<string, Record<string, unknown>[]>): AccountReader {
  const held: Record<string, Record<string, unknown>[]> = { 'app.certified.actor.organization': [{ displayName: 'Example Seed Library' }], ...all }
  return {
    async resolveDid() { return { pds: 'https://pds.example.org' } },
    async json(url) {
      const u = new URL(url), q = u.searchParams
      if (u.pathname.endsWith('describeRepo')) return { json: { did: DID, collections: Object.keys(held) } }
      const c = q.get('collection')!
      return { json: { records: (held[c] ?? []).map((value, i) => ({ uri: `at://${DID}/${c}/${i}`, value })) } }
    },
    pageLimit: 100, listMaxBytes: 1024 * 1024,
  }
}
const offline = (() => { throw new Error('fetched') }) as unknown as typeof fetch
const people = peopleOfNames('Ada Quillfeather\n')
const deps = (all: Record<string, Record<string, unknown>[]>, said: string[]): WallDeps => ({ fetch: offline, reader: reader(all), names: () => titleRuleOf(people), say: s => said.push(s) })
const wall = (boards: string) => parseWallConfig(`portal: 2\nstarter: group\nabout: "${DID}"\ntheme: linen\ncopy: { title: Example, headline: H. }\nboards:\n${boards}`, 'itemrule')

describe('an item of a board that reads words people wrote is left out by the item rule, not only a note', () => {
  it('a need whose words hold a listed name is not drawn, is counted, and the page passes the page check', async () => {
    const said: string[] = []
    const needs = { [NEED]: [{ title: 'A second kiln', status: 'open', createdAt: '2026-12-01T00:00:00Z' }, { title: 'Help Ada Quillfeather move the kiln', status: 'open', createdAt: '2026-12-02T00:00:00Z' }] }
    const model = await buildWall(mkdtempSync(join(tmpdir(), 'itemrule-')), wall(`  - kind: needs\n    heading: Its needs\n    source: { account: { did: "${DID}", reads: needs, limit: 10 } }\n`), deps(needs, said))
    expect(JSON.stringify(model)).toContain('A second kiln')
    expect(JSON.stringify(model)).not.toMatch(/quillfeather/i)
    expect(said).toContain('“Its needs”: 1 of its 2 items is not drawn: the name check refused its words or an address')
    expect(said.join('\n')).not.toMatch(/quillfeather/i)
    expect(pageProblemsOf(people, drawWall(model))).toEqual([])
  })
})

describe('one record, one answer, on every board', () => {
  it('a note whose name is in what one board carries of it (its card\'s subject) is drawn on no board, and said once for each', async () => {
    const said: string[] = []
    const kb = { [`${KB}.resource`]: [note('a', { url: 'https://kb.example/notes/soil' }), note('b', { url: 'https://kb.example/notes/seed', domain: 'ada-quillfeather' })] }
    const boards = `  - kind: notes\n    heading: Its notes\n    source: { account: { did: "${DID}", limit: 10 } }\n  - kind: collections\n    heading: Its subjects\n    source: { account: { did: "${DID}", limit: 10, subjects: 5 } }\n`
    const model = await buildWall(mkdtempSync(join(tmpdir(), 'itemrule-')), wall(boards), deps(kb, said))
    const shown = JSON.stringify(model)
    expect(shown).toContain('Note a')
    expect(shown).not.toContain('Note b')
    expect(shown).not.toMatch(/quillfeather/i)
    // a board's line counts what ITS OWN check refused (p7D, 17 Dec 2026, from the ReFi DAO pilot): the notes board refused
    // nothing itself, so it says nothing; the record left out on it for the subjects board's answer is said once, by the wall
    expect(said.filter(s => s.startsWith('“Its notes”'))).toHaveLength(0)
    expect(said.filter(s => s.startsWith('“Its subjects”'))).toEqual(['“Its subjects”: 1 of its 2 notes is not drawn: the name check refused a title, the words or names beside it, or an address'])
    expect(said).toContain('1 record is not drawn on a board whose own check passed it: another board\'s check refused it, and a record has one answer on every board')
    expect(pageProblemsOf(people, drawWall(model))).toEqual([])
  })
  it('a note within the notes board\'s limit that another board refuses is counted, and the wall drawn again once (swarm A1 F1\'s other side)', async () => {
    const said: string[] = []
    let checks = 0
    const kb = { [`${KB}.resource`]: [note('b', { url: 'https://kb.example/notes/seed', domain: 'ada-quillfeather' }), note('a', { url: 'https://kb.example/notes/soil' })] }
    const boards = `  - kind: notes\n    heading: Lately reviewed\n    source: { account: { did: "${DID}", limit: 1 } }\n  - kind: collections\n    heading: What it knows\n    source: { account: { did: "${DID}", limit: 10, subjects: 5 } }\n`
    const d = deps(kb, said), names = d.names!
    const model = await buildWall(mkdtempSync(join(tmpdir(), 'itemrule-')), wall(boards), { ...d, names: () => { checks++; return names() } })
    expect(said.filter(s => /^1 record is not drawn on a board whose own check passed it/.test(s))).toHaveLength(1)
    expect(checks, 'drawn again once').toBe(2)
    expect(JSON.stringify(model)).not.toContain('Note b')
  })
  it('a board\'s line counts its own refusals, not the wall\'s: the shape of the ReFi DAO pilot\'s "Lately reviewed"', async () => {
    const said: string[] = []
    const kb = { [`${KB}.resource`]: [note('a', { url: 'https://kb.example/notes/soil' }), note('b', { url: 'https://kb.example/notes/seed', domain: 'ada-quillfeather' }), note('c', { title: 'Ada Quillfeather on seed', url: 'https://kb.example/notes/kiln' })] }
    const boards = `  - kind: notes\n    heading: Lately reviewed\n    source: { account: { did: "${DID}", limit: 1 } }\n  - kind: collections\n    heading: What it knows\n    source: { account: { did: "${DID}", limit: 10, subjects: 5 } }\n`
    // the notes board draws one: the note its limit drops (b) is not drawn there whatever another board says, so it is not
    // counted as "not drawn on a board whose own check passed it", and the wall is not drawn again for it (swarm A1 F1)
    let checks = 0
    const d = deps(kb, said), names = d.names!
    const model = await buildWall(mkdtempSync(join(tmpdir(), 'itemrule-')), wall(boards), { ...d, names: () => { checks++; return names() } })
    expect(said.filter(s => s.startsWith('“Lately reviewed”'))).toEqual(['“Lately reviewed”: 1 of its 3 notes is not drawn: the name check refused a title, the words or names beside it, or an address'])
    expect(said.filter(s => s.startsWith('“What it knows”'))).toEqual(['“What it knows”: 2 of its 3 notes are not drawn: the name check refused a title, the words or names beside it, or an address'])
    expect(said.filter(s => /not drawn on a board whose own check passed/.test(s))).toEqual([])
    expect(checks, 'drawn once').toBe(1)
    expect(JSON.stringify(model)).toContain('Note a')
    expect(pageProblemsOf(people, drawWall(model))).toEqual([])
  })
})

describe('one answer is kept by a record\'s own address, never by a link two notes share', () => {
  it('of two notes with one link, the one that names somebody is left out and the other drawn', async () => {
    const said: string[] = []
    const kb = { [`${KB}.resource`]: [note('a', { title: 'A talk with Ada Quillfeather', url: 'https://kb.example/notes/shared' }), note('b', { url: 'https://kb.example/notes/shared' })] }
    const model = await buildWall(mkdtempSync(join(tmpdir(), 'itemrule-')), wall(`  - kind: notes\n    heading: Its notes\n    source: { account: { did: "${DID}", limit: 10 } }\n`), deps(kb, said))
    expect(JSON.stringify(model)).toContain('Note b')
    expect(JSON.stringify(model)).not.toMatch(/quillfeather/i)
  })
})
