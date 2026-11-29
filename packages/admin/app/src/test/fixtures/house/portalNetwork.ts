import { CONNECTION_LABEL, confirmedOnly, type PortalModel, type PortalPerson, type PortalProject } from '../../../portal/portal.ts'
import type { PortalSettings } from '../../../portal/settings.ts'
import type { MapNodeData } from '../../../map/HouseNode.tsx'
import { PORTAL_PUBLIC } from './portal.ts'

/** A network portal (the RHC Hub's /portal): no hats, pools, treasury or decisions; projects under their homes, calls,
 *  ideas, funding, the proposals being prepared, the documents and the joint-fundraising frame. The members' preview holds everything, labelled; `PORTAL_NETWORK_PUBLIC` is what
 *  `confirmedOnly` leaves of it. Names are invented; which organisation holds which project, and the ties
 *  between them, were drawn after a network once real. */
/** The RHC portal's settings (portals/rhc.yaml): its centre, its short name, the line a dashed card asks of its owner, its
 *  views, the matching layer of its joint fundraising and whose documents come first. Every network model below is the
 *  RHC portal's, so each carries them. */
export const RKC_SETTINGS: PortalSettings = {
  name: 'rhc', centre: 'organization/reeds-hearthold-commons', short: 'RHC',
  confirm: 'Dashed = not yet confirmed. If it’s yours, tell whoever keeps this page in the RHC chat (or at the next sync) whether it’s right.',
  views: ['board', 'network', 'funding', 'docs', 'participate'],
  funding: { matching: ['furrow-commons', 'willow'] },
  docs: { first: ['organization/reeds-hearthold-commons', 'organization/reeds-cooperations'] },
}

const person = (name: string, role: PortalPerson['role'], confirmed: boolean, extra: Partial<PortalPerson> = {}): PortalPerson =>
  ({ name, role, confirmed, ...extra })

const project = (slug: string, over: Partial<PortalProject>): PortalProject => ({
  id: `project/${slug}`, slug, name: slug, line: '', home: { independent: true, name: 'Independent' },
  status: 'active', lead: null, contact: '', participants: [], othersCount: 0,
  links: [], linear: [], connections: [], lastChecked: '2026-11-05', sources: [], confirmed: true, ...over,
})

const REFI = { id: 'organization/reach-guild', name: 'Reach Guild', linked: true }
const RC = { id: 'organization/reeds-cooperations', name: 'Reeds Cooperations', linked: true }
const RIDGE = { id: 'organization/ridge-orchards', name: 'Ridge Orchards', linked: true }
const BLACKTHORN = { id: 'organization/blackthorn', name: 'Blackthorn Works', linked: true }

export const NETWORK_PROJECTS: PortalProject[] = [
  project('grainfold', {
    name: 'GrainFold', line: 'Campaigns that buy orchards and lease them back.', home: REFI, cameFrom: RIDGE,
    lead: person('Aldo', 'lead', false, { contact: 'https://grainfold.example.org/contact' }), contact: 'https://grainfold.example.org/contact',
    participants: [person('Nia', 'participant', true)],
    links: [{ label: 'Site', href: 'https://grainfold.example.org' }],
    connections: [{ kind: 'hosted_by', to: RIDGE, source: 'https://grainfold.example.org/history', scope: 'ended:2026-11' }],
    sources: ['https://grainfold.example.org'], confirmed: false,
  }),
  project('orb-kit', {
    name: 'orb-kit', line: 'A bench of tools for a workshop, kept in one box.', home: RC,
    lead: person('Nia', 'lead', true, { contact: 'nia@example.org' }), contact: 'nia@example.org',
    participants: [person('Ana', 'participant', true), person('Bo', 'participant', false), person('Cy', 'participant', true, { withdrawn: true })],
    links: [{ label: 'Code', href: 'https://code.example.org/orb-kit' }],
    linear: [{ label: 'KC-35', href: 'https://linear.app/example/issue/KC-35' }],
    connections: [{ kind: 'uses', to: { id: 'project/kof', name: 'KOF', linked: true }, source: '' }],
    sources: ['https://code.example.org/orb-kit', 'https://notes.example.org/2026-05-14'],
  }),
  project('kof', {
    name: 'KOF', line: 'A shared card catalogue.', home: { id: 'organization/meadow-lab', name: 'Meadow Lab', linked: false },
    movingTo: RIDGE, status: 'early',
    lead: person('Nia', 'lead', true), contact: 'https://kof.example.org',
    connections: [
      { kind: 'collaborates_with', to: BLACKTHORN, source: 'https://kof.example.org/partners' },
      { kind: 'funds', to: { id: 'project/coin-jar', name: 'coin-jar', linked: true }, source: '', mechanism: 'a grant round' },
    ],
    hatchedFrom: { title: 'A catalogue of catalogues' }, weave: 'https://willow.example.org/kof',
    sources: ['https://kof.example.org'],
  }),
  project('coin-jar', {
    name: 'coin-jar', line: 'A register of who funds what in the network.', status: 'early',
    lead: person('Dee', 'lead', true), contact: 'https://jar.example.org', sources: [],
  }),
  project('polygonum', {
    name: 'Polygonum', line: 'A group learning together.', status: 'paused', contact: 'https://polygonum.example.org',
    participants: [], othersCount: 3, sources: ['https://polygonum.example.org/about'],
  }),
]

