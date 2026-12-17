import { mkdirSync, writeFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { parseWallConfig } from '@org-os/portals/shape'
import type { AccountReader } from '@org-os/portals/sources/account'
import { buildInMemory } from '../../src/memory.ts'
import { apartLine } from '../../src/cli.ts'
import { pageCheckOf } from '../../src/names.ts'
import { finderOf, peopleOfNames, titleRuleOf } from '../../src/nameRules.ts'
import { DISK } from '../../src/disk.ts'
import { mkdtempSync } from './made.ts'

/** 0.4.0, GATE.md part 3c and condition B: two items, each passing the item rule, drawn side by side so that together they
 *  make a listed name. Each round leaves out the later of every pair that hits, the page is drawn again, and what this left
 *  out is its own count. Every account, subject and name is invented. */
const ROOT = fileURLToPath(new URL('../..', import.meta.url))
const asset = (path: string) => readFile(join(ROOT, 'assets', path)).then(b => new Uint8Array(b))
const DID = `did:plc:${'sidebyside'.padEnd(24, 'a')}`, KB = 'org.example.seeds.kb'
const offline = (() => { throw new Error('fetched') }) as unknown as typeof fetch
const note = (id: string, o: object = {}) => ({ id, title: `Note ${id}`, url: `https://kb.example/${id}`, public_use: 'reviewed-for-explanation', maturity: 'reviewed', last_reviewed: '2026-11-20', ...o })
function reader(notes: Record<string, unknown>[]): AccountReader {
  const held: Record<string, Record<string, unknown>[]> = { 'app.certified.actor.organization': [{ displayName: 'Example Seed Library' }], [`${KB}.resource`]: notes }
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
const people = peopleOfNames('Ada Quillfeather\n')
const wall = parseWallConfig(`portal: 2\nstarter: group\nabout: "${DID}"\ntheme: linen\ncopy: { title: Example, headline: H. }\nboards:\n  - kind: collections\n    heading: Its subjects\n    source: { account: { did: "${DID}", limit: 10, subjects: 5 } }\n`, 'sidebyside')
const build = (notes: Record<string, unknown>[]) => buildInMemory({ wall, preview: false, fetch: offline, reader: reader(notes), names: () => titleRuleOf(people), finder: finderOf(people), check: pageCheckOf(people), asset })
const shown = (files: Map<string, Uint8Array>) => [...files].filter(([p]) => p.endsWith('.html')).map(([, b]) => new TextDecoder().decode(b)).join('\n')

describe('two items side by side that together make a listed name', () => {
  it('two subjects drawn one after the other: the later one\'s note is left out, counted once, and the page is built', async () => {
    const got = await build([note('a', { domain: 'ada' }), note('b', { domain: 'quillfeather' }), note('c', { domain: 'soil' })])
    expect(got.apart).toBe(1)
    expect(shown(got.files)).toContain('Note a')
    expect(shown(got.files)).toContain('Note c')
    expect(shown(got.files)).not.toContain('Note b')
    expect(shown(got.files)).not.toMatch(/quillfeather/i)
    expect(got.warnings.join('\n')).not.toMatch(/quillfeather/i)
  })
  it('nothing beside anything: no item is left out, and the count is none', async () => {
    const got = await build([note('a', { domain: 'ada' }), note('c', { domain: 'soil' })])
    expect(got.apart).toBe(0)
    expect(shown(got.files)).toContain('Note a')
  })
  it('a page that names somebody in its own words, with no pair to blame, is refused as before', async () => {
    const own = parseWallConfig(`portal: 2\nstarter: group\nabout: "${DID}"\ntheme: linen\ncopy: { title: Example, headline: A morning with Ada Quillfeather }\nboards:\n  - kind: collections\n    heading: Its subjects\n    source: { account: { did: "${DID}", limit: 10, subjects: 5 } }\n`, 'sidebyside')
    await expect(buildInMemory({ wall: own, preview: false, fetch: offline, reader: reader([note('a', { domain: 'soil' })]), names: () => titleRuleOf(people), finder: finderOf(people), check: pageCheckOf(people), asset }))
      .rejects.toThrow(/^a page would name somebody on the names list: site\/portal\.html, in its words/)
  })
})

describe('the three ends, each with its own sentence (p7D, 16 Dec 2026)', () => {
  it('pairs found round after round, still refused after three: a fault of the rule, said so, and nothing built', async () => {
    const chain = peopleOfNames('Ada Bea\nAda Cy\nAda Dee\nAda Eve\n')
    const notes = ['ada', 'bea', 'cy', 'dee', 'eve'].map((d, k) => note(String.fromCharCode(97 + k), { domain: d }))
    await expect(buildInMemory({ wall, preview: false, fetch: offline, reader: reader(notes), names: () => titleRuleOf(chain), finder: finderOf(chain), check: pageCheckOf(chain), asset }))
      .rejects.toThrow(/^a page is still refused after three rounds of leaving out items drawn side by side: a fault of the side-by-side rule, not of the file\. Nothing is written$/)
  })
})

describe('an item left out by its title leaves out every item of that title, and the count is of items', () => {
  it('two notes of a library\'s own folder, one title, no record address: both are left out, and the count is two', async () => {
    const r = mkdtempSync(join(tmpdir(), 'sidebyside-own-'))
    for (const d of ['data/kb', 'public/api']) mkdirSync(join(r, d), { recursive: true })
    const own = [{ id: 'a', title: 'Soil', domain: 'ada' }, { id: 'b', title: 'Kiln', domain: 'quillfeather' }, { id: 'c', title: 'Kiln', domain: 'tide' }]
      .map(x => ({ ...x, public_use: 'reviewed-for-explanation', maturity: 'reviewed', last_reviewed: '2026-12-01' }))
    writeFileSync(join(r, 'data', 'kb', 'resource.yaml'), JSON.stringify({ entries: Object.fromEntries(own.map(x => [x.id, x])) }))
    writeFileSync(join(r, 'public', 'api', 'resource.json'), JSON.stringify({ items: own }))
    const lib = parseWallConfig('portal: 2\nstarter: library\ntheme: linen\ncopy: { title: Example, headline: H. }\nboards:\n  - kind: collections\n    heading: Its subjects\n    source: { library: { own: true, subjects: 5, limit: 5 } }\n', 'sidebyside')
    const got = await buildInMemory({ repo: r, disk: DISK, wall: lib, preview: false, fetch: offline, reader: reader([]), names: () => titleRuleOf(people), finder: finderOf(people), check: pageCheckOf(people), asset })
    expect(got.apart).toBe(2)
    expect(shown(got.files)).toContain('Soil')
    expect(shown(got.files)).not.toContain('Kiln')
    expect(shown(got.files)).not.toMatch(/quillfeather/i)
  })
})

describe('the build line counts it on its own', () => {
  it('a count, never a name; nothing said when none', () => {
    expect(apartLine(0)).toBeUndefined()
    expect(apartLine(1)).toBe('1 item left out for being drawn beside another: the two together would name somebody on the names list')
    expect(apartLine(3)).toBe('3 items left out for being drawn beside another: each pair together would name somebody on the names list')
  })
})
