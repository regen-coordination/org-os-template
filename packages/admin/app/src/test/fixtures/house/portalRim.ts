import { confirmedOnly, type PortalMember, type PortalModel, type PortalPerson, type PortalProject, type PortalRef } from '../../../portal/portal.ts'
import { PORTAL_PUBLIC } from './portal.ts'
import { RKC_SETTINGS } from './portalNetwork.ts'

/** The rim radial's fixture (iteration 4c): the demo's network as the builder hands it over after iteration 4h — the
 *  same organisations, homes, organisation links, memberships, roles, confirmations and who joins the syncs — with the
 *  people's names invented. Only Lu has said yes, as in the demo; `PORTAL_RIM_PUBLIC` is what `confirmedOnly` leaves of
 *  it. Six people are active (Lu, Ada, Dev, Max, Rae, Kai); Teo, Lee and Hana are also connected. */
const ref = (slug: string, name: string): PortalRef => ({ id: `organization/${slug}`, name, linked: true })
const RC = ref('regen-coordination', 'Regen Coordination')
const RKC = ref('regen-knowledge-commons', 'Regen Knowledge Commons')
const COMMONS = ref('regen-commons', 'Regen Commons')
const REFI = ref('rede-dao', 'Rede DAO')
const GREENPILL = ref('greenpill', 'Greenpill Network')
const METAGOV = ref('metagov', 'Metagov')
const BLOCKSCIENCE = ref('blockscience', 'BlockScience')
const BREAD = ref('bread-cooperative', 'Bread Cooperative')
const SUPERBENEFIT = ref('superbenefit', 'SuperBenefit DAO')
const GAIA = ref('gaia-ai', 'Gaia AI')
const RIFAI = ref('rifai-sicilia', 'Rifai Sicilia')
const INDEPENDENT = { independent: true as const, name: 'Independent' }

