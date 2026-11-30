import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { Button, ButtonLink } from '../design/Button.tsx'
import { Icon } from '../design/Icon.tsx'
import { KindTile } from '../design/KindTile.tsx'
import { announce } from '../parts/live.tsx'
import { CallRows, callHost } from './Calls.tsx'
import { ProposalRow } from './Funding.tsx'
import { FundRows } from './Funds.tsx'
import { GroupHead } from './GroupHead.tsx'
import { PORTAL_GLYPH } from './glyphs.ts'
import { callAnchor, orgAnchor } from './Organisations.tsx'
import { NameFlag, ProjectRow, statusMark, type ProjectsView } from './Projects.tsx'
import { RecordRows } from './RecordRow.tsx'
import { callState, jointRows, showsUnconfirmed, type PortalModel, type PortalProject, type ProjectStatus } from './portal.ts'
import {
  PEOPLE_ID, PEOPLE_LABEL, RIM_LABEL, callsOf, fundsOf, insideProjects, membersOf, peopleHeads, peopleNode, personHoldings,
  projectsOf, rimAnchors, rimModel, rimPanelId, type RimLink, type RimModel, type RimNode, type RimPerson,
} from './rimModel.ts'
import { rimLayout, type Layout, type Size } from './rimLayout.ts'
import { portalSettings } from './settings.ts'

/** The viewport's width before the browser measures it (and on the server): the 1440px page's. */
const DEFAULT_WIDTH = 1440
const useIsoLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect
const panelId = rimPanelId
const pathOf = (pts: [number, number][]) => pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join('')
const GLYPH = { organisation: PORTAL_GLYPH.organisation, project: PORTAL_GLYPH.project, fundraising: PORTAL_GLYPH.funding, people: PORTAL_GLYPH.person } as const
const KIND_WORD = { centre: 'The centre', person: 'Person', project: 'Project', fundraising: 'Joint fundraising', people: 'Its people' } as const
const slugOf = (id: string) => id.slice(id.indexOf('/') + 1)

/** What a panel is about: a node of the radial, or a person of the centre's panel (their panel opens under the stage). */
interface Subject {
  id: string; kind: RimNode['kind'] | 'person'; rim: 0 | 1 | 2; name: string; unconfirmed: boolean; proposed: boolean
  withdrawn?: boolean; active?: boolean; activeBy?: 'work'; status?: ProjectStatus
}
const personSubject = (p: RimPerson): Subject => ({ ...p, kind: 'person', rim: 2, proposed: false })

/** What a node's or a person's name says to a screen reader beyond its words (and its panel's eyebrow, in words): joins
 *  the syncs, not yet confirmed (a project: by its lead), withdrawn, proposed. Never a count or a date of anyone's
 *  activity. */
function flagsOf(n: Subject): string[] {
  if (n.kind === 'project') return n.unconfirmed ? ['not yet confirmed by its lead'] : []
  return [n.active ? (n.activeBy === 'work' ? 'active in its work' : 'joins the syncs') : null, n.withdrawn ? 'withdrawn' : n.unconfirmed ? 'not yet confirmed' : null, n.proposed ? 'proposed, under discussion' : null].filter((x): x is string => x !== null)
}

/** The network's radial (iteration 4k, rimModel.ts): how the RKC reaches outward — the RKC at the centre on top, the
 *  bridges it is tied to (rim 1, "Through") under it, what those reach (rim 2, "It reaches") on an arc below, every
 *  line with its word. A node is a button: it opens its panel under the stage, with its records as the house's rows;
 *  the centre's panel holds the RKC's projects and its people (a chip each opens a person's panel). Escape closes it and
 *  focus goes back to where it was. One tab stop per rim (roving: ← → along it, ↑ ↓ to the next rim, Home and End).
 *  Pointing at, focusing or opening a node lights it, its ties and what they reach; the others fade, and a line
 *  between two nodes already drawn (quiet) shows while one of its ends is pointed at. The people's node (rim 1, 4n)
 *  carries a dotted line to each node an active person carries, faint at rest; its lines say whose they are while lit.
 *  On the arc it opens in place (4o, `peopleOpen`), a pill per person inside: pointing at or focusing one lights only
 *  that person's lines, their name on them, and a click opens their panel (narrow, it keeps its panel). Each project's own row
 *  (`project-<slug>`) is in the panel that holds it, and a link to it opens that panel; an organisation's node is its
 *  anchor (`org-<slug>`). Under 900px the same nodes are stacked groups, each bridge a heading over what it reaches, no
 *  lines. Every panel is in the HTML, hidden until opened: it draws on the server as it does in the browser. */
