/** The portal's model (spec §12): what the portal draws, built from *public* records only (rule 6). The portal is
 *  the org's website: L4c draws it from fixtures at `/portal`; L9 builds the real one from L8's files and renders
 *  `PortalPage` with this model on the server.
 *
 *  Where L9 fills each field from (Interfaces "L8 produces › For L9"; L9 spec §3.1). Every source is public by
 *  construction; L9 still passes the result through `publicOnly(model, publicRecords)`, with the records it read, and
 *  an entry whose record is not among them goes (fail closed):
 *
 *  | `PortalModel` field   | L8 output (or other public source)                                                     |
 *  |---------------------|----------------------------------------------------------------------------------------|
 *  | `org`               | `federation.yaml` `identity` (name, tagline, phrase, since, description; `mark` its seal) |
 *  | `facts`             | `portalFacts(model)`: computed from `treasury` and `pools` below, never written by hand  |
 *  | `map`               | L5's `publicProjection(repo).resources` and its public `edges`; each node's `href` is the |
 *  |                     | anchor of the section that shows it (`#who`, `#fund`, `#treasury`, `#decisions`)        |
 *  | `hats`              | the public `hats-tree` System's read: names, levels, wearer counts; never a wearer      |
 *  | `pools`, `openNote` | `grant-pools.json` (DAOIP-5) and the pools' public reads; the note from a public open  |
 *  |                     | proposal that attaches a pool                                                          |
 *  | `treasury`          | `contracts.json` (live copy: `org-os.threshold`, `org-os.signers`, the chains); a count of |
 *  |                     | signers, never the owners; `readAt` the Safe's public read                             |
 *  | `decisions`         | `proposals.json` and L8's `PublicDecision`; a restricted one titled "A change to a      |
 *  |                     | restricted collection" (rule 8)                                                        |
 *  | `writing`           | published pages (L9 spec §3.6)                                                         |
 *  | `also`              | the public `link` Systems                                                              |
 *  | `daoUri`            | `dao.json` (`identity.daoURI`); absent without one                                     |
 *  | `membersOrigin`     | the Hub's origin, so Members goes to `<origin>/sign-in`; absent on a portal-only site    |
 *
 *  Copy is the org's: `sectionNames` and `leads` rename and rewrite a section; the defaults below are DAO-OS's. */
import type { OrgMark } from '../frame/sections.ts'
import type { MapNodeData } from '../map/HouseNode.tsx'
import type { MapLink } from '../map/layers.ts'
import { portalSettings, type PortalSettings, type PortalViewId } from './settings.ts'
import { FIXTURE_SOURCE, canSee, type VisibilitySource } from '../viewAs/visibility.ts'

/** Every section id; the type is derived from it so a validator can read the list. 'network': the rim radial (its organisations, people and projects in its panels). */
export const PORTAL_SECTION_IDS = ['who', 'fund', 'treasury', 'decisions', 'network', 'funding', 'docs', 'participate', 'writing'] as const
export type PortalSectionId = typeof PORTAL_SECTION_IDS[number]
export type ProjectStatus = 'active' | 'early' | 'paused' | 'ended'
export type ConnectionKind = 'uses' | 'funds' | 'part_of' | 'collaborates_with' | 'hosted_by' // hosted_by = an ended home
export const CONNECTION_LABEL: Readonly<Record<ConnectionKind, string>> = {
  uses: 'uses', funds: 'funds', part_of: 'part of', collaborates_with: 'works with', hosted_by: 'came from',
}
/** What an organisation says of another (iteration 4b): the predicates an organisation subject takes. */
export type OrgLinkKind = 'part_of' | 'member_of' | 'collaborates_with' | 'uses'
export const ORG_LINK_LABEL: Readonly<Record<OrgLinkKind, string>> = {
  part_of: 'part of', member_of: 'member of', collaborates_with: 'works with', uses: 'uses',
}
/** One organisation-to-organisation link, from the canon's relationship records with an `organization/<slug>` subject.
 *  `from` and `to` are organisation ids (`to` is a project id only for `uses` of a project); `through` names what
 *  carries the link (project or organisation ids the view shows), when the record says; `confirmed` is true when the
 *  record is the operator's reviewed, publishable one (always true in public: only those are kept). Never a person. The
 *  RKC's own `part_of` is on its organisation entry (`PortalOrganisation.partOf`), not here. */
export interface PortalOrgLink { from: string; to: string; kind: OrgLinkKind; through?: string[]; confirmed: boolean }
/** A person's role on an entry, from the people file: a project's `lead` or `participant`, or the project they `brings`
 *  to the network (R67: "the project I'm bringing"; the board draws it beside them); an idea's or proposal's `proposer`;
 *  a proposal's `contributor`. */
