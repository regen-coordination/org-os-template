import { CONNECTION_LABEL, confirmedOnly, type PortalModel, type PortalPerson, type PortalProject } from '../../../portal/portal.ts'
import type { PortalSettings } from '../../../portal/settings.ts'
import type { MapNodeData } from '../../../map/HouseNode.tsx'
import { PORTAL_PUBLIC } from './portal.ts'

/** A network portal (the RKC Hub's /portal): no hats, pools, treasury or decisions; projects under their homes, calls,
 *  ideas, funding, the proposals being prepared, the documents and the joint-fundraising frame. The members' preview holds everything, labelled; `PORTAL_NETWORK_PUBLIC` is what
 *  `confirmedOnly` leaves of it. Names are invented. */
/** The RKC portal's settings (portals/rkc.yaml): its centre, its short name, the line a dashed card asks of its owner, its
 *  views, the matching layer of its joint fundraising and whose documents come first. Every network model below is the
 *  RKC portal's, so each carries them. */
export const RKC_SETTINGS: PortalSettings = {
  name: 'rkc', centre: 'organization/regen-knowledge-commons', short: 'RKC',
  confirm: 'Dashed = not yet confirmed. If it’s yours, tell Luiz in the RKC chat (or at the next sync) whether it’s right.',
  views: ['board', 'network', 'funding', 'docs', 'participate'],
  funding: { matching: ['funding-commons', 'weave'] },
  docs: { first: ['organization/regen-knowledge-commons', 'organization/regen-coordination'] },
}

const person = (name: string, role: PortalPerson['role'], confirmed: boolean, extra: Partial<PortalPerson> = {}): PortalPerson =>
  ({ name, role, confirmed, ...extra })

const project = (slug: string, over: Partial<PortalProject>): PortalProject => ({
  id: `project/${slug}`, slug, name: slug, line: '', home: { independent: true, name: 'Independent' },
  status: 'active', lead: null, contact: '', participants: [], othersCount: 0,
  links: [], linear: [], connections: [], lastChecked: '2026-11-05', sources: [], confirmed: true, ...over,
})

const REFI = { id: 'organization/refi-dao', name: 'ReFi DAO', linked: true }
const RC = { id: 'organization/regen-coordination', name: 'Regen Coordination', linked: true }
const RIFAI = { id: 'organization/rifai-sicilia', name: 'Rifai Sicilia', linked: true }
const BLOCKSCIENCE = { id: 'organization/blockscience', name: 'BlockScience', linked: true }

export const NETWORK_PROJECTS: PortalProject[] = [
  project('growfi', {
    name: 'GrowFi', line: 'Onchain campaigns that fund productive regenerative assets.', home: REFI, cameFrom: RIFAI,
    lead: person('Tonio', 'lead', false, { contact: 'https://growfi.example.org/contact' }), contact: 'https://growfi.example.org/contact',
    participants: [person('Lu', 'participant', true)],
    links: [{ label: 'Site', href: 'https://growfi.example.org' }],
    connections: [{ kind: 'hosted_by', to: RIFAI, source: 'https://growfi.example.org/history', scope: 'ended:2026-11' }],
    sources: ['https://growfi.example.org'], confirmed: false,
  }),
  project('org-os', {
    name: 'org-os', line: 'An operating system for an organisation, kept in a repository.', home: RC,
    lead: person('Lu', 'lead', true, { contact: 'lu@example.org' }), contact: 'lu@example.org',
    participants: [person('Ana', 'participant', true), person('Bo', 'participant', false), person('Cy', 'participant', true, { withdrawn: true })],
    links: [{ label: 'Code', href: 'https://code.example.org/org-os' }],
    linear: [{ label: 'KC-35', href: 'https://linear.app/example/issue/KC-35' }],
    connections: [{ kind: 'uses', to: { id: 'project/koi', name: 'KOI', linked: true }, source: '' }],
    sources: ['https://code.example.org/org-os', 'https://notes.example.org/2026-11-05'],
  }),
  project('koi', {
    name: 'KOI', line: 'Knowledge organisation infrastructure.', home: { id: 'organization/metagov', name: 'Metagov', linked: false },
    movingTo: RC, status: 'early',
    lead: person('Dee', 'lead', true), contact: 'https://koi.example.org',
    connections: [
      { kind: 'collaborates_with', to: BLOCKSCIENCE, source: 'https://koi.example.org/partners' },
      { kind: 'funds', to: { id: 'project/co-fund', name: 'co-fund', linked: true }, source: '', mechanism: 'a grant round' },
    ],
    hatchedFrom: { title: 'A federated knowledge graph' }, weave: 'https://weave.example.org/koi',
    sources: ['https://koi.example.org'],
  }),
  project('co-fund', {
    name: 'co-fund', line: 'A register of who funds what in the network.', status: 'early',
    lead: person('Lu', 'lead', true), contact: 'https://cofund.example.org', sources: [],
  }),
  project('polymathy', {
    name: 'Polymathy', line: 'A group learning together.', status: 'paused', contact: 'https://polymathy.example.org',
    participants: [], othersCount: 3, sources: ['https://polymathy.example.org/about'],
  }),
]

