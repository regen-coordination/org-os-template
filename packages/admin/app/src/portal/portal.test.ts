import { describe, it, expect } from 'vitest'
import {
  DEFAULT_SECTION_NAMES, boardName, callState, toCheck, orgConsentOnly, portalDate, portalFacts, portalLead, portalSections, publicOnly, confirmedOnly, rcFacts, withoutPeople,
  type PortalDocument, type PortalModel, type PortalOrganisation, type PortalProject, type PortalPerson, type PortalProposal, type PortalTool,
} from './portal.ts'
import { PORTAL_FIXTURE, PORTAL_PUBLIC, PORTAL_RECORDS } from '../test/fixtures/house/portal.ts'
import { FIXTURE_SOURCE } from '../viewAs/visibility.ts'
import { PORTAL_RC_PREVIEW, PORTAL_RC_PUBLIC } from '../test/fixtures/house/portalRc.ts'
import { PORTAL_NETWORK_MEMBERS } from '../test/fixtures/house/portalNetwork.ts'
import type { PortalViewId } from './settings.ts'
import { FIXED_NOW } from '../test/fixtures/parts.ts'

const RC_NOW = new Date('2026-11-05T12:00:00Z')

const names = (m: PortalModel) => portalSections(m).map(s => `${s.no} ${s.name}`)

describe('portalSections (§12.4)', () => {
  it('all present → 01 Who holds what, 02 What we fund, 03 Treasury, 04 Decisions, 05 Writing', () => {
    expect(names(PORTAL_PUBLIC)).toEqual(['01 Who holds what', '02 What we fund', '03 Treasury', '04 Decisions', '05 Writing'])
    expect(portalSections(PORTAL_PUBLIC).map(s => s.id)).toEqual(['who', 'fund', 'treasury', 'decisions', 'writing'])
  })

  it('sections renumber: no pools, no decisions → 01 Who holds what, 02 Treasury, 03 Writing', () => {
    expect(names({ ...PORTAL_PUBLIC, pools: [], decisions: [] })).toEqual(['01 Who holds what', '02 Treasury', '03 Writing'])
  })

  it('a section with nothing public is absent: no hats, no treasury, no writing', () => {
    const { treasury: _, ...noTreasury } = PORTAL_PUBLIC
    expect(names({ ...noTreasury, hats: [], writing: [] })).toEqual(['01 What we fund', '02 Decisions'])
  })

  it('takes the org’s names for its sections over DAO-OS’s defaults (E-30); a blank one keeps the default', () => {
    const renamed = { ...PORTAL_PUBLIC, sectionNames: { who: 'Our roles', fund: 'Grants', writing: '  ' } }
    expect(names(renamed)).toEqual(['01 Our roles', '02 Grants', '03 Treasury', '04 Decisions', '05 Writing'])
    expect(DEFAULT_SECTION_NAMES.decisions).toBe('Decisions')
  })
})

describe('portalFacts (§12.2, E-31)', () => {
  it('computes the facts from the model: the treasury’s threshold of its signers, its chains, the public pools', () => {
    expect(portalFacts(PORTAL_PUBLIC)).toEqual([
      { figure: '4 of 8', label: 'signers move funds' },
      { figure: '7', label: 'chains, one treasury' },
      { figure: '2', label: 'grant pools' },
    ])
  })

  it('drops a fact whose source is absent, and says one in the singular', () => {
    const { treasury: _, ...noTreasury } = PORTAL_PUBLIC
    expect(portalFacts({ ...noTreasury, pools: PORTAL_PUBLIC.pools.slice(0, 1) })).toEqual([{ figure: '1', label: 'grant pool' }])
    expect(portalFacts({ ...PORTAL_PUBLIC, pools: [], treasury: { ...PORTAL_PUBLIC.treasury!, chains: ['eip155:42220'] } }))
      .toEqual([{ figure: '4 of 8', label: 'signers move funds' }, { figure: '1', label: 'chain, one treasury' }])
    expect(portalFacts({ ...noTreasury, pools: [] })).toEqual([])
  })

  it('the fixture holds no hand-written fact: its facts are portalFacts of itself', () => {
    expect(PORTAL_FIXTURE.facts).toEqual(portalFacts(PORTAL_FIXTURE))
    expect(PORTAL_PUBLIC.facts).toEqual(portalFacts(PORTAL_PUBLIC))
  })
})

