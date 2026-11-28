/** The portal model for an instance that carries the `org-os-network-map` pack (spec §4, §5, §8): projects,
 *  organisations, calls, ideas, funding, documents, proposals and funds read from the canon, the projects' connections from
 *  its framework `relationship-record` entries (in public, only those whose two ends are public), organisation-to-organisation links (`orgLinks`) from the ones whose subject is an organisation, people (and what
 *  they belong to) joined from the private
 *  people file, the joint-fundraising frame, and the two maps. Two views from one build:
 *  - `public`: kms's own public selection (the framework floor, then the instance gate: a yes and a review), and then
 *    `confirmedOnly`, so only named people are named, and only the organisations something shown refers to are listed;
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
import { inScope } from './scope.ts'
import { publicPlane } from '../knowledge/read.ts'
import { membershipsOf, peopleOn, peoplePathOf, readPeople, type PeopleFile } from './people.ts'
import {
  CONNECTION_LABEL, confirmedOnly,
  type ConnectionKind, type DocumentKind, type FundKind, type OrgLinkKind, type PortalCall, type PortalFund, type PortalMember, type PortalOrgLink, type PortalDocument, type PortalIdea, type PortalModel, type PortalOpportunity,
  type PortalOrganisation, type PortalPerson, type PortalProject, type PortalProposal, type PortalRef, type ProjectStatus, type ProposalStatus,
} from '../../app/src/portal/portal.ts'

export const PACK = 'org-os-network-map'
/** The framework type a connection is stored as: subject `project/<slug>` or `organization/<slug>`, a predicate, a typed
 *  object (R28); an organisation's `through` is in its private `additional_provenance.through`. */
const RELATIONSHIP = 'relationship-record'
/** The pack's types, the canon's own type for the homes, and the connections between them. */
const PORTAL_TYPES = new Set(['project', 'call', 'idea', 'opportunity', 'document', 'proposal', 'fund', 'organization', RELATIONSHIP])
const FUND_KINDS: readonly FundKind[] = ['gardens-pool', 'safe-multisig', 'octant-vault', 'artizen-fund']
/** A fund's address as a source gives it: a 0x… address, nothing else (never a placeholder). */
const ADDRESS = /^0x[0-9a-fA-F]{40}$/
/** What an organisation, as a relationship's subject, may say of another (iteration 4b). */
const ORG_KINDS: readonly OrgLinkKind[] = ['part_of', 'member_of', 'collaborates_with', 'uses']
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
      out.push({ title, date: str(o.updated) ?? str(o.last_reviewed) ?? '', href: base ? `${base}/${path}` : path })
    }
  }
  return out.sort((a, b) => b.date.localeCompare(a.date))
}

/** In the public view, the builder's own second lock behind the instance gate: the operator's review. A project, call,
 *  idea, opportunity, document, proposal or connection (relationship record) needs `maturity: reviewed` and a
 *  `last_reviewed`; an organisation, `maturity: reviewed`. */
const reviewed = (schema: string, o: Obj): boolean =>
  o.maturity === 'reviewed' && (schema === 'organization' || !blank(o.last_reviewed))

/** The portal model, or null only when this instance has no kms or no `kms.yaml`, or does not carry the pack: the route
 *  then answers `{ configured: false }` and `/portal` draws its fixtures. Anything else that goes wrong on an instance
 *  with a canon (kms cannot load, `kms.yaml` or a pack cannot be read, the gate is unset or broken, the people file is
 *  malformed) is an error, never a quiet fall back to fixtures. Reads only. */
