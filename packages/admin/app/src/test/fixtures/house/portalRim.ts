import { confirmedOnly, type PortalMember, type PortalModel, type PortalPerson, type PortalProject, type PortalRef } from '../../../portal/portal.ts'
import { PORTAL_PUBLIC } from './portal.ts'
import { RKC_SETTINGS } from './portalNetwork.ts'

/** The rim radial's fixture: an invented network. Its organisations, people, projects, ties, funds and calls are made up,
 *  for the drawing to have something of each kind to draw. Which organisation holds which project, and the ties
 *  between them, were drawn after a network once real. One person has said yes (Nia); `PORTAL_RIM_PUBLIC` is what
 *  `confirmedOnly` leaves of it. Six people are active (Nia, Ada, Dev, Max, Rae, Kai); Teo, Lee and Hana are also connected. */
const ref = (slug: string, name: string): PortalRef => ({ id: `organization/${slug}`, name, linked: true })
const RC = ref('reeds-cooperations', 'Reeds Cooperations')
const RHC = ref('reeds-hearthold-commons', 'Reeds Hearthold Commons')
const COMMONS = ref('reeds-commons', 'Reeds Commons')
const REFI = ref('reach-guild', 'Reach Guild')
const GROVE = ref('grove', 'Grove Network')
const MEADOW = ref('meadow-lab', 'Meadow Lab')
const BLACKTHORN = ref('blackthorn', 'Blackthorn Works')
const BROOK = ref('brook-cooperative', 'Brook Cooperative')
const SUMMERFIELD = ref('summerfield', 'Summerfield Guild')
const GABLE = ref('gable-tools', 'Gable Tools')
const RIDGE = ref('ridge-orchards', 'Ridge Orchards')
const INDEPENDENT = { independent: true as const, name: 'Independent' }

const NIA = { name: 'Nia', confirmed: true }
const ADA = { name: 'Ada', confirmed: false }
const TEO = { name: 'Teo', confirmed: false }
const DEV = { name: 'Dev', confirmed: false }
const MAX = { name: 'Max', confirmed: false }
const RAE = { name: 'Rae', confirmed: false }
const KAI = { name: 'Kai', confirmed: false }
const HANA = { name: 'Hana', confirmed: false }
const as = (p: { name: string; confirmed: boolean }, role: PortalPerson['role']): PortalPerson => ({ ...p, role })

const project = (slug: string, name: string, home: PortalProject['home'], over: Partial<PortalProject> = {}): PortalProject => ({
  id: `project/${slug}`, slug, name, line: `${name}, in one line.`, home, status: 'active', lead: null, contact: '',
  participants: [], othersCount: 0, links: [], linear: [], connections: [], lastChecked: '2026-11-06', sources: [], confirmed: false, ...over,
})
const p = (slug: string, name: string) => ({ id: `project/${slug}`, name, linked: true })