export type PersonRole = 'lead' | 'participant' | 'proposer' | 'contributor' | 'brings'
/** A person of the people file as the network draws them: `id` is `person-<n>` (numbered in the file's order, never from
 *  the handle); `memberOf` the organisation ids (only ones the view shows); `roles` what they lead, take part in or bring
 *  among the shown projects and proposals. In public only a named person is here, the rest are counted in `othersOn` and `othersInRkc`. */
export interface PortalMember {
  id: string; name: string; confirmed: boolean; withdrawn?: boolean
  memberOf: string[]; roles: { on: string; role: PersonRole }[]
  /** Active (ruling R54: the people file's private, derived `activity.active`). A yes or no only: never a count or a
   *  date. Absent: not active. `activeBy: 'work'` when it is by an item of theirs alone, not by joining the syncs (the
   *  page then says "active in its work", never "joins the syncs"). */
  active?: boolean
  activeBy?: 'work'
}
export interface PortalPerson {
  name: string; role: PersonRole; contact?: string; confirmed: boolean; withdrawn?: boolean
  /** The organisations they are a member of (`organization/<slug>` ids), only ones the view shows; absent when none. */
  memberOf?: string[]
}
/** A reference to another entry; `linked` is false when the target is not shown. */
export interface PortalRef { id: string; name: string; linked: boolean }
export interface PortalProject {
  id: string; slug: string; name: string; line: string
  home: PortalRef | { independent: true; name: string }; cameFrom?: PortalRef; movingTo?: PortalRef
  status: ProjectStatus; lead: PortalPerson | null; contact: string
  participants: PortalPerson[]; othersCount: number
  links: { label: string; href: string }[]; linear: { label: string; href: string }[]
  connections: { kind: ConnectionKind; to: PortalRef; source: string; scope?: string; mechanism?: string }[]
  hatchedFrom?: { title: string; href?: string } // the idea it came from; that idea is then not drawn in Ideas
  weave?: string; lastChecked: string; sources: string[]; confirmed: boolean // sources: http(s) URLs from provenance only
}
/** `partOf`: the organisation it is part of (a working group's network), from its `part_of`. `wayIn`: the join or
 *  participation link the organisation itself publishes (its `way_in`), and only that (ruling R55) — or, with no
 *  `href`, a way in it has explicitly not defined yet (`way_in: { status: not-defined }`: "not defined yet"); `site`:
 *  its site. */
export interface PortalOrganisation { id: string; name: string; line: string; wayIn?: { label: string; href?: string }; site?: string; daoUri?: string; partOf?: PortalRef; projects: string[] }
/** A recurring call: `sources` are the http(s) URLs among its provenance, as a project's. */
export interface PortalCall { id: string; name: string; host: string; hostId?: string; cadence: string; timezone: string; forWhom: string; join: { href: string } | { ask: string }; confirmed: boolean; sources?: string[] }
export type FundKind = 'gardens-pool' | 'safe-multisig' | 'octant-vault' | 'artizen-fund'
export const FUND_KIND_LABEL: Readonly<Record<FundKind, string>> = {
  'gardens-pool': 'Gardens pool', 'safe-multisig': 'Safe multisig', 'octant-vault': 'Octant vault', 'artizen-fund': 'Artizen fund',
}
/** One of the network's own funds (iteration 4e): what kind, on which chain, whose (`of`, an organisation or a project),
 *  where it stands. `address` and `url` only as a source gives them; `signers` a count, never who. `confirmed`: the
 *  operator has reviewed it and it is publishable (a fund needs the review only); public holds only those. */
export interface PortalFund {
  id: string; title: string; kind: FundKind; chain?: string; address?: string; url?: string; of: PortalRef
  status: ProjectStatus; line: string; signers?: number; sources: string[]; confirmed: boolean
}
export interface PortalIdea {
  id: string; title: string; home: PortalRef; stage: 'idea' | 'proposal' | 'project'
  outcome?: 'parked' | 'declined' | 'withdrawn' | 'done' | 'stopped'; homeStatus: string; proposer: PortalPerson | null; confirmed: boolean
}
export interface PortalOpportunity {
  id: string; title: string; funder: string; url: string; closeDate?: string; isOpen?: boolean; mechanism?: string
  grantPoolUri?: string; fits: PortalRef[]; weave?: string
  /** What the record says is not yet confirmed about the call itself ("As heard at the 5 Nov sync; not yet seen at
   *  source"): drawn under its title and in its record, so an unseen call never reads as a seen one. */
  caveat?: string
}
export type DocumentKind = 'doc' | 'repo' | 'board' | 'dataset' | 'notes' | 'site'
/** A document, board, dataset or repository the work lives in. `access: 'group'` is the group's own: never public. */
export interface PortalDocument { id: string; title: string; kind: DocumentKind; url: string; access: 'open' | 'group'; of?: PortalRef; line?: string }
export type ProposalStatus = 'idea' | 'drafting' | 'submitted' | 'funded' | 'declined' | 'closed'
/** A joint application in preparation: the call it is `opportunity` for, the projects it is centred on, its partners,
 *  and its people from the people file. `othersCount` counts the contributors who are not named (in public, those who
 *  have not said yes). */
