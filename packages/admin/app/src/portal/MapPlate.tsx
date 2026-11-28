import { Fragment, useEffect, useId, useMemo, useState } from 'react'
import { HouseMap, type MapNodeData } from '../map/HouseMap.tsx'
import type { MapLink } from '../map/layers.ts'
import { HouseNode } from '../map/HouseNode.tsx'
import { ageText } from '../time.ts'
import { BOARD_EXTRAS, BOARD_LABEL, allowedExtras, boardCaption, boardOf, fitName, labelled, linkKey, showing, type Board, type BoardExtra } from './board.ts'
import { boardLayout, nameRoom } from './boardLayout.ts'
import { boardName, showsUnconfirmed, type PortalModel } from './portal.ts'
import { networkPlate, portalSettings } from './settings.ts'

/** The rc board's anchor (the top's Network link), and its note: the Projects and Organisations rows are the board's text equivalent. */
export const NETWORK_ANCHOR = 'network'
export const BOARD_ROWS_NOTE = 'The same entries are listed as rows below.'
const isProject = (d: MapNodeData) => d.item.kind === 'project'
/** Under the board's head, while the board is drawn: a person's links, and a link that would run through another home,
 *  rest unseen until their card is pointed at, tapped or reached with Tab. */
export const BOARD_HINT = 'Point at a card, tap it or reach it with Tab to see all its links.'
const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/** How wide a card's name is drawn, in the page's own face (a hidden name of a card, measured once for its font); null
 *  where nothing can measure it (the server, a test's DOM): the board then counts letters (`nameRoom`). */
let measurer: CanvasRenderingContext2D | null | undefined
function nameWidth(s: string): number | null {
  if (measurer === undefined) {
    measurer = null
    if (typeof document !== 'undefined' && typeof navigator !== 'undefined' && !/jsdom/i.test(navigator.userAgent)) {
      const ctx = document.createElement('canvas').getContext('2d')
      const probe = document.createElement('span')
      probe.className = 'hnode-n'
      document.body.appendChild(probe)
      const font = getComputedStyle(probe).font
      probe.remove()
      if (ctx && font) { ctx.font = font; measurer = ctx }
    }
  }
  return measurer ? measurer.measureText(s).width : null
}
/** What a card's name has of its width (house.css: its padding, its glyph and the gap after it). */
const NAME_INSET = 46

/** The map plate (§12.3): a raised plate, radius 22, its head in Fraunces 24 and "Read from its own records · 4 min ago"
 *  as its eyebrow, then the map in its portal variant: read-only, each node a link to where the page draws it, with no
 *  attention, staged or draft state (C-32). A DAO's map is "How the DAO is arranged", laid out by authority. A
 *  network's is "How these projects connect" (in the rc skin "Network", `boardName`: no rim radial follows it, and with
 *  no people it has no people's frame), with "Inclusion is not endorsement." under it (and, in the members'
 *  preview, what a dashed card asks of whoever it belongs to: the settings' `confirm`): the unnumbered plate between the hero
 *  and 01 (iteration 4g), the macro picture above the rim radial's RKC-centred close-up — one board (board.ts), laid out
 *  by boardLayout.ts (iteration 4m): Regen Coordination's frame with the RKC's nested in it, the people under it; the
 *  proposed container's frame, the other homes in a band under it, all open; the people not active in one card, "Also
 *  connected · n", with a button (`aria-expanded`) that opens it into their frame and closes it again (for this view
 *  only); and, behind the head's toggles ("Show: Docs & artifacts · Funding calls · Calls & funds", the house's
 *  segmented buttons, each `aria-pressed`, off at first, kept for this view only), the secondary groups. Only the links
 *  inside one frame are drawn at rest, in right angles round the cards; any other link is drawn only while one of its
 *  cards is pointed at, tapped or focused (the line under the head says so). The map lays itself out in the browser, by
 *  its own width; until then — on the server, and in the first draw that takes over the server's HTML — the plate holds
 *  the whole board, folds and toggles or not, as still lists of the same nodes and links: by home, the people, the
 *  proposed container, the secondary groups. A network with nothing to show draws no plate. */
