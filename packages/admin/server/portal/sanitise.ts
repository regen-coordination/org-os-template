/** Before a portal's model is published as a static file it is cleaned and checked. Cleaning: a `source` that is not a
 *  web address is blanked, a `sources` list keeps only web addresses, and a group-only entry is dropped from every
 *  list. Checking: nothing private may remain, and if anything does the model is refused. A problem line never holds a
 *  person handle: it says how many times one appears, not which. */
import type { PortalModel } from '../../app/src/portal/portal.ts'
import { handlesOf, namesOf, type PeopleFile } from './people.ts'

export interface CleanStats { blankedSources: number; droppedSources: number; droppedGroup: { id?: string; url?: string }[] }

export const FORBIDDEN = ['repos/', 'consent_note', 'home_record', 'handle', 'full_name', 'affiliation', 'syncs_joined', 'last_joined', 'additional_provenance'] as const

const isUrl = (v: unknown): v is string => typeof v === 'string' && /^https?:\/\//.test(v)
const isObj = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v)
const closed = (v: unknown) => isObj(v) && 'access' in v && v.access !== 'open'

/** Cleans `model` in place and counts what it removed. */
export function cleanModel(model: unknown): CleanStats {
  const stats: CleanStats = { blankedSources: 0, droppedSources: 0, droppedGroup: [] }
  const visit = (node: unknown): void => {
    if (Array.isArray(node)) {
      for (let i = node.length - 1; i >= 0; i--) {
        const item = node[i]
        if (closed(item)) {
          const o = item as Record<string, unknown>
          stats.droppedGroup.unshift({ ...(typeof o.id === 'string' ? { id: o.id } : {}), ...(typeof o.url === 'string' ? { url: o.url } : {}) })
          node.splice(i, 1)
        }
      }
      node.forEach(visit)
    } else if (isObj(node)) {
      if ('source' in node && !isUrl(node.source)) {
        if (node.source !== '' && node.source !== undefined && node.source !== null) stats.blankedSources++
        node.source = ''
      }
      if (Array.isArray(node.sources)) {
        const kept = node.sources.filter(isUrl)
        stats.droppedSources += node.sources.length - kept.length
        node.sources = kept
      }
      Object.values(node).forEach(visit)
    }
  }
  visit(model)
  return stats
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
/** A handle as the check finds it: whole, not inside a longer word of letters or digits. Case-sensitive on purpose: a
 *  handle can be a lowercase first name, which titles and copy write capitalised; matching it in any case would refuse
 *  every members' publish. */
const handleRe = (h: string) => new RegExp(`(?<![A-Za-z0-9])${escapeRe(h)}(?![A-Za-z0-9])`, 'g')

export interface NameCheck { phrases: string[]; deny: string[]; allow: string[] }
/** What separates a phrase's words as a name is written in text, a URL, a slug or an id: any run of spaces (Unicode
 *  ones too: a non-breaking or thin space), underscores or hyphens. */
const SEPARATORS = /[\s_-]+/u
/** A phrase as the name check finds it: whole, between non-letters and non-digits (Unicode, so accents count as
 *  letters), in any case, its words joined by any `SEPARATORS`, NFC; and, for a phrase of more than one word, its words
 *  run together (`anaexample` in a URL or a handle-like id). */
const phraseRes = (p: string): RegExp[] => {
  const words = p.normalize('NFC').trim().split(SEPARATORS).filter(w => w !== '')
  if (words.length === 0) return []
  const whole = (body: string) => new RegExp(`(?<![\\p{L}\\p{N}])${body}(?![\\p{L}\\p{N}])`, 'giu')
  return [whole(words.map(escapeRe).join('[\\s_-]+')), ...(words.length > 1 ? [whole(escapeRe(words.join('')))] : [])]
}
/** A matched text as the allow list compares it: NFC, lower case, its separators gone (so an allowed text clears its
 *  separated and run-together forms alike). */
const allowKey = (s: string) => s.normalize('NFC').toLowerCase().split(SEPARATORS).join('')

/** The JSON paths (`projects[0].line`) of every string that holds one of `names` as a whole phrase and is not an allowed
 *  text. Never the phrase itself. */
export function nameHits(model: unknown, names: NameCheck): string[] {
  const phrases = [...names.phrases, ...names.deny].map(p => p.trim()).filter(p => p !== '')
  const allow = new Set(names.allow.map(a => allowKey(a.trim())))
  const res = phrases.flatMap(phraseRes)
  const out: string[] = []
  const walk = (node: unknown, path: string): void => {
    if (typeof node === 'string') {
      const text = node.normalize('NFC')
      const hit = res.some(re => [...text.matchAll(re)].some(m => !allow.has(allowKey(m[0]))))
      if (hit) out.push(path)
    } else if (Array.isArray(node)) node.forEach((v, i) => walk(v, `${path}[${i}]`))
    else if (isObj(node)) for (const [k, v] of Object.entries(node)) walk(v, path ? `${path}.${k}` : k)
  }
  walk(model, '')
  return out
}

/** What would still leak, as problem lines. Empty when the model is safe. */
export function leaks(model: unknown, stats: CleanStats, handles: readonly string[], names?: NameCheck): string[] {
  const checked = handles.filter(h => h.length >= 2)
  /** An id or url as a problem line may say it: a handle in it (a URL can hold one, a GitHub path) is `[handle]`, a name or deny entry `[name]`. */
  const nameRes = names ? [...names.phrases, ...names.deny].map(x => x.trim()).filter(x => x !== '').flatMap(phraseRes) : []
  const redact = (v: string) => nameRes.reduce((out, re) => out.replace(re, '[name]'), checked.reduce((out, h) => out.replace(handleRe(h), '[handle]'), v.normalize('NFC')))
  const problems: string[] = []
  const json = JSON.stringify(model)
  for (const s of FORBIDDEN) if (json.includes(s)) problems.push(`forbidden substring ${s}`)

  const notOpen: string[] = []
  const strings = new Set<string>()
  const walk = (node: unknown): void => {
    if (typeof node === 'string') strings.add(node)
    else if (Array.isArray(node)) node.forEach(walk)
    else if (isObj(node)) {
      if (closed(node)) notOpen.push(typeof node.id === 'string' ? node.id : '(no id)')
      Object.values(node).forEach(walk)
    }
  }
  walk(model)
  for (const id of notOpen) problems.push(`not open: ${redact(id)}`)

  for (const d of stats.droppedGroup) {
    const named = [d.id, d.url].find(v => v !== undefined && v !== '' && strings.has(v))
    if (named !== undefined) problems.push(`dropped group entry still named: ${redact(named)}`)
  }

  let hits = 0
  for (const h of checked) hits += (json.match(handleRe(h)) ?? []).length
  if (hits > 0) problems.push(`a person handle appears (${hits} hits)`)
  if (names) for (const path of nameHits(model, names)) problems.push(`a person's name in ${path}`)
  return problems
}

export class SanitiseError extends Error {
  constructor(public problems: string[]) {
    super(`the model is not safe to publish: ${problems.join('; ')}`)
    this.name = 'SanitiseError'
  }
}

/** The entities `renderToString` writes, and any numeric one, read back as characters. */
const readEntities = (s: string): string => s
  .replace(/&#x([0-9a-f]+);/gi, (_m, h: string) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_m, d: string) => String.fromCodePoint(Number(d)))
  .replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')

/** The name check over a prerendered page, as problem lines (`a person's name in portal.html`), never the phrase. It
 *  reads the page twice: its text, with every tag (and React's `<!-- -->`) read as a space, so a first name that ends
 *  one element and a last name that opens the next read as the phrase a reader sees; and its attribute values, each
 *  on its own, so a name in a title or an aria-label is found too. */
export function pageNameProblems(html: string, people: PeopleFile, opts: { deny?: string[]; allow?: string[] } = {}): string[] {
  const names: NameCheck = { phrases: namesOf(people), deny: opts.deny ?? [], allow: opts.allow ?? [] }
  const read = (s: string) => readEntities(s).replace(/\s+/g, ' ')
  const attributes = [...html.matchAll(/="([^"]*)"/g)].map(m => read(m[1]!))
  const hits = nameHits({ 'portal.html': read(html.replace(/<[^>]*>/g, ' ')), 'portal.html (an attribute)': attributes.join(' | ') }, names)
  return hits.map(path => `a person's name in ${path}`)
}

/** The model as the JSON to publish, cleaned and checked; throws `SanitiseError` rather than return a leak. */
export function sanitise(model: PortalModel, people: PeopleFile, opts: { peopleNone?: boolean; deny?: string[]; allow?: string[] } = {}): { json: string; stats: CleanStats } {
  const copy = JSON.parse(JSON.stringify(model)) as PortalModel
  const stats = cleanModel(copy)
  const handles = handlesOf(people)
  if (people.people.length > 0 && handles.length === 0) throw new SanitiseError(['no handles to check against'])
  const names: NameCheck | undefined = opts.peopleNone ? { phrases: namesOf(people), deny: opts.deny ?? [], allow: opts.allow ?? [] } : undefined
  const problems = leaks(copy, stats, handles, names)
  if (problems.length) throw new SanitiseError(problems)
  return { json: JSON.stringify(copy), stats }
}
