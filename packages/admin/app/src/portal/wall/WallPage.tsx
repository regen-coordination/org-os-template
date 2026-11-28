import type { BoardModel, Standing, WallModel } from './wall.model.ts'
import { STANDINGS } from './wall.model.ts'
import { PageHeading } from '../../design/PageHeading.tsx'
import { PortalSection } from '../PortalSection.tsx'
import { PortalTop } from '../PortalTop.tsx'

const STEP: Record<Standing, string> = { idea: 'idea', built: 'built', 'in-first-use': 'in first use', open: 'open' }
const boardId = (i: number) => `board-${i + 1}`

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
  if (kind === 'build' || kind === 'links' || kind === 'latest') {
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
    <ul className="portal-cards">
      {items.map((it, i) => (
        <li key={i} className="portal-card">
          <p className="portal-card-t">{it.href ? <a className="portal-link" href={it.href}>{it.title}</a> : it.title}</p>
          {it.text && <p className="portal-card-p">{it.text}</p>}
        </li>
      ))}
    </ul>
  )
}
