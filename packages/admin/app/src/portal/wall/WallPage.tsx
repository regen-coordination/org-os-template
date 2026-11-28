import type { BoardModel, Standing, WallModel } from './wall.model.ts'
import { STANDINGS } from './wall.model.ts'
import { PageHeading } from '../../design/PageHeading.tsx'
import { PortalSection } from '../PortalSection.tsx'
import { PortalTop } from '../PortalTop.tsx'

const STEP: Record<Standing, string> = { idea: 'idea', built: 'built', 'in-first-use': 'in first use', open: 'open' }
const boardId = (i: number) => `board-${i + 1}`
/** The boards drawn as ledger rows (a line each, its date at the end); the rest are cards. */
const LEDGER = new Set<BoardModel['kind']>(['build', 'links', 'latest', 'notes', 'asks', 'needs', 'networks', 'libraries', 'calls', 'calendar', 'pools', 'cites'])

/** A wall (spec 2026-11-27 §3; LD-2026-051): the portal's top, the hero from the file's copy, then its boards in the
 *  file's order, each a numbered band of the Hub's portal with its heading and lead. Draws admitted items only. */
export function WallPage({ model }: { model: WallModel }) {
  const { copy, boards } = model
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
          {boards.map((b, i) => (
            <PortalSection key={boardId(i)} id={boardId(i)} no={String(i + 1).padStart(2, '0')} name={b.heading} lead={b.lead ?? ''}>
              <Board board={b} />
            </PortalSection>
          ))}
        </main>
      </div>
    </div>
  )
}

function Board({ board }: { board: BoardModel }) {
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
  if (kind === 'map') return <MapBoard items={items} />
  if (LEDGER.has(kind)) {
    return (
      <ul className="portal-ledger">
        {items.map((it, i) => (
          <li key={i} className="portal-row portal-row-w">
            <span className="portal-row-m">
              {it.href ? <a className="portal-row-t" href={it.href}>{it.text ?? it.title}</a> : <span className="portal-row-t">{it.text ?? it.title}</span>}
              {(it.text && it.title) || it.meta ? <span className="portal-row-s">{[it.text ? it.title : null, it.meta].filter(Boolean).join(' · ')}</span> : null}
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
          {it.meta && <p className="portal-age">{it.meta}</p>}
        </li>
      ))}
    </ul>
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
