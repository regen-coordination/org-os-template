import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { readFile } from 'node:fs/promises'
import { buildSite } from '../../src/build.ts'
import { buildInMemory } from '../../src/memory.ts'
import { DISK } from '../../src/disk.ts'
import { engineWriter, memoryFolder } from '../../src/site.ts'
import { parseWallConfig } from '@org-os/portals/shape'
import { pagePlacesOf, peopleOfNames, placesSaid, titleRuleOf } from '../../src/nameRules.ts'
import { mkdtempSync } from './made.ts'
import { V5_FILE, v5Library } from './v5-fixture.ts'

/** Swarm V 5 (p7D, 16 Dec 2026): a portal file that names no subjects builds the page and the json 0.3.0 built. The two
 *  sha256 below were read from 0.3.0's own engine (7157144c) building this same file; this test fails on any byte item J
 *  or its fixes change for such a file. A board's own page is not held: its rows are Catalunya 14's (a note drawn as the
 *  library's table draws it, never as an update), ruled for every own-library board page.
 *  The page names each stylesheet by its version (`wall.css?v=<sha>`), and 0.3.1's tile fix (Catalunya 19) changes the
 *  sheet, so the page is held with those versions blanked: every other byte is 0.3.0's (its whole sha256 was
 *  3d189e640e9b5104186998f976df81782797d5d0193963c452742dc883033459). 0.3.2 names the sheets from the page's own folder
 *  (`assets/…`, where 0.3.0 named them from the root, `/assets/…`): set back to the root form, every other byte is 0.3.0's.
 *  0.4.5 names its version in the generator line (`portals 0.4.5`, item e): set back to 0.3.0's `portals`, every other
 *  byte is 0.3.0's. */
const AT_030 = {
  'portal.html': '533bcafd9c887ffbbad90d719acaabff0b7a168f7b6bb4821a310c1cef24d822',
  'api/portal.json': '2e419047e119bcdd3c1d0e330cb6abc31b5caa54e278a48b475afd76015631d4',
}
const blanked = (file: string, bytes: Buffer): Buffer => file.endsWith('.html') ? Buffer.from(bytes.toString('utf8').replace(/(\.css)\?v=[0-9a-f]+/g, '$1?v=').replace(/ href="assets\//g, ' href="/assets/').replace(/<meta name="generator" content="portals \d+\.\d+\.\d+" \/>/, '<meta name="generator" content="portals" />')) : bytes
describe('a file that names no subjects builds what 0.3.0 built (swarm V 5)', () => {
  it('the same page and the same json, byte for byte', async () => {
    const repo = v5Library(), folder = memoryFolder()
    const wall = parseWallConfig(V5_FILE, 'x'), people = peopleOfNames('Wren Halvorsen\n')
    await buildSite({ repo, wall, audience: 'public', preview: false, folder, writer: engineWriter({ folder, audience: 'public', preview: false, check: () => {} }), fetch: (() => { throw new Error('fetched') }) as never, reader: {} as never, names: () => titleRuleOf(people) })
    for (const [file, sum] of Object.entries(AT_030)) expect(createHash('sha256').update(blanked(file, Buffer.from(folder.read(`site/${file}`)!))).digest('hex'), file).toBe(sum)
    expect(Buffer.from(folder.read('site/portal.html')!).toString('utf8').match(/\.css\?v=/g)).toHaveLength(3)
  })
})

/** Swarm U, F7 (p7D, 16 Dec 2026): the page check is asked of each file by its own name, so a refusal can say which file; and
 *  the place count's two kinds the command's tests left untried. */
describe('the page check is told which file it reads (swarm U, F7)', () => {
  const ROOT = join(import.meta.dirname, '..', '..'), asset = (p: string) => readFile(join(ROOT, 'assets', p)).then(b => new Uint8Array(b))
  const people = peopleOfNames('Wren Halvorsen\n'), offline = (() => { throw new Error('fetched') }) as never
  it('the Hub\'s build of a look: the page, then the board\'s own page, each by its name', async () => {
    const asked: string[] = [], repo = v5Library(), folder = memoryFolder()
    await buildSite({ repo, wall: parseWallConfig(V5_FILE, 'x'), audience: 'public', preview: false, folder, writer: engineWriter({ folder, audience: 'public', preview: false, check: (_h, f) => { asked.push(f ?? '(none)') } }), fetch: offline, reader: {} as never, names: () => titleRuleOf(people) })
    expect(asked).toEqual(['portal.html', 'board-1.html'])
  })
  it('in memory: the same', async () => {
    const asked: string[] = []
    await buildInMemory({ repo: v5Library(), wall: parseWallConfig(V5_FILE, 'x'), preview: false, fetch: offline, reader: {} as never, names: () => titleRuleOf(people), disk: DISK, asset, check: (_h, f) => { asked.push(f ?? '(none)') } })
    expect(asked).toEqual(['portal.html', 'board-1.html'])
  })
  it('a name in an attribute that is no link is counted apart; one found only across two pieces is counted once in the words', () => {
    expect(placesSaid(pagePlacesOf(people, '<p title="by Wren Halvorsen">x</p>'))).toBe('in other attributes (1)')
    expect(placesSaid(pagePlacesOf(people, '<img src="https://x.example/wren-halvorsen.png" alt="Wren Halvorsen">'))).toBe('in links (1), in other attributes (1)')
    expect(pagePlacesOf(people, '<p>Wren</p><p>Halvorsen</p>')).toEqual({ words: 1, links: 0, other: 0 })
  })
})

