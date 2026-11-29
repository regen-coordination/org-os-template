import { describe, it, expect } from 'vitest'
import { ALSO, BOARD_EXTRAS, BOARD_LABEL, boardCaption, FACTS_ROOM, NOT_CONFIRMED, allowedExtras, boardOf, fitName, labelled, linkKey, shortName, showing, shownIn, type BoardExtra } from './board.ts'
import { BOARD_CARD, BOARD_GUTTER_MAX, BOARD_SPACE, BOARD_WIDTH, boardLayout, cardWidth, gutterAt, modeAt, nameRoom } from './boardLayout.ts'
import { gridOf, routeCrosses, type Point } from '../map/route.ts'
import { LAYOUT, type MapLayout } from '../map/layers.ts'
import { callState, confirmedOnly, type PortalModel, type PortalProject } from './portal.ts'
import { rimAnchors, rimModel } from './rimModel.ts'
import { PORTAL_PUBLIC } from '../test/fixtures/house/portal.ts'
import { PORTAL_RIM_MEMBERS, PORTAL_RIM_PUBLIC } from '../test/fixtures/house/portalRim.ts'
import { PORTAL_RC_PREVIEW, PORTAL_RC_PUBLIC } from '../test/fixtures/house/portalRc.ts'
import { FIXED_NOW } from '../test/fixtures/parts.ts'

type B = NonNullable<ReturnType<typeof boardOf>>
const board = (m: PortalModel) => boardOf(m, FIXED_NOW)!
const ALL = new Set<BoardExtra>(BOARD_EXTRAS.map(x => x.key))
const NONE = new Set<BoardExtra>()
/** Every fold open: the people also connected as cards. */
const opened = (b: B) => new Set(b.folds.map(f => f.id))
/** What the page draws at rest: every toggle off, "Also connected" closed. */
const atRest = (m: PortalModel) => showing(board(m), NONE)
/** The links drawn at rest (not quiet), as `from>to`. */
const drawn = (b: B) => b.links.map(linkKey).filter(k => !b.quiet.has(k))
const node = (b: B, id: string) => b.items.find(d => d.item.id === id)!
const frame = (b: B, label: string) => b.frames.find(g => g.label === label)!
const RHC = { id: 'organization/reeds-hearthold-commons', name: 'Reeds Hearthold Commons', linked: true }
const RC = 'organization/reeds-cooperations'
/** The demo's newest project (iteration 4f): the Reeds Toolkit's public website, led by Hana, in the RHC. */
const SITE: PortalProject = {
  ...PORTAL_RIM_MEMBERS.projects!.find(p => p.slug === 'toolkit-writing-bench')!,
  id: 'project/toolkit-v1-page', slug: 'toolkit-v1-page', name: 'Reeds Toolkit public website (prototype)', home: RHC, status: 'active',
}
const WITH_SITE: PortalModel = {
  ...PORTAL_RIM_MEMBERS,
  projects: [...PORTAL_RIM_MEMBERS.projects!, SITE],
  people: PORTAL_RIM_MEMBERS.people!.map(m => (m.id === 'person-9' ? { ...m, roles: [...m.roles, { on: SITE.id, role: 'lead' as const }] } : m)),
}
/** The fixture's people, as the demo's: six active, three not. */
const ACTIVE = ['person-1', 'person-2', 'person-4', 'person-5', 'person-6', 'person-7']
const NOT_ACTIVE = ['person-3', 'person-8', 'person-9']
/** Every record the page draws (and so the board must): its projects, the organisations its rims draw, its people, its
 *  calls, our own funds, its proposals, the funding calls Funding shows, its documents. */
const pageRecords = (m: PortalModel) => {
  const rim = rimModel(m)
  return [
    ...(m.projects ?? []).map(p => p.id),
    ...[...rimAnchors(rim)].filter(id => id.startsWith('organization/')),
    ...(m.people ?? []).map(p => p.id),
    ...(m.calls ?? []).map(c => c.id),
    ...(m.funds ?? []).map(f => f.id),
    ...(m.proposals ?? []).map(p => p.id),
    ...(m.funding ?? []).filter(f => callState(f, FIXED_NOW) !== 'dropped').map(f => f.id),
    ...(m.documents ?? []).map(d => d.id),
  ]
}
/** Each record id as often as the board draws it: a card's own, or one a card of a kind of documents stands for. */
const onBoard = (b: B) => b.items.flatMap(d => b.covers[d.item.id] ?? [d.item.id])

/** The map widths the page lays the board out at, a page 1440 (its plate out of the column, 1360: 4o), 1024 and 390 wide. */
const W = { 1440: 1312, 1024: 880, 390: 358 } as const
const laid = (b: B, width: number) => boardLayout(b, width)
const box = (lay: MapLayout, label: string) => lay.frames!.find(f => f.label === label)!
const at = (lay: MapLayout, id: string) => lay.nodes.find(n => n.id === id)!
const inside = (a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }) =>
  a.x >= b.x && a.y >= b.y && a.x + a.w <= b.x + b.w && a.y + a.h <= b.y + b.h
const cardBox = (n: { x: number; y: number; w: number }) => ({ x: n.x, y: n.y, w: n.w, h: LAYOUT.nodeH })

