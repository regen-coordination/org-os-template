/** The network's one board (iteration 3, back on top in 4g, reworked in 4h, decluttered in 4j, its last shape in 4m): the
 *  macro picture above the rim radial — every record the page draws, once, in the frame of what it belongs to. Pure: it
 *  reads the model as built (server/portal/build.ts) and draws nothing; boardLayout.ts sets its frames on the canvas.
 *  What it is for (the operator, 4m): find your own work, see what to confirm, see the big picture.
 *
 *  - The homes (ruling R74): one frame per home, its own card first ("n projects"), then its projects — every project in
 *    its home's frame, a project someone brings too (their card says "brings: …") — the calls it hosts (`callsOf`), its
 *    own funds and, behind a toggle, its documents. The portal's own home (the core, the Reeds Hearthold Commons) is
 *    drawn nested inside its parent's frame (the host, Reeds Cooperations: `inside`), its eyebrow saying "part of"; no
 *    line joins them. Every other home is open at rest; one with nothing on record is its card alone (`bare`).
 *  - The proposed container (Reeds Commons): its own frame, its eyebrow "proposed container", holding what is homed in
 *    it, each proposal and the funding call it is for. With no container, the proposals are "Joint fundraising".
 *  - The people: every active person a card, their role on its second line (and "brings: …"), followed by the projects
 *    with no home they bring, lead or take part in, packed with no empty slot. The people not active are one card,
 *    "Also connected · n", their names in its sub; opened, a frame of their cards. The unnamed are not drawn (the
 *    radial counts them). A person's lines rest until their card is pointed at, focused or opened.
 *  - A card says one fact under its name: a project its status, a person their role, an organisation its count of
 *    projects, a call its cadence, a fund its kind, a proposal its stage, a funding call its funder. What is not yet
 *    confirmed is drawn dashed and said in words only to a screen reader (`sr`). A long name is drawn short
 *    (`shortName`); the full one stays the card's accessible name, its title and its panel's.
 *  - The secondary groups, behind the plate's toggles (`BOARD_EXTRAS`, off at first; `showing`): the documents (one card
 *    per kind, with its count, in the frame of what they are of; the rest in "Docs & artifacts"), the funding calls no
 *    proposal is for ("Funding calls"), the calls and funds of every home but the core ("Calls & funds").
 *  - Lines (4n: a board with its connections): at rest, the links between two cards of one frame (its innermost), the
 *    organisations' links with the host or the container, card to card between their frames (in the records' words,
 *    dashed while not confirmed), and each person's line to the projects packed beside them (`rest`); every other — a
 *    person's, an organisation's between two other homes, a project's across frames — while one of its ends is pointed
 *    at, focused or open (`restingQuiet`). Every card is a link to where its record is drawn on the page: a project, a person or an organisation to
 *    the rim radial's node or the panel that holds it; a fund, a proposal or a funding call to its row in Funding; a call
 *    to its row in Ways to participate; a kind of documents to its row (one) or its group (more) in Docs & artifacts. A
 *    card whose record the page does not draw is no link. */
import type { MapNodeData } from '../map/HouseNode.tsx'
import type { MapGroup, MapLink } from '../map/layers.ts'
import { DOC_KINDS } from './Docs.tsx'
import { PORTAL_GLYPH, nodeGlyph } from './glyphs.ts'
import { callAnchor, orgAnchor, projectAnchor } from './Organisations.tsx'
import {
  CONNECTION_LABEL, FUND_KIND_LABEL, ORG_LINK_LABEL, PAST_LABEL, callState, ended,
  type DocumentKind, type PortalCall, type PortalDocument, type PortalFund, type PortalMember, type PortalModel, type PortalOpportunity,
  type PortalProject,
  rowAnchors, showsUnconfirmed,
  homeWords,
} from './portal.ts'
import { callsOf, peopleInOrder, rimAnchors, rimModel, rimPanelId, shownIn } from './rimModel.ts'
import { centreOrganisation, portalSettings } from './settings.ts'

export const BOARD_LABEL = {
  lane: 'People', joint: 'Joint fundraising', container: 'proposed container', independent: 'Independent', noHome: 'Home not shown',
  docs: 'Docs & artifacts', calls: 'Funding calls', funds: 'Calls & funds', also: 'Also connected', partOf: 'part of',
} as const

/** The board's secondary groups, each behind a toggle in the plate's head, off at first. */
export type BoardExtra = 'docs' | 'calls' | 'funds'
export const BOARD_EXTRAS: readonly { key: BoardExtra; label: string }[] = [
  { key: 'docs', label: BOARD_LABEL.docs }, { key: 'calls', label: BOARD_LABEL.calls }, { key: 'funds', label: BOARD_LABEL.funds },
]

/** Where a frame goes on the plate (boardLayout.ts): the host (the core's parent), the core, the people, the people
 *  not active (opened), the proposed container, every other home, a toggled group. */
export type FramePlace = 'host' | 'core' | 'people' | 'also' | 'container' | 'home' | 'extra'
/** A frame of the board: a labelled group of cards. `inside` names the frame it is drawn nested in (the core, in its
 *  host's); `tag` is said after its label in its eyebrow ("part of Reeds Cooperations", "proposed container"); `head` is
 *  its own card (an organisation's, "Also connected"), first; `bare` a home with nothing on record, drawn as its card
 *  alone. */
export interface BoardFrame extends MapGroup {
  place: FramePlace; inside?: string; tag?: string; head?: string; bare?: boolean
}

/** A card that stands for a frame's worth of cards while the frame is closed: "Also connected · n", the people not
 *  active. The frame is open when the viewer opens it (`showing`'s `open`). */
export interface Fold {
  /** The card's id. It is the frame's first card when open. */
  id: string
  /** The open frame's label. */
  group: string
  /** The cards the closed card stands for. */
  ids: string[]
  /** The card as drawn closed. */
  closed: MapNodeData
  /** The frame the closed card sits in: the people's. */
  into: string
}