const BASE: PortalModel = {
  ...PORTAL_PUBLIC,
  org: { name: 'Reeds Hearthold Commons', mark: null, tagline: 'What the networks know.', phrase: '', since: '2026', description: 'A canon.' },
  facts: [], hats: [], pools: [], decisions: [], also: [], treasury: undefined, openNote: undefined, daoUri: undefined,
  map: { items: [], links: [], readAt: '2026-11-05T10:00:00Z' },
  view: 'members',
  portal: RKC_SETTINGS,
  projects: NETWORK_PROJECTS,
  organisations: [
    { id: RC.id, name: RC.name, line: 'Makers who keep one workshop.', wayIn: { label: 'Join', href: 'https://rc.example.org/join' }, projects: ['project/orb-kit'] },
    { id: RIDGE.id, name: RIDGE.name, line: 'Orchards on the ridge.', site: 'https://ridge.example.org', projects: [] },
    { id: REFI.id, name: REFI.name, line: 'A guild of river workshops.', site: 'https://refi.example.org', projects: ['project/grainfold'] },
    { id: BLACKTHORN.id, name: BLACKTHORN.name, line: 'A joinery firm.', projects: [] },
    { id: 'organization/quiet', name: 'Quiet Org', line: 'No project and no tie here.', projects: [] },
  ],
  calls: [
    { id: 'call/sync', name: 'Commons sync', host: 'Reeds Cooperations', cadence: 'Every three weeks', timezone: 'America/Los_Angeles',
      forWhom: 'People working on the commons', join: { ask: 'the Reeds Cooperations hub' }, confirmed: true },
    { id: 'call/evening', name: 'Open evening', host: 'Reeds Cooperations', cadence: 'Monthly', timezone: 'UTC',
      forWhom: 'Anyone', join: { href: 'https://meet.example.org/evening' }, confirmed: false },
  ],
  ideas: [
    { id: 'idea/tech-tree', title: 'Ecosystem tech tree', home: REFI, stage: 'project', homeStatus: 'developing',
      proposer: person('Nia', 'proposer', true), confirmed: true },
    { id: 'idea/vault', title: 'A yield vault', home: REFI, stage: 'proposal', homeStatus: 'proposed',
      proposer: person('Aldo', 'proposer', false), confirmed: false },
  ],
  funding: [
    { id: 'opportunity/kiln', title: 'Kilns and small workshops', funder: 'A Foundation', url: 'https://fund.example.org/call',
      closeDate: '2026-12-01', isOpen: true, mechanism: 'Open call', grantPoolUri: 'https://pools.example.org/kiln',
      fits: [{ id: 'project/kof', name: 'KOF', linked: true }], weave: 'https://willow.example.org/kiln' },
    { id: 'opportunity/nodes', title: 'Shared rooms (RFP)', funder: 'An Institute', url: '', fits: [] },
  ],
  writing: [{ title: 'The funding landscape', date: '2026-11-04', href: '/pages/funding-landscape' }],
  proposals: [
    { id: 'proposal/kiln-bid', title: 'A kiln bid', line: 'A joint application for a shared kiln.', status: 'idea',
      opportunity: { id: 'opportunity/kiln', name: 'Kilns and small workshops', linked: true },
      centredOn: [{ id: 'project/kof', name: 'KOF', linked: true }], partners: [RC, BLACKTHORN],
      proposer: person('Nia', 'proposer', true), contributors: [person('Nia', 'contributor', true), person('Bo', 'contributor', false)],
      othersCount: 0, confirmed: true },
    { id: 'proposal/vault-bid', title: 'A vault bid', line: 'Not asked yet.', status: 'drafting',
      opportunity: { id: 'opportunity/kiln', name: 'Kilns and small workshops', linked: true },
      centredOn: [{ id: 'project/grainfold', name: 'GrainFold', linked: true }], partners: [],
      proposer: person('Aldo', 'proposer', false), contributors: [], othersCount: 0, confirmed: false },
  ],
  documents: [
    { id: 'document/handbook', title: 'The orb-kit handbook', kind: 'doc', url: 'https://docs.example.org/orb-kit', access: 'open',
      of: { id: 'project/orb-kit', name: 'orb-kit', linked: true }, line: 'How an instance is run.' },
    { id: 'document/board', title: 'The coordination board', kind: 'board', url: 'https://board.example.org/rc', access: 'group', of: RC },
  ],
  jointFundraising: {
    proposedContainer: {
      ref: { id: 'organization/reeds-commons', name: 'Reeds Commons', linked: false },
      note: 'A shared purse some of them would like; nobody has said yes.',
    },
  },
}