export function MapPlate({ model, now }: { model: PortalModel; now: Date }) {
  const map = model.map
  const [live, setLive] = useState(false)
  // the secondary groups shown, for this view only (nothing is stored)
  const [on, setOn] = useState<ReadonlySet<BoardExtra>>(() => new Set())
  // the homes and the people opened from their one card, for this view only (nothing is stored)
  const [unfolded, setUnfolded] = useState<ReadonlySet<string>>(() => new Set())
  const headId = useId()
  const showId = useId()
  // once the web fonts are in, the names are measured again in them
  const [, setFontsIn] = useState(false)
  useEffect(() => {
    setLive(true)
    let on = true
    document.fonts?.ready.then(() => { if (on) setFontsIn(true) }).catch(() => {})
    return () => { on = false }
  }, [])
  const age = ageText(map.readAt, now)
  // the board reads `now` by the day (a funding call's state), so a new clock on every draw does not draw it again
  const day = Math.floor(now.getTime() / 86_400_000)
  const { confirm, toggles: allowed } = portalSettings(model)
  const board = useMemo(() => (model.projects ? settledBoard(model, new Date(day * 86_400_000)) : null), [model, day])
  const shown = useMemo(() => (board ? showing(board, on, unfolded) : null), [board, on, unfolded])
  const items = useMemo(() => shown?.items.map(d => (d.toggle
    ? { ...d, toggle: { ...d.toggle, onToggle: () => setUnfolded(was => { const next = new Set(was); if (!next.delete(d.item.id)) next.add(d.item.id); return next }) } }
    : d)), [shown])
  // one function per board, so the map lays it out once per board and width, not on every draw
  const layoutAt = useMemo(() => {
    if (!shown) return undefined
    const names = new Map(shown.items.map(d => [d.item.id, d.shown ?? d.item.name]))
    return (w: number, ids: ReadonlySet<string>) => boardLayout(shown, w, ids, names)
  }, [shown])
  const quiet = useMemo(() => (shown ? (k: MapLink) => shown.quiet.has(linkKey(k)) : undefined), [shown])
  // a card's name as its width holds it, never cut mid-word where a shorter one exists (people and organisations whole)
  const nameAt = (d: MapNodeData, w: number, narrow: boolean) => {
    if (['person', 'people', 'organization', 'documents'].includes(d.item.kind)) return d.shown
    const room = w - NAME_INSET
    const name = fitName(d.shown ?? d.item.name, narrow || nameWidth('') === null ? nameRoom(w, narrow) : s => nameWidth(s)! <= room)
    return name === d.item.name ? undefined : name
  }
  // a person's line, revealed, says only what their card does not: "participant" beside "lead", "member of"
  const revealedLabel = useMemo(() => {
    const facts = new Map((shown?.items ?? []).map(d => [d.item.id, d.facts]))
    return (k: MapLink) => labelled(k) || !k.label.split(' · ').every(w => (facts.get(k.from) ?? '').includes(w))
  }, [shown])
  // under the board's head in the members' preview (iteration 4m, the operator's words): what the board is for there;
  // and the secondary groups the portal's settings put behind a toggle, in the board's order
  const toggles = board ? BOARD_EXTRAS.filter(x => allowed.includes(x.key) && board.extras[x.key].length > 0) : []
  const flip = (key: BoardExtra) => setOn(was => { const next = new Set(was); if (!next.delete(key)) next.add(key); return next })
  const eyebrow = <p className="portal-eyebrow">Read from its own records{age && <> · <time dateTime={map.readAt} title={map.readAt} data-volatile="" suppressHydrationWarning>{age}</time></>}</p>

  if (model.projects && !board) return null
  if (!board || !shown) {
    return (
      <section className="portal-plate" aria-labelledby={headId}>
        <div className="portal-plate-h">
          <h2 className="portal-plate-t" id={headId}>How the DAO is arranged</h2>
          {eyebrow}
        </div>
        {live
          ? <HouseMap items={map.items} links={map.links} variant="portal" />
          : (
            <ul className="portal-map-still" aria-label={`${map.items.length} ${map.items.length === 1 ? 'System' : 'Systems'}, as a list`}>
              {map.items.map(d => <li key={d.item.id}><HouseNode data={d} variant="portal" /></li>)}
            </ul>
          )}
      </section>
    )
  }
  return (
    <section className="portal-plate portal-plate-board" {...(networkPlate(model) ? { id: NETWORK_ANCHOR } : {})} aria-labelledby={headId}>
      <div className="portal-plate-h">
        <div>
          <h2 className="portal-plate-t" id={headId}>{boardName(model)}</h2>
          <p className="portal-plate-note">Inclusion is not endorsement.</p>
          {model.skin === 'rc' && <p className="portal-plate-note">{BOARD_ROWS_NOTE}</p>}
          {showsUnconfirmed(model) && <p className="portal-plate-note">{confirm}</p>}
          {live && shown.links.length > 0 && <p className="portal-plate-note">{BOARD_HINT}</p>}
          {live && toggles.length > 0 && (
            <div className="portal-plate-show" role="group" aria-labelledby={showId}>
              <span className="portal-plate-note" id={showId}>Show:</span>
              <span className="seg">
                {toggles.map(x => (
                  <button key={x.key} type="button" aria-pressed={on.has(x.key)} onClick={() => flip(x.key)}>{x.label}</button>
                ))}
              </span>
            </div>
          )}
        </div>
        <div className="portal-plate-tools">{eyebrow}</div>
      </div>
      {live
        ? <HouseMap items={items!} links={shown.links} variant="portal" layoutAt={layoutAt} routed edgeLabels={labelled}
          revealEdges={quiet} revealedLabel={revealedLabel} nameAt={nameAt} label={boardCaption(board)} />
        : <StillBoard board={board} />}
    </section>
  )
}