export interface Board {
  items: MapNodeData[]
  links: MapLink[]
  /** The links drawn at rest though they leave a frame: the organisations' links with the host or the container, and
   *  a person's to the projects packed beside them (`from>to`). */
  rest: Set<string>
  /** In drawing order: the host, the core, the people, the people not active, the container, the other homes, the
   *  secondary groups. */
  frames: BoardFrame[]
  /** A line more for the still list, by node id: the container's note, a proposal's call and what it is centred on, a
   *  funding call's caveat. */
  lines: Record<string, string>
  /** The links drawn only while one of their ends is pointed at or focused: `from>to`. */
  quiet: Set<string>
  /** The cards behind each toggle. */
  extras: Record<BoardExtra, string[]>
  /** What a card of a kind of documents stands for: the documents' ids, by card id. */
  covers: Record<string, string[]>
  /** The frames that can be closed to one card (all open here: `showing` closes them, as the page opens). */
  folds: Fold[]
}

/** How many organisations with nothing of their own a board draws one frame each; from this many, it groups them by the
 *  way they meet the network (`LOOSE_WAYS`). */
export const LOOSE_GROUP_MIN = 6
type LooseWay = 'funds' | 'member' | 'with' | 'tool' | 'other'
/** The frames the loose organisations are grouped in, in order: an organisation goes in the first that fits it. */
export const LOOSE_WAYS: readonly { way: LooseWay; label: string }[] = [
  { way: 'funds', label: 'Funders' }, { way: 'member', label: 'Members' }, { way: 'with', label: 'Works with' },
  { way: 'tool', label: 'Platforms' }, { way: 'other', label: 'Also on the map' },
]

/** The card of the people not active, closed: it stands for them, and for their links. */
export const ALSO = 'people/also'
const slugOf = (id: string) => id.slice(id.indexOf('/') + 1)
const isOrgId = (id: string) => id.startsWith('organization/')
const isPerson = (id: string) => id.startsWith('person-') || id === ALSO
export const linkKey = (k: MapLink) => `${k.from}>${k.to}`
const named = (m: { confirmed: boolean; withdrawn?: boolean }) => m.confirmed && !m.withdrawn
/** What a screen reader hears of a card drawn dashed for it (the drawn words never say it). */
export const NOT_CONFIRMED = { entry: 'not yet confirmed', person: 'not confirmed' } as const
const NOTHING = 'no projects on record'
const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/** The board's name for a screen reader: what it holds ("6 projects, 9 people and joint fundraising, as a map"); a
 *  people-free board says no people. */
export function boardCaption(board: Pick<Board, 'items' | 'frames'>): string {
  const projects = count(board.items.filter(d => d.item.kind === 'project').length, 'project', 'projects')
  const people = board.items.filter(d => d.item.kind === 'person').length
  const framed = board.frames.some(g => g.place === 'container')
  const parts = [projects, ...(people ? [count(people, 'person', 'people')] : []), ...(framed ? ['joint fundraising'] : [])]
  return `${parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : parts[0]}, as a map`
}

/** A link drawn with its label at rest: all but a person's, whose role the person's card already says; the label
 *  stays in both cards' descriptions, and is drawn while the link is revealed. */
export const labelled = (k: MapLink): boolean => !isPerson(k.from)
/** An organisation's link on the board, in the radial's words: "member" (either way round), "works with", "part of". */
const BOARD_ORG_LABEL: Readonly<Record<keyof typeof ORG_LINK_LABEL, string>> = { ...ORG_LINK_LABEL, member_of: 'member' }
/** How many letters of a card's second line (Mono 11) a card holds: a person's "brings: …" goes to its title and its
 *  name for a screen reader when the line would be longer. */
export const FACTS_ROOM = 24

/** A name as drawn inside a frame whose label already says its first words (rimModel.ts: the rims draw it alike). */
export { shownIn }
/** The same on the board, and also when the name starts with the label's last words ("Knowledge Commons topic space" in
 *  the Reeds Hearthold Commons' frame is "topic space"). */
const shortIn = (name: string, label: string): string | undefined => {
  const words = label.trim().split(/\s+/)
  return shownIn(name, label) ?? (words.length >= 3 ? shownIn(name, words.slice(1).join(' ')) : undefined)
}

