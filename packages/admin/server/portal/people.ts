/** The private people file, read for the portal. A person is named publicly only with their own yes: `consent_status:
 *  yes`, a consent note, no withdrawal. The handle, full name, affiliation and consent note never leave this module —
 *  `peopleOn` hands out the title, role and contact only. A missing file is no people; a malformed one is an error. */
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parse } from 'yaml'
import type { PortalPerson } from '../../app/src/portal/portal.ts'

export interface PeopleFile {
  people: {
    handle: string; title: string; full_name?: string; affiliation?: string; url?: string | null; contact?: string
    /** Other names the person goes by; the multi-word ones join the people-free name check (`namesOf`). */
    aliases?: string[]
    roles: { on: string; role: 'lead' | 'participant' | 'proposer' | 'contributor' | 'brings' | 'member' }[]
    consent_status: 'yes' | 'no' | 'unasked'; consent_note?: string | null; withdrawn?: string | null
    /** Private and derived (scripts/people-activity.mjs, ruling R54): only `active` ever leaves this module. */
    activity?: { syncs_joined: number; last_joined: string | null; window: string; active: boolean; via?: 'syncs' | 'work' }
  }[]
}

const ROLES = ['lead', 'participant', 'proposer', 'contributor', 'brings', 'member']
const CONSENT = ['yes', 'no', 'unasked']

/** The people file `kms.yaml` names (`portal.people`, relative to the instance), from kms's config as loaded or as
 *  parsed. The one rule the builder and the publish check both read, so they read the same file. */
export function peoplePathOf(kmsConfig: unknown): string | undefined {
  const portal = kmsConfig !== null && typeof kmsConfig === 'object' ? (kmsConfig as { portal?: unknown }).portal : undefined
  const p = portal !== null && typeof portal === 'object' ? (portal as { people?: unknown }).people : undefined
  return typeof p === 'string' && p.trim() !== '' ? p.trim() : undefined
}

/** `peoplePathOf` the instance's own `kms.yaml`; none without one. */
export function peoplePath(repo: string): string | undefined {
  const file = join(repo, 'kms.yaml')
  if (!existsSync(file)) return undefined
  return peoplePathOf(parse(readFileSync(file, 'utf8')))
}

export function readPeople(repo: string, rel: string | undefined): PeopleFile {
  if (!rel) return { people: [] }
  const path = join(repo, rel)
  if (!existsSync(path)) return { people: [] }
  const bad = (why: string): never => { throw new Error(`${rel}: ${why}`) }
  let doc: any
  try { doc = parse(readFileSync(path, 'utf8')) } catch (e) { return bad(`not valid YAML (${(e as Error).message.split('\n')[0]})`) }
  if (doc === null || typeof doc !== 'object' || !Array.isArray(doc.people)) return bad('expected a top-level `people` list')
  doc.people.forEach((p: any, i: number) => {
    const at = `people[${i}]`
    if (p === null || typeof p !== 'object') return bad(`${at} is not a mapping`)
    if (typeof p.handle !== 'string' || p.handle === '') bad(`${at} has no handle`)
    if (typeof p.title !== 'string' || p.title === '') bad(`${at} has no title`)
    if (!CONSENT.includes(p.consent_status)) bad(`${at} consent_status must be yes, no or unasked`)
    if (!Array.isArray(p.roles) || !p.roles.every((r: any) => r && typeof r.on === 'string' && ROLES.includes(r.role))) bad(`${at} roles must be a list of {on, role}`)
    // `brings` is the project a person brings to the network (R67), and only a project
    if (p.roles.some((r: any) => r.role === 'brings' && !r.on.startsWith('project/'))) bad(`${at} a brings role is on a project/<slug>`)
    // `member` is a person's role in an organisation, and only there
    if (p.roles.some((r: any) => (r.role === 'member') !== r.on.startsWith('organization/'))) bad(`${at} a member role is on an organization/<slug>, and only member is`)
    if (p.activity !== undefined && (p.activity === null || typeof p.activity !== 'object' || typeof p.activity.active !== 'boolean')) bad(`${at} activity must be the derived { syncs_joined, last_joined, window, active }`)
  })
  return doc as PeopleFile
}

/** Each person's handle, trimmed, the empty ones left out. For the publish check only: a handle is never printed. */
export const handlesOf = (file: PeopleFile): string[] => file.people.map(p => (typeof p.handle === 'string' ? p.handle.trim() : '')).filter(h => h !== '')

/** Each person's full name, title and aliases, trimmed and de-duplicated, for the people-free name check. A single word
 *  (a first name, a one-word title or alias) is left out: it would refuse ordinary copy. */
export const namesOf = (file: PeopleFile): string[] => {
  const all = file.people.flatMap(p => [p.full_name, p.title, ...(Array.isArray(p.aliases) ? p.aliases : [])])
    .filter((v): v is string => typeof v === 'string').map(v => v.trim()).filter(v => /\s/.test(v))
  return [...new Set(all)]
}

const consentOf = (p: PeopleFile['people'][number]) => {
  const withdrawn = !!p.withdrawn
  return { withdrawn, confirmed: p.consent_status === 'yes' && typeof p.consent_note === 'string' && p.consent_note.trim() !== '' && !withdrawn }
}
/** The organisations a person is a member of, as `organization/<slug>` ids (the `member` roles), in the file's order. */
const orgsOf = (p: PeopleFile['people'][number]): string[] => p.roles.filter(r => r.role === 'member').map(r => r.on)

/** The people on `project/<slug>`, `idea/<slug>` or `proposal/<slug>`, as the portal may show them (a project's lead,
 *  participants and whoever brings it; an idea's proposer; a proposal's proposer and contributors). Never a handle.
 *  A person who belongs to organisations carries them as `memberOf` (the builder narrows them to the ones the view shows). */
export function peopleOn(file: PeopleFile, ref: string): PortalPerson[] {
  const out: PortalPerson[] = []
  for (const p of file.people) {
    const { withdrawn, confirmed } = consentOf(p)
    const memberOf = orgsOf(p)
    for (const r of p.roles) {
      if (r.on !== ref || r.role === 'member') continue
      out.push({ name: p.title, role: r.role, ...(p.contact ? { contact: p.contact } : {}), confirmed, ...(withdrawn ? { withdrawn: true } : {}), ...(memberOf.length ? { memberOf } : {}) })
    }
  }
  return out
}

/** Each person's organisations, one entry per person of the file and in its order, under the same consent rule as the
 *  projects: a person is named only with their own yes (`confirmed`); otherwise the page counts them. No handle, no full
 *  name, no affiliation, no contact: the title, the organisations, and whether they join the syncs (`active`, a yes
 *  only: never the activity's count, date or window). */
export function membershipsOf(file: PeopleFile): { name: string; confirmed: boolean; withdrawn?: boolean; memberOf: string[]; active?: boolean; activeBy?: 'work' }[] {
  return file.people.map(p => {
    const { withdrawn, confirmed } = consentOf(p)
    const a = p.activity
    // why they are active: the file says (`via`); a file written before `via` falls back to the threshold of three
    const byWork = a?.active === true && (a.via === 'work' || (a.via === undefined && !(a.syncs_joined >= 3)))
    return { name: p.title, confirmed, ...(withdrawn ? { withdrawn: true } : {}), memberOf: orgsOf(p), ...(a?.active === true ? { active: true } : {}), ...(byWork ? { activeBy: 'work' as const } : {}) }
  })
}