describe('boardOf (iteration 4m): RC ⊃ RHC, People, Reeds Commons, the other homes open — every record on it', () => {
  it('the frames: RC, the RHC nested in it (“part of”, no line), the people, the also connected, Reeds Commons, the other homes, the toggled groups', () => {
    const b = board(PORTAL_RIM_MEMBERS)
    expect(b.frames.map(f => [f.label, f.place])).toEqual([
      ['Reeds Cooperations', 'host'], ['Reeds Hearthold Commons', 'core'], ['People', 'people'], [BOARD_LABEL.also, 'also'],
      ['Reeds Commons', 'container'], ['Reach Guild', 'home'], ['Meadow Lab', 'home'], ['Gable Tools', 'home'], ['Summerfield Guild', 'home'],
      ['Brook Cooperative', 'home'], ['Grove Network', 'home'], [BOARD_LABEL.calls, 'extra'], [BOARD_LABEL.docs, 'extra'],
    ])
    expect(frame(b, 'Reeds Hearthold Commons')).toMatchObject({ inside: 'Reeds Cooperations', tag: 'part of Reeds Cooperations', head: RHC.id })
    // nesting says it: no "part of" line between their cards
    expect(b.links.some(k => k.from === RHC.id && k.to === RC)).toBe(false)
    // RC's frame: its own card, orb-kit (brought by Nia: in its home's frame), its calls and funds, its documents
    expect(frame(b, 'Reeds Cooperations').ids).toEqual([RC, 'project/orb-kit', 'call/rc-open-evening', 'fund/rc-tool-pool', 'fund/rc-chest', 'docs/doc@organization/reeds-cooperations'])
    expect(frame(b, 'Reeds Hearthold Commons').ids).toEqual([
      RHC.id, 'project/orb-kit-lib', 'project/rhc-portal', 'project/kb-topic-booth', 'project/reeds-hearthold-garden', 'project/toolkit-field-book',
      'project/v1-commons-conveyor', 'project/ontology-first', 'project/toolkit-writing-bench', 'call/reeds-hearthold-commons-sync',
      'docs/doc@organization/reeds-hearthold-commons', 'docs/notes@organization/reeds-hearthold-commons', 'docs/repo@organization/reeds-hearthold-commons',
    ])
    expect(b.frames.map(f => f.label)).not.toContain('Other homes')
    expect(b.frames.map(f => f.label)).not.toContain('Blackthorn Works')
  })

  it('Reeds Commons: its own frame, “proposed container”, holding Furrow Commons (brought by Ada), the joint proposal and its call', () => {
    const b = board(PORTAL_RIM_MEMBERS)
    expect(frame(b, 'Reeds Commons')).toMatchObject({
      tag: 'proposed container', head: 'organization/reeds-commons',
      ids: ['organization/reeds-commons', 'project/furrow-commons', 'proposal/mill-shared-kiln-proposal', 'opportunity/mill-shared-kiln-call'],
    })
    expect(b.frames.map(f => f.label)).not.toContain(BOARD_LABEL.joint)
    expect(node(b, 'organization/reeds-commons')).toEqual({
      item: { id: 'organization/reeds-commons', kind: 'organization', name: 'Reeds Commons', section: 'funding' },
      facts: '1 project', states: ['proposed'], href: '#org-reeds-commons', glyph: 'roles',
      note: 'A shared purse some of them would like; nobody has said yes.',
    })
    // the proposal → its call, inside the frame, drawn at rest
    expect(drawn(b)).toContain('proposal/mill-shared-kiln-proposal>opportunity/mill-shared-kiln-call')
    expect(b.lines['proposal/mill-shared-kiln-proposal']).toBe('for A call for shared kilns · centred on KOF')
    // no container: the proposals are "Joint fundraising", Reeds Commons a home
    const none = board({ ...PORTAL_RIM_MEMBERS, jointFundraising: {} })
    expect(frame(none, BOARD_LABEL.joint).ids).toEqual(['proposal/mill-shared-kiln-proposal', 'opportunity/mill-shared-kiln-call'])
    expect(frame(none, 'Reeds Commons').ids).toEqual(expect.arrayContaining(['organization/reeds-commons', 'project/furrow-commons']))
  })

  it('a brought project lives in its home’s frame (R74); one with no home with the active person who brings it', () => {
    const b = board(PORTAL_RIM_MEMBERS)
    expect(frame(b, 'Reeds Cooperations').ids).toContain('project/orb-kit')
    expect(frame(b, 'Reeds Commons').ids).toContain('project/furrow-commons')
    expect(frame(b, 'People').ids.slice(0, 4)).toEqual(['person-1', 'project/coin-jar', 'person-2', 'project/willow'])
    // their cards say what they bring, by the name the board draws it by
    expect(node(b, 'person-1').facts).toBe('lead · brings: orb-kit')
    // Ada's would not fit her line: her roles there, what she brings in her card's title and its name (4n)
    expect(node(b, 'person-2')).toMatchObject({ facts: 'lead · proposer', note: 'brings: Furrow Commons, Willow', sr: `${NOT_CONFIRMED.person}, brings: Furrow Commons, Willow` })
    expect(`lead · proposer · brings: Furrow Commons, Willow`.length).toBeGreaterThan(FACTS_ROOM)
    // the projects' cards say their status only
    expect(node(b, 'project/orb-kit').facts).toBe('active')
  })

  it('every active person is a card in People, followed by the projects with no home they bring, lead or take part in; the rest are “Also connected · n”', () => {
    const b = board(PORTAL_RIM_MEMBERS)
    expect(frame(b, 'People').ids).toEqual([
      'person-1', 'project/coin-jar', 'person-2', 'project/willow', 'person-4', 'project/polygonum', 'project/collier-standard', 'project/dovetail-frame-press',
      'person-5', 'person-6', 'person-7',
    ])
    for (const id of ACTIVE) expect(frame(b, 'People').ids, id).toContain(id)
    expect(frame(b, BOARD_LABEL.also).ids).toEqual([ALSO, ...NOT_ACTIVE])
    const rest = atRest(PORTAL_RIM_MEMBERS)
    expect(frame(rest, 'People').ids.at(-1)).toBe(ALSO)
    expect(rest.frames.map(f => f.label)).not.toContain(BOARD_LABEL.also)
    expect(node(rest, ALSO)).toMatchObject({ item: { name: 'Also connected · 3' }, facts: 'Teo, Lee, Hana', glyph: 'people', toggle: { open: false } })
    expect(node(rest, ALSO)).not.toHaveProperty('href')
    for (const id of NOT_ACTIVE) expect(rest.items.some(d => d.item.id === id), id).toBe(false)
    // their links are the card's while it is closed
    expect(rest.links).toEqual(expect.arrayContaining([{ from: ALSO, to: RC, label: 'member of' }]))
    // opened: a frame of their cards, the card first
    const open = showing(board(PORTAL_RIM_MEMBERS), NONE, new Set([ALSO]))
    expect(frame(open, BOARD_LABEL.also).ids).toEqual([ALSO, ...NOT_ACTIVE])
    expect(node(open, ALSO).toggle).toMatchObject({ open: true })
    expect(node(open, 'person-8').states).toEqual(['unconfirmed'])
  })

  it('the people’s cards: one role, what they bring, else what they belong to; dashed and said, not drawn, when not confirmed; never a count or date', () => {
    const b = board(PORTAL_RIM_MEMBERS)
    expect(['person-1', 'person-4', 'person-6', 'person-7', 'person-8'].map(id => node(b, id).facts)).toEqual([
      'lead · brings: orb-kit', 'lead', 'lead · contributor', 'participant', 'member of Reeds Cooperations',
    ])
    expect(node(b, 'person-2')).toMatchObject({ states: ['unconfirmed'], sr: `${NOT_CONFIRMED.person}, brings: Furrow Commons, Willow` })
    expect(node(b, 'person-4')).toMatchObject({ sr: NOT_CONFIRMED.person })
    expect(node(b, 'person-1')).not.toHaveProperty('sr')
    for (const d of b.items.filter(x => x.item.kind === 'person')) expect(`${d.item.name} ${d.facts}`).not.toMatch(/active|syncs|\d|not confirmed/i)
  })

  it('every other home is open at rest, a frame of its own card and its projects; Grove, with nothing on record, its card alone', () => {
    const b = atRest(PORTAL_RIM_MEMBERS)
    expect(b.folds.map(f => f.id)).toEqual([ALSO])
    expect(frame(b, 'Reach Guild').ids).toEqual(['organization/reach-guild', 'project/reach-guild-knowledge-shelf', 'project/reach-guild-members-desk', 'project/grainfold', 'project/reach-guild-kof-node'])
    expect(frame(b, 'Gable Tools').ids).toEqual(['organization/gable-tools', 'project/reeds-kof'])
    for (const label of ['Reach Guild', 'Meadow Lab', 'Gable Tools', 'Summerfield Guild', 'Brook Cooperative']) expect(frame(b, label), label).toMatchObject({ place: 'home' })
    expect(b.items.some(d => d.toggle !== undefined && d.item.id !== ALSO)).toBe(false)
    expect(frame(b, 'Grove Network')).toMatchObject({ ids: ['organization/grove'], bare: true })
    expect(node(b, 'organization/grove')).toMatchObject({ facts: 'no projects on record', href: '#org-grove' })
    // drawn as its card alone: its frame laid out but not drawn
    expect(box(laid(b, W[1440]), 'Grove Network')).toMatchObject({ bare: true })
    // an organisation the page draws no node for has no link (Gable Tools)
    expect(node(b, 'organization/gable-tools')).not.toHaveProperty('href')
  })

  it('cards say one fact: a project its status, an organisation its count of projects, a call its cadence, a fund its kind, a proposal its stage', () => {
    const b = board(PORTAL_RIM_MEMBERS)
    expect([
      node(b, 'project/rhc-portal').facts, node(b, 'project/grainfold').facts, node(b, 'project/toolkit-writing-bench').facts,
      node(b, 'organization/reach-guild').facts, node(b, RHC.id).facts, node(b, 'organization/gable-tools').facts,
      node(b, 'call/reeds-hearthold-commons-sync').facts, node(b, 'fund/rc-chest').facts, node(b, 'proposal/mill-shared-kiln-proposal').facts,
      node(b, 'opportunity/mill-shared-kiln-call').facts,
    ]).toEqual(['early', 'active', 'paused', '4 projects', '8 projects', '1 project', 'Every three weeks', 'Safe multisig', 'idea', 'A foundation'])
    // what is not confirmed is dashed, and said only to a screen reader
    expect(node(b, 'project/grainfold')).toMatchObject({ states: ['unconfirmed'], sr: NOT_CONFIRMED.entry })
    expect(node(b, 'proposal/mill-shared-kiln-proposal')).toMatchObject({ states: ['proposed', 'unconfirmed'], sr: NOT_CONFIRMED.entry })
    expect(node(b, 'project/rhc-portal')).not.toHaveProperty('sr')
    expect(b.items.some(d => /not yet confirmed|not confirmed/.test(d.facts))).toBe(false)
    // a funding call named for its funder does not say it twice; a funder's aside goes ("Mill (programme not yet known)")
    const named = board({ ...PORTAL_RIM_MEMBERS, funding: PORTAL_RIM_MEMBERS.funding!.map(f => (f.id === 'opportunity/forge-rooms'
      ? { ...f, title: 'An institute: nodes for science', funder: 'An institute (programme not yet known)' } : { ...f, funder: 'A foundation (programme not yet known)' })) })
    expect([node(named, 'opportunity/forge-rooms').facts, node(named, 'opportunity/mill-shared-kiln-call').facts]).toEqual(['funding call', 'A foundation'])
  })

  it('short names: a card drops what its frame says and is drawn short where a short name exists; its full name stays', () => {
    expect(shownIn('Reeds Hearthold Commons portal', 'Reeds Hearthold Commons')).toBe('portal')
    expect(shownIn('Reeds Cooperations’s Safe', 'Reeds Cooperations')).toBeUndefined()
    // the demo's long titles (the operator's list, 4m), in the RHC's frame
    const rhc = 'Reeds Hearthold Commons'
    expect([
      'Reeds Hearthold Garden (Lea)', 'V1 · Commons Conveyor: Desk to Shelves', 'Ontology first sketch', 'Reeds Hearthold Commons Toolkit field book',
      'Toolkit writing bench', 'Reeds Toolkit public website (prototype)', 'Hearthold Commons topic booth (Lea)',
    ].map(n => shortName(n, rhc))).toEqual(['Hearthold Garden (Lea)', 'V1 Conveyor', 'Ontology first', 'Toolkit field book', 'Toolkit writing', 'Toolkit website', 'topic booth (Lea)'])
    // in other frames, and with none
    expect(shortName('Summerfield shared kiln', 'Summerfield Guild')).toBe('shared kiln')
    expect(shortName('Brook Solidarity Fund', 'Brook Cooperative')).toBe('Solidarity Fund')
    expect(shortName('KOF (a shared card catalogue)', 'Meadow Lab')).toBe('KOF')
    expect(shortName('Reeds Cooperations’s Safe', 'Reeds Cooperations')).toBe('Safe')
    expect(shortName('A joint proposal to Millward’s shared-kiln call', 'Reeds Commons')).toBe('Joint proposal')
    expect(shortName('Millward call for a kiln and a shared oven', 'Reeds Commons')).toBe('Millward call')
    expect(shortName('Forge Institute: Rooms for Tools & Repair (RFP)')).toBe('Forge Institute')
    expect(shortName('Dovetailing Frame Harness')).toBe('Dovetailing Frame')
    expect(shortName('Collier Standard')).toBeUndefined()
    expect(shortName('orb-kit')).toBeUndefined()
    // on the board: drawn short, its name whole
    const b = board(WITH_SITE)
    expect(['project/rhc-portal', 'project/reeds-hearthold-garden', 'project/v1-commons-conveyor', 'project/ontology-first', 'project/toolkit-v1-page', 'call/reeds-hearthold-commons-sync']
      .map(id => node(b, id).shown)).toEqual(['portal', 'Hearthold Garden (Lea)', 'V1 Conveyor', 'Ontology first', 'Toolkit website', 'sync'])
    expect(node(b, 'project/toolkit-v1-page').item.name).toBe('Reeds Toolkit public website (prototype)')
    // people and organisations keep their names
    expect(b.items.filter(d => ['person', 'organization'].includes(d.item.kind)).some(d => d.shown !== undefined)).toBe(false)
    // and on a card narrower than the name: its tag, then its last words go, never a word cut (1024's cards hold 20)
    expect([nameRoom(200, false), nameRoom(188, false), nameRoom(147, true)]).toEqual([22, 20, 20])
    expect(fitName('Hearthold Garden (Lea)', 22)).toBe('Hearthold Garden (Lea)')
    expect(fitName('Hearthold Garden (Lea)', 20)).toBe('Hearthold Garden')
    expect(fitName('Rooms for tools and repair', 20)).toBe('Rooms for tools')
    expect(fitName('Millward call', 20)).toBe('Millward call')
  })

  it('in public: only the named (Nia, with coin-jar), nothing unconfirmed, Reeds Commons still dashed', () => {
    const b = board(PORTAL_RIM_PUBLIC)
    expect(b.frames.map(f => f.label)).toEqual([
      'Reeds Cooperations', 'Reeds Hearthold Commons', 'People', 'Reeds Commons', 'Reach Guild', 'Grove Network', 'Brook Cooperative', BOARD_LABEL.calls, BOARD_LABEL.docs,
    ])
    expect(frame(b, 'People').ids).toEqual(['person-1', 'project/coin-jar'])
    expect(frame(b, 'Reeds Commons').ids).toEqual(['organization/reeds-commons'])
    expect(node(b, 'organization/reeds-commons')).toMatchObject({ facts: 'no projects on record', states: ['proposed'] })
    expect(JSON.stringify(b)).not.toMatch(/\b(Ada|Teo|Dev|Max|Rae|Kai|Lee|Hana)\b|grainfold|Furrow Commons|Willow|unconfirmed|not confirmed|not yet confirmed|rhc-sync-notes|Sync notes/)
    expect(b.items.filter(d => d.item.kind === 'person')).toHaveLength(1)
  })

  it('every record the page draws is on the board exactly once — members and public, every toggle on, every fold open; at rest stood for by a card', () => {
    for (const m of [PORTAL_RIM_MEMBERS, PORTAL_RIM_PUBLIC, WITH_SITE, confirmedOnly(WITH_SITE)]) {
      const b = board(m)
      for (const id of pageRecords(m)) expect(onBoard(b).filter(x => x === id), `${m.view} ${id}`).toHaveLength(1)
      const all = showing(b, ALL, opened(b))
      const ids = all.items.flatMap(d => b.covers[d.item.id] ?? [d.item.id])
      for (const id of pageRecords(m)) expect(ids.filter(x => x === id), `${m.view} ${id} (all open)`).toHaveLength(1)
      const framed = all.frames.flatMap(g => g.ids)
      expect(new Set(framed).size).toBe(framed.length)
      expect(all.items.map(d => d.item.id).sort()).toEqual([...framed].sort())
      // at rest: every record is a card, or stood for by "Also connected"
      const rest = showing(b, NONE)
      const standing = new Set(rest.items.map(d => d.item.id))
      for (const f of b.folds) { expect(standing.has(f.id)).toBe(true); for (const id of f.ids) expect(standing.has(id)).toBe(false) }
      for (const k of rest.links) expect(standing.has(k.from) && standing.has(k.to), `${k.from}>${k.to}`).toBe(true)
    }
  })

  it('the toggles: off, their cards, links and frames go; on, they come back; RC’s calls and funds are “Calls & funds”, the RHC’s sync stays', () => {
    expect(BOARD_EXTRAS.map(x => x.label)).toEqual(['Docs & artifacts', 'Funding calls', 'Calls & funds'])
    const b = board(PORTAL_RIM_MEMBERS)
    expect(b.extras.calls).toEqual(['opportunity/forge-rooms'])
    expect(b.extras.funds).toEqual(['call/rc-open-evening', 'fund/rc-tool-pool', 'fund/rc-chest'])
    const off = showing(b, NONE, opened(b))
    expect(frame(off, 'Reeds Cooperations').ids).toEqual([RC, 'project/orb-kit'])
    expect(frame(off, 'Reeds Hearthold Commons').ids.at(-1)).toBe('call/reeds-hearthold-commons-sync')
    expect(off.frames.map(f => f.label)).not.toContain(BOARD_LABEL.calls)
    const every = showing(b, ALL, opened(b))
    expect(every.items).toEqual(b.items)
    expect(every.links).toEqual(b.links)
  })

  it('lines at rest (4n): between two cards of one frame; the organisations’ with RC or Reeds Commons, card to card; each person’s to what is packed beside them — the rest while an end is lit', () => {
    const b = atRest(PORTAL_RIM_MEMBERS)
    expect(drawn(b).sort()).toEqual([
      'organization/brook-cooperative>organization/reeds-cooperations', 'organization/grove>organization/reeds-cooperations',
      'organization/reach-guild>organization/reeds-cooperations', 'organization/reeds-commons>organization/meadow-lab',
      'person-1>project/coin-jar', 'person-2>project/willow', 'person-4>project/collier-standard', 'person-4>project/dovetail-frame-press', 'person-4>project/polygonum',
      'project/reach-guild-kof-node>project/reach-guild-knowledge-shelf', 'project/reeds-hearthold-garden>project/kb-topic-booth',
      'project/rhc-portal>project/orb-kit-lib', 'project/v1-commons-conveyor>project/ontology-first',
      'proposal/mill-shared-kiln-proposal>opportunity/mill-shared-kiln-call',
    ])
    expect([...b.rest].sort()).toEqual(drawn(b).filter(k => k.startsWith('organization/') || k.startsWith('person-')).sort())
    // across the nesting (kms in the RHC, orb-kit in RC's own cards), a person's to anything else, an organisation's between
    // two other homes (Reach Guild and Meadow Lab, through KOF): quiet
    for (const k of ['project/orb-kit-lib>project/orb-kit', 'person-1>project/orb-kit', 'person-1>organization/reach-guild', 'person-2>organization/grove', 'organization/reach-guild>organization/meadow-lab'])
      expect(b.quiet.has(k), k).toBe(true)
    // in the records' words, the draft dashed
    const link = (k: string) => b.links.find(l => linkKey(l) === k)!
    expect(link('organization/reach-guild>organization/reeds-cooperations')).toEqual({ from: 'organization/reach-guild', to: RC, label: 'member' })
    expect(link('organization/reeds-commons>organization/meadow-lab')).toMatchObject({ label: 'works with', dashed: true })
    // "Also connected" closed: its people's lines are the card's, quiet; opened, theirs, quiet
    expect(drawn(b).some(k => k.includes(ALSO))).toBe(false)
    expect(drawn(showing(board(PORTAL_RIM_MEMBERS), NONE, new Set([ALSO]))).some(k => /person-[389]/.test(k))).toBe(false)
    expect(labelled({ from: 'person-1', to: 'project/orb-kit', label: 'lead' })).toBe(false)
    expect(labelled({ from: 'proposal/mill-shared-kiln-proposal', to: 'project/kof', label: 'centred on' })).toBe(true)
  })

  it('links: projects’ connections in the page’s words, people to what they lead, take part in or bring, organisations, each proposal to its call', () => {
    const b = board(PORTAL_RIM_MEMBERS)
    expect(b.links).toEqual(expect.arrayContaining([
      { from: 'project/reach-guild-knowledge-shelf', to: 'project/orb-kit', label: 'uses' },
      { from: 'project/furrow-commons', to: 'project/willow', label: 'uses' },
      { from: 'person-1', to: 'project/orb-kit', label: 'lead · brings' },
      { from: 'person-2', to: 'proposal/mill-shared-kiln-proposal', label: 'proposer · contributor' },
      { from: 'proposal/mill-shared-kiln-proposal', to: 'project/kof', label: 'centred on' },
      { from: 'organization/brook-cooperative', to: RC, label: 'works with' },
      { from: 'organization/grove', to: RC, label: 'member' },
    ]))
    const ids = new Set(b.items.map(d => d.item.id))
    for (const k of b.links) expect(ids.has(k.from) && ids.has(k.to), `${k.from}>${k.to}`).toBe(true)
    expect(new Set(b.links.map(linkKey)).size).toBe(b.links.length)
  })

  it('cards lead to records: a project to its row, a person to their panel, an organisation to its node, a call to Ways to participate', () => {
    const b = board(PORTAL_RIM_MEMBERS)
    expect([node(b, 'project/orb-kit').href, node(b, 'person-8').href, node(b, 'organization/reach-guild').href, node(b, 'call/reeds-hearthold-commons-sync').href, node(b, RHC.id).href])
      .toEqual(['#project-orb-kit', '#rim-panel-person-8', '#org-reach-guild', '#call-reeds-hearthold-commons-sync', '#org-reeds-hearthold-commons'])
  })

  it('each card carries its kind’s glyph, never the generic file', () => {
    const b = board(PORTAL_RIM_MEMBERS)
    const glyph = (id: string) => node(b, id).glyph
    expect([glyph('project/orb-kit'), glyph('call/rc-open-evening'), glyph('proposal/mill-shared-kiln-proposal'), glyph('opportunity/mill-shared-kiln-call'),
      glyph('organization/reeds-commons'), glyph('person-1'), glyph('fund/rc-chest'), glyph('docs/notes@organization/reeds-hearthold-commons')])
      .toEqual(['sprout', 'calendar', 'proposal', 'wallet', 'roles', 'people', 'safe', 'pen'])
    expect(b.items.some(d => d.glyph === 'file' || d.glyph === undefined)).toBe(false)
  })

  it('no board on a DAO or with nothing shown; no People without anyone named; a call with no host is drawn nowhere', () => {
    expect(boardOf(PORTAL_PUBLIC)).toBeNull()
    expect(boardOf(confirmedOnly({ ...PORTAL_RIM_MEMBERS, projects: PORTAL_RIM_MEMBERS.projects!.map(p => ({ ...p, confirmed: false })) }))).toBeNull()
    expect(board(confirmedOnly({ ...PORTAL_RIM_MEMBERS, people: PORTAL_RIM_MEMBERS.people!.map(m => ({ ...m, confirmed: false })) })).frames.map(g => g.label)).not.toContain('People')
    const base = PORTAL_RIM_MEMBERS.calls![1]!
    const b = board({ ...PORTAL_RIM_MEMBERS, calls: [{ ...base, id: 'call/x', host: 'Nowhere Network', hostId: undefined }, { ...base, id: 'call/none', host: ' ', hostId: undefined }] })
    expect(frame(b, 'Nowhere Network').ids).toEqual(['call/x'])
    expect(b.items.some(d => d.item.id === 'call/none')).toBe(false)
  })
})