const LU = { name: 'Lu', confirmed: true }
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
  project('rede-dao-knowledge-commons', 'Rede DAO Knowledge Commons', REFI, { lead: as(LU, 'lead'), confirmed: true,
    connections: [{ kind: 'uses', to: p('org-os', 'org-os'), source: '' }, { kind: 'uses', to: p('koi', 'KOI'), source: '' }] }),
  project('rede-dao-members-hub', 'Rede DAO members hub', REFI, { lead: as(LU, 'lead'), confirmed: true }),
  project('org-os', 'org-os', RC, { lead: as(LU, 'lead'), confirmed: true }),
  project('co-fund', 'co-fund', INDEPENDENT, { lead: as(LU, 'lead'), confirmed: true, status: 'early' }),
  project('growfi', 'GrowFi', REFI, { lead: as(TEO, 'lead'), participants: [as(LU, 'participant')], cameFrom: RIFAI,
    connections: [{ kind: 'hosted_by', to: RIFAI, source: '', scope: 'ended:2026-11' }] }),
  project('funding-commons', 'Funding Commons', COMMONS, { lead: as(ADA, 'lead'), connections: [{ kind: 'uses', to: p('weave', 'Weave'), source: '' }] }),
  project('weave', 'Weave', INDEPENDENT, { lead: as(ADA, 'lead'), status: 'early' }),
  project('koi', 'KOI (Knowledge Organization Infrastructure)', METAGOV, { connections: [{ kind: 'collaborates_with', to: BLOCKSCIENCE, source: '' }] }),
  project('regen-koi', 'Regen KOI', GAIA, { connections: [{ kind: 'uses', to: p('koi', 'KOI'), source: '' }] }),
  project('polymathy', 'Polymathy', INDEPENDENT, { lead: as(DEV, 'lead') }),
  project('collegiate-standard', 'Collegiate standard', INDEPENDENT, { lead: as(DEV, 'lead') }),
  project('superbenefit-local-ai', 'SuperBenefit local AI', SUPERBENEFIT, { participants: [as(RAE, 'participant')] }),
  project('bread-solidarity-fund', 'Bread solidarity fund', BREAD),
  project('rede-dao-koi-node', 'Rede DAO KOI node', REFI, { lead: as(LU, 'lead'), confirmed: true,
    connections: [{ kind: 'part_of', to: p('rede-dao-knowledge-commons', 'Rede DAO Knowledge Commons'), source: '' }] }),
  // the centre's projects relate as the demo's do (iteration 4i: rim 1's links): kms is part of org-os, the portal uses
  // both, the garden uses the topic space, the pipeline the ontology
  project('org-os-kms', 'org-os-kms', RKC, { lead: as(LU, 'lead'), confirmed: true, connections: [{ kind: 'part_of', to: p('org-os', 'org-os'), source: '' }] }),
  project('rkc-portal', 'Regen Knowledge Commons portal', RKC, { lead: as(LU, 'lead'), confirmed: true, status: 'early',
    connections: [{ kind: 'uses', to: p('org-os', 'org-os'), source: '' }, { kind: 'uses', to: p('org-os-kms', 'org-os-kms'), source: '' }] }),
  project('kc-topic-space', 'Knowledge Commons topic space (Geo)', RKC, { lead: as(RAE, 'lead'), participants: [as(KAI, 'participant')] }),
  project('regen-knowledge-garden', 'Regen Knowledge Garden (Geo)', RKC, { lead: as(RAE, 'lead'), participants: [as(ADA, 'participant')],
    connections: [{ kind: 'uses', to: p('kc-topic-space', 'Knowledge Commons topic space (Geo)'), source: '' }] }),
  project('toolkit-master-doc', 'Regen Knowledge Commons Toolkit master doc', RKC, { lead: as(MAX, 'lead') }),
  project('v1-commons-pipeline', 'V1 · Commons Pipeline: Hub to Surfaces', RKC, { lead: as(ADA, 'lead'),
    connections: [{ kind: 'uses', to: p('ontology-v1', 'Ontology v1 candidate'), source: '' }] }),
  project('ontology-v1', 'Ontology v1 candidate', RKC, { lead: as(ADA, 'lead') }),
  project('dimensional-frame-harness', 'Dimensional frame harness', INDEPENDENT, { lead: as(DEV, 'lead'),
    connections: [{ kind: 'collaborates_with', to: RKC, source: '' }] }),
  project('toolkit-writing-pipeline', 'Toolkit AI writing pipeline', RKC, { lead: as(HANA, 'lead'), status: 'paused' }),
]

const homed = (org: PortalRef) => RIM_PROJECTS.filter(x => !('independent' in x.home) && x.home.id === org.id).map(x => x.id)
const org = (r: PortalRef, line: string, extra: Partial<NonNullable<PortalModel['organisations']>[number]> = {}) =>
  ({ id: r.id, name: r.name, line, projects: homed(r), site: `https://${r.id.slice(13)}.example.org`, ...extra })