const BASE: PortalModel = {
  ...PORTAL_PUBLIC,
  org: { name: 'Regen Knowledge Commons', mark: null, tagline: 'What the networks know.', phrase: '', since: '2026', description: 'A canon.' },
  facts: [], hats: [], pools: [], decisions: [], also: [], treasury: undefined, openNote: undefined, daoUri: undefined,
  map: { items: [], links: [], readAt: '2026-11-05T10:00:00Z' },
  view: 'members',
  portal: RKC_SETTINGS,
  projects: NETWORK_PROJECTS,
  organisations: [
    { id: RC.id, name: RC.name, line: 'A network of networks.', wayIn: { label: 'Join', href: 'https://rc.example.org/join' }, projects: ['project/org-os'] },
    { id: RIFAI.id, name: RIFAI.name, line: 'Regenerating Sicily’s land.', site: 'https://rifai.example.org', projects: [] },
    { id: REFI.id, name: REFI.name, line: 'A global network of local nodes.', site: 'https://refi.example.org', projects: ['project/growfi'] },
    { id: BLOCKSCIENCE.id, name: BLOCKSCIENCE.name, line: 'A research and engineering firm.', projects: [] },
    { id: 'organization/quiet', name: 'Quiet Org', line: 'No project and no tie here.', projects: [] },
  ],
  calls: [
    { id: 'call/sync', name: 'Commons sync', host: 'Regen Coordination', cadence: 'Every two weeks', timezone: 'America/Los_Angeles',
      forWhom: 'People working on the commons', join: { ask: 'the Regen Coordination hub' }, confirmed: true },
    { id: 'call/spotlight', name: 'Community spotlight', host: 'Regen Coordination', cadence: 'Monthly', timezone: 'UTC',
      forWhom: 'Anyone', join: { href: 'https://meet.example.org/spotlight' }, confirmed: false },
  ],
  ideas: [
    { id: 'idea/tech-tree', title: 'Ecosystem tech tree', home: REFI, stage: 'project', homeStatus: 'developing',
      proposer: person('Lu', 'proposer', true), confirmed: true },
    { id: 'idea/vault', title: 'A yield vault', home: REFI, stage: 'proposal', homeStatus: 'proposed',
      proposer: person('Tonio', 'proposer', false), confirmed: false },
  ],
  funding: [
    { id: 'opportunity/local-ai', title: 'Local AI and local compute', funder: 'A Foundation', url: 'https://fund.example.org/call',
      closeDate: '2026-12-01', isOpen: true, mechanism: 'Open call', grantPoolUri: 'https://pools.example.org/local-ai',
      fits: [{ id: 'project/koi', name: 'KOI', linked: true }], weave: 'https://weave.example.org/local-ai' },
    { id: 'opportunity/nodes', title: 'Science nodes (RFP)', funder: 'An Institute', url: '', fits: [] },
  ],
  writing: [{ title: 'The funding landscape', date: '2026-11-04', href: '/pages/funding-landscape' }],
  proposals: [
    { id: 'proposal/local-ai-bid', title: 'A local AI bid', line: 'A joint application for local compute.', status: 'idea',
      opportunity: { id: 'opportunity/local-ai', name: 'Local AI and local compute', linked: true },
      centredOn: [{ id: 'project/koi', name: 'KOI', linked: true }], partners: [RC, BLOCKSCIENCE],
      proposer: person('Lu', 'proposer', true), contributors: [person('Lu', 'contributor', true), person('Bo', 'contributor', false)],
      othersCount: 0, confirmed: true },
    { id: 'proposal/vault-bid', title: 'A vault bid', line: 'Not asked yet.', status: 'drafting',
      opportunity: { id: 'opportunity/local-ai', name: 'Local AI and local compute', linked: true },
      centredOn: [{ id: 'project/growfi', name: 'GrowFi', linked: true }], partners: [],
      proposer: person('Tonio', 'proposer', false), contributors: [], othersCount: 0, confirmed: false },
  ],
  documents: [
    { id: 'document/handbook', title: 'The org-os handbook', kind: 'doc', url: 'https://docs.example.org/org-os', access: 'open',
      of: { id: 'project/org-os', name: 'org-os', linked: true }, line: 'How an instance is run.' },
    { id: 'document/board', title: 'The coordination board', kind: 'board', url: 'https://board.example.org/rc', access: 'group', of: RC },
  ],
  jointFundraising: {
    proposedContainer: {
      ref: { id: 'organization/regen-commons', name: 'Regen Commons', linked: false },
      note: 'Proposed at the 5 Nov sync as the shared container for fundraising together; under discussion, not agreed.',
    },
  },
}