describe('boardLayout (iteration 4n; placed by relation, 4o): a canvas with frames placed on it — spaced, sized to what they hold, its lines in the gutters', () => {
  const rest = () => atRest(PORTAL_RIM_MEMBERS)
  const names = (b: B) => new Map(b.items.map(d => [d.item.id, d.shown ?? d.item.name]))
  /** As the page lays it out: with the names the cards draw. */
  const page = (b: B, width: number) => boardLayout(b, width, undefined, names(b))
  const gap = (a: { x: number; y: number; w: number; h: number }, c: { x: number; y: number; w: number; h: number }) =>
    Math.max(c.x - (a.x + a.w), a.x - (c.x + c.w), c.y - (a.y + a.h), a.y - (c.y + c.h))
  /** The frames drawn side by side or one under another at the top level (not nested). */
  const top = (lay: MapLayout) => lay.frames!.filter(f => !lay.frames!.some(o => o !== f && inside(f, o)))

  it('modes by map width: wide from 952, two from 696, else one; one card width for the board, at most the house’s widest', () => {
    expect([1312, 1008, BOARD_WIDTH.wide, BOARD_WIDTH.wide - 1, 880, BOARD_WIDTH.two, BOARD_WIDTH.two - 1, 358].map(modeAt)).toEqual(['wide', 'wide', 'wide', 'two', 'two', 'two', 'one', 'one'])
    // a wider canvas widens the gutters, never the cards
    expect([cardWidth(W[1440]), cardWidth(1056), cardWidth(W[1024]), cardWidth(W[390])]).toEqual([BOARD_CARD, BOARD_CARD, BOARD_CARD, undefined])
    expect(cardWidth(4000)).toBe(BOARD_CARD)
    expect(BOARD_CARD).toBeLessThanOrEqual(LAYOUT.nodeMax)
    expect([gutterAt(W[1440]), gutterAt(W[1024]), gutterAt(BOARD_WIDTH.wide)]).toEqual([BOARD_GUTTER_MAX, BOARD_GUTTER_MAX, BOARD_SPACE.wide.gutter])
    expect(BOARD_SPACE.wide).toEqual({ gutter: 56, across: 28, down: 28, pad: 20 })
  })

  it('space: a gutter between frames, a gap between cards, padding round them — at 1440, 1024 and 390', () => {
    for (const [width, mode] of [[W[1440], 'wide'], [W[1024], 'two'], [W[390], 'one']] as const) {
      const sp = BOARD_SPACE[mode]
      const lay = page(rest(), width)
      const frames = top(lay).filter(f => !f.bare)
      // no two top-level frames nearer than the gutter
      for (const f of frames) for (const o of frames) if (f !== o) expect(gap(f, o), `${width} ${f.label}|${o.label}`).toBeGreaterThanOrEqual(sp.gutter)
      // no two cards nearer than the gap; every card at least the padding inside its frame
      const cards = lay.nodes.map(cardBox)
      for (const a of cards) for (const c of cards) if (a !== c) expect(gap(a, c), `${width} cards`).toBeGreaterThanOrEqual(Math.min(sp.across, sp.down))
      for (const f of lay.frames!.filter(x => !x.bare)) {
        for (const n of lay.nodes.filter(x => inside(cardBox(x), f))) {
          expect(n.x - f.x, `${width} ${f.label} ${n.id}`).toBeGreaterThanOrEqual(sp.pad)
          expect(f.x + f.w - (n.x + n.w), `${width} ${f.label} ${n.id}`).toBeGreaterThanOrEqual(sp.pad)
        }
      }
    }
    expect(BOARD_SPACE.wide.gutter).toBeGreaterThanOrEqual(48)
    expect(BOARD_SPACE.wide.across).toBe(28)
    expect(gutterAt(W[1440])).toBeGreaterThanOrEqual(96)
  })

  it('1440 (4o): placed by relation — RC ⊃ RHC, People under it with room above; the homes tied to RC beside it, Reach Guild level with its card; Reeds Commons top-right, Meadow Lab just under its card, Gable Tools under Meadow Lab (KOF); Summerfield level with whom it is reached through', () => {
    const lay = page(rest(), W[1440])
    const [rc, rhc, people, commons, refi, meadow, brook, gable, sb, grove] = ['Reeds Cooperations', 'Reeds Hearthold Commons', 'People', 'Reeds Commons', 'Reach Guild', 'Meadow Lab', 'Brook Cooperative', 'Gable Tools', 'Summerfield Guild', 'Grove Network'].map(l => box(lay, l))
    const g = gutterAt(W[1440])
    const { gutter, pad } = BOARD_SPACE.wide
    const cw = cardWidth(W[1440])!
    expect(g).toBe(BOARD_GUTTER_MAX)
    expect(inside(rhc!, rc!)).toBe(true)
    expect(rhc!.tag).toBe('part of Reeds Cooperations')
    expect(people!.x).toBe(rc!.x)
    expect(people!.y - (rc!.y + rc!.h)).toBe(g)
    // sized to what they hold: People two cards wide, narrower than RC's frame round the RHC's; no frame stretched
    expect(people!.w).toBeLessThan(rc!.w)
    for (const f of [commons, refi, meadow, brook, gable, sb]) expect(f!.w, f!.label).toBe(cw + 2 * pad)
    // the homes tied to RC in a column beside it, a wide gutter between: Reach Guild's card level with RC's (a straight line)
    expect(refi!.x - (rc!.x + rc!.w)).toBe(g)
    for (const f of [brook, grove]) expect(f!.x, f!.label).toBe(refi!.x)
    expect(at(lay, 'organization/reach-guild').y).toBe(at(lay, RC).y)
    expect(brook!.y - (refi!.y + refi!.h)).toBe(gutter)
    // Reeds Commons top-right, its own card last so its line to Meadow Lab just under is short and straight
    expect(commons!.y).toBe(rc!.y)
    expect(commons!.x - (refi!.x + refi!.w)).toBe(g)
    expect(commons!.tag).toBe('proposed')
    expect(at(lay, 'organization/reeds-commons').y).toBe(Math.max(...lay.nodes.filter(n => inside(cardBox(n), commons!)).map(n => n.y)))
    expect(meadow!.x).toBe(commons!.x)
    expect(meadow!.y - (commons!.y + commons!.h)).toBe(gutter)
    expect(at(lay, 'organization/meadow-lab').x).toBe(at(lay, 'organization/reeds-commons').x)
    // Gable Tools under Meadow Lab (its Reeds KOF uses Meadow Lab's KOF)
    expect(gable!.x).toBe(meadow!.x)
    expect(gable!.y - (meadow!.y + meadow!.h)).toBe(gutter)
    // Summerfield in the column beside the people, its project level with the person it is reached through
    expect(sb!.x).toBe(refi!.x)
    expect(at(lay, 'project/summerfield-kiln').y).toBe(at(lay, 'person-6').y)
    // RC's own card ends its row, beside the gutter
    expect(at(lay, RC).x).toBeGreaterThan(at(lay, 'project/orb-kit').x)
    // a joined pair one under the other (room for its word): the portal under the kms, Ontology under V1, the garden under the topic space
    for (const [a, c] of [['project/orb-kit-lib', 'project/rhc-portal'], ['project/v1-commons-conveyor', 'project/ontology-first'], ['project/kb-topic-booth', 'project/reeds-hearthold-garden']] as const) {
      expect(at(lay, c).x, c).toBe(at(lay, a).x)
      expect(at(lay, c).y - at(lay, a).y, c).toBe(LAYOUT.nodeH + BOARD_SPACE.wide.down)
    }
    // the people's frame keeps its order, a person's projects beside them
    expect(at(lay, 'project/coin-jar').y).toBe(at(lay, 'person-1').y)
    // no two cards overlap; no two frames edge to edge; the board centred on its canvas
    for (const n of lay.nodes) for (const m of lay.nodes) if (n !== m) expect(n.x < m.x + m.w && m.x < n.x + n.w && n.y < m.y + LAYOUT.nodeH && m.y < n.y + LAYOUT.nodeH, `${n.id} ${m.id}`).toBe(false)
    const left = Math.min(...lay.frames!.map(f => f.x))
    const right = W[1440] - Math.max(...lay.frames!.map(f => f.x + f.w))
    expect(Math.abs(left - right)).toBeLessThanOrEqual(1)
    // the routes run mid-gutter, and never along a frame's padding where a gutter will do
    expect(lay.lanes).toEqual({ inside: [pad / 2], outside: [g / 2] })
  })

  it('no empty slot: a frame two to a row has every row full, or one card across it', () => {
    for (const [m, width] of [[PORTAL_RIM_MEMBERS, W[1440]], [PORTAL_RIM_MEMBERS, W[1024]], [PORTAL_RIM_PUBLIC, W[1440]], [WITH_SITE, W[390]], [WITH_SITE, W[1024]]] as const) {
      for (const open of [new Set<string>(), new Set([ALSO])]) {
        const b = showing(board(m), NONE, open)
        const lay = page(b, width)
        for (const f of b.frames) {
          const cards = f.ids.map(id => at(lay, id))
          const cols = new Set(cards.filter(c => c.w < Math.max(...cards.map(x => x.w))).map(c => c.x))
          if (cols.size < 2) continue // one to a row, or all across
          // every row's cards span the frame's full inner width
          const rows = new Map<number, typeof cards>()
          for (const c of cards) rows.set(c.y, [...(rows.get(c.y) ?? []), c])
          const spans = new Set([...rows.values()].map(r => Math.round(Math.max(...r.map(c => c.x + c.w)) - Math.min(...r.map(c => c.x)))))
          expect(spans.size, `${m.view} ${width} ${f.label}`).toBe(1)
        }
      }
    }
  })

  it('a frame’s own card too long for a cell goes across it, and the last card then too when the rest are odd: no name cut, no slot empty', () => {
    const b = rest()
    const lay = page(b, W[1440])
    const cw = cardWidth(W[1440])!
    const full = 2 * cw + BOARD_SPACE.wide.across
    expect(at(lay, RHC.id).w).toBe(full)
    expect(at(lay, 'call/reeds-hearthold-commons-sync').w).toBe(full)
    // without the names (a cell holds it): beside its first card
    expect(at(boardLayout(b, W[1440]), RHC.id).w).toBe(cw)
  })

  it('1024 (4o): the same idea in one column beside — the homes tied to RC first (Reach Guild level with its card), then Reeds Commons, Meadow Lab and Gable Tools; Summerfield under the people', () => {
    const lay = page(rest(), W[1024])
    const [rc, people, commons, meadow, refi, brook, grove, gable, sb] = ['Reeds Cooperations', 'People', 'Reeds Commons', 'Meadow Lab', 'Reach Guild', 'Brook Cooperative', 'Grove Network', 'Gable Tools', 'Summerfield Guild'].map(l => box(lay, l))
    const g = gutterAt(W[1024])
    const { gutter } = BOARD_SPACE.two
    expect(g).toBeGreaterThanOrEqual(96)
    expect(people!.x).toBe(rc!.x)
    expect(refi!.x - (rc!.x + rc!.w)).toBe(g)
    for (const f of [brook, grove, commons, meadow, gable]) expect(f!.x, f!.label).toBe(refi!.x)
    expect(at(lay, 'organization/reach-guild').y).toBe(at(lay, RC).y)
    const ys = [refi, brook, grove, commons, meadow, gable].map(f => f!.y)
    expect(ys).toEqual([...ys].sort((a, b) => a - b))
    expect(meadow!.y - (commons!.y + commons!.h)).toBe(gutter)
    expect(sb!.x).toBe(people!.x)
    expect(sb!.y).toBeGreaterThan(people!.y + people!.h)
    // one card wide, every one of them
    expect(at(lay, 'organization/grove').w).toBe(cardWidth(W[1024]))
    expect(at(lay, 'organization/meadow-lab').w).toBe(cardWidth(W[1024]))
  })

  it('390: one column, in order — RC ⊃ RHC, People, Reeds Commons, the other homes; its links between frames rest unseen there', () => {
    const lay = page(rest(), W[390])
    const order = ['Reeds Cooperations', 'People', 'Reeds Commons', 'Reach Guild', 'Meadow Lab', 'Gable Tools', 'Summerfield Guild', 'Brook Cooperative', 'Grove Network']
    const ys = order.map(l => box(lay, l))
    expect(new Set(ys.map(f => f.x)).size).toBe(1)
    expect(ys.map(f => f.y)).toEqual([...ys.map(f => f.y)].sort((a, b) => a - b))
    expect(inside(box(lay, 'Reeds Hearthold Commons'), box(lay, 'Reeds Cooperations'))).toBe(true)
    for (const f of lay.frames!) expect(f.x + f.w).toBeLessThanOrEqual(W[390])
    // an organisation's line would run the board's height: hushed; the people's short ones stay
    expect([...lay.hush!].sort()).toEqual(['organization/brook-cooperative>organization/reeds-cooperations', 'organization/grove>organization/reeds-cooperations',
      'organization/reach-guild>organization/reeds-cooperations', 'organization/reeds-commons>organization/meadow-lab'])
    expect(page(rest(), W[1440]).hush).toBeUndefined()
  })

  it('the plate at rest (4o): its canvas no taller than 1340 at 1440 and 1700 at 1024 (on the demo plates of 1589 and 1937), public 700', () => {
    expect(page(rest(), W[1440]).height).toBeLessThanOrEqual(1340)
    expect(page(rest(), W[1024]).height).toBeLessThanOrEqual(1700)
    expect(page(atRest(PORTAL_RIM_PUBLIC), W[1440]).height).toBeLessThanOrEqual(700)
  })

  // the routes as the page draws them (HouseMap `routed`): round every card and frame eyebrow, in the layout's lanes
  const routes = (b: B, width: number) => {
    const lay = page(b, width)
    const cards = lay.nodes.map(cardBox)
    const grid = gridOf(cards, lay.frames!, lay.lanes, lay.band, { x: -12, y: -12, w: lay.width + 24, h: lay.height + 24 })
    const byId = new Map(lay.nodes.map((n, i) => [n.id, cards[i]!]))
    return { lay, cards, byId, route: (from: string, to: string) => grid.route(byId.get(from)!, byId.get(to)!) }
  }
  const midpoints = (c: { x: number; y: number; w: number; h: number }): Point[] =>
    [{ x: c.x + c.w / 2, y: c.y }, { x: c.x + c.w / 2, y: c.y + c.h }, { x: c.x, y: c.y + c.h / 2 }, { x: c.x + c.w, y: c.y + c.h / 2 }]
  const same = (p: Point, q: Point) => Math.abs(p.x - q.x) < 0.01 && Math.abs(p.y - q.y) < 0.01

  it('lines leave and enter at the midpoints of facing sides, in right angles, never through a card and never off the canvas — at rest and with each person lit, at 1440 and 1024', () => {
    for (const width of [W[1440], W[1024]]) {
      const b = showing(board(PORTAL_RIM_MEMBERS), NONE)
      const { lay, cards, byId, route } = routes(b, width)
      const lit = (id: string) => b.links.filter(k => k.from === id || k.to === id)
      const sets = [b.links.filter(k => !b.quiet.has(linkKey(k))), ...b.items.filter(d => d.item.kind === 'person' || d.item.id === ALSO).map(d => lit(d.item.id)), lit('organization/reach-guild')]
      expect(sets.length).toBe(9)
      for (const links of sets) {
        for (const k of links) {
          const [a, c] = [byId.get(k.from)!, byId.get(k.to)!]
          const pts = route(k.from, k.to)
          expect(midpoints(a).some(p => same(p, pts[0]!)), `${width} ${linkKey(k)} leaves at a midpoint`).toBe(true)
          expect(midpoints(c).some(p => same(p, pts.at(-1)!)), `${width} ${linkKey(k)} enters at a midpoint`).toBe(true)
          for (let i = 1; i < pts.length; i++) expect(pts[i]!.x === pts[i - 1]!.x || pts[i]!.y === pts[i - 1]!.y, `${linkKey(k)} right angles`).toBe(true)
          expect(routeCrosses(pts, cards, [a, c]), `${width} ${linkKey(k)} crosses a card`).toBe(false)
          for (const p of pts) expect(p.x >= -12 && p.x <= lay.width + 12 && p.y >= -12 && p.y <= lay.height + 12, `${width} ${linkKey(k)} on the canvas`).toBe(true)
        }
      }
    }
  })

  it('the organisations’ lines at rest run card to card through the gutters: RC’s to Reach Guild straight across, to Brook and Grove down the gutter beside it', () => {
    const { lay, byId, route } = routes(rest(), W[1440])
    const [rc, refi] = [byId.get(RC)!, byId.get('organization/reach-guild')!]
    expect(route('organization/reach-guild', RC)).toEqual([{ x: refi.x, y: refi.y + refi.h / 2 }, { x: rc.x + rc.w, y: rc.y + rc.h / 2 }])
    const gutter = box(lay, 'Reeds Cooperations').x + box(lay, 'Reeds Cooperations').w + gutterAt(W[1440]) / 2
    for (const home of ['organization/brook-cooperative', 'organization/grove']) {
      const pts = route(home, RC)
      // in the gutter's middle, out of every frame
      expect(pts.some((p, i) => i > 0 && p.x === gutter && pts[i - 1]!.x === gutter), home).toBe(true)
    }
    // Reeds Commons to Meadow Lab: straight down, bottom to top, short
    const [rcom, meta] = [byId.get('organization/reeds-commons')!, byId.get('organization/meadow-lab')!]
    expect(route('organization/reeds-commons', 'organization/meadow-lab')).toEqual([{ x: rcom.x + rcom.w / 2, y: rcom.y + rcom.h }, { x: meta.x + meta.w / 2, y: meta.y }])
    expect(meta.y - (rcom.y + rcom.h)).toBeLessThanOrEqual(2 * BOARD_SPACE.wide.pad + BOARD_SPACE.wide.gutter + 20)
  })

  it('the facing sides: two cards side by side join side to side; one above another, bottom to top', () => {
    const { byId, route } = routes(rest(), W[1440])
    const [v1, onto] = [byId.get('project/v1-commons-conveyor')!, byId.get('project/ontology-first')!]
    expect(route('project/v1-commons-conveyor', 'project/ontology-first')).toEqual([{ x: v1.x + v1.w / 2, y: v1.y + v1.h }, { x: onto.x + onto.w / 2, y: onto.y }])
    const [lu, co] = [byId.get('person-1')!, byId.get('project/coin-jar')!]
    expect(route('person-1', 'project/coin-jar')).toEqual([{ x: lu.x + lu.w, y: lu.y + lu.h / 2 }, { x: co.x, y: co.y + co.h / 2 }])
  })
})

