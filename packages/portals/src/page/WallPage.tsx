/** @jsxRuntime automatic */
/** @jsxImportSource react */
import type { CSSProperties, ReactNode } from 'react'
import type { BoardModel, Standing, WallCard, WallModel } from '../model.ts'
import { LAND } from './land.ts'
import { FIND_KINDS, FIND_SUBJECTS, FROM_A_TEST, STANDINGS, isLook, variantsOf } from '../model.ts'
import { layTies } from './ties.ts'
import { PageHeading } from './PageHeading.tsx'
import { PortalTop } from './PortalTop.tsx'

const STEP: Record<Standing, string> = { idea: 'idea', built: 'built', 'in-first-use': 'in first use', open: 'open' }
const boardId = (i: number) => `board-${i + 1}`
/** A wall (spec 2026-11-27 §3; LD-2026-051): the portal's top, the hero from the file's copy, then its boards in the
 *  file's order, each a framed board that folds, with its heading and lead. Draws admitted items only. */
export function WallPage({ model }: { model: WallModel }) {
  const { copy, boards } = model
  const look = isLook(model.theme)
  // the one script a wall may load: only when there is something to turn (LD-2026-054 item 14)
  const at = boards.findIndex(b => b.shelves), shelvesAt = at < 0 ? undefined : boardId(at)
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
              {look && boards.length > 1 && <p className="wall-ways">{boards.slice(0, 3).map((b, i) => <a key={i} className={i === 0 ? 'wall-way wall-way-first' : 'wall-way'} href={`#${boardId(i)}`}>{b.way ?? b.heading}</a>)}</p>}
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
            <WallBoard key={boardId(i)} id={boardId(i)} no={String(i + 1).padStart(2, '0')} board={b} theme={model.theme} shelvesAt={shelvesAt} />
          ))}
          {model.leaveOff && <LeaveLine href={model.leaveOff} words={model.leaveOffWords} />}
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

/** Where a group asks to be left off: in the file's own words when it gives them, the link on the words it names. */
function LeaveLine({ href, words }: { href: string; words?: { text: string; link: string } }) {
  if (!words) return <p className="wall-leave">Is your group here and would rather not be? <a href={href}>Ask to be left off this page.</a></p>
  const at = words.text.indexOf(words.link)
  return <p className="wall-leave">{words.text.slice(0, at)}<a href={href}>{words.link}</a>{words.text.slice(at + words.link.length)}</p>
}

/** A board's own page: everything it reads, in one table, newest first; each row under every rule of the page it is part of. */
export function BoardPage({ title, part, back }: { title: string; part: { title: string; lead?: string; at: string; board: BoardModel; leaveOff?: string; leaveOffWords?: { text: string; link: string } }; back: string }) {
  const { board } = part, notes = board.items.every((_it, i) => board.cards?.[i])
  const rows = board.items.map((it, i) => { const c = board.cards?.[i]; return c ? { what: c.title, href: c.href, whose: c.library, subject: c.subject, kind: c.kind, date: it.date, says: board.says ? board.says[i] : c.review } : { what: 'posted an update', href: it.href, whose: it.title, subject: undefined, kind: 'update', date: it.date, says: undefined } })
    .sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''))
  return (
    <div className="portal-page">
      <a className="skip" href="#portal-main">Skip to the table</a>
      <div className="portal"><main id="portal-main">
        <p className="wall-back"><a href={back}>{`← ${title}`}</a></p>
        <h1 className="portal-h1">{part.title}</h1>
        {part.lead && <p className="portal-desc">{part.lead}</p>}
        {board.caveats && <p className="wall-shelf-n">{board.caveats}</p>}
        <p className="wall-shelf-n">{notes ? counted(rows.length, 'note') : counted(rows.length, 'line')}</p>
        <div className="wall-table-f" tabIndex={0} role="region" aria-label={`${part.title}, the whole table`}>
          <table className="wall-table"><thead><tr>{['What', 'Whose', 'Subject', 'Kind', 'When', 'It says'].map(h => <th scope="col" key={h}>{h}</th>)}</tr></thead>
            <tbody>{rows.map((r, i) => <tr key={i}><td>{r.href ? <a href={r.href}>{r.what}</a> : r.what}</td><td>{r.whose}</td><td>{r.subject}</td><td>{r.kind}</td><td>{r.date && shortDay(r.date)}</td><td>{r.says}</td></tr>)}</tbody></table>
        </div>
        {part.leaveOff && <LeaveLine href={part.leaveOff} words={part.leaveOffWords} />}
      </main></div>
    </div>
  )
}

/** The headline, its accented words set apart. */
function Headline({ text, accent }: { text: string; accent?: string | undefined }) {
  const at = accent ? text.indexOf(accent) : -1
  return at < 0 ? <>{text}</> : <>{text.slice(0, at)}<em>{accent}</em>{text.slice(at + accent!.length)}</>
}

/** The kinds drawn one way only have no switch. */
const VARIANT_WORDS: Record<string, string> = { rows: 'Rows', cards: 'Cards', map: 'Map', globe: 'Globe', flat: 'Flat map', stream: 'Stream', ledger: 'Ledger', tiles: 'Tiles', grid: 'Grid', table: 'Table' }