export const PORTAL_NETWORK_MEMBERS: PortalModel = BASE
export const PORTAL_NETWORK_PUBLIC: PortalModel = confirmedOnly(BASE)

/** The one board, as the builder draws its two maps (server/portal/build.ts): the network above, with the Regen Knowledge
 *  Commons (the portal's own home, part of Regen Coordination) holding two projects, and Regen Commons — the proposed
 *  container — holding Funding Commons, which uses Weave. Funding Commons and Weave are not yet confirmed. */
const RKC = { id: 'organization/regen-knowledge-commons', name: 'Regen Knowledge Commons', linked: true }
const REGEN_COMMONS = { id: 'organization/regen-commons', name: 'Regen Commons', linked: true }
export const BOARD_PROJECTS: PortalProject[] = [
  ...NETWORK_PROJECTS,
  project('rkc-portal', { name: 'RKC portal', home: RKC, lead: person('Lu', 'lead', true), contact: 'lu@example.org' }),
  project('topic-space', { name: 'Topic space', home: RKC, status: 'early', contact: 'https://topics.example.org' }),
  project('funding-commons', {
    name: 'Funding Commons', home: REGEN_COMMONS, contact: 'https://fc.example.org', confirmed: false,
    connections: [{ kind: 'uses', to: { id: 'project/weave', name: 'Weave', linked: true }, source: '' }],
  }),
  project('weave', { name: 'Weave', status: 'early', confirmed: false }),
]
const boardNode = (p: PortalProject): MapNodeData => ({
  item: { id: p.id, kind: 'project', name: p.name, section: 'projects', group: 'independent' in p.home ? 'Independent' : p.home.name },
  facts: `${p.home.name} · ${p.status}`, states: [], href: `#project-${p.slug}`,
})
const shownIds = new Set(BOARD_PROJECTS.map(p => p.id))
export const PORTAL_BOARD_MEMBERS: PortalModel = {
  ...BASE,
  projects: BOARD_PROJECTS,
  organisations: [
    ...BASE.organisations!,
    { id: RKC.id, name: RKC.name, line: 'The commons working group.', partOf: RC, projects: ['project/rkc-portal', 'project/topic-space'] },
    { id: REGEN_COMMONS.id, name: REGEN_COMMONS.name, line: 'A membership commons.', projects: ['project/funding-commons'] },
  ],
  map: {
    items: BOARD_PROJECTS.map(boardNode),
    links: BOARD_PROJECTS.flatMap(p => p.connections.filter(c => shownIds.has(c.to.id)).map(c => ({ from: p.id, to: c.to.id, label: CONNECTION_LABEL[c.kind] }))),
    readAt: '2026-11-05T10:00:00Z',
  },
}
export const PORTAL_BOARD_PUBLIC: PortalModel = confirmedOnly(PORTAL_BOARD_MEMBERS)
