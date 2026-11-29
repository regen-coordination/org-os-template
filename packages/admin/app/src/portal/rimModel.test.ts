import { describe, it, expect } from 'vitest'
import { JOINT_ID, PEOPLE_ID, peopleNode, fundsOf, groupOf, peopleHeads, personHoldings, rimAnchors, rimModel, type RimModel } from './rimModel.ts'
import { confirmedOnly, type PortalModel } from './portal.ts'
import { PORTAL_RIM_MEMBERS, PORTAL_RIM_PUBLIC } from '../test/fixtures/house/portalRim.ts'
import { RKC_SETTINGS } from '../test/fixtures/house/portalNetwork.ts'

const RC = 'organization/reeds-cooperations'
const RHC = 'organization/reeds-hearthold-commons'
const COMMONS = 'organization/reeds-commons'
const link = (rim: RimModel, a: string, b: string) => rim.links.find(l => (l.from === a && l.to === b) || (l.from === b && l.to === a))
const node = (rim: RimModel, id: string) => [rim.centre, ...rim.rim1, ...rim.rim2].find(n => n.id === id)

describe('rimModel: the bridges, its people among them (iteration 4n, R75)', () => {
  it('rim 1 is the part_of parent, its people, the joint fundraising and the container proposed for it — in that order', () => {
    for (const m of [PORTAL_RIM_MEMBERS, PORTAL_RIM_PUBLIC]) {
      const rim = rimModel(m)
      expect(rim.centre).toMatchObject({ name: 'Reeds Hearthold Commons', facts: m.view === 'members' ? '8 projects · its call' : '2 projects' })
      expect(rim.rim1.map(n => n.id), m.view).toEqual([RC, PEOPLE_ID, JOINT_ID, COMMONS])
      expect(rim.rim1.some(n => n.kind === 'project' || (n.kind as string) === 'person')).toBe(false)
    }
    const rim = rimModel(PORTAL_RIM_MEMBERS)
    expect(link(rim, rim.centre.id, RC)).toMatchObject({ kind: 'part_of', edge: 'part of', dashed: false, quiet: false })
    // its people: one node, "People of the RHC", counting the active; the line to it dotted (the people's)
    expect(node(rim, PEOPLE_ID)).toMatchObject({ kind: 'people', name: peopleNode(RKC_SETTINGS.short!), facts: '6 active', rim: 1 })
    expect(link(rim, rim.centre.id, PEOPLE_ID)).toMatchObject({ edge: 'its people', person: true, dashed: false, quiet: false })
    // the fundraising: dashed while the proposals are only ideas
    expect(node(rim, JOINT_ID)).toMatchObject({ kind: 'fundraising', facts: '1 proposal', proposed: true })
    expect(link(rim, rim.centre.id, JOINT_ID)).toMatchObject({ kind: 'fundraising', edge: 'fundraising', dashed: true })
    expect(node(rim, RC)!.facts).toBe('part of')
    // the proposed container: a partner the equal of the parent, on rim 1, dashed "proposed"; the fundraising "proposed in" it
    expect(node(rim, COMMONS)).toMatchObject({ rim: 1, kind: 'organisation', proposed: true, facts: 'proposed container' })
    expect(link(rim, rim.centre.id, COMMONS)).toMatchObject({ edge: 'proposed', dashed: true, quiet: false })
    expect(link(rim, JOINT_ID, COMMONS)).toMatchObject({ edge: 'proposed in', dashed: true, quiet: false })
    expect(rim.rim2.some(n => n.id === COMMONS)).toBe(false)
  })

  it('rim 2 is what a record ties to a bridge: RC’s organisation links, the container’s partner, what the fundraising is with', () => {
    const rim = rimModel(PORTAL_RIM_MEMBERS)
    expect(rim.rim2.map(n => n.id)).toEqual([
      'organization/reach-guild', 'organization/grove', 'organization/brook-cooperative', 'organization/meadow-lab', 'project/furrow-commons', 'project/willow',
      'organization/summerfield',
    ])
    // RC's: Reach Guild and Grove "member", Brook "works with", solid (the records are confirmed)
    expect(link(rim, RC, 'organization/reach-guild')).toMatchObject({ edge: 'member', kind: 'member_of', dashed: false, quiet: false, person: false })
    expect(link(rim, RC, 'organization/grove')).toMatchObject({ edge: 'member', dashed: false })
    expect(link(rim, RC, 'organization/brook-cooperative')).toMatchObject({ edge: 'works with', kind: 'collaborates_with', dashed: false })
    // Reeds Commons → Meadow Lab, by its record (a draft: dashed), at rest
    expect(link(rim, COMMONS, 'organization/meadow-lab')).toMatchObject({ edge: 'works with', dashed: true, quiet: false })
    // what the fundraising is with: "with", a record's line now (the person's is the people's), dashed while unconfirmed
    for (const id of ['project/furrow-commons', 'project/willow']) expect(link(rim, JOINT_ID, id), id).toMatchObject({ edge: 'with', person: false, quiet: false })
    // every node of rim 2 is tied at rest to a bridge, or to a node that is
    for (const n of rim.rim2) expect(rim.links.some(l => (l.from === n.id || l.to === n.id) && !l.quiet), n.id).toBe(true)
  })

  it('the people carry one dotted line to each node of rim 2 an active person belongs to or brings, whose it is kept; none for who is not active', () => {
    const rim = rimModel(PORTAL_RIM_MEMBERS)
    const carried = rim.links.filter(l => l.from === PEOPLE_ID && l.to !== rim.centre.id)
    expect(carried.map(l => l.to).sort()).toEqual([
      'organization/brook-cooperative', 'organization/grove', 'organization/reach-guild', 'organization/summerfield', 'project/furrow-commons', 'project/willow',
    ])
    for (const l of carried) expect(l, l.to).toMatchObject({ kind: 'carried', edge: '', person: true, dashed: false, quiet: false })
    const by = (to: string) => link(rim, PEOPLE_ID, to)!
    expect([by('organization/reach-guild').by, by('organization/grove').by, by('organization/brook-cooperative').by, by('project/willow').by, by('organization/summerfield').by])
      .toEqual([['person-1'], ['person-2', 'person-5'], ['person-1', 'person-6'], ['person-2'], ['person-6']])
    // whose, in words, for the panels and the lit line
    expect(by('organization/grove').label).toBe('Ada, Max')
    // one line per node, however many carry it; never to the centre's own bridges (Kai's Reeds Cooperations, Ada's Reeds Commons)
    expect(new Set(carried.map(l => l.to)).size).toBe(carried.length)
    expect(link(rim, PEOPLE_ID, RC)).toBeUndefined()
    expect(link(rim, PEOPLE_ID, COMMONS)).toBeUndefined()
    // an organisation only a person ties in comes in by them (Summerfield, by Rae); only an active person's: Teo's Ridge Orchards does not
    expect(node(rim, 'organization/summerfield')).toMatchObject({ rim: 2, facts: '1 project' })
    for (const id of ['organization/ridge-orchards', 'organization/gable-tools', 'organization/blackthorn']) expect(node(rim, id), id).toBeUndefined()
    expect(rim.links.flatMap(l => l.by ?? [])).not.toContain('person-3')
    // no person is a node, and no line runs to one
    expect(rim.links.every(l => !l.from.startsWith('person-') && !l.to.startsWith('person-'))).toBe(true)
    // nobody active: no people's node, no line it would carry
    const none = rimModel({ ...PORTAL_RIM_MEMBERS, people: PORTAL_RIM_MEMBERS.people!.map(m => ({ ...m, active: undefined })) })
    expect(node(none, PEOPLE_ID)).toBeUndefined()
    expect(none.links.some(l => l.from === PEOPLE_ID || l.to === PEOPLE_ID)).toBe(false)
    expect(node(none, 'organization/summerfield')).toBeUndefined()
    // a withdrawn yes is no longer one who carries
    const gone = rimModel({ ...PORTAL_RIM_MEMBERS, people: PORTAL_RIM_MEMBERS.people!.map(m => (m.id === 'person-6' ? { ...m, withdrawn: true } : m)) })
    expect(node(gone, 'organization/summerfield')).toBeUndefined()
    expect(node(gone, PEOPLE_ID)!.facts).toBe('5 active')
  })

  it('a record between two nodes of rim 2 is quiet: Reach Guild and Meadow Lab, through KOF, show only while one is pointed at', () => {
    const rim = rimModel(PORTAL_RIM_MEMBERS)
    expect(rim.links.filter(l => l.quiet).map(l => l.id)).toEqual(['organization/reach-guild>organization/meadow-lab'])
    expect(link(rim, 'organization/reach-guild', 'organization/meadow-lab')).toMatchObject({
      edge: 'works with', dashed: true, label: 'works with, through KOF (a shared card catalogue) and Reach Guild KOF node',
    })
    // without the Reeds Commons link, Reach Guild brings Meadow Lab in by its own record, at rest
    const without: PortalModel = { ...PORTAL_RIM_MEMBERS, orgLinks: PORTAL_RIM_MEMBERS.orgLinks!.filter(l => l.from !== COMMONS) }
    const w = rimModel(without)
    expect(node(w, 'organization/meadow-lab')).toBeDefined()
    expect(link(w, 'organization/reach-guild', 'organization/meadow-lab')).toMatchObject({ quiet: false })
    const none: PortalModel = { ...PORTAL_RIM_MEMBERS, orgLinks: PORTAL_RIM_MEMBERS.orgLinks!.filter(l => l.to !== 'organization/meadow-lab') }
    expect(node(rimModel(none), 'organization/meadow-lab')).toBeUndefined()
  })

  it('no node’s second line names anyone: no "also via", a brought project its status', () => {
    const rim = rimModel(PORTAL_RIM_MEMBERS)
    const facts = (id: string) => node(rim, id)!.facts
    expect([facts('organization/reach-guild'), facts('organization/grove'), facts('organization/brook-cooperative'), facts('organization/meadow-lab'), facts('project/furrow-commons'), facts('project/willow')])
      .toEqual(['4 projects', 'no projects on record', '1 project', '1 project', 'active', 'early'])
    const subs = [rim.centre, ...rim.rim1, ...rim.rim2].map(n => n.facts).join('|')
    expect(subs).not.toMatch(/also via|\bwith\b|\b(Nia|Ada|Teo|Dev|Max|Rae|Kai|Lee|Hana)\b/)
  })

  it('in public only the people who said yes count and carry, and are named nowhere else', () => {
    const rim = rimModel(PORTAL_RIM_PUBLIC)
    expect(rim.rim2.map(n => n.id)).toEqual(['organization/reach-guild', 'organization/grove', 'organization/brook-cooperative'])
    // Nia, the one active person who said yes: the people's node counts one, and carries what Nia belongs to
    expect(node(rim, PEOPLE_ID)).toMatchObject({ facts: '1 active' })
    expect(rim.links.filter(l => l.from === PEOPLE_ID && l.by).map(l => [l.to, l.label])).toEqual([['organization/reach-guild', 'Nia'], ['organization/brook-cooperative', 'Nia']])
    expect(node(rim, 'organization/grove')!.facts).toBe('no projects on record') // Ada and Max have not said yes
    const out = JSON.stringify(rim)
    for (const name of ['Ada', 'Teo', 'Dev', 'Max', 'Rae', 'Kai', 'Lee', 'Hana']) expect(out).not.toMatch(new RegExp(`\\b${name}\\b`))
    expect(out).not.toMatch(/\d+ others|a member/)
    // nobody named and active: no people's node
    const nobody = rimModel(confirmedOnly({ ...PORTAL_RIM_MEMBERS, people: PORTAL_RIM_MEMBERS.people!.map(m => ({ ...m, confirmed: false })) }))
    expect(node(nobody, PEOPLE_ID)).toBeUndefined()
  })

  it('a project’s row has one home on the page: its own node, the centre’s panel (what is built as part of it), its home, else the person who leads it, else the list below', () => {
    const rim = rimModel(PORTAL_RIM_MEMBERS)
    for (const id of ['orb-kit-lib', 'rhc-portal', 'kb-topic-booth', 'reeds-hearthold-garden', 'toolkit-field-book']) expect(rim.holder[`project/${id}`], id).toBe(rim.centre.id)
    expect(rim.holder['project/furrow-commons']).toBe('project/furrow-commons')
    expect(rim.holder['project/willow']).toBe('project/willow')
    expect(rim.holder['project/orb-kit']).toBe(RC)
    expect(rim.holder['project/grainfold']).toBe('organization/reach-guild')
    expect(rim.holder['project/coin-jar']).toBe('person-1')
    expect(rim.holder['project/polygonum']).toBe('person-4')
    expect(rim.holder['project/reeds-kof']).toBe('') // Gable Tools is not reached
    expect(Object.keys(rim.holder).sort()).toEqual(PORTAL_RIM_MEMBERS.projects!.map(p => p.id).sort())
    // every anchor a board card links to is still there
    const anchors = rimAnchors(rim)
    for (const p of PORTAL_RIM_MEMBERS.projects!) expect(anchors.has(p.id), p.id).toBe(true)
    for (const id of [RHC, RC, COMMONS, 'organization/reach-guild']) expect(anchors.has(id), id).toBe(true)
  })
})

