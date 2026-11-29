import type { BoardModel, Standing, WallModel } from './wall.model.ts'
import { LAND } from './land.ts'
import { STANDINGS, isLook, variantsOf } from './wall.model.ts'
import { PageHeading } from '../../design/PageHeading.tsx'
import { PortalTop } from '../PortalTop.tsx'

const STEP: Record<Standing, string> = { idea: 'idea', built: 'built', 'in-first-use': 'in first use', open: 'open' }
const boardId = (i: number) => `board-${i + 1}`
/** A wall (spec 2026-11-27 §3; LD-2026-051): the portal's top, the hero from the file's copy, then its boards in the
 *  file's order, each a framed board that folds, with its heading and lead. Draws admitted items only. */
export function WallPage({ model }: { model: WallModel }) {
  const { copy, boards } = model
  const look = isLook(model.theme)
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
              <PageHeading className="portal-h1"><Headline text={copy.headline} accent={copy.accent} /></PageHeading>
            </div>
            <div>
              {copy.description && <p className="portal-desc">{copy.description}</p>}
              {look && boards.length > 1 && <p className="wall-ways">{boards.slice(0, 3).map((b, i) => <a key={i} className={i === 0 ? 'wall-way wall-way-first' : 'wall-way'} href={`#${boardId(i)}`}>{b.heading}</a>)}</p>}
            </div>
          </div>
          {model.opening && <ul className="wall-reads">{model.opening.map(c => (
            <li className="wall-read" key={c.label} data-from={c.from}>
              <span className="wall-read-l">{c.label}</span><span className="wall-read-n">{c.n.toLocaleString('en-GB')}</span><span className="wall-read-u">{c.unit}</span>
              {c.text && <p className="wall-read-t">{c.text}</p>}{c.when && <span className="wall-read-w">{c.when}</span>}
            </li>
          ))}</ul>}
          {globe && <svg className="wall-land-defs" width={0} height={0} aria-hidden="true"><defs><path id="wall-land" d={LAND} /></defs></svg>}
          {boards.map((b, i) => (
            <WallBoard key={boardId(i)} id={boardId(i)} no={String(i + 1).padStart(2, '0')} board={b} theme={model.theme} />
          ))}
          {model.leaveOff && <p className="wall-leave">Is your group here and would rather not be? <a href={model.leaveOff}>Ask to be left off this page.</a></p>}
        </main>
        {model.foot && (
          <footer className="wall-foot">
            <div><h2>How this page is made</h2><p>A portal is what a group or a network chooses to make visible. This one is a file: boards, each read from a source, in a variant, in a theme.</p></div>
            <div><h2>Read from</h2><ul>{model.foot.read.map(r => <li key={r}>{r}</li>)}</ul></div>
            {model.foot.leftOut.length > 0 && <div><h2>Left out</h2><ul>{model.foot.leftOut.map(r => <li key={r}>{r}</li>)}</ul></div>}
          </footer>
        )}
        {globe && <script src="assets/wall-globe.js" defer />}
      </div>
    </div>
  )
}

/** The headline, its accented words set apart. */
function Headline({ text, accent }: { text: string; accent?: string | undefined }) {
  const at = accent ? text.indexOf(accent) : -1
  return at < 0 ? <>{text}</> : <>{text.slice(0, at)}<em>{accent}</em>{text.slice(at + accent!.length)}</>
}

/** The kinds drawn one way only have no switch. */
const VARIANT_WORDS: Record<string, string> = { rows: 'Rows', cards: 'Cards', map: 'Map', globe: 'Globe', flat: 'Flat map', stream: 'Stream', ledger: 'Ledger', tiles: 'Tiles', grid: 'Grid' }