export const PORTAL_NETWORK_MEMBERS: PortalModel = BASE
export const PORTAL_NETWORK_PUBLIC: PortalModel = confirmedOnly(BASE)

/** The one board, as the builder draws its two maps (server/portal/build.ts): the network above, with the Reeds Hearthold
 *  Commons (the portal's own home, part of Reeds Cooperations) holding two projects, and Reeds Commons — the proposed
 *  container — holding Furrow Commons, which uses Willow. Furrow Commons and Willow are not yet confirmed. */
const RHC = { id: 'organization/reeds-hearthold-commons', name: 'Reeds Hearthold Commons', linked: true }
const REGEN_COMMONS = { id: 'organization/reeds-commons', name: 'Reeds Commons', linked: true }
export const BOARD_PROJECTS: PortalProject[] = [
  ...NETWORK_PROJECTS,
  project('rhc-portal', { name: 'RHC portal', home: RHC, lead: person('Nia', 'lead', true), contact: 'nia@example.org' }),
  project('topic-booth', { name: 'Topic booth', home: RHC, status: 'early', contact: 'https://topics.example.org' }),
  project('furrow-commons', {
    name: 'Furrow Commons', home: REGEN_COMMONS, contact: 'https://fc.example.org', confirmed: false,
    connections: [{ kind: 'uses', to: { id: 'project/willow', name: 'Willow', linked: true }, source: '' }],
  }),
  project('willow', { name: 'Willow', status: 'early', confirmed: false }),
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
    { id: RHC.id, name: RHC.name, line: 'The commons working group.', partOf: RC, projects: ['project/rhc-portal', 'project/topic-booth'] },
    { id: REGEN_COMMONS.id, name: REGEN_COMMONS.name, line: 'A commons of members.', projects: ['project/furrow-commons'] },
  ],
  map: {
    items: BOARD_PROJECTS.map(boardNode),
    links: BOARD_PROJECTS.flatMap(p => p.connections.filter(c => shownIds.has(c.to.id)).map(c => ({ from: p.id, to: c.to.id, label: CONNECTION_LABEL[c.kind] }))),
    readAt: '2026-11-05T10:00:00Z',
  },
}
export const PORTAL_BOARD_PUBLIC: PortalModel = confirmedOnly(PORTAL_BOARD_MEMBERS)
