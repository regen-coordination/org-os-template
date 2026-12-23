import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parseWallConfig } from '@org-os/portals/shape'
import { buildWall } from '@org-os/portals/wall'
import { openIndex } from '../../src/sources/index.ts'
import { drawWall } from '../../src/page/draw.ts'
import { networkLinks } from '../../src/sources/link-state.js'
import { mkdtempSync } from './made.ts'

/** The amount rule on index boards (ruled by p7D, 18 Dec 2026, (a), before 0.4.1): it keys on whose record it is. What an
 *  index board draws of ANOTHER group's own words (a need's or an offer's title, the network a link names, a member's
 *  name) is left out where it states an amount of money, read unbounded and cut after, and counted by the board's place,
 *  never named. The page's own group's records are drawn as before (a group's own amounts on its own page, ruled 29 Nov).
 *  A member's description is not checked in 0.4.1 (ruled: drawn as today; a windowed check for long text is 0.6.0's).
 *  Every account, name and record here is invented. */
const OWN = `did:plc:${'indexamountsown'.padEnd(24, 'a')}`, TIDE = `did:plc:${'indexamountstide'.padEnd(24, 'b')}`, MARSH = `did:plc:${'indexamountsmarsh'.padEnd(24, 'c')}`
const REED = `did:plc:${'indexamountsreed'.padEnd(24, 'd')}`, FEN = `did:plc:${'indexamountsfen'.padEnd(24, 'e')}`
// the network the links name: an account on the roster, so the index has a state for each link (0.4.2, one membership rule)
const NET = `did:plc:${'indexamountsnet'.padEnd(24, 'f')}`, AT = '2026-12-01T00:00:00Z'
const N = 'org.orgosnetwork'
const rec = (did: string, coll: string, n: number, value: object) => ({ uri: `at://${did}/${N}.${coll}/${n}`, did, value })
function snapshot(more: { links?: object[]; orgs?: object[]; notes?: object[]; needs?: object[] } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'indexamounts-')); mkdirSync(join(dir, 'records'))
  const files: Record<string, string> = {}
  const put = (name: string, coll: string, records: object[]) => { const t = JSON.stringify({ collection: coll.includes('.') ? coll : `${N}.${coll}`, records }); writeFileSync(join(dir, 'records', name), t); files[`records/${name}`] = createHash('sha256').update(t).digest('hex') }
  const links = [
    rec(TIDE, 'link', 9, { subject: NET, network: 'A pool of $5,000', relation: 'memberOf', createdAt: AT }),
    rec(TIDE, 'link', 10, { subject: NET, network: 'Kelp Network', relation: 'memberOf', createdAt: AT }),
    rec(OWN, 'link', 11, { subject: NET, network: 'The €300 circle', relation: 'memberOf', createdAt: AT }),
    ...(more.links ?? []),
  ] as { uri: string; did: string; value: unknown }[]
  put('needs.json', 'need', [
    rec(TIDE, 'need', 1, { title: 'Kiln repair fund: €4,000', status: 'open', createdAt: '2026-12-03T00:00:00Z' }),
    rec(TIDE, 'need', 2, { title: 'A second kiln', status: 'open', createdAt: '2026-12-02T00:00:00Z' }),
    rec(OWN, 'need', 3, { title: 'Our kiln costs €900', status: 'open', createdAt: '2026-12-01T00:00:00Z' }),
    ...(more.needs ?? []),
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
    ...links,
  ])
  // links/state.json as the index writes it, by its own function: every account read
  const st = JSON.stringify({ readAt: AT, links: networkLinks(new Map([OWN, TIDE, MARSH, NET].map(d => [d, { records: links.filter(r => r.did === d), readAt: AT }]))) })
  mkdirSync(join(dir, 'links')); writeFileSync(join(dir, 'links', 'state.json'), st); files['links/state.json'] = createHash('sha256').update(st).digest('hex')
  if (more.orgs) put('orgs.json', 'app.certified.actor.organization', more.orgs)
  if (more.notes) put('notes.json', 'xyz.example.kb.encyclopediaEntry', more.notes)
  writeFileSync(join(dir, 'snapshot.json'), JSON.stringify({ readAt: new Date().toISOString(), accounts: [{ name: 'Seed Library', did: OWN }, { name: 'Tide Works', did: TIDE }, { name: 'Marsh Group', did: MARSH }, { name: 'Kelp Group', did: NET }, ...(more.orgs ? [{ name: 'Reed Group', did: REED }, { name: 'Fen Group', did: FEN }] : [])], files }))
  return dir
}
const wall = (boards: string, about = OWN) => parseWallConfig(`portal: 2\nstarter: group\nabout: "${about}"\ntheme: linen\ncopy: { title: Example, headline: H. }\nboards:\n${boards}`, 'indexamounts')
const build = async (boards: string, about = OWN, more: Parameters<typeof snapshot>[0] = {}, names: () => (t: string | undefined) => boolean = () => () => true) => {
  const said: string[] = [], notes: string[] = []
  const model = await buildWall(mkdtempSync(join(tmpdir(), 'indexamounts-r-')), wall(boards, about), {
    fetch: (async () => { throw new Error('offline') }) as never, reader: {} as never, names,
    index: openIndex(snapshot(more)), say: s => said.push(s), amounts: (h, n) => notes.push(`${h}: ${n}`),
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

  // round 2h, ruled by p7D (18 Dec 2026): (1) whose page is decided by an account the file states, never by a board's
  // member filter; (3)+(4) the words marked are the words drawn
  it('a file whose about names no account: a board filtered to the group\'s own account does not make its records the page\'s own, and the line says only what is true', async () => {
    const { shown, page, said } = await build(`  - kind: needs\n    heading: What it needs\n    source: { index: { limit: 10, member: "${OWN}" } }\n`, 'organization/Example')
    expect(shown).not.toContain('€900')
    expect(page).not.toContain('€900')
    expect(said).toContain('board 1: 1 record read from the index is not drawn: its words state an amount of money, and this file\'s about names no account (a did:), so none is read as the page\'s own')
    expect(said.join('\n')).not.toContain('another group')
  })
  it('a file whose about is the group\'s account: its own records are drawn on a board with no member filter too', async () => {
    const { shown } = await build(`  - kind: asks\n    heading: Asks\n    source: { index: { limit: 10 } }\n`)
    expect(shown).toContain('Our kiln costs €900')
  })
  // 0.4.2 (one membership rule): a network named as a list is no link by the index's rule, so it has no state and is not drawn
  // at all; the count is of the one link that is drawn's place (was 2 in 0.4.1, the list counted with it)
  it('a network named as a list is no link by the index\'s rule: not drawn, and nothing of it counted', async () => {
    const { shown, page, said } = await build(`  - kind: networks\n    heading: Its networks\n    source: { index: { limit: 10, member: "${TIDE}" } }\n`, OWN, { links: [rec(TIDE, 'link', 12, { network: ['A purse of £9,000'], relation: 'memberOf' })] })
    expect(shown).not.toContain('£9,000')
    expect(page).not.toContain('£9,000')
    expect(shown).toContain('Kelp Network')
    expect(said).toContain('board 1: 1 record another group wrote is not drawn: its words state an amount of money')
  })
  it('a Certified organisation is checked by the name it is drawn under, not by both of its names', async () => {
    const orgs = [rec(REED, 'org', 13, { displayName: 'Reed Collective', name: 'Reed Fund €3,000' }), rec(FEN, 'org', 14, { displayName: 'Fen €7,000 Circle', name: 'Fen' })]
      .map(r => ({ ...r, uri: r.uri.replace(`${N}.org`, 'app.certified.actor.organization') }))
    const { shown, said } = await build(`  - kind: members\n    heading: Members\n    source: { index: { limit: 10 } }\n`, OWN, { orgs })
    expect(shown, 'its drawn name states no amount: drawn').toContain('Reed Collective')
    expect(shown).not.toContain('Reed Fund')
    expect(shown).not.toContain('€7,000')
    expect(said).toContain('board 1: 2 records another group wrote are not drawn: their words state an amount of money')
  })
  it('the group and network starters, whose about names no account, say so beside it in words true for them', () => {
    for (const st of ['group', 'network']) {
      const text = readFileSync(new URL(`../../starters/${st}.yaml`, import.meta.url), 'utf8')
      expect(text, st).toContain('about: organization/{{name}}\n# about: "did:plc:…" (your group\'s own account) draws on index boards the records that account published as written;\n# with the about above the page names no account of its own, and a record read from the index stating an amount of money is left out\n')
      expect(text, st).not.toContain('another group')
    }
  })
  it('the README\'s sentence on the page\'s own records holds: drawn as written on an asks board; on a notes board an own note stating an amount is left out unless the board\'s member is the page\'s own account', async () => {
    const readme = readFileSync(new URL('../../README.dist.md', import.meta.url), 'utf8').replace(/\s+/g, ' ')
    expect(readme).toContain('The page\'s own account\'s records are drawn as written on needs, asks, networks and members boards; on notes, latest and collections boards a note whose title states an amount is left out whoever wrote it, unless the board\'s member is the page\'s own account.')
    const asks = await build(`  - kind: asks\n    heading: Asks\n    source: { index: { limit: 10 } }\n`)
    expect(asks.shown).toContain('Our kiln costs €900')
    const n = (title: string, i: number) => ({ ...rec(OWN, 'x', i, { title, domain: 'kilns', createdAt: `2026-12-0${i - 20}T00:00:00Z`, public_use: 'ok-with-caveat' }), uri: `at://${OWN}/xyz.example.kb.encyclopediaEntry/${i}` })
    const notes = [n('Our kiln fund of €700', 21), n('How a kiln is fired', 22)]
    const open = await build(`  - kind: notes\n    heading: Notes\n    source: { index: { limit: 10 } }\n`, OWN, { notes })
    expect(open.shown).not.toContain('€700')
    expect(open.shown).toContain('How a kiln is fired')
    expect(open.notes).toEqual(['board 1: 1'])
    const mine = await build(`  - kind: notes\n    heading: Our notes\n    source: { index: { limit: 10, member: "${OWN}" } }\n`, OWN, { notes })
    expect(mine.shown).toContain('Our kiln fund of €700')
    expect(mine.notes).toEqual([])
  })
})

/** p7D, "FOUR RULINGS" (B), 0.4.8: M2 engine-wide, on the check's side. Every older board's check also reads the text with
 *  whitespace runs collapsed (what a browser shows), beside the text as written; the bytes a board writes do not change.
 *  Red: a spaced amount and a spaced listed name, on a needs board and a notes board. The names check here is a plain
 *  pattern that matches the name with one space, as a page shows it. */
describe('M2 engine-wide: older boards check the text as a browser shows it, and as written', () => {
  const refuses = () => (t: string | undefined) => !/Listed Person/.test(t ?? '')
  const need = (title: string, i: number) => rec(TIDE, 'need', i, { title, status: 'open', createdAt: '2026-12-06T00:00:00Z' })
  const note = (title: string, i: number) => ({ ...rec(TIDE, 'x', i, { title, domain: 'kilns', createdAt: '2026-12-06T00:00:00Z', public_use: 'ok-with-caveat' }), uri: `at://${TIDE}/xyz.example.kb.encyclopediaEntry/${i}` })
  const NEEDS = `  - kind: needs\n    heading: Needs\n    source: { index: { limit: 10 } }\n`, NOTES = `  - kind: notes\n    heading: Notes\n    source: { index: { limit: 10 } }\n`
  it.each([
    ['a needs board, an amount spaced over two line breaks', NEEDS, { needs: [need('Kiln fund: EUR\n\n20,000 by spring', 31)] }, 'by spring'],
    ['a needs board, an amount spaced by tabs', NEEDS, { needs: [need('Kiln fund: EUR\t\t20,000 by summer', 32)] }, 'by summer'],
    ['a needs board, a listed name over a line break', NEEDS, { needs: [need('Rope for Listed\n   Person', 33)] }, 'Rope for'],
    ['a notes board, an amount spaced over two line breaks', NOTES, { notes: [note('The kiln fund of EUR\n\n20,000', 34)] }, 'The kiln fund'],
    ['a notes board, a listed name over a line break', NOTES, { notes: [note('Firing with Listed\n\tPerson', 35)] }, 'Firing with'],
  ])('%s: not drawn', async (_what, boards, more, words) => {
    const { shown } = await build(boards, OWN, more, refuses)
    expect(shown).not.toContain(words)
  })
  it('a needs board: the same words on one line are refused too, and words with no amount or name are drawn as written', async () => {
    const { shown } = await build(NEEDS, OWN, { needs: [need('Kiln fund: EUR 20,000 now', 36), need('Clay\n\nfor the kiln', 37)] }, refuses)
    expect(shown).not.toContain('20,000 now')
    expect(shown).toContain('Clay\\n\\nfor the kiln')
  })
})