const MON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
/** "27 Nov 2026" from a day. */
const shortDay = (d: string) => { const [y, m, n] = d.split('-').map(Number); return `${n} ${MON[(m ?? 1) - 1]!.slice(0, 3)} ${y}` }
/** The first letters of a name's first two words: drawn where a picture would be, and never read out. */
export const initials = (name: string): string => { const w = (name.normalize('NFC').match(/[\p{L}\p{N}][\p{L}\p{M}\p{N}'’&.-]*/gu) ?? []).slice(0, 2).map(x => [...x][0]!.toUpperCase()); return w.length ? w.join('') : '·' }
const byMonth = (items: BoardModel['items']) => { const m = new Map<string, BoardModel['items']>(); for (const it of items) { const k = it.date?.slice(0, 7) ?? ''; m.set(k, [...(m.get(k) ?? []), it]) } return [...m] }
const monthHead = (k: string, n: number) => `${k ? `${MON[Number(k.slice(5)) - 1]} ${k.slice(0, 4)}` : 'No date'} · ${n}`
const Av = ({ name }: { name: string }) => <span className="wall-av" aria-hidden="true">{initials(name)}</span>

/** A commons' record: the library a note was read from, how, and when it was read. Nobody posted it here. */
function ReadStream({ items, ledger }: { items: BoardModel['items']; ledger: boolean }) {
  const link = (it: BoardModel['items'][number]) => (it.href ? <a href={it.href}>{it.text}</a> : <span>{it.text}</span>)
  if (ledger) return <div className="wall-ledger">{byMonth(items).map(([k, its]) => (
    <section key={k}><h3 className="wall-month">{monthHead(k, its.length)}</h3>
      <ul className="wall-lrows">{its.map((it, i) => <li className="wall-lrow" key={i}><span className="wall-lday">{it.date ? shortDay(it.date).replace(/ \d{4}$/, '') : ''}</span><b className="wall-lwho">{it.title}</b><span className="wall-lread">{link(it)}{it.meta && <span className="wall-mark">{` · ${it.meta}`}</span>}</span></li>)}</ul></section>
  ))}</div>
  return <div className="wall-stream">{items.map((it, i) => (
    <article className="wall-post" key={i}><Av name={it.title ?? ''} /><div>
      <p className="wall-prov"><b>{it.title}</b> <span className="wall-via">{it.caption}</span>{it.shelf && <span>{` in ${it.shelf}`}</span>}{it.date && <time dateTime={it.date}>{` · read ${shortDay(it.date)}`}</time>}</p>
      <p className="wall-post-t">{link(it)}{it.meta && <span className="wall-mark">{` · ${it.meta}`}</span>}</p>
    </div></article>
  ))}</div>
}

/** What the groups posted: who, through what, when, and where to read it (LD-2026-055: never its title or its text). */
function Stream({ items, ledger }: { items: BoardModel['items']; ledger: boolean }) {
  if (items.some(i => i.dated === 'read')) return <ReadStream items={items} ledger={ledger} />
  if (!ledger) return <div className="wall-stream">{items.map((it, i) => (
    <article className="wall-post" key={i}><Av name={it.title ?? ''} /><div>
      <p className="wall-prov"><b>{it.title}</b> <span className="wall-via">via Certified</span> posted an update{it.date && <time dateTime={it.date}>{` · ${shortDay(it.date)}`}</time>}</p>
      {it.href && <a href={it.href}>Read it where the group published it ↗</a>}
    </div></article>
  ))}</div>
  return <div className="wall-ledger">{byMonth(items).map(([k, its]) => (
    <section key={k}><h3 className="wall-month">{monthHead(k, its.length)}</h3>
      <ul className="wall-lrows">{its.map((it, i) => <li className="wall-lrow" key={i}><span className="wall-lday">{it.date ? shortDay(it.date).replace(/ \d{4}$/, '') : ''}</span><b className="wall-lwho">{it.title}</b>{it.href ? <a href={it.href}>posted an update ↗</a> : <span>posted an update</span>}</li>)}</ul></section>
  ))}</div>
}

/** A collection's notes as tiles in a row, or a grid of them: the title on its face, where it lives beneath. */
function Tiles({ items, grid }: { items: BoardModel['items']; grid: boolean }) {
  return <ul className={grid ? 'wall-tiles wall-tiles-grid' : 'wall-tiles'} {...(grid ? {} : { tabIndex: 0, 'aria-label': 'Notes, in a row that scrolls' })}>{items.map((it, i) => (
    <li className="wall-tile" key={i}><div className="wall-face">{it.href ? <a className="wall-link" href={it.href}>{it.title}</a> : it.title}</div><p className="wall-cap">{[it.library, it.meta, it.date && [it.dated, shortDay(it.date)].filter(Boolean).join(' ')].filter(Boolean).join(' · ')}</p></li>
  ))}</ul>
}

/** A board in its frame (spec §11.1; LD-2026-054): it folds (a `details`, so no script), and where its kind has more
 *  than one drawing a switch of radio inputs shows one pane at a time by CSS (`:has`). Each pane draws the same admitted
 *  items. Without `:has` every pane shows. */
function WallBoard({ id, no, board, theme }: { id: string; no: string; board: BoardModel; theme: string }) {
  const all = variantsOf(board.kind, theme), look = isLook(theme)
  const control = all.length > 1 && (
    <fieldset className="wall-variants">
      <legend className="portal-sec-no">{look ? 'Variant' : 'Draw as'}</legend>
      {all.map(v => <label key={v}><input type="radio" className={`wall-v-${v}`} name={`variant-${id}`} value={v} defaultChecked={v === board.variant} />{VARIANT_WORDS[v] ?? v}</label>)}
    </fieldset>
  )
  return (
    <details className="wall-board" id={id} open>
      <summary className="wall-board-h">
        <span className="portal-sec-no" aria-hidden="true">{no}</span>
        <h2 className="portal-sec-t">{board.heading}</h2>
        {look && board.lead && <p className="wall-lead">{board.lead}</p>}
      </summary>
      <div className="wall-board-b">
        {!look && board.lead && <p className="portal-lead">{board.lead}</p>}
        {!look && control}
        {look && <div className="wall-tools">{control}{board.from && <p className="wall-from" data-from={board.from.kind}>{board.from.words}</p>}</div>}
        {all.map(v => <div key={v} className={`wall-pane wall-pane-${v}`} data-variant={v}><Board board={board} variant={v} look={look} /></div>)}
      </div>
    </details>
  )
}

/** The boards whose rows lead with the item's text, its title being the kind of thing it is (a note, a need, a licence).
 *  Every other row leads with the title, as its card does. */
const TEXT_FIRST = new Set<BoardModel['kind']>(['build', 'links', 'latest', 'notes', 'asks', 'needs', 'networks', 'libraries', 'calls', 'calendar', 'pools', 'cites', 'map'])

function Board({ board, variant, look }: { board: BoardModel; variant: string; look: boolean }) {
  const { kind, items } = board
  // each subject of a commons beside its own notes; a phone reads the subject first
  if (board.shelves) return <>{board.shelves.map(s => (
    <section className="wall-shelf" key={s.name}>
      <div className="wall-shelf-l"><h3>{s.name}</h3>{s.lead && <p className="wall-shelf-p">{s.lead}</p>}<p className="wall-shelf-n">{s.count}</p><ul className="wall-shelf-libs">{s.libraries.map(l => <li key={l}>{l}</li>)}</ul></div>
      <div className="wall-shelf-m"><Board board={{ ...board, shelves: undefined, items: items.filter(i => i.shelf === s.name) }} variant={variant} look={look} /></div>
    </section>
  ))}</>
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
  if (variant === 'globe' || variant === 'flat') return <PlaceMap items={items} turns={variant === 'globe'} look={look} />
  if (variant === 'stream' || variant === 'ledger') return <Stream items={items} ledger={variant === 'ledger'} />
  if (variant === 'tiles' || variant === 'grid') return <Tiles items={items} grid={variant === 'grid'} />
  if (look && kind === 'globe' && variant === 'cards') return <GroupCards items={items} />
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
            {it.date && <span className="portal-row-id">{it.dated ? `${it.dated} ${it.date}` : it.date}</span>}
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
          {(it.meta || it.date) && <p className="portal-age">{[it.meta, it.date && (it.dated ? `${it.dated} ${it.date}` : it.date)].filter(Boolean).join(' · ')}</p>}
        </li>
      ))}
    </ul>
  )
}

