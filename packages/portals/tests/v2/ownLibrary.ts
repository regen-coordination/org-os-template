/** An invented library and a page with its own look, on disk, for the tests of `theme: own` (0.5.0). Every name, note,
 *  address and font here is made up. */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parse, stringify } from 'yaml'
import type { AccountReader } from '@org-os/portals/sources/account'
import { parseWallConfig } from '@org-os/portals/shape'
import { buildInMemory, type MemoryBuild } from '../../src/memory.ts'
import { DISK } from '../../src/disk.ts'
import { mkdtempSync } from './made.ts'

export const ROOT = fileURLToPath(new URL('../..', import.meta.url))
export const asset = (path: string) => readFile(join(ROOT, 'assets', path)).then(b => new Uint8Array(b))
const offline = (() => { throw new Error('the engine fetched') }) as unknown as typeof fetch
const unread = new Proxy({}, { get: () => () => { throw new Error('read an account') } }) as unknown as AccountReader

export const id = (n: number) => `0000000${n}-0000-4000-8000-000000000000`.slice(-36)
export type Rec = Record<string, unknown>
const reviewed = { public_use: 'reviewed-for-explanation', maturity: 'reviewed', last_reviewed: '2026-12-10' }
/** Kind, then the record as the library publishes it; what is given under `home` stands in the library's own copy only. */
export const NOTES: [string, Rec, Rec?][] = [
  ['encyclopedia-entry', { id: id(1), title: 'Shared kilns', ...reviewed, ai_assisted: true, domain: ['funding', 'making'],
    summary: 'A kiln that many potters pay for and none owns.\n\nIt works while somebody keeps the calendar:\n- one person books\n- one person cleans\n\nSee https://kilns.example/how-it-works for the long story.\n\nSources:\n- https://kilns.example/how-it-works\n- A visit in 2025, https://visits.example/notes/', known_tensions: ['Whoever cleans gets tired.', 'The bill comes in winter.'] }, { reviewed_by: 'Somebody Private', source_lineage: 'notes/private.md' }],
  ['encyclopedia-entry', { id: id(2), title: 'Seed rooms', ...reviewed, last_reviewed: '2026-12-12', domain: 'making', summary: 'A room for seed.', known_tensions: 'Mice.' }],
  ['claim-evidence', { id: id(3), title: 'Tool libraries lend most in spring', ...reviewed, public_use: 'ok-with-caveat', caveat: 'One town only.', last_reviewed: '2026-12-01', domain: ['hidden', 'funding'], claim: 'They lend most in spring.', evidence: 'Counted over two years.' }],
  ['resource', { id: id(4), title: 'How to look after an orchard that belongs to everybody in the valley', ...reviewed, last_reviewed: '2026-12-11', domain: 'making', url: 'https://www.orchards.example/guide', summary: 'A guide, step by step.' }],
  ['resource', { id: id(5), title: 'A list of orchards', public_use: 'source-linked-unreviewed', maturity: 'draft', ai_assisted: true, domain: 'unlisted', url: 'https://orchards.example/list' }],
]
export const FILE = `portal: 2
starter: library
about: "Tidepool's page"
theme: own
look: { sheet: look.css, fonts: [{ file: serif.woff2, licence: OFL-1.1, text: OFL-Serif.txt }] }
copy: { title: Tidepool, headline: What the potters keep., description: One person's library. }
publish: { url: "https://tidepool.example" }
leave_off: https://tidepool.example/ask
subjects:
  - { id: funding, label: Funding what we share, phrase: funding what we share, lead: Ways to pay. }
  - { id: making, label: Making things, phrase: making things }
  - { id: hidden, label: Held back for now, ready: false }
  - { id: empty, label: Nothing here yet }
opening: subjects
sentence: { lead: I keep notes on, between: ",", last: ", and", pair: and, end: "." }
words: { ai_reviewed: "Drafted with AI, reviewed by me" }
boards:
  - { kind: cards, id: exploring, heading: Exploring, lead: What I am at., source: { list: [{ title: Kiln club, text: Who fires when?, href: "https://elsewhere.example/" }, { title: Seed swap }] } }
  - { kind: library, id: library, heading: Library, lead: All of it., source: { library: { own: true, limit: 50 } } }
audience: public
`
export const SHEET = '/* mine */\n@font-face { font-family: Serif; src: url(serif.woff2) format("woff2") }\n[data-subject="funding"] { --c: #7fdda5 }\n.back a::before { content: "← " }\n'
export const FONT = new Uint8Array([0x77, 0x4f, 0x46, 0x32, 0, 1, 0, 0, 9, 9, 9])

export interface Made { notes?: [string, Rec, Rec?][]; file?: (d: Record<string, any>) => void; sheet?: string; font?: Uint8Array | null; licence?: string | null; repo?: string }
export function made(o: Made = {}): { repo: string; text: string } {
  const repo = o.repo ?? mkdtempSync(join(tmpdir(), 'portals-own-look-'))
  for (const d of ['data/kb', 'public/api', 'portals/home']) mkdirSync(join(repo, d), { recursive: true })
  const by = new Map<string, [Rec, Rec?][]>()
  for (const [k, r, h] of o.notes ?? NOTES) by.set(k, [...by.get(k) ?? [], [r, h]])
  for (const [k, l] of by) {
    writeFileSync(join(repo, 'data/kb', `${k}.yaml`), stringify({ entries: Object.fromEntries(l.map(([r, h], i) => [`${k}-${i}`, { ...r, ...h }])) }))
    writeFileSync(join(repo, 'public/api', `${k}.json`), JSON.stringify({ items: l.map(([r]) => r) }))
  }
  const d = parse(FILE) as Record<string, any>; o.file?.(d)
  const text = stringify(d)
  writeFileSync(join(repo, 'portals/home.yaml'), text)
  writeFileSync(join(repo, 'portals/home/look.css'), o.sheet ?? SHEET)
  if (o.font !== null) writeFileSync(join(repo, 'portals/home/serif.woff2'), o.font ?? FONT)
  if (o.licence !== null) writeFileSync(join(repo, 'portals/home/OFL-Serif.txt'), o.licence ?? 'SIL Open Font License, invented for a test.\n')
  return { repo, text }
}
export async function built(o: Made & Partial<MemoryBuild> = {}) {
  const { notes: _n, file: _f, sheet: _s, font: _t, licence: _l, repo: _r, ...rest } = o, { repo, text } = made(o)
  const r = await buildInMemory({ repo, disk: DISK, wall: parseWallConfig(text, 'home'), preview: false, fetch: offline, reader: unread, asset, names: () => () => true, check: () => {}, ...rest })
  const read = (p: string) => { const b = r.files.get(p); if (!b) throw new Error(`no ${p}: ${[...r.files.keys()].join(', ')}`); return new TextDecoder().decode(b) }
  return { ...r, read, repo, paths: [...r.files.keys()].sort(), all: () => [...r.files.keys()].filter(p => /\.(html|yaml|css|txt)$/.test(p)).map(read).join('\n') }
}
export { readFileSync }
