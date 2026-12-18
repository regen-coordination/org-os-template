import { createHash } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parseWallConfig } from '@org-os/portals/shape'
import { buildWall } from '@org-os/portals/wall'
import { openIndex } from '../../src/sources/index.ts'
import { drawWall } from '../../src/page/draw.ts'
import { mkdtempSync } from './made.ts'

/** The amount rule on index boards (ruled by p7D, 18 Dec 2026, (a), before 0.4.1): it keys on whose record it is. What an
 *  index board draws of ANOTHER group's own words (a need's or an offer's title, the network a link names, a member's
 *  name) is left out where it states an amount of money, read unbounded and cut after, and counted by the board's place,
 *  never named. The page's own group's records are drawn as before (a group's own amounts on its own page, ruled 29 Nov).
 *  A member's description is not checked in 0.4.1 (ruled: drawn as today; a windowed check for long text is 0.6.0's).
 *  Every account, name and record here is invented. */
const OWN = `did:plc:${'indexamountsown'.padEnd(24, 'a')}`, TIDE = `did:plc:${'indexamountstide'.padEnd(24, 'b')}`, MARSH = `did:plc:${'indexamountsmarsh'.padEnd(24, 'c')}`
const N = 'org.orgosnetwork'
const rec = (did: string, coll: string, n: number, value: object) => ({ uri: `at://${did}/${N}.${coll}/${n}`, did, value })
function snapshot() {
  const dir = mkdtempSync(join(tmpdir(), 'indexamounts-')); mkdirSync(join(dir, 'records'))
  const files: Record<string, string> = {}
  const put = (name: string, coll: string, records: object[]) => { const t = JSON.stringify({ collection: `${N}.${coll}`, records }); writeFileSync(join(dir, 'records', name), t); files[`records/${name}`] = createHash('sha256').update(t).digest('hex') }
  put('needs.json', 'need', [
    rec(TIDE, 'need', 1, { title: 'Kiln repair fund: €4,000', status: 'open', createdAt: '2026-12-03T00:00:00Z' }),
    rec(TIDE, 'need', 2, { title: 'A second kiln', status: 'open', createdAt: '2026-12-02T00:00:00Z' }),
    rec(OWN, 'need', 3, { title: 'Our kiln costs €900', status: 'open', createdAt: '2026-12-01T00:00:00Z' }),
  ])
  put('offers.json', 'offer', [
    rec(TIDE, 'offer', 4, { title: 'Kiln time at $50 an hour', status: 'open', createdAt: '2026-12-04T00:00:00Z' }),
    rec(TIDE, 'offer', 5, { title: 'Seed swap mornings', status: 'open', createdAt: '2026-12-05T00:00:00Z' }),
  ])
  put('profiles.json', 'profile', [
    rec(TIDE, 'profile', 6, { name: 'Tide Works', description: 'We raised €10,000 for the kiln last year.' }),
    rec(MARSH, 'profile', 7, { name: 'Marsh Fund €2,000', description: 'A marsh group.' }),
    rec(OWN, 'profile', 8, { name: 'Seed Library €1', description: 'Its own words.' }),
  ])
  put('links.json', 'link', [
    rec(TIDE, 'link', 9, { network: 'A pool of $5,000', relation: 'memberOf' }),
    rec(TIDE, 'link', 10, { network: 'Kelp Network', relation: 'memberOf' }),
    rec(OWN, 'link', 11, { network: 'The €300 circle', relation: 'memberOf' }),
  ])
  writeFileSync(join(dir, 'snapshot.json'), JSON.stringify({ readAt: new Date().toISOString(), accounts: [{ name: 'Seed Library', did: OWN }, { name: 'Tide Works', did: TIDE }, { name: 'Marsh Group', did: MARSH }], files }))
  return dir
}
const wall = (boards: string) => parseWallConfig(`portal: 2\nstarter: group\nabout: "${OWN}"\ntheme: linen\ncopy: { title: Example, headline: H. }\nboards:\n${boards}`, 'indexamounts')
const build = async (boards: string) => {
  const said: string[] = [], notes: string[] = []
  const model = await buildWall(mkdtempSync(join(tmpdir(), 'indexamounts-r-')), wall(boards), {
    fetch: (async () => { throw new Error('offline') }) as never, reader: {} as never, names: () => () => true,
    index: openIndex(snapshot()), say: s => said.push(s), amounts: (h, n) => notes.push(`${h}: ${n}`),
  })
  return { model, shown: JSON.stringify(model), page: drawWall(model), said, notes }
}

describe('the amount rule on index boards keys on whose record it is', () => {
  it('another group\'s need stating an amount is not drawn, read unbounded and cut after; the page\'s own need is drawn', async () => {
    const { shown, page, said, notes } = await build(`  - kind: needs\n    heading: Needs\n    source: { index: { limit: 2 } }\n`)
    expect(shown).not.toContain('€4,000')
    expect(page).not.toContain('€4,000')
    expect(shown).toContain('A second kiln')
    expect(shown, 'cut after: the own need fills the place the left-out one had').toContain('Our kiln costs €900')
    expect(said).toContain('board 1: 1 record another group wrote is not drawn: its words state an amount of money')
    expect(notes, 'the notes\' own count is not used for it').toEqual([])
    expect(said.join('\n')).not.toMatch(/kiln repair|tide works/i)
  })
  it('an asks board: another group\'s need and offer stating an amount are not drawn, the rest are', async () => {
    const { shown, page, said } = await build(`  - kind: asks\n    heading: Asks\n    source: { index: { limit: 10 } }\n`)
    for (const gone of ['€4,000', '$50']) { expect(shown).not.toContain(gone); expect(page).not.toContain(gone) }
    for (const kept of ['A second kiln', 'Seed swap mornings', 'Our kiln costs €900']) expect(shown).toContain(kept)
    expect(said).toContain('board 1: 2 records another group wrote are not drawn: their words state an amount of money')
  })
  it('a networks board of another member: a network named with an amount is not drawn; of the page\'s own member, it is', async () => {
    const other = await build(`  - kind: networks\n    heading: Its networks\n    source: { index: { limit: 1, member: "${TIDE}" } }\n`)
    expect(other.shown).not.toContain('$5,000')
    expect(other.shown, 'cut after').toContain('Kelp Network')
    expect(other.said).toContain('board 1: 1 record another group wrote is not drawn: its words state an amount of money')
    const own = await build(`  - kind: networks\n    heading: Our networks\n    source: { index: { limit: 10, member: "${OWN}" } }\n`)
    expect(own.shown).toContain('The €300 circle')
    expect(own.said.join('\n')).not.toContain('another group wrote')
  })
  it('a members board: a member whose name states an amount is left out and counted; a description is not checked (0.4.1); the own member is drawn', async () => {
    const { shown, said } = await build(`  - kind: members\n    heading: Members\n    source: { index: { limit: 10 } }\n`)
    expect(shown).not.toContain('Marsh Fund')
    expect(shown).toContain('Tide Works')
    expect(shown, 'the description is drawn as today').toContain('We raised €10,000 for the kiln last year.')
    expect(shown).toContain('Seed Library €1')
    expect(said).toContain('board 1: 1 record another group wrote is not drawn: its words state an amount of money')
  })
  it('a board of the page\'s own member reads as before: nothing left out, nothing said', async () => {
    const { shown, said } = await build(`  - kind: needs\n    heading: Our needs\n    source: { index: { limit: 10, member: "${OWN}" } }\n`)
    expect(shown).toContain('Our kiln costs €900')
    expect(said.join('\n')).not.toContain('another group wrote')
  })
})