/** A tenth of a degree, whatever arithmetic made it: no number on the page is finer than the point it came from. */
const tenth = (n: number) => Math.round(n * 10) / 10

/** A card for each group: its initials, its country, its kinds. */
function GroupCards({ items }: { items: BoardModel['items'] }) {
  return <ul className="portal-cards wall-cards">{items.map((it, i) => (
    <li key={i} className="portal-card"><div className="wall-card-h"><Av name={it.title ?? ''} /><div><p className="portal-card-t">{it.href ? <a className="wall-link" href={it.href}>{it.title}</a> : it.title}</p>{it.text && <p className="wall-place">{it.text}</p>}</div></div>
      {it.meta && <p className="wall-tags">{it.meta.split(', ').map(t => <span className="wall-tag" key={t}>{t}</span>)}</p>}</li>
  ))}</ul>
}

/** Where the groups are (spec §11.4): a flat map of the ones with a point, each a link to its page. In the globe pane the
 *  script (assets/wall-globe.js) draws a turning globe from these same points and hides the map; without it the map
 *  stays. A group without a point is never placed by guess: it is in the cards and rows. */
function PlaceMap({ items, turns, look }: { items: BoardModel['items']; turns: boolean; look: boolean }) {
  const placed = items.filter(i => i.at)
  return (
    <figure className={turns ? 'wall-places wall-globe' : 'wall-places'}>
      {turns && !look && placed.length > 0 && <p className="wall-globe-now" />}
      {turns && look && placed.length > 0 && (
        <aside className="wall-globe-side"><p className="wall-globe-now" /><h3 className="wall-turn-h">Turn to</h3>
          {placed.slice(0, 7).map((it, i) => <a className="wall-turn" href={it.href} data-turn={it.at!.join(',')} key={i}><Av name={it.title ?? ''} /><span>{it.title}{it.text && <small>{it.text}</small>}</span></a>)}
        </aside>
      )}
      {placed.length > 0 && (
        <svg viewBox="0 0 360 150" role="group" aria-label={`A map of ${placed.length} place${placed.length === 1 ? '' : 's'}`}>
          <use href="#wall-land" className="wall-land" />
          {placed.map((it, i) => {
            const [lat, lon] = it.at!
            const dot = <circle className="wall-pin" cx={tenth(lon + 180)} cy={tenth(90 - lat)} r={1.8} data-lat={lat} data-lon={lon}><title>{it.title}</title></circle>
            return it.href ? <a key={i} href={it.href} aria-label={it.title}>{dot}</a> : <g key={i}>{dot}</g>
          })}
        </svg>
      )}
      <figcaption className="portal-card-p">{`${placed.length} of ${items.length} have a point on the map, to about 10 km.`}</figcaption>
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