export function RimRadial({ model, now, name, no }: { model: PortalModel; now: Date; name: string; no: string }) {
  const members = showsUnconfirmed(model)
  const rim = useMemo(() => rimModel(model), [model])
  // the people's node's name ("People of the RKC"), by the portal's short name
  const peopleName = peopleNode(portalSettings(model).short)
  const view: ProjectsView = useMemo(() => ({
    members, anchors: rimAnchors(rim), unconfirmed: new Set((model.projects ?? []).filter(p => !p.confirmed).map(p => p.id)),
  }), [members, rim, model.projects])
  const all = useMemo(() => [rim.centre, ...rim.rim1, ...rim.rim2], [rim])
  const byId = useMemo(() => new Map(all.map(n => [n.id, n])), [all])
  const subjects = useMemo(() => new Map<string, Subject>([...all.map(n => [n.id, n] as const), ...rim.people.map(p => [p.id, personSubject(p)] as const)]), [all, rim])
  const stage = useRef<HTMLElement>(null)
  const nodeEls = useRef(new Map<string, HTMLButtonElement>())
  const panelEls = useRef(new Map<string, HTMLDivElement>())
  const cameFrom = useRef<string | null>(null)
  // a click on a node brings its panel's head into view (the panel opens under the stage, often below the fold)
  const reveal = useRef(false)
  const [viewport, setViewport] = useState(DEFAULT_WIDTH)
  const [measured, setMeasured] = useState<Record<string, Size>>()
  const [, setFontsIn] = useState(false)
  const layout: Layout = useMemo(() => rimLayout(rim, viewport, measured), [rim, viewport, measured])
  const [open, setOpen] = useState<string | null>(null)
  const [cursor, setCursor] = useState<Partial<Record<1 | 2, string>>>({})
  const [focusPanel, setFocusPanel] = useState(false)
  // the centre's panel lists its People first when it was reached from a person's panel (4l)
  const [peopleFirst, setPeopleFirst] = useState(false)
  // what the pointer is on and what has focus
  const [pointed, setPointed] = useState<string | null>(null)
  const [focused, setFocused] = useState<string | null>(null)
  // a person's chip in the people's panel pointed at or focused: only their lines lit
  const [person, setPerson] = useState<string | null>(null)
  // the people's pill opened in place (4o): a pill each of its people inside it
  const [expanded, setExpanded] = useState(false)
  const [personStop, setPersonStop] = useState<string | null>(null)
  const peopleBox = useRef<HTMLDivElement>(null)
  const personEls = useRef(new Map<string, HTMLButtonElement>())
  const headId = useId()
  const peopleBoxId = useId()

  // the stage's width (the viewport's), and the chips' own sizes once drawn
  useEffect(() => {
    // the viewport less its scrollbar (100vw would put the right-hand chips under a classic scrollbar)
    const read = () => { const w = Math.round(document.documentElement.clientWidth || stage.current?.getBoundingClientRect().width || 0); if (w >= 200) setViewport(w) }
    read()
    window.addEventListener('resize', read)
    // the chips are measured after every draw: once the web fonts are in, draw again so they are measured in them
    let live = true
    document.fonts?.ready.then(() => { if (live) setFontsIn(true) }).catch(() => {})
    return () => { live = false; window.removeEventListener('resize', read) }
  }, [])
  useIsoLayoutEffect(() => {
    if (layout.mode !== 'arc') return
    const next: Record<string, Size> = {}
    let changed = false
    for (const [id, el] of nodeEls.current) {
      const [w, h] = [el.offsetWidth, el.offsetHeight]
      if (w < 8 || h < 8) continue
      next[id] = { w, h }
      const n = layout.nodes[id]
      if (!n || Math.abs(n.w - w) > 1 || Math.abs(n.h - h) > 1) changed = true
    }
    if (changed) setMeasured(next)
  })

  const openNode = (id: string, viaKeyboard = true) => {
    if (id === PEOPLE_ID && layout.mode === 'arc') { expand(viaKeyboard); return }
    setPeopleFirst(id === rim.centre.id && open !== null && !byId.has(open))
    if (open && open !== id) cameFrom.current = byId.has(open) ? open : cameFrom.current
    setOpen(id)
    setFocusPanel(viaKeyboard)
    reveal.current = !viaKeyboard
    const n = byId.get(id)
    if (n && n.rim > 0) setCursor(c => ({ ...c, [n.rim]: id })) // a click moves the rim's tab stop too
    const s = subjects.get(id)
    if (s) announce(`${s.name} opened ${s.kind === 'person' ? 'under the network' : 'below it'}.`)
  }
  const close = () => {
    if (!open) return
    const s = subjects.get(open)
    setOpen(null)
    if (s) announce(`${s.name} closed.`)
    const back = byId.has(open) ? open : cameFrom.current && byId.has(cameFrom.current) ? cameFrom.current : rim.centre.id
    nodeEls.current.get(back)?.focus({ preventScroll: true })
  }
  // the people's pill: opened in place, focus into its first person; closed, focus back on it (when it was inside)
  const peopleIds = useMemo(() => [...rim.people.filter(x => x.active), ...rim.people.filter(x => !x.active)].map(x => x.id), [rim])
  // opened from the keyboard, focus goes to its first person (lighting their lines); from a click, to the opened pill
  const expandVia = useRef(true)
  const expand = (viaKeyboard = true) => { expandVia.current = viaKeyboard; setExpanded(true); setPersonStop(peopleIds[0] ?? null); announce(`${peopleName} opened.`) }
  const collapse = (focusBack = true) => {
    setExpanded(false)
    setPerson(null)
    announce(`${peopleName} closed.`)
    if (focusBack) nodeEls.current.get(PEOPLE_ID)?.focus({ preventScroll: true })
  }
  useEffect(() => {
    if (!expanded) return
    const first = expandVia.current && personStop ? personEls.current.get(personStop) : undefined
    ;(first ?? peopleBox.current)?.focus({ preventScroll: true })
    // a press outside it (and outside its pill) closes it
    const down = (e: PointerEvent) => {
      const t = e.target as Node | null
      if (t && (peopleBox.current?.contains(t) || nodeEls.current.get(PEOPLE_ID)?.contains(t))) return
      setExpanded(false)
      setPerson(null)
    }
    document.addEventListener('pointerdown', down)
    return () => document.removeEventListener('pointerdown', down)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expanded])
  /** A person's pill in the opened people's pill: their panel opens under the stage, and Escape there comes back here. */
  const pickPerson = (id: string, viaKeyboard: boolean) => {
    setExpanded(false)
    setPerson(null)
    cameFrom.current = PEOPLE_ID
    openNode(id, viaKeyboard)
  }
  const onPersonKey = (e: KeyboardEvent<HTMLButtonElement>, id: string) => {
    const i = peopleIds.indexOf(id)
    let next: string | undefined
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = peopleIds[(i + 1) % peopleIds.length]
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = peopleIds[(i - 1 + peopleIds.length) % peopleIds.length]
    else if (e.key === 'Home') next = peopleIds[0]
    else if (e.key === 'End') next = peopleIds.at(-1)
    else return
    e.preventDefault()
    if (next) { setPersonStop(next); personEls.current.get(next)?.focus() }
  }
  useEffect(() => {
    if (!open || !reveal.current) return
    reveal.current = false
    const r = panelEls.current.get(open)?.getBoundingClientRect()
    // just enough to show the panel's head and first rows, keeping most of the stage in view
    const room = Math.min(320, window.innerHeight * 0.4)
    if (r && r.top > window.innerHeight - room) window.scrollBy?.({ top: r.top - (window.innerHeight - room), behavior: 'smooth' })
  }, [open])
  useEffect(() => {
    if (!open || !focusPanel) return
    const el = panelEls.current.get(open)
    el?.focus({ preventScroll: true })
    const r = el?.getBoundingClientRect()
    if (r && (r.top > window.innerHeight * 0.7 || r.top < 0)) el?.scrollIntoView?.({ block: 'start', behavior: 'smooth' })
  }, [open, focusPanel])

  // a link to a record in a panel, or to a node, opens it
  useEffect(() => {
    const go = () => {
      let id: string
      try { id = decodeURIComponent(window.location.hash.slice(1)) } catch { return }
      if (!id) return
      const el = document.getElementById(id)
      // the section itself (or its old name): drawn after the browser looked for it on load, so scroll to it
      if (el && (id === 'network' || id === 'projects')) { window.requestAnimationFrame?.(() => el.scrollIntoView?.({ block: 'start' })); return }
      const node = el?.closest('[data-rim-node]')?.getAttribute('data-rim-node')
      const panel = el?.closest('[data-rim-panel]')?.getAttribute('data-rim-panel')
      if (node) { setOpen(node); return }
      if (!panel || !el) return
      setOpen(panel)
      setFocusPanel(false)
      const row = el instanceof HTMLDetailsElement ? el : el.closest('details')
      if (row) row.open = true
      window.requestAnimationFrame?.(() => el.scrollIntoView?.({ block: 'start' }))
    }
    // a link to the hash already in the URL fires no hashchange: its click opens it all the same
    const click = (e: MouseEvent) => {
      const a = (e.target as Element | null)?.closest?.('a[href^="#"]')
      if (a && a.getAttribute('href') === window.location.hash) window.setTimeout(go, 0)
    }
    go()
    window.addEventListener('hashchange', go)
    document.addEventListener('click', click)
    return () => { window.removeEventListener('hashchange', go); document.removeEventListener('click', click) }
  }, [])
  // a project's panel is its record: opened with it
  useEffect(() => {
    if (!open || byId.get(open)?.kind !== 'project') return
    const row = panelEls.current.get(open)?.querySelector('details.portal-prow')
    if (row instanceof HTMLDetailsElement) row.open = true
  }, [open, byId])

  // the keyboard: one tab stop per rim
  const rimList = (r: 0 | 1 | 2) => (r === 0 ? [rim.centre.id] : layout.rims[r])
  const stop = (r: 0 | 1 | 2) => (r === 0 ? rim.centre.id : cursor[r] && layout.rims[r].includes(cursor[r]!) ? cursor[r]! : layout.rims[r][0])
  const moveTo = (id: string) => {
    const n = byId.get(id)
    if (!n) return
    if (n.rim > 0) setCursor(c => ({ ...c, [n.rim]: id }))
    nodeEls.current.get(id)?.focus()
  }
  const onKey = (e: KeyboardEvent<HTMLButtonElement>, n: RimNode) => {
    const list = rimList(n.rim)
    const i = list.indexOf(n.id)
    const near = (r: 0 | 1 | 2) => {
      const xs = rimList(r)
      const x = layout.nodes[n.id]?.x ?? 0
      return [...xs].sort((a, b) => Math.abs((layout.nodes[a]?.x ?? 0) - x) - Math.abs((layout.nodes[b]?.x ?? 0) - x))[0]
    }
    let next: string | undefined
    if (e.key === 'ArrowRight') next = list[(i + 1) % list.length]
    else if (e.key === 'ArrowLeft') next = list[(i - 1 + list.length) % list.length]
    else if (e.key === 'Home') next = list[0]
    else if (e.key === 'End') next = list.at(-1)
    else if (e.key === 'ArrowDown' && n.rim < 2 && rimList((n.rim + 1) as 1 | 2).length) next = near((n.rim + 1) as 1 | 2)
    else if (e.key === 'ArrowUp' && n.rim > 0) next = near((n.rim - 1) as 0 | 1)
    else if (e.key === 'Escape' && open) { e.preventDefault(); close(); return }
    else return
    e.preventDefault()
    if (next) moveTo(next)
  }

  // what is lit: a person's lines (their chip pointed at), else the node pointed at, else focused, else open; its ties;
  // and what its bridges reach
  const personName = person ? rim.people.find(p => p.id === person)?.name ?? null : null
  const theirs = (l: { id: string }) => person !== null && (linkOf(l.id).by?.includes(person) ?? false)
  const active = person ? PEOPLE_ID : [pointed, focused, open].find(id => id !== null && byId.has(id)) ?? (expanded ? PEOPLE_ID : null)
  const touching = (id: string) => rim.links.filter(l => l.from === id || l.to === id)
  const far = (l: RimLink, id: string) => (l.from === id ? l.to : l.from)
  const lit = useMemo(() => {
    if (!active) return null
    if (person) return new Set([PEOPLE_ID, ...rim.links.filter(l => l.by?.includes(person)).map(l => l.to)])
    const ties = touching(active).map(l => far(l, active))
    // what a tie reaches (never through the centre, which ties everything, nor through the people, who carry most)
    const reached = ties.filter(id => id !== rim.centre.id && id !== PEOPLE_ID).flatMap(t => touching(t).filter(l => !l.quiet).map(l => far(l, t)))
    return new Set([active, ...ties, ...reached])
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, person, rim, byId])
  const lineOn = (l: { id: string; from: string; to: string }) => (person ? theirs(l) : active !== null && (l.from === active || l.to === active))
  function linkOf(id: string) { return rim.links.find(k => k.id === id)! }
  // a line's word: its own; a line the people carry, only while lit: whose it is (one person's chip: their name)
  const wordOf = (l: { id: string; from: string; to: string }) => {
    const link = linkOf(l.id)
    if (!link.by) return link.edge
    if (!lineOn(l)) return ''
    return person ? personName ?? '' : link.label
  }

  const point = (id: string | null) => setPointed(id)
  /** The people's pill on the arc opens in place, not a panel under the stage. */
  const inPlace = (n: RimNode) => n.id === PEOPLE_ID && layout.mode === 'arc'
  const nodeButton = (n: RimNode, row?: string) => {
    const p = layout.nodes[n.id]
    if (row === undefined && !p) return null
    const dim = lit ? n.kind !== 'centre' && !lit.has(n.id) : false
    const cls = ['hnode', 'rim-node', row !== undefined ? 'is-row' : null, n.kind === 'centre' ? 'hnode-big rim-centre' : null, n.unconfirmed ? 'is-unconfirmed' : null, n.proposed ? 'is-proposed' : null, open === n.id ? 'is-selected' : null,
      lit && lit.has(n.id) && n.id !== active ? 'is-lit' : null, dim ? 'is-dim' : null].filter(Boolean).join(' ')
    const anchor = n.kind === 'centre' || n.kind === 'organisation' ? orgAnchor(n.id) : undefined
    const flags = flagsOf(n)
    const sub = row && !n.facts.startsWith(row) ? `${row} · ${n.facts}` : n.facts
    return (
      <button key={n.id} ref={el => { if (el) nodeEls.current.set(n.id, el); else nodeEls.current.delete(n.id) }} type="button" id={anchor}
        className={cls} data-rim-node={n.id} style={p ? { insetInlineStart: p.x, insetBlockStart: p.y } : undefined}
        tabIndex={stop(n.rim) === n.id ? 0 : -1} {...(inPlace(n) ? { 'aria-expanded': expanded, 'aria-controls': peopleBoxId } : { 'aria-expanded': open === n.id, 'aria-controls': panelId(n.id) })}
        onClick={e => (inPlace(n) ? (expanded ? collapse() : expand(e.detail === 0)) : open === n.id ? close() : openNode(n.id, e.detail === 0))} onKeyDown={e => onKey(e, n)}
        onMouseEnter={() => point(n.id)} onMouseLeave={() => point(null)} onFocus={() => setFocused(n.id)} onBlur={() => setFocused(null)}>
        {n.kind === 'centre' && <span className="hnode-k">The centre</span>}
        <span className="hnode-t">
          {n.kind !== 'centre' && <span className="hnode-g"><Icon name={GLYPH[n.kind]} size="xs" /></span>}
          <span className={n.kind === 'centre' ? 'hnode-n hnode-display' : 'hnode-n'}>{n.name}</span>
        </span>
        {flags.length > 0 && <span className="sr-only">, {flags.join(', ')}</span>}
        {sub && <span className="hnode-f">{sub}</span>}
      </button>
    )
  }
  const groupLabel = (r: 0 | 1 | 2) => (r === 0 ? 'The centre' : `Rim ${r}, ${RIM_LABEL[r].toLowerCase()}`)

  const drawArc = () => {
    const lines = layout.links.filter(l => !l.quiet || lineOn(l)).map(l => {
      const link = linkOf(l.id)
      const dim = person ? !theirs(l) : lit ? !(lit.has(l.from) && lit.has(l.to)) : false
      const cls = ['hedge', link.dashed ? 'is-dash' : null, link.person ? 'is-person' : null, lineOn(l) ? 'is-on' : null, dim ? 'is-dim' : null].filter(Boolean).join(' ')
      return { l, link, cls, dim, d: pathOf(l.points) }
    })
    return (
      <div className="rim-part" style={{ blockSize: layout.height }}>
        <svg className="rim-lines" aria-hidden="true" focusable="false" viewBox={`0 0 ${layout.width} ${Math.max(1, layout.height)}`} preserveAspectRatio="none">
          {layout.arcs.map(k => <path key={k.rim} d={pathOf(k.points)} className={`rim-arc is-rim-${k.rim}`} />)}
          {lines.map(({ l, cls, d }) => <path key={l.id} d={d} className={cls} data-link={l.id} />)}
        </svg>
        {layout.labels.map(l => <p key={l.key} className="portal-eyebrow rim-label" aria-hidden="true" style={{ insetInlineStart: l.x, insetBlockStart: l.y }}>{l.text}</p>)}
        {lines.map(({ l, dim }) => {
          const word = wordOf(l)
          return word ? (
            <span key={l.id} className={dim ? 'portal-eyebrow rim-edge-label is-dim' : 'portal-eyebrow rim-edge-label'} aria-hidden="true"
              style={{ insetInlineStart: l.label[0], insetBlockStart: l.label[1] }}>{word}</span>
          ) : null
        })}
        {([0, 1, 2] as const).map(r => (
          <div key={r} role="group" aria-label={groupLabel(r)}>{rimList(r).map(id => nodeButton(byId.get(id)!))}</div>
        ))}
        {peopleOpen()}
      </div>
    )
  }
  /** The people's pill opened in place (4o): centred where it is, over the other nodes; a pill per active person, then a
   *  quieter row of the also connected, and its close. Pointing at or focusing a person lights only their lines; a click
   *  or Enter opens their panel under the stage. Arrows move between the people, Escape closes it. */
  const peopleOpen = () => {
    const at = layout.nodes[PEOPLE_ID]
    const pill = byId.get(PEOPLE_ID)
    if (!pill || !at) return null
    const row = (ids: RimPerson[]) => ids.map(x => (
      <button key={x.id} ref={el => { if (el) personEls.current.set(x.id, el); else personEls.current.delete(x.id) }} type="button"
        className={x.unconfirmed ? 'portal-pill is-dash' : 'portal-pill'} data-person={x.id} tabIndex={(personStop ?? peopleIds[0]) === x.id ? 0 : -1}
        onClick={e => pickPerson(x.id, e.detail === 0)} onKeyDown={e => onPersonKey(e, x.id)}
        onMouseEnter={() => setPerson(x.id)} onMouseLeave={() => setPerson(null)} onFocus={() => { setPerson(x.id); setPersonStop(x.id) }} onBlur={() => setPerson(null)}>
        {x.name}<NameFlag person={{ confirmed: !x.unconfirmed, withdrawn: x.withdrawn }} members glyph={false} />
      </button>
    ))
    const heads = peopleHeads(rim)
    const act = rim.people.filter(x => x.active)
    const rest = rim.people.filter(x => !x.active)
    return (
      <div className="rim-pill-open" id={peopleBoxId} ref={peopleBox} role="group" aria-label={peopleName} hidden={!expanded} tabIndex={-1}
        style={{ insetInlineStart: at.x, insetBlockStart: at.y }}
        onKeyDown={e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); collapse() } }}>
        <div className="rim-pill-open-h">
          <span className="hnode-t"><span className="hnode-g"><Icon name={GLYPH.people} size="xs" /></span><span className="hnode-n">{pill.name}</span></span>
          <Button variant="ghost" icon="x" iconOnly small label={`Close ${pill.name}`} onClick={() => collapse()} />
        </div>
        {act.length > 0 && <p className="rim-chips" aria-label={heads.active}>{row(act)}</p>}
        {rest.length > 0 && <>
          <p className="portal-eyebrow" aria-hidden="true">{heads.connected}</p>
          <p className="rim-chips is-quiet" aria-label={heads.connected}>{row(rest)}</p>
        </>}
        {heads.others && <p className="portal-band-line">{heads.others}</p>}
      </div>
    )
  }
  const drawRows = () => (
    <div className="rim-rows">
      <div role="group" aria-label={groupLabel(0)}>{nodeButton(rim.centre, '')}</div>
      {layout.groups.map(g => {
        const bridge = byId.get(g.bridge)
        return (
          <div key={g.bridge} className="rim-rows-g" role="group" aria-label={bridge ? `${bridge.name}, and what it reaches` : groupLabel(2)}>
            {bridge && nodeButton(bridge, '')}
            {g.ids.map(id => {
              // a node the people carry says whose it is; else the word of the record that ties it
              const carried = rim.links.find(k => k.from === g.bridge && k.to === id && k.by)
              const tie = rim.links.find(k => !k.quiet && !k.by && (k.from === id || k.to === id))
              return nodeButton(byId.get(id)!, carried ? `via ${carried.label}` : tie?.edge ?? '')
            })}
            {g.carried && (
              <ul className="rim-rows-carried" aria-label={`Also carried by ${bridge?.name ?? 'the people'}`}>
                {g.carried.map(id => {
                  const k = rim.links.find(x => x.from === g.bridge && x.to === id)!
                  return <li key={id} className="hnode rim-node is-row is-carried"><span className="hnode-t"><span className="hnode-n">{byId.get(id)!.name}</span></span> <span className="hnode-f">via {k.label}</span></li>
                })}
              </ul>
            )}
          </div>
        )
      })}
    </div>
  )

  const leftover = (model.projects ?? []).filter(p => rim.holder[p.id] === '')
  return (
    <section className="rim-stage" data-mode={layout.mode} id="network" aria-labelledby={headId} ref={stage} style={{ inlineSize: viewport }}>
      {/* the anchor the Projects section had (#projects, handed out with an earlier share): it lands on the network */}
      <span id="projects" aria-hidden="true" />
      <p className="portal-sec-no rim-no" aria-hidden="true">{no}</p>
      <h2 className="sr-only" id={headId}>{name}</h2>
      <div className="rim-canvas" style={layout.mode === 'arc' ? { inlineSize: layout.width } : undefined}>
        {layout.mode === 'arc' ? drawArc() : drawRows()}
      </div>
      <div className="rim-slot">
        {[...subjects.values()].map(n => (
          <Panel key={n.id} node={n} rim={rim} model={model} view={view} now={now} hidden={open !== n.id} peopleFirst={n.id === rim.centre.id && peopleFirst}
            refEl={el => { if (el) panelEls.current.set(n.id, el); else panelEls.current.delete(n.id) }}
            onClose={close} onOpen={id => { setPerson(null); openNode(id) }} {...(n.id === PEOPLE_ID ? { onPerson: setPerson } : {})} />
        ))}
      </div>
      {leftover.length > 0 && (
        <div className="rim-more">
          <p className="portal-eyebrow">Elsewhere in the records · {leftover.length}</p>
          <RecordRows label="Elsewhere in the records">{leftover.map(p => <ProjectRow key={p.id} p={p} view={view} />)}</RecordRows>
        </div>
      )}
      <p className="portal-band-line rim-legend">
        Inclusion is not endorsement.{' '}
        <span className="rim-key"><svg aria-hidden="true" focusable="false" viewBox="0 0 28 4"><path d="M0,2H28" className="hedge" /></svg>from the records</span>
        <span className="rim-key"><svg aria-hidden="true" focusable="false" viewBox="0 0 28 4"><path d="M0,2H28" className="hedge is-dash" /></svg>proposed or draft{members ? ', or not yet confirmed' : ''}</span>
        <span className="rim-key"><svg aria-hidden="true" focusable="false" viewBox="0 0 28 4"><path d="M0,2H28" className="hedge is-person" /></svg>carried by a person</span>
      </p>
    </section>
  )
}