const people: PortalMember[] = [
  { id: 'person-1', name: 'Lu', confirmed: true, active: true, memberOf: [REFI.id, BREAD.id], roles: [
    ...['rede-dao-knowledge-commons', 'rede-dao-members-hub', 'org-os', 'co-fund'].map(s => ({ on: `project/${s}`, role: 'lead' as const })),
    { on: 'project/growfi', role: 'participant' },
    ...['rede-dao-koi-node', 'org-os-kms', 'rkc-portal'].map(s => ({ on: `project/${s}`, role: 'lead' as const })),
    { on: 'project/org-os', role: 'brings' }, // the project he brings to the network (iteration 4h, as the demo)
  ] },
  { id: 'person-2', name: 'Ada', confirmed: false, active: true, memberOf: [GREENPILL.id, COMMONS.id], roles: [
    { on: 'project/funding-commons', role: 'lead' }, { on: 'project/weave', role: 'lead' }, { on: 'project/regen-knowledge-garden', role: 'participant' },
    { on: 'project/v1-commons-pipeline', role: 'lead' }, { on: 'project/ontology-v1', role: 'lead' },
    { on: 'proposal/mozilla-local-ai-proposal', role: 'proposer' }, { on: 'proposal/mozilla-local-ai-proposal', role: 'contributor' },
    { on: 'project/funding-commons', role: 'brings' }, { on: 'project/weave', role: 'brings' }, // as the demo (iteration 4h)
  ] },
  { id: 'person-3', name: 'Teo', confirmed: false, memberOf: [RC.id, RIFAI.id, REFI.id], roles: [{ on: 'project/growfi', role: 'lead' }] },
  { id: 'person-4', name: 'Dev', confirmed: false, active: true, memberOf: [], roles: ['polymathy', 'collegiate-standard', 'dimensional-frame-harness'].map(s => ({ on: `project/${s}`, role: 'lead' as const })) },
  { id: 'person-5', name: 'Max', confirmed: false, active: true, memberOf: [GREENPILL.id], roles: [{ on: 'project/toolkit-master-doc', role: 'lead' }] },
  { id: 'person-6', name: 'Rae', confirmed: false, active: true, memberOf: [SUPERBENEFIT.id, BREAD.id], roles: [
    { on: 'project/superbenefit-local-ai', role: 'participant' }, { on: 'project/kc-topic-space', role: 'lead' },
    { on: 'project/regen-knowledge-garden', role: 'lead' }, { on: 'proposal/mozilla-local-ai-proposal', role: 'contributor' },
  ] },
  { id: 'person-7', name: 'Kai', confirmed: false, active: true, memberOf: [RC.id], roles: [{ on: 'project/kc-topic-space', role: 'participant' }] },
  { id: 'person-8', name: 'Lee', confirmed: false, memberOf: [RC.id], roles: [] },
  { id: 'person-9', name: 'Hana', confirmed: false, memberOf: [], roles: [{ on: 'project/toolkit-writing-pipeline', role: 'lead' }] },
]