export interface PortalProposal {
  id: string; title: string; line: string; status: ProposalStatus; opportunity: PortalRef; centredOn: PortalRef[]; partners: PortalRef[]
  proposer: PortalPerson | null; contributors: PortalPerson[]; othersCount?: number; confirmed: boolean
  /** Its page in Weave, when it has one. */
  weave?: string
}

export interface PortalModel {
  /** The org: its mark and name, the tagline the hero's H1 is (with `phrase`, a part of it, in moss italic), the
   *  year it began, a sentence about it; `kind` leads the eyebrow ("A growers’ cooperative · since 2024"). */
  org: OrgMark & { tagline: string; phrase: string; since: string; description: string; kind?: string }
  /** The hero's facts, figure over label: `portalFacts(model)`. `publicOnly` computes them again from what it keeps. */
  facts: { figure: string; label: string }[]
  /** The DAO map (§8), read at `readAt`: public nodes, each a link to the section that shows it. A network draws its
   *  rim radial instead, and its build leaves this empty. */
  map: { items: MapNodeData[]; links: MapLink[]; readAt: string }
  /** The hats, flat in the tree's order: name, level (indent), one line ("8 wear it · elected by vote"), and `open`
   *  for a hat nobody wears. Never a wearer. `id` names the record it was read from, for `publicOnly`. */
  hats: { name: string; level: number; line: string; open: boolean; id?: string }[]
  /** Grant pools: `chain` CAIP-2, `balance` the exact decimal (drawn rounded), `unit` the token's symbol. */
  pools: { name: string; chain: string; balance: string; unit: string; purpose: string; address: string; id?: string }[]
  /** One sentence about an open decision touching the pools, and that decision's id. */
  openNote?: { text: string; id: string }
  /** The Safe: any `threshold` of `signers` (a count) move funds; the same `address` on `chains` (CAIP-2). */
  treasury?: { threshold: number; signers: number; address: string; chains: string[]; readAt: string }
  /** The decisions ledger: `route` is who decided and how ("Council · route T3"), `date` ISO. */
  decisions: { id: string; title: string; route: string; date: string; state: 'open' | 'executed' | 'decided' }[]
  writing: { title: string; date: string; href: string; id?: string }[]
  also: { name: string; href: string }[]
  daoUri?: string
  /** The Hub's origin ("" for the same one): Members links to `<origin>/sign-in`. Absent, there is no Members button. */
  membersOrigin?: string | null
  /** The org's names for its sections, over the defaults (§12: "section names may be renamed per org"). */
  sectionNames?: Partial<Record<PortalSectionId, string>>
  /** The org's leads for its sections, over the ones `portalLead` writes from the records. */
  leads?: Partial<Record<PortalSectionId, string>>
  /** 'members' is the members' preview (unconfirmed entries shown, labelled); 'public' is what `confirmedOnly` leaves. */
  view?: 'public' | 'members'
  projects?: PortalProject[]
  /** The portal config's settings, when the model was built from one; the page reads them through `portalSettings`. */
  portal?: PortalSettings
  /** The homes and the organisations projects connect to: drawn as the rim radial's nodes, not as a section. */
  organisations?: PortalOrganisation[]
  calls?: PortalCall[]
  ideas?: PortalIdea[]
  funding?: PortalOpportunity[]
  /** The documents, boards and repositories the work lives in: the Docs & artifacts section. A model that carries them
   *  draws no Writing (Docs & artifacts replaces it). */
  documents?: PortalDocument[]
  /** The joint applications in preparation, each under its call in Funding and in the board's joint-fundraising frame. */
  proposals?: PortalProposal[]
  /** The network's own funds: Funding opens with them, and the panel of what each belongs to lists it. */
  funds?: PortalFund[]
  /** The joint-fundraising frame: the container proposed for fundraising together, drawn as proposed and under
   *  discussion, never as agreed. */
  jointFundraising?: { proposedContainer?: { ref: PortalRef; note: string }; for?: PortalRef }
  /** Organisation-to-organisation links (iteration 4b); in public, only confirmed ones whose ends are both shown. */
  orgLinks?: PortalOrgLink[]
  /** Everyone in the people file who leads or takes part in something shown, or belongs to an organisation shown. In
   *  public, only the named; the unnamed are counted where they belong ("and n others"), as `othersCount` does on a project:
   *  `othersOn`, by project id, proposal id and organisation id, holds the unnamed people with a role on that project or
   *  proposal or a membership of that organisation (only keys with at least one); `othersInRkc` the unnamed people rim 1
   *  would hold: since iteration 4e every person with something shown is on rim 1 (active, or also connected), so it
   *  counts them all, one count, never split by activity. Both are set by `confirmedOnly` (public only). */
  people?: PortalMember[]
  othersOn?: Record<string, number>
  othersInRkc?: number
}

