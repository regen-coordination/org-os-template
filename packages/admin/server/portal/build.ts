/** The portal model for an instance that carries the `org-os-network-map` pack (spec §4, §5, §8): projects,
 *  organisations, calls, ideas, funding, documents, proposals and funds read from the canon, the projects' connections from
 *  its framework `relationship-record` entries (in public, only those whose two ends are public), organisation-to-organisation links (`orgLinks`) from the ones whose subject is an organisation, people (and what
 *  they belong to) joined from the private
 *  people file, the joint-fundraising frame, and the two maps. Two views from one build:
 *  - `public`: kms's own public selection (the framework floor, then the instance gate: a yes and a review), and then
 *    `confirmedOnly`, so only named people are named, and only the organisations something shown refers to are listed
 *    (a people-free portal, `people: none`, lists every organisation it holds: one row per organisation);
 *  - `members`: every entry of the pack's types and every organisation, the unconfirmed ones flagged.
 *
 *  The canon is read through the kms bridge only (`kms.ts`; R-35): kms's config loader, its adapter's list and its
 *  `selectPublic` — never a second reading of `data/kb/*.yaml`. Nothing here writes a file: no `projects.json`, no
 *  `grant-pools.json`, nothing to Linear.
 *
 *  What never leaves this module: a person's handle, full name, affiliation or consent note (people.ts already keeps
 *  them), an entry's `consent_note`, an idea's `home_record` (a private registry id), and any `repos/…` corpus path. An
 *  entry's sources are its http(s) URLs only. */
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { HttpError } from '../errors.ts'
import { readYamlObject } from '../resources/util.ts'
import { kms, kmsPresence } from '../knowledge/kms.ts'
import { PortalConfigError, listPortals, readPortalConfig, type PortalConfig } from './config.ts'
import { readCommons } from './commons.ts'
import { readInstanceThemes } from '../instanceThemes.ts'
import { instanceMark } from '../instanceAssets.ts'
import { COMMONS_VIEW } from '../../app/src/portal/settings.ts'
import { inScope } from './scope.ts'
import { publicPlane } from '../knowledge/read.ts'
import { hasReview, markOf } from '@org-os/portals/membrane'
import { membershipsOf, peopleOn, peoplePathOf, readPeople, type PeopleFile } from './people.ts'
import { stateDir } from '../state.ts'
import { listFile } from './v2/leaveOffList.ts'
import {
  CONNECTION_LABEL, confirmedOnly, ended, orgConsentOnly, rcFacts, withoutPeople,
  type Awaiting, type ConnectionKind, type DocumentKind, type FundKind, type OrgLinkKind, type PortalCall, type PortalFund, type PortalMember, type PortalOrgLink, type PortalDocument, type PortalIdea, type PortalModel, type PortalOpportunity,
  type PortalOrganisation, type PortalPerson, type PortalProject, type PortalProposal, type PortalRef, type PortalTool, type ProjectStatus, type ProposalStatus,
} from '../../app/src/portal/portal.ts'

export const PACK = 'org-os-network-map'
/** The framework type a connection is stored as: subject `project/<slug>` or `organization/<slug>`, a predicate, a typed
 *  object (R28); an organisation's `through` is in its private `additional_provenance.through`. */
const RELATIONSHIP = 'relationship-record'
/** The pack's types, the canon's own type for the homes, and the connections between them. */
const PORTAL_TYPES = new Set(['project', 'call', 'idea', 'opportunity', 'document', 'proposal', 'fund', 'tool', 'organization', RELATIONSHIP])
const FUND_KINDS: readonly FundKind[] = ['gardens-pool', 'safe-multisig', 'octant-vault', 'artizen-fund']
/** A fund's address as a source gives it: a 0x… address, nothing else (never a placeholder). */
const ADDRESS = /^0x[0-9a-fA-F]{40}$/
/** What an organisation, as a relationship's subject, may say of another (iteration 4b). */
const ORG_KINDS: readonly OrgLinkKind[] = ['part_of', 'member_of', 'collaborates_with', 'uses', 'funds']
const STATUSES: readonly ProjectStatus[] = ['active', 'early', 'paused', 'ended']
const KINDS: readonly ConnectionKind[] = ['uses', 'funds', 'part_of', 'collaborates_with', 'hosted_by']
const STAGES = ['idea', 'proposal', 'project'] as const
const OUTCOMES = ['parked', 'declined', 'withdrawn', 'done', 'stopped'] as const
const DOCUMENT_KINDS: readonly DocumentKind[] = ['doc', 'repo', 'board', 'dataset', 'notes', 'site']
const PROPOSAL_STATUSES: readonly ProposalStatus[] = ['idea', 'drafting', 'submitted', 'funded', 'declined', 'closed']
/** The home's own word → the stage (Global Constraints). */
const STAGE_OF: Readonly<Record<string, PortalIdea['stage']>> = {
  surfaced: 'idea', proposed: 'proposal', approved: 'proposal', developing: 'project', hatched: 'project',
}

/* eslint-disable @typescript-eslint/no-explicit-any -- kms's items, as its adapter lists them. */
type Obj = Record<string, unknown>
interface Entry { schema: string; slug: string; o: Obj }

const asObject = (v: unknown): Obj => (v !== null && typeof v === 'object' && !Array.isArray(v) ? v as Obj : {})
const str = (v: unknown): string | null =>
  typeof v === 'string' && v.trim() !== '' ? v.trim()
    : typeof v === 'number' ? String(v)
      : v instanceof Date ? v.toISOString().slice(0, 10)
        : null