export const RIM_PROJECTS: PortalProject[] = [
  project('reach-guild-knowledge-shelf', 'Reach Guild Knowledge Shelf', REFI, { lead: as(NIA, 'lead'), confirmed: true,
    connections: [{ kind: 'uses', to: p('orb-kit', 'orb-kit'), source: '' }, { kind: 'uses', to: p('kof', 'KOF'), source: '' }] }),
  project('reach-guild-members-desk', 'Reach Guild members desk', REFI, { lead: as(TEO, 'lead'), confirmed: true }),
  project('orb-kit', 'orb-kit', RC, { lead: as(NIA, 'lead'), confirmed: true }),
  project('coin-jar', 'coin-jar', INDEPENDENT, { lead: as(NIA, 'lead'), confirmed: true, status: 'early' }),
  project('grainfold', 'GrainFold', REFI, { lead: as(TEO, 'lead'), participants: [as(NIA, 'participant')], cameFrom: RIDGE,
    connections: [{ kind: 'hosted_by', to: RIDGE, source: '', scope: 'ended:2026-11' }] }),
  project('furrow-commons', 'Furrow Commons', COMMONS, { lead: as(ADA, 'lead'), connections: [{ kind: 'uses', to: p('willow', 'Willow'), source: '' }] }),
  project('willow', 'Willow', INDEPENDENT, { lead: as(ADA, 'lead'), status: 'early' }),
  project('kof', 'KOF (a shared card catalogue)', MEADOW, { connections: [{ kind: 'collaborates_with', to: BLACKTHORN, source: '' }] }),
  project('reeds-kof', 'Reeds KOF', GABLE, { connections: [{ kind: 'uses', to: p('kof', 'KOF'), source: '' }] }),
  project('polygonum', 'Polygonum', INDEPENDENT, { lead: as(DEV, 'lead') }),
  project('collier-standard', 'Collier standard', INDEPENDENT, { lead: as(DEV, 'lead') }),
  project('summerfield-kiln', 'Summerfield kiln', SUMMERFIELD, { participants: [as(RAE, 'participant')] }),
  project('brook-mutual-fund', 'Brook mutual fund', BROOK),
  project('reach-guild-kof-node', 'Reach Guild KOF node', REFI, { lead: as(TEO, 'lead'), confirmed: true,
    connections: [{ kind: 'part_of', to: p('reach-guild-knowledge-shelf', 'Reach Guild Knowledge Shelf'), source: '' }] }),
  // the centre's projects relate to each other (rim 1's links): the library is part of the kit, the portal uses
  // both, the garden uses the topic space, the pipeline the ontology
  project('orb-kit-lib', 'orb-kit-lib', RHC, { lead: as(NIA, 'lead'), confirmed: true, connections: [{ kind: 'part_of', to: p('orb-kit', 'orb-kit'), source: '' }] }),
  project('rhc-portal', 'Reeds Hearthold Commons portal', RHC, { lead: as(NIA, 'lead'), confirmed: true, status: 'early',
    connections: [{ kind: 'uses', to: p('orb-kit', 'orb-kit'), source: '' }, { kind: 'uses', to: p('orb-kit-lib', 'orb-kit-lib'), source: '' }] }),
  project('kb-topic-booth', 'Hearthold Commons topic booth (Lea)', RHC, { lead: as(RAE, 'lead'), participants: [as(KAI, 'participant')] }),
  project('reeds-hearthold-garden', 'Reeds Hearthold Garden (Lea)', RHC, { lead: as(RAE, 'lead'), participants: [as(ADA, 'participant')],
    connections: [{ kind: 'uses', to: p('kb-topic-booth', 'Hearthold Commons topic booth (Lea)'), source: '' }] }),
  project('toolkit-field-book', 'Reeds Hearthold Commons Toolkit field book', RHC, { lead: as(ADA, 'lead') }),
  project('v1-commons-conveyor', 'V1 · Commons Conveyor: Desk to Shelves', RHC, { lead: as(ADA, 'lead'),
    connections: [{ kind: 'uses', to: p('ontology-first', 'Ontology first sketch'), source: '' }] }),
  project('ontology-first', 'Ontology first sketch', RHC, { lead: as(MAX, 'lead') }),
  project('dovetail-frame-press', 'Dovetail frame press', INDEPENDENT, { lead: as(DEV, 'lead'),
    connections: [{ kind: 'collaborates_with', to: RHC, source: '' }] }),
  project('toolkit-writing-bench', 'Toolkit writing bench', RHC, { lead: as(HANA, 'lead'), status: 'paused' }),
]

const homed = (org: PortalRef) => RIM_PROJECTS.filter(x => !('independent' in x.home) && x.home.id === org.id).map(x => x.id)
const org = (r: PortalRef, line: string, extra: Partial<NonNullable<PortalModel['organisations']>[number]> = {}) =>
  ({ id: r.id, name: r.name, line, projects: homed(r), site: `https://${r.id.slice(13)}.example.org`, ...extra })