/** A group of a panel: its eyebrow with its count, then what it holds. */
function Group({ head, n, children }: { head: string; n?: number; children: ReactNode }) {
  return (
    <div className="rim-group" role="group" aria-label={head}>
      <GroupHead head={head} n={n} as="p" />
      {children}
    </div>
  )
}

function Panel({ node, rim, model, view, now, hidden, peopleFirst = false, refEl, onClose, onOpen, onPerson }: {
  node: Subject; rim: RimModel; model: PortalModel; view: ProjectsView; now: Date; hidden: boolean; peopleFirst?: boolean
  refEl: (el: HTMLDivElement | null) => void; onClose: () => void; onOpen: (id: string) => void
  /** The people's panel: a person's chip pointed at or focused (null: none), so the stage lights only their lines. */
  onPerson?: (id: string | null) => void
}) {
  const titleId = useId()
  const nodes = new Map([rim.centre, ...rim.rim1, ...rim.rim2].map(n => [n.id, n]))
  const people = new Map(rim.people.map(p => [p.id, p]))
  const org = model.organisations?.find(o => o.id === node.id)
  // the centre in its panels' words ("the RKC"), and the projects its joint fundraising is with
  const { short, matching } = portalSettings(model)
  const holds = (p: PortalProject) => rim.holder[p.id] === node.id
  const rows = (label: string, ps: { p: PortalProject; role?: string }[]) => (
    <RecordRows label={label}>{ps.map(({ p, role }) => <ProjectRow key={p.id} p={p} view={view} anchored={holds(p)} role={role} />)}</RecordRows>
  )
  const shownCalls = new Set((model.funding ?? []).filter(f => callState(f, now) !== 'dropped').map(f => f.id))
  // a chip opens what it names: a node of the rims, or a person of the list
  const chip = (id: string, label?: string) => {
    const n = nodes.get(id)
    const p = people.get(id)
    if (!n && !p) return null
    const dashed = n ? n.unconfirmed || n.proposed : p!.unconfirmed
    const lights = p && onPerson ? { onMouseEnter: () => onPerson(id), onMouseLeave: () => onPerson(null), onFocus: () => onPerson(id), onBlur: () => onPerson(null) } : {}
    return (
      <button key={id} type="button" className={dashed ? 'portal-pill is-dash' : 'portal-pill'} onClick={() => onOpen(id)} {...lights}>
        {/* the pill is already dashed: the name keeps its hidden words, not a second dash */}
        {n?.name ?? p!.name}{p && <NameFlag person={{ confirmed: !p.unconfirmed, withdrawn: p.withdrawn }} members glyph={false} />}{label && <span className="sr-only">, {label}</span>}
      </button>
    )
  }
  const others = (n: number) => (n > 0 ? <span className="portal-band-line">and {n === 1 ? '1 other' : `${n} others`}</span> : null)
  // what it is linked to on the rims: the records' lines (a line through people is said by the people themselves)
  const links = rim.links.filter(l => l.from === node.id || l.to === node.id).map(l => ({ id: l.from === node.id ? l.to : l.from, label: l.label, kind: l.kind }))
  const flags = flagsOf(node)
  const kind = node.kind === 'organisation' ? (node.rim === 2 ? 'Network' : 'Organisation') : KIND_WORD[node.kind]

  // the people the view names, a chip each: the active first, then the rest, and one count of those it does not name
  function peopleOf() {
    const heads = peopleHeads(rim)
    return <>
      {(rim.people.length > 0 || heads.others) && (
        <Group head={PEOPLE_LABEL} n={rim.people.length}>
          {(['active', 'connected'] as const).map(g => {
            const ps = rim.people.filter(x => (g === 'active') === !!x.active)
            return heads[g] && ps.length > 0 ? <div key={g} className="rim-sub"><p className="portal-eyebrow" aria-hidden="true">{heads[g]}</p><p className="rim-chips">{ps.map(x => chip(x.id))}</p></div> : null
          })}
          {heads.others && <p className="portal-band-line">{heads.others}</p>}
        </Group>
      )}
    </>
  }

  let lead = ''
  let chips: ReactNode = null
  let body: ReactNode = null
  if (node.kind === 'people') {
    lead = `Who carries the ${short}’s other ties: what they belong to and what they bring. Point at a name to see which lines are theirs.`
    chips = links.filter(k => k.id !== rim.centre.id).map(k => chip(k.id, k.label))
    body = peopleOf()
  } else if (node.kind === 'centre') {
    const built = insideProjects(model)
    const calls = callsOf(model, node.id)
    const docs = (model.documents ?? []).filter(d => d.of?.id === node.id)
    lead = 'What is built as part of it, its people, the call that holds it together, and its own docs and funds.'
    chips = links.map(k => chip(k.id, k.label))
    const funds = fundsOf(model, node.id, rim.holder)
    const projectsGroup = <>
      <Group head="Its projects" n={built.length}>
        {built.length ? rows('Its projects', built.map(x => ({ p: x }))) : <p className="portal-band-line">Nothing on record yet.</p>}
      </Group>
    </>
    const peopleGroup = peopleOf()
    body = <>
      {peopleFirst ? peopleGroup : projectsGroup}
      {peopleFirst ? projectsGroup : peopleGroup}
      {calls.length > 0 && (
        <Group head={calls.length === 1 ? 'Its call' : 'Its calls'} n={calls.length}>
          <CallRows calls={calls} hostOf={callHost(model.organisations)} members={view.members} label={calls.length === 1 ? 'Its call' : 'Its calls'} hostShown />
          <p className="portal-band-line rim-down">{calls.map((c, i) => <span key={c.id}>{i > 0 && ' · '}<a href={`#${callAnchor(c.id)}`}>In Ways to participate ↓</a></span>)}</p>
        </Group>
      )}
      {docs.length > 0 && (
        <Group head="Its docs" n={docs.length}>
          <RecordRows label="Its docs">
            {docs.map(d => (
              <li key={d.id} className="drow-li">
                <a className="drow" data-row="" data-kind={d.kind} href={`#document-${slugOf(d.id)}`}>
                  <KindTile kind={d.kind} icon={PORTAL_GLYPH[d.kind]} />
                  <span className="drow-main"><span className="drow-t">{d.title}</span><span className="drow-s"><span>{d.kind}</span></span></span>
                </a>
              </li>
            ))}
          </RecordRows>
        </Group>
      )}
      {funds.length > 0 && <Group head="Its funds" n={funds.length}><FundRows funds={funds} anchors={view.anchors} members={view.members} label={`${node.name}: its funds`} anchored={false} /></Group>}
    </>
  } else if (node.kind === 'project') {
    const p = model.projects?.find(x => x.id === node.id)
    const on = rim.people.filter(x => x.projects.includes(node.id))
    const funds = fundsOf(model, node.id, rim.holder)
    chips = links.map(k => chip(k.id, k.label))
    body = <>
      {p && <RecordRows label={`${node.name}, its record`}><ProjectRow p={p} view={view} anchored={holds(p)} /></RecordRows>}
      {on.length > 0 && <Group head="Its people" n={on.length}><p className="rim-chips">{on.map(x => chip(x.id))}</p></Group>}
      {funds.length > 0 && <Group head="Its funds" n={funds.length}><FundRows funds={funds} anchors={view.anchors} members={view.members} label={`${node.name}: its funds`} anchored={false} /></Group>}
    </>
  } else if (node.kind === 'person') {
    const h = personHoldings(model, node.id)
    const m = model.people?.find(x => x.id === node.id)
    const personFunds = fundsOf(model, node.id, rim.holder)
    lead = `What ${node.name} has put forward, inside the ${short} and beyond it.`
    chips = (m?.memberOf ?? []).map(id => chip(id, 'member') ?? <span key={id} className="portal-pill">{model.organisations?.find(o => o.id === id)?.name ?? id}</span>)
    body = <>
      <Group head={`Inside the ${short}`} n={h.inside.length}>
        {h.inside.length ? rows(`${node.name}: inside the ${short}`, h.inside.map(x => ({ p: x.project, role: x.role }))) : <p className="portal-band-line">{`Nothing inside the ${short} on record yet.`}</p>}
      </Group>
      <Group head="Outside it" n={h.outside.reduce((s, g) => s + g.items.length, 0)}>
        {h.outside.length ? h.outside.map(g => (
          <div key={g.id} className="rim-sub">
            <p className="portal-eyebrow">{g.name}</p>
            {rows(`${node.name}: ${g.name}`, g.items.map(x => ({ p: x.project, role: x.role })))}
          </div>
        )) : <p className="portal-band-line">Nothing outside it on record yet.</p>}
      </Group>
      {h.proposing.length > 0 && (
        <Group head="Proposing" n={h.proposing.length}>
          <RecordRows label={`${node.name}: proposing`}>
            {h.proposing.map(p => <ProposalRow key={p.id} p={p} calls={shownCalls} anchors={view.anchors} members={view.members} anchored={false} />)}
          </RecordRows>
        </Group>
      )}
      {personFunds.length > 0 && <Group head="Funds of what they hold here" n={personFunds.length}><FundRows funds={personFunds} anchors={view.anchors} members={view.members} label={`${node.name}: funds`} anchored={false} /></Group>}
    </>
  } else if (node.kind === 'fundraising') {
    const joint = model.jointFundraising
    const tools = jointRows(joint, model.projects, matching).flatMap(x => (x.kind === 'project' ? [x.project] : []))
    const proposals = model.proposals ?? []
    lead = 'Fundraising together: the container proposed for it, the funding tools in the conversation, and the proposals being prepared.'
    chips = links.map(k => chip(k.id, k.label))
    body = <>
      {joint?.proposedContainer && (
        <Group head="Proposed container">
          <p className="portal-band-line">{joint.proposedContainer.ref.name}: {joint.proposedContainer.note}</p>
        </Group>
      )}
      {tools.length > 0 && <Group head="In the conversation" n={tools.length}>{rows('In the conversation', tools.map(p => ({ p })))}</Group>}
      {proposals.length > 0 && (
        <Group head="Proposals" n={proposals.length}>
          <RecordRows label="Proposals">
            {proposals.map(p => <ProposalRow key={p.id} p={p} calls={shownCalls} anchors={view.anchors} members={view.members} anchored={false} />)}
          </RecordRows>
        </Group>
      )}
      <p className="portal-band-line rim-down"><a href="#funding">In Funding ↓</a></p>
    </>
  } else {
    const ps = projectsOf(model, node.id)
    const here = membersOf(model, node.id)
    const calls = callsOf(model, node.id)
    const container = model.jointFundraising?.proposedContainer
    lead = node.proposed && container ? container.note : org?.line ?? ''
    chips = <>{links.map(k => chip(k.id, k.label))}{org?.wayIn?.href
      ? <ButtonLink href={org.wayIn.href} external small variant="secondary">{org.wayIn.label}</ButtonLink>
      : org?.site && <ButtonLink href={org.site} external small variant="ghost">Site</ButtonLink>}</>
    const funds = fundsOf(model, node.id, rim.holder)
    body = <>
      <Group head="Its projects" n={ps.length}>
        {ps.length ? rows(`${node.name}: its projects`, ps.map(p => ({ p }))) : <p className="portal-band-line">No projects on record here yet.</p>}
      </Group>
      {(here.people.length > 0 || here.others > 0) && (
        <Group head="Its people here" n={here.people.length + here.others}>
          <p className="rim-chips">
            {here.people.map(m => chip(m.id) ?? <span key={m.id} className={m.confirmed && !m.withdrawn ? 'portal-pill' : 'portal-pill is-dash'}>{m.name}<NameFlag person={m} members={view.members} glyph={false} /></span>)}
            {others(here.others)}
          </p>
        </Group>
      )}
      {calls.length > 0 && <Group head="Calls it hosts" n={calls.length}><CallRows calls={calls} hostOf={callHost(model.organisations)} members={view.members} label={`${node.name}: calls it hosts`} hostShown /></Group>}
      {funds.length > 0 && <Group head="Its funds" n={funds.length}><FundRows funds={funds} anchors={view.anchors} members={view.members} label={`${node.name}: its funds`} anchored={false} /></Group>}
    </>
  }

  return (
    <div className="rim-panel" id={panelId(node.id)} ref={refEl} role="region" aria-labelledby={titleId} tabIndex={-1} hidden={hidden}
      data-rim-panel={node.id} onKeyDown={e => { if (e.key === 'Escape') { e.preventDefault(); onClose() } }}>
      <div className="rim-panel-h">
        <div>
          <p className="portal-eyebrow">{[kind, ...flags].join(' · ')}</p>
          <h3 className="portal-card-t" id={titleId}>{node.name}</h3>
          {lead && <p className="portal-band-line">{lead}</p>}
          <p className="rim-chips" aria-label="Linked to">{chips}</p>
        </div>
        <Button variant="ghost" icon="x" iconOnly label={`Close ${node.name}`} onClick={onClose} />
      </div>
      {body}
    </div>
  )
}