/** How long a card's name may be before it is drawn short, not counting a short tag in brackets after it ("(Geo)"). */
export const SHORT_NAME = 20
/** Words that only qualify what a thing is, dropped from a long name ("Ontology v1 candidate" → "Ontology v1"). */
const QUALIFIERS = new Set(['public', 'prototype', 'candidate', 'draft', 'pilot', 'beta', 'experimental'])
/** Little words a short name never ends on ("Millward call for" → "Millward call"). */
const LITTLE = new Set(['a', 'an', 'the', 'to', 'for', 'of', 'and', 'or', 'in', 'on', 'at', 'with', 'by', '&', '·', '-', '–', '—'])
const SEPARATOR = /^[·:,–—-]$/u
const TAG = /\s*\(([^)]*)\)$/u
/** A name without a short tag in brackets at its end: what is counted against `SHORT_NAME`. */
const body = (s: string) => { const m = TAG.exec(s); return m && m[1]!.length <= 5 ? s.slice(0, m.index) : s }
const fits = (s: string) => body(s).length <= SHORT_NAME
/** A word of a name and a word of a label alike: case aside, and a possessive ("Coordination’s") as its word. */
const alike = (w: string, l: string) => w.toLowerCase().replace(/[’']s$/u, '') === l.toLowerCase()

/** A card's name as drawn, short (iteration 4m, the operator: "no truncated mid-word labels where a short name exists"):
 *  in a frame, without what the frame's label already says (`shownIn`); then, while it is longer than `SHORT_NAME`, in
 *  turn without a subtitle (after a colon or a dash), a long note in brackets ("(prototype)"; a short tag like "(Geo)"
 *  stays), a leading article, the first words the frame's label starts with ("Reeds Hearthold Garden" in the Regen
 *  Knowledge Commons; "Reeds Cooperations’s Safe" in Reeds Cooperations), the label's words inside it ("V1 · Commons
 *  Pipeline" → "V1 Pipeline"), the words that only qualify it ("public", "candidate"), then its last words, never
 *  ending on a little word. Undefined when the name is drawn whole. */
export function shortName(name: string, label?: string): string | undefined {
  const whole = name.trim()
  let s = (label ? shortIn(whole, label) : undefined) ?? whole
  const done = () => (s === whole ? undefined : s)
  if (fits(s)) return done()
  const labelWords = (label ?? '').trim().split(/\s+/).filter(Boolean)
  const tag = () => { const m = TAG.exec(s); return m && m[1]!.length <= 5 ? s.slice(m.index) : '' }
  const words = () => body(s).trim().split(/\s+/)
  // the words again, without a separator left at an end or doubled
  const set = (ws: string[]) => {
    const kept = ws.filter((w, i, all) => !(SEPARATOR.test(w) && (i === 0 || i === all.length - 1 || SEPARATOR.test(all[i + 1] ?? ''))))
    s = `${kept.join(' ')}${tag()}`.trim()
  }
  const steps: (() => void)[] = [
    // a subtitle
    () => { s = s.replace(/\s*(?::\s|\s[—–-]\s).*$/u, '') },
    // a long note in brackets
    () => { const m = TAG.exec(s); if (m && m[1]!.length > 5) s = s.slice(0, m.index).trim() },
    // a leading article
    () => { const ws = words(); if (ws.length > 1 && /^(a|an|the)$/i.test(ws[0]!)) set(ws.slice(1)) },
    // the first words the frame's label starts with, as few as make it short (a possessive of the label goes whole)
    () => {
      const ws = words()
      const possessive = (w: string | undefined) => w !== undefined && /[’']s$/u.test(w)
      let drop = 0
      for (let n = 1; n <= Math.min(labelWords.length, ws.length - 1); n++) {
        if (!ws.slice(0, n).every((w, i) => alike(w, labelWords[i]!))) break
        if (possessive(ws[n]) && n < labelWords.length && alike(ws[n]!, labelWords[n]!)) continue
        drop = n
        if (ws.slice(n).join(' ').length <= SHORT_NAME) break
      }
      if (drop) set(ws.slice(drop))
    },
    // the label's words inside it (and the separator they leave)
    () => {
      const ws = words()
      const kept = ws.filter((w, i) => i === 0 || !labelWords.some(l => alike(w, l)))
      if (kept.length < ws.length) set(kept.filter((w, i) => !(SEPARATOR.test(w) && kept.length !== ws.length && i > 0)))
    },
    // the words that only qualify it
    () => { const ws = words(); const kept = ws.filter(w => !QUALIFIERS.has(w.toLowerCase())); if (kept.length && kept.length < ws.length) set(kept) },
    // its last words
    () => {
      let ws = words()
      while (ws.length > 1 && (ws.join(' ').length > SHORT_NAME || LITTLE.has(ws.at(-1)!.toLowerCase()))) ws = ws.slice(0, -1)
      set(ws)
    },
  ]
  for (const step of steps) {
    if (fits(s)) break
    step()
  }
  // a name that lost its article starts with a capital, as it did
  if (/^(a|an|the)\s/i.test(whole) && s !== whole && !/^(a|an|the)\s/i.test(s)) s = s.charAt(0).toUpperCase() + s.slice(1)
  return done()
}

/** A name drawn on a card that holds `room` letters (or whose words `room` says fit, measured): whole when it fits; else
 *  without its tag in brackets, then without its last words (never ending on a little word), so it is not cut mid-word
 *  ("Knowledge Garden (Geo)" on a narrower card: "Knowledge Garden"). A single word too long stays, cut by the card. */
export function fitName(name: string, room: number | ((s: string) => boolean)): string {
  const fits = typeof room === 'number' ? (s: string) => s.length <= room : room
  if (fits(name)) return name
  let ws = name.replace(TAG, '').trim().split(/\s+/)
  while (ws.length > 1 && (!fits(ws.join(' ')) || LITTLE.has(ws.at(-1)!.toLowerCase()))) ws = ws.slice(0, -1)
  return ws.join(' ')
}

/** A home's key on the board: its organisation's id, "independent", or `host:<name>` for a call's host the model holds
 *  no organisation for. */
type HomeKey = string
const INDEPENDENT: HomeKey = 'independent'
/** Projects whose home a public build kept back (LIB5 K3): one frame, named by no organisation. */
const NO_HOME: HomeKey = 'no-home'
/** The holders of documents that are no home: the people's frame, the container's, and none ("Docs & artifacts"). */
const PEOPLE = 'people'
const JOINT = 'joint'
const NO_HOLDER = 'docs'

/** The board, or null for a model with no projects to show (a DAO's; a public view with nothing confirmed). `now` is the
 *  clock a funding call's state is read against (a call no longer shown in Funding is not drawn, or is no link). */
export function boardOf(model: PortalModel, now: Date = new Date()): Board | null {
  const projects = model.projects ?? []
  if (projects.length === 0) return null
  const rim = rimModel(model)
  // every card is a link to where the page draws its record: a node or panel of the rim radial; with no rim radial (the
  // rc portal's views), its row in Projects or Organisations
  const anchors = portalSettings(model).views.includes('network') ? rimAnchors(rim) : rowAnchors(model)
  // a person's card opens their panel in the radial (iteration 4i)
  const rimPeople = new Set(rim.people.map(p => p.id))
  const orgs = model.organisations ?? []
  const orgById = new Map(orgs.map(o => [o.id, o]))
  const centre = centreOrganisation(model)
  const byProject = new Map(projects.map(p => [p.id, p]))
  const projectIds = new Set(byProject.keys())
  const shownCalls = new Map((model.funding ?? []).filter(f => callState(f, now) !== 'dropped').map(f => [f.id, f]))
  const proposals = model.proposals ?? []
  const container = model.jointFundraising?.proposedContainer
  const members = showsUnconfirmed(model)
  // a people-free model (`peopleMode: 'none'`) draws no person, whatever it still carries
  const people = model.peopleMode === 'none' ? [] : peopleInOrder(model.people).filter(m => members || named(m))
  const active = people.filter(m => m.active)
  const notActive = people.filter(m => !m.active)
  const orgHref = (id: string) => (anchors.has(id) ? { href: `#${orgAnchor(id)}` } : {})
  const homeKey = (p: PortalProject): HomeKey => ('independent' in p.home ? INDEPENDENT : 'withheld' in p.home ? NO_HOME : p.home.id)
  const homeLabel = (p: PortalProject) => ('independent' in p.home ? BOARD_LABEL.independent : 'withheld' in p.home ? BOARD_LABEL.noHome : orgById.get(p.home.id)?.name ?? homeWords(p.home))

  // The frame of the proposed container (or of the joint fundraising): its card, what is homed in it, each proposal and
  // the call it is for (once).
  const containerLabel = container ? orgById.get(container.ref.id)?.name ?? container.ref.name : BOARD_LABEL.joint
  const framed = container !== undefined || proposals.length > 0
  const jointIds: string[] = []
  const extra: MapNodeData[] = []
  const lines: Record<string, string> = {}
  if (container) {
    jointIds.push(container.ref.id)
    if (container.note) lines[container.ref.id] = container.note
    for (const p of projects) if (homeKey(p) === container.ref.id) jointIds.push(p.id)
  }
  for (const p of proposals) {
    const call = shownCalls.get(p.opportunity.id)
    const callName = call?.title ?? (model.funding ?? []).find(f => f.id === p.opportunity.id)?.title ?? p.opportunity.name
    extra.push({
      item: { id: p.id, kind: 'proposal', name: p.title, section: 'funding' },
      facts: p.status, states: [...(p.status === 'idea' || p.status === 'drafting' ? ['proposed' as const] : []), ...(p.confirmed ? [] : ['unconfirmed' as const])],
      ...(p.confirmed ? {} : { sr: NOT_CONFIRMED.entry }),
      href: `#proposal-${slugOf(p.id)}`,
    })
    jointIds.push(p.id)
    lines[p.id] = [`for ${callName}`, ...(p.centredOn.length ? [`centred on ${p.centredOn.map(r => r.name).join(', ')}`] : [])].join(' · ')
    if (!jointIds.includes(p.opportunity.id)) {
      extra.push(fundingNode(p.opportunity.id, callName, call))
      jointIds.push(p.opportunity.id)
      if (call?.caveat) lines[p.opportunity.id] = call.caveat
    }
  }
  const inJoint = new Set(jointIds)
  // the funding calls no proposal is for, in a frame of their own (a toggle)
  const fundingCalls: MapNodeData[] = []
  for (const f of shownCalls.values()) {
    if (inJoint.has(f.id)) continue
    fundingCalls.push(fundingNode(f.id, f.title, f))
    if (f.caveat) lines[f.id] = f.caveat
  }

  // The people's roles, read on what the board draws: the shown projects and proposals.
  const targets = new Set([...projectIds, ...proposals.map(p => p.id)])
  const rolesOf = (m: PortalMember) => m.roles.filter(r => targets.has(r.on))
  const personLinks: MapLink[] = people.flatMap(m => {
    const byTarget = new Map<string, string[]>()
    for (const r of rolesOf(m)) byTarget.set(r.on, [...(byTarget.get(r.on) ?? []), r.role])
    return [...byTarget].map(([to, words]) => ({ from: m.id, to, label: [...new Set(words)].join(' · ') }))
  })
  // the projects with no home, after the active person who brings them, else leads them, else takes part (each once)
  const isIndependent = (id: string) => { const p = byProject.get(id); return p !== undefined && 'independent' in p.home && !inJoint.has(id) }
  const beside: Record<string, string[]> = {}
  const placed = new Set<string>()
  for (const role of ['brings', 'lead', 'participant'] as const) {
    for (const m of active) {
      for (const r of rolesOf(m)) {
        if (r.role !== role || placed.has(r.on) || !isIndependent(r.on)) continue
        placed.add(r.on)
        beside[m.id] = [...(beside[m.id] ?? []), r.on]
      }
    }
  }
  const order = (id: string) => projects.findIndex(p => p.id === id)
  for (const ids of Object.values(beside)) ids.sort((a, b) => order(a) - order(b))
  // whose each packed project is: said on its card, so a row of projects with no person beside it still reads
  const ownerOf = new Map<string, string>()
  for (const m of active) for (const id of beside[m.id] ?? []) ownerOf.set(id, m.name)

  // The homes, in the order they first come, the core's host and the core first, without what the container's frame or
  // the people hold: each home's projects, then the calls it hosts, then its funds.
  const core = centre?.id
  const host = centre?.partOf?.id
  const homes = new Map<HomeKey, { label: string; ids: string[] }>()
  for (const key of [host, core]) if (key && orgById.has(key)) homes.set(key, { label: orgById.get(key)!.name, ids: [] })
  const put = (key: HomeKey, label: string, id: string) => {
    const h = homes.get(key) ?? { label, ids: [] }
    h.ids.push(id)
    homes.set(key, h)
  }
  for (const p of projects) if (!inJoint.has(p.id) && !placed.has(p.id)) put(homeKey(p), homeLabel(p), p.id)

  // The calls, each where the panels place it (`callsOf`); a call with no host is drawn nowhere.
  const callHome = new Map<string, HomeKey>()
  for (const o of orgs) for (const c of callsOf(model, o.id)) if (!callHome.has(c.id)) callHome.set(c.id, o.id)
  const callNode = (c: PortalCall): MapNodeData => ({
    item: { id: c.id, kind: 'call', name: c.name, section: 'participate' },
    facts: firstClause(c.cadence) || c.timezone || 'call', states: c.confirmed ? [] : ['unconfirmed'], href: `#${callAnchor(c.id)}`,
    ...(c.confirmed ? {} : { sr: NOT_CONFIRMED.entry }),
  })
  const callNodes: MapNodeData[] = []
  const jointMore: string[] = []
  for (const c of model.calls ?? []) {
    const key = callHome.get(c.id) ?? (c.host.trim() ? `host:${c.host.trim().toLowerCase()}` : null)
    if (key === null) continue
    callNodes.push(callNode(c))
    if (key === container?.ref.id) jointMore.push(c.id)
    else put(key, orgById.get(key)?.name ?? c.host.trim(), c.id)
  }

  // Our own funds, in their holder's frame: an organisation's in its own, a project's where the project is.
  const fundNode = (f: PortalFund): MapNodeData => ({
    item: { id: f.id, kind: 'fund', name: f.title, section: 'funding' },
    facts: FUND_KIND_LABEL[f.kind], states: f.confirmed ? [] : ['unconfirmed'], href: `#fund-${slugOf(f.id)}`,
    ...(f.confirmed ? {} : { sr: NOT_CONFIRMED.entry }),
  })
  const fundNodes: MapNodeData[] = []
  const peopleMore: string[] = []
  for (const f of model.funds ?? []) {
    const p = byProject.get(f.of.id)
    const key = p ? (inJoint.has(p.id) ? JOINT : placed.has(p.id) ? PEOPLE : homeKey(p)) : isOrgId(f.of.id) ? f.of.id : null
    if (key === null) continue
    fundNodes.push(fundNode(f))
    if (key === JOINT || key === container?.ref.id) jointMore.push(f.id)
    else if (key === PEOPLE) peopleMore.push(f.id)
    else put(key, p ? homeLabel(p) : orgById.get(f.of.id)?.name ?? f.of.name, f.id)
  }
  jointIds.push(...jointMore)

  // The organisations the page draws as nodes that hold nothing on the board are homes too: their card alone. A home
  // with nothing of its own and no node on the page is not drawn (but the core and its host).
  for (const o of orgs) if (anchors.has(o.id) && !homes.has(o.id) && o.id !== container?.ref.id) homes.set(o.id, { label: o.name, ids: [] })
  for (const [key, h] of homes) if (h.ids.length === 0 && !anchors.has(key) && key !== host && key !== core) homes.delete(key)

  // A network's own nodes (iteration 4p, the sourced network maps): an organisation with nothing of its own on the board
  // that is part of another home is a card in that home's frame (the innermost home up its chain that keeps a frame),
  // not a frame of its own; the frame says "part of", so no line does.
  const kept = new Set([host, core, container?.ref.id].filter((x): x is string => x !== undefined))
  // its parent: the entry's own part_of, else a current part_of record of it
  const parentOf = (k: string) => orgById.get(k)?.partOf?.id
    ?? (model.orgLinks ?? []).find(l => l.from === k && l.kind === 'part_of' && !l.past && isOrgId(l.to))?.to
  const foldsIn = (k: string) => isOrgId(k) && !kept.has(k) && homes.get(k)?.ids.length === 0 && homes.has(parentOf(k) ?? '')
  const foldedInto = new Map<string, string>()
  for (const k of homes.keys()) {
    if (!foldsIn(k)) continue
    let to = parentOf(k)!
    const seen = new Set([k])
    while (foldsIn(to) && !seen.has(to)) { seen.add(to); to = parentOf(to)! }
    foldedInto.set(k, to)
  }
  for (const [k, to] of foldedInto) { homes.delete(k); homes.get(to)?.ids.push(k) }
  // The rest of the organisations with nothing of their own, when there are many (a network's map: its funders, its
  // partners, the platforms it uses): one frame per way they meet the network, not a frame each.
  // (a member of the core or its host keeps its own frame, and its line: the network's members are what it is made of)
  const memberHere = (k: string) => (model.orgLinks ?? []).some(l => l.from === k && l.kind === 'member_of' && !l.past && kept.has(l.to))
  const loose = [...homes.keys()].filter(k => isOrgId(k) && !kept.has(k) && homes.get(k)!.ids.length === 0 && !memberHere(k))
  const grouped = new Map<string, string>()
  if (loose.length >= LOOSE_GROUP_MIN) {
    const ways = (id: string): Set<LooseWay> => {
      const out = new Set<LooseWay>()
      for (const l of model.orgLinks ?? []) {
        if (l.from === id) out.add(l.kind === 'funds' ? 'funds' : l.kind === 'member_of' ? 'member' : l.kind === 'uses' ? 'other' : l.kind === 'collaborates_with' ? 'with' : 'other')
        if (l.to === id) out.add(l.kind === 'uses' ? 'tool' : l.kind === 'collaborates_with' ? 'with' : 'other')
      }
      for (const p of projects) for (const c of p.connections) if (c.to.id === id) out.add(c.kind === 'uses' ? 'tool' : c.kind === 'collaborates_with' ? 'with' : 'other')
      return out
    }
    for (const k of loose) {
      const w = ways(k)
      const way = LOOSE_WAYS.find(x => w.has(x.way)) ?? LOOSE_WAYS.at(-1)!
      const key = `group:${way.way}`
      homes.delete(k)
      if (!homes.has(key)) homes.set(key, { label: way.label, ids: [] })
      homes.get(key)!.ids.push(k)
      grouped.set(k, key)
    }
    // the frames in the order of the ways
    const order = [...homes.keys()]
    const rank = (k: string) => (k.startsWith('group:') ? 1000 + LOOSE_WAYS.findIndex(x => `group:${x.way}` === k) : order.indexOf(k))
    const sorted = [...homes].sort((a, b) => rank(a[0]) - rank(b[0]))
    homes.clear()
    for (const [k, v] of sorted) homes.set(k, v)
  }
  /** The organisations drawn as a card in another frame: a network's nodes, and the grouped. */
  const carded = new Set([...foldedInto.keys(), ...grouped.keys()])
  const onBoard = (id: string) => (isOrgId(id) ? homes.has(id) || carded.has(id) || id === container?.ref.id : projectIds.has(id))
  const orgLinks = (model.orgLinks ?? []).filter(l => l.from !== l.to && onBoard(l.from) && onBoard(l.to))

  // Each home organisation's own card, first in its frame: its name and its count of projects.
  const projectsIn = (ids: string[]) => ids.filter(id => projectIds.has(id)).length
  const orgCard = (id: string, name: string, held: number): MapNodeData => ({
    item: { id, kind: 'organization', name, section: 'network' },
    facts: held ? count(held, 'project', 'projects') : NOTHING, states: [], ...orgHref(id),
  })
  const orgCards: MapNodeData[] = []
  for (const [key, home] of homes) {
    if (!isOrgId(key)) continue
    orgCards.push(orgCard(key, orgById.get(key)?.name ?? home.label, projectsIn(home.ids)))
    home.ids.unshift(key)
  }
  // a node's or a grouped organisation's card says what it is (its kind in its own words), else nothing more
  for (const id of carded) {
    const o = orgById.get(id)
    if (o) orgCards.push({ item: { id, kind: 'organization', name: o.name, section: 'network' }, facts: o.type ?? 'organisation', states: [], ...orgHref(id) })
  }
  if (container) {
    const card = orgCard(container.ref.id, containerLabel, projectsIn(jointIds))
    orgCards.push({
      ...card, item: { ...card.item, section: 'funding' }, states: ['proposed'],
      // its node on the rim (proposed), else its row in Funding's joint fundraising
      ...(anchors.has(container.ref.id) ? orgHref(container.ref.id) : { href: '#joint-fundraising' }),
      ...(container.note ? { note: container.note } : {}),
    })
  }

  // The people's frame: each active person, then what has no home and comes with them.
  const peopleIds = [...active.flatMap(m => [m.id, ...(beside[m.id] ?? [])]), ...peopleMore]

  // The documents (a toggle): one card per kind in the frame of what they are of, with its count; those no frame on the
  // board holds in "Docs & artifacts".
  const frameOfId = new Map<string, string>()
  for (const [key, h] of homes) for (const id of h.ids) frameOfId.set(id, key)
  for (const id of peopleIds) frameOfId.set(id, PEOPLE)
  for (const id of jointIds) frameOfId.set(id, JOINT)
  const holderOf = (d: PortalDocument): string => {
    if (!d.of) return NO_HOLDER
    if (isOrgId(d.of.id)) return homes.has(d.of.id) ? d.of.id : d.of.id === container?.ref.id ? JOINT : NO_HOLDER
    return frameOfId.get(d.of.id) ?? NO_HOLDER
  }
  const holderLabel = (holder: string) => (holder === PEOPLE ? BOARD_LABEL.lane : holder === JOINT ? containerLabel : homes.get(holder)?.label)
  const docSets = new Map<string, { holder: string; kind: DocumentKind; docs: PortalDocument[] }>()
  for (const k of DOC_KINDS) {
    for (const d of model.documents ?? []) {
      if (d.kind !== k.kind) continue
      const holder = holderOf(d)
      const id = `docs/${k.kind}@${holder === JOINT ? container?.ref.id ?? JOINT : holder}`
      const set = docSets.get(id) ?? { holder, kind: k.kind, docs: [] }
      set.docs.push(d)
      docSets.set(id, set)
    }
  }
  const docNodes: MapNodeData[] = []
  const covers: Record<string, string[]> = {}
  const looseDocs: string[] = []
  for (const [id, { holder, kind, docs }] of docSets) {
    const label = holder !== NO_HOLDER ? holderLabel(holder) : undefined
    docNodes.push({
      item: { id, kind: 'documents', name: `${DOC_KINDS.find(k => k.kind === kind)!.name} · ${docs.length}`, section: 'docs' },
      facts: docs.map(d => (label ? shortIn(d.title, label) : undefined) ?? d.title).join(' · '), states: [], glyph: PORTAL_GLYPH[kind],
      href: docs.length === 1 ? `#document-${slugOf(docs[0]!.id)}` : `#docs-${kind}`,
    })
    covers[id] = docs.map(d => d.id)
    if (holder === NO_HOLDER) looseDocs.push(id)
    else if (holder === PEOPLE) peopleIds.push(id)
    else if (holder === JOINT) jointIds.push(id)
    else homes.get(holder)!.ids.push(id)
  }

  // The people not active: one card, "Also connected · n", their names in its sub; opened, their cards.
  const alsoLabel = `The people also connected: ${notActive.length}`
  const alsoCard: MapNodeData = {
    item: { id: ALSO, kind: 'people', name: `${BOARD_LABEL.also} · ${notActive.length}`, section: 'network' }, glyph: PORTAL_GLYPH.person,
    facts: notActive.map(m => m.name).join(', '), states: notActive.some(named) ? [] : ['unconfirmed'], toggle: { open: true, label: alsoLabel },
  }
  const folds: Fold[] = notActive.length > 0
    ? [{ id: ALSO, group: BOARD_LABEL.also, ids: notActive.map(m => m.id), into: BOARD_LABEL.lane, closed: { ...alsoCard, toggle: { open: false, label: alsoLabel } } }]
    : []

  // The frames, in drawing order.
  const homeFrame = (key: HomeKey, place: FramePlace): BoardFrame => {
    const h = homes.get(key)!
    const head = isOrgId(key) ? key : undefined
    return { label: h.label, ids: h.ids, place, ...(head ? { head } : {}), ...(place === 'home' && head && h.ids.length === 1 ? { bare: true } : {}) }
  }
  const hostFrame = host && homes.has(host) ? homeFrame(host, 'host') : null
  const coreFrame = core && homes.has(core) ? homeFrame(core, 'core') : null
  const frames: BoardFrame[] = [
    ...(hostFrame ? [hostFrame] : []),
    ...(coreFrame ? [{ ...coreFrame, ...(hostFrame ? { inside: hostFrame.label, tag: `${BOARD_LABEL.partOf} ${hostFrame.label}` } : {}) }] : []),
    ...(people.length ? [{ label: BOARD_LABEL.lane, ids: peopleIds, place: 'people' as const }] : []),
    ...(notActive.length ? [{ label: BOARD_LABEL.also, ids: [ALSO, ...notActive.map(m => m.id)], place: 'also' as const, head: ALSO }] : []),
    ...(framed ? [{ label: containerLabel, ids: jointIds, place: 'container' as const, ...(container ? { head: container.ref.id, tag: BOARD_LABEL.container } : {}) }] : []),
    ...[...homes.keys()].filter(k => k !== host && k !== core).map(k => homeFrame(k, 'home')),
    ...(fundingCalls.length ? [{ label: BOARD_LABEL.calls, ids: fundingCalls.map(d => d.item.id), place: 'extra' as const }] : []),
    ...(looseDocs.length ? [{ label: BOARD_LABEL.docs, ids: looseDocs, place: 'extra' as const }] : []),
  ]

  // Inside a frame a card does not repeat what the frame's label says, and a long name is drawn short (`shortName`);
  // its full name stays its accessible name and its title. People and organisations keep their names.
  const frameLabel = frameOfCards(frames)
  const ownWords = (id: string) => { const l = frameLabel.get(id); return l === BOARD_LABEL.lane || l === BOARD_LABEL.independent ? undefined : l }
  const shortened = (d: MapNodeData): MapNodeData => {
    if (['person', 'people', 'organization', 'documents'].includes(d.item.kind)) return d
    const shown = shortName(d.item.name, ownWords(d.item.id))
    return shown ? { ...d, shown } : d
  }
  const glyphed = (d: MapNodeData): MapNodeData => {
    if (d.glyph) return d
    const glyph = nodeGlyph(d.item.kind)
    return glyph ? { ...d, glyph } : d
  }
  const projectNode = (p: PortalProject): MapNodeData => ({
    item: { id: p.id, kind: 'project', name: p.name, section: 'network' },
    facts: ownerOf.has(p.id) ? `${p.status} · ${ownerOf.get(p.id)}` : p.status, states: p.confirmed ? [] : ['unconfirmed'], ...(p.confirmed ? {} : { sr: NOT_CONFIRMED.entry }),
    ...(anchors.has(p.id) ? { href: `#${projectAnchor(p.slug)}` } : {}),
  })
  // a person's card: their role on what the board draws (lead, else a participant; a proposer, else a contributor), then
  // what they bring, by the name the board draws it by; else what they belong to
  const shownName = (id: string) => { const p = byProject.get(id); return p ? shortName(p.name, ownWords(id)) ?? p.name : id }
  const personNode = (m: PortalMember): MapNodeData => {
    const roles = new Set(rolesOf(m).map(r => r.role))
    const words = [roles.has('lead') ? 'lead' : roles.has('participant') ? 'participant' : null, roles.has('proposer') ? 'proposer' : roles.has('contributor') ? 'contributor' : null]
      .filter((w): w is string => w !== null)
    const brings = rolesOf(m).filter(r => r.role === 'brings').map(r => shownName(r.on))
    const bringing = brings.length ? `brings: ${brings.join(', ')}` : ''
    // what they bring on the line when it fits; else (4n) in the card's title and its name for a screen reader
    const said = bringing !== '' && [...words, bringing].join(' · ').length <= FACTS_ROOM
    if (said) words.push(bringing)
    const of = m.memberOf.map(id => orgById.get(id)?.name).filter((x): x is string => x !== undefined)
    if (!words.length && !bringing && of.length) words.push(`member of ${of.join(', ')}`)
    if (members && m.withdrawn) words.push('withdrawn')
    const sr = [members && !named(m) && !m.withdrawn ? NOT_CONFIRMED.person : null, bringing && !said ? bringing : null].filter((x): x is string => x !== null)
    return {
      item: { id: m.id, kind: 'person', name: m.name, section: 'network' },
      facts: words.join(' · '), states: named(m) ? [] : ['unconfirmed'],
      ...(sr.length ? { sr: sr.join(', ') } : {}), ...(bringing && !said ? { note: bringing } : {}),
      ...(rimPeople.has(m.id) ? { href: `#${rimPanelId(m.id)}` } : {}),
    }
  }
  // every card is in a frame
  const inFrames = new Set(frames.flatMap(f => f.ids))
  const items = [
    ...people.map(personNode), ...(notActive.length ? [alsoCard] : []), ...orgCards, ...projects.map(projectNode), ...callNodes, ...fundNodes, ...extra, ...fundingCalls, ...docNodes,
  ].filter(d => inFrames.has(d.item.id)).map(d => glyphed(shortened(d)))
  const ids = new Set(items.map(d => d.item.id))
  const links: MapLink[] = []
  const seen = new Set<string>()
  const link = (k: MapLink) => {
    const key = linkKey(k)
    if (k.from === k.to || !ids.has(k.from) || !ids.has(k.to) || seen.has(key)) return
    seen.add(key)
    links.push(k)
  }
  // a project's connections to another project, or to an organisation, on the board, in the page's words (past tense
  // when the record says it has ended)
  const connLabel = (c: PortalProject['connections'][number]) => (ended(c.scope) ? PAST_LABEL[c.kind] : CONNECTION_LABEL[c.kind])
  for (const p of projects) for (const c of p.connections) if (byProject.has(c.to.id) || (isOrgId(c.to.id) && onBoard(c.to.id))) link({ from: p.id, to: c.to.id, label: connLabel(c) })
  // the organisations' links, and a home's "part of" another home; but the core's "part of" its host, and a node's
  // "part of" the network whose frame it is drawn in (the nesting says it)
  const frameOfOrg = (id: string) => foldedInto.get(id) ?? id
  const nested = (from: string, to: string) => (from === core && to === host) || (foldedInto.has(from) && frameOfOrg(from) === frameOfOrg(to))
  for (const [key] of homes) {
    const parent = isOrgId(key) ? orgById.get(key)?.partOf?.id : undefined
    if (parent && homes.has(parent) && !nested(key, parent)) link({ from: key, to: parent, label: BOARD_ORG_LABEL.part_of })
  }
  for (const l of orgLinks) if (!(l.kind === 'part_of' && nested(l.from, l.to))) link({ from: l.from, to: l.to, label: l.past ? PAST_LABEL[l.kind] : BOARD_ORG_LABEL[l.kind], ...(l.confirmed ? {} : { dashed: true }) })
  personLinks.forEach(link)
  // a person's memberships of the organisations on the board
  for (const m of people) for (const o of m.memberOf) link({ from: m.id, to: o, label: ORG_LINK_LABEL.member_of })
  for (const p of proposals) {
    link({ from: p.id, to: p.opportunity.id, label: 'for' })
    for (const r of p.centredOn) link({ from: p.id, to: r.id, label: 'centred on' })
  }

  // at rest across frames: an organisation's link with the host or the container (card to card); a person's to what is
  // packed beside them
  // (with no host, the core is the board's anchor: its links rest, as the host's would)
  const bridges = new Set([host ?? core, container?.ref.id].filter((x): x is string => x !== undefined))
  // (not a card drawn in another's frame, a node or a grouped organisation: its lines show when it is pointed at)
  const rest = new Set(links.filter(k => (isOrgId(k.from) && isOrgId(k.to) && (bridges.has(k.from) || bridges.has(k.to)) && !carded.has(k.from) && !carded.has(k.to))
    || (beside[k.from]?.includes(k.to) ?? false)).map(linkKey))
  const quiet = restingQuiet(links, frames, rest)
  const callsAndFunds = [...callNodes, ...fundNodes].map(d => d.item.id).filter(id => ids.has(id) && !(core && homes.get(core)?.ids.includes(id)))
  const extras: Record<BoardExtra, string[]> = { docs: docNodes.map(d => d.item.id), calls: fundingCalls.map(d => d.item.id), funds: callsAndFunds }
  return { items, links, rest, frames, lines, quiet, extras, covers, folds }
}

/** A sentence's first clause, as a card's one fact: "Every three weeks; the next one, on …" → "Every three weeks"; "Millward
 *  (programme not yet known)" → "Millward". */
const firstClause = (s: string) => s.split(/[;,(]/u)[0]!.trim()

/** A funding call's card: its funder (else, or when its name already starts with the funder's, "funding call"); its
 *  caveat on hover. */
function fundingNode(id: string, name: string, call: PortalOpportunity | undefined): MapNodeData {
  const funder = firstClause(call?.funder ?? '')
  const said = funder !== '' && new RegExp(`^${funder.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*(:|$)`, 'iu').test(name)
  return {
    item: { id, kind: 'opportunity', name, section: 'funding' },
    facts: (said ? '' : funder) || 'funding call', states: [],
    ...(call ? { href: `#opportunity-${slugOf(call.id)}` } : {}),
    ...(call?.caveat ? { note: call.caveat } : {}),
  }
}

/** The frame each card is drawn in (its first, the innermost: a card of the core is in the core's frame, not its
 *  host's), by card id. */
export function frameOfCards(frames: readonly BoardFrame[]): Map<string, string> {
  const out = new Map<string, string>()
  for (const f of frames) for (const id of f.ids) if (!out.has(id)) out.set(id, f.label)
  return out
}

/** The links that rest unseen: all but those between two cards of one frame (never a person's) and those `rest` names
 *  (an organisation's with the host or the container; a person's to what is packed beside them). */
function restingQuiet(links: MapLink[], frames: readonly BoardFrame[], rest: ReadonlySet<string>): Set<string> {
  const frameOf = frameOfCards(frames)
  const inOne = (k: MapLink) => !isPerson(k.from) && !isPerson(k.to) && frameOf.has(k.from) && frameOf.get(k.from) === frameOf.get(k.to)
  return new Set(links.filter(k => !inOne(k) && !rest.has(linkKey(k))).map(linkKey))
}

/** The board as the page shows it: only the secondary groups `on` (the plate's toggles), and only the folds in `open`
 *  drawn open. A closed fold is its one card, at the end of the people's frame; a link into what it holds attaches to
 *  that card (the links to one card merged, their words with them); a link inside it is gone. The other secondary cards,
 *  their links and any frame left empty are gone; a home left with its card alone is drawn as that card (`bare`). */
export function showing(board: Board, on: ReadonlySet<BoardExtra>, open: ReadonlySet<string> = new Set()): Board {
  const off = new Set(BOARD_EXTRAS.filter(x => !on.has(x.key)).flatMap(x => board.extras[x.key]))
  const shut = board.folds.filter(f => !open.has(f.id))
  const kept = (id: string) => !off.has(id)
  const folded = new Map(shut.flatMap(f => f.ids.map(id => [id, f.id] as const)))
  const closed = new Map(shut.map(f => [f.id, f.closed]))
  const gone = new Set(shut.flatMap(f => f.ids))
  const items = board.items.filter(d => kept(d.item.id) && !gone.has(d.item.id)).map(d => closed.get(d.item.id) ?? d)

  // the links: ends in a closed fold move to its card, one link per pair
  const merged = new Map<string, MapLink>()
  for (const k of board.links) {
    if (!kept(k.from) || !kept(k.to)) continue
    const from = folded.get(k.from) ?? k.from
    const to = folded.get(k.to) ?? k.to
    if (from === to) continue
    const key = `${from}>${to}`
    const had = merged.get(key)
    if (!had) merged.set(key, { from, to, label: k.label, ...(k.dashed ? { dashed: true } : {}) })
    else if (!had.label.split(' · ').includes(k.label)) merged.set(key, { ...had, label: `${had.label} · ${k.label}` })
  }
  const links = [...merged.values()]

  // the frames: a closed fold's frame is gone, its card at the end of the people's
  const into = new Map<string, string[]>()
  for (const f of shut) into.set(f.into, [...(into.get(f.into) ?? []), f.id])
  const shutFrames = new Set(shut.map(f => f.group))
  const frames = board.frames.filter(g => !shutFrames.has(g.label)).map(g => {
    const ids = [...g.ids.filter(kept), ...(into.get(g.label) ?? [])]
    const { bare: _was, ...rest } = g
    return { ...rest, ids, ...(g.place === 'home' && g.head !== undefined && ids.length === 1 ? { bare: true } : {}) }
  }).filter(g => g.ids.length > 0)
  // a frame nested in one that is not drawn is drawn on its own
  const live = frames.map(g => (g.inside !== undefined && !frames.some(x => x.label === g.inside) ? { ...g, inside: undefined, tag: undefined } : g))
  return { ...board, items, links, frames: live, quiet: restingQuiet(links, live, board.rest) }
}

/** The board with only the secondary groups the portal's settings allow (`board.toggles`): a group they leave out is not
 *  on the board at all, neither behind a toggle nor in the still list. Its cards, their links and any frame left empty
 *  are gone. With every group allowed, the board as it is. */
export function allowedExtras(board: Board, allowed: readonly BoardExtra[]): Board {
  const left = BOARD_EXTRAS.filter(x => !allowed.includes(x.key))
  if (left.length === 0) return board
  const gone = new Set(left.flatMap(x => board.extras[x.key]))
  const kept = (id: string) => !gone.has(id)
  const links = board.links.filter(k => kept(k.from) && kept(k.to))
  const frames = board.frames.map(g => ({ ...g, ids: g.ids.filter(kept) })).filter(g => g.ids.length > 0)
  const keys = (s: ReadonlySet<string>) => new Set([...s].filter(key => links.some(k => linkKey(k) === key)))
  return {
    ...board,
    items: board.items.filter(d => kept(d.item.id)),
    links, frames,
    rest: keys(board.rest), quiet: keys(board.quiet),
    lines: Object.fromEntries(Object.entries(board.lines).filter(([id]) => kept(id))),
    extras: { ...board.extras, ...Object.fromEntries(left.map(x => [x.key, []])) },
    covers: Object.fromEntries(Object.entries(board.covers).filter(([id]) => kept(id))),
  }
}