describe('the centre’s people', () => {
  it('everyone the view holds: who joins the syncs first, then the rest, also connected, each with a line of their roles', () => {
    const rim = rimModel(PORTAL_RIM_MEMBERS)
    expect(rim.people.map(p => [p.name, groupOf(p)])).toEqual([
      ['Nia', 'active'], ['Ada', 'active'], ['Dev', 'active'], ['Max', 'active'], ['Rae', 'active'], ['Kai', 'active'],
      ['Teo', 'connected'], ['Lee', 'connected'], ['Hana', 'connected'],
    ])
    expect(peopleHeads(rim)).toEqual({ active: 'Active · 6', connected: 'Also connected' })
    const sub = (name: string) => rim.people.find(p => p.name === name)!.sub
    expect(sub('Nia')).toBe('lead · participant · brings')
    expect(sub('Kai')).toBe('participant')
    expect(sub('Lee')).toBe('member of Reeds Cooperations')
    expect(rim.people.filter(p => p.unconfirmed).map(p => p.name)).toEqual(['Ada', 'Dev', 'Max', 'Rae', 'Kai', 'Teo', 'Lee', 'Hana'])
    // never a count or a date of anyone's activity
    expect(JSON.stringify(rim.people)).not.toMatch(/syncs_joined|last_joined|\d{4}-\d{2}-\d{2}/)
  })

  it('active by an item alone is marked so (the page says "active in its work", never "joins the syncs")', () => {
    const model: PortalModel = { ...PORTAL_RIM_MEMBERS, people: PORTAL_RIM_MEMBERS.people!.map(m => (m.id === 'person-5' ? { ...m, activeBy: 'work' as const } : m)) }
    expect(rimModel(model).people.find(p => p.name === 'Max')).toMatchObject({ active: true, activeBy: 'work' })
  })

  it('a project node names the people on it (who leads it, takes part in it or brings it)', () => {
    const rim = rimModel(PORTAL_RIM_MEMBERS)
    expect(rim.people.filter(p => p.projects.includes('project/willow')).map(p => p.id)).toEqual(['person-2'])
    expect(rim.people.find(p => p.id === 'person-1')!.projects).toEqual([])
  })
})