const people: PortalMember[] = [
  { id: 'person-1', name: 'Nia', confirmed: true, active: true, memberOf: [REFI.id, BROOK.id], roles: [
    ...['reach-guild-knowledge-shelf', 'orb-kit', 'coin-jar'].map(s => ({ on: `project/${s}`, role: 'lead' as const })),
    { on: 'project/grainfold', role: 'participant' },
    ...['orb-kit-lib', 'rhc-portal'].map(s => ({ on: `project/${s}`, role: 'lead' as const })),
    { on: 'project/orb-kit', role: 'brings' }, // the project this person brings to the network
  ] },
  { id: 'person-2', name: 'Ada', confirmed: false, active: true, memberOf: [GROVE.id, COMMONS.id], roles: [
    { on: 'project/furrow-commons', role: 'lead' }, { on: 'project/willow', role: 'lead' }, { on: 'project/reeds-hearthold-garden', role: 'participant' },
    { on: 'project/toolkit-field-book', role: 'lead' }, { on: 'project/v1-commons-conveyor', role: 'lead' },
    { on: 'proposal/mill-shared-kiln-proposal', role: 'proposer' }, { on: 'proposal/mill-shared-kiln-proposal', role: 'contributor' },
    { on: 'project/furrow-commons', role: 'brings' }, { on: 'project/willow', role: 'brings' },
  ] },
  { id: 'person-3', name: 'Teo', confirmed: false, memberOf: [RC.id, RIDGE.id, REFI.id], roles: ['grainfold', 'reach-guild-members-desk', 'reach-guild-kof-node'].map(s => ({ on: `project/${s}`, role: 'lead' as const })) },
  { id: 'person-4', name: 'Dev', confirmed: false, active: true, memberOf: [], roles: ['polygonum', 'collier-standard', 'dovetail-frame-press'].map(s => ({ on: `project/${s}`, role: 'lead' as const })) },
  { id: 'person-5', name: 'Max', confirmed: false, active: true, memberOf: [GROVE.id], roles: [{ on: 'project/ontology-first', role: 'lead' }] },
  { id: 'person-6', name: 'Rae', confirmed: false, active: true, memberOf: [SUMMERFIELD.id, BROOK.id], roles: [
    { on: 'project/summerfield-kiln', role: 'participant' }, { on: 'project/kb-topic-booth', role: 'lead' },
    { on: 'project/reeds-hearthold-garden', role: 'lead' }, { on: 'proposal/mill-shared-kiln-proposal', role: 'contributor' },
  ] },
  { id: 'person-7', name: 'Kai', confirmed: false, active: true, memberOf: [RC.id], roles: [{ on: 'project/kb-topic-booth', role: 'participant' }] },
  { id: 'person-8', name: 'Lee', confirmed: false, memberOf: [RC.id], roles: [] },
  { id: 'person-9', name: 'Hana', confirmed: false, memberOf: [], roles: [{ on: 'project/toolkit-writing-bench', role: 'lead' }] },
]