export async function buildPortalModel(repo: string, opts: { view: 'public' | 'members'; now?: string; portal?: string | PortalConfig }): Promise<PortalModel | null> {
  if (!kmsPresence(repo).ok) return null
  const loaded = await kms(repo)
  if (!loaded.ok) throw new HttpError(500, loaded.reason)
  const k = loaded.kms
  const config = k.loadKmsConfig(repo)
  if (!Array.isArray(config.extensions) || !config.extensions.includes(PACK)) return null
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
    const centre = portal.settings.centre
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
  if (opts.view === 'public') {
    let sel: any
    try { sel = await k.selectPublic({ dir: repo, config, all }) } catch (err) {
      throw new HttpError(409, `The instance's rule (publish.gate) could not be read: ${err instanceof Error ? err.message : String(err)}. Nothing is public until it is fixed.`)
    }
    if (sel?.gated !== true) throw new HttpError(409, 'The instance\'s rule (publish.gate) is not set: nothing is public.')
    selected = (sel.candidates ?? []).filter((it: any) => !PORTAL_TYPES.has(String(it.schema)) || reviewed(String(it.schema), asObject(it.object)))
  }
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
  const isPublic = opts.view === 'public'

  /** An organisation: its name always (plain text when it is not shown); linked only when shown. One with no entry in
   *  the canon is null in public (its slug is never a public name); in the preview it reads as its slug. */
  const orgRef = (slug: string): PortalRef | null => {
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
  const ideaEntries = entriesOf(selected, 'idea').filter(e => !(isPublic && !orgKnown(e.o.home)))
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
    const home: PortalProject['home'] = homeSlug === 'independent'
      ? { independent: true, name: str(o.home_name) ?? 'Independent' }
      : homeSlug && canonOrgs.has(homeSlug) ? orgRef(homeSlug)!
        : { id: `organization/${homeSlug ?? 'unknown'}`, name: str(o.home_name) ?? homeSlug ?? 'unknown', linked: false }
    // The contact: the lead's own (in public, only a named lead's), else the entry's fallback, else the home's url (in
    // public, only a shown home's).
    const homeOrg = homeSlug ? canonOrgs.get(homeSlug) : undefined
    const homeUrl = homeOrg && (!isPublic || shownOrgSlugs.has(homeSlug!)) && isUrl(homeOrg.o.url) ? String(homeOrg.o.url) : null
    const leadContact = lead?.contact && (!isPublic || (lead.confirmed && !lead.withdrawn)) ? lead.contact : null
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
      confirmed: consented(o, 'lead_consent'),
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
      projects: projects.filter(p => !('independent' in p.home) && p.home.id === `organization/${slug}`).map(p => p.id),
    }
  })

  // Organisation links: the relationship records whose subject is an organisation (in public, the ones kms selected: both
  // ends public, R28, and reviewed). Both ends must be in this view; `through` names only projects and organisations the
  // view shows. `confirmed` is the record's own standing: reviewed, publishable, and its ends public as the gate reads them.
  const endConfirmed = (id: string): boolean => {
    const [type, slug] = id.split('/') as [string, string]
    if (type === 'organization') { const e = canonOrgs.get(slug); return !!e && reviewed('organization', e.o) && k.publishablePublicUse.includes(String(e.o.public_use)) }
    const e = shownProjects.get(slug)
    return !!e && reviewed('project', e.o) && consented(e.o, 'lead_consent') && k.publishablePublicUse.includes(String(e.o.public_use))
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
    return [{ from: fromId, to: toId, kind, ...(through.length ? { through } : {}), confirmed }]
  })

  const calls: PortalCall[] = entriesOf(selected, 'call').filter(e => !(isPublic && !orgKnown(e.o.host))).map(({ slug, o }) => {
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

  const org = orgOf(repo)
  if (portal?.copy.title) org.name = portal.copy.title
  if (portal?.copy.headline) org.tagline = portal.copy.headline
  const model: PortalModel = {
    org,
    facts: [],
    map: { items: [], links: [], readAt: now }, // a network draws its rim radial, not the DAO's map
    hats: [], pools: [], decisions: [], also: [],
    writing: writingOf(repo, config),
    view: opts.view,
    projects, organisations, calls, ideas, funding, documents, proposals, funds, jointFundraising, orgLinks,
    ...networkPeople(people, projects, proposals, orgInView, isPublic),
    ...(portal?.copy.sections ? { sectionNames: portal.copy.sections } : {}),
    ...(portal?.copy.leads ? { leads: portal.copy.leads } : {}),
    ...(portal ? { portal: portal.settings } : {}),
  }
  // public: what is confirmed, and only the organisations something shown refers to (`confirmedOnly`, the same rule the
  // page's second lock runs)
  if (!isPublic) return model
  const shown = confirmedOnly(model)
  // confirmedOnly adds keys after the spread; `portal` stays the model's last key
  if (shown.portal) { const { portal: own, ...rest } = shown; return { ...rest, portal: own } }
  return shown
}

/** An organisation's line: its own `line`, else its own text (`evidence`, an organisation's public description in the
 *  framework's allowlist; Regen Coordination's entry predates the pack's `line`), never a URL. */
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

