import type { BoardModel, Standing, WallModel } from './wall.model.ts'
import { LAND } from './land.ts'
import { STANDINGS, VARIANTS_OF } from './wall.model.ts'
import { PageHeading } from '../../design/PageHeading.tsx'
import { PortalTop } from '../PortalTop.tsx'

const STEP: Record<Standing, string> = { idea: 'idea', built: 'built', 'in-first-use': 'in first use', open: 'open' }
const boardId = (i: number) => `board-${i + 1}`
/** A wall (spec 2026-11-27 §3; LD-2026-051): the portal's top, the hero from the file's copy, then its boards in the
 *  file's order, each a framed board that folds, with its heading and lead. Draws admitted items only. */
export function WallPage({ model }: { model: WallModel }) {
  const { copy, boards } = model
  // the one script a wall may load: only when there is something to turn (LD-2026-054 item 14)
  const globe = boards.some(b => b.kind === 'globe' && b.items.some(i => i.at))
  return (
    <div className="portal-page">
      <a className="skip" href="#portal-main">Skip to the portal</a>
      <div className="portal">
        <PortalTop org={{ name: copy.title, mark: null }} nav={boards.map((b, i) => ({ id: boardId(i), name: b.heading }))} members={null} />
        <main id="portal-main">
          <div className="portal-hero">
            <div>
              {copy.eyebrow && <p className="portal-eyebrow">{copy.eyebrow}</p>}
              <PageHeading className="portal-h1">{copy.headline}</PageHeading>
            </div>
            <div>{copy.description && <p className="portal-desc">{copy.description}</p>}</div>
          </div>
          {globe && <svg className="wall-land-defs" width={0} height={0} aria-hidden="true"><defs><path id="wall-land" d={LAND} /></defs></svg>}
          {boards.map((b, i) => (
            <WallBoard key={boardId(i)} id={boardId(i)} no={String(i + 1).padStart(2, '0')} board={b} />
          ))}
          {model.leaveOff && <p className="wall-leave">Is your group here and would rather not be? <a href={model.leaveOff}>Ask to be left off this page.</a></p>}
        </main>
        {globe && <script src="assets/wall-globe.js" defer />}
      </div>
    </div>
  )
}

/** The kinds drawn one way only have no switch. */
const VARIANT_WORDS: Record<string, string> = { rows: 'Rows', cards: 'Cards', map: 'Map', globe: 'Globe', flat: 'Flat map' }

/** A board in its frame (spec §11.1; LD-2026-054): it folds (a `details`, so no script), and where its kind has more
 *  than one drawing a switch of radio inputs shows one pane at a time by CSS (`:has`). Each pane draws the same admitted
 *  items. Without `:has` every pane shows. */
function WallBoard({ id, no, board }: { id: string; no: string; board: BoardModel }) {
  const all = VARIANTS_OF[board.kind]
  return (
    <details className="wall-board" id={id} open>
      <summary className="wall-board-h">
        <span className="portal-sec-no" aria-hidden="true">{no}</span>
        <h2 className="portal-sec-t">{board.heading}</h2>
      </summary>
      <div className="wall-board-b">
        {board.lead && <p className="portal-lead">{board.lead}</p>}
        {all.length > 1 && (
          <fieldset className="wall-variants">
            <legend className="portal-sec-no">Draw as</legend>
            {all.map(v => <label key={v}><input type="radio" className={`wall-v-${v}`} name={`variant-${id}`} value={v} defaultChecked={v === board.variant} />{VARIANT_WORDS[v] ?? v}</label>)}
          </fieldset>
        )}
        {all.map(v => <div key={v} className={`wall-pane wall-pane-${v}`} data-variant={v}><Board board={board} variant={v} /></div>)}
      </div>
    </details>
  )
}

/** The boards whose rows lead with the item's text, its title being the kind of thing it is (a note, a need, a licence).
 *  Every other row leads with the title, as its card does. */
const TEXT_FIRST = new Set<BoardModel['kind']>(['build', 'links', 'latest', 'notes', 'asks', 'needs', 'networks', 'libraries', 'calls', 'calendar', 'pools', 'cites', 'map'])

