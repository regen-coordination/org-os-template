import { createHash } from 'node:crypto'
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { parseWallConfig } from '@org-os/portals/shape'
import { openIndex } from '@org-os/portals/sources/index'
import { buildWall } from '../../server/portal/v2/wall.ts'
import { buildWall as engineWall } from '@org-os/portals/wall'
import type { AccountReader } from '@org-os/portals/sources/account'
import { mkdtempSync } from './made.ts'

/** LD-2026-055 item 5: a library note's title shows, unless it matches a name in the people file. The file this build can
 *  open is its own instance's; without one it can read, no note's title is drawn. Every name is invented. */
const A = 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa'
const TITLES = ['Soil notes', 'A talk with Zed Quillon', 'QUILLON, ZED: a life', 'What zéd   quillon said', 'On Aunt Zee and seeds', 'Zedquillonia, a plant', 'By quill0n-handle']
function index() {
  const dir = mkdtempSync(join(tmpdir(), 'portal-titles-')), files: Record<string, string> = {}
  const put = (r: string, b: object) => { const t = JSON.stringify(b); mkdirSync(join(dir, r, '..'), { recursive: true }); writeFileSync(join(dir, r), t); files[r] = createHash('sha256').update(t).digest('hex') }
  put('libraries/seeds.json', { home: 'https://lib.example', notes: TITLES.map((title, i) => ({ publicUse: 'reviewed-for-explanation', review: 'reviewed', short: { date: `2026-11-1${i}`, group: 'Seeds Library', link: `https://lib.example/${i}`, title: title }, asPublished: { title: 'ASPUBLISHED-TITLE' } })) })
  put('records/x.json', { collection: 'xyz.example.kb.resource', records: TITLES.map((title, i) => ({ uri: `at://${A}/x/${i}`, did: A, value: { title, domain: 'soil', public_use: 'ok-with-caveat', createdAt: `2026-11-1${i}T00:00:00Z` } })) })
  writeFileSync(join(dir, 'snapshot.json'), JSON.stringify({ readAt: new Date().toISOString(), accounts: [{ name: 'Seeds', did: A }], files }))
  return openIndex(dir)
}
const PERSON = 'people:\n  - { handle: quill0n-handle, title: Zed Quillon, full_name: Zed Quillon, aliases: [Aunt Zee], consent_status: unasked, roles: [] }\n'
function repo(people: string | null, kms = 'portal: { people: private/people.yaml }\n') {
  const r = mkdtempSync(join(tmpdir(), 'portal-titles-r-')); mkdirSync(join(r, 'private')); if (kms) writeFileSync(join(r, 'kms.yaml'), kms)
  if (people !== null) writeFileSync(join(r, 'private', 'people.yaml'), people)
  return r
}
const BOARDS: Record<string, string> = { library: 'kind: collections\n    source: { library: { name: seeds, limit: 50 } }', notes: 'kind: notes\n    source: { index: { limit: 50 } }', latest: 'kind: latest\n    source: { index: { limit: 50 } }' }
const build = (r: string, b: string) => buildWall(r, parseWallConfig(`portal: 2\nstarter: collection\ntheme: plain\ncopy: { title: T, headline: H. }\nboards:\n  - ${b}\n`, 'x'), { fetch: (() => { throw new Error('no fetch') }) as unknown as typeof fetch, index: index() })
const shown = async (r: string, b: string) => (await build(r, b)).boards.flatMap(x => x.items.map(i => (b === BOARDS.library ? i.title : i.text))).sort()

describe('a library note\'s title', () => {
  for (const [name, b] of Object.entries(BOARDS)) {
    it(`${name}: shows, unless it matches a name, an alias or a handle in the people file`, async () => {
      expect(await shown(repo(PERSON), b)).toEqual(['Soil notes', 'Zedquillonia, a plant'])
    })
    it(`${name}: with a people file that names nobody, every title shows`, async () => { expect(await shown(repo('people: []\n'), b)).toEqual([...TITLES].sort()) })
    it(`${name}: with no people file that can be read, the build is refused and repeats no title`, async () => {
      for (const r of [repo(null), repo(PERSON, ''), repo(PERSON, 'portal: {}\n'), repo('people: 7\n'), repo('people: [\n'), repo('- x\n')]) {
        const said = await build(r, b).then(() => 'built', e => String((e as Error).message))
        expect(said).toContain('people file')
        expect(TITLES.some(t => said.includes(t))).toBe(false)
        expect(said).not.toContain('Quillon')
      }
    })
  }
  it('a wall that draws no note needs no people file', async () => {
    const m = await build(repo(null, ''), 'kind: links\n    source: { list: [{ title: One }] }')
    expect(m.boards).toHaveLength(1)
  })
})

describe('the engine reads no people file: the name check is handed in (line d, step 5)', () => {
  const noReader: AccountReader = { resolveDid: () => { throw new Error('no account is read here') }, json: () => { throw new Error('no account is read here') }, pageLimit: 1, listMaxBytes: 1 }
  const wall = (b: string) => parseWallConfig(`portal: 2\nstarter: collection\ntheme: plain\ncopy: { title: T, headline: H. }\nboards:\n  - ${b}\n`, 'x')
  const offline = (() => { throw new Error('no fetch') }) as unknown as typeof fetch
  for (const [name, b] of Object.entries(BOARDS)) {
    it(`${name}: with no name check handed in, a board that draws notes is refused, even beside a people file the engine could read`, async () => {
      const said = await engineWall(repo(PERSON), wall(b), { fetch: offline, index: index(), reader: noReader }).then(() => 'built', e => String((e as Error).message))
      // asked first, before anything is read (p7D, 16 Dec 2026: the README's promise kept in the shared core)
      expect(said).toMatch(/^portals\/x\.yaml: a board here draws notes or records people wrote \([a-z, ]+\), and this build was given no names list to check them against: nothing is read\./)
    })
    it(`${name}: the check handed in is the one used, and the people file beside it is not read`, async () => {
      const model = await engineWall(repo(PERSON), wall(b), { fetch: offline, index: index(), reader: noReader, names: () => t => t !== 'Soil notes' })
      const drawn = model.boards.flatMap(x => x.items.map(i => (b === BOARDS.library ? i.title : i.text)))
      expect(drawn).not.toContain('Soil notes')
      expect(drawn).toContain('A talk with Zed Quillon')
    })
  }
  it('no engine file names a people file or opens one', () => {
    const SRC = fileURLToPath(new URL('../../../portals/src', import.meta.url)), files: string[] = []
    const walk = (d: string) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else if (/\.tsx?$/.test(f)) files.push(p) } }
    walk(SRC)
    expect(files.length).toBeGreaterThan(20)
    const code = (p: string) => readFileSync(p, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
    expect(files.filter(p => /peoplePath|readPeople|people\.ya?ml|portal\.people|people\.ts|titles\.ts/.test(code(p))).map(p => p.slice(SRC.length + 1))).toEqual([])
  })
})