const isUrl = (v: unknown): v is string => typeof v === 'string' && /^https?:\/\/\S+$/.test(v.trim())
/** A workspace corpus path (`repos/<Repo>/…`), which never leaves the instance. */
const CORPUS_PATH = /(^|[\s(])\.?\/?repos\//
const blank = (v: unknown) => str(v) === null
/** A subject's yes, as the instance gate reads it: `yes`, a consent note, not withdrawn. */
const consented = (o: Obj, field: string) =>
  o[field] === 'yes' && !blank(o.consent_note) && (o.withdrawn === undefined || o.withdrawn === null || o.withdrawn === false)

/** "label|url" pairs, kept only when the url is http(s). */
function pairs(v: unknown): { label: string; href: string }[] {
  if (!Array.isArray(v)) return []
  return v.flatMap(item => {
    const [label, ...rest] = String(item).split('|')
    const href = rest.join('|').trim()
    return label?.trim() && isUrl(href) ? [{ label: label.trim(), href }] : []
  })
}

/** An entry's sources: the http(s) URLs among its provenance (at any depth) and its `source_lineage`. */
function sourcesOf(o: Obj): string[] {
  const out: string[] = []
  const visit = (v: unknown): void => {
    if (isUrl(v)) { if (!out.includes(v.trim())) out.push(v.trim()) }
    else if (Array.isArray(v)) v.forEach(visit)
    else if (v !== null && typeof v === 'object') Object.values(v).forEach(visit)
  }
  visit(o.provenance)
  visit(o.source_lineage)
  return out
}

/** "A network" from `type: Network`: an article, and the word in lower case unless it is an acronym ("A DAO"). */
function kindOf(type: string | null): string | undefined {
  if (!type) return undefined
  const word = type === type.toUpperCase() ? type : type.toLowerCase()
  return `${/^[aeiou]/i.test(word) ? 'An' : 'A'} ${word}`
}

/** An instant's day on this machine's clock (local time, not UTC), YYYY-MM-DD; none for a value that is not a date. */
export function localDay(iso: string): string | undefined {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return undefined
  const two = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`
}

/** The licence the instance's `LICENSE` names: its first non-blank line, when that is short enough to be a name. */
export function licenceOf(repo: string): string | undefined {
  const file = join(repo, 'LICENSE')
  if (!existsSync(file)) return undefined
  const first = readFileSync(file, 'utf8').split(/\r?\n/).map(l => l.trim()).find(l => l !== '')
  return first && first.length <= 80 ? first : undefined
}

/** The org, from `federation.yaml`'s `identity`. */
function orgOf(repo: string): PortalModel['org'] {
  const id = asObject(readYamlObject(join(repo, 'federation.yaml')).identity)
  const description = str(id.description) ?? str(id.short_description) ?? ''
  const firstSentence = /^.*?[.!?](?=\s|$)/.exec(description)?.[0] ?? description
  const kind = kindOf(str(id.type) ?? str(id.kind))
  return {
    name: str(id.name) ?? 'org', mark: null,
    tagline: str(id.tagline) ?? firstSentence,
    phrase: str(id.phrase) ?? '',
    since: str(id.since) ?? '',
    description,
    ...(kind ? { kind } : {}),
  }
}

/** The public plane's published entries, newest first: kms's static API files (`<plane>/api/<type>.json`), which a run
 *  writes and nothing here does. The portal's own types are drawn in their sections, so they are not repeated here.
 *  No plane written yet: none. */
function writingOf(repo: string, config: any): PortalModel['writing'] {
  const plane = publicPlane(repo, config)
  const api = join(repo, plane.dir, 'api')
  if (!existsSync(api)) return []
  const publish = asObject(asObject(plane.config).publish)
  const base = (str(publish.base_url) ?? '').replace(/\/+$/, '')
  const pages = publish.pages === true
  const out: (PortalModel['writing'][number])[] = []
  for (const file of readdirSync(api).filter(f => f.endsWith('.json') && f !== 'index.json').sort()) {
    const type = file.slice(0, -'.json'.length)
    if (PORTAL_TYPES.has(type)) continue
    let doc: any
    try { doc = JSON.parse(readFileSync(join(api, file), 'utf8')) } catch { continue }
    for (const item of Array.isArray(doc?.items) ? doc.items : []) {
      const o = asObject(item)
      const title = str(o.title)
      const id = str(o.id)
      if (!title || !id) continue
      const path = pages ? `k/${type}/${id}.html` : `api/${type}/${id}.json`
      // what it says of review goes with it (LD-2026-065): a note nobody reviewed says so, one drafted with AI says both or that nobody
      // did. An agent's note is dated by the day it was made and never by its review's, nor is one that says nobody reviewed it.
      const ai = o.ai_assisted === true, mark = markOf(o.public_use ?? o.publicUse, ai, hasReview(o))
      const date = ai ? str(o.created) : mark ? str(o.updated) ?? str(o.created) : str(o.updated) ?? str(o.last_reviewed)
      out.push({ title, date: date ?? '', href: base ? `${base}/${path}` : path, ...(mark ? { mark } : {}) })
    }
  }
  return out.sort((a, b) => b.date.localeCompare(a.date))
}

/** In the public view, the builder's own second lock behind the instance gate: the operator's review. A project, call,
 *  idea, opportunity, document, proposal, fund, tool or connection (relationship record) needs `maturity: reviewed` and a
 *  `last_reviewed`; an organisation, `maturity: reviewed` only. (A portal that gates organisations on their own yes asks
 *  an organisation for its `last_reviewed` too; `buildPortalModel` does that in its own step, after this one.) Of a record
 *  an agent drafted it asks, of every kind, what the review rule asks (LD-2026-065): a real day that has come, and who. */
const reviewed = (schema: string, o: Obj): boolean =>
  o.maturity === 'reviewed' && (schema === 'organization' || !blank(o.last_reviewed)) && (o.ai_assisted !== true || (hasReview(dayOf(o)) && /^\d{4}-\d{2}-\d{2}$/.test(String(dayOf(o).last_reviewed)) && typeof o.reviewed_by === 'string' && o.reviewed_by.trim() !== ''))
/** A record with its day of review as text: YAML may have read it as a date. */
const dayOf = (o: Obj): Obj => (o.last_reviewed instanceof Date && !Number.isNaN(o.last_reviewed.getTime()) ? { ...o, last_reviewed: o.last_reviewed.toISOString().slice(0, 10) } : o)

/** The portal model, or null only when this instance has no kms or no `kms.yaml`, or does not carry the pack: the route
 *  then answers `{ configured: false }` and `/portal` draws its fixtures. Anything else that goes wrong on an instance
 *  with a canon (kms cannot load, `kms.yaml` or a pack cannot be read, the gate is unset or broken, the people file is
 *  malformed) is an error, never a quiet fall back to fixtures. Reads only. */
/** LIB5 K7: what a portal's public build says where the library names no people list. */
export const NO_PEOPLE_LIST = "This portal draws the library's entries, and the library names no people list (kms.yaml portal.people), so nothing was read for names: the public build is refused. Name the people file; an empty one is a list."

/** One line per reason the one matcher kept entries back for, by count, never a name; a name is left out (it refuses the
 *  public build instead). LIB5 K6: the build's report and the Hub's screen say the same lines. */
export function keptByReason(kept: readonly { reason?: unknown }[], named: unknown): string[] {
  const by = new Map<string, number>()
  for (const kk of kept) { const why = String(kk.reason ?? ''); if (why && why !== named) by.set(why, (by.get(why) ?? 0) + 1) }
  return [...by].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([why, n]) => `Kept back from the public site, ${n} ${n === 1 ? 'entry' : 'entries'}: ${why}.`)
}

export async function buildPortalModel(repo: string, opts: { view: 'public' | 'members'; preview?: boolean; now?: string; portal?: string | PortalConfig; withHeld?: boolean }): Promise<PortalModel | null> {
  // A commons portal (`views: [commons]`) reads no canon: it needs neither kms nor the pack.
  const own = commonsConfig(repo, opts.portal)
  const unread = own instanceof HttpError ? own : null
  if (own && !unread) return commonsModel(repo, own as PortalConfig, opts)
  // a preview is the public shape of the members' model: every entry (the unconfirmed drawn dashed), no people, never publishable
  const preview = opts.preview === true
  if (preview && opts.view !== 'public') throw new Error('a preview is a build of the public view only')
  // a config that cannot be read is reported where the canon's build would otherwise answer "no portal"
  if (!kmsPresence(repo).ok) { if (unread) throw unread; return null }
  const loaded = await kms(repo)
  if (!loaded.ok) throw new HttpError(500, loaded.reason)
  const k = loaded.kms
  const config = k.loadKmsConfig(repo)
  if (!Array.isArray(config.extensions) || !config.extensions.includes(PACK)) { if (unread) throw unread; return null }
  const now = opts.now ?? new Date().toISOString()
  const all = k.getAdapter(config.adapter).list(join(repo, String(config.target ?? '.'))) as any[]

  // The portal's config: the one named, else the instance's first; none at all is today's build, exactly.
  let portal: PortalConfig | null = null
  try {
    if (typeof opts.portal === 'object') portal = opts.portal
    else {
      const name = opts.portal || listPortals(repo)[0]
      if (name !== undefined) portal = readPortalConfig(repo, name)
    }
  } catch (err) {
    if (err instanceof PortalConfigError) throw new HttpError(/no such portal/.test(err.message) ? 404 : 409, err.message)
    throw err
  }
  // What the scope keeps, over every canon entry; with no config, everything.
  let keep: ((schema: string, slug: string) => boolean) | null = null
  if (portal) {
    const centre = portal.settings.centre! // only a commons portal has none, and it never reaches the canon's build
    if (!all.some((it: any) => String(it.schema) === 'organization' && `organization/${k.slugFromRef(String(it.ref))}` === centre)) {
      throw new HttpError(409, `${portal.file}: the centre ${centre} is not in the canon`)
    }
    // every id the config names must name an entry of the canon (any, not only the view's): a typo is an error, never
    // a portal that quietly holds less
    const inCanon = new Set(all.map((it: any) => `${String(it.schema)}/${k.slugFromRef(String(it.ref))}`))
    const named: [string, string[]][] = [
      ['include.ids', portal.scope.include?.ids ?? []],
      ['exclude.ids', portal.scope.exclude?.ids ?? []],
      ['funding.matching', (portal.settings.funding?.matching ?? []).map(slug => `project/${slug}`)],
      ['docs.first', portal.settings.docs?.first ?? []],
    ]
    for (const [key, ids] of named) {
      const missing = ids.find(id => !inCanon.has(id))
      if (missing !== undefined) throw new HttpError(409, `${portal.file}: ${key} names ${missing}, which is not in the canon`)
    }
    keep = inScope(all.map((it: any) => ({ schema: String(it.schema), slug: k.slugFromRef(String(it.ref)), o: asObject(it.object) })), portal.scope, centre)
  }

  // What is shown: in public, kms's own selection (the floor, then the instance gate), and then the review. Without an
  // instance gate the floor alone would let an entry out with no one's yes, so an unset gate is an error, as is a gate
  // that cannot be read: never "nothing to hide".
  let selected: any[] = all
  /** Entries the one matcher keeps back for a name (kms reads every string of what goes out since lead A). */
  let held: any[] = []
  /** Organisations the one matcher keeps back, for any reason (LIB5 K3): in a public build they are named nowhere. */
  let keptOrgs = new Set<string>()
  /** What the one matcher keeps back from the public site, by reason, names left out (a refusal): counts only (LIB5 K6). */
  let keptLines: string[] = []
  /** Why a public build of this portal would not go out, where the leave-off list is missing for entries from elsewhere
   *  (LIB5 K1): read by site.ts, which refuses a public build for it; the Hub's own screen still draws. */
  let leaveOffProblem: string | undefined
  /** Why a public build would not go out where the library names no people list (LIB5 K7): read by site.ts. */
  let noPeopleProblem: string | undefined
  /** The keeper's own leave-off list, where the engine's public build from this Hub reads it (serve.ts: leaveOffList.ts
   *  listFile, the one named for the Hub first, else the one kept on its screen): joined to the library's own by kms. */
  const named = process.env.ORG_OS_NETWORK_LEAVE_OFF?.trim()
  const keeper = listFile({ state: stateDir(repo), ...(named ? { named } : {}) })
  /** What a preview says (LIB5 K1): never part of the model or of a written file. */
  const said: string[] = []
  // The one matcher is told what this portal allows and denies (its names.allow and names.deny), and judges with them.
  const names = portal || keeper ? { ...(portal ? { allow: portal.names.allow.map(a => a.text), deny: portal.names.deny } : {}), ...(keeper ? { leaveOff: keeper } : {}) } : undefined
  if (opts.view === 'public' && preview) {
    // A preview draws everything, as before, and is never refused; it says where no leave-off list was read, and what a
    // public build would hold back, by reason, counts only (LIB5 K8).
    const sel: any = await k.selectPublic({ dir: repo, config, all, ...(names ? { names } : {}) }).catch(() => null)
    if (sel && typeof sel.leave_off_none === 'number' && sel.leave_off_none > 0 && k.previewLeaveOffNote) said.push(k.previewLeaveOffNote(sel.leave_off_none))
    if (sel) {
      said.push(...keptByReason(sel.kept ?? [], k.keptNamed).map(l => `In a public build: ${l}`))
      const named = k.keptNamed === undefined ? 0 : (sel.kept ?? []).filter((kk: any) => kk.reason === k.keptNamed).length
      if (named) said.push(`In a public build: refused, for ${named} ${named === 1 ? 'entry' : 'entries'} with a name on the people list or a word that must never show.`)
      if (!peoplePathOf(config) && (sel.candidates ?? []).length) said.push(`In a public build: refused. ${NO_PEOPLE_LIST}`)
    }
  }
  if (opts.view === 'public' && !preview) {
    let sel: any
    try { sel = await k.selectPublic({ dir: repo, config, all, ...(names ? { names } : {}) }) } catch (err) {
      throw new HttpError(409, `The instance's rule (publish.gate) could not be read: ${err instanceof Error ? err.message : String(err)}. Nothing is public until it is fixed.`)
    }
    if (sel?.gated !== true) throw new HttpError(409, 'The instance\'s rule (publish.gate) is not set: nothing is public.')
    if (typeof sel.leave_off_problem === 'string') leaveOffProblem = sel.leave_off_problem
    // LIB5 K7: the one people file is kms.yaml portal.people; with none named nothing was read for names, so a public
    // build that draws the library's entries refuses (an empty file named is a list). The Hub's own screen still draws.
    if (!peoplePathOf(config) && (sel.candidates ?? []).length) noPeopleProblem = NO_PEOPLE_LIST
    selected = (sel.candidates ?? []).filter((it: any) => !PORTAL_TYPES.has(String(it.schema)) || reviewed(String(it.schema), asObject(it.object)))
    // A people-free portal refuses its build for them, by path, rather than drop them unsaid (site.ts asks heldForNames).
    // `withHeld` puts them back, in their place, for that check alone: the site build never returns or writes that model.
    held = k.keptNamed === undefined ? [] : (sel.kept ?? []).filter((kk: any) => kk.reason === k.keptNamed)
    // `withHeld` draws the ones kept for a name in their place, for the names check alone (the build refuses them anyway).
    const putBack = new Set(opts.withHeld ? held.map((h: any) => `${String(h.schema)}|${String(h.slug)}`) : [])
    keptLines = keptByReason(sel.kept ?? [], k.keptNamed)
    keptOrgs = new Set((sel.kept ?? []).filter((kk: any) => String(kk.schema) === 'organization' && !putBack.has(`organization|${String(kk.slug)}`)).map((kk: any) => String(kk.slug)))
    if (opts.withHeld && held.length) {
      const key = (schema: unknown, slug: string) => `${String(schema)}|${slug}`
      const keep = new Set([...selected.map((it: any) => key(it.schema, k.slugFromRef(String(it.ref)))), ...held.map((h: any) => key(h.schema, String(h.slug)))])
      selected = all.filter((it: any) => keep.has(key(it.schema, k.slugFromRef(String(it.ref)))))
    }
  }
  // What the portal's config asks of the model beyond today's (spec 2026-11-12 §6.2–§6.4); a config that sets none of
  // these keys (the RKC's) builds today's model, exactly.
  const settings = portal?.settings
  const gateOrgs = settings?.gate?.organizations === 'consent'
  const peopleNone = settings?.people === 'none' || preview
  const tooling = settings?.views.includes('tooling') ?? false
  /** A portal that draws record rows (spec 2026-11-12 §5.4–5.6): its organisations carry their type, contact and last check. */
  const recordRows = settings?.views.some(v => v === 'projects' || v === 'tooling' || v === 'organisations') ?? false
  if (gateOrgs && opts.view === 'public' && !preview) selected = selected.filter((it: any) => String(it.schema) !== 'organization' || !blank(asObject(it.object).last_reviewed))
  if (keep) selected = selected.filter((it: any) => keep!(String(it.schema), k.slugFromRef(String(it.ref))))
  const entriesOf = (items: any[], schema: string): Entry[] => items
    .filter(it => String(it.schema) === schema)
    .map(it => ({ schema, slug: k.slugFromRef(String(it.ref)), o: asObject(it.object) }))

  const people = readPeople(repo, peoplePathOf(config))
  const canonOrgs = new Map(entriesOf(all, 'organization').map(e => [e.slug, e]))
  /** The canon's organisations the portal holds (all of them without a scope). */
  const heldOrgs = [...canonOrgs.values()].filter(e => !keep || keep('organization', e.slug))
  const shownOrgs = entriesOf(selected, 'organization')
  const shownOrgSlugs = new Set(shownOrgs.map(e => e.slug))
  const isPublic = opts.view === 'public' && !preview
  /** An organisation's own yes, as the canon records it; a slug with no entry has none. */
  const orgSaidYes = (slug: string | null) => { const e = slug ? canonOrgs.get(slug) : undefined; return !!e && consented(e.o, 'org_consent') }
  /** Under the organisations' gate, a project is confirmed only when its home said yes too (an independent one has no
   *  organisation to ask): the members' view then draws it dashed, and the public one drops it. */
  const homeSaidYes = (o: Obj) => !gateOrgs || str(o.home) === 'independent' || orgSaidYes(str(o.home))

  /** An organisation: its name always (plain text when it is not shown); linked only when shown. One with no entry in
   *  the canon is null in public (its slug is never a public name); in the preview it reads as its slug. */
  const orgRef = (slug: string): PortalRef | null => {
    // kept back by the one matcher (LIB5 K3): named nowhere, as one with no entry
    if (isPublic && keptOrgs.has(slug)) return null
    const org = canonOrgs.get(slug)
    if (!org) return isPublic ? null : { id: `organization/${slug}`, name: slug, linked: false }
    return { id: `organization/${slug}`, name: str(org.o.title) ?? slug, linked: shownOrgSlugs.has(slug) }
  }
  /** In public, a call's host or an idea's home must have an organisation entry, as a project's home must. */
  const orgKnown = (v: unknown) => { const slug = str(v); return slug !== null && canonOrgs.has(slug) }

  // Projects: a non-independent home with no organisation entry is not public (Review Focus 3).
  const homeMissing = (o: Obj) => {
    const home = str(o.home)
    return home !== 'independent' && (home === null || !canonOrgs.has(home))
  }
  const projectEntries = entriesOf(selected, 'project').filter(e => !(isPublic && homeMissing(e.o)))
  const shownProjects = new Map(projectEntries.map(e => [e.slug, e]))
  /** A reference to a project: null when it is not shown in this view (removed, not unlinked; R12). */
  const projectRef = (slug: string): PortalRef | null => {
    const e = shownProjects.get(slug)
    if (e) return { id: `project/${slug}`, name: str(e.o.title) ?? slug, linked: true }
    return isPublic || (keep && !keep('project', slug)) ? null : { id: `project/${slug}`, name: slug, linked: false }
  }

  // Ideas, and which shown project each hatched one became.
  /** An idea or a call whose home or host the one matcher keeps back is not drawn (LIB5 K3), counted. */
  const atKeptOrg = (v: unknown) => { const slug = str(v); return isPublic && slug !== null && keptOrgs.has(slug) }
  let notDrawnForOrg = 0
  const ideaEntries = entriesOf(selected, 'idea').filter(e => !(isPublic && !orgKnown(e.o.home))).filter(e => { if (!atKeptOrg(e.o.home)) return true; notDrawnForOrg++; return false })
  const stageOf = (o: Obj): PortalIdea['stage'] =>
    (STAGES as readonly string[]).includes(String(o.stage)) ? o.stage as PortalIdea['stage'] : STAGE_OF[String(o.home_status)] ?? 'idea'
  const hatchedInto = new Map<string, Entry>() // a shown project's slug → the shown idea it hatched from
  for (const p of projectEntries) {
    const from = str(p.o.hatched_from)
    if (!from) continue
    const idea = ideaEntries.find(i => stageOf(i.o) === 'project' && (from === `idea/${i.slug}` || from === str(i.o.home_record)))
    if (idea) hatchedInto.set(p.slug, idea)
  }
  const hatchedSlugs = new Set([...hatchedInto.values()].map(i => i.slug))

  // Connections: the canon's relationship records (in public, the ones kms selected — both ends public, R28 — and
  // reviewed), by their subject project, in the canon's order.
  const connectionsOf = new Map<string, Obj[]>()
  for (const { o } of entriesOf(selected, RELATIONSHIP)) {
    const subject = /^project\/([a-z0-9][a-z0-9._-]*)$/.exec(str(o.subject) ?? '')
    if (!subject) continue
    const list = connectionsOf.get(subject[1]) ?? []
    list.push(o)
    connectionsOf.set(subject[1], list)
  }

  /** An organisation id the view shows: in public, one that is shown; in the preview, one the canon has. */
  const orgInView = (id: string) => { const slug = /^organization\/(.+)$/.exec(id)?.[1]; return !!slug && (isPublic ? shownOrgSlugs.has(slug) : canonOrgs.has(slug) && (!keep || keep('organization', slug))) }
  /** The people on an entry, each with only the organisations the view shows. */
  const peopleAt = (ref: string): PortalPerson[] => peopleOn(people, ref).map(({ memberOf, ...p }) => {
    const shown = (memberOf ?? []).filter(orgInView)
    return shown.length ? { ...p, memberOf: shown } : p
  })

  const projects: PortalProject[] = projectEntries.map(({ slug, o }) => {
    const on = peopleAt(`project/${slug}`)
    const lead = on.find(p => p.role === 'lead') ?? null
    const participants = on.filter(p => p.role === 'participant')
    const homeSlug = str(o.home)
    const home: PortalProject['home'] = homeSlug !== null && atKeptOrg(homeSlug) ? { withheld: true }
      : homeSlug === 'independent'
      ? { independent: true, name: str(o.home_name) ?? 'Independent' }
      : homeSlug && canonOrgs.has(homeSlug) ? orgRef(homeSlug)!
        : { id: `organization/${homeSlug ?? 'unknown'}`, name: str(o.home_name) ?? homeSlug ?? 'unknown', linked: false }
    // The contact: the lead's own (in public, only a named lead's), else the entry's fallback, else the home's url (in
    // public, only a shown home's).
    const homeOrg = homeSlug ? canonOrgs.get(homeSlug) : undefined
    const homeUrl = homeOrg && (!isPublic || shownOrgSlugs.has(homeSlug!)) && isUrl(homeOrg.o.url) ? String(homeOrg.o.url) : null
    // a people-free portal never takes a person's contact
    const leadContact = !peopleNone && lead?.contact && (!isPublic || (lead.confirmed && !lead.withdrawn)) ? lead.contact : null
    const contact = leadContact ?? str(o.contact_fallback) ?? homeUrl ?? ''

    const connections: PortalProject['connections'] = []
    for (const rr of connectionsOf.get(slug) ?? []) {
      const predicate = str(rr.predicate) ?? ''
      const object = /^(project|organization)\/([a-z0-9][a-z0-9._-]*)$/.exec(str(rr.object) ?? '')
      if (!(KINDS as readonly string[]).includes(predicate) || !object) continue
      const kind = predicate as ConnectionKind
      // The source: `evidence` when it is a URL; a text citation is the record's private additional_provenance.source.
      const source = str(rr.evidence) ?? str(asObject(rr.additional_provenance).source) ?? ''
      const scope = str(rr.scope)
      const mechanism = str(rr.mechanism)
      // The object's type is the record's own: uses and part_of name a project; works with and came from an
      // organisation; funds either.
      const to = object[1] === 'project' ? projectRef(object[2]!) : orgRef(object[2]!)
      if (!to) continue
      // In public a source is kept only as an http(s) URL; a text citation can name a private record or meeting. The
      // preview keeps the text, never a corpus path.
      const shownSource = isPublic ? (isUrl(source) ? source : '') : (source && !CORPUS_PATH.test(source) ? source : '')
      connections.push({
        kind, to, source: shownSource,
        ...(scope ? { scope } : {}), ...(kind === 'funds' && mechanism ? { mechanism } : {}),
      })
    }
    const cameFrom = connections.find(c => c.kind === 'hosted_by')?.to
    const movingSlug = str(o.moving_to)
    const movingTo = movingSlug ? orgRef(movingSlug) : null
    const hatched = hatchedInto.get(slug)
    const leadYes = consented(o, 'lead_consent')
    const homeYes = homeSaidYes(o)
    // a people-free model says what an unconfirmed project waits on, so the preview never blames a lead who said yes
    const awaiting: Awaiting | null = !peopleNone || (leadYes && homeYes) ? null : !leadYes && !homeYes ? 'both' : !leadYes ? 'lead' : 'organisation'
    return {
      id: `project/${slug}`, slug, name: str(o.title) ?? slug, line: str(o.line) ?? '',
      home,
      ...(cameFrom ? { cameFrom } : {}),
      ...(movingTo ? { movingTo } : {}),
      status: (STATUSES as readonly string[]).includes(String(o.status)) ? o.status as ProjectStatus : 'early',
      lead, contact, participants, othersCount: 0,
      links: pairs(o.links), linear: pairs(o.linear),
      connections,
      ...(hatched ? { hatchedFrom: { title: str(hatched.o.title) ?? hatched.slug } } : {}),
      ...(isUrl(o.weave) ? { weave: String(o.weave).trim() } : {}),
      lastChecked: str(o.last_checked) ?? '',
      sources: sourcesOf(o),
      confirmed: leadYes && homeYes,
      ...(tooling && o.tool === true ? { tool: true } : {}),
      ...(awaiting ? { awaiting } : {}),
    }
  })

  const organisations: PortalOrganisation[] = (isPublic ? shownOrgs : heldOrgs).map(({ slug, o }) => {
    const partOfSlug = str(o.part_of)
    const partOf = partOfSlug ? orgRef(partOfSlug) : null
    // a way in is only the organisation's own join link (`way_in`, ruling R55), or one it has explicitly not defined yet
    // (`way_in: { status: not-defined }`, drawn with no link); its site is the panel's, not a way in
    const notDefined = asObject(o.way_in).status === 'not-defined'
    const wayIn = isUrl(o.way_in) ? { label: 'Join', href: String(o.way_in).trim() } : notDefined ? { label: 'not defined yet' } : null
    return {
      id: `organization/${slug}`, name: str(o.title) ?? slug, line: lineOf(o),
      ...(wayIn ? { wayIn } : {}),
      ...(isUrl(o.url) ? { site: String(o.url).trim() } : {}),
      ...(isUrl(o.dao_uri) ? { daoUri: String(o.dao_uri).trim() } : {}),
      ...(partOf ? { partOf } : {}),
      projects: projects.filter(p => 'id' in p.home && p.home.id === `organization/${slug}`).map(p => p.id),
      ...(gateOrgs || peopleNone ? { consented: orgSaidYes(slug) } : {}),
      ...(recordRows && str(o.org_type) ? { type: str(o.org_type)! } : {}),
      ...(recordRows && str(o.contact) ? { contact: str(o.contact)! } : {}),
      ...(recordRows && str(o.last_checked) ? { lastChecked: str(o.last_checked)! } : {}),
    }
  })

  // Organisation links: the relationship records whose subject is an organisation (in public, the ones kms selected: both
  // ends public, R28, and reviewed). Both ends must be in this view; `through` names only projects and organisations the
  // view shows. `confirmed` is the record's own standing: reviewed, publishable, and its ends public as the gate reads them.
  const endConfirmed = (id: string): boolean => {
    const [type, slug] = id.split('/') as [string, string]
    if (type === 'organization') { const e = canonOrgs.get(slug); return !!e && reviewed('organization', e.o) && k.publishablePublicUse.includes(String(e.o.public_use)) && (!gateOrgs || orgSaidYes(slug)) }
    const e = shownProjects.get(slug)
    return !!e && reviewed('project', e.o) && consented(e.o, 'lead_consent') && homeSaidYes(e.o) && k.publishablePublicUse.includes(String(e.o.public_use))
  }
  const orgLinks: PortalOrgLink[] = entriesOf(selected, RELATIONSHIP).flatMap(({ o }) => {
    const from = /^organization\/([a-z0-9][a-z0-9._-]*)$/.exec(str(o.subject) ?? '')
    const to = /^(project|organization)\/([a-z0-9][a-z0-9._-]*)$/.exec(str(o.object) ?? '')
    const kind = str(o.predicate) as OrgLinkKind
    if (!from || !to || !ORG_KINDS.includes(kind)) return []
    const fromId = `organization/${from[1]}`
    const toId = `${to[1]}/${to[2]}`
    const endShown = (id: string) => (id.startsWith('project/') ? projectRef(id.slice(8)) !== null : orgInView(id))
    if (!endShown(fromId) || !endShown(toId)) return []
    const through = (Array.isArray(asObject(o.additional_provenance).through) ? (asObject(o.additional_provenance).through as unknown[]).map(String) : []).filter(endShown)
    const confirmed = isPublic || (reviewed(RELATIONSHIP, o) && k.publishablePublicUse.includes(String(o.public_use)) && endConfirmed(fromId) && endConfirmed(toId))
    return [{ from: fromId, to: toId, kind, ...(through.length ? { through } : {}), confirmed, ...(ended(str(o.scope) ?? undefined) ? { past: true as const } : {}) }]
  })

  const calls: PortalCall[] = entriesOf(selected, 'call').filter(e => !(isPublic && !orgKnown(e.o.host))).filter(e => { if (!atKeptOrg(e.o.host)) return true; notDrawnForOrg++; return false }).map(({ slug, o }) => {
    const host = str(o.host)
    const hostName = (host ? orgRef(host)?.name : null) ?? ''
    return {
      id: `call/${slug}`, name: str(o.title) ?? slug, host: hostName, ...(host && orgRef(host) ? { hostId: `organization/${host}` } : {}),
      cadence: str(o.cadence) ?? '', timezone: str(o.timezone) ?? '', forWhom: str(o.for_whom) ?? '',
      join: isUrl(o.join_url) ? { href: String(o.join_url).trim() } : { ask: str(o.join_ask) ?? hostName },
      confirmed: consented(o, 'host_consent'),
      sources: sourcesOf(o),
    }
  })

  const ideas: PortalIdea[] = ideaEntries.filter(i => !hatchedSlugs.has(i.slug)).map(({ slug, o }) => {
    const outcome = (OUTCOMES as readonly string[]).includes(String(o.outcome)) ? o.outcome as PortalIdea['outcome'] : undefined
    return {
      id: `idea/${slug}`, title: str(o.title) ?? slug, home: orgRef(str(o.home) ?? 'unknown') ?? { id: 'organization/unknown', name: 'unknown', linked: false },
      stage: stageOf(o), ...(outcome ? { outcome } : {}), homeStatus: str(o.home_status) ?? '',
      proposer: peopleAt(`idea/${slug}`).find(p => p.role === 'proposer') ?? null,
      confirmed: consented(o, 'proposer_consent'),
    }
  })

  const funding: PortalOpportunity[] = entriesOf(selected, 'opportunity').map(({ slug, o }) => ({
    id: `opportunity/${slug}`, title: str(o.title) ?? slug, funder: str(o.funder) ?? '',
    url: isUrl(o.url) ? String(o.url).trim() : '',
    ...(str(o.close_date) ? { closeDate: str(o.close_date)! } : {}),
    ...(typeof o.is_open === 'boolean' ? { isOpen: o.is_open } : {}),
    ...(str(o.mechanism) ? { mechanism: str(o.mechanism)! } : {}),
    ...(isUrl(o.grant_pool_uri) ? { grantPoolUri: String(o.grant_pool_uri).trim() } : {}),
    fits: (Array.isArray(o.fits) ? o.fits : []).map(f => projectRef(String(f))).filter((r): r is PortalRef => r !== null),
    ...(isUrl(o.weave) ? { weave: String(o.weave).trim() } : {}),
    // what is not confirmed stays labelled ("as heard at a sync; not yet seen at source"); never a corpus path
    ...(str(o.caveat) && !CORPUS_PATH.test(str(o.caveat)!) ? { caveat: str(o.caveat)! } : {}),
  }))

  // Documents: an open or group one, of a project or an organisation. Access is read fail-closed: anything but `open` is
  // the group's own. In public, a group document never reaches here (the gate refuses it) and confirmedOnly drops it
  // again; what it is of is removed when that entry is not shown (R12).
  const documents: PortalDocument[] = entriesOf(selected, 'document').flatMap(({ slug, o }) => {
    const url = isUrl(o.url) ? String(o.url).trim() : null
    if (!url) return []
    const ofSlug = str(o.of)
    const of = !ofSlug ? null : shownProjects.has(ofSlug) ? projectRef(ofSlug) : canonOrgs.has(ofSlug) ? orgRef(ofSlug) : projectRef(ofSlug)
    const line = str(o.line)
    return [{
      id: `document/${slug}`, title: str(o.title) ?? slug,
      kind: (DOCUMENT_KINDS as readonly string[]).includes(String(o.kind)) ? o.kind as DocumentKind : 'doc',
      url, access: o.access === 'open' ? 'open' as const : 'group' as const,
      ...(of ? { of } : {}), ...(line ? { line } : {}),
    }]
  })

  // Proposals: each under the call it is for. One whose call is not shown in this view is not shown either: the
  // proposal would name it. Its people come from the people file only.
  const shownOpportunities = new Map(funding.map(f => [f.id, f]))
  const proposals: PortalProposal[] = entriesOf(selected, 'proposal').flatMap(({ slug, o }) => {
    const oppSlug = str(o.opportunity)
    const opp = oppSlug ? shownOpportunities.get(`opportunity/${oppSlug}`) : undefined
    if (!opp && (isPublic || !oppSlug)) return []
    const on = peopleAt(`proposal/${slug}`)
    const list = (v: unknown) => (Array.isArray(v) ? v.map(x => String(x)) : [])
    return [{
      id: `proposal/${slug}`, title: str(o.title) ?? slug, line: str(o.line) ?? '',
      status: (PROPOSAL_STATUSES as readonly string[]).includes(String(o.status)) ? o.status as ProposalStatus : 'idea',
      opportunity: opp ? { id: opp.id, name: opp.title, linked: true } : { id: `opportunity/${oppSlug}`, name: oppSlug!, linked: false },
      centredOn: list(o.centred_on).map(projectRef).filter((r): r is PortalRef => r !== null),
      partners: list(o.partners).map(orgRef).filter((r): r is PortalRef => r !== null),
      proposer: on.find(p => p.role === 'proposer') ?? null,
      contributors: on.filter(p => p.role === 'contributor'),
      othersCount: 0,
      confirmed: consented(o, 'proposer_consent'),
    }]
  })

  // The network's own funds: whose each is (an organisation, or a shown project), its kind, chain and status; its address
  // and page only as real ones; its signers a count. In public, only the reviewed ones kms selected; a fund whose owner
  // is not shown in public is not shown either (it would name it).
  const funds: PortalFund[] = entriesOf(selected, 'fund').flatMap(({ slug, o }) => {
    const ofSlug = str(o.of)
    const of = !ofSlug ? null : canonOrgs.has(ofSlug) ? orgRef(ofSlug) : projectRef(ofSlug)
    if (!of || (isPublic && !of.linked)) return []
    const kind = String(o.kind) as FundKind
    if (!FUND_KINDS.includes(kind)) return []
    const signers = typeof o.signers === 'number' && Number.isInteger(o.signers) && o.signers >= 0 ? o.signers : null
    return [{
      id: `fund/${slug}`, title: str(o.title) ?? slug, kind, of,
      ...(str(o.chain) ? { chain: str(o.chain)! } : {}),
      ...(ADDRESS.test(String(o.address ?? '')) ? { address: String(o.address) } : {}),
      ...(isUrl(o.url) ? { url: String(o.url).trim() } : {}),
      status: (STATUSES as readonly string[]).includes(String(o.status)) ? o.status as ProjectStatus : 'early',
      line: str(o.line) ?? '',
      ...(signers !== null ? { signers } : {}),
      sources: sourcesOf(o),
      confirmed: reviewed('fund', o) && k.publishablePublicUse.includes(String(o.public_use)),
    }]
  })

  // The joint-fundraising frame: the container a shown organisation proposes for fundraising together, with its note.
  // It is drawn as proposed and under discussion: the field says what was proposed, never that it was agreed.
  const holder = (isPublic ? shownOrgs : heldOrgs).find(e => str(e.o.proposed_container) !== null)
  const container = holder ? orgRef(str(holder.o.proposed_container)!) : null
  // What it is for (`proposed_container_for`, an organisation: the RKC): not named in public unless it is shown.
  const forSlug = holder ? str(holder.o.proposed_container_for) : null
  const forRef = forSlug ? orgRef(forSlug) : null
  const jointFundraising: NonNullable<PortalModel['jointFundraising']> = container
    ? { proposedContainer: { ref: container, note: str(holder!.o.proposed_container_note) ?? '' }, ...(forRef && (!isPublic || forRef.linked) ? { for: forRef } : {}) }
    : {}

  // an organisation that uses a tool counts among its users too (the sourced network maps): in public, only a shown one
  const orgUser = (slug: string): PortalRef | null => { const r = orgRef(slug); return r && (r.linked || !isPublic) ? r : null }
  const tools = tooling ? buildTools(projects, shownProjects, entriesOf(selected, 'tool'), entriesOf(selected, RELATIONSHIP), projectRef, k.publishablePublicUse, orgUser) : []

  const org = orgOf(repo)
  if (portal?.copy.title) org.name = portal.copy.title
  // a portal's own headline is the whole line: the federation's phrase and kind belong to the line it replaces
  if (portal?.copy.headline) { org.tagline = portal.copy.headline; org.phrase = ''; delete org.kind }
  // and its own description, the hero's one plain line and the page's meta description, replaces the federation's
  if (portal?.copy.description) org.description = portal.copy.description
  if (portal?.copy.phrase) org.phrase = portal.copy.phrase
  const model: PortalModel = {
    org,
    facts: [],
    map: { items: [], links: [], readAt: now }, // a network draws its rim radial, not the DAO's map
    hats: [], pools: [], decisions: [], also: [],
    writing: writingOf(repo, config),
    view: opts.view,
    ...(preview ? { preview: true } : {}),
    projects, organisations, calls, ideas, funding, documents, proposals, funds, jointFundraising, orgLinks,
    ...networkPeople(people, projects, proposals, orgInView, isPublic),
    ...(portal?.copy.sections ? { sectionNames: portal.copy.sections } : {}),
    ...(portal?.copy.leads ? { leads: portal.copy.leads } : {}),
    ...(tooling ? { tools } : {}),
    // set before the public steps, so confirmedOnly and orgConsentOnly list every organisation (R14); withoutPeople sets it too
    ...(peopleNone ? { peopleMode: 'none' as const } : {}),
    ...(settings?.skin ? { skin: settings.skin } : {}),
    ...(settings?.skin === 'rc' && licenceOf(repo) ? { licence: licenceOf(repo)! } : {}),
    ...(portal && portal.links.length > 0 ? { links: portal.links } : {}),
    ...(portal && (settings?.skin || settings?.people || settings?.gate) ? { limits: portal.limits, builtAt: now, ...(localDay(now) ? { builtOn: localDay(now)! } : {}) } : {}),
    ...(portal ? { portal: portal.settings } : {}),
  }
  // public: what is confirmed (`confirmedOnly`, the same rule the page's second lock runs), and, with people, only the
  // organisations something shown refers to (a people-free model keeps every organisation: `peopleMode` is set above);
  // then, in that order, the organisations' own yes (public only: the members' view draws the rest dashed), no people,
  // and the rc skin's facts
  let shown = isPublic ? confirmedOnly(model) : model
  if (isPublic && gateOrgs) shown = orgConsentOnly(shown)
  if (peopleNone) shown = withoutPeople(shown)
  if (settings?.skin === 'rc') shown = { ...shown, facts: rcFacts(shown) }
  // the steps above add keys after the spread; `portal` stays the model's last key
  const out = shown.portal ? (({ portal: own, ...rest }) => ({ ...rest, portal: own }))(shown) : shown
  // LIB5 K6 and K3: what the public build keeps back and leaves unnamed, by count only.
  said.push(...keptLines)
  if (isPublic && keptOrgs.size) said.push(keptOrgs.size === 1 ? '1 organisation is kept back, so it is named nowhere: its projects are drawn without a home.' : `${keptOrgs.size} organisations are kept back, so they are named nowhere: their projects are drawn without a home.`)
  if (isPublic && notDrawnForOrg) said.push(notDrawnForOrg === 1 ? '1 idea or call is not drawn: the organisation it belongs to is kept back.' : `${notDrawnForOrg} ideas or calls are not drawn: the organisation they belong to is kept back.`)
  // How many entries the matcher kept back for a name: not a key of the model (never drawn or written), read by site.ts.
  Object.defineProperty(out, 'heldForNames', { value: held.length, enumerable: false })
  Object.defineProperty(out, 'leaveOffProblem', { value: leaveOffProblem, enumerable: false })
  Object.defineProperty(out, 'noPeopleProblem', { value: noPeopleProblem, enumerable: false })
  Object.defineProperty(out, 'said', { value: said, enumerable: false })
  Object.defineProperty(out, 'keptBack', { value: keptLines, enumerable: false })
  return out
}

