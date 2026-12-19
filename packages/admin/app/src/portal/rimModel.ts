/** The rim radial's model (iteration 4k, its people in 4n): what is drawn, from the portal model; rimLayout.ts places it
 *  and RimRadial.tsx draws it. The radial shows how the Reeds Hearthold Commons reaches outward — through what, to whom —
 *  and nothing else (rulings R73, R75); the board above it is the list of everything.
 *
 *  - The centre: the Reeds Hearthold Commons. Its projects are not drawn here (its panel and the board hold them).
 *  - Rim 1, "Through": the bridges, what a record ties directly to the centre that itself ties outward: the organisation
 *    it is `part_of` ("part of"), its people (one node, "People of the RKC", "n active": who carries the rest), the joint
 *    fundraising ("fundraising", dashed while unconfirmed) and the container proposed for it ("proposed", dashed: a
 *    partner the equal of the parent), which the fundraising is "proposed in". Left to right in that order.
 *  - Rim 2, "It reaches": every node a record ties to a bridge — the bridge organisations' own links (the parent's
 *    members, who it works with; the container's partners) and what the fundraising is with (the projects `jointRows`
 *    names, "with") — any record link that brings a further organisation in from a node already there, and every
 *    organisation an active person of the RKC belongs to or project they bring. The people's node carries one dotted
 *    line to each node an active person carries (`RimLink.by`: whose it is), whoever else ties it. A record link
 *    between two nodes of rim 2 is quiet: drawn only while one end is pointed at, focused or open.
 *  - Not drawn: a person who is not active in the RKC (nor what only they carry), project to project lines, the people
 *    themselves (the people's node's panel holds them, a chip each, and the centre's too).
 *  - Nobody the view does not name is drawn, named or counted on the rims: in public the model holds only the named; with
 *    none active, there is no people's node.
 *  - The panels' queries: a person's inside/outside split, an organisation's projects, members and calls. */
import {
  ORG_LINK_LABEL, jointRows, type OrgLinkKind, type PortalMember, type PortalModel,
  type PortalProject, type PortalProposal, type ProjectStatus,
  showsUnconfirmed,
  homeRefOf,
  homeWords,
} from './portal.ts'
import { centreOrganisation, portalSettings } from './settings.ts'

export const RIM_LABEL = { 1: 'Through', 2: 'It reaches' } as const
/** The centre's panel's people group title. */
export const PEOPLE_LABEL = 'People'
/** The joint-fundraising node's id (never a DOM id: Funding's own block holds `joint-fundraising`). */
export const JOINT_ID = 'joint'
/** The people's node's id, and its name (iteration 4n): "People of the RKC", by the portal's short name. */
export const PEOPLE_ID = 'rkc-people'
export const peopleNode = (short: string) => `People of the ${short}`

export type RimNodeKind = 'centre' | 'organisation' | 'project' | 'fundraising' | 'people'
export interface RimNode {
  id: string; kind: RimNodeKind; rim: 0 | 1 | 2; name: string
  /** The chip's second line: a bridge's tie word ("part of", "1 proposal"), the people's "6 active", the container's
   *  "proposed container", an organisation's count of projects, a project's status. Never a person's name. */
  facts: string
  /** A project's status. */
  status?: ProjectStatus
  /** Not yet confirmed (a project by its lead; the joint fundraising while all its proposals are): the members' preview only. */
  unconfirmed: boolean
  /** The proposed container, or a fundraising still only an idea or a draft: under discussion, not agreed. */
  proposed: boolean
}
export type RimLinkKind = OrgLinkKind | 'fundraising' | 'proposed' | 'with' | 'people' | 'carried'
export interface RimLink {
  id: string; from: string; to: string; kind: RimLinkKind
  /** The line's word ("member", "works with", "proposed in", "with"); the panels add what carries it (`through`). Empty
   *  for a line the people carry: its word is whose it is, said while it is lit (`by`). */
  edge: string
  label: string; dashed: boolean
  /** A line the people carry (from the people's node, or the centre's to it): dotted and green. */
  person: boolean
  /** The people's line to a node: the active people who carry it (a membership, a project they bring), by id. */
  by?: string[]
  /** Between two nodes already drawn, so drawn only while one end is pointed at, focused or open. */
  quiet: boolean
}
/** The centre panel's people groups: who joins the syncs, then everyone else the network holds. */
export type PeopleGroup = 'active' | 'connected'
export const groupOf = (p: { active?: boolean }): PeopleGroup => (p.active ? 'active' : 'connected')
/** A person of the centre's panel. */
export interface RimPerson {
  id: string; name: string
  /** Not yet said yes, or withdrew it (the members' preview only: public lists none). */
  unconfirmed: boolean; withdrawn?: boolean
  /** Active (R54); `activeBy: 'work'` when by an item alone. A yes or no only, never a count or a date. */
  active?: boolean; activeBy?: 'work'
  /** Their second line: their roles ("lead · participant"), else what they belong to ("member of Reeds Cooperations"). */
  sub: string
  /** The projects among the nodes they lead, take part in or bring (a project's panel names them). */
  projects: string[]
}
export interface RimModel {
  centre: RimNode; rim1: RimNode[]; rim2: RimNode[]; links: RimLink[]
  /** The centre panel's people, in its order: the active first, then the rest, each group in the people file's order. */
  people: RimPerson[]
  /** Unnamed people of the RKC (public only), and per organisation, project or proposal id. */
  othersInRkc: number; othersOn: Record<string, number>
  /** Where each project's own row (its anchor) is: the node whose panel holds it (the centre's projects: the centre), a
   *  person's panel, or '' for the list under the radial. */
  holder: Record<string, string>
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()
const isOrgId = (id: string) => id.startsWith('organization/')
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`
const listText = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`)
const named = (m: { confirmed: boolean; withdrawn?: boolean }) => m.confirmed && !m.withdrawn
/** A proposal still only an idea or a draft: a proposal, not a fact. */
const stillProposed = (p: PortalProposal) => p.status === 'idea' || p.status === 'drafting'
const uniq = <T,>(xs: T[]) => [...new Set(xs)]
/** The roles that put a person on a project (what lighting them lights). */
const PROJECT_ROLES = new Set(['lead', 'participant', 'brings'])

