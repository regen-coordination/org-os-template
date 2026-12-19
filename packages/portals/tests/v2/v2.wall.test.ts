import { WORDS } from '../../src/words.ts'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parseWallConfig } from '@org-os/portals/shape'
import { buildParts, buildWall, type NameCheck, type WallDeps } from '@org-os/portals/wall'
import type { AccountReader } from '@org-os/portals/sources/account'
import { mkdtempSync } from './made.ts'

/** The engine's wall, tested on its own (item 7b, 16 Dec 2026): handed an invented account reader and an invented name check, a
 *  function here and never a people file. The Hub's own tests of a wall stay where they are, through the Hub's reader and check.
 *  Every account, host, note and name is invented; no fetch is made: the reader answers, and a fetch would throw. */
const DID = `did:plc:${'exampleengine'.padEnd(24, 'a')}`, PDS = 'https://pds.example.org', KB = 'org.example.seeds.kb'
const note = (id: string, o: object = {}) => ({ id, title: `Note ${id}`, public_use: 'reviewed-for-explanation', maturity: 'reviewed', last_reviewed: '2026-11-20', ...o })
type Held = Record<string, Record<string, unknown>[]>
const HELD: Held = { [`${KB}.resource`]: [note('a', { domain: 'soil' }), note('b', { domain: 'soil', last_reviewed: '2026-12-01' }), note('q', { domain: 'soil', title: 'Ada Quillfeather speaks' }), note('c', { domain: 'seed' })] }

/** An invented reader of a group's own server: what the account holds, a collection a page at a time, and what it was asked. */
function account(held: Held = HELD, o: { profile?: boolean; problem?: string } = {}) {
  const all: Held = { ...(o.profile === false ? {} : { 'app.certified.actor.organization': [{ displayName: 'Example Seed Library' }] }), ...held }, asked: string[] = []
  const reader: AccountReader = {
    async resolveDid(did) { asked.push(`resolve ${did}`); return o.problem ? { problem: o.problem } : did === DID ? { pds: PDS } : { problem: 'Not read: no such account.' } },
    async json(url) {
      asked.push(url)
      const u = new URL(url), q = u.searchParams
      if (u.pathname.endsWith('describeRepo')) return { json: { did: DID, collections: Object.keys(all) } }
      // one record by its key, as a PDS answers it: the record, or 400 where there is none (0.4.3, seat 043b)
      if (u.pathname.endsWith('getRecord')) { const v = (all[q.get('collection')!] ?? [])[0]; return v ? { json: { uri: `at://${DID}/${q.get('collection')}/self`, value: v } } : { problem: 'Not read: pds.example.org answered 400.', status: 400 } }
      const c = q.get('collection')!, from = Number(q.get('cursor') ?? 0), n = Number(q.get('limit')), rows = all[c] ?? []
      return { json: { records: rows.slice(from, from + n).map((value, i) => ({ uri: `at://${DID}/${c}/${from + i}`, value })), ...(from + n < rows.length ? { cursor: String(from + n) } : {}) } }
    },
    pageLimit: 100, listMaxBytes: 1024 * 1024,
  }
  return { reader, asked }
}
/** The invented name check: a title or a caveat that names the invented person is not drawn. */
const noAda: NameCheck = t => !/quillfeather/i.test(t ?? '')
const offline = (() => { throw new Error('the engine fetched: it reads only through the reader it is handed') }) as unknown as typeof fetch
const repo = () => mkdtempSync(join(tmpdir(), 'portals-wall-'))
const file = (boards: string) => parseWallConfig(`portal: 2\nstarter: group\nabout: "${DID}"\ntheme: linen\ncopy: { title: Example, headline: H. }\nboards:\n${boards}`, 'x')
const SUBJECTS = (page = false) => `  - kind: collections\n    heading: What it knows\n${page ? '    page: true\n' : ''}    source: { account: { did: "${DID}", subjects: 1, limit: 1 } }\n`
const NOTES = `  - kind: notes\n    heading: Its notes\n    source: { account: { did: "${DID}", limit: 10 } }\n`
const NO_NOTES = parseWallConfig('portal: 2\nstarter: collection\ntheme: plain\ncopy: { title: T, headline: H. }\nboards:\n  - kind: links\n    source: { list: [{ title: One }] }\n', 'x')
const deps = (o: Partial<WallDeps> = {}): WallDeps => ({ fetch: offline, reader: account().reader, ...o })

