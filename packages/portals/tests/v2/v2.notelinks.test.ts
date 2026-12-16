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
    expect(said).toContain('“Its notes”: 2 of its 4 notes are not drawn: the name check refused a title, the words or names beside it, or an address')
    expect(said.join('\n')).not.toMatch(/quillfeather/i)
    expect(pageProblemsOf(people, drawWall(model))).toEqual([])
  })
})

/** Swarm U, F1 and F6 (p7D, 16 Dec 2026): ONE matcher. The note rule asks the page check's own matcher of each part of a note,
 *  so a name the page check finds (words apart, joined by a hyphen or an underscore, or run together as a slug writes it)
 *  is found by the rule first; a link is read percent-decoded as well; the reversed order and a handle the rule looks for
 *  besides. Every name and address is invented. */
describe('the note rule finds every form the page check finds (swarm U, F1 and F6)', () => {
  const may = titleRuleOf(peopleOfNames('Ada Quillfeather\n@wren.example\n'))
  it('refuses each form of the name a page check would refuse, in a title or an address', () => {
    for (const t of [
      'Notes by Ada Quillfeather', 'ada-quillfeather', 'ADA_QUILLFEATHER', 'https://kb.example/notes/adaquillfeather',
      'https://kb.example/notes/quillfeatherada', 'https://kb.example/notes/quillfeather-ada',
      'https://kb.example/notes/ada%20quillfeather', 'https://kb.example/notes/ada%2Dquillfeather', 'https://kb.example/%61da-quillfeather',
      'https://kb.example/@wren.example', 'Ádá Quillfeather',
    ]) expect(may(t), t).toBe(false)
    for (const t of ['Notes on soil', 'https://kb.example/notes/ada', 'https://kb.example/notes/quillfeathering', 'https://kb.example/%ZZbad']) expect(may(t), t).toBe(true)
  })
  it('whatever the rule lets through, the page check lets through: every form above drawn alone passes or both refuse', () => {
    const people = peopleOfNames('Ada Quillfeather\n')
    for (const t of ['https://kb.example/notes/adaquillfeather', 'Ada-Quillfeather', 'soil', 'https://kb.example/notes/ada']) {
      const page = `<p>${t}</p><a href="${t}">x</a>`
      if (titleRuleOf(people)(t)) expect(pageProblemsOf(people, page), t).toEqual([])
    }
  })
  it('on a notes board and on a collections board alike, a note whose address runs the name together is left out and counted, and the page passes', async () => {
    const run = (kind: string, url: string) => {
      const held = { [`${KB}.resource`]: [note('a', { url: 'https://kb.example/notes/soil' }), note('e', { url })] }
      const r = reader(); const json = r.json.bind(r)
      r.json = async (u, g, o) => { const q = new URL(u).searchParams; return q.get('collection') === `${KB}.resource` ? { json: { records: held[`${KB}.resource`].map((value, i) => ({ uri: `at://${DID}/${KB}.resource/${i}`, value })) } } : json(u, g, o) }
      const w = parseWallConfig(`portal: 2\nstarter: group\nabout: "${DID}"\ntheme: linen\ncopy: { title: Example, headline: H. }\nboards:\n  - kind: ${kind}\n    heading: Its notes\n    source: { account: { did: "${DID}", limit: 10${kind === 'collections' ? ', subjects: 3' : ''} } }\n`, 'x')
      const said: string[] = []
      return buildWall(mkdtempSync(join(tmpdir(), 'portals-links-')), w, { fetch: offline, reader: r, names: () => titleRuleOf(people), say: s => said.push(s) }).then(m => ({ m, said }))
    }
    for (const kind of ['notes', 'collections']) for (const url of ['https://kb.example/notes/adaquillfeather', 'https://ada_quillfeather.kb.example/seed', 'https://kb.example/notes/ada%2Dquillfeather']) {
      const { m, said } = await run(kind, url)
      expect(JSON.stringify(m), `${kind} ${url}`).not.toContain('Note e')
      expect(said.some(l => /1 of its 2 notes is not drawn/.test(l)), `${kind} ${url}: ${said.join(' | ')}`).toBe(true)
      expect(pageProblemsOf(people, drawWall(m)), `${kind} ${url}`).toEqual([])
    }
  })
})
