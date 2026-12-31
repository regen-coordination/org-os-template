/** A group's own library on its own portal (`library: { own: true }`): the notes it published as plain files (public/api)
 *  that are also its own (data/kb), read from this instance and nowhere else. No snapshot and no list: it draws nobody but
 *  the group. Each note goes through the membrane. What a file holds is never repeated in an error. */
import { existsSync, readFileSync, realpathSync } from 'node:fs'
import { join } from 'node:path'
import { parse } from 'yaml'
import type { Admitted, OwnEntry, WallItem } from '../model.ts'
import { PortalConfigError } from '../errors.ts'
import { admit } from '../membrane.ts'
import { WORDS, type Words } from '../words.ts'

const KINDS = ['encyclopedia-entry', 'claim-evidence', 'concept-lineage', 'resource', 'signal', 'option-entry'] as const

/** A file of this instance, or nothing. One reached through a link to somewhere else is refused: it may be another group's. */
function ownFile(repo: string, ...rel: string[]): string | undefined {
  const file = join(repo, ...rel)
  if (!existsSync(file)) return undefined
  if (realpathSync(file) !== join(realpathSync(repo), ...rel)) throw new PortalConfigError(`${rel.join('/')} is a link to somewhere else: it is not this group's own library`)
  return readFileSync(file, 'utf8')
}
const read = (rel: string, text: string, how: (t: string) => unknown): unknown => { try { return how(text) } catch { throw new PortalConfigError(`${rel} cannot be read: no note of it is drawn`) } }
const isObject = (x: unknown): x is Record<string, unknown> => x !== null && typeof x === 'object' && !Array.isArray(x)
/** The notes of a file: `entries` by short name in data/kb, `items` in public/api; a list of them is read as the map is. */
const notesOf = (v: unknown): Record<string, unknown>[] => { const l = Array.isArray(v) ? v : isObject(v) ? v.entries ?? v.items : undefined; return (Array.isArray(l) ? l : isObject(l) ? Object.values(l) : []).filter(isObject) }

/** What a table says of an own note beside its title: its kind, and its subject (the record's domain). */
const facts = new WeakMap<object, { kind: string; subject?: string }>()
export const ownFacts = (it: object): { kind?: string; subject?: string } => facts.get(it) ?? {}
/** A slug as a key: lowercase, hyphens, underscores and spaces as one space. */
export const subjectKey = (x: string): string => x.toLowerCase().replace(/[-_\s]+/g, ' ').trim()
/** A note's subjects: its `domain`, a list or a string read as a list of one, each as a page says it (LD-2026-080, item J):
 *  its label where the portal file gives one, else the slug tidied, hyphens as spaces and its first letter raised (Catalunya 16). */
const subjectsOf = (d: unknown, labels: Map<string, string>): string[] => [...new Set((Array.isArray(d) ? d : [d]).filter((x): x is string => typeof x === 'string' && x.trim() !== '').map(x => {
  const tidy = x.replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim()
  return labels.get(subjectKey(x)) ?? tidy.charAt(0).toUpperCase() + tidy.slice(1)
}))]

/** Each published note that is this library's own, with its home record and its published file's address. */
function notesIn(repo: string) {
  const kms = ownFile(repo, 'kms.yaml'), conf = kms === undefined ? {} : read('kms.yaml', kms, parse) as { publish?: { base_url?: unknown } } | null
  const base = typeof conf?.publish?.base_url === 'string' ? conf.publish.base_url.replace(/\/+$/, '') : undefined
  return KINDS.flatMap(kind => {
    const own = ownFile(repo, 'data', 'kb', `${kind}.yaml`), published = ownFile(repo, 'public', 'api', `${kind}.json`)
    if (own === undefined || published === undefined) return []
    // what its home record says goes with the note: the public copy has had the marks of a claim taken out (kms public-fields)
    const home = new Map(notesOf(read(`data/kb/${kind}.yaml`, own, parse)).filter(o => typeof o.id === 'string').map(o => [o.id as string, o]))
    return notesOf(read(`public/api/${kind}.json`, published, JSON.parse)).filter(o => typeof o.id === 'string' && home.has(o.id))
      .map(o => ({ kind, note: o, home: home.get(o.id as string)!, ...(base ? { href: `${base}/api/${kind}/${encodeURIComponent(o.id as string)}.json` } : {}) }))
  })
}
const newest = (a: { note: Record<string, unknown> }, b: { note: Record<string, unknown> }) => String(b.note.last_reviewed ?? '').localeCompare(String(a.note.last_reviewed ?? ''))

/** The library's entries for a page with its own look (0.5.0), newest review first, each through the membrane; and how many
 *  have a subject at home that their published copy does not carry. */
export function readOwnEntries(repo: string, W: Words = WORDS.en, o: { preview?: boolean } = {}): { entries: Admitted<OwnEntry>[]; bare: number } {
  const notes = notesIn(repo).sort(newest), has = (v: unknown) => Array.isArray(v) ? v.length > 0 : typeof v === 'string' && v.trim() !== ''
  const kept = notes.map(raw => ({ raw, entry: admit('an entry on a page with its own look', { ...raw, preview: o.preview === true }, W) })).filter((x): x is typeof x & { entry: Admitted<OwnEntry> } => x.entry !== null)
  return { entries: kept.map(x => x.entry), bare: kept.filter(x => !has(x.raw.note.domain) && has(x.raw.home.domain)).length }
}

/** `preview`: a subject the published copy does not carry may be read from the note's own record (data/kb), as a page
 *  looked at and never published may show it; a public build reads the published copy only. */
/** `subjects`: the board names subjects (item J); without it a note's subject is read as 0.3.0 read it, so a page that names
 *  none builds the same bytes (swarm V 5). */
export function readOwnLibrary(repo: string, limit: number, W: Words = WORDS.en, o: { preview?: boolean; labels?: Record<string, string>; subjects?: boolean } = {}): Admitted<WallItem>[] {
  const labels = new Map(Object.entries(o.labels ?? {}).map(([k, v]) => [subjectKey(k), v]))
  const notes = notesIn(repo)
  return notes.sort(newest)
    .map(raw => {
      const it = admit('this group’s own library', raw, W)
      if (it && !o.subjects) {
        const d = typeof raw.note.domain === 'string' && raw.note.domain.trim() ? raw.note.domain.replace(/[-_]+/g, ' ').trim() : undefined
        facts.set(it, { kind: raw.kind.replace(/-/g, ' '), ...(d ? { subject: d } : {}) })
      }
      else if (it) {
        const subjects = subjectsOf(raw.note.domain, labels).length > 0 || !o.preview ? subjectsOf(raw.note.domain, labels) : subjectsOf(raw.home.domain, labels)
        facts.set(it, { kind: raw.kind.replace(/-/g, ' '), ...(subjects[0] ? { subject: subjects[0] } : {}) })
        if (subjects.length > 0) it.subjects = subjects
      }
      return it
    })
    .filter((x): x is Admitted<WallItem> => x !== null).slice(0, limit)
}