/** The tools (spec 2026-11-12 §6.2), in order: the shown projects marked `tool: true` (built here), then the `tool`
 *  entries, then the shown network projects another shown project `uses`. `usedBy` is the shown projects (and, since the
 *  sourced network maps, the organisations the view shows) whose
 *  relationship record says they use it, each once, in the canon's order. A tool entry's `confirmed` is its review (it
 *  needs no one's yes); a project keeps its own. In public, `confirmedOnly` narrows them with the projects. */
function buildTools(
  projects: PortalProject[], shownProjects: ReadonlyMap<string, Entry>, toolEntries: Entry[], relationships: Entry[],
  projectRef: (slug: string) => PortalRef | null, publishable: readonly string[],
  orgUser: (slug: string) => PortalRef | null = () => null,
): PortalTool[] {
  const users = new Map<string, PortalRef[]>()
  for (const { o } of relationships) {
    if (str(o.predicate) !== 'uses') continue
    const subject = /^(project|organization)\/([a-z0-9][a-z0-9._-]*)$/.exec(str(o.subject) ?? '')
    const object = /^(project|tool)\/([a-z0-9][a-z0-9._-]*)$/.exec(str(o.object) ?? '')
    const by = !subject ? null : subject[1] === 'organization' ? orgUser(subject[2]!) : shownProjects.has(subject[2]!) ? projectRef(subject[2]!) : null
    if (!object || !by) continue
    const list = users.get(`${object[1]}/${object[2]}`) ?? []
    if (!list.some(r => r.id === by.id)) list.push(by)
    users.set(`${object[1]}/${object[2]}`, list)
  }
  const usedBy = (id: string) => users.get(id) ?? []
  const asTool = (p: PortalProject, builtHere: boolean): PortalTool => ({
    id: p.id, slug: p.slug, name: p.name, line: p.line, href: p.links[0]?.href ?? '',
    ...('id' in p.home ? { maker: p.home.name } : {}),
    builtHere, usedBy: usedBy(p.id), lastChecked: p.lastChecked, confirmed: p.confirmed,
    ...(p.awaiting ? { awaiting: p.awaiting } : {}),
  })
  const builtHere = projects.filter(p => p.tool === true).map(p => asTool(p, true))
  const shared = toolEntries.map(({ slug, o }): PortalTool => ({
    id: `tool/${slug}`, slug, name: str(o.title) ?? slug, line: str(o.line) ?? '', href: isUrl(o.url) ? String(o.url).trim() : '',
    ...(str(o.maker) ? { maker: str(o.maker)! } : {}),
    builtHere: false, usedBy: usedBy(`tool/${slug}`), lastChecked: str(o.last_checked) ?? '',
    confirmed: reviewed('tool', o) && publishable.includes(String(o.public_use)),
  }))
  const network = projects.filter(p => p.tool !== true && users.has(p.id)).map(p => asTool(p, false))
  return [...builtHere, ...shared, ...network]
}