describe('the person’s panel: inside the RHC and outside it', () => {
  it('splits what they lead or take part in by whether its home is the RHC, the rest grouped by its home', () => {
    const lu = personHoldings(PORTAL_RIM_MEMBERS, 'person-1')
    expect(lu.inside.map(h => [h.project.slug, h.role])).toEqual([['orb-kit-lib', 'leads'], ['rhc-portal', 'leads']])
    expect(lu.outside.map(g => [g.name, g.items.map(h => `${h.project.slug}:${h.role}`)])).toEqual([
      ['Reach Guild', ['reach-guild-knowledge-shelf:leads', 'grainfold:takes part']],
      ['Reeds Cooperations', ['orb-kit:leads']],
      ['Independent', ['coin-jar:leads']],
    ])
    expect(lu.proposing).toEqual([])
    const ada = personHoldings(PORTAL_RIM_MEMBERS, 'person-2')
    expect(ada.inside.map(h => `${h.project.slug}:${h.role}`)).toEqual(['reeds-hearthold-garden:takes part', 'toolkit-field-book:leads', 'v1-commons-conveyor:leads'])
    expect(ada.outside.map(g => g.name)).toEqual(['Reeds Commons', 'Independent'])
    expect(ada.proposing.map(x => x.id)).toEqual(['proposal/mill-shared-kiln-proposal'])
    expect(personHoldings(PORTAL_RIM_MEMBERS, 'person-4').inside).toEqual([])
  })
})

