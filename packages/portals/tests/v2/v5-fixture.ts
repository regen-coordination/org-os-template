import { mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { mkdtempSync } from './made.ts'

/** A group's own library whose portal file names no subjects (swarm V 5): what 0.3.0 drew of it must be what 0.3.1 draws.
 *  Its notes carry subjects of every form item J reads (a string, a list, underscores, a hyphen, a home-only one), so a
 *  change in how a subject is read for a board that names none shows. Every library, subject and note is invented. */
export const V5_FILE = 'portal: 2\nstarter: library\ntheme: linen\ncopy: { title: Riverbend Library, headline: What the library holds. }\nboards:\n  - kind: collections\n    heading: Its notes\n    page: true\n    source: { library: { own: true, limit: 2 } }\n'
const note = (id: string, o: object = {}) => ({ id, title: `Note ${id}`, public_use: 'reviewed-for-explanation', maturity: 'reviewed', ai_assisted: false, last_reviewed: `2026-11-${String(10 + Number(id)).padStart(2, '0')}T00:00:00.000Z`, ...o })
export function v5Library(): string {
  const r = mkdtempSync(join(tmpdir(), 'portals-v5-'))
  for (const d of ['data/kb', 'public/api', 'portals']) mkdirSync(join(r, d), { recursive: true })
  writeFileSync(join(r, 'kms.yaml'), 'publish: { base_url: "https://riverbend.example" }\n')
  const kinds: Record<string, [object, object][]> = {
    'encyclopedia-entry': [[note('1', { domain: 'lower-valley' }), note('1', { domain: 'lower-valley' })], [note('2', { domain: 'water_rights' }), note('2', { domain: 'water_rights' })], [note('3', { domain: ['estuary', 'fen'] }), note('3', { domain: ['estuary', 'fen'] })]],
    'claim-evidence': [[note('4', { domain: 'seed' }), note('4')], [note('5'), note('5')], [note('6', { domain: 'Upper Valley' }), note('6', { domain: 'Upper Valley' })]],
  }
  for (const [kind, notes] of Object.entries(kinds)) {
    writeFileSync(join(r, 'data', 'kb', `${kind}.yaml`), JSON.stringify({ entries: Object.fromEntries(notes.map(([home], i) => [`n${i}`, home])) }))
    writeFileSync(join(r, 'public', 'api', `${kind}.json`), JSON.stringify({ items: notes.map(([, pub]) => pub) }))
  }
  return r
}