/** DAO-OS's section names, in the portal's order. */
export const DEFAULT_SECTION_NAMES: Readonly<Record<PortalSectionId, string>> = {
  who: 'Who holds what', fund: 'What we fund', treasury: 'Treasury', decisions: 'Decisions',
  network: 'Network', funding: 'Funding', docs: 'Docs & artifacts', participate: 'Ways to participate', writing: 'Writing',
}
/** Where the nav says a section in other words than its name (the org's own name for it, when it gave one, is said in
 *  both). */
const NAV_NAMES: Partial<Readonly<Record<PortalSectionId, string>>> = { participate: 'Participate' }
/** The network's sections follow the DAO's; Writing, a DAO's last, is drawn only by a model without documents. Ways to
 *  participate is last (the meeting calls and each organisation's way in); ideas are not drawn. */
const ORDER: readonly PortalSectionId[] = [
  'who', 'fund', 'treasury', 'decisions', 'network', 'funding', 'docs', 'writing', 'participate',
]

/** The organisations Ways to participate lists: each the model holds with a way in of its own (`wayIn`, the join or
 *  participation link it publishes; never its site, ruling R55), in its order. */
export const waysIn = (model: PortalModel): PortalOrganisation[] => (model.organisations ?? []).filter(o => o.wayIn !== undefined)

/** How long a closed call stays on the page: it closed within this many days of `now`, else it goes. */
export const CLOSED_STAYS_DAYS = 30
const DAY = 86_400_000
const dayOf = (d: Date) => Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())
/** A funding call's state against `now`: a closed call (`isOpen: false`) with a date is 'just-closed' while it closed
 *  within the last 30 calendar days, and 'dropped' after; a call that is open, has no countable date, or whose close date
 *  is still ahead is 'kept' (shown as the record says it). */
export function callState(f: { isOpen?: boolean; closeDate?: string }, now: Date): 'kept' | 'just-closed' | 'dropped' {
  if (f.isOpen !== false || !f.closeDate) return 'kept'
  const closed = new Date(f.closeDate)
  if (Number.isNaN(closed.getTime())) return 'kept'
  const age = (dayOf(now) - dayOf(closed)) / DAY
  return age < 0 ? 'kept' : age <= CLOSED_STAYS_DAYS ? 'just-closed' : 'dropped'
}

/** The joint-fundraising rows Funding opens with: the proposed container, then the matching layer (the projects the
 *  portal's settings name in `matching`, by slug, in that order, as the model holds them: the RKC's `funding-commons` and
 *  `weave`). */
export function jointRows(joint: PortalModel['jointFundraising'], projects: PortalProject[] = [], matching: readonly string[] = []):
  ({ kind: 'container'; container: NonNullable<NonNullable<PortalModel['jointFundraising']>['proposedContainer']> } | { kind: 'project'; project: PortalProject })[] {
  const container = joint?.proposedContainer
  return [
    ...(container ? [{ kind: 'container' as const, container }] : []),
    ...matching.flatMap(slug => projects.filter(p => p.slug === slug)).map(project => ({ kind: 'project' as const, project })),
  ]
}

/** Is there public content for a section? A section without any is absent. */
function present(model: PortalModel, id: PortalSectionId, now: Date): boolean {
  switch (id) {
    case 'who': return model.hats.length > 0
    case 'fund': return model.pools.length > 0
    case 'treasury': return model.treasury !== undefined
    case 'decisions': return model.decisions.length > 0
    case 'network': return (model.projects?.length ?? 0) > 0
    case 'funding': return (model.funding ?? []).some(f => callState(f, now) !== 'dropped') || (model.proposals?.length ?? 0) > 0
      || jointRows(model.jointFundraising, model.projects, portalSettings(model).matching).length > 0 || (model.funds?.length ?? 0) > 0
    case 'docs': return (model.documents?.length ?? 0) > 0
    case 'writing': return model.writing.length > 0 && model.documents === undefined
    case 'participate': return (model.calls?.length ?? 0) > 0 || waysIn(model).length > 0
  }
}