describe('publicOnly (rule 6): fails closed', () => {
  const ids = (m: PortalModel) => ({
    nodes: m.map.items.map(d => d.item.id), pools: m.pools.map(p => p.id), decisions: m.decisions.map(d => d.id),
    hats: m.hats.length, writing: m.writing.length, note: m.openNote?.id ?? null,
  })

  it('a members-level pool or decision is dropped, by its own record', () => {
    expect(PORTAL_FIXTURE.pools.map(p => p.name)).toContain('Steward stipends')
    const stipends = PORTAL_FIXTURE.pools.find(p => p.name === 'Steward stipends')!
    // the pool's record is its own: no map node shares its id
    expect(PORTAL_FIXTURE.map.items.some(d => d.item.id === stipends.id)).toBe(false)
    expect(PORTAL_RECORDS).toContainEqual({ id: stipends.id, facts: { visibility: 'members' } })
    expect(PORTAL_FIXTURE.decisions.map(d => d.id)).toContain('DR-2026-012')
    const out = publicOnly(PORTAL_FIXTURE, PORTAL_RECORDS)
    expect(out.pools.map(p => p.name)).toEqual(['Network Projects', 'Local Starter'])
    expect(out.decisions.map(d => d.id)).toEqual(['DR-2026-010', 'DR-2026-011', 'DR-2026-009'])
  })

  it('publicOnly(model, []) drops every pool, decision and map node that names a record, and the note with them', () => {
    const out = publicOnly(PORTAL_PUBLIC, [])
    expect(ids(out)).toEqual({ nodes: [], pools: [], decisions: [], hats: 0, writing: 0, note: null })
    expect(out.map.links).toEqual([])
    expect(out.facts).toEqual([{ figure: '4 of 8', label: 'signers move funds' }, { figure: '7', label: 'chains, one treasury' }])
  })

  it('an entry whose id raw does not hold is dropped: unknown is not public', () => {
    const records = PORTAL_RECORDS.filter(r => !['DR-2026-011', 'system:network-projects'].includes((r as { id: string }).id))
    const out = publicOnly(PORTAL_PUBLIC, records)
    expect(out.decisions.map(d => d.id)).toEqual(['DR-2026-010', 'DR-2026-009'])
    expect(out.pools.map(p => p.name)).toEqual(['Local Starter'])
    expect(out.map.items.map(d => d.item.id)).not.toContain('system:network-projects')
  })

  it('a record with no visibility is members-level (the default), so what it names is dropped', () => {
    const records = PORTAL_RECORDS.map(r => ((r as { id: string }).id === 'DR-2026-011' ? { id: 'DR-2026-011' } : r))
    expect(publicOnly(PORTAL_PUBLIC, records).decisions.map(d => d.id)).toEqual(['DR-2026-010', 'DR-2026-009'])
  })

  it('an entry with no id is not a record and is kept: a hat read from the chain, a page listed without one', () => {
    const model = { ...PORTAL_PUBLIC, hats: PORTAL_PUBLIC.hats.map(({ id: _, ...h }) => h), writing: PORTAL_PUBLIC.writing.map(({ id: _, ...w }) => w) }
    const out = publicOnly(model, [])
    expect(out.hats).toEqual(model.hats)
    expect(out.writing).toEqual(model.writing)
  })

  it('a map node and its record each have a say, and the stricter wins', () => {
    const first = PORTAL_PUBLIC.map.items[0]!
    const marked = (visibility: string) => ({ ...first, item: { ...first.item, facts: { ...first.item.facts, visibility } } })
    const withNode = (d: typeof first) => ({ ...PORTAL_PUBLIC, map: { ...PORTAL_PUBLIC.map, items: [d] } })
    const recordAs = (visibility: string) => PORTAL_RECORDS.map(r => ((r as { id: string }).id === first.item.id ? { id: first.item.id, facts: { visibility } } : r))
    const kept = (d: typeof first, records: unknown[]) => publicOnly(withNode(d), records).map.items.length === 1
    expect(kept(first, recordAs('public'))).toBe(true) // the node carries no mark: its record decides
    expect(kept(marked('members'), recordAs('public'))).toBe(false) // the node's own mark is stricter
    expect(kept(marked('public'), recordAs('members'))).toBe(false) // the record's is stricter
    expect(kept(marked('hat:treasury'), recordAs('public'))).toBe(false)
    expect(kept(marked('public'), recordAs('public'))).toBe(true)
    // L5's source reads an item's own top-level visibility first: the node's say goes through the same reader
    const l5 = { ...FIXTURE_SOURCE, visibilityOf: (x: unknown) => {
      const own = (x as { visibility?: unknown }).visibility
      return own === 'members' ? { level: 'members' as const } : FIXTURE_SOURCE.visibilityOf(x)
    } }
    expect(publicOnly(withNode({ ...first, item: { ...first.item, visibility: 'members' } as typeof first.item }), recordAs('public'), l5).map.items).toEqual([])
  })

  it('a members-level map node goes, and every link that touches it', () => {
    const out = publicOnly(PORTAL_FIXTURE, PORTAL_RECORDS)
    expect(out.map.items.map(d => d.item.name)).not.toContain('Steward stipends')
    expect(out.map.links.some(k => k.to === 'system:steward-stipends' || k.from === 'system:steward-stipends')).toBe(false)
    expect(PORTAL_FIXTURE.map.links.some(k => k.to === 'system:steward-stipends')).toBe(true)
  })

  it('counts nothing it dropped: the facts are computed again from what is left', () => {
    expect(PORTAL_FIXTURE.facts.find(f => f.label === 'grant pools')!.figure).toBe('3')
    expect(publicOnly(PORTAL_FIXTURE, PORTAL_RECORDS).facts.find(f => f.label === 'grant pools')!.figure).toBe('2')
  })

  it('the open-decisions note goes with its decision', () => {
    const records = PORTAL_RECORDS.map(r => ((r as { id: string }).id === 'DR-2026-010' ? { id: 'DR-2026-010', facts: { visibility: 'members' } } : r))
    const out = publicOnly(PORTAL_FIXTURE, records)
    expect(out.decisions.map(d => d.id)).not.toContain('DR-2026-010')
    expect(out.openNote).toBeUndefined()
    expect(publicOnly(PORTAL_FIXTURE, PORTAL_RECORDS).openNote?.id).toBe('DR-2026-010')
  })

  it('changes nothing on a public model given the public records it was read from', () => {
    expect(publicOnly(PORTAL_PUBLIC, PORTAL_RECORDS)).toEqual(PORTAL_PUBLIC)
  })
})

describe('the portal’s words', () => {
  it('writes each lead from the records unless the org wrote its own', () => {
    expect(portalLead(PORTAL_PUBLIC, 'fund')).toBe('Two grant pools, each with what it funds and the address its funds are held at.')
    expect(portalLead(PORTAL_PUBLIC, 'treasury')).toBe('One Safe, the same address on every chain the DAO uses. No single person can move its funds.')
    expect(portalLead({ ...PORTAL_PUBLIC, leads: { fund: 'Where our grants come from.' } }, 'fund')).toBe('Where our grants come from.')
  })

  it('on a network, Writing does not say "the DAO" and Funding does not say "Open" over a closed call', () => {
    expect(portalLead(PORTAL_PUBLIC, 'writing')).toBe('What the DAO has published, newest first.')
    const network: PortalModel = { ...PORTAL_PUBLIC, projects: [] }
    expect(portalLead(network, 'writing')).toBe('What the commons has already published, newest first.')
    expect(portalLead(network, 'funding')).toBe('How we fundraise together: the shared container under discussion, the proposals being prepared, and the calls they answer.')
  })

  it('the Funding section is drawn for kept calls, proposals or joint rows, and not otherwise (against `now`)', () => {
    const now = new Date('2026-10-17T12:00:00Z')
    const call = (closeDate: string, isOpen = false) => ({ id: 'opportunity/c', title: 'C', funder: 'X', url: '', closeDate, isOpen, fits: [] })
    const base: PortalModel = { ...PORTAL_PUBLIC, projects: [], funding: [], proposals: [], jointFundraising: {} }
    const has = (m: PortalModel) => portalSections(m, now).some(s => s.id === 'funding')
    expect(has({ ...base, funding: [call('2026-10-01')] })).toBe(true)
    expect(has({ ...base, funding: [call('2026-08-01')] })).toBe(false)
    expect(has({ ...base, funding: [call('2026-08-01'), call('2026-01-01', true)] })).toBe(true)
    expect(has({ ...base, funding: [call('2026-08-01')], proposals: [{ id: 'proposal/p', title: 'P', line: '', status: 'idea', opportunity: { id: 'opportunity/c', name: 'C', linked: false }, centredOn: [], partners: [], proposer: null, contributors: [], confirmed: true }] })).toBe(true)
    expect(has({ ...base, jointFundraising: { proposedContainer: { ref: { id: 'organization/rc', name: 'RC', linked: false }, note: '' } } })).toBe(true)
    expect(has(base)).toBe(false)
  })

  it('callState: 29, 30 and 31 days; a closed call with a future date, or none, is kept', () => {
    const now = new Date('2026-10-17T12:00:00Z')
    expect(callState({ isOpen: false, closeDate: '2026-09-18' }, now)).toBe('just-closed')
    expect(callState({ isOpen: false, closeDate: '2026-09-17' }, now)).toBe('just-closed')
    expect(callState({ isOpen: false, closeDate: '2026-09-16' }, now)).toBe('dropped')
    expect(callState({ isOpen: false, closeDate: '2026-11-01' }, now)).toBe('kept')
    expect(callState({ isOpen: false }, now)).toBe('kept')
    expect(callState({ isOpen: true, closeDate: '2026-01-01' }, now)).toBe('kept')
  })

  it('dates a decision as a calendar day with its year, whatever the time zone', () => {
    expect(portalDate('2026-09-28')).toBe('28 Sep 2026')
    expect(portalDate('2026-10-08T23:30:00Z')).toBe('8 Oct 2026')
    expect(portalDate('soon')).toBe('soon')
  })
})