export const PORTAL_RIM_MEMBERS: PortalModel = {
  ...PORTAL_PUBLIC,
  org: { name: 'Regen Knowledge Commons', mark: null, tagline: 'Each of us is building something.', phrase: '', since: '2026', description: 'A bundle.' },
  facts: [], hats: [], pools: [], decisions: [], also: [], treasury: undefined, openNote: undefined, daoUri: undefined,
  map: { items: [], links: [], readAt: '2026-11-06T10:00:00Z' },
  writing: [],
  view: 'members',
  portal: RKC_SETTINGS,
  projects: RIM_PROJECTS,
  organisations: [
    org(RC, 'A network of networks.'),
    org(RKC, 'The commons working group.', { partOf: RC, wayIn: { label: 'not defined yet' } }), // as the demo: not defined yet
    org(COMMONS, 'A membership commons.', { wayIn: { label: 'Join', href: 'https://commons.example.org/join' } }),
    org(REFI, 'A global network of local nodes.'),
    org(GREENPILL, 'Greenpill chapters.'),
    org(METAGOV, 'A research community.'),
    org(BLOCKSCIENCE, 'A research and engineering firm.'),
    org(BREAD, 'A cooperative.'),
    org(SUPERBENEFIT, 'A DAO.'),
    org(GAIA, 'An AI collective.'),
    org(RIFAI, 'Regenerating Sicily’s land.'),
  ],
  calls: [
    { id: 'call/regen-knowledge-commons-sync', name: 'Regen Knowledge Commons sync', host: 'Regen Knowledge Commons', hostId: RKC.id,
      cadence: 'Every two weeks', timezone: 'UTC', forWhom: 'People working on the commons', join: { ask: 'the group' }, confirmed: false,
      sources: ['https://notes.example.org/sync'] },
    { id: 'call/rc-community-spotlight', name: 'Community spotlight', host: 'Regen Coordination', hostId: RC.id,
      cadence: 'Monthly', timezone: 'UTC', forWhom: 'Anyone', join: { href: 'https://meet.example.org/spotlight' }, confirmed: false, sources: [] },
  ],
  ideas: [],
  funding: [
    { id: 'opportunity/mozilla-local-ai-call', title: 'A call for local AI', funder: 'A foundation', url: 'https://fund.example.org/local-ai',
      fits: [p('koi', 'KOI'), p('superbenefit-local-ai', 'SuperBenefit local AI')] },
    // a funding call no proposal is for (iteration 4h): the board's "Funding calls" frame
    { id: 'opportunity/foresight-nodes', title: 'Nodes for science and safety', funder: 'An institute', url: 'https://fund.example.org/nodes', fits: [] },
  ],
  proposals: [
    { id: 'proposal/mozilla-local-ai-proposal', title: 'A joint proposal for local AI', line: 'Being prepared.', status: 'idea',
      opportunity: { id: 'opportunity/mozilla-local-ai-call', name: 'A call for local AI', linked: true },
      centredOn: [p('koi', 'KOI')], partners: [SUPERBENEFIT], proposer: as(ADA, 'proposer'),
      contributors: [as(ADA, 'contributor'), as(RAE, 'contributor')], othersCount: 0, confirmed: false },
  ],
  documents: [
    { id: 'document/master-doc', title: 'Toolkit master doc', kind: 'doc', url: 'https://docs.example.org/master', access: 'open',
      of: p('toolkit-master-doc', 'Regen Knowledge Commons Toolkit master doc') },
    { id: 'document/knowledge-commons-repo', title: 'The commons repository', kind: 'repo', url: 'https://code.example.org/kc', access: 'open', of: RKC },
    // more of the demo's kinds and holders (iteration 4h): Regen Coordination's, a group-only one, one of nothing
    { id: 'document/rc-initiatives-index', title: 'Cross-network initiatives index', kind: 'doc', url: 'https://docs.example.org/rc', access: 'open', of: RC },
    { id: 'document/rc-ecosystem-map', title: 'Ecosystem map', kind: 'doc', url: 'https://docs.example.org/rc-map', access: 'open', of: RC },
    { id: 'document/rkc-sync-notes', title: 'Sync notes', kind: 'notes', url: 'https://notes.example.org/sync', access: 'group', of: RKC },
    { id: 'document/reading-list', title: 'A reading list', kind: 'doc', url: 'https://docs.example.org/reading', access: 'open' },
  ],
  jointFundraising: {
    proposedContainer: { ref: COMMONS, note: 'Proposed as the shared container for fundraising together; under discussion, not agreed.' },
    for: RKC,
  },
  orgLinks: [
    { from: REFI.id, to: RC.id, kind: 'member_of', confirmed: true },
    { from: GREENPILL.id, to: RC.id, kind: 'member_of', confirmed: true },
    { from: BREAD.id, to: RC.id, kind: 'collaborates_with', confirmed: true },
    { from: COMMONS.id, to: METAGOV.id, kind: 'collaborates_with', confirmed: false },
    { from: REFI.id, to: METAGOV.id, kind: 'collaborates_with', through: ['project/koi', 'project/rede-dao-koi-node'], confirmed: false },
  ],
  people,
  // RC's two funds: the pool is the operator's to review; the Safe is reviewed (an invented address and page)
  funds: [
    { id: 'fund/rc-gardens-pool', title: 'The Gardens pool', kind: 'gardens-pool', chain: 'Optimism', of: RC, status: 'paused',
      line: 'A community funding pool, drained in full.', sources: [], confirmed: false },
    { id: 'fund/rc-safe', title: 'The council Safe', kind: 'safe-multisig', chain: 'Gnosis', of: RC, status: 'active', signers: 3,
      address: '0x00000000000000000000000000000000000000c5', url: 'https://safe.example.org/rc', line: 'The council’s multisig.',
      sources: ['https://records.example.org/rc/funds'], confirmed: true },
  ],
}

export const PORTAL_RIM_PUBLIC: PortalModel = confirmedOnly(PORTAL_RIM_MEMBERS)