describe('the public view', () => {
  it('counts the unnamed in one count, apart at the end, never split by activity (R57)', () => {
    // shown in public: Ada (Grove, Reeds Commons), Teo, Kai and Lee (Reeds Cooperations), Max (Grove), Rae
    // (Brook); Dev and Hana have nothing shown (their projects are not confirmed) and are not counted
    const pub = rimModel(PORTAL_RIM_PUBLIC)
    expect(pub.people.map(p => p.name)).toEqual(['Nia'])
    expect(pub.othersOn['organization/grove']).toBe(2)
    expect(pub.othersInRkc).toBe(6)
    expect(peopleHeads(pub)).toEqual({ active: 'Active · 1', others: 'and 6 others' })
    // a named person who is not active: both groups, the count apart
    const lee = { ...PORTAL_RIM_MEMBERS, people: PORTAL_RIM_MEMBERS.people!.map(m => (m.id === 'person-8' ? { ...m, confirmed: true } : m)) }
    expect(peopleHeads(rimModel(confirmedOnly(lee)))).toEqual({ active: 'Active · 1', connected: 'Also connected', others: 'and 5 others' })
    // nobody named at all: the count alone
    const nobody = { ...PORTAL_RIM_MEMBERS, people: PORTAL_RIM_MEMBERS.people!.map(m => ({ ...m, confirmed: false })) }
    const none = rimModel(confirmedOnly(nobody))
    expect(none.people).toEqual([])
    expect(peopleHeads(none)).toEqual({ others: 'and 7 others' })
  })
})

describe('the funds on the rim', () => {
  it('an organisation’s panel lists its funds, and a project’s node its own', () => {
    const rim = rimModel(PORTAL_RIM_MEMBERS)
    expect(fundsOf(PORTAL_RIM_MEMBERS, RC, rim.holder).map(f => f.id)).toEqual(['fund/rc-tool-pool', 'fund/rc-chest'])
    const projectFund = { ...PORTAL_RIM_MEMBERS.funds![0]!, id: 'fund/lib-pool', of: { id: 'project/orb-kit-lib', name: 'orb-kit-lib', linked: true } }
    const model: PortalModel = { ...PORTAL_RIM_MEMBERS, funds: [projectFund] }
    expect(fundsOf(model, 'project/orb-kit-lib', rim.holder).map(f => f.id)).toEqual(['fund/lib-pool'])
    // the kms is the centre's own project: its row, and its fund, are in the centre's panel
    expect(fundsOf(model, rim.centre.id, rim.holder).map(f => f.id)).toEqual(['fund/lib-pool'])
    expect(fundsOf(model, RC, rim.holder)).toEqual([])
  })
})