/** The config named (or given, or the instance's first) when it is a commons portal; null for any other. A config
 *  that cannot be read comes back as the error the canon's build would throw for it (404 no such portal, else 409). */
function commonsConfig(repo: string, portal: string | PortalConfig | undefined): PortalConfig | HttpError | null {
  let config: PortalConfig | null = null
  if (typeof portal === 'object') config = portal
  else {
    try {
      const name = portal || listPortals(repo)[0]
      if (name !== undefined) config = readPortalConfig(repo, name)
    } catch (err) {
      if (err instanceof PortalConfigError) return new HttpError(/no such portal/.test(err.message) ? 404 : 409, err.message)
      throw err
    }
  }
  return config?.commons && config.settings.views.includes(COMMONS_VIEW) ? config : null
}

/** A commons portal's model (refi-dao-os `docs/agent-plans/2026-11-16-commons-portal.md`, A2): the instance's name
 *  from `federation.yaml` (the config's copy over it), the commons read from its checkout and its node's /health
 *  (`readCommons`), the config's shared bar and the instance's themes (`house/themes.yaml`). The checkout's root resolves inside the repository and never leaves this function; an error names
 *  the config and the file inside the commons, never a local path. Both views are the same model: it holds no person. */
async function commonsModel(repo: string, config: PortalConfig, opts: { view: 'public' | 'members'; now?: string }): Promise<PortalModel> {
  const input = config.commons!
  const now = opts.now ?? new Date().toISOString()
  let commons: PortalModel['commons']
  try {
    commons = await readCommons({ ...input, root: join(repo, input.root) }, { now: () => new Date(now) })
  } catch (err) {
    throw new HttpError(409, `${config.file}: ${err instanceof Error ? err.message : String(err)}`)
  }
  const org = orgOf(repo)
  if (config.copy.title) org.name = config.copy.title
  if (config.copy.headline) org.tagline = config.copy.headline
  if (config.copy.phrase) org.phrase = config.copy.phrase
  // the eyebrow says what the page is (the commons' name), not what the org is ("A DAO")
  org.kind = input.name
  org.since = ''
  const { themes } = readInstanceThemes(repo)
  // the instance's mark (house/mark.*, published at /instance-assets/ with the skin) at the top, as the house's seal
  const mark = instanceMark(repo)
  if (mark) org.mark = mark
  return {
    org, facts: [], map: { items: [], links: [], readAt: now }, hats: [], pools: [], decisions: [], also: [], writing: [],
    view: opts.view, commons,
    ...(config.bar ? { bar: config.bar } : {}),
    ...(themes.length ? { themes } : {}),
    portal: config.settings,
  }
}