const person = (name: string, confirmed: boolean, extra: Partial<PortalPerson> = {}): PortalPerson => ({ name, role: 'participant', confirmed, ...extra })
const project = (slug: string, over: Partial<PortalProject> = {}): PortalProject => ({
  id: `project/${slug}`, slug, name: slug.toUpperCase(), line: 'A line.', home: { id: 'org/a', name: 'Org A', linked: true },
  status: 'active', lead: { ...person('Lea', true), role: 'lead' }, contact: 'x@y.z', participants: [], othersCount: 0,
  links: [], linear: [], connections: [], lastChecked: '2026-11-01', sources: [], confirmed: true, ...over,
})
const withProjects = (projects: PortalProject[], more: Partial<PortalModel> = {}): PortalModel => ({ ...PORTAL_PUBLIC, projects, ...more })
const node = (id: string, name: string, kind: string) => ({ item: { id, kind, name }, facts: '', states: [] as never[] })

describe('the project sections', () => {
  it('orders the network’s sections after decisions: network, funding, docs; no Calls, Ideas or Writing section', () => {
    const call = { id: 'c', name: 'Call', host: 'H', cadence: 'weekly', timezone: 'UTC', forWhom: 'all', join: { href: 'https://x' }, confirmed: true }
    const idea = { id: 'i', title: 'T', home: { id: 'org/a', name: 'Org A', linked: true }, stage: 'idea' as const, homeStatus: 'surfaced', proposer: null, confirmed: true }
    const m = withProjects([project('a')], {
      hats: [], pools: [], decisions: [], treasury: undefined, calls: [call], ideas: [idea],
      funding: [{ id: 'f', title: 'F', funder: 'X', url: 'https://x', fits: [] }],
      documents: [{ id: 'document/d', title: 'D', kind: 'doc', url: 'https://d.example', access: 'open' }],
    })
    expect(portalSections(m).map(s => s.id)).toEqual(['network', 'funding', 'docs', 'participate'])
    expect(names(m)).toEqual(['01 Network', '02 Funding', '03 Docs & artifacts', '04 Ways to participate'])
    // the nav's words: Ways to participate is "Participate" there
    expect(portalSections(m).map(s => s.nav)).toEqual(['Network', 'Funding', 'Docs & artifacts', 'Participate'])
    expect(portalLead(m, 'docs')).toBe('The documents, boards and repositories the work lives in.')
    expect(portalLead(m, 'participate')).toBe('Where to show up and how to join: the calls, and the doors each group keeps open.')
    // Docs & artifacts replaces Writing: a model that carries documents draws no Writing, even with none to list
    expect(portalSections({ ...m, documents: [] }).map(s => s.id)).toEqual(['network', 'funding', 'participate'])
  })

  it('Ways to participate is last, numbered without a gap, and only with a call or a way in to show', () => {
    const call = { id: 'call/c', name: 'Call', host: 'H', cadence: 'weekly', timezone: 'UTC', forWhom: 'all', join: { href: 'https://x' }, confirmed: true }
    const org = (wayIn?: { label: string; href: string }) => ({ id: 'organization/a', name: 'A', line: '', projects: [], ...(wayIn ? { wayIn } : {}) })
    const base = withProjects([project('a')], { hats: [], pools: [], decisions: [], treasury: undefined, writing: [], documents: [] })
    expect(portalSections(base).map(s => s.id)).toEqual(['network'])
    expect(portalSections({ ...base, calls: [], organisations: [org()] }).map(s => s.id)).toEqual(['network'])
    expect(names({ ...base, calls: [call] })).toEqual(['01 Network', '02 Ways to participate'])
    expect(names({ ...base, organisations: [org({ label: 'Site', href: 'https://a.example' })] })).toEqual(['01 Network', '02 Ways to participate'])
    // the org's own name for it reaches the nav too
    expect(portalSections({ ...base, calls: [call], sectionNames: { participate: 'Join us' } }).map(s => [s.name, s.nav])).toEqual([['Network', 'Network'], ['Join us', 'Join us']])
  })

  it('leaves DAO fixtures unchanged', () => {
    expect(portalSections(PORTAL_PUBLIC).map(s => s.id)).toEqual(['who', 'fund', 'treasury', 'decisions', 'writing'])
    expect(publicOnly(PORTAL_PUBLIC, PORTAL_RECORDS)).toEqual({ ...PORTAL_PUBLIC, view: 'public' })
  })

  it('no section says zero', () => {
    const m = { ...PORTAL_PUBLIC, projects: [], organisations: [], calls: [], ideas: [], funding: [] }
    expect(portalSections(m).map(s => s.id)).toEqual(['who', 'fund', 'treasury', 'decisions', 'writing'])
    // with none, no Network section at all
    for (const projects of [[], undefined]) expect(portalSections({ ...PORTAL_PUBLIC, projects }).map(x => x.id)).not.toContain('network')
    expect(portalSections(withProjects([project('a')])).map(x => x.id)).toContain('network')
  })

  it('confirmedOnly drops unconfirmed projects, calls and ideas', () => {
    const call = { id: 'c', name: 'C', host: 'H', cadence: 'w', timezone: 'UTC', forWhom: 'all', join: { ask: 'Lea' }, confirmed: true }
    const idea = { id: 'i', title: 'T', home: { id: 'org/a', name: 'Org A', linked: true }, stage: 'idea' as const, homeStatus: 'surfaced', proposer: null }
    const out = confirmedOnly(withProjects([project('a'), project('b', { confirmed: false })], {
      calls: [call, { ...call, id: 'c2', confirmed: false }], ideas: [{ ...idea, confirmed: true }, { ...idea, id: 'i2', confirmed: false }],
    }))
    expect(out.projects!.map(p => p.slug)).toEqual(['a'])
    expect(out.calls!.map(c => c.id)).toEqual(['c'])
    expect(out.ideas!.map(i => i.id)).toEqual(['i'])
    expect(out.view).toBe('public')
  })

  it('confirmedOnly counts unconfirmed participants, and a withdrawn one like them', () => {
    const out = confirmedOnly(withProjects([project('a', { participants: [person('Yes', true), person('No1', false), person('No2', false)] }),
      project('b', { participants: [person('Gone', true, { withdrawn: true })], othersCount: 1 })]))
    expect(out.projects![0]!.participants!.map(p => p.name)).toEqual(['Yes'])
    expect(out.projects![0]!.othersCount).toBe(2)
    expect(out.projects![1]!.participants).toEqual([])
    expect(out.projects![1]!.othersCount).toBe(2)
  })

  it('confirmedOnly nulls an unconfirmed proposer', () => {
    const idea = { id: 'i', title: 'T', home: { id: 'org/a', name: 'Org A', linked: true }, stage: 'idea' as const, homeStatus: 'surfaced', confirmed: true }
    const out = confirmedOnly({ ...PORTAL_PUBLIC, ideas: [{ ...idea, proposer: { ...person('P', false), role: 'proposer' } }] })
    expect(out.ideas![0]!.proposer).toBeNull()
  })

  const secret = (m: PortalModel) => JSON.stringify(m)

  it('drops ids of unconfirmed projects from organisations', () => {
    const home = { id: 'organization/a', name: 'Org A', linked: true }
    const out = confirmedOnly(withProjects([project('a', { home }), project('hidden-b', { name: 'HIDDENNAME', confirmed: false, home })], {
      organisations: [{ id: 'organization/a', name: 'Org A', line: 'l', projects: ['project/a', 'project/hidden-b'] }],
    }))
    expect(out.organisations![0]!.projects).toEqual(['project/a'])
    expect(secret(out)).not.toContain('hidden-b')
  })

  it('confirmedOnly lists only the organisations something kept refers to, as the server does, and keeps no count for the rest', () => {
    const org = (slug: string, extra = {}) => ({ id: `organization/${slug}`, name: slug.toUpperCase(), line: '', projects: [], ...extra })
    const ref = (slug: string) => ({ id: `organization/${slug}`, name: slug.toUpperCase(), linked: true })
    const call = { id: 'call/c', name: 'C', host: 'HOST', hostId: 'organization/host', cadence: 'w', timezone: 'UTC', forWhom: 'all', join: { ask: 'x' }, confirmed: true }
    const out = confirmedOnly(withProjects([
      project('a', { home: ref('home') }),
      project('hidden', { home: ref('only-hidden'), confirmed: false }),
    ], {
      org: { ...PORTAL_PUBLIC.org, name: 'OWN' },
      organisations: [org('own'), org('home', { partOf: ref('parent') }), org('parent'), org('only-hidden'), org('host'), org('joined'), org('drafty'), org('linked')],
      calls: [call],
      orgLinks: [{ from: 'organization/linked', to: 'organization/home', kind: 'member_of', confirmed: true },
        { from: 'organization/drafty', to: 'organization/home', kind: 'collaborates_with', confirmed: false }],
      people: [{ id: 'person-1', name: 'Ana', confirmed: true, memberOf: ['organization/joined'], roles: [] },
        { id: 'person-2', name: 'Bo', confirmed: false, memberOf: ['organization/only-hidden', 'organization/home'], roles: [] }],
    }))
    expect(out.organisations!.map(o => o.id)).toEqual(['own', 'home', 'parent', 'host', 'joined', 'linked'].map(s => `organization/${s}`))
    expect(out.othersOn).toEqual({ 'organization/home': 1 })
  })

  it('drops connections to unconfirmed projects, and fits, cameFrom and movingTo', () => {
    const ref = { id: 'project/hidden-b', name: 'HIDDENNAME', linked: true }
    const out = confirmedOnly(withProjects([
      project('a', { connections: [{ kind: 'uses', to: ref, source: 's' }, { kind: 'funds', to: { id: 'org/z', name: 'Z', linked: true }, source: 's' }], movingTo: ref, cameFrom: ref }),
      project('hidden-b', { name: 'HIDDENNAME', confirmed: false }),
    ], { funding: [{ id: 'f', title: 'F', funder: 'X', url: 'https://x', fits: [ref, { id: 'project/a', name: 'A', linked: true }] }] }))
    expect(out.projects![0]!.connections.map(c => c.to.id)).toEqual(['org/z'])
    expect(out.projects![0]!.movingTo).toBeUndefined()
    expect(out.projects![0]!.cameFrom).toBeUndefined()
    expect(out.funding![0]!.fits.map(r => r.id)).toEqual(['project/a'])
    expect(secret(out)).not.toContain('hidden-b')
    expect(secret(out)).not.toContain('HIDDENNAME')
  })

  it('drops hatchedFrom of an unconfirmed idea', () => {
    const idea = { id: 'i', title: 'SECRETIDEA', home: { id: 'org/a', name: 'Org A', linked: true }, stage: 'project' as const, homeStatus: 'hatched', proposer: null, confirmed: false }
    const out = confirmedOnly(withProjects([project('a', { hatchedFrom: { title: 'SECRETIDEA' } }), project('b', { hatchedFrom: { title: 'Other' } })], { ideas: [idea] }))
    expect(out.projects![0]!.hatchedFrom).toBeUndefined()
    expect(out.projects![1]!.hatchedFrom).toEqual({ title: 'Other' })
    expect(secret(out)).not.toContain('SECRETIDEA')
  })

  it('withdrawn lead and proposer are unnamed', () => {
    const idea = { id: 'i', title: 'T', home: { id: 'org/a', name: 'Org A', linked: true }, stage: 'idea' as const, homeStatus: 'surfaced', confirmed: true }
    const out = confirmedOnly(withProjects([project('a', { lead: { ...person('Lea', true, { withdrawn: true }), role: 'lead' } })], {
      ideas: [{ ...idea, proposer: { ...person('P', true, { withdrawn: true }), role: 'proposer' } }],
    }))
    expect(out.projects![0]!.lead).toBeNull()
    expect(out.ideas![0]!.proposer).toBeNull()
  })

  const proposal = (id: string, over: Partial<PortalProposal> = {}): PortalProposal => ({
    id: `proposal/${id}`, title: id.toUpperCase(), line: 'A bid.', status: 'idea',
    opportunity: { id: 'opportunity/o', name: 'O', linked: true }, centredOn: [], partners: [],
    proposer: { ...person('Pat', true), role: 'proposer' }, contributors: [], confirmed: true, ...over,
  })

  it('confirmedOnly drops unconfirmed proposals and every link to them; unnames an unconfirmed proposer', () => {
    const out = confirmedOnly(withProjects([project('a')], {
      proposals: [proposal('kept', { proposer: { ...person('Shy', false), role: 'proposer' } }), proposal('hidden-p', { title: 'HIDDENBID', confirmed: false })],
    }))
    expect(out.proposals!.map(p => p.id)).toEqual(['proposal/kept'])
    expect(out.proposals![0]!.proposer).toBeNull()
    expect(secret(out)).not.toMatch(/hidden-p|HIDDENBID/)
  })

  it('confirmedOnly drops unnamed contributors and counts them; drops what a proposal is centred on when it is not shown', () => {
    const hidden = { id: 'project/hidden-b', name: 'HIDDENNAME', linked: true }
    const out = confirmedOnly(withProjects([project('a'), project('hidden-b', { name: 'HIDDENNAME', confirmed: false })], {
      proposals: [proposal('p', {
        centredOn: [{ id: 'project/a', name: 'A', linked: true }, hidden],
        contributors: [{ ...person('Yes', true), role: 'contributor' }, { ...person('No', false), role: 'contributor' }, { ...person('Gone', true, { withdrawn: true }), role: 'contributor' }],
      })],
    }))
    const p = out.proposals![0]!
    expect(p.centredOn.map(r => r.id)).toEqual(['project/a'])
    expect(p.contributors!.map(c => c.name)).toEqual(['Yes'])
    expect(p.othersCount).toBe(2)
    expect(secret(out)).not.toMatch(/HIDDENNAME|"No"|Gone/)
  })

  it('confirmedOnly drops group-only documents, and a document’s link to an entry not shown', () => {
    const doc = (id: string, over: Partial<PortalDocument> = {}): PortalDocument => ({ id: `document/${id}`, title: id, kind: 'doc', url: `https://${id}.example`, access: 'open', ...over })
    const out = confirmedOnly(withProjects([project('a'), project('hidden-b', { name: 'HIDDENNAME', confirmed: false })], {
      documents: [
        doc('open-a', { of: { id: 'project/a', name: 'A', linked: true } }),
        doc('secret-board', { access: 'group' }),
        doc('of-hidden', { of: { id: 'project/hidden-b', name: 'HIDDENNAME', linked: true } }),
      ],
    }))
    expect(out.documents!.map(d => [d.id, d.of?.id])).toEqual([['document/open-a', 'project/a'], ['document/of-hidden', undefined]])
    expect(secret(out)).not.toMatch(/secret-board|HIDDENNAME/)
  })

  it('confirmedOnly: org links keep only confirmed ones with both ends shown, and through loses what it may not name', () => {
    const orgs = ['a', 'b', 'c'].map(x => ({ id: `organization/${x}`, name: x.toUpperCase(), line: '', projects: [] }))
    const link = (from: string, to: string, over: Record<string, unknown> = {}) => ({ from: `organization/${from}`, to: `organization/${to}`, kind: 'collaborates_with' as const, confirmed: true, ...over })
    const out = confirmedOnly(withProjects([project('a'), project('hidden-b', { name: 'HIDDENNAME', confirmed: false })], {
      organisations: orgs,
      orgLinks: [
        link('a', 'b', { through: ['project/a', 'project/hidden-b'] }),
        link('a', 'c', { confirmed: false }),
        link('b', 'z'), // z is not shown
        link('a', 'c', { kind: 'member_of', through: ['project/hidden-b'] }),
      ],
    }))
    expect(out.orgLinks).toEqual([
      { from: 'organization/a', to: 'organization/b', kind: 'collaborates_with', through: ['project/a'], confirmed: true },
      { from: 'organization/a', to: 'organization/c', kind: 'member_of', confirmed: true },
    ])
    expect(JSON.stringify(out)).not.toMatch(/hidden-b|HIDDENNAME/)
  })

  it('confirmedOnly: people are named only with their yes; the rest are counted where they belong; memberOf names only shown organisations', () => {
    const member = (id: string, name: string, over: Record<string, unknown> = {}) => ({ id, name, confirmed: true, memberOf: ['organization/a'], roles: [{ on: 'project/a', role: 'lead' as const }], ...over })
    const rhcProject = project('r', { home: { id: 'organization/reeds-hearthold-commons', name: 'RHC', linked: true } })
    const out = confirmedOnly(withProjects([project('a'), rhcProject], {
      organisations: [{ id: 'organization/a', name: 'A', line: '', projects: [] }, { id: 'organization/reeds-hearthold-commons', name: 'RHC', line: '', projects: [] }],
      people: [
        member('person-1', 'Yes', { memberOf: ['organization/a', 'organization/gone'] }),
        member('person-2', 'NOPE', { confirmed: false }),
        member('person-3', 'GONE', { withdrawn: true, memberOf: [], roles: [{ on: 'project/r', role: 'participant' as const }] }),
        member('person-4', 'COUNCIL', { confirmed: false, memberOf: ['organization/a'], roles: [] }),
        member('person-5', 'NOTHING', { confirmed: false, memberOf: ['organization/gone'], roles: [{ on: 'project/unknown', role: 'lead' as const }] }),
        member('person-6', 'EMPTY', { memberOf: ['organization/gone'], roles: [] }),
      ],
    }))
    expect(out.people).toEqual([member('person-1', 'Yes')])
    // NOPE: project a and organisation a; GONE: the RHC's project r; COUNCIL: organisation a only; NOTHING and EMPTY: nothing shown
    expect(out.othersOn).toEqual({ 'project/a': 1, 'organization/a': 2, 'project/r': 1 })
    expect(out.othersInRkc).toBe(3) // everyone unnamed with something shown is on rim 1 now: NOPE, GONE and COUNCIL
    expect(JSON.stringify(out)).not.toMatch(/NOPE|GONE|COUNCIL|NOTHING|EMPTY/)
  })

  it('confirmedOnly (iteration 4e): the funds — only the reviewed ones, none of a project not shown — and their owners are listed', () => {
    const fund = (id: string, of: string, confirmed: boolean) => ({ id, title: id, kind: 'safe-multisig' as const, of: { id: of, name: of, linked: true }, status: 'active' as const, line: '', sources: [], confirmed })
    const out = confirmedOnly(withProjects([project('a'), project('hidden', { confirmed: false })], {
      organisations: [{ id: 'organization/f', name: 'F', line: '', projects: [] }, { id: 'organization/g', name: 'G', line: '', projects: [] }],
      funds: [fund('fund/one', 'organization/f', true), fund('fund/draft', 'organization/g', false), fund('fund/of-hidden', 'project/hidden', true), fund('fund/of-a', 'project/a', true),
        // fail closed: an owner the model does not hold at all
        fund('fund/of-nowhere', 'project/nowhere', true), fund('fund/of-unlisted', 'organization/unlisted', true)],
    }))
    expect(out.funds!.map(f => f.id)).toEqual(['fund/one', 'fund/of-a'])
    expect(out.organisations!.map(o => o.id)).toEqual(['organization/f']) // F owns a shown fund; G only a draft one
  })

  it('confirmedOnly (iteration 4e): othersOn is an allow-list — a project’s, a proposal’s, a listed organisation’s count, nothing else', () => {
    const out = confirmedOnly(withProjects([project('a')], {
      // an "organisation" whose id is not an organisation id: before, a count keyed by it would have passed through
      organisations: [{ id: 'idea/odd', name: 'Odd', line: '', projects: [] }, { id: 'organization/a', name: 'A', line: '', projects: [] }],
      people: [
        { id: 'person-1', name: 'Yes', confirmed: true, memberOf: ['organization/a'], roles: [{ on: 'project/a', role: 'lead' as const }] },
        { id: 'person-2', name: 'ODDONE', confirmed: false, memberOf: ['idea/odd', 'organization/a'], roles: [{ on: 'project/a', role: 'participant' as const }] },
      ],
    }))
    expect(out.othersOn).toEqual({ 'project/a': 1, 'organization/a': 1 })
  })

  it('confirmedOnly keeps who joins the syncs for the named, as a yes only', () => {
    const out = confirmedOnly(withProjects([project('a')], {
      organisations: [{ id: 'organization/a', name: 'A', line: '', projects: [] }],
      people: [
        { id: 'person-1', name: 'Yes', confirmed: true, active: true, memberOf: ['organization/a'], roles: [] },
        { id: 'person-2', name: 'Quiet', confirmed: true, memberOf: ['organization/a'], roles: [] },
      ],
    }))
    expect(out.people!.map(p => [p.name, p.active])).toEqual([['Yes', true], ['Quiet', undefined]])
  })

  it('Funding is drawn for the funds alone, and its lead says they come first', () => {
    const fund = { id: 'fund/one', title: 'One', kind: 'gardens-pool' as const, of: { id: 'organization/f', name: 'F', linked: true }, status: 'paused' as const, line: '', sources: [], confirmed: true }
    const m = withProjects([project('a')], { funds: [fund], funding: [], proposals: [] })
    expect(portalSections(m).map(s => s.id)).toContain('funding')
    expect(portalLead(m, 'funding')).toMatch(/^Our own funds first/)
    expect(portalSections(withProjects([project('a')], { funding: [], proposals: [] })).map(s => s.id)).not.toContain('funding')
  })

  it('confirmedOnly counts an unnamed person whose only role is on a proposal, on that proposal', () => {
    const proposal = { id: 'proposal/p', title: 'P', line: '', status: 'idea' as const, opportunity: { id: 'opportunity/o', name: 'O', linked: true }, centredOn: [], partners: [], proposer: null, contributors: [], confirmed: true }
    const out = confirmedOnly(withProjects([project('a')], {
      organisations: [], proposals: [proposal, { ...proposal, id: 'proposal/hidden', confirmed: false }],
      people: [
        { id: 'person-1', name: 'ONLYBID', confirmed: false, memberOf: [], roles: [{ on: 'proposal/p', role: 'contributor' as const }] },
        { id: 'person-2', name: 'HIDDENBID', confirmed: false, memberOf: [], roles: [{ on: 'proposal/hidden', role: 'proposer' as const }] },
      ],
    }))
    expect(out.othersOn).toEqual({ 'proposal/p': 1 })
    expect(out.othersInRkc).toBe(1)
    expect(JSON.stringify(out)).not.toMatch(/ONLYBID|HIDDENBID|proposal\/hidden/)
  })

  it('confirmedOnly fails closed: no organisations list, or a project that is not among the kept ones, shows nothing', () => {
    const link = { from: 'organization/a', to: 'organization/b', kind: 'collaborates_with' as const, confirmed: true }
    const withoutOrgs = confirmedOnly(withProjects([project('a')], { organisations: undefined, orgLinks: [link, { ...link, to: 'project/a', kind: 'uses' as const }],
      people: [{ id: 'person-1', name: 'Yes', confirmed: true, memberOf: ['organization/a'], roles: [{ on: 'project/a', role: 'lead' as const }] }] }))
    expect(withoutOrgs.orgLinks).toEqual([]) // no organisations: no organisation end, and the project end needs its organisation end too
    expect(withoutOrgs.people![0]!.memberOf).toEqual([])
    const unknown = confirmedOnly(withProjects([project('a')], { organisations: [{ id: 'organization/a', name: 'A', line: '', projects: [] }],
      orgLinks: [{ ...link, to: 'project/nowhere', kind: 'uses' as const }, { ...link, kind: 'uses' as const, to: 'project/a' }],
      people: [{ id: 'person-1', name: 'Lone', confirmed: true, memberOf: [], roles: [{ on: 'project/nowhere', role: 'lead' as const }] }] }))
    expect(unknown.orgLinks!.map(l => l.to)).toEqual(['project/a'])
    expect(unknown.people).toEqual([]) // a named person with nothing shown is not listed
  })

  it('publicOnly applies confirmedOnly', () => {
    const out = publicOnly(withProjects([project('a'), project('b', { confirmed: false })]), PORTAL_RECORDS)
    expect(out.projects!.map(p => p.slug)).toEqual(['a'])
    expect(out.view).toBe('public')
  })
})

