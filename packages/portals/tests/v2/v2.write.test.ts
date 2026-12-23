import { readdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { parse } from 'yaml'
import { describe, expect, it, vi } from 'vitest'
import { BOARD_KINDS, LOOK_THEMES, variantsOf } from '@org-os/portals/model'
import { ACCOUNT_READS, parseWallConfig, SOURCES_OF, THEMES, type BoardSpec, type SourceSpec, type WallConfig } from '@org-os/portals/shape'
import { inTheme, wallText } from '@org-os/portals/write'

// The file a screen writes (spec 2026-11-29 §2 rule 3): the server turns what it holds into the portal's file, and the engine's
// own reader gives back the same thing. Nothing a file can say is lost, and no text becomes anything but text, in either of
// the two readers of YAML there are here.
const dir = fileURLToPath(new URL('../../../portals/starters/', import.meta.url))
const js = createRequire(fileURLToPath(new URL('../../../org-os-kms/src/map.mjs', import.meta.url)))('js-yaml') as { load: (t: string) => unknown }
const again = (c: WallConfig) => parseWallConfig(wallText(c), c.name)
const SHELF = [{ name: 'A subject: with "words"', lead: 'a lead # of one line', notes: [{ title: 'A note', library: 'L', how: 'site' as const, read: '2026-11-28', href: 'https://l.example/a?b=1', review: 'unclear' as const }] }]
const DID = 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa'
const wall = (o: Partial<WallConfig> = {}): WallConfig => ({ shape: 2, file: 'portals/x.yaml', name: 'x', starter: 'network', theme: 'plain', copy: { title: 'T', headline: 'H.' }, boards: [{ kind: 'links', source: { list: [{ title: 'One' }] } }], audience: 'public', ...o })
const SOURCE: Record<string, SourceSpec[]> = {
  list: [{ list: [{ title: 'A', text: 'B', href: 'https://example.org/a?b=1#c', caption: 'C', date: '2026-11-20' }, { image: 'data/a.png' }] }], development: [{ development: 'p-1' }], repository: [{ repository: 'o/r.x' }], portals: [{ portals: ['a', 'b-2'] }],
  // a collections board says how many subjects, and no other board does
  index: [{ index: { limit: 10 } }, { index: { limit: 3, subject: 'soil: and #water' } }, { index: { limit: 50, member: DID } }, { index: { limit: 4, subjects: 6 } }], account: [{ account: { did: DID, collection: 'xyz.a.kb.resource', limit: 4 } }, { account: { did: DID, limit: 4 } }, { account: { did: DID, limit: 4, subjects: 6 } }, { account: { did: DID, reads: 'reading-lists', limit: 4 } }, { account: { did: DID, reads: 'datasets', limit: 4 } }],
  funding: [{ funding: { show: 'pools', limit: 1 } }], calendar: [{ calendar: 'https://example.org/c.ics' }], certified: [{ certified: { show: 'groups', limit: 300 } }, { certified: { show: 'updates', limit: 50 } }],
  shelves: [{ shelves: true }],
  library: [{ library: { name: 'seeds', limit: 9 } }, { library: { own: true, limit: 50 } }], members: [{ members: 'decisions' }],
  space: [{ space: { address: `at:space/${DID}/org.example.members/main`, collection: 'org.orgosnetwork.offer', limit: 3 } }],
  // a writing board (0.4.7): publications and accounts, either or both, and how many posts
  writing: [{ writing: { publications: [`at://${DID}/site.standard.publication/3mabcdefghijk`], accounts: [DID, 'someone.example'], limit: 12 } }, { writing: { accounts: [DID], limit: 4 } }, { writing: { publications: [`at://${DID}/site.standard.publication/3mabcdefghijk`], limit: 50 } }],
  // a news board (0.4.8): one to five accounts, by DID or handle, and how many posts
  news: [{ news: { accounts: [DID, 'someone.example'], limit: 10 } }, { news: { accounts: [DID], limit: 30 } }],
  // a photos board (0.4.9): one to six galleries by their at:// addresses, and how many photos of each
  photos: [{ photos: { galleries: [`at://${DID}/social.grain.gallery/3mabcdefghijk`], perGallery: 12 } }, { photos: { galleries: [`at://${DID}/social.grain.gallery/3mabcdefghijk`, `at://${DID}/social.grain.gallery/3mabcdefghijl`], perGallery: 24 } }],
  // a books board (0.4.9): the portal's own account (its about), how many books, and which statuses
  books: [{ books: { limit: 20 } }, { books: { limit: 50, status: ['finished', 'reading', 'wantToRead'] } }, { books: { limit: 1, status: ['reading'] } }],
}
const HARD = ['yes', 'no', 'on', 'null', '~', 'true', '0', '1_000', '0b11', '0o17', '1e3', '.inf', '2026-11-20', '2026-11-20T10:00:00Z', '12:30:45', '=', '<<', '- a', '? a', 'a: b', 'a #b', '#', '&a', '*a', '!a', '!!js/function x', '%YAML', '---', '...', '"', "'", '\\', '\\n', 'a\nb', 'a\n\n  b\n', 'tab\there', ' edges ', '{{name}}', '${x}', '<b>x</b>', '</script>', 'ação — “x” ’', '🌱', ' ', 'x'.repeat(5000), '[a, b]', '{ a: b }', '|', '>', '`']

describe('the file a screen writes', () => {
  it.each(readdirSync(dir).filter(f => f.endsWith('.yaml')))('%s: the starter, written and read, is the same portal', f => {
    const c = parseWallConfig(readFileSync(`${dir}${f}`, 'utf8').replaceAll('{{name}}', 'x'), 'x'); expect(again(c)).toEqual(c)
  })
  it('every kind, with every source it reads, in every theme, with every variant', () => {
    let n = 0
    for (const theme of THEMES) for (const kind of BOARD_KINDS) for (const k of SOURCES_OF[kind]) for (const source of SOURCE[k]!) for (const variant of [undefined, ...variantsOf(kind, theme)]) {
      if ('index' in source && ('subjects' in source.index) !== (kind === 'collections')) continue
      // of an account: one collection of it, its notes of every kind (a notes board), or their subjects (a collections board);
      // its reading lists only on a links board and its datasets only on a cards board, which read it for nothing else (line e)
      if ('account' in source && ('reads' in source.account ? ACCOUNT_READS[source.account.reads!] !== kind
        : kind === 'links' || kind === 'cards' || 'subjects' in source.account !== (kind === 'collections') || (!('collection' in source.account) && !['notes', 'collections'].includes(kind)))) continue
      if (kind === 'globe' && 'certified' in source && source.certified.show !== 'groups') continue
      const b: BoardSpec = { kind, source, ...(k === 'members' || k === 'space' ? { layer: 'member' as const } : {}), ...(variant ? { variant } : {}), heading: 'H', lead: 'L', ...(kind === 'standing' ? { today: ['a'], next: ['b', 'c'] } : {}) }
      if (b.layer && !['list', 'links', 'cards', 'calls', 'calendar'].includes(kind)) continue
      const c = wall({ theme, about: k === 'account' || k === 'space' || k === 'books' ? DID : 'organization/x', ...(k === 'shelves' ? { shelves: SHELF } : {}), boards: [b] }); expect(again(c), `${theme} ${kind} ${k} ${variant}`).toEqual(c); n++
    }
    expect(n).toBeGreaterThan(500)
  })
  it('the subjects of a commons, each with its notes', () => { const c = wall({ shelves: SHELF, boards: [{ kind: 'collections', source: { shelves: true } }] }); expect(again(c)).toEqual(c); expect(wallText(c)).toContain('shelves:') })
  it('every other thing a file can say', () => {
    const c = wall({ about: 'project/a', copy: { title: 'T', eyebrow: 'E', headline: 'One two three.', description: 'D', accent: 'two three.' }, publish: { target: 'github-pages', repo: 'o/r', url: 'https://example.org/p' }, leaveOff: 'https://example.org/leave', opening: 'reads', audience: 'members' })
    expect(again(c)).toEqual(c)
    // Explore's two lines: the screen saves a portal that began from another page (it was refused: the file's word is began_from)
    for (const o of [{ beganFrom: 'https://example.org/a-group/' }, { listed: false }, { listed: true, beganFrom: `at://${DID}/site.standard.publication/3mabcdefghijk` }]) expect(again(wall(o))).toEqual(wall(o))
    const kept = { publish: { target: 'github-pages' as const, repo: 'o/r', url: 'https://example.org/p' }, publication: `at://${DID}/site.standard.publication/3mabcdefghijk` }
    expect(again(wall(kept))).toEqual(wall(kept)) // the screen saves the file with its record's address still in it
    for (const opening of ['reads', 'boards'] as const) expect(again(wall({ opening })).opening).toBe(opening)
    expect('opening' in again(wall())).toBe(false)
  })
  it.each(HARD.map(h => [JSON.stringify(h).slice(0, 40), h]))('%s is text wherever text goes, and the same text in both readers', (_n, h) => {
    const c = wall({ about: h, copy: { title: h, eyebrow: h, headline: h, description: h, accent: h }, boards: [{ kind: 'standing', source: { list: [{ title: h, text: h, caption: h }] }, heading: h, lead: h, today: [h], next: [h] }, { kind: 'knows', source: { index: { limit: 1, subject: h } } }] })
    if (h.trim() === '') return
    expect(again(c)).toEqual(c)
    for (const read of [parse, js.load]) {
      const d = read(wallText(c)) as any // eslint-disable-line @typescript-eslint/no-explicit-any
      expect([d.about, d.copy.title, d.copy.accent, d.boards[0].heading, d.boards[0].today[0], d.boards[0].source.list[0].caption, d.boards[1].source.index.subject]).toEqual(Array(7).fill(h))
    }
  })
  it('a day in a list stays a day as the engine reads it, and a string in both readers', () => {
    const c = wall({ boards: [{ kind: 'links', source: { list: [{ title: 'A', date: '2026-11-20' }] } }] }); expect(again(c)).toEqual(c)
    expect((js.load(wallText(c)) as any).boards[0].source.list[0].date).toBe('2026-11-20') // eslint-disable-line @typescript-eslint/no-explicit-any
  })
  it('says first that everything in it is published, and nothing in it is an alias or a tag', () => {
    const t = wallText(wall()); expect(t.split('\n')[0]).toMatch(/^# Everything in this file is published/)
    const same = { title: 'Same' }, c = wall({ boards: [{ kind: 'links', source: { list: [same, same] } }, { kind: 'links', source: { list: [same] } }] })
    expect(wallText(c)).not.toMatch(/[&*]a\d/); expect(again(c)).toEqual(c)
  })
  it('what the engine would refuse is not written', () => {
    for (const c of [wall({ boards: [] }), wall({ theme: 'sunset' as never }), wall({ copy: { title: '', headline: 'H' } }), wall({ leaveOff: 'mailto:a@example.org' }), wall({ name: '../x' }), wall({ copy: { title: 'T', headline: 'H', accent: 'not there' } }), wall({ boards: [{ kind: 'links', source: { list: [{ title: 'A', href: 'javascript:alert(1)' }] } }] }), wall({ boards: [{ kind: 'links', layer: 'member', source: { list: [{ title: 'A' }] } }] }), wall({ boards: [{ kind: 'record', variant: 'stream', source: { certified: { show: 'updates', limit: 1 } } }] })])
      expect(() => wallText(c), JSON.stringify(c).slice(0, 90)).toThrow()
  })
  it('a key that is not a file\'s is refused, not dropped: what a screen sends must be what it means', () => {
    for (const o of [{ people: ['x'] }, { email: 'a@example.org' }]) expect(() => wallText({ ...wall(), ...o } as never), JSON.stringify(o)).toThrow('unknown')
    expect(() => wallText(wall({ boards: [{ kind: 'links', source: { list: [{ title: 'A', person: 'x' } as never] } }] }))).toThrow('unknown')
    expect(() => wallText(wall({ copy: { title: 'T', headline: 'H', by: 'x' } as never }))).toThrow('unknown')
    expect(() => wallText(wall({ boards: [{ kind: 'links', heading: 'L', email: 'x', source: { list: [{ title: 'A' }] } } as never] }))).toThrow('unknown')
  })
  it('a text on one line stays on one line, however long', () => {
    const h = `${'word '.repeat(80)}end`; const t = wallText(wall({ copy: { title: 'T', headline: h } })); expect(t.split('\n').some(l => l.includes(`"${h}"`))).toBe(true); expect(again(wall({ copy: { title: 'T', headline: h } }))).toEqual(wall({ copy: { title: 'T', headline: h } }))
  })
  it('what the engine reads back is compared with what was given: a reader that changes it stops it', async () => {
    vi.resetModules(); vi.doMock('@org-os/portals/shape', async real => { const m = await real<typeof import('@org-os/portals/shape')>(); return { ...m, parseWallConfig: (t: string, n: string) => ({ ...m.parseWallConfig(t, n), about: 'another' }) } })
    try { const { wallText: w } = await import('@org-os/portals/write'); expect(() => w(wall())).toThrow('would not be read back') } finally { vi.doUnmock('@org-os/portals/shape'); vi.resetModules() }
  })
})

describe('a portal in another theme', () => {
  it('keeps each variant the theme has and drops the others, and nothing else', () => {
    const boards: BoardSpec[] = [{ kind: 'record', variant: 'cards', source: { certified: { show: 'updates', limit: 1 } }, lead: 'L' }, { kind: 'links', variant: 'cards', source: { list: [{ title: 'A' }] } }, { kind: 'collections', variant: 'rows', source: { library: { own: true, limit: 1 } } }]
    for (const theme of LOOK_THEMES) { const c = inTheme(wall({ boards }), theme); expect(c.boards.map(b => b.variant)).toEqual([undefined, 'cards', 'rows']); expect(c.boards[0]!.lead).toBe('L'); expect(again(c)).toEqual(c) }
    expect(inTheme(wall({ theme: 'atlas', boards: [{ ...boards[0]!, variant: 'ledger' }] }), 'plain').boards[0]).not.toHaveProperty('variant')
  })
  it("keeps the half a file names among the six themes, drops it in another, and writes it so it reads back (8 Dec 2026)", () => {
    const dark = wall({ theme: 'atlas', mode: 'dark' })
    expect(again(dark).mode).toBe('dark'); expect(inTheme(dark, 'meadow').mode).toBe('dark')
    const plain = inTheme(dark, 'plain'); expect(plain).not.toHaveProperty('mode'); expect(again(plain)).toEqual(plain)
  })
  it("writes a runs board's second row so it reads back", () => {
    const c = wall({ theme: 'atlas', boards: [{ kind: 'runs', source: { list: [{ title: 'A' }] }, alongside: [{ title: 'B', href: 'https://b.example' }] }] })
    expect(again(c)).toEqual(c)
  })
  it('changes no portal given to it', () => { const c = wall({ boards: [{ kind: 'record', variant: 'cards', source: { certified: { show: 'updates', limit: 1 } } }] }), before = JSON.stringify(c); inTheme(c, 'atlas'); expect(JSON.stringify(c)).toBe(before) })
})