const MON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
/** "27 Nov 2026" from a day. */
const shortDay = (d: string) => { const [y, m, n] = d.split('-').map(Number); return `${n} ${MON[(m ?? 1) - 1]!.slice(0, 3)} ${y}` }
/** The first letters of a name's first two words: drawn where a picture would be, and never read out. */
export const initials = (name: string): string => { const w = (name.normalize('NFC').match(/[\p{L}\p{N}][\p{L}\p{M}\p{N}'’&.-]*/gu) ?? []).slice(0, 2).map(x => [...x][0]!.toUpperCase()); return w.length ? w.join('') : '·' }
const byMonth = (items: BoardModel['items']) => { const m = new Map<string, BoardModel['items']>(); for (const it of items) { const k = it.date?.slice(0, 7) ?? ''; m.set(k, [...(m.get(k) ?? []), it]) } return [...m] }
const monthHead = (k: string, n?: number) => `${k ? `${MON[Number(k.slice(5)) - 1]} ${k.slice(0, 4)}` : 'No date'}${n === undefined ? '' : ` · ${n}`}`
const Av = ({ name }: { name: string }) => <span className="wall-av" aria-hidden="true">{initials(name)}</span>

type Item = BoardModel['items'][number]
const SHOWN = 8
/** A commons' record: the library a note was read from, how, and when it was read. Nobody posted it here. */
function ReadStream({ items, ledger, shelvesAt, of }: { items: BoardModel['items']; ledger: boolean; shelvesAt?: string | undefined; of?: OpenOf | undefined }) {
  const mark = (it: Item) => it.meta && <span className="wall-mark">{` · ${it.meta}`}</span>
  if (ledger) return <div className="wall-ledger">{byMonth(items).map(([k, its]) => (
    <section key={k}><h3 className="wall-month">{monthHead(k, its.length)}</h3>
      <ul className="wall-lrows">{its.map((it, i) => <li className="wall-lrow" key={i}><span className="wall-lday">{it.date ? shortDay(it.date).replace(/ \d{4}$/, '') : ''}</span><b className="wall-lwho">{it.title}</b><span className="wall-lread">{it.href ? <a href={it.href}>{it.text}</a> : <span>{it.text}</span>}{it.test && <span className="wall-mark">{` · ${it.caption}`}</span>}{mark(it)}<Open it={it} of={of} /></span></li>)}</ul></section>
  ))}</div>
  const post = (it: Item, i: number) => (
    <article className="wall-post" key={i}><Av name={it.title ?? ''} /><div>
      <p className="wall-prov"><b>{it.title}</b> <span className="wall-via">{it.caption}</span>{it.shelf && <span>{' in '}{shelvesAt ? <a href={`#${shelvesAt}`}>{it.shelf}</a> : it.shelf}</span>}{it.date && <time dateTime={it.date}>{` · read ${shortDay(it.date)}`}</time>}</p>
      <h3 className="wall-post-h">{it.text}{mark(it)}</h3>
      {it.href && <a href={it.href} aria-label={`Open the note: ${it.text}`}>Open the note ↗</a>}<Open it={it} of={of} />
    </div></article>
  )
  const rest = items.slice(SHOWN)
  return <div className="wall-stream">{items.slice(0, SHOWN).map(post)}{rest.length > 0 && <details className="wall-more"><summary>{`${rest.length} more`}</summary>{rest.map(post)}</details>}</div>
}

/** In a record of updates, what has words of its own is a note of a library: an update never has (LD-2026-055). */
const noteIn = (it: Item) => it.text !== undefined
const mixed = (b: BoardModel) => b.kind === 'record' && !b.items.some(i => i.dated === 'read') && b.items.some(noteIn) && !b.items.every(noteIn)
/** A note's library and what its record says of review, which the reading gives as one line. */
const libraryOf = (it: Item): [string, string | undefined] => { const [who, ...mark] = (it.meta ?? '').split(' · '); return [who ?? '', mark.length ? mark.join(' · ') : undefined] }
const aKind = (k: string) => `${/^[aeiou]/.test(k) ? 'an' : 'a'} ${k}`

/** In a record of two readings, each line carries the mark of its own, and says it to a reader who can't see the mark. */
const READ_FROM = { certified: <span className="sr-only">read from Certified</span>, index: <span className="sr-only">read from the network index</span> }
const readOf = (both: boolean, from: keyof typeof READ_FROM) => (both ? { 'data-read': from } : {})

/** What the groups posted: who, through what, when, and where to read it (LD-2026-055: never its title or its text), and
 *  among it, where the file asks for them, the notes their libraries hold. */
function Stream({ items, ledger, shelvesAt, of }: { items: BoardModel['items']; ledger: boolean; shelvesAt?: string | undefined; of?: OpenOf | undefined }) {
  if (items.some(i => i.dated === 'read')) return <ReadStream items={items} ledger={ledger} shelvesAt={shelvesAt} of={of} />
  const both = items.some(noteIn) && !items.every(noteIn)
  if (ledger) return <div className="wall-ledger">{byMonth(items).map(([k, its]) => (
    <section key={k}><h3 className="wall-month">{both ? <>{monthHead(k)}<span className="wall-month-n">{` · ${its.length}`}</span></> : monthHead(k, its.length)}</h3>
      <ul className="wall-lrows">{its.map((it, i) => {
        const day = <span className="wall-lday">{it.date ? shortDay(it.date).replace(/ \d{4}$/, '') : ''}</span>
        if (noteIn(it)) { const [who, mark] = libraryOf(it); return <li className="wall-lrow" data-of="note" {...readOf(both, 'index')} key={i}>{both && READ_FROM.index}{day}<b className="wall-lwho">{who}</b><span className="wall-lread">{it.href ? <a href={it.href}>{it.text}</a> : <span>{it.text}</span>}{mark && <span className="wall-mark">{` · ${mark}`}</span>}<Open it={it} of={of} /></span></li> }
        return <li className="wall-lrow" {...(both ? { 'data-of': 'update' } : {})} {...readOf(both, 'certified')} key={i}>{both && READ_FROM.certified}{day}<b className="wall-lwho">{it.title}</b>{it.href ? <a href={it.href}>posted an update ↗</a> : <span>posted an update</span>}</li>
      })}</ul></section>
  ))}</div>
  const lately = [...new Set(items.filter(i => !noteIn(i)).map(i => i.title ?? ''))]
  return <div className="wall-feed"><div className="wall-stream">{items.map((it, i) => {
    if (noteIn(it)) {
      const [who, mark] = libraryOf(it)
      return <article className="wall-post" data-of="note" {...readOf(both, 'index')} key={i}><Av name={who} /><div>{both && READ_FROM.index}
        <p className="wall-prov"><b>{who}</b> {!who.endsWith(FROM_A_TEST) && <span className="wall-via">via its library</span>}{it.title && ` added ${aKind(it.title)}`}{it.date && <time dateTime={it.date}>{` · dated ${shortDay(it.date)}`}</time>}</p>
        <h3 className="wall-post-h">{it.text}{mark && <span className="wall-mark">{` · ${mark}`}</span>}</h3>
        {it.href && <a href={it.href} aria-label={`Open the note: ${it.text}`}>Open the note ↗</a>}<Open it={it} of={of} />
      </div></article>
    }
    return <article className="wall-post" {...(both ? { 'data-of': 'update' } : {})} {...readOf(both, 'certified')} key={i}><Av name={it.title ?? ''} /><div>{both && READ_FROM.certified}
      <p className="wall-prov"><b>{it.title}</b> <span className="wall-via">via Certified</span> posted an update{it.date && <time dateTime={it.date}>{` · ${shortDay(it.date)}`}</time>}</p>
      {it.href && <a href={it.href}>Read it where the group published it ↗</a>}
    </div></article>
  })}</div>
    <aside className="wall-side">
      {lately.length > 0 && <><h3>Posting lately</h3><ul className="wall-faces">{lately.map(n => <li key={n} title={n}><Av name={n} /><span className="wall-face-n">{n}</span></li>)}</ul><p>Groups post updates on their work to their own accounts. This page reads them, newest first.</p></>}
      <h3>How a line reads</h3><p>Who, via the account or library it came through, what they did, and when. Where a record was read is not who confirmed it.</p>
    </aside></div>
}

/** A collection's notes as tiles in a row, or a grid of them: the title on its face, where it lives beneath. */
/** What opens a note's card: a button beside its title, in every drawing of it. */
type OpenOf = (it: Item) => string | undefined
const Open = ({ it, of }: { it: Item; of?: OpenOf | undefined }) => { const id = of?.(it); return id ? <> <button type="button" className="wall-open" popoverTarget={id} aria-label={`About this note: ${noteName(it)}`}>About it</button></> : null }
const noteName = (it: Item) => it.shelf ? (it.dated === 'read' && it.caption ? it.text : it.title) ?? '' : it.text ?? it.title ?? ''
/** A note's card (spec §11): facts about it, once in a page, opened without a script and closed with Esc or its own button. */
function Card({ id, card }: { id: string; card: WallCard }) {
  const line = (k: string, v: ReactNode) => v ? <div><dt>{k}</dt><dd>{v}</dd></div> : null
  return <aside className="wall-card" popover="auto" id={id} aria-label={card.title}>
    <h3>{card.title}</h3>
    <dl>{line('Library', card.library)}{line('Subject', card.subject)}{line('Kind', card.kind)}{line('How', [card.how, card.read && shortDay(card.read)].filter(Boolean).join(' · '))}{line('Review', [card.review, card.reviewed && shortDay(card.reviewed)].filter(Boolean).join(' · '))}{line('Caveat', card.caveat)}</dl>
    {card.href && <p><a href={card.href}>Open the note ↗</a></p>}
    {card.from && <p>{'made from '}<a href={card.from.href}>{card.from.host}</a></p>}
    <button type="button" className="wall-open" popoverTarget={id} popoverTargetAction="hide">Close</button>
  </aside>
}

/** The host a site note was read from, without its www: what a site's face shows above the title. */
const hostOf = (href?: string) => { try { return href ? new URL(href).hostname.replace(/^www\./, '') : undefined } catch { return undefined } }
/** A tile's face (wall6, the operator 7 Dec 2026): its kind in a word, or a site's address; a lineage's branching mark; the
 *  title. Nothing the note says is on it, and no quote (his rule of 2 Dec). A note of no kind keeps the plain face. */
function Face({ it }: { it: Item }) {
  const k = it.noteKind, host = k === 'site' ? hostOf(it.href) : undefined
  return <div className={k ? `wall-face wall-face-${k}` : 'wall-face'}>
    {k === 'site' ? host && <span className="wall-face-host">{host}</span> : k && <span className="wall-face-k">{k}</span>}
    {k === 'lineage' && <svg className="wall-face-mark" viewBox="0 0 36 36" aria-hidden="true"><path d="M6 30V18M6 18c0-6 6-8 12-8M18 10V4M18 10c6 0 12 2 12 8v12" fill="none" stroke="currentColor" strokeWidth="1.6" /><circle cx="6" cy="30" r="2.4" fill="currentColor" /><circle cx="30" cy="30" r="2.4" fill="currentColor" /><circle cx="18" cy="4" r="2.4" fill="currentColor" /></svg>}
    <span className="wall-face-t">{it.href ? <a className="wall-link" href={it.href}>{it.title}</a> : it.title}</span>
    {k === 'site' && <span className="wall-face-go" aria-hidden="true">↗</span>}
  </div>
}
function Tiles({ items, grid, of }: { items: BoardModel['items']; grid: boolean; of?: OpenOf | undefined }) {
  return <ul className={grid ? 'wall-tiles wall-tiles-grid' : 'wall-tiles'} {...(grid ? {} : { tabIndex: 0, 'aria-label': 'Notes, in a row that scrolls' })}>{items.map((it, i) => (
    <li className="wall-tile" key={i}><Face it={it} /><p className="wall-cap">{[it.library, it.test && 'via a test account'].filter(Boolean).join(' · ')}<span className="wall-cap-d">{[it.date && [it.dated, shortDay(it.date)].filter(Boolean).join(' '), it.meta].filter(Boolean).join(' · ')}</span></p><Open it={it} of={of} /></li>
  ))}</ul>
}

/** The fold's chevron (wall6): it sits under the board's number, in one element with it, and turns as the board folds. */
const CHEVRON = <svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 4.5 6 8l3.5-3.5" fill="none" stroke="currentColor" strokeWidth="1.5" /></svg>
/** Where a board reads from, in its head, so it shows while the board is folded (Luiz, 10 Dec 2026). */
const From = ({ from }: { from: NonNullable<BoardModel['from']> }) => <p className="wall-from" data-from={from.kind}>Read from <b>{from.words}</b>{from.at && <> · <time dateTime={from.at}>{shortDay(from.at.slice(0, 10))}</time></>}</p>

/** A board in its frame (spec §11.1; LD-2026-054): it folds (a `details`, so no script), and where its kind has more
 *  than one drawing a switch of radio inputs shows one pane at a time by CSS (`:has`). Each pane draws the same admitted
 *  items. Without `:has` every pane shows. */
function WallBoard({ id, no, board, theme, shelvesAt }: { id: string; no: string; board: BoardModel; theme: string; shelvesAt?: string | undefined }) {
  const look = isLook(theme), kinds = variantsOf(board.kind, theme)
  // each note's card is drawn once, after the drawings that lead to it
  const cardId = (i: number) => `${id}-note-${i + 1}`, at = new Map<Item, number>(board.items.map((it, i) => [it, i])), of: OpenOf | undefined = board.cards ? it => { const i = at.get(it); return i !== undefined && board.cards![i] ? cardId(i) : undefined } : undefined
  // in the form, the drawing a board opens with is the first in its switch
  const all = look ? [board.variant, ...kinds.filter(v => v !== board.variant)] : kinds
  const control = all.length > 1 && (
    <fieldset className="wall-variants">
      <legend className="portal-sec-no">{look ? 'Variant' : 'Draw as'}</legend>
      {all.map(v => <label key={v}><input type="radio" className={`wall-v-${v}`} name={`variant-${id}`} value={v} defaultChecked={v === board.variant} />{look && v === 'map' ? 'Graph' : VARIANT_WORDS[v] ?? v}</label>)}
    </fieldset>
  )
  return (
    <details className="wall-board" id={id} open>
      <summary className="wall-board-h">
        {look ? <span className="wall-fold" aria-hidden="true"><span className="portal-sec-no">{no}</span>{CHEVRON}</span> : <span className="portal-sec-no" aria-hidden="true">{no}</span>}
        <h2 className="portal-sec-t">{board.heading}</h2>
        {look && board.lead && <p className="wall-lead">{board.lead}</p>}
        {look && board.from && <From from={board.from} />}
      </summary>
      {(board.locked || board.waits) ? <div className="wall-board-b">
        {!look && board.lead && <p className="portal-lead">{board.lead}</p>}
        {look && board.kind === 'asks' && !board.locked && <Kinds />}
        {board.locked ? <Locked text={board.locked} /> : <Waiting waits={board.waits!} />}
      </div> : <div className="wall-board-b">
        {!look && board.lead && <p className="portal-lead">{board.lead}</p>}
        {board.caveats && <p className={look ? 'wall-shelf-n' : 'portal-lead'}>{board.caveats}</p>}
        {!look && control}
        {look && control && <div className="wall-tools">{control}</div>}
        {look && mixed(board) && <fieldset className="wall-filter"><legend>Show</legend>{FILTERS.map(([k, w]) => <label key={k}><input type="radio" className={`wall-f-${k}`} name={`show-${id}`} value={k} defaultChecked={k === 'all'} />{w}</label>)}</fieldset>}
        {all.map(v => <div key={v} className={`wall-pane wall-pane-${v}`} data-variant={v}><Board id={id} board={board} variant={v} look={look} shelvesAt={shelvesAt} of={of} /></div>)}
        {board.all && <p className="wall-all-p"><a className="wall-all" href={board.all.href}>{`All ${board.all.n.toLocaleString('en-GB')}, in one table`}</a></p>}
        {board.cards?.map((c, i) => c && <Card key={i} id={cardId(i)} card={c} />)}
      </div>}
    </details>
  )
}

/** The eight kinds of support a group can ask for or offer (wall6; the forms of capital): money is one of them. */
const KINDS_OF_SUPPORT = [['Li', 'Land and living things'], ['Ma', 'Tools and equipment'], ['In', 'Knowledge'], ['Ex', 'Skills and know-how'], ['So', 'Relationships'], ['Fi', 'Money'], ['Cu', 'Culture and story'], ['Sp', 'Care and spirit']] as const
const Kinds = () => <ul className="wall-kinds" aria-label="The eight kinds of support">{KINDS_OF_SUPPORT.map(([k, w]) => <li key={k}><b>{k}</b>{w}</li>)}</ul>

/** A board that has nothing to show yet (4 Dec 2026): what its file says it waits for, and the page to go to meanwhile. */
function Waiting({ waits }: { waits: NonNullable<BoardModel['waits']> }) {
  const words = waits.link ?? (waits.href ? new URL(waits.href).hostname : '')
  return <div className="wall-waits"><b>Waiting</b><p>{waits.text}</p>{waits.href && <a className="wall-link-out" href={waits.href}>{`${words} ↗`}</a>}</div>
}
/** A members' board on a public page: a lock and its file's sentence, nothing of what it holds. */
function Locked({ text }: { text: string }) {
  return <div className="wall-locked"><svg viewBox="0 0 28 28" aria-hidden="true"><rect x="6" y="12" width="16" height="12" rx="2" fill="none" stroke="currentColor" strokeWidth="1.6" /><path d="M9.5 12V9a4.5 4.5 0 0 1 9 0v3" fill="none" stroke="currentColor" strokeWidth="1.6" /></svg><p>{text}</p></div>
}

const FILTERS = [['all', 'All'], ['updates', 'Updates'], ['notes', 'Notes']] as const

/** A Collections board's table (spec 2026-11-29 §12, 4; C2): its notes, narrowed by subject and by kind with radio inputs and
 *  the stylesheet's `:has`, no script. Without `:has` every row shows. A radio for each of the first FIND_SUBJECTS subjects (in
 *  the board's order) and FIND_KINDS kinds (by name), where there are two or more; the browser's own find finds a word. */
function FindTable({ id, board, of }: { id: string; board: BoardModel; of?: OpenOf | undefined }) {
  const rows = board.find ?? []
  const subjects = [...new Set(rows.map(r => r.subject).filter((v): v is string => !!v))].slice(0, FIND_SUBJECTS)
  const kinds = [...new Set(rows.map(r => r.kind).filter((v): v is string => !!v))].sort((a, b) => a.localeCompare(b)).slice(0, FIND_KINDS)
  const radios = (legend: string, all: string, k: 's' | 'k', values: string[]) => values.length > 1 && (
    <fieldset className="wall-find-f"><legend>{legend}</legend>
      <label><input type="radio" name={`find-${k}-${id}`} value="all" defaultChecked />{all}</label>
      {values.map((v, i) => <label key={v}><input type="radio" className={`wall-fq-${k}${i}`} name={`find-${k}-${id}`} value={v} />{v}</label>)}
    </fieldset>
  )
  return (
    <div className="wall-find">
      {radios('Subject', 'All subjects', 's', subjects)}
      {radios('Kind', 'All kinds', 'k', kinds)}
      <div className="wall-table-f" tabIndex={0} role="region" aria-label={`${board.heading}, a table`}>
        <table className="wall-table"><thead><tr>{['Note', 'Kind', 'Subject', 'Library', 'When', 'It says'].map(h => <th scope="col" key={h}>{h}</th>)}</tr></thead>
          <tbody>{rows.map((r, i) => {
            const s = r.subject ? subjects.indexOf(r.subject) : -1, k = r.kind ? kinds.indexOf(r.kind) : -1, it = r.card !== undefined ? board.items[r.card] : undefined
            return <tr key={i} className={['wall-fr', s >= 0 ? `wall-fs-${s}` : '', k >= 0 ? `wall-fk-${k}` : ''].filter(Boolean).join(' ')}>
              <td>{r.href ? <a href={r.href}>{r.title}</a> : r.title}{it && <Open it={it} of={of} />}</td><td>{r.kind}</td><td>{r.subject}</td><td>{r.library}</td><td>{r.date && [r.dated, shortDay(r.date.slice(0, 10))].filter(Boolean).join(' ')}</td><td>{r.says}</td></tr>
          })}</tbody></table>
      </div>
    </div>
  )
}

/** The boards whose rows lead with the item's text, its title being the kind of thing it is (a note, a need, a licence).
 *  Every other row leads with the title, as its card does. */
const TEXT_FIRST = new Set<BoardModel['kind']>(['build', 'links', 'latest', 'notes', 'asks', 'needs', 'networks', 'libraries', 'calls', 'calendar', 'pools', 'cites', 'map'])

function Board({ id, board, variant, look, shelvesAt, of }: { id: string; board: BoardModel; variant: string; look: boolean; shelvesAt?: string | undefined; of?: OpenOf | undefined }) {
  const { kind, items } = board
  if (variant === 'table') return <FindTable id={id} board={board} of={of} />
  // each subject of a commons beside its own notes; a phone reads the subject first
  if (board.shelves) return <>{board.shelves.map(s => (
    <section className="wall-shelf" key={s.name}>
      <div className="wall-shelf-l"><h3>{s.name}</h3>{s.lead && <p className="wall-shelf-p">{s.lead}</p>}<p className="wall-shelf-n">{s.count}</p><ul className="wall-shelf-libs">{s.libraries.map(l => <li key={l.name}>{`${l.name} · ${l.notes}`}</li>)}</ul></div>
      <div className="wall-shelf-m"><Board id={id} board={{ ...board, shelves: undefined, items: items.filter(i => i.shelf === s.name) }} variant={variant} look={look} of={of} /></div>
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
  if (variant === 'stream' || variant === 'ledger') return <Stream items={items} ledger={variant === 'ledger'} shelvesAt={shelvesAt} of={of} />
  if (variant === 'tiles' || variant === 'grid') return <Tiles items={items} grid={variant === 'grid'} of={of} />
  if (look && kind === 'globe' && variant === 'cards') return <GroupCards items={items} />
  if (look && kind === 'map') return variant === 'map' ? <Ties id={id} items={items} /> : <TieRows items={items} />
  if (variant === 'map') return <MapBoard items={items} />
  if (variant === 'rows') {
    const textFirst = TEXT_FIRST.has(kind)
    const lead = (it: BoardModel['items'][number]) => (textFirst ? it.text ?? it.title : it.title ?? it.text)
    const rest = (it: BoardModel['items'][number]) => [it.text && it.title ? (textFirst ? it.title : it.text) : null, look && wasRead(it) ? hostOf(it.href!) : null, it.meta].filter(Boolean).join(' · ')
    return (
      <ul className="portal-ledger">
        {items.map((it, i) => (
          <li key={i} className="portal-row portal-row-w">
            <span className="portal-row-m">
              {it.href ? <a className="portal-row-t" href={it.href}>{lead(it)}</a> : <span className="portal-row-t">{lead(it)}</span>}
              {rest(it) ? <span className="portal-row-s">{rest(it)}</span> : null}
              <Open it={it} of={of} />
            </span>
            {it.date && <span className="portal-row-id">{[it.dated, look ? shortDay(it.date) : it.date].filter(Boolean).join(' ')}</span>}
          </li>
        ))}
      </ul>
    )
  }
  if (look && kind === 'runs') return <><Apps items={items} />{board.alongside?.length ? <><h3 className="wall-along">Works with the same accounts · not read by this page yet</h3><Apps items={board.alongside} along /></> : null}</>
  if (look && kind === 'joining') return <Apps items={items} marks={false} />
  if (board.alongside?.length) return <><Cards items={items} look={look} /><h3 className="wall-along">Works with the same accounts · not read by this page yet</h3><Cards items={board.alongside} look={look} /></>
  return <Cards items={items} look={look} />
}

/** A group whose own page was read, named in the portal's file. */
const wasRead = (it: Item) => it.dated === 'read' && it.href !== undefined && it.shelf === undefined
function Cards({ items, look }: { items: BoardModel['items']; look?: boolean }) {
  return (
    <ul className="portal-cards wall-cards">
      {items.map((it, i) => (
        look && wasRead(it) ? <li key={i} className="portal-card">
          <div className="wall-card-h"><Av name={it.title ?? ''} /><div><p className="portal-card-t"><a className="wall-link wall-link-out" href={it.href}>{it.title}</a></p><p className="wall-place">{`${hostOf(it.href!)} `}<span className="wall-nowrap">{`· read ${shortDay(it.date!)}`}</span></p></div></div>
          {it.text && <p className="portal-card-p">{it.text}</p>}
          {it.caption && <p className="portal-age">{it.caption}</p>}
          {it.begin && <p className="wall-begin-p"><a className="wall-begin" href={it.begin}>Begin from this</a></p>}
        </li> : <li key={i} className="portal-card">
          <p className="portal-card-t">{it.href ? <a className="wall-link" href={it.href}>{it.title}</a> : it.title}</p>
          {it.text && <p className="portal-card-p">{it.text}</p>}
          {it.caption && <p className="portal-card-p">{it.caption}</p>}
          {(it.meta || it.date) && <p className="portal-age">{[it.meta, it.date && [it.dated, look ? shortDay(it.date) : it.date].filter(Boolean).join(' ')].filter(Boolean).join(' · ')}</p>}
          {it.begin && <p className="wall-begin-p"><a className="wall-begin" href={it.begin}>Begin from this</a></p>}
        </li>
      ))}
    </ul>
  )
}

/** Which of the engine's own sources a tool on a runs board is, where it is one: its mark, as each board's source is marked. */
const sourceOf = (title = '') => /^org-os\b/i.test(title) ? 'files' : /\bindex\b/i.test(title) ? 'index' : /librar|\bkms\b/i.test(title) ? 'library' : /^certified\b/i.test(title) ? 'certified' : undefined
/** What it runs on (wall6): the tools as one joined grid, each a link where it has an address, its own line at its foot. */
/** A grid of boxes, one per item (wall6's What it runs on; Being in it too, 10 Dec 2026): its title, its line, its caption, ↗ where it leads out. */
function Apps({ items, along, marks = true }: { items: BoardModel['items']; along?: boolean; marks?: boolean }) {
  return <ul className="wall-apps">{items.map((it, i) => {
    const src = along || !marks ? undefined : sourceOf(it.title)
    const inner = <><h3 className="wall-app-t">{src && <i className="wall-src" data-src={src} aria-hidden="true" />}{it.title}</h3>{it.text && <p>{it.text}</p>}{it.caption && <span className="wall-app-n">{it.caption}</span>}{it.href && <span className="wall-app-go" aria-hidden="true">↗</span>}</>
    return <li key={i} className={along ? 'wall-app wall-app-along' : 'wall-app'}>{it.href ? <a className="wall-app-a" href={it.href}>{inner}</a> : <div className="wall-app-a">{inner}</div>}</li>
  })}</ul>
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
      {look && placed.length < items.length && <details className="wall-noplace"><summary>{`${items.length - placed.length} with no point on the map`}</summary><ul className="wall-faces">{items.filter(i => !i.at).map((it, i) => <li key={i}><Av name={it.title ?? ''} /><span className="wall-face-n">{it.href ? <a href={it.href}>{it.title}</a> : it.title}</span></li>)}</ul></details>}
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

const tiesOf = (items: BoardModel['items']) => ({ nodes: items.filter(i => i.caption === 'node').map(i => ({ name: i.title!, says: i.meta })), ties: items.filter(i => i.caption === 'edge').map(i => ({ a: i.title!, b: i.text!, both: i.meta === 'both published' })) })
const counted = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`
/** How the groups are tied, as a constellation (wall6 board 07; Luiz, 10 Dec 2026: "Yes, Constellation"), from the link records
 *  the groups publish and nothing else. A group's mark is larger the more it is tied, hollow where it is only named, ringed
 *  where it publishes notes. A tie is a curve: heavy in the accent where both name it, with a head toward the one named where
 *  one does. Hovering or focusing a group lights it, its ties and the groups at their other end, by CSS alone. On a phone the
 *  drawing gives way to the ledger. */
function Ties({ id, items }: { id: string; items: BoardModel['items'] }) {
  const { nodes, ties } = tiesOf(items), names = nodes.map(n => n.name), at = layTies(names, ties), both = ties.filter(t => t.both).length
  const deg = degreesOf(names, ties), key = new Map(names.map((n, i) => [n, `n${i + 1}`])), says = new Map(nodes.map(n => [n.name, n.says]))
  const named = (n: string) => says.get(n) === 'publishes nothing yet', r = (n: string) => named(n) ? 5 : tenth(Math.min(13, 6 + 2 * Math.sqrt(deg.get(n)!.out + deg.get(n)!.in)))
  const f = `${id}-ties-f`
  const lit = names.map(n => { const near = [...new Set(ties.flatMap(t => t.a === n ? [t.b] : t.b === n ? [t.a] : []))].sort((x, y) => names.indexOf(x) - names.indexOf(y)), k = key.get(n)!
    return `#${f}:has([data-n=${k}]:is(:hover, :focus-visible)) :is([data-a=${k}], [data-b=${k}], [data-n=${k}]${near.map(m => `, [data-n=${key.get(m)}]`).join('')}) { --wall-lit: 1; }` }).join('\n')
  const kinds = { notes: nodes.some(n => n.says === 'publishes notes'), named: nodes.some(n => named(n.name)), one: both < ties.length }
  return (
    <figure className="wall-ties">
      <style>{lit}</style>
      <div className="wall-ties-f" id={f} tabIndex={0} role="group" aria-label="The drawing, which scrolls sideways where it is wider than the page">
      <svg viewBox="0 0 1000 540" role="img" aria-labelledby={`${id}-ties`}>
        {names.filter(n => !named(n)).map(n => { const p = at.get(n)!; return <circle key={n} className="wall-tie-glow" cx={p.x} cy={p.y} r={tenth(r(n) * 2.6)} /> })}
        {ties.map((t, i) => {
          const a = at.get(t.a)!, b = at.get(t.b)!, mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, dx = b.x - a.x, dy = b.y - a.y, L = Math.hypot(dx, dy) || 1, k = 0.14 * L
          const c = { x: mx - dy / L * k, y: my + dx / L * k }, toward = (p: { x: number; y: number }, by: number) => { const d = Math.hypot(c.x - p.x, c.y - p.y) || 1; return { x: p.x + (c.x - p.x) / d * by, y: p.y + (c.y - p.y) / d * by } }
          const p0 = toward(a, r(t.a) + 3), p1 = toward(b, r(t.b) + 3)
          return <g key={i} className={t.both ? 'wall-tie wall-tie-both' : 'wall-tie'} data-a={key.get(t.a)} data-b={key.get(t.b)}><path d={`M${tenth(p0.x)} ${tenth(p0.y)} Q${tenth(c.x)} ${tenth(c.y)} ${tenth(p1.x)} ${tenth(p1.y)}`} />{!t.both && <Head p0={p0} c={c} p1={p1} />}</g>
        })}
        {names.map(n => { const p = at.get(n)!, s = says.get(n); return <g key={n} className={named(n) ? 'wall-tie-g wall-tie-named' : 'wall-tie-g'} data-n={key.get(n)} tabIndex={0} aria-label={[n, ...tieWords(deg.get(n)!), ...(s === 'publishes' ? [] : [s])].join(', ')}>
          {s === 'publishes notes' && <circle className="wall-tie-ring" cx={p.x} cy={p.y} r={tenth(r(n) + 5)} />}
          <circle className="wall-tie-node" cx={p.x} cy={p.y} r={r(n)} /><text className="wall-tie-name" x={p.label.x} y={p.label.y} textAnchor={p.label.anchor}>{n}</text>
        </g> })}
      </svg>
      </div>
      <Ledger names={names} ties={ties} deg={deg} says={says} />
      <figcaption>
        <p id={`${id}-ties`}>{`${counted(ties.length, 'tie')} between ${counted(nodes.length, 'group')}; ${both || 'none'} said by both sides${both ? '' : ' yet'}.`}</p>
        <ul className="wall-tie-key">
          <li><svg viewBox="0 0 26 14" aria-hidden="true"><circle className="wall-tie-node" cx="13" cy="7" r="5.5" /></svg>publishes on its own account (larger: more ties)</li>
          {kinds.named && <li><svg viewBox="0 0 26 14" aria-hidden="true"><g className="wall-tie-named"><circle className="wall-tie-node" cx="13" cy="7" r="4.5" /></g></svg>named by a group, publishes nothing yet</li>}
          {kinds.notes && <li><svg viewBox="0 0 26 14" aria-hidden="true"><circle className="wall-tie-node" cx="13" cy="7" r="3.5" /><circle className="wall-tie-ring" cx="13" cy="7" r="6.5" /></svg>publishes notes to the index</li>}
          {both > 0 && <li><svg viewBox="0 0 26 14" aria-hidden="true"><g className="wall-tie wall-tie-both"><path d="M1 7 H25" /></g></svg>named from both sides</li>}
          {kinds.one && <li><svg viewBox="0 0 26 14" aria-hidden="true"><g className="wall-tie"><path d="M1 7 H25" /><path className="wall-tie-head" d="M-4 -3.2 L3.5 0 L-4 3.2z" transform="translate(16 7)" /></g></svg>named from one side, toward the one named</li>}
        </ul>
      </figcaption>
    </figure>
  )
}
type Deg = { out: number; in: number; both: number }
const degreesOf = (names: readonly string[], ties: readonly { a: string; b: string; both: boolean }[]) => {
  const d = new Map<string, Deg>(names.map(n => [n, { out: 0, in: 0, both: 0 }]))
  for (const t of ties) { const a = d.get(t.a)!, b = d.get(t.b)!; if (t.both) { a.out++; a.in++; b.out++; b.in++; a.both++; b.both++ } else { a.out++; b.in++ } }
  return d
}
/** Whom a group names and who names it, in words. */
const tieWords = (v: Deg) => [v.out ? `names ${v.out}` : '', v.in ? `named by ${v.in}` : '', v.both ? `${v.both} both sides` : ''].filter(Boolean)
/** A small head along a tie named from one side, pointing toward the group named. */
function Head({ p0, c, p1, at = 0.6 }: { p0: { x: number; y: number }; c: { x: number; y: number }; p1: { x: number; y: number }; at?: number }) {
  const u = 1 - at, x = u * u * p0.x + 2 * u * at * c.x + at * at * p1.x, y = u * u * p0.y + 2 * u * at * c.y + at * at * p1.y
  const dx = 2 * u * (c.x - p0.x) + 2 * at * (p1.x - c.x), dy = 2 * u * (c.y - p0.y) + 2 * at * (p1.y - c.y)
  return <path className="wall-tie-head" d="M-4 -3.2 L3.5 0 L-4 3.2z" transform={`translate(${tenth(x)} ${tenth(y)}) rotate(${tenth(Math.atan2(dy, dx) * 180 / Math.PI)})`} />
}
/** The ties as a ledger (wall6), which reads at any width: a row for each group, most tied first, the ties as arcs in the
 *  margin. The page shows it on a phone in place of the drawing. */
function Ledger({ names, ties, deg, says }: { names: string[]; ties: { a: string; b: string; both: boolean }[]; deg: Map<string, Deg>; says: Map<string, string | undefined> }) {
  const RH = 46, G = 54, quiet = (n: string) => says.get(n) === 'publishes nothing yet', sum = (n: string) => deg.get(n)!.out + deg.get(n)!.in
  const order = [...names].sort((x, y) => Number(quiet(x)) - Number(quiet(y)) || sum(y) - sum(x) || x.localeCompare(y)), row = new Map(order.map((n, i) => [n, i])), y = (i: number) => i * RH + RH / 2
  return <div className="wall-tie-ledger" style={{ '--rh': `${RH}px`, '--g': `${G}px` } as CSSProperties}>
    <svg className="wall-tie-gutter" width={G + 2} height={order.length * RH} viewBox={`0 0 ${G + 2} ${order.length * RH}`} aria-hidden="true">{ties.map((t, i) => {
      const y0 = y(row.get(t.a)!), y1 = y(row.get(t.b)!), k = Math.min(G - 10, 12 + Math.abs(row.get(t.b)! - row.get(t.a)!) * 8)
      return <g key={i} className={t.both ? 'wall-tie wall-tie-both' : 'wall-tie'}><path d={`M${G} ${y0} C${G - k} ${y0} ${G - k} ${y1} ${G} ${y1}`} />{!t.both && <circle className="wall-tie-end" cx={G - 1} cy={y1} r="2.4" />}</g>
    })}</svg>
    <ol className="wall-tie-rows">{order.map(n => <li key={n} className={quiet(n) ? 'wall-tie-row wall-tie-named' : 'wall-tie-row'}><i className={says.get(n) === 'publishes notes' ? 'wall-tie-dot wall-tie-dot-notes' : 'wall-tie-dot'} aria-hidden="true" /><span className="wall-tie-ln">{n}</span> <span className="wall-tie-lw">{tieWords(deg.get(n)!).join(' · ') || 'no ties yet'}</span></li>)}</ol>
  </div>
}
function TieRows({ items }: { items: BoardModel['items'] }) {
  return <ul className="portal-ledger">{tiesOf(items).ties.map((t, i) => <li key={i} className="portal-row portal-row-w"><span className="portal-row-m"><span className="portal-row-t">{`${t.a} ${t.both ? 'and' : 'names'} ${t.b}`}</span><span className="portal-row-s">{t.both ? 'both sides say it' : 'one side says it'}</span></span></li>)}</ul>
}
