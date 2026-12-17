import { createHash } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parseWallConfig } from '@org-os/portals/shape'
import type { AccountReader } from '@org-os/portals/sources/account'
import { openIndex } from '../../src/sources/index.ts'
import { buildInMemory } from '../../src/memory.ts'
import { gateSetSync } from '../../src/gate.ts'
import { DISK } from '../../src/disk.ts'
import { finderOf, peopleOfNames, titleRuleOf } from '../../src/nameRules.ts'
import { pageCheckOf } from '../../src/names.ts'
import { mkdtempSync } from './made.ts'

/** The one matcher folds what cannot be seen (portals 0.4.1, ruled by p7D on 17 Dec 2026): ONE table through the gate, for
 *  each kind of written source, built as the command builds (the page check, the title rule, the side-by-side finder, then
 *  the gate over every file). A listed name split by a zero-width space is refused or left out exactly as the plain name is.
 *  Every account, library, note and name is invented. */
const NAME = 'Marisol Quintero', SPLIT = 'Mari\u200Bsol Quintero', people = peopleOfNames(`${NAME}\n`)
const DID = `did:plc:${'unseen'.padEnd(24, 'a')}`, KB = 'org.example.seeds.kb', LEAVE_OFF = 'https://riverbend.example/leave-off'
const ROOT = new URL('../..', import.meta.url).pathname
const asset = (path: string) => readFile(join(ROOT, 'assets', path)).then(b => new Uint8Array(b))
const offline = (() => { throw new Error('fetched') }) as unknown as typeof fetch
const sha256 = (b: Uint8Array) => createHash('sha256').update(b).digest('hex')
const note = (id: string, title: string) => ({ id, title, public_use: 'reviewed-for-explanation', maturity: 'reviewed', last_reviewed: '2026-11-20' })
function reader(notes: Record<string, unknown>[]): AccountReader {
  const held: Record<string, Record<string, unknown>[]> = { 'app.certified.actor.organization': [{ displayName: 'Example Seed Library' }], [`${KB}.resource`]: notes }
  return {
    async resolveDid() { return { pds: 'https://pds.example.org' } },
    async json(url) {
      const u = new URL(url)
      if (u.pathname.endsWith('describeRepo')) return { json: { did: DID, collections: Object.keys(held) } }
      const c = u.searchParams.get('collection')!
      return { json: { records: (held[c] ?? []).map((value, i) => ({ uri: `at://${DID}/${c}/${i}`, value })) } }
    },
    pageLimit: 100, listMaxBytes: 1024 * 1024,
  }
}
const unread = new Proxy({}, { get: () => () => { throw new Error('read an account') } }) as unknown as AccountReader
function index(title: string) {
  const dir = mkdtempSync(join(tmpdir(), 'unseen-index-')), A = 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa'
  const text = JSON.stringify({ collection: `${KB}.resource`, records: [note('a', 'Seed in shade'), note('b', title)].map((value, i) => ({ uri: `at://${A}/${KB}.resource/${i}`, did: A, value: { ...value, domain: 'seed-keeping' } })) })
  mkdirSync(join(dir, 'records')); writeFileSync(join(dir, 'records', 'n.json'), text)
  writeFileSync(join(dir, 'snapshot.json'), JSON.stringify({ readAt: new Date().toISOString(), accounts: [{ name: 'Seed Library', did: A }], files: { 'records/n.json': sha256(new TextEncoder().encode(text)) } }))
  return dir
}
function library(label: string) {
  const r = mkdtempSync(join(tmpdir(), 'unseen-library-'))
  for (const d of ['data/kb', 'public/api']) mkdirSync(join(r, d), { recursive: true })
  const notes = [{ id: 'a', title: 'Note a', public_use: 'reviewed-for-explanation', maturity: 'reviewed', last_reviewed: '2026-12-05', domain: 'estuary' }, { id: 'b', title: 'Note b', public_use: 'reviewed-for-explanation', maturity: 'reviewed', last_reviewed: '2026-12-04', domain: 'lower-valley' }]
  writeFileSync(join(r, 'data', 'kb', 'resource.yaml'), JSON.stringify({ entries: Object.fromEntries(notes.map(x => [x.id, x])) }))
  writeFileSync(join(r, 'public', 'api', 'resource.json'), JSON.stringify({ items: notes }))
  return { repo: r, board: `  - kind: collections\n    heading: Its subjects\n    source: { library: { own: true, subjects: 3, limit: 2, labels: { estuary: ${JSON.stringify(label)} } } }\n` }
}
const shelf = (title: string, caveat?: string) => `shelves: ${JSON.stringify([{ name: 'Soil', notes: [{ title: 'Soil notes', library: 'Example Library', how: 'site', read: '2026-11-28', href: 'https://library.example.org/soil' }, { title, library: 'Example Library', how: 'site', read: '2026-11-28', href: 'https://library.example.org/clay', ...(caveat ? { caveat } : {}) }] }])}\n`

