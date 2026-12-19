import { mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { BoardPage, WallPage } from '@org-os/portals/page/WallPage'
import { parseWallConfig } from '@org-os/portals/shape'
import { NOTES_MAX, readAccountNotes } from '@org-os/portals/sources/account'
import { ACCOUNT_READER } from '../../server/portal/v2/accountReader.ts'
import { buildParts, buildWall } from '../../server/portal/v2/wall.ts'
import { CAVEAT_MARK, CAVEAT_WRITTEN } from '../../../show-rule/src/caveat.mjs'
import { mkdtempSync } from './made.ts'

/** Line e (12 Dec 2026): a page from one account. Its notes are read whole, from the account alone, and drawn by subject.
 *  Every host, account, note and name here is invented; the fetch and the DNS lookup are fakes, and nothing is sent. */
const DID = 'did:plc:abcdefghijklmnopqrstuvwx', PDS = 'https://pds.example.org', KB = 'org.example.seeds.kb'
const note = (id: string, o: object = {}) => ({ id, title: `Note ${id}`, public_use: 'reviewed-for-explanation', maturity: 'reviewed', last_reviewed: '2026-11-20', ...o })
type Held = Record<string, Record<string, unknown>[]>
interface Pds { fetch: typeof fetch; asked: string[]; lookup: (h: string) => Promise<string[]>; reader: typeof ACCOUNT_READER }
/** An account's PDS that answers as one does: what the account holds, and each collection a page of `limit` at a time. */
function pds(held: Held, o: { profile?: boolean; ordinary?: boolean; repeat?: boolean } = {}): Pds {
  // the ordinary profile's display name: read only for an account with no organisation's profile (0.4.3, Q21), so with one it is never drawn
  const all: Held = { ...(o.ordinary === false ? {} : { 'app.bsky.actor.profile': [{ displayName: 'PRIVATE-MARKER' }] }), ...(o.profile === false ? {} : { 'app.certified.actor.organization': [{ displayName: 'Riverbend Seed Library' }] }), ...held }, asked: string[] = []
  const fetch = (async (url: string) => {
    asked.push(url)
    const u = new URL(url), q = u.searchParams, say = (b: unknown) => new Response(JSON.stringify(b), { status: 200 })
    if (u.hostname === 'plc.directory') return say({ id: DID, alsoKnownAs: [], service: [{ id: '#atproto_pds', type: 'AtprotoPersonalDataServer', serviceEndpoint: PDS }] })
    if (u.pathname.endsWith('describeRepo')) return say({ did: DID, collections: Object.keys(all) })
    // one record by its key: none of these is at self, so a PDS answers 400 (0.4.3: the ordinary profile is asked for at self)
    if (u.pathname.endsWith('getRecord')) return new Response(JSON.stringify({ error: 'RecordNotFound' }), { status: 400 })
    const c = q.get('collection')!, from = o.repeat ? 0 : Number(q.get('cursor') ?? 0), n = Number(q.get('limit')), rows = all[c] ?? []
    return say({ records: rows.slice(from, from + n).map((value, i) => ({ uri: `at://${DID}/${c}/${from + i}`, value })), ...(from + n < rows.length ? { cursor: String(from + n) } : {}) })
  }) as unknown as typeof globalThis.fetch
  return { fetch, asked, lookup: async () => ['93.184.216.34'], reader: ACCOUNT_READER }
}
const many = (n: number, o: (i: number) => object = () => ({})) => Array.from({ length: n }, (_, i) => note(String(i), o(i)))

describe('every note of one account', () => {
  it('is read a page at a time until there is no more, from every kind of note it holds and from nothing else', async () => {
    const p = pds({ [`${KB}.resource`]: many(230), [`${KB}.claimEvidence`]: many(3), [`${KB}.person`]: [note('PRIVATE-MARKER')] })
    const got = await readAccountNotes(DID, p)
    expect(got.length).toBe(233); expect(new Set(got.map(r => r.uri)).size).toBe(233)
    expect(JSON.stringify(got)).not.toContain('PRIVATE-MARKER')
    expect(p.asked.filter(u => u.includes('listRecords') && u.includes('resource')).length).toBe(3)
    expect(got.every(r => r.member!.name === 'Riverbend Seed Library')).toBe(true)
  })

  it('is the newest first, and one note when its type is there under an older and a newer name', async () => {
    const p = pds({ [`${KB}.resource`]: [note('a', { last_reviewed: '2026-10-01' }), note('b', { last_reviewed: '2026-12-01' })], 'org.example.newer.kb.resource': [note('a', { last_reviewed: '2026-10-01' })], [`${KB}.signal`]: [note('a')] })
    expect((await readAccountNotes(DID, p)).map(r => [r.collection.split('.').pop(), r.record.id])).toEqual([['resource', 'b'], ['signal', 'a'], ['resource', 'a']])
  })

  it('past the most a page reads, nothing is drawn and the limit is said: no count on the page is short', async () => {
    await expect(readAccountNotes(DID, pds({ [`${KB}.resource`]: many(NOTES_MAX) }))).resolves.toHaveLength(NOTES_MAX)
    await expect(readAccountNotes(DID, pds({ [`${KB}.resource`]: many(NOTES_MAX + 1) }))).rejects.toThrow(`it holds more than ${NOTES_MAX} notes, the most a page reads from one account`)
    await expect(readAccountNotes(DID, pds({ [`${KB}.resource`]: many(2000, () => ({ claim: 'x'.repeat(9_000) })) }))).rejects.toThrow('its notes are more than 16 MB')
    await expect(readAccountNotes(DID, pds({ [`${KB}.resource`]: many(100, () => ({ claim: 'x'.repeat(20_000) })) }))).rejects.toThrow('sent more than 1024 KB')
  })

  it('a PDS that gives the same page again is stopped, not asked for ever', async () => {
    await expect(readAccountNotes(DID, pds({ [`${KB}.resource`]: many(150) }, { repeat: true }))).rejects.toThrow('answered the same notes again')
  })

  it('an account with no organisation\'s profile is refused; a build that is only looked at takes the name it is given, and says so', async () => {
    const bare = () => pds({ [`${KB}.resource`]: many(1) }, { profile: false }), said: string[] = []
    await expect(readAccountNotes(DID, bare())).rejects.toThrow('not an organisation\'s account')
    const got = await readAccountNotes(DID, { ...bare(), named: { name: 'Riverbend, from the file', say: s => said.push(s) } })
    expect(got[0]!.member!.name).toBe('Riverbend, from the file'); expect(said).toEqual([expect.stringMatching(/^no profile on the account yet/)])
    const named: string[] = []; await readAccountNotes(DID, { ...pds({}), named: { name: 'x', say: s => named.push(s) } }); expect(named, 'one that has a profile goes by it').toEqual([])
  })
})

const repo = () => {
  const r = mkdtempSync(join(tmpdir(), 'portal-account-')); mkdirSync(join(r, 'private'))
  writeFileSync(join(r, 'kms.yaml'), 'portal: { people: private/people.yaml }\n')
  writeFileSync(join(r, 'private', 'people.yaml'), 'people:\n  - { handle: zed-h, title: Zed Quillon, full_name: Zed Quillon, consent_status: unasked, roles: [] }\n')
  return r
}
const file = (boards: string, theme = 'linen') => parseWallConfig(`portal: 2\nstarter: group\nabout: "${DID}"\ntheme: ${theme}\ncopy: { title: Riverbend, headline: H. }\nboards:\n${boards}`, 'x')
const SUBJECTS = (subjects: number, limit: number) => `  - kind: collections\n    heading: What it knows\n    source: { account: { did: "${DID}", subjects: ${subjects}, limit: ${limit} } }\n`
const NOTES = (limit: number) => `  - kind: notes\n    heading: Its notes\n    source: { account: { did: "${DID}", limit: ${limit} } }\n`
const LIBRARY: Held = {
  [`${KB}.encyclopediaEntry`]: [note('s1', { domain: 'soil' }), note('s2', { domain: 'soil', last_reviewed: '2026-12-01' }), note('w1', { domain: 'water_rights' })],
  [`${KB}.claimEvidence`]: [note('s3', { domain: 'soil', last_reviewed: '2026-10-01' }), note('zed', { domain: 'soil', title: 'Zed Quillon speaks' }), note('home', { domain: 'soil', public_use: 'internal-only', title: 'PRIVATE-MARKER' })],
  [`${KB}.resource`]: [note('none'), note('d1', { domain: 'seed' })],
}
const build = (text: ReturnType<typeof file>, p: Pds, o: object = {}) => buildWall(repo(), text, { fetch: p.fetch, lookup: p.lookup, ...o })

describe('a page from one account', () => {
  it('draws its subjects, the largest first, the newest notes of each; its table holds every note it may show', async () => {
    const b = (await build(file(SUBJECTS(2, 2)), pds(LIBRARY))).boards[0]!
    expect(b.shelves!.map(s => [s.name, s.count])).toEqual([['soil', '3 notes from 1 library'], ['seed', '1 note from 1 library']])
    expect(b.items.map(i => i.title)).toEqual(['Note s2', 'Note s1', 'Note d1'])
    expect(b.find!.map(f => f.title).sort()).toEqual(['Note d1', 'Note none', 'Note s1', 'Note s2', 'Note s3', 'Note w1'])
    expect(b.find!.filter(f => f.card !== undefined).map(f => [f.title, b.cards![f.card!]!.title])).toEqual([['Note s2', 'Note s2'], ['Note s1', 'Note s1'], ['Note d1', 'Note d1']])
    expect(JSON.stringify(b)).not.toMatch(/Zed|PRIVATE-MARKER/)
  })

  it('each card says it was read from the group\'s own account, with no day of an index', async () => {
    const index = Object.assign(() => [], { at: () => '2026-11-01T00:00:00Z' }) as never
    const cards = (await build(file(SUBJECTS(1, 1)), pds(LIBRARY), { index })).boards[0]!.cards!
    expect(cards[0]).toMatchObject({ how: 'read from its own account', library: 'Riverbend Seed Library', subject: 'soil' }); expect(cards[0]).not.toHaveProperty('read')
  })

  it('a notes board with no collection is the newest of every kind; a name held back takes no other note\'s place', async () => {
    const b = (await build(file(NOTES(5)), pds(LIBRARY))).boards[0]!
    expect(b.items.length).toBe(5); expect(JSON.stringify(b)).not.toMatch(/Zed|PRIVATE-MARKER/); expect(b.items[0]!.text).toBe('Note s2')
  })

  it('says once, with the count, how many notes have a caveat nobody wrote: of all its table holds, on no tile, and in each opened note', async () => {
    const c = { public_use: 'ok-with-caveat', domain: 'soil' }, held = { [`${KB}.resource`]: [note('1', c), note('2', c), note('3', { ...c, caveat: 'Read from one farm only.' }), note('4', { domain: 'soil' }), note('5', { ...c, title: 'Zed Quillon speaks' })] }
    const text = file(SUBJECTS(1, 1).replace('    source', '    page: true\n    source') + NOTES(10)), p = pds(held), r = repo(), deps = { fetch: p.fetch, lookup: p.lookup }
    const m = await buildWall(r, text, deps), SAYS = '2 of 4 notes here are shared with a caveat their keepers have not yet written.'
    expect(m.boards.map(b => b.caveats)).toEqual([SAYS, SAYS])
    expect(m.boards[0]!.items[0]!.meta ?? '').not.toContain('caveat'); expect(m.boards[0]!.cards![0]!.caveat).toBe('Shared with a caveat its keepers have not yet written.')
    expect(renderToString(createElement(WallPage, { model: m })).split(SAYS).length - 1).toBe(2)
    const part = (await buildParts(r, text, m, deps))[0]!; expect(renderToString(createElement(BoardPage, { title: 'Riverbend', part, back: 'portal.html' }))).toContain(SAYS)
    expect((await build(file(SUBJECTS(1, 5)), pds({ [`${KB}.resource`]: [note('4', { domain: 'soil' })] }))).boards[0]).not.toHaveProperty('caveats')
  })

  // A row keeps the short mark, a tile none (p7D, 12 Dec 2026 15:33 UTC; both tables, 15 Dec 2026 20:41 UTC): its "It says"
  // holds the short mark, 'caveat not yet written' or 'with a caveat', never the caveat's words: a page quotes no caveat but
  // in its record list, plain files and a group's own library (Luiz, 3 Dec; p7D 12 Dec 05:50 UTC), and a card quotes nothing.
  const CAVEATED = () => { const c = { public_use: 'ok-with-caveat', domain: 'soil' }; return { [`${KB}.resource`]: [note('1', c), note('2', c), note('3', { ...c, caveat: 'Read from one farm only.' }), note('4', { domain: 'soil' })] } }
  it('the page\'s table: a row with a caveat nobody wrote says the short mark, one with its own says it has one, and no tile does', async () => {
    const b = (await build(file(SUBJECTS(1, 1)), pds(CAVEATED()))).boards[0]!, says = (t: string) => b.find!.find(f => f.title === t)!.says ?? ''
    expect([says('Note 1'), says('Note 2')].map(s => s.split(' · ').includes(CAVEAT_MARK))).toEqual([true, true])
    expect(says('Note 3').split(' · ')).toContain(CAVEAT_WRITTEN); expect(says('Note 3')).not.toMatch(/one farm|not yet written/)
    expect(says('Note 4')).not.toContain('caveat')
    expect(b.items.map(i => i.meta ?? '').join(' ')).not.toMatch(/caveat|one farm/)
    expect(b.cards!.map(c => c?.caveat)).not.toContain('Read from one farm only.')
  })
  it('the board\'s own page: its table\'s rows carry the same marks', async () => {
    const text = file(SUBJECTS(1, 1).replace('    source', '    page: true\n    source')), p = pds(CAVEATED()), r = repo(), deps = { fetch: p.fetch, lookup: p.lookup }
    const part = (await buildParts(r, text, await buildWall(r, text, deps), deps))[0]!
    const html = renderToString(createElement(BoardPage, { title: 'Riverbend', part, back: 'portal.html' })), cells = [...html.matchAll(/<td>([^<]*)<\/td><\/tr>/g)].map(m => m[1]!)
    expect(cells.filter(c => c.split(' · ').includes(CAVEAT_MARK))).toHaveLength(2)
    expect(cells.filter(c => c.split(' · ').includes(CAVEAT_WRITTEN))).toHaveLength(1); expect(html).not.toContain('one farm')
  })
  // the mark is kept beside each note, not in it: a note copied on its way to a table would lose it without a word (p7D, 15 Dec)
  it('on a whole built page, the rows of each table that say the mark are as many as its notes with a caveat nobody wrote', async () => {
    const c = { public_use: 'ok-with-caveat' }, held = { [`${KB}.resource`]: [...many(4, i => ({ ...c, domain: i % 2 ? 'soil' : 'seed' })), note('w', { ...c, domain: 'soil', caveat: 'Read from one farm only.' }), ...many(3, i => ({ domain: 'soil', id: `plain${i}` }))] }
    const UNWRITTEN = 4, text = file(SUBJECTS(2, 1).replace('    source', '    page: true\n    source')), p = pds(held), r = repo(), deps = { fetch: p.fetch, lookup: p.lookup }
    const m = await buildWall(r, text, deps), part = (await buildParts(r, text, m, deps))[0]!
    const marked = (html: string, row: RegExp) => [...html.matchAll(row)].filter(x => x[1]!.includes(CAVEAT_MARK)).length
    const page = renderToString(createElement(WallPage, { model: m })), own = renderToString(createElement(BoardPage, { title: 'Riverbend', part, back: 'portal.html' }))
    expect([...page.matchAll(/<tr class="wall-fr[^"]*">/g)]).toHaveLength(8); expect(marked(page, /<tr class="wall-fr[^"]*">([\s\S]*?)<\/tr>/g)).toBe(UNWRITTEN)
    expect([...own.matchAll(/<tbody>[\s\S]*?<\/tbody>/g)].join('').match(/<tr>/g)).toHaveLength(8); expect(marked(own, /<tr>([\s\S]*?)<\/tr>/g)).toBe(UNWRITTEN)
    expect(m.boards[0]!.caveats).toBe(`${UNWRITTEN} of 8 notes here are shared with a caveat their keepers have not yet written.`)
  })

  it('the account is read once, for both boards and the board\'s own page', async () => {
    const p = pds(LIBRARY), r = repo(), text = file(SUBJECTS(1, 1).replace('    source', '    page: true\n    source') + NOTES(2)), deps = { fetch: p.fetch, lookup: p.lookup, accounts: new Map() }
    const m = await buildWall(r, text, deps), parts = await buildParts(r, text, m, deps)
    expect(parts[0]!.board.items.length).toBe(5) // every note that has a subject
    expect(p.asked.filter(u => u.includes('describeRepo')).length).toBe(1)
    expect(renderToString(createElement(WallPage, { model: m }))).toContain('What it knows')
  })

  it('in a preview the page\'s title names the group, said once; a build for anyone is refused', async () => {
    const said: string[] = [], text = file(SUBJECTS(1, 1) + NOTES(1)), bare = () => pds(LIBRARY, { profile: false, ordinary: false })
    // with an organisation's profile the ordinary one is never asked for, so its display name is in nothing built (0.4.3, Q21)
    const org = pds(LIBRARY)
    expect(JSON.stringify(await build(text, org))).not.toContain('PRIVATE-MARKER')
    expect(org.asked.some(u => u.includes('app.bsky.actor.profile'))).toBe(false)
    expect((await build(text, bare(), { preview: true, say: (s: string) => said.push(s) })).boards[0]!.shelves![0]!.libraries[0]!.name).toBe('Riverbend'); expect(said.filter(s => s.startsWith('no profile on the account yet'))).toHaveLength(1)
    // 0.4.3 (Q21): the page's own account with neither profile is refused in a sentence saying what to do
    await expect(build(text, bare())).rejects.toThrow('has no organisation\'s profile, and its ordinary profile has no display name: set a display name on the account')
  })
})

/** A note as the types' second edition writes it (AT 4a): the same note under that edition's names. */
const second = ({ public_use, last_reviewed, domain, commons_page, ai_assisted, ...same }: Record<string, unknown>) => ({ ...same, publicUse: public_use, lastReviewed: `${last_reviewed}T00:00:00.000Z`,
  ...(domain ? { subjects: [domain] } : {}), ...(commons_page ? { commonsPage: commons_page } : {}), ...(ai_assisted ? { aiAssisted: ai_assisted } : {}) })

describe('an account whose notes are of the types\' second edition', () => {
  const held: Held = { ...LIBRARY, [`${KB}.resource`]: [note('none', { url: 'https://example.org/none' }), note('d1', { domain: 'seed', commons_page: 'https://example.org/d1', ai_assisted: true }), note('c1', { domain: 'seed', public_use: 'ok-with-caveat' })] }
  const inTwo: Held = Object.fromEntries(Object.entries(held).map(([k, rows]) => [k, rows.map(second)]))
  it('gives the page it gave: the same subjects, order, cards, links, table and caveats', async () => {
    const text = file(SUBJECTS(3, 5) + NOTES(5)), one = (await build(text, pds(held))).boards, two = (await build(text, pds(inTwo))).boards
    expect(two).toEqual(one)
    expect(two[0]!.shelves!.map(s => s.name)).toEqual(['soil', 'seed', 'water rights']); expect(two[0]!.caveats).toMatch(/^1 of 7 notes here/)
    expect(two[0]!.items.find(i => i.title === 'Note d1')!.href).toBe('https://example.org/d1')
  })
  it('is in the order of its days, and a note that says both editions is left out and takes no other\'s place', async () => {
    const both = { ...second(note('a', { last_reviewed: '2026-12-05' })), public_use: 'reviewed-for-explanation' }
    const got = await readAccountNotes(DID, pds({ 'org.example.aside.kb.resource': [both], [`${KB}.resource`]: [second(note('a', { last_reviewed: '2026-10-01' })), second(note('b', { last_reviewed: '2026-12-01' })), note('c', { last_reviewed: '2026-11-01' })] }))
    expect(got.map(r => r.record.id)).toEqual(['b', 'c', 'a']); expect(got.every(r => r.collection === `${KB}.resource` && r.record.public_use === 'reviewed-for-explanation')).toBe(true)
  })
})

describe('what its notes lead to', () => {
  const L: Held = { [`${KB}.claimEvidence`]: [note('page', { commons_page: 'https://commons.example/k/page' }), note('bare', { title: 'A grant of $5,000 for seeds' }), note('odd', { commons_page: 'javascript:alert(1)' })], [`${KB}.resource`]: [note('out', { url: 'https://out.example/a' })] }
  const all = Object.fromEntries(Object.entries(L).map(([k, v]) => [k, v.map(n => ({ ...n, domain: 'soil' }))]))

  it('its page where its record names one, a resource its address, and no other note a link', async () => {
    const b = (await build(file(SUBJECTS(1, 9)), pds(all))).boards[0]!, to = Object.fromEntries(b.items.map((i, n) => [i.title, [i.href, b.cards![n]!.href]]))
    expect(to).toEqual({ 'Note page': ['https://commons.example/k/page', 'https://commons.example/k/page'], 'Note out': ['https://out.example/a', 'https://out.example/a'], 'A grant of $5,000 for seeds': [undefined, undefined], 'Note odd': [undefined, undefined] })
  })

  it('the build says how many have none, and how many titles state an amount, and repeats no title', async () => {
    const said: string[] = []; await build(file(SUBJECTS(1, 1)), pds(all), { say: (s: string) => said.push(s) })
    expect(said).toEqual(['board 1: 2 notes of 4 have no link, because their records name no page', 'board 1: 1 note whose title states an amount of money is drawn, as on any group\'s own page'])
  })
})

describe('the file', () => {
  const bad = (board: string, why: string) => expect(() => file(board)).toThrow(why)
  it('says how many subjects, and names no collection, on a collections board', () => {
    bad(`  - { kind: collections, source: { account: { did: "${DID}", limit: 3 } } }`, 'how many subjects')
    bad(`  - { kind: collections, source: { account: { did: "${DID}", limit: 3, subjects: 2, collection: ${KB}.resource } } }`, 'not of one collection')
    bad(`  - { kind: notes, source: { account: { did: "${DID}", limit: 3, subjects: 2 } } }`, 'only a collections board')
    // a needs board names its records by a word now, reads: needs (0.3.1, item C); a file with a collection still reads
    bad(`  - { kind: needs, source: { account: { did: "${DID}", limit: 3 } } }`, 'reads: needs')
    bad(`  - { kind: collections, source: { account: { did: "did:plc:zzzzzzzzzzzzzzzzzzzzzzzz", limit: 3, subjects: 2 } } }`, 'own account')
  })
})