describe('allowedExtras', () => {
  it('every group allowed is the board as it is', () => {
    const b = board(PORTAL_RIM_MEMBERS)
    expect(allowedExtras(b, ['docs', 'calls', 'funds'])).toBe(b)
  })
  it('a group left out is gone: its cards, their links, an empty frame', () => {
    const b = board(PORTAL_RIM_MEMBERS)
    const gone = new Set([...b.extras.calls, ...b.extras.funds])
    expect(gone.size).toBeGreaterThan(0)
    const only = allowedExtras(b, ['docs'])
    expect(only.items.some(d => gone.has(d.item.id))).toBe(false)
    expect(only.links.some(k => gone.has(k.from) || gone.has(k.to))).toBe(false)
    expect(only.frames.flatMap(f => f.ids).some(id => gone.has(id))).toBe(false)
    expect(only.frames.some(f => f.label === BOARD_LABEL.calls)).toBe(false)
    expect(only.extras).toEqual({ docs: b.extras.docs, calls: [], funds: [] })
    expect(only.items.filter(d => b.extras.docs.includes(d.item.id))).toHaveLength(b.extras.docs.length)
  })
})

describe('a board with no people (peopleMode none: the RC public portal)', () => {
  const personish = (b: B) => b.items.filter(d => ['person', 'people'].includes(d.item.kind)).map(d => d.item.id)
  it('no person card, no people frame, no "Also connected"; its caption names no people', () => {
    for (const m of [PORTAL_RC_PUBLIC, PORTAL_RC_PREVIEW]) {
      const b = board(m)
      expect(personish(b)).toEqual([])
      expect(b.frames.map(f => f.place)).not.toContain('people')
      expect(b.frames.map(f => f.place)).not.toContain('also')
      expect(b.folds).toEqual([])
      expect(boardCaption(b)).not.toMatch(/people|person/)
    }
    expect(boardCaption(board(PORTAL_RC_PREVIEW))).toBe('2 projects, as a map')
  })
  it('one frame per organisation, its projects inside; each card a link to its row in Projects or Organisations', () => {
    const b = board(PORTAL_RC_PREVIEW)
    expect(b.frames.map(f => [f.label, f.ids])).toEqual([['Org X', ['organization/x', 'project/p1']], ['Org Y', ['organization/y', 'project/p2']]])
    expect(b.items.map(d => [d.item.id, d.href])).toEqual([
      ['organization/x', '#org-x'], ['organization/y', '#org-y'], ['project/p1', '#project-p1'], ['project/p2', '#project-p2'],
    ])
  })
  it('people the model still carries are not drawn once it says it has none', () => {
    const b = board({ ...PORTAL_RIM_MEMBERS, peopleMode: 'none' })
    expect(personish(b)).toEqual([])
    expect(b.links.filter(k => k.from.startsWith('person-'))).toEqual([])
    expect(boardCaption(b)).not.toMatch(/people|person/)
  })
  it('the RHC board still names its people in its caption', () => {
    expect(boardCaption(board(PORTAL_RIM_MEMBERS))).toMatch(/\d+ people/)
  })
})