describe('a people-free portal, the organisation’s own yes, and tools (RC public)', () => {
  const org = (slug: string, over: Partial<PortalOrganisation> = {}): PortalOrganisation => ({ id: `organization/${slug}`, name: `Org ${slug.toUpperCase()}`, line: '', projects: [], ...over })
  const home = (slug: string) => ({ id: `organization/${slug}`, name: `Org ${slug.toUpperCase()}`, linked: true })
  const ref = (id: string) => ({ id, name: id, linked: true })
  const tool = (id: string, usedBy: string[], over: Partial<PortalTool> = {}): PortalTool => ({
    id, slug: id.split('/')[1]!, name: id, line: '', href: 'https://t.example', builtHere: false, usedBy: usedBy.map(ref), lastChecked: '2026-11-01', confirmed: true, ...over,
  })
  const doc = (id: string, of?: { id: string; name: string; linked: boolean }): PortalDocument => ({ id, title: id, kind: 'doc', url: 'https://d.example', access: 'open', ...(of ? { of } : {}) })
  const proposal = (id: string, centredOn: string[], partners: string[]): PortalProposal => ({
    id, title: id, line: '', status: 'drafting', opportunity: ref('opportunity/o'), centredOn: centredOn.map(ref), partners: partners.map(ref), proposer: null, contributors: [], confirmed: true,
  })
  const member = (id: string, memberOf: string[], on: string[]) => ({ id, name: 'Named Person-N1', confirmed: true, memberOf, roles: on.map(o => ({ on: o, role: 'lead' as const })) })

  it('withoutPeople: no lead, participants or count; independent projects and every reference to them go; people data goes', () => {
    const lead = { ...person('Named Person-N1', true), role: 'lead' as const, contact: '@n1 on the forum' }
    const m = withProjects([
      project('a', { home: home('x'), lead, contact: '@n1 on the forum', participants: [person('Pat Part-P2', true)], othersCount: 3,
        connections: [{ kind: 'uses', to: ref('project/solo'), source: '' }, { kind: 'uses', to: ref('project/b'), source: '' }] }),
      project('b', { home: home('x'), contact: 'the b forum' }),
      project('solo', { home: { independent: true, name: 'Independent' } }),
    ], {
      view: 'public',
      organisations: [org('x', { projects: ['project/a', 'project/b'] })],
      people: [member('person-1', ['organization/x'], ['project/a'])], othersOn: { 'project/a': 2 }, othersInRkc: 4,
      ideas: [{ id: 'idea/i', title: 'I', home: home('x'), stage: 'idea', homeStatus: 'surfaced', proposer: person('Named Person-N1', true), confirmed: true }],
      funding: [{ id: 'opportunity/f', title: 'F', funder: 'X', url: 'https://f.example', fits: [ref('project/solo'), ref('project/a')] }],
      tools: [tool('tool/t', ['project/solo']), tool('tool/u', ['project/solo', 'project/b']), tool('project/a', [], { builtHere: true })],
      map: { items: [node('person:p', 'P', 'person'), node('project:a', 'A', 'project')], links: [{ from: 'person:p', to: 'project:a', kind: 'lead' } as never], readAt: '' },
      documents: [doc('document/solo-notes', ref('project/solo')), doc('document/a-notes', ref('project/a')), doc('document/free')],
      proposals: [proposal('proposal/solo-bid', ['project/solo'], []), proposal('proposal/ab-bid', ['project/solo', 'project/a'], [])],
      funds: [{ id: 'fund/f', title: 'F', kind: 'safe-multisig', of: home('x'), status: 'active', line: '', signers: 3, sources: [], confirmed: true }],
      hats: [{ name: 'Council', level: 0, line: '5 wear it · elected by vote', open: false }, { name: 'Signer', level: 1, line: '1 wears it', open: false }],
    })
    const out = withoutPeople(m)
    // what is of the dropped project goes with it; what is of something kept stays
    expect(out.documents!.map(d => d.id)).toEqual(['document/a-notes', 'document/free'])
    expect(out.proposals!.map(p => [p.id, p.centredOn.map(r => r.id)])).toEqual([['proposal/ab-bid', ['project/a']]])
    // no count of people either: a fund's signers, a hat's wearers
    expect(out.funds![0]).not.toHaveProperty('signers')
    expect(out.hats.map(h => h.line)).toEqual(['elected by vote', ''])
    expect(out.projects!.map(p => p.slug)).toEqual(['a', 'b'])
    // no people-shaped key at all (M8): not an empty lead, not an empty list, not a zero count
    for (const p of out.projects!) for (const k of ['lead', 'participants', 'othersCount', 'linear']) expect(p, `${p.id} ${k}`).not.toHaveProperty(k)
    for (const p of out.proposals!) for (const k of ['proposer', 'contributors', 'othersCount']) expect(p, `${p.id} ${k}`).not.toHaveProperty(k)
    expect(out.projects![0]!.contact).toBe('') // the lead's own contact goes with the lead
    expect(out.projects![1]!.contact).toBe('the b forum')
    expect(out.projects![0]!.connections.map(c => c.to.id)).toEqual(['project/b'])
    expect(out.funding![0]!.fits.map(f => f.id)).toEqual(['project/a'])
    // a tool used only by a dropped project goes; one built here stays with no users
    expect(out.tools!.map(t => [t.id, t.usedBy.map(u => u.id)])).toEqual([['tool/u', ['project/b']], ['project/a', []]])
    expect(out.ideas![0]).not.toHaveProperty('proposer')
    expect(out.map.items.map(d => d.item.id)).toEqual(['project:a'])
    expect(out.map.links).toEqual([])
    for (const k of ['people', 'othersOn', 'othersInRkc'] as const) expect(out).not.toHaveProperty(k)
    expect(out.peopleMode).toBe('none')
    expect(out.facts).toEqual(portalFacts(out))
    expect(withoutPeople({ ...m, pools: [], facts: m.facts }).facts).toEqual(portalFacts({ ...m, pools: [] }))
    expect(JSON.stringify(out)).not.toMatch(/Named Person|Pat Part|@n1/)
    // the input is untouched
    expect(m.projects!.length).toBe(3)
  })

  it('orgConsentOnly: only the organisations that said yes, their projects, and nothing that names the others', () => {
    const m = withProjects([
      project('a', { home: home('x'), connections: [{ kind: 'collaborates_with', to: home('y'), source: '' }, { kind: 'uses', to: ref('project/b'), source: '' }], cameFrom: home('y') }),
      project('b', { home: home('y') }),
      project('c', { home: { id: 'organization/gone', name: 'Gone', linked: false } }),
      project('solo', { home: { independent: true, name: 'Independent' } }),
    ], {
      view: 'public',
      organisations: [org('x', { consented: true, partOf: home('y'), projects: ['project/a'] }), org('y', { consented: false, projects: ['project/b'] }), org('z', { projects: [] })],
      orgLinks: [{ from: 'organization/x', to: 'organization/y', kind: 'part_of', confirmed: true }, { from: 'organization/x', to: 'project/a', kind: 'uses', through: ['organization/y', 'project/a'], confirmed: true }],
      calls: [{ id: 'call/c', name: 'C', host: 'Org Y', hostId: 'organization/y', cadence: '', timezone: '', forWhom: '', join: { ask: 'Org Y' }, confirmed: true }],
      funds: [{ id: 'fund/f', title: 'F', kind: 'safe-multisig', of: home('y'), status: 'active', line: '', sources: [], confirmed: true }],
      jointFundraising: { proposedContainer: { ref: home('y'), note: 'n' }, for: home('x') },
      tools: [tool('tool/t', ['project/b']), tool('tool/u', ['project/a', 'project/b']), tool('project/b', [], { builtHere: true })],
      documents: [doc('document/y-charter', home('y')), doc('document/b-notes', ref('project/b')), doc('document/a-notes', ref('project/a'))],
      proposals: [proposal('proposal/with-y', ['project/a'], ['organization/y']), proposal('proposal/b-only', ['project/b'], ['organization/x']), proposal('proposal/a-x', ['project/a'], ['organization/x'])],
    })
    const out = orgConsentOnly(m)
    // a document of a dropped organisation or project goes; a proposal with a dropped partner, or whose centre empties, goes
    expect(out.documents!.map(d => d.id)).toEqual(['document/a-notes'])
    expect(out.proposals!.map(p => p.id)).toEqual(['proposal/a-x'])
    expect(out.organisations!.map(o => o.id)).toEqual(['organization/x'])
    expect(out.organisations![0]).not.toHaveProperty('partOf')
    // a project whose home did not say yes (or is not listed at all) goes; an independent one has no organisation to ask
    expect(out.projects!.map(p => p.slug)).toEqual(['a', 'solo'])
    expect(out.projects![0]!.connections).toEqual([])
    expect(out.projects![0]).not.toHaveProperty('cameFrom')
    expect(out.orgLinks!.map(l => [l.to, l.through])).toEqual([['project/a', ['project/a']]])
    expect(out.calls).toEqual([])
    expect(out.funds).toEqual([])
    expect(out.jointFundraising).toEqual({ for: home('x') })
    expect(out.tools!.map(t => [t.id, t.usedBy.map(u => u.id)])).toEqual([['tool/u', ['project/a']]])
    expect(JSON.stringify(out)).not.toMatch(/Org Y|organization\/y|Org Z/)
  })

  it('rcFacts: organisations, projects and tools, in the singular for one, a zero left out', () => {
    const facts = (m: Partial<PortalModel>) => rcFacts(withProjects([], m)).map(f => `${f.figure} ${f.label}`)
    expect(facts({ organisations: [org('x')], projects: [project('a')], tools: [tool('tool/t', [])] })).toEqual(['1 organisation', '1 project', '1 tool'])
    expect(facts({ organisations: [org('x'), org('y')], projects: [project('a'), project('b')], tools: [tool('tool/t', []), tool('tool/u', [])] }))
      .toEqual(['2 organisations', '2 projects', '2 tools'])
    expect(facts({ organisations: [], projects: [project('a')] })).toEqual(['1 project'])
    expect(facts({ organisations: undefined, projects: [], tools: undefined })).toEqual([])
  })
})

