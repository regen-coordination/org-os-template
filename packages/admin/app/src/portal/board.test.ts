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
const RKC = { id: 'organization/regen-knowledge-commons', name: 'Regen Knowledge Commons', linked: true }
const RC = 'organization/regen-coordination'
/** The demo's newest project (iteration 4f): the Regen Toolkit's public website, led by Hana, in the RKC. */
const SITE: PortalProject = {
  ...PORTAL_RIM_MEMBERS.projects!.find(p => p.slug === 'toolkit-writing-pipeline')!,
  id: 'project/toolkit-v1-site', slug: 'toolkit-v1-site', name: 'Regen Toolkit public website (prototype)', home: RKC, status: 'active',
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

describe('boardOf (iteration 4m): RC ⊃ RKC, People, Regen Commons, the other homes open — every record on it', () => {
  it('the frames: RC, the RKC nested in it (“part of”, no line), the people, the also connected, Regen Commons, the other homes, the toggled groups', () => {
    const b = board(PORTAL_RIM_MEMBERS)
    expect(b.frames.map(f => [f.label, f.place])).toEqual([
      ['Regen Coordination', 'host'], ['Regen Knowledge Commons', 'core'], ['People', 'people'], [BOARD_LABEL.also, 'also'],
      ['Regen Commons', 'container'], ['ReFi DAO', 'home'], ['Metagov', 'home'], ['Gaia AI', 'home'], ['SuperBenefit DAO', 'home'],
      ['Bread Cooperative', 'home'], ['Greenpill Network', 'home'], [BOARD_LABEL.calls, 'extra'], [BOARD_LABEL.docs, 'extra'],
    ])
    expect(frame(b, 'Regen Knowledge Commons')).toMatchObject({ inside: 'Regen Coordination', tag: 'part of Regen Coordination', head: RKC.id })
    // nesting says it: no "part of" line between their cards
    expect(b.links.some(k => k.from === RKC.id && k.to === RC)).toBe(false)
    // RC's frame: its own card, org-os (brought by Lu: in its home's frame), its calls and funds, its documents
    expect(frame(b, 'Regen Coordination').ids).toEqual([RC, 'project/org-os', 'call/rc-community-spotlight', 'fund/rc-gardens-pool', 'fund/rc-safe', 'docs/doc@organization/regen-coordination'])
    expect(frame(b, 'Regen Knowledge Commons').ids).toEqual([
      RKC.id, 'project/org-os-kms', 'project/rkc-portal', 'project/kc-topic-space', 'project/regen-knowledge-garden', 'project/toolkit-master-doc',
      'project/v1-commons-pipeline', 'project/ontology-v1', 'project/toolkit-writing-pipeline', 'call/regen-knowledge-commons-sync',
      'docs/doc@organization/regen-knowledge-commons', 'docs/notes@organization/regen-knowledge-commons', 'docs/repo@organization/regen-knowledge-commons',
    ])
    expect(b.frames.map(f => f.label)).not.toContain('Other homes')
    expect(b.frames.map(f => f.label)).not.toContain('BlockScience')
  })

  it('Regen Commons: its own frame, “proposed container”, holding Funding Commons (brought by Ada), the joint proposal and its call', () => {
    const b = board(PORTAL_RIM_MEMBERS)
    expect(frame(b, 'Regen Commons')).toMatchObject({
      tag: 'proposed container', head: 'organization/regen-commons',
      ids: ['organization/regen-commons', 'project/funding-commons', 'proposal/mozilla-local-ai-proposal', 'opportunity/mozilla-local-ai-call'],
    })
    expect(b.frames.map(f => f.label)).not.toContain(BOARD_LABEL.joint)
    expect(node(b, 'organization/regen-commons')).toEqual({
      item: { id: 'organization/regen-commons', kind: 'organization', name: 'Regen Commons', section: 'funding' },
      facts: '1 project', states: ['proposed'], href: '#org-regen-commons', glyph: 'roles',
      note: 'Proposed as the shared container for fundraising together; under discussion, not agreed.',
    })
    // the proposal → its call, inside the frame, drawn at rest
    expect(drawn(b)).toContain('proposal/mozilla-local-ai-proposal>opportunity/mozilla-local-ai-call')
    expect(b.lines['proposal/mozilla-local-ai-proposal']).toBe('for A call for local AI · centred on KOI')
    // no container: the proposals are "Joint fundraising", Regen Commons a home
    const none = board({ ...PORTAL_RIM_MEMBERS, jointFundraising: {} })
    expect(frame(none, BOARD_LABEL.joint).ids).toEqual(['proposal/mozilla-local-ai-proposal', 'opportunity/mozilla-local-ai-call'])
    expect(frame(none, 'Regen Commons').ids).toEqual(expect.arrayContaining(['organization/regen-commons', 'project/funding-commons']))
  })

  it('a brought project lives in its home’s frame (R74); one with no home with the active person who brings it', () => {
    const b = board(PORTAL_RIM_MEMBERS)
    expect(frame(b, 'Regen Coordination').ids).toContain('project/org-os')
    expect(frame(b, 'Regen Commons').ids).toContain('project/funding-commons')
    expect(frame(b, 'People').ids.slice(0, 4)).toEqual(['person-1', 'project/co-fund', 'person-2', 'project/weave'])
    // their cards say what they bring, by the name the board draws it by
    expect(node(b, 'person-1').facts).toBe('lead · brings: org-os')
    // Ada's would not fit her line: her roles there, what she brings in her card's title and its name (4n)
    expect(node(b, 'person-2')).toMatchObject({ facts: 'lead · proposer', note: 'brings: Funding Commons, Weave', sr: `${NOT_CONFIRMED.person}, brings: Funding Commons, Weave` })
    expect(`lead · proposer · brings: Funding Commons, Weave`.length).toBeGreaterThan(FACTS_ROOM)
    // the projects' cards say their status only
    expect(node(b, 'project/org-os').facts).toBe('active')
  })

  it('every active person is a card in People, followed by the projects with no home they bring, lead or take part in; the rest are “Also connected · n”', () => {
    const b = board(PORTAL_RIM_MEMBERS)
    expect(frame(b, 'People').ids).toEqual([
      'person-1', 'project/co-fund', 'person-2', 'project/weave', 'person-4', 'project/polymathy', 'project/collegiate-standard', 'project/dimensional-frame-harness',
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
      'lead · brings: org-os', 'lead', 'lead · contributor', 'participant', 'member of Regen Coordination',
    ])
    expect(node(b, 'person-2')).toMatchObject({ states: ['unconfirmed'], sr: `${NOT_CONFIRMED.person}, brings: Funding Commons, Weave` })
    expect(node(b, 'person-4')).toMatchObject({ sr: NOT_CONFIRMED.person })
    expect(node(b, 'person-1')).not.toHaveProperty('sr')
    for (const d of b.items.filter(x => x.item.kind === 'person')) expect(`${d.item.name} ${d.facts}`).not.toMatch(/active|syncs|\d|not confirmed/i)
  })

  it('every other home is open at rest, a frame of its own card and its projects; Greenpill, with nothing on record, its card alone', () => {
    const b = atRest(PORTAL_RIM_MEMBERS)
    expect(b.folds.map(f => f.id)).toEqual([ALSO])
    expect(frame(b, 'ReFi DAO').ids).toEqual(['organization/refi-dao', 'project/refi-dao-knowledge-commons', 'project/refi-dao-members-hub', 'project/growfi', 'project/refi-dao-koi-node'])
    expect(frame(b, 'Gaia AI').ids).toEqual(['organization/gaia-ai', 'project/regen-koi'])
    for (const label of ['ReFi DAO', 'Metagov', 'Gaia AI', 'SuperBenefit DAO', 'Bread Cooperative']) expect(frame(b, label), label).toMatchObject({ place: 'home' })
    expect(b.items.some(d => d.toggle !== undefined && d.item.id !== ALSO)).toBe(false)
    expect(frame(b, 'Greenpill Network')).toMatchObject({ ids: ['organization/greenpill'], bare: true })
    expect(node(b, 'organization/greenpill')).toMatchObject({ facts: 'no projects on record', href: '#org-greenpill' })
    // drawn as its card alone: its frame laid out but not drawn
    expect(box(laid(b, W[1440]), 'Greenpill Network')).toMatchObject({ bare: true })
    // an organisation the page draws no node for has no link (Gaia AI)
    expect(node(b, 'organization/gaia-ai')).not.toHaveProperty('href')
  })

  it('cards say one fact: a project its status, an organisation its count of projects, a call its cadence, a fund its kind, a proposal its stage', () => {
    const b = board(PORTAL_RIM_MEMBERS)
    expect([
      node(b, 'project/rkc-portal').facts, node(b, 'project/growfi').facts, node(b, 'project/toolkit-writing-pipeline').facts,
      node(b, 'organization/refi-dao').facts, node(b, RKC.id).facts, node(b, 'organization/gaia-ai').facts,
      node(b, 'call/regen-knowledge-commons-sync').facts, node(b, 'fund/rc-safe').facts, node(b, 'proposal/mozilla-local-ai-proposal').facts,
      node(b, 'opportunity/mozilla-local-ai-call').facts,
    ]).toEqual(['early', 'active', 'paused', '4 projects', '8 projects', '1 project', 'Every two weeks', 'Safe multisig', 'idea', 'A foundation'])
    // what is not confirmed is dashed, and said only to a screen reader
    expect(node(b, 'project/growfi')).toMatchObject({ states: ['unconfirmed'], sr: NOT_CONFIRMED.entry })
    expect(node(b, 'proposal/mozilla-local-ai-proposal')).toMatchObject({ states: ['proposed', 'unconfirmed'], sr: NOT_CONFIRMED.entry })
    expect(node(b, 'project/rkc-portal')).not.toHaveProperty('sr')
    expect(b.items.some(d => /not yet confirmed|not confirmed/.test(d.facts))).toBe(false)
    // a funding call named for its funder does not say it twice; a funder's aside goes ("Mozilla (programme not yet known)")
    const named = board({ ...PORTAL_RIM_MEMBERS, funding: PORTAL_RIM_MEMBERS.funding!.map(f => (f.id === 'opportunity/foresight-nodes'
      ? { ...f, title: 'An institute: nodes for science', funder: 'An institute (programme not yet known)' } : { ...f, funder: 'A foundation (programme not yet known)' })) })
    expect([node(named, 'opportunity/foresight-nodes').facts, node(named, 'opportunity/mozilla-local-ai-call').facts]).toEqual(['funding call', 'A foundation'])
  })

  it('short names: a card drops what its frame says and is drawn short where a short name exists; its full name stays', () => {
    expect(shownIn('Regen Knowledge Commons portal', 'Regen Knowledge Commons')).toBe('portal')
    expect(shownIn('Regen Coordination’s Safe', 'Regen Coordination')).toBeUndefined()
    // the demo's long titles (the operator's list, 4m), in the RKC's frame
    const rkc = 'Regen Knowledge Commons'
    expect([
      'Regen Knowledge Garden (Geo)', 'V1 · Commons Pipeline: Hub to Surfaces', 'Ontology v1 candidate', 'Regen Knowledge Commons Toolkit master doc',
      'Toolkit AI writing pipeline', 'Regen Toolkit public website (prototype)', 'Knowledge Commons topic space (Geo)',
    ].map(n => shortName(n, rkc))).toEqual(['Knowledge Garden (Geo)', 'V1 Pipeline', 'Ontology v1', 'Toolkit master doc', 'Toolkit AI writing', 'Toolkit website', 'topic space (Geo)'])
    // in other frames, and with none
    expect(shortName('SuperBenefit local AI', 'SuperBenefit DAO')).toBe('local AI')
    expect(shortName('Bread Solidarity Fund', 'Bread Cooperative')).toBe('Solidarity Fund')
    expect(shortName('KOI (Knowledge Organization Infrastructure)', 'Metagov')).toBe('KOI')
    expect(shortName('Regen Coordination’s Safe', 'Regen Coordination')).toBe('Safe')
    expect(shortName('A joint proposal to Mozilla’s local-AI call', 'Regen Commons')).toBe('Joint proposal')
    expect(shortName('Mozilla call for local AI and local compute', 'Regen Commons')).toBe('Mozilla call')
    expect(shortName('Foresight Institute: AI for Science & Safety Nodes (RFP)')).toBe('Foresight Institute')
    expect(shortName('Dimensional Frame Harness')).toBe('Dimensional Frame')
    expect(shortName('Collegiate Standard')).toBeUndefined()
    expect(shortName('org-os')).toBeUndefined()
    // on the board: drawn short, its name whole
    const b = board(WITH_SITE)
    expect(['project/rkc-portal', 'project/regen-knowledge-garden', 'project/v1-commons-pipeline', 'project/ontology-v1', 'project/toolkit-v1-site', 'call/regen-knowledge-commons-sync']
      .map(id => node(b, id).shown)).toEqual(['portal', 'Knowledge Garden (Geo)', 'V1 Pipeline', 'Ontology v1', 'Toolkit website', 'sync'])
    expect(node(b, 'project/toolkit-v1-site').item.name).toBe('Regen Toolkit public website (prototype)')
    // people and organisations keep their names
    expect(b.items.filter(d => ['person', 'organization'].includes(d.item.kind)).some(d => d.shown !== undefined)).toBe(false)
    // and on a card narrower than the name: its tag, then its last words go, never a word cut (1024's cards hold 20)
    expect([nameRoom(200, false), nameRoom(188, false), nameRoom(147, true)]).toEqual([22, 20, 20])
    expect(fitName('Knowledge Garden (Geo)', 22)).toBe('Knowledge Garden (Geo)')
    expect(fitName('Knowledge Garden (Geo)', 20)).toBe('Knowledge Garden')
    expect(fitName('Nodes for science and safety', 20)).toBe('Nodes for science')
    expect(fitName('Mozilla call', 20)).toBe('Mozilla call')
  })

  it('in public: only the named (Lu, with co-fund), nothing unconfirmed, Regen Commons still dashed', () => {
    const b = board(PORTAL_RIM_PUBLIC)
    expect(b.frames.map(f => f.label)).toEqual([
      'Regen Coordination', 'Regen Knowledge Commons', 'People', 'Regen Commons', 'ReFi DAO', 'Greenpill Network', 'Bread Cooperative', BOARD_LABEL.calls, BOARD_LABEL.docs,
    ])
    expect(frame(b, 'People').ids).toEqual(['person-1', 'project/co-fund'])
    expect(frame(b, 'Regen Commons').ids).toEqual(['organization/regen-commons'])
    expect(node(b, 'organization/regen-commons')).toMatchObject({ facts: 'no projects on record', states: ['proposed'] })
    expect(JSON.stringify(b)).not.toMatch(/\b(Ada|Teo|Dev|Max|Rae|Kai|Lee|Hana)\b|growfi|Funding Commons|Weave|unconfirmed|not confirmed|not yet confirmed|rkc-sync-notes|Sync notes/)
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

  it('the toggles: off, their cards, links and frames go; on, they come back; RC’s calls and funds are “Calls & funds”, the RKC’s sync stays', () => {
    expect(BOARD_EXTRAS.map(x => x.label)).toEqual(['Docs & artifacts', 'Funding calls', 'Calls & funds'])
    const b = board(PORTAL_RIM_MEMBERS)
    expect(b.extras.calls).toEqual(['opportunity/foresight-nodes'])
    expect(b.extras.funds).toEqual(['call/rc-community-spotlight', 'fund/rc-gardens-pool', 'fund/rc-safe'])
    const off = showing(b, NONE, opened(b))
    expect(frame(off, 'Regen Coordination').ids).toEqual([RC, 'project/org-os'])
    expect(frame(off, 'Regen Knowledge Commons').ids.at(-1)).toBe('call/regen-knowledge-commons-sync')
    expect(off.frames.map(f => f.label)).not.toContain(BOARD_LABEL.calls)
    const every = showing(b, ALL, opened(b))
    expect(every.items).toEqual(b.items)
    expect(every.links).toEqual(b.links)
  })

  it('lines at rest (4n): between two cards of one frame; the organisations’ with RC or Regen Commons, card to card; each person’s to what is packed beside them — the rest while an end is lit', () => {
    const b = atRest(PORTAL_RIM_MEMBERS)
    expect(drawn(b).sort()).toEqual([
      'organization/bread-cooperative>organization/regen-coordination', 'organization/greenpill>organization/regen-coordination',
      'organization/refi-dao>organization/regen-coordination', 'organization/regen-commons>organization/metagov',
      'person-1>project/co-fund', 'person-2>project/weave', 'person-4>project/collegiate-standard', 'person-4>project/dimensional-frame-harness', 'person-4>project/polymathy',
      'project/refi-dao-koi-node>project/refi-dao-knowledge-commons', 'project/regen-knowledge-garden>project/kc-topic-space',
      'project/rkc-portal>project/org-os-kms', 'project/v1-commons-pipeline>project/ontology-v1',
      'proposal/mozilla-local-ai-proposal>opportunity/mozilla-local-ai-call',
    ])
    expect([...b.rest].sort()).toEqual(drawn(b).filter(k => k.startsWith('organization/') || k.startsWith('person-')).sort())
    // across the nesting (kms in the RKC, org-os in RC's own cards), a person's to anything else, an organisation's between
    // two other homes (ReFi DAO and Metagov, through KOI): quiet
    for (const k of ['project/org-os-kms>project/org-os', 'person-1>project/org-os', 'person-1>organization/refi-dao', 'person-2>organization/greenpill', 'organization/refi-dao>organization/metagov'])
      expect(b.quiet.has(k), k).toBe(true)
    // in the records' words, the draft dashed
    const link = (k: string) => b.links.find(l => linkKey(l) === k)!
    expect(link('organization/refi-dao>organization/regen-coordination')).toEqual({ from: 'organization/refi-dao', to: RC, label: 'member' })
    expect(link('organization/regen-commons>organization/metagov')).toMatchObject({ label: 'works with', dashed: true })
    // "Also connected" closed: its people's lines are the card's, quiet; opened, theirs, quiet
    expect(drawn(b).some(k => k.includes(ALSO))).toBe(false)
    expect(drawn(showing(board(PORTAL_RIM_MEMBERS), NONE, new Set([ALSO]))).some(k => /person-[389]/.test(k))).toBe(false)
    expect(labelled({ from: 'person-1', to: 'project/org-os', label: 'lead' })).toBe(false)
    expect(labelled({ from: 'proposal/mozilla-local-ai-proposal', to: 'project/koi', label: 'centred on' })).toBe(true)
  })

  it('links: projects’ connections in the page’s words, people to what they lead, take part in or bring, organisations, each proposal to its call', () => {
    const b = board(PORTAL_RIM_MEMBERS)
    expect(b.links).toEqual(expect.arrayContaining([
      { from: 'project/refi-dao-knowledge-commons', to: 'project/org-os', label: 'uses' },
      { from: 'project/funding-commons', to: 'project/weave', label: 'uses' },
      { from: 'person-1', to: 'project/org-os', label: 'lead · brings' },
      { from: 'person-2', to: 'proposal/mozilla-local-ai-proposal', label: 'proposer · contributor' },
      { from: 'proposal/mozilla-local-ai-proposal', to: 'project/koi', label: 'centred on' },
      { from: 'organization/bread-cooperative', to: RC, label: 'works with' },
      { from: 'organization/greenpill', to: RC, label: 'member' },
    ]))
    const ids = new Set(b.items.map(d => d.item.id))
    for (const k of b.links) expect(ids.has(k.from) && ids.has(k.to), `${k.from}>${k.to}`).toBe(true)
    expect(new Set(b.links.map(linkKey)).size).toBe(b.links.length)
  })

  it('cards lead to records: a project to its row, a person to their panel, an organisation to its node, a call to Ways to participate', () => {
    const b = board(PORTAL_RIM_MEMBERS)
    expect([node(b, 'project/org-os').href, node(b, 'person-8').href, node(b, 'organization/refi-dao').href, node(b, 'call/regen-knowledge-commons-sync').href, node(b, RKC.id).href])
      .toEqual(['#project-org-os', '#rim-panel-person-8', '#org-refi-dao', '#call-regen-knowledge-commons-sync', '#org-regen-knowledge-commons'])
  })

  it('each card carries its kind’s glyph, never the generic file', () => {
    const b = board(PORTAL_RIM_MEMBERS)
    const glyph = (id: string) => node(b, id).glyph
    expect([glyph('project/org-os'), glyph('call/rc-community-spotlight'), glyph('proposal/mozilla-local-ai-proposal'), glyph('opportunity/mozilla-local-ai-call'),
      glyph('organization/regen-commons'), glyph('person-1'), glyph('fund/rc-safe'), glyph('docs/notes@organization/regen-knowledge-commons')])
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

  it('1440 (4o): placed by relation — RC ⊃ RKC, People under it with room above; the homes tied to RC beside it, ReFi DAO level with its card; Regen Commons top-right, Metagov just under its card, Gaia AI under Metagov (KOI); SuperBenefit level with whom it is reached through', () => {
    const lay = page(rest(), W[1440])
    const [rc, rkc, people, commons, refi, metagov, bread, gaia, sb, greenpill] = ['Regen Coordination', 'Regen Knowledge Commons', 'People', 'Regen Commons', 'ReFi DAO', 'Metagov', 'Bread Cooperative', 'Gaia AI', 'SuperBenefit DAO', 'Greenpill Network'].map(l => box(lay, l))
    const g = gutterAt(W[1440])
    const { gutter, pad } = BOARD_SPACE.wide
    const cw = cardWidth(W[1440])!
    expect(g).toBe(BOARD_GUTTER_MAX)
    expect(inside(rkc!, rc!)).toBe(true)
    expect(rkc!.tag).toBe('part of Regen Coordination')
    expect(people!.x).toBe(rc!.x)
    expect(people!.y - (rc!.y + rc!.h)).toBe(g)
    // sized to what they hold: People two cards wide, narrower than RC's frame round the RKC's; no frame stretched
    expect(people!.w).toBeLessThan(rc!.w)
    for (const f of [commons, refi, metagov, bread, gaia, sb]) expect(f!.w, f!.label).toBe(cw + 2 * pad)
    // the homes tied to RC in a column beside it, a wide gutter between: ReFi DAO's card level with RC's (a straight line)
    expect(refi!.x - (rc!.x + rc!.w)).toBe(g)
    for (const f of [bread, greenpill]) expect(f!.x, f!.label).toBe(refi!.x)
    expect(at(lay, 'organization/refi-dao').y).toBe(at(lay, RC).y)
    expect(bread!.y - (refi!.y + refi!.h)).toBe(gutter)
    // Regen Commons top-right, its own card last so its line to Metagov just under is short and straight
    expect(commons!.y).toBe(rc!.y)
    expect(commons!.x - (refi!.x + refi!.w)).toBe(g)
    expect(commons!.tag).toBe('proposed')
    expect(at(lay, 'organization/regen-commons').y).toBe(Math.max(...lay.nodes.filter(n => inside(cardBox(n), commons!)).map(n => n.y)))
    expect(metagov!.x).toBe(commons!.x)
    expect(metagov!.y - (commons!.y + commons!.h)).toBe(gutter)
    expect(at(lay, 'organization/metagov').x).toBe(at(lay, 'organization/regen-commons').x)
    // Gaia AI under Metagov (its Regen KOI uses Metagov's KOI)
    expect(gaia!.x).toBe(metagov!.x)
    expect(gaia!.y - (metagov!.y + metagov!.h)).toBe(gutter)
    // SuperBenefit in the column beside the people, its project level with the person it is reached through
    expect(sb!.x).toBe(refi!.x)
    expect(at(lay, 'project/superbenefit-local-ai').y).toBe(at(lay, 'person-6').y)
    // RC's own card ends its row, beside the gutter
    expect(at(lay, RC).x).toBeGreaterThan(at(lay, 'project/org-os').x)
    // a joined pair one under the other (room for its word): the portal under the kms, Ontology under V1, the garden under the topic space
    for (const [a, c] of [['project/org-os-kms', 'project/rkc-portal'], ['project/v1-commons-pipeline', 'project/ontology-v1'], ['project/kc-topic-space', 'project/regen-knowledge-garden']] as const) {
      expect(at(lay, c).x, c).toBe(at(lay, a).x)
      expect(at(lay, c).y - at(lay, a).y, c).toBe(LAYOUT.nodeH + BOARD_SPACE.wide.down)
    }
    // the people's frame keeps its order, a person's projects beside them
    expect(at(lay, 'project/co-fund').y).toBe(at(lay, 'person-1').y)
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
    expect(at(lay, RKC.id).w).toBe(full)
    expect(at(lay, 'call/regen-knowledge-commons-sync').w).toBe(full)
    // without the names (a cell holds it): beside its first card
    expect(at(boardLayout(b, W[1440]), RKC.id).w).toBe(cw)
  })

  it('1024 (4o): the same idea in one column beside — the homes tied to RC first (ReFi DAO level with its card), then Regen Commons, Metagov and Gaia AI; SuperBenefit under the people', () => {
    const lay = page(rest(), W[1024])
    const [rc, people, commons, metagov, refi, bread, greenpill, gaia, sb] = ['Regen Coordination', 'People', 'Regen Commons', 'Metagov', 'ReFi DAO', 'Bread Cooperative', 'Greenpill Network', 'Gaia AI', 'SuperBenefit DAO'].map(l => box(lay, l))
    const g = gutterAt(W[1024])
    const { gutter } = BOARD_SPACE.two
    expect(g).toBeGreaterThanOrEqual(96)
    expect(people!.x).toBe(rc!.x)
    expect(refi!.x - (rc!.x + rc!.w)).toBe(g)
    for (const f of [bread, greenpill, commons, metagov, gaia]) expect(f!.x, f!.label).toBe(refi!.x)
    expect(at(lay, 'organization/refi-dao').y).toBe(at(lay, RC).y)
    const ys = [refi, bread, greenpill, commons, metagov, gaia].map(f => f!.y)
    expect(ys).toEqual([...ys].sort((a, b) => a - b))
    expect(metagov!.y - (commons!.y + commons!.h)).toBe(gutter)
    expect(sb!.x).toBe(people!.x)
    expect(sb!.y).toBeGreaterThan(people!.y + people!.h)
    // one card wide, every one of them
    expect(at(lay, 'organization/greenpill').w).toBe(cardWidth(W[1024]))
    expect(at(lay, 'organization/metagov').w).toBe(cardWidth(W[1024]))
  })

  it('390: one column, in order — RC ⊃ RKC, People, Regen Commons, the other homes; its links between frames rest unseen there', () => {
    const lay = page(rest(), W[390])
    const order = ['Regen Coordination', 'People', 'Regen Commons', 'ReFi DAO', 'Metagov', 'Gaia AI', 'SuperBenefit DAO', 'Bread Cooperative', 'Greenpill Network']
    const ys = order.map(l => box(lay, l))
    expect(new Set(ys.map(f => f.x)).size).toBe(1)
    expect(ys.map(f => f.y)).toEqual([...ys.map(f => f.y)].sort((a, b) => a - b))
    expect(inside(box(lay, 'Regen Knowledge Commons'), box(lay, 'Regen Coordination'))).toBe(true)
    for (const f of lay.frames!) expect(f.x + f.w).toBeLessThanOrEqual(W[390])
    // an organisation's line would run the board's height: hushed; the people's short ones stay
    expect([...lay.hush!].sort()).toEqual(['organization/bread-cooperative>organization/regen-coordination', 'organization/greenpill>organization/regen-coordination',
      'organization/refi-dao>organization/regen-coordination', 'organization/regen-commons>organization/metagov'])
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
      const sets = [b.links.filter(k => !b.quiet.has(linkKey(k))), ...b.items.filter(d => d.item.kind === 'person' || d.item.id === ALSO).map(d => lit(d.item.id)), lit('organization/refi-dao')]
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

  it('the organisations’ lines at rest run card to card through the gutters: RC’s to ReFi DAO straight across, to Bread and Greenpill down the gutter beside it', () => {
    const { lay, byId, route } = routes(rest(), W[1440])
    const [rc, refi] = [byId.get(RC)!, byId.get('organization/refi-dao')!]
    expect(route('organization/refi-dao', RC)).toEqual([{ x: refi.x, y: refi.y + refi.h / 2 }, { x: rc.x + rc.w, y: rc.y + rc.h / 2 }])
    const gutter = box(lay, 'Regen Coordination').x + box(lay, 'Regen Coordination').w + gutterAt(W[1440]) / 2
    for (const home of ['organization/bread-cooperative', 'organization/greenpill']) {
      const pts = route(home, RC)
      // in the gutter's middle, out of every frame
      expect(pts.some((p, i) => i > 0 && p.x === gutter && pts[i - 1]!.x === gutter), home).toBe(true)
    }
    // Regen Commons to Metagov: straight down, bottom to top, short
    const [rcom, meta] = [byId.get('organization/regen-commons')!, byId.get('organization/metagov')!]
    expect(route('organization/regen-commons', 'organization/metagov')).toEqual([{ x: rcom.x + rcom.w / 2, y: rcom.y + rcom.h }, { x: meta.x + meta.w / 2, y: meta.y }])
    expect(meta.y - (rcom.y + rcom.h)).toBeLessThanOrEqual(2 * BOARD_SPACE.wide.pad + BOARD_SPACE.wide.gutter + 20)
  })

  it('the facing sides: two cards side by side join side to side; one above another, bottom to top', () => {
    const { byId, route } = routes(rest(), W[1440])
    const [v1, onto] = [byId.get('project/v1-commons-pipeline')!, byId.get('project/ontology-v1')!]
    expect(route('project/v1-commons-pipeline', 'project/ontology-v1')).toEqual([{ x: v1.x + v1.w / 2, y: v1.y + v1.h }, { x: onto.x + onto.w / 2, y: onto.y }])
    const [lu, co] = [byId.get('person-1')!, byId.get('project/co-fund')!]
    expect(route('person-1', 'project/co-fund')).toEqual([{ x: lu.x + lu.w, y: lu.y + lu.h / 2 }, { x: co.x, y: co.y + co.h / 2 }])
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
  it('the RKC board still names its people in its caption', () => {
    expect(boardCaption(board(PORTAL_RIM_MEMBERS))).toMatch(/\d+ people/)
  })
})