/** The board as the portal's settings allow it: a secondary group they leave out is on it nowhere, neither behind a
 *  toggle nor in the still list. */
function settledBoard(model: PortalModel, at: Date): Board | null {
  const whole = boardOf(model, at)
  return whole && allowedExtras(whole, portalSettings(model).toggles)
}

/** The board without script, whole (the toggles do not apply; a group the settings leave out is not on the board), every name whole: by home (the homes in the board's
 *  order, each frame's cards), the people (each once, then links to what they bring, lead, take part in or belong to),
 *  the proposed container (each node with its line: the container's note, a proposal's call), then the funding calls
 *  and the documents no home holds. */
function StillBoard({ board }: { board: Board }) {
  // a list has room for every name whole
  const byId = new Map(board.items.map(d => [d.item.id, { ...d, shown: undefined }]))
  const isPeople = (place: string) => place === 'people' || place === 'also'
  const secondary = (place: string) => place === 'container' || place === 'extra'
  const homes = board.frames.filter(g => !isPeople(g.place) && !secondary(g.place)).flatMap(g => g.ids.map(id => byId.get(id)!))
  // each person once (the "Also connected" card stands for the rest, so it is no person of the list), what they bring,
  // lead, take part in or belong to under them, as links
  const people = board.frames.filter(g => isPeople(g.place)).flatMap(g => g.ids).filter(id => byId.get(id)?.item.kind === 'person').map(id => byId.get(id)!)
  const rest = board.frames.filter(g => secondary(g.place)).map(g => ({ label: g.label, nodes: g.ids.map(id => byId.get(id)!) }))
  return <>
    <h3 className="portal-eyebrow portal-map-still-h">Projects by home</h3>
    <ul className="portal-map-still" aria-label={`${count(homes.filter(isProject).length, 'project', 'projects')}, by home, as a list`}>
      {homes.map(d => <li key={d.item.id}><HouseNode data={d} variant="portal" /></li>)}
    </ul>
    {people.length > 0 && <>
      <h3 className="portal-eyebrow portal-map-still-h">{BOARD_LABEL.lane}</h3>
      <ul className="portal-map-still" aria-label={`${count(people.length, 'person', 'people')} and their projects, as a list`}>
        {people.map(d => {
          const on = board.links.filter(k => k.from === d.item.id).map(k => byId.get(k.to)).filter(p => p !== undefined)
          return (
            <li key={d.item.id}>
              <HouseNode data={d} variant="portal" />
              {on.length > 0 && (
                <p className="portal-band-line">
                  {on.map((p, i) => <span key={p.item.id}>{i > 0 && ' · '}{p.href ? <a href={p.href}>{p.item.name}</a> : p.item.name}</span>)}
                </p>
              )}
            </li>
          )
        })}
      </ul>
    </>}
    {rest.map(({ label, nodes }) => <Fragment key={label}>
      <h3 className="portal-eyebrow portal-map-still-h">{label}</h3>
      <ul className="portal-map-still" aria-label={`${label}, as a list`}>
        {nodes.map(d => (
          <li key={d.item.id}>
            <HouseNode data={d} variant="portal" />
            {board.lines[d.item.id] && <p className="portal-band-line">{board.lines[d.item.id]}</p>}
          </li>
        ))}
      </ul>
    </Fragment>)}
  </>
}