function Board({ board, variant }: { board: BoardModel; variant: string }) {
  const { kind, items } = board
  if (kind === 'picture') {
    return <>{items.map((it, i) => (
      <figure key={i} className="wall-picture">
        {it.image && <img src={it.image} alt={it.caption ?? it.title ?? ''} />}
        {(it.caption ?? it.title) && <figcaption className="portal-card-p">{it.caption ?? it.title}</figcaption>}
      </figure>
    ))}</>
  }
  if (kind === 'standing') {
    return (
      <>
        {board.standing && (
          <ol className="wall-scale" aria-label="Standing">
            {STANDINGS.map(s => <li key={s} {...(s === board.standing!.word ? { 'aria-current': 'step' as const } : {})}>{STEP[s]}</li>)}
          </ol>
        )}
        {items.length > 0 && <Cards items={items} />}
        {(board.today?.length || board.next?.length) ? (
          <div className="portal-cards">
            {board.today?.length ? <div className="portal-card"><p className="portal-card-t">Today</p><ul className="wall-points">{board.today.map(t => <li key={t}>{t}</li>)}</ul></div> : null}
            {board.next?.length ? <div className="portal-card"><p className="portal-card-t">Next</p><ul className="wall-points">{board.next.map(t => <li key={t}>{t}</li>)}</ul></div> : null}
          </div>
        ) : null}
      </>
    )
  }
  if (variant === 'globe' || variant === 'flat') return <PlaceMap items={items} turns={variant === 'globe'} />
  if (variant === 'map') return <MapBoard items={items} />
  if (variant === 'rows') {
    const textFirst = TEXT_FIRST.has(kind)
    const lead = (it: BoardModel['items'][number]) => (textFirst ? it.text ?? it.title : it.title ?? it.text)
    const rest = (it: BoardModel['items'][number]) => [it.text && it.title ? (textFirst ? it.title : it.text) : null, it.meta].filter(Boolean).join(' · ')
    return (
      <ul className="portal-ledger">
        {items.map((it, i) => (
          <li key={i} className="portal-row portal-row-w">
            <span className="portal-row-m">
              {it.href ? <a className="portal-row-t" href={it.href}>{lead(it)}</a> : <span className="portal-row-t">{lead(it)}</span>}
              {rest(it) ? <span className="portal-row-s">{rest(it)}</span> : null}
            </span>
            {it.date && <span className="portal-row-id">{it.date}</span>}
          </li>
        ))}
      </ul>
    )
  }
  return <Cards items={items} />
}

function Cards({ items }: { items: BoardModel['items'] }) {
  return (
    <ul className="portal-cards wall-cards">
      {items.map((it, i) => (
        <li key={i} className="portal-card">
          <p className="portal-card-t">{it.href ? <a className="wall-link" href={it.href}>{it.title}</a> : it.title}</p>
          {it.text && <p className="portal-card-p">{it.text}</p>}
          {it.caption && <p className="portal-card-p">{it.caption}</p>}
          {(it.meta || it.date) && <p className="portal-age">{[it.meta, it.date].filter(Boolean).join(' · ')}</p>}
        </li>
      ))}
    </ul>
  )
}

/** Where the groups are (spec §11.4): a flat map of the ones with a point, each a link to its page. In the globe pane the
 *  script (assets/wall-globe.js) draws a turning globe from these same points and hides the map; without it the map
 *  stays. A group without a point is never placed by guess: it is in the cards and rows. */
function PlaceMap({ items, turns }: { items: BoardModel['items']; turns: boolean }) {
  const placed = items.filter(i => i.at)
  return (
    <figure className={turns ? 'wall-places wall-globe' : 'wall-places'}>
      {turns && placed.length > 0 && <p className="wall-globe-now" />}
      {placed.length > 0 && (
        <svg viewBox="0 0 360 150" role="group" aria-label={`A map of ${placed.length} place${placed.length === 1 ? '' : 's'}`}>
          <use href="#wall-land" className="wall-land" />
          {placed.map((it, i) => {
            const [lat, lon] = it.at!
            const dot = <circle className="wall-pin" cx={lon + 180} cy={90 - lat} r={1.8} data-lat={lat} data-lon={lon}><title>{it.title}</title></circle>
            return it.href ? <a key={i} href={it.href} aria-label={it.title}>{dot}</a> : <g key={i}>{dot}</g>
          })}
        </svg>
      )}
      <figcaption className="portal-card-p">{`${placed.length} of ${items.length} have a point on the map.`}</figcaption>
    </figure>
  )
}

/** The map (spec §4 Network): the groups on a ring, a line between two that are linked: solid when both sides
 *  published the link, faint when one has. Positions are computed; every look is the portal sheet's. */
function MapBoard({ items }: { items: BoardModel['items'] }) {
  const nodes = items.filter(i => i.caption === 'node'), edges = items.filter(i => i.caption === 'edge')
  const W = 640, H = 360, R = 130, cx = W / 2, cy = H / 2
  const at = new Map(nodes.map((n, i) => { const a = -Math.PI / 2 + (2 * Math.PI * i) / Math.max(nodes.length, 1); return [n.title!, { x: cx + R * Math.cos(a) * 1.5, y: cy + R * Math.sin(a) }] }))
  return (
    <figure className="wall-map">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${nodes.length} group${nodes.length === 1 ? '' : 's'}, ${edges.length} link${edges.length === 1 ? '' : 's'}`}>
        {edges.map((e, i) => { const a = at.get(e.title!), b = at.get(e.text!); return a && b ? <line key={i} className={e.meta === 'both published' ? 'wall-map-edge' : 'wall-map-edge wall-map-faint'} x1={a.x} y1={a.y} x2={b.x} y2={b.y} /> : null })}
        {nodes.map(n => { const p = at.get(n.title!)!; return <g key={n.title}><circle className="wall-map-node" cx={p.x} cy={p.y} r={7} /><text className="wall-map-label" x={p.x} y={p.y + 24} textAnchor="middle">{n.title}</text></g> })}
      </svg>
      <figcaption className="portal-card-p">{edges.length === 0 ? 'No links published between these groups yet.' : `${edges.filter(e => e.meta === 'both published').length} of ${edges.length} links published by both sides (solid); the rest by one side (faint).`}</figcaption>
    </figure>
  )
}