/** The network's sections, the portal's views that are numbered sections (the board is the unnumbered plate). */
const NETWORK_SECTIONS: readonly PortalSectionId[] = ['network', 'funding', 'docs', 'participate']
const isNetworkSection = (v: PortalViewId): v is PortalViewId & PortalSectionId => (NETWORK_SECTIONS as readonly string[]).includes(v)

/** `ORDER` as the portal's settings arrange it: the network's sections only those in its `views`, in their order, each in
 *  the next of the places `ORDER` gives the four (a place left over is dropped); the DAO's sections and Writing keep
 *  theirs. A model without settings has every view, in `ORDER`'s order. */
function orderOf(model: PortalModel): PortalSectionId[] {
  const views = portalSettings(model).views.filter(isNetworkSection)
  let next = 0
  return ORDER.flatMap(id => (!NETWORK_SECTIONS.includes(id) ? [id] : next < views.length ? [views[next++]!] : []))
}

/** The sections the portal draws, in order (`orderOf`: the settings' views), each only if it has public content,
 *  numbered 01, 02… without gaps; named by the org where it renamed them, else by DAO-OS's defaults. `nav` is the nav's
 *  word for it ("Participate"). */
export function portalSections(model: PortalModel, now: Date = new Date()): { no: string; id: PortalSectionId; name: string; nav: string }[] {
  return orderOf(model).filter(id => present(model, id, now)).map((id, i) => {
    const own = model.sectionNames?.[id]?.trim()
    const name = own || DEFAULT_SECTION_NAMES[id]
    return { no: String(i + 1).padStart(2, '0'), id, name, nav: own || NAV_NAMES[id] || name }
  })
}

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many)

/** The hero's facts (§12.2), each computed from the model: who moves funds (the treasury's threshold of its signers),
 *  how many chains the one treasury is on, how many grant pools are public. A fact whose source is absent is left
 *  out; none is ever "0". */
export function portalFacts(model: PortalModel): { figure: string; label: string }[] {
  const out: { figure: string; label: string }[] = []
  const t = model.treasury
  if (t && t.signers > 0 && t.threshold > 0) out.push({ figure: `${t.threshold} of ${t.signers}`, label: 'signers move funds' })
  if (t && t.chains.length > 0) out.push({ figure: String(t.chains.length), label: `${plural(t.chains.length, 'chain', 'chains')}, one treasury` })
  if (model.pools.length > 0) out.push({ figure: String(model.pools.length), label: plural(model.pools.length, 'grant pool', 'grant pools') })
  return out
}

const COUNT_WORDS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten']
const countWord = (n: number) => COUNT_WORDS[n] ?? String(n)

/** A section's lead, in Fraunces under its name: the org's own when it wrote one, else a sentence written from the
 *  records, true of what the section shows and nothing more. */
export function portalLead(model: PortalModel, id: PortalSectionId): string {
  const own = model.leads?.[id]?.trim()
  if (own) return own
  switch (id) {
    case 'who': return 'Roles are hats in one tree. Whoever wears a hat holds its role; the list names the hats, never the people who wear them.'
    case 'fund': {
      const n = model.pools.length
      return `${countWord(n)} grant ${plural(n, 'pool', 'pools')}, each with what it funds and the address its funds are held at.`
    }
    case 'treasury': {
      const t = model.treasury!
      const where = t.chains.length > 1 ? 'One Safe, the same address on every chain the DAO uses.' : 'One Safe holds the DAO’s funds.'
      return t.threshold > 1 ? `${where} No single person can move its funds.` : where
    }
    case 'decisions': return 'Every decision is recorded with its route and outcome, and published with the rest of the DAO’s records.'
    case 'network': return 'Start at the commons we build together, then go out: its people and direct links, then the networks they belong to. Open any one for its records.'
    case 'funding': return model.funds?.length
      ? 'Our own funds first; then how we fundraise together: the shared container under discussion, the proposals being prepared, and the calls they answer.'
      : 'How we fundraise together: the shared container under discussion, the proposals being prepared, and the calls they answer.'
    case 'docs': return 'The documents, boards and repositories the work lives in.'
    case 'participate': return 'Where to show up and how to join: the calls, and the doors each group keeps open.'
    case 'writing': return model.projects ? 'What the commons has already published, newest first.' : 'What the DAO has published, newest first.'
  }
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** A portal date, "28 Sep 2026" (C-28, with its year: the portal is read long after); the text as given when it is not
 *  a date. Read as a calendar day, the same on the server and in any time zone. */
export function portalDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso)
  if (!m) return iso
  const month = MONTHS[Number(m[2]) - 1]
  return month ? `${Number(m[3])} ${month} ${m[1]}` : iso
}