/** Whether `name` starts with `prefix` as whole words ("Reeds Hearthold Commons sync", not "Reeds Hearthold Commonsfest"). */
const startsWithWords = (name: string, prefix: string) => {
  const [n, p] = [name.trim().toLowerCase(), prefix.trim().toLowerCase()]
  return p !== '' && n.startsWith(p) && (n.length === p.length || /[^\p{L}\p{N}]/u.test(n[p.length]!))
}

/** A name as drawn where a label already says its first words: "portal" for "Reeds Hearthold Commons portal" in the
 *  Reeds Hearthold Commons frame (the board) or on its rim, so three of its components do not all read "Reeds Hearthold
 *  Com…". Undefined when nothing is dropped (the name does not start with the label as whole words, or would be left
 *  empty). */
export function shownIn(name: string, label: string): string | undefined {
  if (!startsWithWords(name, label)) return undefined
  const after = name.trim().slice(label.trim().length)
  if (/^['’]/u.test(after)) return undefined // a possessive ("Reeds Cooperations’s Safe") reads whole
  const rest = after.replace(/^[\s·:,–—-]+/u, '')
  return rest ? rest : undefined
}

/** The people in the order the list and the board draw them: the active first, then the rest, each group in the
 *  people file's order. */
export const peopleInOrder = (people: PortalMember[] = []): PortalMember[] => [...people.filter(x => x.active), ...people.filter(x => !x.active)]
/** A node's or a person's panel's id (every panel is in the HTML, hidden until opened): a link to it opens it. */
export const rimPanelId = (id: string) => `rim-panel-${id.replace(/[^a-z0-9-]/gi, '-')}`

/** What the panels and the model read alike: the centre, what is inside it, what an organisation holds. */
function context(model: PortalModel) {
  const orgs = model.organisations ?? []
  const orgById = new Map(orgs.map(o => [o.id, o]))
  const projects = model.projects ?? []
  const centreOrg = centreOrganisation(model)
  // the settings' centre stands in when the model does not list it (its projects still name it as their home)
  const centreId = centreOrg?.id ?? model.portal?.centre ?? ''
  const homeOf = (p: PortalProject) => homeRefOf(p.home)?.id ?? null
  const inside = (p: PortalProject) => homeOf(p) === centreId || (centreOrg?.projects.includes(p.id) ?? false)
  const projectsOf = (orgId: string) => projects.filter(p => homeOf(p) === orgId || (orgById.get(orgId)?.projects.includes(p.id) ?? false))
  return { orgs, orgById, projects, centreOrg, centreId, homeOf, inside, projectsOf }
}

/** The projects built as part of the centre: those it is home to, and those in its own list. */
export const insideProjects = (model: PortalModel): PortalProject[] => { const c = context(model); return c.projects.filter(c.inside) }
/** The projects an organisation is home to, or lists as its own. */
export const projectsOf = (model: PortalModel, orgId: string): PortalProject[] => context(model).projectsOf(orgId)
/** The named people who belong to an organisation (in the view's order), and how many more the view counts. */
export function membersOf(model: PortalModel, orgId: string): { people: PortalMember[]; others: number } {
  return { people: (model.people ?? []).filter(m => m.memberOf.includes(orgId)), others: model.othersOn?.[orgId] ?? 0 }
}

/** The funds that belong to an organisation, or to a project whose row its panel holds (`holder`). */
export function fundsOf(model: PortalModel, nodeId: string, holder: Record<string, string> = {}) {
  return (model.funds ?? []).filter(f => f.of.id === nodeId || (f.of.id.startsWith('project/') && holder[f.of.id] === nodeId))
}

/** The calls an organisation hosts: by `hostId`, else (a call the builder found no organisation for) by its host's name. */
export function callsOf(model: PortalModel, orgId: string) {
  const name = context(model).orgById.get(orgId)?.name
  return (model.calls ?? []).filter(k => k.hostId === orgId || (!k.hostId && name !== undefined && same(k.host, name)))
}

export interface Held { project: PortalProject; role: 'leads' | 'takes part' }
export interface PersonHoldings { inside: Held[]; outside: { id: string; name: string; items: Held[] }[]; proposing: PortalProposal[] }
/** A person's panel: what they lead or take part in inside the RKC (its home is the RKC, or it is the RKC's own), what
 *  they lead or take part in outside it (grouped by its home, the independent ones last), and the proposals they put
 *  forward or contribute to. Read from their roles, never from a name. */
export function personHoldings(model: PortalModel, personId: string): PersonHoldings {
  const c = context(model)
  const m = (model.people ?? []).find(x => x.id === personId)
  if (!m) return { inside: [], outside: [], proposing: [] }
  const role = (id: string): Held['role'] | null =>
    m.roles.some(r => r.on === id && r.role === 'lead') ? 'leads' : m.roles.some(r => r.on === id && r.role === 'participant') ? 'takes part' : null
  const inside: Held[] = []
  const groups = new Map<string, { id: string; name: string; items: Held[] }>()
  for (const p of c.projects) {
    const r = role(p.id)
    if (!r) continue
    if (c.inside(p)) { inside.push({ project: p, role: r }); continue }
    // a home kept back (LIB5 K3) is a frame of its own, named by no organisation
    const key = c.homeOf(p) ?? ('withheld' in p.home ? 'no-home' : 'independent')
    const g = groups.get(key) ?? { id: key, name: homeWords(p.home) || 'Home not shown', items: [] }
    g.items.push({ project: p, role: r })
    groups.set(key, g)
  }
  const outside = [...groups.values()].sort((a, b) => Number(a.id === 'independent') - Number(b.id === 'independent'))
  const proposing = (model.proposals ?? []).filter(x => m.roles.some(r => r.on === x.id && (r.role === 'proposer' || r.role === 'contributor')))
  return { inside, outside, proposing }
}

/** The rim radial of a portal model (see the module's head). */
export function rimModel(model: PortalModel): RimModel {
  const c = context(model)
  const members = showsUnconfirmed(model)
  const orgLinks = model.orgLinks ?? []
  const proposals = model.proposals ?? []
  const ownCalls = callsOf(model, c.centreId)
  const inside = c.projects.filter(c.inside)
  const byProject = new Map(c.projects.map(p => [p.id, p]))
  // who the view names (public: the named only), the active first
  const people = peopleInOrder(model.people ?? []).filter(m => members || named(m))
  const centre: RimNode = {
    id: c.centreId, kind: 'centre', rim: 0, name: c.centreOrg?.name ?? model.org.name, unconfirmed: false, proposed: false,
    facts: [inside.length ? plural(inside.length, 'project', 'projects') : null, ownCalls.length ? (ownCalls.length === 1 ? 'its call' : plural(ownCalls.length, 'call', 'calls')) : null].filter(Boolean).join(' · '),
  }
  const nodes = new Map<string, RimNode>([[centre.id, centre]])
  const rim1: RimNode[] = []
  const rim2: RimNode[] = []
  const put = (n: RimNode) => {
    if (nodes.has(n.id)) return
    nodes.set(n.id, n)
    ;(n.rim === 1 ? rim1 : rim2).push(n)
  }
  // who carries the rims' people line: the active people the view names (a withdrawn yes is no longer active here)
  const carriers = people.filter(m => m.active && !m.withdrawn)
  const orgNode = (id: string, name: string, rim: 1 | 2, facts?: string, proposed = false): RimNode => {
    const n = c.projectsOf(id).length
    return { id, kind: 'organisation', rim, name: c.orgById.get(id)?.name ?? name, unconfirmed: false, proposed,
      facts: facts ?? (n ? plural(n, 'project', 'projects') : 'no projects on record') }
  }

  // the links: one per pair of nodes, its reasons merged (solid when any reason is)
  const links = new Map<string, RimLink>()
  const keyOf = (a: string, b: string) => [a, b].sort().join('|')
  const link = (from: string, to: string, kind: RimLinkKind, edge: string, dashed: boolean, opts: { through?: string[]; person?: boolean; quiet?: boolean; by?: string[]; label?: string } = {}) => {
    if (from === to) return
    const key = keyOf(from, to)
    const through = (opts.through ?? []).map(id => byProject.get(id)?.name ?? c.orgById.get(id)?.name).filter((x): x is string => x !== undefined)
    const label = opts.label ?? (through.length ? `${edge}, through ${listText(through)}` : edge)
    const had = links.get(key)
    if (had) { had.dashed = had.dashed && dashed; return }
    links.set(key, { id: `${from}>${to}`, from, to, kind, edge, label, dashed, person: opts.person ?? false, quiet: opts.quiet ?? false, ...(opts.by ? { by: opts.by } : {}) })
  }

  // rim 1: the bridges, left to right: the parent, the people, the fundraising, the container proposed for it
  const partOf = c.centreOrg?.partOf?.id ?? orgLinks.find(l => l.from === c.centreId && l.kind === 'part_of')?.to
  if (partOf && c.orgById.has(partOf)) {
    put(orgNode(partOf, '', 1, 'part of'))
    link(centre.id, partOf, 'part_of', 'part of', false)
  }
  if (carriers.length > 0) {
    put({ id: PEOPLE_ID, kind: 'people', rim: 1, name: peopleNode(portalSettings(model).short), unconfirmed: false, proposed: false, facts: `${carriers.length} active` })
    link(centre.id, PEOPLE_ID, 'people', 'its people', false, { person: true })
  }
  const container = model.jointFundraising?.proposedContainer
  const rows = jointRows(model.jointFundraising, c.projects, portalSettings(model).matching)
  if (rows.length > 0 || proposals.length > 0) {
    const unconfirmed = members && proposals.length > 0 && proposals.every(p => !p.confirmed)
    const proposed = proposals.length > 0 && proposals.every(stillProposed)
    put({ id: JOINT_ID, kind: 'fundraising', rim: 1, name: 'Joint fundraising', unconfirmed, proposed,
      facts: proposals.length ? plural(proposals.length, 'proposal', 'proposals') : 'fundraising together' })
    link(centre.id, JOINT_ID, 'fundraising', 'fundraising', unconfirmed || proposed)
    if (container && container.ref.id !== centre.id && container.ref.id !== partOf && c.orgById.has(container.ref.id)) {
      put(orgNode(container.ref.id, container.ref.name, 1, 'proposed container', true))
      link(centre.id, container.ref.id, 'proposed', 'proposed', true)
      link(JOINT_ID, container.ref.id, 'proposed', 'proposed in', true)
    }
  }
  const bridges = new Set(rim1.map(n => n.id))
  const bridgeOrgs = rim1.filter(n => n.kind === 'organisation').map(n => n.id)

  // rim 2: what a record ties to a bridge. The bridge organisations' own links first,
  const reach = (id: string) => {
    if (nodes.has(id)) return id !== centre.id
    if (!isOrgId(id) || !c.orgById.has(id)) return false
    put(orgNode(id, '', 2))
    return true
  }
  const edgeOf = (k: OrgLinkKind) => (k === 'member_of' ? 'member' : ORG_LINK_LABEL[k])
  const orgOnly = orgLinks.filter(l => isOrgId(l.from) && isOrgId(l.to) && l.from !== l.to)
  for (const bridge of bridgeOrgs) {
    for (const l of orgOnly) {
      for (const [a, b] of [[l.from, l.to], [l.to, l.from]] as const) {
        if (a === bridge && b !== centre.id && !bridges.has(b) && reach(b)) link(l.from, l.to, l.kind, edgeOf(l.kind), !l.confirmed, { through: l.through })
      }
    }
  }
  // then what the fundraising is with
  if (nodes.has(JOINT_ID)) {
    for (const row of rows) {
      if (row.kind !== 'project') continue
      const p = row.project
      put({ id: p.id, kind: 'project', rim: 2, name: p.name, status: p.status, unconfirmed: !p.confirmed, proposed: false, facts: p.status })
      link(JOINT_ID, p.id, 'with', 'with', !p.confirmed)
    }
  }
  // then an organisation a record ties to a node already on rim 2 (it comes in by that link)
  for (const l of orgOnly) {
    const [a, b] = [nodes.get(l.from), nodes.get(l.to)]
    if (a?.rim === 2 && !b && reach(l.to)) link(l.from, l.to, l.kind, edgeOf(l.kind), !l.confirmed, { through: l.through })
    else if (b?.rim === 2 && !a && reach(l.from)) link(l.from, l.to, l.kind, edgeOf(l.kind), !l.confirmed, { through: l.through })
  }
  // then what the people carry: each organisation an active person belongs to, each project of rim 2 they bring — one
  // dotted line from the people's node to each, whose it is kept (`by`); an organisation only they reach comes in by it
  if (nodes.has(PEOPLE_ID)) {
    const carried = new Map<string, string[]>()
    for (const m of carriers) {
      const brought = m.roles.filter(r => r.role === 'brings').map(r => r.on)
      for (const id of uniq([...m.memberOf, ...brought])) {
        if (id === centre.id || bridges.has(id)) continue
        if (isOrgId(id) ? !reach(id) : nodes.get(id)?.rim !== 2) continue
        carried.set(id, [...(carried.get(id) ?? []), m.id])
      }
    }
    const nameOf = new Map(carriers.map(m => [m.id, m.name]))
    for (const [id, by] of carried) link(PEOPLE_ID, id, 'carried', '', false, { person: true, by, label: by.map(x => nameOf.get(x)!).join(', ') })
  }
  // every other record between two nodes now drawn: quiet (a bridge's own links are solid at rest)
  for (const l of orgOnly) {
    const [a, b] = [nodes.get(l.from), nodes.get(l.to)]
    if (!a || !b || a.rim === 0 || b.rim === 0 || (a.rim === 1 && b.rim === 1)) continue
    link(l.from, l.to, l.kind, edgeOf(l.kind), !l.confirmed, { through: l.through, quiet: a.rim === 2 && b.rim === 2 })
  }

  // each project's row: a node's own panel, the centre's (what is built as part of it), its home's, its lead's (else a
  // participant's) panel, else the list under the radial
  const holder: Record<string, string> = {}
  const person = (p: PortalProject, role: 'lead' | 'participant') => people.find(m => m.roles.some(r => r.on === p.id && r.role === role))
  for (const p of c.projects) {
    const home = c.homeOf(p)
    holder[p.id] = nodes.has(p.id) ? p.id : c.inside(p) ? centre.id : home && nodes.has(home) ? home : (person(p, 'lead') ?? person(p, 'participant'))?.id ?? ''
  }

  // the centre panel's people
  const list: RimPerson[] = people.map(m => {
    const roles = uniq(m.roles.map(r => r.role))
    const of = m.memberOf.map(id => c.orgById.get(id)?.name).filter((x): x is string => x !== undefined)
    return {
      id: m.id, name: m.name, unconfirmed: !named(m), ...(m.withdrawn ? { withdrawn: true } : {}),
      ...(m.active ? { active: true } : {}), ...(m.activeBy ? { activeBy: m.activeBy } : {}),
      sub: roles.length ? roles.join(' · ') : of.length ? `member of ${listText(of)}` : '',
      projects: uniq(m.roles.filter(r => PROJECT_ROLES.has(r.role)).map(r => r.on).filter(id => nodes.get(id)?.kind === 'project')),
    }
  })
  return { centre, rim1, rim2, links: [...links.values()], people: list, othersInRkc: model.othersInRkc ?? 0, othersOn: model.othersOn ?? {}, holder }
}

/** The ids drawn with an anchor on the page: every project (its own row is in a panel, or in the list under the radial)
 *  and every organisation that is a node (`org-<slug>`). */
export const rimAnchors = (rim: RimModel): Set<string> =>
  new Set([...Object.keys(rim.holder), ...[rim.centre, ...rim.rim1, ...rim.rim2].filter(n => n.kind === 'centre' || n.kind === 'organisation').map(n => n.id)])

/** The centre panel's people eyebrows, one per group it draws: "Active · n" over who joins the syncs, "Also connected"
 *  over the rest; and, apart at its end (ruling R57), the people the view does not name, one count never split by
 *  activity ("and 2 others"). */
export function peopleHeads(rim: RimModel): Partial<Record<PeopleGroup | 'others', string>> {
  const active = rim.people.filter(p => p.active).length
  const out: Partial<Record<PeopleGroup | 'others', string>> = {}
  if (active) out.active = `Active · ${active}`
  if (rim.people.length > active) out.connected = 'Also connected'
  if (rim.othersInRkc) out.others = `and ${rim.othersInRkc === 1 ? '1 other' : `${rim.othersInRkc} others`}`
  return out
}