describe('the engine\'s wall and its name check', () => {
  it('with no name check handed in, a board that draws notes is refused, and the refusal repeats no title', async () => {
    const said = await buildWall(repo(), file(NOTES), deps()).then(() => 'built', e => String((e as Error).message))
    // asked first, before anything is read (p7D, 16 Dec 2026: the README's promise kept)
    expect(said).toContain('and this build was given no names list to check them against: nothing is read')
    expect(said).not.toMatch(/Note [abc]|Quillfeather/)
  })

  it('the check handed in is the one used: what it refuses is not drawn, and what it lets through is', async () => {
    const kept = JSON.stringify(await buildWall(repo(), file(NOTES), deps({ names: () => noAda })))
    expect(kept).not.toContain('Quillfeather')
    for (const t of ['Note a', 'Note b', 'Note c']) expect(kept).toContain(t)
    const other = JSON.stringify(await buildWall(repo(), file(NOTES), deps({ names: () => t => t !== 'Note a' })))
    expect(other).not.toContain('Note a'); expect(other).toContain('Ada Quillfeather speaks')
  })

  it('is made once for the whole page, and only when a board draws notes', async () => {
    let made = 0
    const names = () => { made += 1; return noAda }
    await buildWall(repo(), file(SUBJECTS() + NOTES), deps({ names }))
    expect(made).toBe(1)
    made = 0
    const m = await buildWall(repo(), NO_NOTES, deps({ names }))
    expect(made).toBe(0); expect(m.boards).toHaveLength(1)
    expect((await buildWall(repo(), NO_NOTES, deps())).boards, 'a page that draws no note needs no check at all').toHaveLength(1)
  })

  it('a caveat in the file that the check refuses stops the build; one it lets through does not', async () => {
    const shelves = (caveat: string) => parseWallConfig(`portal: 2\nstarter: network\ntheme: meadow\ncopy: { title: T, headline: H. }\nshelves: ${JSON.stringify([{ name: 'Soil', notes: [{ title: 'Soil notes', library: 'Example Library', how: 'site', read: '2026-11-28', href: 'https://library.example.org/soil', caveat }] }])}\nboards:\n  - { kind: collections, source: { shelves: true } }\n`, 'x')
    await expect(buildWall(repo(), shelves('Read with Ada Quillfeather.'), deps({ names: () => noAda, leaveOff: { dids: [], sites: [] } }))).rejects.toThrow('a note\'s caveat names somebody on the names list: it is not shown')
    await expect(buildWall(repo(), shelves('Read from one farm only.'), deps({ names: () => noAda, leaveOff: { dids: [], sites: [] } }))).resolves.toBeDefined()
  })
})

describe('the list of who asked to be left off, given with no index (A LEAVE-OFF FAULT, 17 Dec 2026)', () => {
  const off = { dids: ['did:plc:marshhallexample0000000'], sites: ['https://marsh.example'] }
  it('a shelf note at a listed address, or on a listed account, is not drawn', async () => {
    const notes = [
      { title: 'Kelp notes', library: 'Kelp Library', how: 'site', read: '2026-11-28', href: 'https://kelp.example/notes' },
      { title: 'Marsh notes', library: 'Marsh Library', how: 'site', read: '2026-11-28', href: 'https://marsh.example/notes' },
      { title: 'Reed notes', library: 'Reed Library', how: 'account', read: '2026-11-28', account: 'did:plc:marshhallexample0000000' },
    ]
    const w = parseWallConfig(`portal: 2\nstarter: network\ntheme: meadow\ncopy: { title: T, headline: H. }\nshelves: ${JSON.stringify([{ name: 'Soil', notes }])}\nboards:\n  - { kind: collections, source: { shelves: true } }\n`, 'x')
    const drawn = JSON.stringify(await buildWall(repo(), w, deps({ names: () => noAda, leaveOff: { dids: off.dids, sites: ['https://marsh.example/notes'] } })))
    expect(drawn).toContain('Kelp notes')
    expect(drawn).not.toContain('Marsh notes')
    expect(drawn).not.toContain('Reed notes')
    // no audience said is for anyone (WallDeps.audience): with no list, it is refused as a public build is (swarm C1, F1)
    await expect(buildWall(repo(), w, deps({ names: () => noAda }))).rejects.toThrow('needs the list of who asked to be left off')
    const unfiltered = JSON.stringify(await buildWall(repo(), w, deps({ names: () => noAda, leaveOff: { dids: [], sites: [] } })))
    expect(unfiltered).toContain('Marsh notes')
    expect(unfiltered).toContain('Reed notes')
  })
  it('a runs board\'s read item beside it, at a listed address, is not drawn', async () => {
    const w = parseWallConfig('portal: 2\nstarter: network\ntheme: atlas\ncopy: { title: T, headline: H. }\nboards:\n  - kind: runs\n    source: { list: [{ title: Tide Board }] }\n    alongside:\n      - { title: Kelp App, href: "https://kelp.example", read: "2026-12-01" }\n      - { title: Marsh App, href: "https://marsh.example", read: "2026-12-01" }\n', 'x')
    const drawn = JSON.stringify(await buildWall(repo(), w, deps({ leaveOff: off })))
    expect(drawn).toContain('Kelp App')
    expect(drawn).not.toContain('Marsh App')
  })
})

