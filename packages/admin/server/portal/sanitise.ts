/** Before a portal's model is published as a static file it is cleaned and checked. Cleaning: a `source` that is not a
 *  web address is blanked, a `sources` list keeps only web addresses, and a group-only entry is dropped from every
 *  list. Checking: nothing private may remain, and if anything does the model is refused. A problem line never holds a
 *  person handle: it says how many times one appears, not which. */
import type { PortalModel } from '../../app/src/portal/portal.ts'
import { handlesOf, type PeopleFile } from './people.ts'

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

/** What would still leak, as problem lines. Empty when the model is safe. */
export function leaks(model: unknown, stats: CleanStats, handles: readonly string[]): string[] {
  const checked = handles.filter(h => h.length >= 2)
  /** An id or url as a problem line may say it: a handle in it (a URL can hold one, a GitHub path) is `[handle]`. */
  const redact = (v: string) => checked.reduce((out, h) => out.replace(handleRe(h), '[handle]'), v)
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
  return problems
}

export class SanitiseError extends Error {
  constructor(public problems: string[]) {
    super(`the model is not safe to publish: ${problems.join('; ')}`)
    this.name = 'SanitiseError'
  }
}

/** The model as the JSON to publish, cleaned and checked; throws `SanitiseError` rather than return a leak. */
export function sanitise(model: PortalModel, people: PeopleFile): { json: string; stats: CleanStats } {
  const copy = JSON.parse(JSON.stringify(model)) as PortalModel
  const stats = cleanModel(copy)
  const handles = handlesOf(people)
  if (people.people.length > 0 && handles.length === 0) throw new SanitiseError(['no handles to check against'])
  const problems = leaks(copy, stats, handles)
  if (problems.length) throw new SanitiseError(problems)
  return { json: JSON.stringify(copy), stats }
}
