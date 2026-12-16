import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parseWallConfig } from '@org-os/portals/shape'
import { buildWall, type WallDeps } from '@org-os/portals/wall'
import type { AccountReader } from '@org-os/portals/sources/account'
import { drawWall } from '../../src/page/draw.ts'
import { pageProblemsOf, peopleOfNames, titleRuleOf } from '../../src/nameRules.ts'
import { mkdtempSync } from './made.ts'

/** 0.3.1, item A (p7D, 16 Dec 2026, from the first real use): a note is left out by ONE rule over everything of it a page
 *  shows of another's words, its title, the words beside it and its links, as the page check reads them; and counted.
 *  Before, the title rule read the title alone, and a note whose link held a listed name refused the whole page.
 *  Every account, host, note and name is invented. */
const DID = `did:plc:${'notelinks'.padEnd(24, 'a')}`, KB = 'org.example.seeds.kb'
const note = (id: string, o: object = {}) => ({ id, title: `Note ${id}`, public_use: 'reviewed-for-explanation', maturity: 'reviewed', last_reviewed: '2026-11-20', ...o })
const HELD = {
  [`${KB}.resource`]: [
    note('a', { url: 'https://kb.example/notes/soil' }),
    note('b', { url: 'https://kb.example/notes/ada-quillfeather-on-soil' }),
    note('c', { url: 'https://ada_quillfeather.kb.example/seed' }),
    note('d'),
  ],
}
function reader(): AccountReader {
  const all: Record<string, Record<string, unknown>[]> = { 'app.certified.actor.organization': [{ displayName: 'Example Seed Library' }], ...HELD }
  return {
    async resolveDid() { return { pds: 'https://pds.example.org' } },
    async json(url) {
      const u = new URL(url), q = u.searchParams
      if (u.pathname.endsWith('describeRepo')) return { json: { did: DID, collections: Object.keys(all) } }
      const c = q.get('collection')!, rows = all[c] ?? []
      return { json: { records: rows.map((value, i) => ({ uri: `at://${DID}/${c}/${i}`, value })) } }
    },
    pageLimit: 100, listMaxBytes: 1024 * 1024,
  }
}
const offline = (() => { throw new Error('fetched') }) as unknown as typeof fetch
const people = peopleOfNames('Ada Quillfeather\n')
const wall = parseWallConfig(`portal: 2\nstarter: group\nabout: "${DID}"\ntheme: linen\ncopy: { title: Example, headline: H. }\nboards:\n  - kind: notes\n    heading: Its notes\n    source: { account: { did: "${DID}", limit: 10 } }\n`, 'x')

describe('a note whose link holds a listed name is left out, as one whose title does (0.3.1, item A)', () => {
  it('is not drawn, is counted in the build\'s line, and the page drawn passes the page check', async () => {
    const said: string[] = []
    const deps: WallDeps = { fetch: offline, reader: reader(), names: () => titleRuleOf(people), say: s => said.push(s) }
    const model = await buildWall(mkdtempSync(join(tmpdir(), 'portals-links-')), wall, deps)
    const shown = JSON.stringify(model)
    for (const t of ['Note a', 'Note d']) expect(shown).toContain(t)
    for (const t of ['Note b', 'Note c']) expect(shown).not.toContain(t)
    expect(said).toContain('“Its notes”: 2 of its 4 notes are not drawn: the name check refused a title, the words beside it or a link')
    expect(said.join('\n')).not.toMatch(/quillfeather/i)
    expect(pageProblemsOf(people, drawWall(model))).toEqual([])
  })
})