describe('the engine\'s wall and its account reader', () => {
  it('reads an account only through the reader it is handed: the account is resolved, then asked what it holds', async () => {
    const a = account()
    const m = await buildWall(repo(), file(NOTES), deps({ reader: a.reader, names: () => noAda }))
    expect(m.boards).toHaveLength(1)
    expect(a.asked[0]).toBe(`resolve ${DID}`)
    expect(a.asked.some(u => u.startsWith(`${PDS}/xrpc/com.atproto.repo.describeRepo?`))).toBe(true)
    expect(a.asked.filter(u => !u.startsWith('resolve ')).every(u => u.startsWith(`${PDS}/xrpc/`))).toBe(true)
  })

  it('what the reader says is wrong is said, and nothing of the account is drawn', async () => {
    const a = account(HELD, { problem: 'Not read: the example directory has no such account.' })
    await expect(buildWall(repo(), file(NOTES), deps({ reader: a.reader, names: () => noAda }))).rejects.toThrow(`account ${DID}: Not read: the example directory has no such account.`)
  })

  it('an account with no organisation\'s profile and no display name is refused (0.4.3: what to do said); a preview takes the file\'s name, and says so once', async () => {
    const bare = () => account(HELD, { profile: false }).reader
    await expect(buildWall(repo(), file(NOTES), deps({ reader: bare(), names: () => noAda }))).rejects.toThrow(`account ${DID}: ${WORDS.en.noAccountName}`)
    const said: string[] = []
    await buildWall(repo(), file(SUBJECTS() + NOTES), deps({ reader: bare(), names: () => noAda, preview: true, say: s => { said.push(s) } }))
    expect(said.filter(s => s.startsWith('no profile on the account yet'))).toHaveLength(1)
  })

  it('the preview\'s sentence is the words module\'s (0.2.0, item 9): English by default, and the words handed in where they are', async () => {
    const bare = () => account(HELD, { profile: false }).reader
    const said: string[] = []
    await buildWall(repo(), file(SUBJECTS() + NOTES), deps({ reader: bare(), names: () => noAda, preview: true, say: s => { said.push(s) } }))
    expect(said).toContain(WORDS.en.previewNoProfile)
    const told: string[] = [], invented = { ...WORDS.en, previewNoProfile: 'sem perfil ainda: só uma prévia' }
    await buildWall(repo(), file(SUBJECTS() + NOTES), deps({ reader: bare(), names: () => noAda, preview: true, words: invented, say: s => { told.push(s) } }))
    expect(told).toContain('sem perfil ainda: só uma prévia')
    expect(told).not.toContain(WORDS.en.previewNoProfile)
  })

  it('an account is read once, for the page\'s boards and a board\'s own page', async () => {
    const a = account(), r = repo(), text = file(SUBJECTS(true) + NOTES), d = deps({ reader: a.reader, names: () => noAda, accounts: new Map() })
    const parts = await buildParts(r, text, await buildWall(r, text, d), d)
    expect(parts).toHaveLength(1)
    expect(a.asked.filter(u => u.includes('describeRepo'))).toHaveLength(1)
    expect(JSON.stringify(parts)).not.toContain('Quillfeather')
  })
})

describe('the engine\'s wall and a members\' board', () => {
  const text = parseWallConfig('portal: 2\nstarter: group\ntheme: plain\ncopy: { title: X, headline: Y }\nboards:\n  - kind: cards\n    layer: member\n    source: { members: roster }\n  - kind: links\n    source: { list: [{ title: One }] }\n', 'x')
  it('on a public page, is dropped before its source is read', async () => {
    let read = 0
    const m = await buildWall(repo(), text, deps({ members: () => { read += 1; return [] } }))
    expect(read).toBe(0); expect(m.boards.map(b => b.kind)).toEqual(['links'])
  })
  it('on the members\' page, is read through the reader it is handed', async () => {
    let read = 0
    await buildWall(repo(), text, deps({ audience: 'members', members: () => { read += 1; return [] } }))
    expect(read).toBe(1)
  })
})