/** An organisation's line: its own `line`, else its own text (`evidence`, an organisation's public description in the
 *  framework's allowlist; an older entry predates the pack's `line`), never a URL. */
function lineOf(o: Obj): string {
  const line = str(o.line)
  if (line) return line
  const text = str(o.evidence)
  return text && !isUrl(text) ? text : ''
}

/** The people, as the network draws them: everyone in the people file who leads or takes part in a shown project or
 *  proposal, or belongs to an organisation the view shows, numbered `person-<n>` in the file's order, never from the
 *  handle (which is only the key that counts a person once). In public, only a named person is listed (their own yes, not
 *  withdrawn) and the numbering has no gap; the rest are listed unnumbered and `confirmedOnly` counts them (`othersOn`, `othersInRkc`). In the preview every one is listed and
 *  flagged. `memberOf` holds the organisation ids the view shows. */
function networkPeople(file: PeopleFile, projects: PortalProject[], proposals: PortalProposal[], orgInView: (id: string) => boolean, isPublic: boolean): { people: PortalMember[] } {
  const targets = [...projects.map(p => p.id), ...proposals.map(p => p.id)]
  const memberships = membershipsOf(file)
  const people: PortalMember[] = []
  let unnamed = 0
  file.people.forEach((person, i) => {
    const roles: PortalMember['roles'] = []
    for (const on of targets) for (const r of peopleOn({ people: [person] }, on)) roles.push({ on, role: r.role })
    const { name, confirmed, withdrawn, active, activeBy } = memberships[i]!
    const memberOf = memberships[i]!.memberOf.filter(orgInView)
    if (roles.length === 0 && memberOf.length === 0) return
    // In public an unnamed person gets no number (the named are numbered without a gap); `confirmedOnly` drops them and
    // counts them where they belong (`othersOn`, `othersInRkc`).
    const id = isPublic && !confirmed ? `unnamed-${++unnamed}` : `person-${people.length - unnamed + 1}`
    people.push({ id, name, confirmed, ...(withdrawn ? { withdrawn: true } : {}), memberOf, roles, ...(active ? { active: true } : {}), ...(activeBy ? { activeBy } : {}) })
  })
  return { people }
}


/** Line-length warnings (R2): one per project, organisation or tool line longer than `limits.lineWarnChars`, as
 *  `<kind>/<slug>: line is N characters (over <limit>)`. A pure read of the model: the build's JSON never carries them,
 *  `scripts/portal.ts` prints them after a build. An entry is named once (a project built here is also a tool). */
export function portalWarnings(model: PortalModel, limits: { lineWarnChars: number }): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const e of [...(model.projects ?? []), ...(model.organisations ?? []), ...(model.tools ?? [])]) {
    const n = [...(e.line ?? '')].length
    if (n <= limits.lineWarnChars || seen.has(e.id)) continue
    seen.add(e.id)
    out.push(`${e.id}: line is ${n} characters (over ${limits.lineWarnChars})`)
  }
  return out
}