describe('the rc sections (spec 2026-11-12 §5): Projects, Tooling, Organisations; the board named Network', () => {
  it('drawn only when listed in views, in the views\' order, numbered, with their names', () => {
    expect(portalSections(PORTAL_RC_PUBLIC, RC_NOW).map(s => [s.no, s.id, s.name, s.nav])).toEqual([
      ['01', 'projects', 'Projects', 'Projects'], ['02', 'tooling', 'Tooling', 'Tooling'], ['03', 'organisations', 'Organisations', 'Organisations'],
    ])
    const only = (views: PortalViewId[]) => portalSections({ ...PORTAL_RC_PUBLIC, portal: { ...PORTAL_RC_PUBLIC.portal!, views } }, RC_NOW).map(s => s.id)
    expect(only(['board', 'organisations', 'projects'])).toEqual(['organisations', 'projects'])
    expect(only(['board'])).toEqual([])
    // a section with nothing in it is absent
    expect(portalSections({ ...PORTAL_RC_PUBLIC, tools: [] }, RC_NOW).map(s => s.id)).toEqual(['projects', 'organisations'])
  })
  it('the RHC\'s sections are unchanged', () => {
    expect(portalSections(PORTAL_NETWORK_MEMBERS, FIXED_NOW).map(s => s.id)).toEqual(['network', 'funding', 'docs', 'participate'])
  })
  it('each has a one-sentence lead', () => {
    for (const id of ['projects', 'tooling', 'organisations'] as const) {
      const lead = portalLead(PORTAL_RC_PUBLIC, id)
      expect(lead, id).toMatch(/^[A-Z][^.]*\.$/)
    }
  })
  it('the board is Network in the rc skin (or the org\'s own name for its network), else as before', () => {
    expect(boardName(PORTAL_RC_PUBLIC)).toBe('Network')
    expect(boardName({ ...PORTAL_RC_PUBLIC, sectionNames: { network: 'The network' } })).toBe('The network')
    expect(boardName(PORTAL_NETWORK_MEMBERS)).toBe('How these projects connect')
    expect(boardName({ ...PORTAL_NETWORK_MEMBERS, sectionNames: { network: 'Map' } })).toBe('How these projects connect')
  })
  it('toCheck: only where the unconfirmed show; a last check older than staleMonths before builtAt, or none; never the clock', () => {
    const preview = PORTAL_RC_PREVIEW
    const at = (builtAt: string | undefined, staleMonths = 6) => ({ ...preview, builtAt, limits: { lineWarnChars: 160, staleMonths, passMonths: 3 } })
    expect(toCheck('2026-11-01', at('2027-05-01T23:59:00Z'))).toBe(false)
    expect(toCheck('2026-11-01', at('2027-05-02T00:00:00Z'))).toBe(true)
    expect(toCheck('2026-08-31', at('2027-02-28T10:00:00Z'))).toBe(false) // 31 Aug + 6 months: the end of February
    expect(toCheck('2026-08-31', at('2027-03-01T00:00:00Z'))).toBe(true)
    expect(toCheck('2026-11-01', at('2027-05-02T00:00:00Z', 12))).toBe(false)
    expect(toCheck('', at('2026-11-05T00:00:00Z'))).toBe(true)
    expect(toCheck('not a date', at('2026-11-05T00:00:00Z'))).toBe(true)
    expect(toCheck('2020-01-01', at(undefined))).toBe(false) // no build day, nothing to tell it against
    expect(toCheck('2020-01-01', { ...at('2027-01-01T00:00:00Z'), limits: undefined })).toBe(true) // the default, 6 months
    expect(toCheck('2020-01-01', { ...PORTAL_RC_PUBLIC, builtAt: '2027-01-01T00:00:00Z' })).toBe(false) // public
    expect(toCheck('', { ...PORTAL_RC_PUBLIC })).toBe(false)
  })
})