export const PORTAL_RIM_MEMBERS: PortalModel = {
  ...PORTAL_PUBLIC,
  org: { name: 'Reeds Hearthold Commons', mark: null, tagline: 'Each of us is building something.', phrase: '', since: '2026', description: 'A bundle.' },
  facts: [], hats: [], pools: [], decisions: [], also: [], treasury: undefined, openNote: undefined, daoUri: undefined,
  map: { items: [], links: [], readAt: '2026-11-06T10:00:00Z' },
  writing: [],
  view: 'members',
  portal: RKC_SETTINGS,
  projects: RIM_PROJECTS,
  organisations: [
    org(RC, 'Makers who keep one workshop.'),
    org(RHC, 'The commons working group.', { partOf: RC, wayIn: { label: 'not defined yet' } }),
    org(COMMONS, 'A commons of members.', { wayIn: { label: 'Join', href: 'https://commons.example.org/join' } }),
    org(REFI, 'A guild of river workshops.'),
    org(GROVE, 'Grove circles.'),
    org(MEADOW, 'A reading circle.'),
    org(BLACKTHORN, 'A joinery firm.'),
    org(BROOK, 'A cooperative.'),
    org(SUMMERFIELD, 'A guild.'),
    org(GABLE, 'A tool library.'),
    org(RIDGE, 'Orchards on the ridge.'),
  ],
  calls: [
    { id: 'call/reeds-hearthold-commons-sync', name: 'Reeds Hearthold Commons sync', host: 'Reeds Hearthold Commons', hostId: RHC.id,
      cadence: 'Every three weeks', timezone: 'UTC', forWhom: 'People working on the commons', join: { ask: 'the group' }, confirmed: false,
      sources: ['https://notes.example.org/sync'] },
    { id: 'call/rc-open-evening', name: 'Open evening', host: 'Reeds Cooperations', hostId: RC.id,
      cadence: 'Monthly', timezone: 'UTC', forWhom: 'Anyone', join: { href: 'https://meet.example.org/evening' }, confirmed: false, sources: [] },
  ],
  ideas: [],
  funding: [
    { id: 'opportunity/mill-shared-kiln-call', title: 'A call for shared kilns', funder: 'A foundation', url: 'https://fund.example.org/kiln',
      fits: [p('kof', 'KOF'), p('summerfield-kiln', 'Summerfield kiln')] },
    // a funding call no proposal is for (iteration 4h): the board's "Funding calls" frame
    { id: 'opportunity/forge-rooms', title: 'Rooms for tools and repair', funder: 'An institute', url: 'https://fund.example.org/nodes', fits: [] },
  ],
  proposals: [
    { id: 'proposal/mill-shared-kiln-proposal', title: 'A joint proposal for a kiln', line: 'Being prepared.', status: 'idea',
      opportunity: { id: 'opportunity/mill-shared-kiln-call', name: 'A call for shared kilns', linked: true },
      centredOn: [p('kof', 'KOF')], partners: [SUMMERFIELD], proposer: as(ADA, 'proposer'),
      contributors: [as(ADA, 'contributor'), as(RAE, 'contributor')], othersCount: 0, confirmed: false },
  ],
  documents: [
    { id: 'document/field-book', title: 'Toolkit field book', kind: 'doc', url: 'https://docs.example.org/master', access: 'open',
      of: p('toolkit-field-book', 'Reeds Hearthold Commons Toolkit field book') },
    { id: 'document/hearthold-commons-repo', title: 'The commons repository', kind: 'repo', url: 'https://code.example.org/kc', access: 'open', of: RHC },
    // more kinds and holders: Reeds Cooperations's, a group-only one, one of nothing
    { id: 'document/rc-shared-work-index', title: 'Index of shared work', kind: 'doc', url: 'https://docs.example.org/rc', access: 'open', of: RC },
    { id: 'document/rc-ecosystem-map', title: 'Ecosystem map', kind: 'doc', url: 'https://docs.example.org/rc-map', access: 'open', of: RC },
    { id: 'document/rhc-sync-notes', title: 'Sync notes', kind: 'notes', url: 'https://notes.example.org/sync', access: 'group', of: RHC },
    { id: 'document/reading-list', title: 'A reading list', kind: 'doc', url: 'https://docs.example.org/reading', access: 'open' },
  ],
  jointFundraising: {
    proposedContainer: { ref: COMMONS, note: 'A shared purse some of them would like; nobody has said yes.' },
    for: RHC,
  },
  orgLinks: [
    { from: REFI.id, to: RC.id, kind: 'member_of', confirmed: true },
    { from: GROVE.id, to: RC.id, kind: 'member_of', confirmed: true },
    { from: BROOK.id, to: RC.id, kind: 'collaborates_with', confirmed: true },
    { from: COMMONS.id, to: MEADOW.id, kind: 'collaborates_with', confirmed: false },
    { from: REFI.id, to: MEADOW.id, kind: 'collaborates_with', through: ['project/kof', 'project/reach-guild-kof-node'], confirmed: false },
  ],
  people,
  // RC's two funds: the pool is the operator's to review; the Safe is reviewed (an invented address and page)
  funds: [
    { id: 'fund/rc-tool-pool', title: 'The tool pool', kind: 'gardens-pool', chain: 'Celo', of: RC, status: 'active',
      line: 'A pool for tools.', sources: [], confirmed: false },
    { id: 'fund/rc-chest', title: 'The workshop chest', kind: 'safe-multisig', chain: 'Base', of: RC, status: 'active', signers: 5,
      address: '0x00000000000000000000000000000000000000c5', url: 'https://safe.example.org/rc', line: 'The workshop’s multisig.',
      sources: ['https://records.example.org/rc/funds'], confirmed: true },
  ],
}

export const PORTAL_RIM_PUBLIC: PortalModel = confirmedOnly(PORTAL_RIM_MEMBERS)