/** Each kind of written source, with the listed name written as `n`: the wall's file, the folder and the readers. */
const SOURCES: Record<string, (n: string) => { top?: string; boards: string; repo?: string; reader?: AccountReader; index?: string }> = {
  'a list item': n => ({ boards: `  - kind: offer\n    source: { list: [{ title: Bring a bucket }, { title: "Ask ${n}" }] }\n` }),
  'a shelf note': n => ({ top: shelf(`Clay with ${n}`), boards: '  - { kind: collections, source: { shelves: true } }\n' }),
  'an account record': n => ({ boards: `  - kind: notes\n    source: { account: { did: "${DID}", limit: 10 } }\n`, reader: reader([note('a', 'Seed in shade'), note('b', `A walk with ${n}`)]) }),
  'an index entry': n => ({ boards: '  - kind: latest\n    source: { index: { limit: 5 } }\n', index: index(`Kept by ${n}`) }),
  'a caveat': n => ({ top: shelf('Clay notes', `Read with ${n}.`), boards: '  - { kind: collections, source: { shelves: true } }\n' }),
  'a heading': n => ({ boards: `  - kind: offer\n    heading: What ${n} keeps\n    source: { list: [{ title: Bring a bucket }] }\n` }),
  'a subject label': n => { const l = library(`${n}'s estuary`); return { boards: l.board, repo: l.repo } },
}

/** What the command's build makes of it: refused (and the line, its words of the file's place kept), or what it drew. */
async function outcome(make: ReturnType<(typeof SOURCES)[string]>): Promise<string> {
  const wall = parseWallConfig(`portal: 2\nstarter: group\nabout: "${DID}"\ntheme: linen\nleave_off: ${LEAVE_OFF}\ncopy: { title: Riverbend Commons, headline: H. }\n${make.top ?? ''}boards:\n${make.boards}`, 'x')
  const check = pageCheckOf(people)
  try {
    const { files, shipped } = await buildInMemory({
      repo: make.repo ?? mkdtempSync(join(tmpdir(), 'unseen-repo-')), disk: DISK, wall, preview: false, fetch: offline, reader: make.reader ?? unread,
      names: () => titleRuleOf(people), finder: finderOf(people), check, asset, leaveOff: { dids: [], sites: [] }, today: '2026-12-17',
      ...(make.index ? { openIndex: (o: { leaveOff?: { dids: string[]; sites: string[] } }) => openIndex(make.index!, o) } : {}),
    })
    gateSetSync(files, { check, sha256, shipped })
    const page = new TextDecoder().decode(files.get('portal.html')!)
    return `drawn: ${page.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').length > 0 ? 'a page' : 'nothing'}; holds the name: ${/quintero/i.test(page)}; ${[...files.keys()].length} files`
  } catch (e) {
    return `refused: ${String((e as Error).message).replace(/\(the list's line \d+\)/, '(a line)')}`
  }
}

describe('a listed name split by what cannot be seen is the listed name, for every written source, through the gate', () => {
  for (const [what, make] of Object.entries(SOURCES)) {
    it(what, async () => {
      const plain = await outcome(make(NAME)), split = await outcome(make(SPLIT))
      expect(plain, `${what}, the plain name`).not.toMatch(/holds the name: true/)
      expect(split, `${what}, split by U+200B`).toBe(plain.replaceAll(NAME, SPLIT))
      expect(split, what).not.toMatch(/holds the name: true/)
    })
  }
})
