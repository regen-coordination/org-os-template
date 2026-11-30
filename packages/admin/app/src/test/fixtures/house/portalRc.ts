import type { PortalModel, PortalOrganisation, PortalProject, PortalTool } from '../../../portal/portal.ts'
import type { PortalSettings } from '../../../portal/settings.ts'

/** The RC-shaped portal (spec 2026-11-12), as `buildPortalModel` builds it from the RC fixture instance
 *  (tests/portal/fixture.ts `makeRcInstance`, config `RC_PORTAL`): organisation `x` said yes, `y` did not; `p1` (home x)
 *  is a tool built here, `p2` (home y) waits on y; the outside tools `gardens` (used by p1) and `snap` (used by p2).
 *  `PORTAL_RC_PUBLIC` is the public build, `PORTAL_RC_PREVIEW` the public preview (y and p2 dashed). No person anywhere.
 *  Names are invented. */
export const RC_SETTINGS: PortalSettings = {
  name: 'rc', centre: 'organization/x', views: ['board', 'projects', 'tooling', 'organisations'],
  skin: 'rc', people: 'none', gate: { organizations: 'consent' },
}

const X: PortalOrganisation = {
  id: 'organization/x', name: 'Org X', line: 'Org X\'s own line.', site: 'https://x.test', projects: ['project/p1'], consented: true,
  type: 'network', contact: 'https://x.test/forum', lastChecked: '2026-11-01',
}
const Y: PortalOrganisation = {
  id: 'organization/y', name: 'Org Y', line: 'Org Y\'s own line.', projects: ['project/p2'], consented: false, type: 'node',
}
const P1: PortalProject = {
  id: 'project/p1', slug: 'p1', name: 'P One', line: 'The first project, a tool built here.',
  home: { id: 'organization/x', name: 'Org X', linked: true }, status: 'active', lead: null, contact: 'the p1 forum',
  participants: [], othersCount: 0, links: [{ label: 'Site', href: 'https://p1.test' }], linear: [], connections: [],
  lastChecked: '2026-11-01', sources: [], confirmed: true, tool: true,
}
const P2: PortalProject = {
  id: 'project/p2', slug: 'p2', name: 'P Two', line: 'The second project, at an organisation that has not said yes.',
  home: { id: 'organization/y', name: 'Org Y', linked: true }, status: 'active', lead: null, contact: '',
  participants: [], othersCount: 0, links: [], linear: [], connections: [], lastChecked: '', sources: [], confirmed: false, awaiting: 'organisation',
}
const BUILT_P1: PortalTool = {
  id: 'project/p1', slug: 'p1', name: 'P One', line: 'The first project, a tool built here.', href: 'https://p1.test', maker: 'Org X',
  builtHere: true, usedBy: [], lastChecked: '2026-11-01', confirmed: true,
}
const GARDENS: PortalTool = {
  id: 'tool/gardens', slug: 'gardens', name: 'Gardens', line: 'Community pools and conviction voting.', href: 'https://gardens.test',
  maker: 'The Gardens makers', builtHere: false, usedBy: [{ id: 'project/p1', name: 'P One', linked: true }], lastChecked: '2026-11-02', confirmed: true,
}
const SNAP: PortalTool = {
  id: 'tool/snap', slug: 'snap', name: 'Snap', line: 'Off-chain votes.', href: 'https://snap.test', builtHere: false,
  usedBy: [{ id: 'project/p2', name: 'P Two', linked: true }], lastChecked: '2026-11-02', confirmed: true,
}

const BASE: PortalModel = {
  org: { name: 'Regen Coordination', mark: null, tagline: 'Collaborative Pathways to Regeneration', phrase: '', since: '2026', description: 'A network of networks.' },
  facts: [],
  map: { items: [], links: [], readAt: '2026-11-05T12:00:00Z' },
  hats: [], pools: [], decisions: [], also: [],
  writing: [{ title: 'A newer note', date: '2026-10-20', href: 'https://commons.example/k/a.html' }],
  view: 'public',
  calls: [], ideas: [], funding: [], documents: [], proposals: [], funds: [], jointFundraising: {},
  peopleMode: 'none', skin: 'rc', links: [{ name: 'Forum', href: 'https://forum.example' }],
  limits: { lineWarnChars: 160, staleMonths: 6, passMonths: 3 }, builtAt: '2026-11-05T12:00:00Z',
  portal: RC_SETTINGS,
}

export const PORTAL_RC_PUBLIC: PortalModel = {
  ...BASE,
  facts: [{ figure: '1', label: 'organisation' }, { figure: '1', label: 'project' }, { figure: '2', label: 'tools' }],
  projects: [P1], organisations: [X], orgLinks: [], tools: [BUILT_P1, GARDENS],
}

export const PORTAL_RC_PREVIEW: PortalModel = {
  ...BASE,
  preview: true,
  facts: [{ figure: '2', label: 'organisations' }, { figure: '2', label: 'projects' }, { figure: '3', label: 'tools' }],
  projects: [P1, P2], organisations: [X, Y],
  orgLinks: [{ from: 'organization/x', to: 'organization/y', kind: 'part_of', confirmed: false }],
  tools: [BUILT_P1, GARDENS, SNAP],
}