const PUBLIC = { as: 'public' } as const

const isObject = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object'

/** May the public see it? The one reader decides (`source.visibilityOf`, CC-14): `facts.visibility` for the fixtures;
 *  L5's source reads the item's own `visibility` first. Unknown is members (L4-R7), so unknown is not public. */
const isPublic = (thing: unknown, source: VisibilitySource) => canSee(PUBLIC, source.visibilityOf(thing), source)

/** A map node's item laid over its record: whatever mark the item carries (its own `visibility`, its `facts`') takes
 *  the record's place; an item with no mark leaves the record's. Read through the same source, this is the node's
 *  own say; the record's is the other. */
function overlay(record: unknown, item: unknown): unknown {
  if (!isObject(record) || !isObject(item)) return record
  const facts = isObject(record.facts) || isObject(item.facts) ? { ...(isObject(record.facts) ? record.facts : {}), ...(isObject(item.facts) ? item.facts : {}) } : undefined
  return { ...record, ...item, ...(facts ? { facts } : {}) }
}

/** Drops everything not public (rule 6) from a portal model. It fails closed: `raw` are the records the model was read
 *  from, and an entry that names a record (its `id`; a map node by its item's id; the open-decisions note by its
 *  decision's) is kept only when `raw` holds that record and the record is public. An id that `raw` does not hold is
 *  unknown visibility, so the entry goes. A map node is judged twice, by its record and by any mark it carries
 *  itself, and the stricter wins: it stays only when both say public. Entries with no `id` are not records — hats and
 *  signer counts read from the chain, a published page listed without one — and are kept as given. Then the map loses
 *  every link that touches a dropped node, the note goes with its decision, and the facts are computed again from
 *  what is left, so no count says that something was dropped. L9 passes the public records it built the model from. */
export function publicOnly(model: PortalModel, raw: unknown[], source: VisibilitySource = FIXTURE_SOURCE): PortalModel {
  const records = new Map<string, unknown>()
  for (const r of raw) if (isObject(r) && typeof r.id === 'string') records.set(r.id, r)
  const keeps = (id: string | undefined): boolean => {
    if (id === undefined) return true // not a record
    return records.has(id) && isPublic(records.get(id), source)
  }
  const keepsNode = (d: MapNodeData): boolean => keeps(d.item.id) && isPublic(overlay(records.get(d.item.id), d.item), source)

  const items = model.map.items.filter(keepsNode)
  const shown = new Set(items.map(d => d.item.id))
  const decisions = model.decisions.filter(d => keeps(d.id))
  const kept = new Set(decisions.map(d => d.id))
  const known = new Set(model.decisions.map(d => d.id))
  const note = model.openNote
  const noteKept = note !== undefined && keeps(note.id) && (!known.has(note.id) || kept.has(note.id))

  const out: PortalModel = {
    ...model,
    map: { ...model.map, items, links: model.map.links.filter(k => shown.has(k.from) && shown.has(k.to)) },
    hats: model.hats.filter(h => keeps(h.id)),
    pools: model.pools.filter(p => keeps(p.id)),
    decisions,
    writing: model.writing.filter(w => keeps(w.id)),
  }
  if (!noteKept) delete out.openNote
  out.facts = portalFacts(out)
  return confirmedOnly(out) // fails closed for the sections that carry their own `confirmed`
}

const named = (p: PortalPerson) => p.confirmed && !p.withdrawn

/** The public view of the project sections: only what its subject has confirmed. Drops projects, calls, ideas and
 *  proposals that are not confirmed, and every document that is the group's own (`access: 'group'`); in what it keeps,
 *  unconfirmed or withdrawn people leave `participants` (a proposal's `contributors`) and are counted in `othersCount`,
 *  and an unconfirmed `proposer` is null (so is an unconfirmed lead). A reference to a dropped project is removed
 *  (organisation `projects`, `connections`, `fits`, `cameFrom`/`movingTo`, a proposal's `centredOn`, a document's `of`),
 *  as is `hatchedFrom` of a dropped idea. The organisations are narrowed to those something kept refers to
 *  (`referredOrganisations`), as the server's build lists them. Sets `view: 'public'`. A model without these sections
 *  passes through unchanged but for `view`. */
