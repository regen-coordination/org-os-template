import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parseWallConfig } from '@org-os/portals/shape'
import { buildWall, type WallDeps } from '@org-os/portals/wall'
import type { AccountReader } from '@org-os/portals/sources/account'
import { peopleOfNames, titleRuleOf } from '../../src/nameRules.ts'
import { mkdtempSync } from './made.ts'
import { DISK } from '../../src/disk.ts'

/** D2's echoes, ruled (p7D, 17 Dec 2026): a line of the name check never prints a board's heading, which is free text and can
 *  hold the listed words; it says the board by its place in the file, from one. Every account, note and name is invented. */
const DID = `did:plc:${'headingecho'.padEnd(24, 'a')}`, KB = 'org.example.seeds.kb', LIST = `${'org.example.seeds'}.list`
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
const people = peopleOfNames('Ada Quillfeather\n')
const offline = (() => { throw new Error('fetched') }) as unknown as typeof fetch

describe('a line of the name check says the board by its place, never its heading', () => {
  it('a notes board whose heading holds a listed name: the line says "board 2", and no line says the name', async () => {
    const said: string[] = []
    const kb = { [`${KB}.resource`]: [note('a'), note('b', { title: 'A walk with Ada Quillfeather' })] }
    const boards = `  - kind: offer\n    source: { list: [{ title: Bring a bucket }] }\n  - kind: notes\n    heading: What Ada Quillfeather keeps\n    source: { account: { did: "${DID}", limit: 10 } }\n  - kind: collections\n    heading: Ada Quillfeather's subjects\n    source: { account: { did: "${DID}", limit: 10, subjects: 5 } }\n`
    const w = parseWallConfig(`portal: 2\nstarter: group\nabout: "${DID}"\ntheme: linen\ncopy: { title: Example, headline: H. }\nboards:\n${boards}`, 'echo')
    const deps: WallDeps = { fetch: offline, reader: reader(kb), names: () => titleRuleOf(people), say: s => said.push(s) }
    await buildWall(mkdtempSync(join(tmpdir(), 'headingecho-')), w, deps)
    expect(said).toContain('board 2: 1 of its 2 notes is not drawn: the name check refused a title, the words or names beside it, or an address')
    expect(said.join('\n')).not.toMatch(/quillfeather/i)
  })
  it('every other line naming a board, a preview-only, a folder-files, a development.yaml, an empty board, says its place (swarm K1 1)', async () => {
    const said: string[] = []
    const kb = { [`${KB}.resource`]: [note('m', { title: 'A grant of 5,000 EUR for the seed bank' })] }
    const boards = [
      `  - kind: offer\n    heading: Ada Quillfeather's preview\n    preview: true\n    source: { list: [{ title: Bring a bucket }] }\n`,
      `  - kind: standing\n    heading: Ada Quillfeather's plans\n    source: { development: tide }\n`,
      `  - kind: collections\n    heading: Ada Quillfeather's empty\n    source: { library: { own: true, limit: 3 } }\n`,
      `  - kind: notes\n    heading: Ada Quillfeather's amounts\n    source: { account: { did: "${DID}", limit: 10 } }\n`,
    ].join('')
    const w = parseWallConfig(`portal: 2\nstarter: group\nabout: "${DID}"\ntheme: linen\ncopy: { title: Example, headline: H. }\nboards:\n${boards}`, 'echo')
    const repo = mkdtempSync(join(tmpdir(), 'headingecho-'))
    const deps: WallDeps = { fetch: offline, reader: reader(kb), disk: DISK, names: () => titleRuleOf(people), say: s => said.push(s), empty: h => said.push(`empty ${h}`), amounts: (h, n) => said.push(`amounts ${h} ${n}`) }
    await buildWall(repo, w, deps).catch(e => said.push(String(e)))
    expect(said.join('\n'), said.join('\n')).not.toMatch(/quillfeather/i)
    expect(said.some(l => l.startsWith('board 1 is drawn only in a preview')), said.join(' | ')).toBe(true)
    expect(said.some(l => l.startsWith('board 2 reads data/development.yaml')), said.join(' | ')).toBe(true)
    expect(said, said.join(' | ')).toContain('empty board 3')
  })
})