export function confirmedOnly(model: PortalModel): PortalModel {
  const out: PortalModel = { ...model, view: 'public' }
  const dropped = new Set<string>()
  const droppedSlugs = new Set<string>()
  if (model.projects) {
    for (const p of model.projects) if (!p.confirmed) { dropped.add(p.id); droppedSlugs.add(p.slug) }
    const unlinkHome = (h: PortalProject['home']): PortalProject['home'] => ('independent' in h || !dropped.has(h.id) ? h : { ...h, linked: false })
    out.projects = model.projects.filter(p => p.confirmed).map(p => {
      const hidden = p.participants.filter(x => !named(x)).length
      const { cameFrom, movingTo } = p
      const next: PortalProject = {
        ...p,
        home: unlinkHome(p.home),
        lead: p.lead && named(p.lead) ? p.lead : null,
        participants: p.participants.filter(named),
        othersCount: p.othersCount + hidden,
        connections: p.connections.filter(c => !dropped.has(c.to.id)),
      }
      if (cameFrom && !dropped.has(cameFrom.id)) next.cameFrom = cameFrom
      else delete next.cameFrom
      if (movingTo && !dropped.has(movingTo.id)) next.movingTo = movingTo
      else delete next.movingTo
      return next
    })
  }
  const droppedIdeaTitles = new Set((model.ideas ?? []).filter(i => !i.confirmed).map(i => i.title))
  if (out.projects) out.projects = out.projects.map(p => {
    if (!p.hatchedFrom || !droppedIdeaTitles.has(p.hatchedFrom.title)) return p
    const { hatchedFrom: _, ...rest } = p
    return rest
  })
  if (model.organisations) out.organisations = model.organisations.map(o => ({ ...o, projects: o.projects.filter(id => !dropped.has(id)) }))
  // What is shown, after the drops above. Fail closed: an end that is not known to be shown is not shown, so a model with
  // no `organisations`, or a project not among the kept projects, shows nothing of that kind.
  const shownOrgs = new Set((out.organisations ?? []).map(o => o.id))
  const shownProjects = new Set((out.projects ?? []).map(p => p.id))
  const shownProposals = new Set((model.proposals ?? []).filter(p => p.confirmed).map(p => p.id))
  const shownEnd = (id: string) => (id.startsWith('project/') ? shownProjects.has(id) : id.startsWith('organization/') && shownOrgs.has(id))
  const shownRole = (id: string) => shownProjects.has(id) || shownProposals.has(id)
  // Organisation links: only the confirmed ones, with both ends shown; `through` loses whatever is not shown, and goes
  // when nothing is left.
  if (model.orgLinks) {
    out.orgLinks = model.orgLinks.filter(l => l.confirmed && shownEnd(l.from) && shownEnd(l.to)).map(l => {
      const { through, ...rest } = l
      const kept = (through ?? []).filter(shownEnd)
      return kept.length ? { ...rest, through: kept } : rest
    })
  }
  // People: named only with their own yes, and only with something shown (a role on a shown project or proposal, a
  // membership of a shown organisation). The unnamed are counted, by what they belong to, when they have something shown.
  let unnamed: { memberOf: string[]; roles: { on: string }[] }[] = []
  if (model.people) {
    const trimmed = model.people.map(p => ({ p, memberOf: p.memberOf.filter(id => shownOrgs.has(id)), roles: p.roles.filter(r => shownRole(r.on)) }))
      .filter(x => x.memberOf.length > 0 || x.roles.length > 0)
    out.people = trimmed.filter(x => x.p.confirmed && !x.p.withdrawn).map(x => ({ ...x.p, memberOf: x.memberOf, roles: x.roles }))
    const othersOn: Record<string, number> = {}
    unnamed = trimmed.filter(y => !(y.p.confirmed && !y.p.withdrawn))
    for (const x of unnamed) {
      const keys = new Set([...x.memberOf, ...x.roles.map(r => r.on)])
      for (const k of keys) othersOn[k] = (othersOn[k] ?? 0) + 1
    }
    out.othersOn = othersOn
  }
  if (model.calls) out.calls = model.calls.filter(c => c.confirmed)
  if (model.ideas) {
    out.ideas = model.ideas.filter(i => i.confirmed).map(i => ({
      ...i,
      home: dropped.has(i.home.id) ? { ...i.home, linked: false } : i.home,
      proposer: i.proposer && named(i.proposer) ? i.proposer : null,
    }))
  }
  if (model.funding) {
    out.funding = model.funding.map(f => ({ ...f, fits: f.fits.filter(r => !dropped.has(r.id)) }))
  }
  if (model.proposals) {
    out.proposals = model.proposals.filter(p => p.confirmed).map(p => ({
      ...p,
      centredOn: p.centredOn.filter(r => !dropped.has(r.id)),
      proposer: p.proposer && named(p.proposer) ? p.proposer : null,
      contributors: p.contributors.filter(named),
      othersCount: (p.othersCount ?? 0) + p.contributors.filter(x => !named(x)).length,
    }))
  }
  // funds: only the reviewed and publishable, and only of what is shown (fail closed: an owner the model does not show,
  // or does not hold at all, takes its fund with it)
  if (model.funds) out.funds = model.funds.filter(f => f.confirmed && shownEnd(f.of.id))
  if (model.documents) {
    out.documents = model.documents.filter(d => d.access === 'open').map(d => {
      if (!d.of || !dropped.has(d.of.id)) return d
      const { of: _, ...rest } = d
      return rest
    })
  }
  if (out.projects && model.map) {
    const gone = new Set([...droppedSlugs].map(s => `project/${s}`))
    const items = model.map.items.filter(d => !gone.has(d.item.id))
    const shown = new Set(items.map(d => d.item.id))
    out.map = { ...model.map, items, links: model.map.links.filter(k => shown.has(k.from) && shown.has(k.to)) }
  }
  // Only the organisations something shown refers to are listed, and a count is kept only where the page draws what it
  // counts: the rest would name, by being listed, the unconfirmed entries that brought them here (final review 2, I2)
  if (out.organisations) out.organisations = referredOrganisations(out)
  const listed = new Set((out.organisations ?? []).map(o => o.id))
  // an allow-list: a project's or proposal's count, and an organisation's only when it is listed
  if (out.othersOn) out.othersOn = Object.fromEntries(Object.entries(out.othersOn).filter(([id]) => id.startsWith('project/') || id.startsWith('proposal/') || listed.has(id)))
  // rim 1 holds everyone with something the page shows (iteration 4e): the unnamed are one count there, of those with a
  // role on a shown entry or a membership of a listed organisation (so both public paths count the same people)
  if (model.people) out.othersInRkc = unnamed.filter(x => x.roles.length > 0 || x.memberOf.some(id => listed.has(id))).length
  return out
}

/** The public view's organisations (one rule for the server's build and `confirmedOnly`): only those something shown
 *  refers to — a project's home, where it came from or is moving to, a connection's end, a call's host, an idea's home,
 *  a document's `of`, a proposal's partner, a fund's owner, the proposed container and what it is for, an organisation link's ends and
 *  carriers, a named person's organisations — and the portal's own (its name is the org's), and what any kept
 *  organisation is part of. Run on a model already narrowed to what is shown. */
export function referredOrganisations(model: PortalModel): PortalOrganisation[] {
  const all = model.organisations ?? []
  const keep = new Set<string>(all.filter(o => o.name.trim().toLowerCase() === model.org.name.trim().toLowerCase()).map(o => o.id))
  const add = (ref: PortalRef | { independent: true; name: string } | undefined | null) => { if (ref && 'id' in ref) addId(ref.id) }
  const addId = (id: string | undefined) => { if (id?.startsWith('organization/')) keep.add(id) }
  for (const p of model.projects ?? []) {
    add(p.home); add(p.cameFrom); add(p.movingTo)
    for (const c of p.connections) add(c.to)
    for (const x of [p.lead, ...p.participants]) x?.memberOf?.forEach(addId)
  }
  for (const c of model.calls ?? []) addId(c.hostId)
  for (const i of model.ideas ?? []) add(i.home)
  for (const d of model.documents ?? []) add(d.of)
  for (const p of model.proposals ?? []) p.partners.forEach(add)
  for (const f of model.funds ?? []) add(f.of)
  add(model.jointFundraising?.proposedContainer?.ref)
  add(model.jointFundraising?.for)
  for (const l of model.orgLinks ?? []) { addId(l.from); addId(l.to); (l.through ?? []).forEach(addId) }
  for (const p of model.people ?? []) p.memberOf.forEach(addId)
  // what a kept organisation is part of, and what that is part of
  for (let grew = true; grew;) {
    grew = false
    for (const o of all) if (keep.has(o.id) && o.partOf && !keep.has(o.partOf.id)) { keep.add(o.partOf.id); grew = true }
  }
  return all.filter(o => keep.has(o.id))
}
