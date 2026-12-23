/** @jsxRuntime automatic */
/** @jsxImportSource react */
import type { CSSProperties, ReactNode } from 'react'
import type { BoardModel, Standing, WallCard, WallModel } from '../model.ts'
import { LAND } from './land.ts'
import { FIND_KINDS, FIND_SUBJECTS, STANDINGS, isLook, variantsOf } from '../model.ts'
import { datedIn, wordsOf, type Words } from '../words.ts'
import { WordsOf, said, useWords } from './words.tsx'
import { layTies } from './ties.ts'
import { PageHeading } from './PageHeading.tsx'
import { PortalTop } from './PortalTop.tsx'

const boardId = (i: number) => `board-${i + 1}`
/** A wall (spec 2026-11-27 §3; LD-2026-051): the portal's top, the hero from the file's copy, then its boards in the
 *  file's order, each a framed board that folds, with its heading and lead. Draws admitted items only. */
export function WallPage({ model, words }: { model: WallModel; /** The words it was built in, where they were handed in whole (wall.ts `words`). */ words?: Words }) {
  return <WordsOf.Provider value={words ?? wordsOf(model.lang)}><Wall model={model} /></WordsOf.Provider>
}
function Wall({ model }: { model: WallModel }) {
  const W = useWords()
  const { copy, boards } = model
  const look = isLook(model.theme)
  // the one script a wall may load: only when there is something to turn (LD-2026-054 item 14)
  const at = boards.findIndex(b => b.shelves), shelvesAt = at < 0 ? undefined : boardId(at)
  const globe = boards.some(b => b.kind === 'globe' && b.items.some(i => i.at))
  return (
    <div className="portal-page">
      <a className="skip" href="#portal-main">{W.skipPortal}</a>
      <div className="portal">
        <PortalTop org={{ name: copy.title, mark: null }} nav={boards.map((b, i) => ({ id: boardId(i), name: b.heading }))} members={null} />
        <main id="portal-main">
          {model.preview && <PreviewMark />}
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
              <span className="wall-read-l">{c.label}</span><span className="wall-read-n">{W.number(c.n)}</span><span className="wall-read-u">{c.unit}</span>
              {c.text && <p className="wall-read-t">{c.text}</p>}{c.when && <span className="wall-read-w">{c.when}</span>}
            </li>
          ))}</ul>}
          {globe && <svg className="wall-land-defs" width={0} height={0} aria-hidden="true"><defs><path id="wall-land" d={LAND} /></defs></svg>}
          {boards.map((b, i) => (
            <WallBoard key={boardId(i)} id={boardId(i)} no={String(i + 1).padStart(2, '0')} board={b} theme={model.theme} shelvesAt={shelvesAt} />
          ))}
          {model.namedFrom === 'ordinary' && <p className="wall-leave" data-named="ordinary">{W.namedOrdinary}</p>}
          {model.leaveOff && <LeaveLine href={model.leaveOff} words={model.leaveOffWords} />}
        </main>
        {model.foot && (
          <footer className="wall-foot">
            <div><h2>{W.foot.howH}</h2><p>{W.foot.howP}</p></div>
            <div><h2>{W.foot.readH}</h2><ul>{model.foot.read.map(r => <li key={r}>{r}</li>)}</ul></div>
            {model.foot.leftOut.length > 0 && <div><h2>{W.foot.leftH}</h2><ul>{model.foot.leftOut.map(r => <li key={r}>{r}</li>)}</ul></div>}
          </footer>
        )}
        {globe && <script src="assets/wall-globe.js" defer />}
      </div>
    </div>
  )
}

/** A preview's mark, first in its main on every page of a preview (0.3.1, item F); a public page never has one. */
function PreviewMark() {
  const W = useWords()
  return <div className="wall-waits wall-preview-mark" role="note"><b>{W.preview.mark}</b><p>{W.preview.note}</p></div>
}

/** Where a group asks to be left off: in the file's own words when it gives them, the link on the words it names. */
function LeaveLine({ href, words: own }: { href: string; words?: { text: string; link: string } }) {
  const W = useWords(), words = own ?? W.leaveOff
  const at = words.text.indexOf(words.link)
  return <p className="wall-leave">{words.text.slice(0, at)}<a href={href}>{words.link}</a>{words.text.slice(at + words.link.length)}</p>
}

/** A board's own page: everything it reads, in one table, newest first; each row under every rule of the page it is part of. */
export function BoardPage({ lang, words, ...props }: { lang?: string; words?: Words } & BoardProps) {
  return <WordsOf.Provider value={words ?? wordsOf(lang)}><Board1 {...props} /></WordsOf.Provider>
}
type BoardProps = { title: string; part: { title: string; lead?: string; at: string; board: BoardModel; leaveOff?: string; leaveOffWords?: { text: string; link: string }; preview?: true; namedFrom?: 'ordinary' }; back: string }
function Board1({ title, part, back }: BoardProps) {
  const W = useWords(), { board } = part, own = !board.cards && board.find?.length === board.items.length ? board.find : undefined, notes = own !== undefined || board.items.every((it, i) => board.cards?.[i] || noteIn(it))
  // a library's own notes (a subject's page, item J) are drawn as the library's table draws them, never as updates (Catalunya 14)
  // a note read from an account or the index leads with its title and its library, as the wall's own row draws it (0.4.1, the design pass's Board1 bug)
  const rows = board.items.map((it, i) => { const c = board.cards?.[i], r = own?.[i]; return r ? { what: r.title, href: r.href, whose: r.library, subject: r.subject, kind: r.kind, date: r.date, says: r.says } : c ? { what: c.title, href: c.href, whose: c.library, subject: c.subject, kind: c.kind, date: it.date, says: board.says ? board.says[i] : c.review } : noteIn(it) ? (([who, mark]) => ({ what: it.text, href: it.href, whose: who || it.title, subject: undefined, kind: undefined, date: it.date, says: mark }))(libraryOf(it)) : { what: W.postedAnUpdate, href: it.href, whose: it.title, subject: undefined, kind: 'update', date: it.date, says: undefined } })
    .sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''))
  // a library's own notes: a column no row of it fills (whose, when) is left out (Catalunya 21); every other page keeps all six
  const shown = W.boardHeads.map((_h, k) => !own || k === 0 || rows.some(r => !![r.what, r.whose, r.subject, r.kind, r.date, r.says][k]))
  return (
    <div className="portal-page">
      <a className="skip" href="#portal-main">{W.skipTable}</a>
      <div className="portal"><main id="portal-main">
        {part.preview && <PreviewMark />}
        <p className="wall-back"><a href={back}>{W.back(title)}</a></p>
        <h1 className="portal-h1">{part.title}</h1>
        {part.lead && <p className="portal-desc">{part.lead}</p>}
        {board.caveats && <p className="wall-shelf-n">{board.caveats}</p>}
        {board.partial && <p className="wall-shelf-n">{board.partial}</p>}
        <p className="wall-shelf-n">{notes ? W.notesCount(rows.length) : W.linesCount(rows.length)}</p>
        <div className="wall-table-f" tabIndex={0} role="region" aria-label={W.wholeTable(part.title)}>
          <table className="wall-table"><thead><tr>{W.boardHeads.map((h, k) => shown[k] && <th scope="col" key={h}>{h}</th>)}</tr></thead>
            <tbody>{rows.map((r, i) => <tr key={i}>{[<td key={0}>{r.href ? <a href={r.href}>{r.what}</a> : r.what}</td>, <td key={1}>{r.whose}</td>, <td key={2}>{r.subject}</td>, <td key={3}>{r.kind}</td>, <td key={4}>{r.date && W.day(r.date)}</td>, <td key={5}>{r.says}</td>].filter((_c, k) => shown[k])}</tr>)}</tbody></table>
        </div>
        {part.namedFrom === 'ordinary' && <p className="wall-leave" data-named="ordinary">{W.namedOrdinary}</p>}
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

/** The first letters of a name's first two words: drawn where a picture would be, and never read out. */
export const initials = (name: string): string => { const w = (name.normalize('NFC').match(/[\p{L}\p{N}][\p{L}\p{M}\p{N}'’&.-]*/gu) ?? []).slice(0, 2).map(x => [...x][0]!.toUpperCase()); return w.length ? w.join('') : '·' }
const byMonth = (items: BoardModel['items']) => { const m = new Map<string, BoardModel['items']>(); for (const it of items) { const k = it.date?.slice(0, 7) ?? ''; m.set(k, [...(m.get(k) ?? []), it]) } return [...m] }
const monthHead = (W: Words, k: string, n?: number) => `${W.month(k)}${n === undefined ? '' : ` · ${n}`}`
const Av = ({ name }: { name: string }) => <span className="wall-av" aria-hidden="true">{initials(name)}</span>

type Item = BoardModel['items'][number]
const SHOWN = 8
/** A commons' record: the library a note was read from, how, and when it was read. Nobody posted it here. */
function ReadStream({ items, ledger, shelvesAt, of }: { items: BoardModel['items']; ledger: boolean; shelvesAt?: string | undefined; of?: OpenOf | undefined }) {
  const W = useWords()
  const mark = (it: Item) => it.meta && <span className="wall-mark">{` · ${it.meta}`}</span>
  if (ledger) return <div className="wall-ledger">{byMonth(items).map(([k, its]) => (
    <section key={k}><h3 className="wall-month">{monthHead(W, k, its.length)}</h3>
      <ul className="wall-lrows">{its.map((it, i) => <li className="wall-lrow" key={i}><span className="wall-lday">{it.date ? W.dayNoYear(it.date) : ''}</span><b className="wall-lwho">{it.title}</b><span className="wall-lread">{it.href ? <a href={it.href}>{it.text}</a> : <span>{it.text}</span>}{it.test && <span className="wall-mark">{` · ${it.caption}`}</span>}{mark(it)}<Open it={it} of={of} /></span></li>)}</ul></section>
  ))}</div>
  const post = (it: Item, i: number) => (
    <article className="wall-post" key={i}><Av name={it.title ?? ''} /><div>
      <p className="wall-prov"><b>{it.title}</b> <span className="wall-via">{it.caption}</span>{it.shelf && <span>{said(W.inShelf(shelvesAt ? <a href={`#${shelvesAt}`}>{it.shelf}</a> : it.shelf))}</span>}{it.date && <time dateTime={it.date}>{` · ${W.readOn(W.day(it.date))}`}</time>}</p>
      <h3 className="wall-post-h">{it.text}{mark(it)}</h3>
      {it.href && <a href={it.href} aria-label={W.openNoteLabel(it.text)}>{`${W.openNote} ↗`}</a>}<Open it={it} of={of} />
    </div></article>
  )
  const rest = items.slice(SHOWN)
  return <div className="wall-stream">{items.slice(0, SHOWN).map(post)}{rest.length > 0 && <details className="wall-more"><summary>{W.more(rest.length)}</summary>{rest.map(post)}</details>}</div>
}

/** In a record of updates, what has words of its own is a note of a library: an update never has (LD-2026-055). */
const noteIn = (it: Item) => it.text !== undefined
const mixed = (b: BoardModel) => b.kind === 'record' && !b.items.some(i => i.dated === 'read') && b.items.some(noteIn) && !b.items.every(noteIn)
/** A note's library and what its record says of review, which the reading gives as one line. */
const libraryOf = (it: Item): [string, string | undefined] => { const [who, ...mark] = (it.meta ?? '').split(' · '); return [who ?? '', mark.length ? mark.join(' · ') : undefined] }

/** In a record of two readings, each line carries the mark of its own, and says it to a reader who can't see the mark. */
const ReadFrom = ({ from }: { from: 'certified' | 'index' }) => <span className="sr-only">{useWords().readFrom[from]}</span>
const readOf = (both: boolean, from: 'certified' | 'index') => (both ? { 'data-read': from } : {})

/** What the groups posted: who, through what, when, and where to read it (LD-2026-055: never its title or its text), and
 *  among it, where the file asks for them, the notes their libraries hold. */
function Stream({ items, ledger, shelvesAt, of }: { items: BoardModel['items']; ledger: boolean; shelvesAt?: string | undefined; of?: OpenOf | undefined }) {
  const W = useWords()
  if (items.some(i => i.dated === 'read')) return <ReadStream items={items} ledger={ledger} shelvesAt={shelvesAt} of={of} />
  const both = items.some(noteIn) && !items.every(noteIn)
  if (ledger) return <div className="wall-ledger">{byMonth(items).map(([k, its]) => (
    <section key={k}><h3 className="wall-month">{both ? <>{monthHead(W, k)}<span className="wall-month-n">{` · ${its.length}`}</span></> : monthHead(W, k, its.length)}</h3>
      <ul className="wall-lrows">{its.map((it, i) => {
        const day = <span className="wall-lday">{it.date ? W.dayNoYear(it.date) : ''}</span>
        if (noteIn(it)) { const [who, mark] = libraryOf(it); return <li className="wall-lrow" data-of="note" {...readOf(both, 'index')} key={i}>{both && <ReadFrom from="index" />}{day}<b className="wall-lwho">{who}</b><span className="wall-lread">{it.href ? <a href={it.href}>{it.text}</a> : <span>{it.text}</span>}{mark && <span className="wall-mark">{` · ${mark}`}</span>}<Open it={it} of={of} /></span></li> }
        return <li className="wall-lrow" {...(both ? { 'data-of': 'update' } : {})} {...readOf(both, 'certified')} key={i}>{both && <ReadFrom from="certified" />}{day}<b className="wall-lwho">{it.title}</b>{it.href ? <a href={it.href}>{`${W.postedAnUpdate} ↗`}</a> : <span>{W.postedAnUpdate}</span>}</li>
      })}</ul></section>
  ))}</div>
  const lately = [...new Set(items.filter(i => !noteIn(i)).map(i => i.title ?? ''))]
  return <div className="wall-feed"><div className="wall-stream">{items.map((it, i) => {
    if (noteIn(it)) {
      const [who, mark] = libraryOf(it)
      return <article className="wall-post" data-of="note" {...readOf(both, 'index')} key={i}><Av name={who} /><div>{both && <ReadFrom from="index" />}
        <p className="wall-prov">{said(W.noteBy(<b>{who}</b>, !who.endsWith(W.fromATest) && <span className="wall-via">{W.viaLibrary}</span>, it.title, it.date && <time dateTime={it.date}>{` · ${W.datedOn(W.day(it.date))}`}</time>))}</p>
        <h3 className="wall-post-h">{it.text}{mark && <span className="wall-mark">{` · ${mark}`}</span>}</h3>
        {it.href && <a href={it.href} aria-label={W.openNoteLabel(it.text)}>{`${W.openNote} ↗`}</a>}<Open it={it} of={of} />
      </div></article>
    }
    return <article className="wall-post" {...(both ? { 'data-of': 'update' } : {})} {...readOf(both, 'certified')} key={i}><Av name={it.title ?? ''} /><div>{both && <ReadFrom from="certified" />}
      <p className="wall-prov">{said(W.updateBy(<b>{it.title}</b>, <span className="wall-via">{W.viaCertified}</span>, it.date && <time dateTime={it.date}>{` · ${W.day(it.date)}`}</time>))}</p>
      {it.href && <a href={it.href}>{`${W.readItWhere} ↗`}</a>}
    </div></article>
  })}</div>
    <aside className="wall-side">
      {lately.length > 0 && <><h3>{W.postingLately}</h3><ul className="wall-faces">{lately.map(n => <li key={n} title={n}><Av name={n} /><span className="wall-face-n">{n}</span></li>)}</ul><p>{W.postingP}</p></>}
      <h3>{W.howLineH}</h3><p>{W.howLineP}</p>
    </aside></div>
}

/** A collection's notes as tiles in a row, or a grid of them: the title on its face, where it lives beneath. */
/** What opens a note's card: a button beside its title, in every drawing of it. */
type OpenOf = (it: Item) => string | undefined
const Open = ({ it, of }: { it: Item; of?: OpenOf | undefined }) => { const W = useWords(), id = of?.(it); return id ? <> <button type="button" className="wall-open" popoverTarget={id} aria-label={W.aboutNote(noteName(it))}>{W.aboutIt}</button></> : null }
const noteName = (it: Item) => it.shelf ? (it.dated === 'read' && it.caption ? it.text : it.title) ?? '' : it.text ?? it.title ?? ''
/** A note's card (spec §11): facts about it, once in a page, opened without a script and closed with Esc or its own button. */
function Card({ id, card }: { id: string; card: WallCard }) {
  const W = useWords(), line = (k: string, v: ReactNode) => v ? <div><dt>{k}</dt><dd>{v}</dd></div> : null
  return <aside className="wall-card" popover="auto" id={id} aria-label={card.title}>
    <h3>{card.title}</h3>
    <dl>{line(W.card.library, card.library)}{line(W.card.subject, card.subject)}{line(W.card.kind, card.kind)}{line(W.card.how, [card.how, card.read && W.day(card.read)].filter(Boolean).join(' · '))}{line(W.card.review, [card.review, card.reviewed && W.day(card.reviewed)].filter(Boolean).join(' · '))}{line(W.card.caveat, card.caveat)}</dl>
    {card.href && <p><a href={card.href}>{`${W.openNote} ↗`}</a></p>}
    {card.from && <p>{said(W.madeFrom(<a href={card.from.href}>{card.from.host}</a>))}</p>}
    <button type="button" className="wall-open" popoverTarget={id} popoverTargetAction="hide">{W.close}</button>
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
  const W = useWords()
  return <ul className={grid ? 'wall-tiles wall-tiles-grid' : 'wall-tiles'} {...(grid ? {} : { tabIndex: 0, 'aria-label': W.rowScrolls })}>{items.map((it, i) => (
    <li className="wall-tile" key={i}><Face it={it} /><p className="wall-cap">{[it.library, it.test && W.viaTestAccount].filter(Boolean).join(' · ')}<span className="wall-cap-d">{[it.date && W.when(it.dated && datedIn(W, it.dated), W.day(it.date)), it.meta].filter(Boolean).join(' · ')}</span></p><Open it={it} of={of} /></li>
  ))}</ul>
}

/** The fold's chevron (wall6): it sits under the board's number, in one element with it, and turns as the board folds. */
const CHEVRON = <svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 4.5 6 8l3.5-3.5" fill="none" stroke="currentColor" strokeWidth="1.5" /></svg>
/** Where a board reads from, in its head, so it shows while the board is folded (Luiz, 10 Dec 2026). */
const From = ({ from }: { from: NonNullable<BoardModel['from']> }) => { const W = useWords(); return <p className="wall-from" data-from={from.kind}>{said(W.readFromLine(<b>{from.words}</b>, from.at && <> · <time dateTime={from.at}>{W.day(from.at.slice(0, 10))}</time></>))}</p> }

/** A board in its frame (spec §11.1; LD-2026-054): it folds (a `details`, so no script), and where its kind has more
 *  than one drawing a switch of radio inputs shows one pane at a time by CSS (`:has`). Each pane draws the same admitted
 *  items. Without `:has` every pane shows. */
function WallBoard({ id, no, board, theme, shelvesAt }: { id: string; no: string; board: BoardModel; theme: string; shelvesAt?: string | undefined }) {
  const W = useWords(), look = isLook(theme), kinds = board.variants ?? variantsOf(board.kind, theme)
  // each note's card is drawn once, after the drawings that lead to it
  const cardId = (i: number) => `${id}-note-${i + 1}`, at = new Map<Item, number>(board.items.map((it, i) => [it, i])), of: OpenOf | undefined = board.cards ? it => { const i = at.get(it); return i !== undefined && board.cards![i] ? cardId(i) : undefined } : undefined
  // in the form, the drawing a board opens with is the first in its switch
  const all = look ? [board.variant, ...kinds.filter(v => v !== board.variant)] : kinds
  const control = all.length > 1 && (
    <fieldset className="wall-variants">
      <legend className="portal-sec-no">{look ? W.variant : W.drawAs}</legend>
      {all.map(v => <label key={v}><input type="radio" className={`wall-v-${v}`} name={`variant-${id}`} value={v} defaultChecked={v === board.variant} />{look && v === 'map' ? W.graph : W.variants[v] ?? v}</label>)}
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
        {board.partial && <p className={look ? 'wall-shelf-n' : 'portal-lead'}>{board.partial}</p>}
        {!look && control}
        {look && control && <div className="wall-tools">{control}</div>}
        {look && mixed(board) && <fieldset className="wall-filter"><legend>{W.show}</legend>{FILTERS.map(k => <label key={k}><input type="radio" className={`wall-f-${k}`} name={`show-${id}`} value={k} defaultChecked={k === 'all'} />{W.filters[k]}</label>)}</fieldset>}
        {all.map(v => <div key={v} className={`wall-pane wall-pane-${v}`} data-variant={v}><Board id={id} board={board} variant={v} look={look} shelvesAt={shelvesAt} of={of} /></div>)}
        {board.all && <p className="wall-all-p"><a className="wall-all" href={board.all.href}>{W.allInTable(board.all.n)}</a></p>}
        {board.cards?.map((c, i) => c && <Card key={i} id={cardId(i)} card={c} />)}
      </div>}
    </details>
  )
}

/** The eight kinds of support a group can ask for or offer (wall6; the forms of capital): money is one of them. */
const Kinds = () => { const W = useWords(); return <ul className="wall-kinds" aria-label={W.kindsLabel}>{W.kindsOfSupport.map(([k, w]) => <li key={k}><b>{k}</b>{w}</li>)}</ul> }

/** A board that has nothing to show yet (4 Dec 2026): what its file says it waits for, and the page to go to meanwhile. */
function Waiting({ waits }: { waits: NonNullable<BoardModel['waits']> }) {
  const W = useWords(), words = waits.link ?? (waits.href ? new URL(waits.href).hostname : '')
  return <div className="wall-waits"><b>{W.waiting}</b><p>{waits.text}</p>{waits.href && <a className="wall-link-out" href={waits.href}>{`${words} ↗`}</a>}</div>
}
/** A members' board on a public page: a lock and its file's sentence, nothing of what it holds. */
function Locked({ text }: { text: string }) {
  return <div className="wall-locked"><svg viewBox="0 0 28 28" aria-hidden="true"><rect x="6" y="12" width="16" height="12" rx="2" fill="none" stroke="currentColor" strokeWidth="1.6" /><path d="M9.5 12V9a4.5 4.5 0 0 1 9 0v3" fill="none" stroke="currentColor" strokeWidth="1.6" /></svg><p>{text}</p></div>
}

const FILTERS = ['all', 'updates', 'notes'] as const

/** A Collections board's table (spec 2026-11-29 §12, 4; C2): its notes, narrowed by subject and by kind with radio inputs and
 *  the stylesheet's `:has`, no script. Without `:has` every row shows. A radio for each of the first FIND_SUBJECTS subjects (in
 *  the board's order) and FIND_KINDS kinds (by name), where there are two or more; the browser's own find finds a word. */
function FindTable({ id, board, of }: { id: string; board: BoardModel; of?: OpenOf | undefined }) {
  const W = useWords(), rows = board.find ?? []
  const subjectsOf = (r: (typeof rows)[number]) => r.subjects ?? (r.subject ? [r.subject] : []), subjects = [...new Set(rows.flatMap(subjectsOf))].slice(0, FIND_SUBJECTS)
  const kinds = [...new Set(rows.map(r => r.kind).filter((v): v is string => !!v))].sort((a, b) => a.localeCompare(b)).slice(0, FIND_KINDS)
  const radios = (legend: string, all: string, k: 's' | 'k', values: string[]) => values.length > 1 && (
    <fieldset className="wall-find-f"><legend>{legend}</legend>
      <label><input type="radio" name={`find-${k}-${id}`} value="all" defaultChecked />{all}</label>
      {values.map((v, i) => <label key={v}><input type="radio" className={`wall-fq-${k}${i}`} name={`find-${k}-${id}`} value={v} />{v}</label>)}
    </fieldset>
  )
  return (
    <div className="wall-find">
      {radios(W.find.subject, W.find.allSubjects, 's', subjects)}
      {radios(W.find.kind, W.find.allKinds, 'k', kinds)}
      <div className="wall-table-f" tabIndex={0} role="region" aria-label={W.find.label(board.heading)}>
        <table className="wall-table"><thead><tr>{W.find.heads.map(h => <th scope="col" key={h}>{h}</th>)}</tr></thead>
          <tbody>{rows.map((r, i) => {
            const s = subjectsOf(r).map(x => subjects.indexOf(x)).filter(x => x >= 0), k = r.kind ? kinds.indexOf(r.kind) : -1, it = r.card !== undefined ? board.items[r.card] : undefined
            return <tr key={i} className={['wall-fr', ...s.map(x => `wall-fs-${x}`), k >= 0 ? `wall-fk-${k}` : ''].filter(Boolean).join(' ')}>
              <td>{r.href ? <a href={r.href}>{r.title}</a> : r.title}{it && <Open it={it} of={of} />}</td><td>{r.kind}</td><td>{r.subject}</td><td>{r.library}</td><td>{r.date && W.when(r.dated && datedIn(W, r.dated), W.day(r.date.slice(0, 10)))}</td><td>{r.says}</td></tr>
          })}</tbody></table>
      </div>
    </div>
  )
}

/** The boards whose rows lead with the item's text, its title being the kind of thing it is (a note, a need, a licence).
 *  Every other row leads with the title, as its card does, and so does an item the portal file wrote (its title is the
 *  group's own, 0.4.1). */
const TEXT_FIRST = new Set<BoardModel['kind']>(['build', 'links', 'latest', 'notes', 'asks', 'needs', 'networks', 'libraries', 'calls', 'calendar', 'pools', 'cites', 'map'])

function Board({ id, board, variant, look, shelvesAt, of }: { id: string; board: BoardModel; variant: string; look: boolean; shelvesAt?: string | undefined; of?: OpenOf | undefined }) {
  const W = useWords(), { kind, items } = board
  if (variant === 'table') return <FindTable id={id} board={board} of={of} />
  // a library's own subjects as tiles, each opening its own page (item J): its name, and how many notes
  if (board.shelves && board.subjectTiles) return <ul className="wall-tiles wall-tiles-grid">{board.shelves.map(s => (
    <li className="wall-tile" key={s.name}><div className="wall-face wall-face-subject"><span className="wall-face-k">{W.card.subject}</span><span className="wall-face-t">{s.href ? <a className="wall-link" href={s.href}>{s.name}</a> : s.name}</span>
      {/* its own first notes, at most the board's limit (Catalunya 15, 20); the tile grows to hold them, nothing cut (19) */}
      <ul className="wall-shelf-libs">{(s.first ?? []).map(k => items[k]).filter(i => i !== undefined).map((i, k) => <li key={k}>{i.title}</li>)}</ul></div><p className="wall-cap">{s.count}</p></li>
  ))}</ul>
  // each subject of a commons beside its own notes; a phone reads the subject first
  if (board.shelves) return <>{board.shelves.map(s => (
    <section className="wall-shelf" key={s.name}>
      <div className="wall-shelf-l"><h3>{s.name}</h3>{s.lead && <p className="wall-shelf-p">{s.lead}</p>}<p className="wall-shelf-n">{s.count}</p><ul className="wall-shelf-libs">{s.libraries.map(l => <li key={l.name}>{`${l.name} · ${l.notes}`}</li>)}</ul></div>
      <div className="wall-shelf-m"><Board id={id} board={{ ...board, shelves: undefined, items: items.filter(i => i.shelf === s.name || i.subjects?.includes(s.name)) }} variant={variant} look={look} of={of} /></div>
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
          <ol className="wall-scale" aria-label={W.standing}>
            {STANDINGS.map(s => <li key={s} {...(s === board.standing!.word ? { 'aria-current': 'step' as const } : {})}>{W.steps[s]}</li>)}
          </ol>
        )}
        {items.length > 0 && <Cards items={items} />}
        {(board.today?.length || board.next?.length) ? (
          <div className="portal-cards">
            {board.today?.length ? <div className="portal-card"><p className="portal-card-t">{W.today}</p><ul className="wall-points">{board.today.map(t => <li key={t}>{t}</li>)}</ul></div> : null}
            {board.next?.length ? <div className="portal-card"><p className="portal-card-t">{W.next}</p><ul className="wall-points">{board.next.map(t => <li key={t}>{t}</li>)}</ul></div> : null}
          </div>
        ) : null}
      </>
    )
  }
  if (kind === 'news') return <NewsCards items={items} look={look} />
  if (kind === 'photos') return <GalleryCards items={items} look={look} />
  if (variant === 'globe' || variant === 'flat') return <PlaceMap items={items} turns={variant === 'globe'} look={look} />
  if (variant === 'stream' || variant === 'ledger') return <Stream items={items} ledger={variant === 'ledger'} shelvesAt={shelvesAt} of={of} />
  if (variant === 'tiles' || variant === 'grid') return <Tiles items={items} grid={variant === 'grid'} of={of} />
  if (look && kind === 'globe' && variant === 'cards') return <GroupCards items={items} />
  if (look && kind === 'map') return variant === 'map' ? <Ties id={id} items={items} /> : <TieRows items={items} />
  if (variant === 'map') return <MapBoard items={items} />
  if (variant === 'rows') {
    const textFirst = (it: BoardModel['items'][number]) => TEXT_FIRST.has(kind) && it.written !== true
    const lead = (it: BoardModel['items'][number]) => (textFirst(it) ? it.text ?? it.title : it.title ?? it.text)
    const rest = (it: BoardModel['items'][number]) => [it.text && it.title ? (textFirst(it) ? it.title : it.text) : null, look && wasRead(it) ? hostOf(it.href!) : null, it.meta].filter(Boolean).join(' · ')
    return (
      <ul className="portal-ledger">
        {items.map((it, i) => (
          <li key={i} className="portal-row portal-row-w">
            <span className="portal-row-m">
              {it.href ? <a className="portal-row-t" href={it.href}>{lead(it)}</a> : <span className="portal-row-t">{lead(it)}</span>}
              {rest(it) ? <span className="portal-row-s">{rest(it)}</span> : null}
              <Open it={it} of={of} />
            </span>
            {it.date && <span className="portal-row-id">{W.when(it.dated && datedIn(W, it.dated), look ? W.day(it.date) : it.date)}</span>}
          </li>
        ))}
      </ul>
    )
  }
  if (look && kind === 'runs') return <><Apps items={items} />{board.alongside?.length ? <><h3 className="wall-along">{W.alongside}</h3><Apps items={board.alongside} along /></> : null}</>
  if (look && kind === 'joining') return <Apps items={items} marks={false} />
  if (board.alongside?.length) return <><Cards items={items} look={look} /><h3 className="wall-along">{W.alongside}</h3><Cards items={board.alongside} look={look} /></>
  return <Cards items={items} look={look} />
}

/** A group whose own page was read, named in the portal's file. */
const wasRead = (it: Item) => it.dated === 'read' && it.href !== undefined && it.shelf === undefined
function Cards({ items, look }: { items: BoardModel['items']; look?: boolean }) {
  const W = useWords()
  return (
    <ul className="portal-cards wall-cards">
      {items.map((it, i) => (
        look && wasRead(it) ? <li key={i} className="portal-card">
          <div className="wall-card-h"><Av name={it.title ?? ''} /><div><p className="portal-card-t"><a className="wall-link wall-link-out" href={it.href}>{it.title}</a></p><p className="wall-place">{`${hostOf(it.href!)} `}<span className="wall-nowrap">{`· ${W.readOn(W.day(it.date!))}`}</span></p></div></div>
          {it.text && <p className="portal-card-p">{it.text}</p>}
          {it.caption && <p className="portal-age">{it.caption}</p>}
          {it.begin && <p className="wall-begin-p"><a className="wall-begin" href={it.begin}>{W.beginFrom}</a></p>}
        </li> : <li key={i} className="portal-card">
          {it.preview && <img className="wall-card-pic" src={it.preview} alt="" loading="lazy" />}
          <p className="portal-card-t">{it.href ? <a className="wall-link" href={it.href}>{it.title}</a> : it.title}</p>
          {it.text && <p className="portal-card-p">{it.text}</p>}
          {it.caption && <p className="portal-card-p">{it.caption}</p>}
          {(it.meta || it.date) && <p className="portal-age">{[it.meta, it.date && W.when(it.dated && datedIn(W, it.dated), look ? W.day(it.date) : it.date)].filter(Boolean).join(' · ')}</p>}
          {it.begin && <p className="wall-begin-p"><a className="wall-begin" href={it.begin}>{W.beginFrom}</a></p>}
        </li>
      ))}
    </ul>
  )
}

/** A News board's cards (0.4.8): each post's text as it was read, plain text (a link in it carries its address), its
 *  pictures each with its alt, an outside link by its title and host, the line to see the post where something of it is
 *  not drawn, and its day, which leads to the post itself. Nothing else: no count of any kind. */
function NewsCards({ items, look }: { items: BoardModel['items']; look: boolean }) {
  const W = useWords()
  return (
    <ul className="portal-cards wall-cards">
      {items.map((it, i) => (
        <li key={i} className="portal-card">
          {it.text && <p className="portal-card-p">{it.text}</p>}
          {it.pictures?.map((p, k) => <img key={k} className="wall-card-pic" src={p.src} alt={p.alt} loading="lazy" />)}
          {it.link && <p className="portal-card-p"><a className="wall-link wall-link-out" href={it.link.href}>{it.link.title ?? it.link.href}</a>{it.link.title ? ` · ${hostOf(it.link.href)}` : null}</p>}
          {it.caption && <p className="portal-age">{it.caption}</p>}
          {it.href && it.date && <p className="portal-age"><a className="wall-link" href={it.href}>{W.when(it.dated && datedIn(W, it.dated), look ? W.day(it.date) : it.date)}</a></p>}
        </li>
      ))}
    </ul>
  )
}

/** A Photos board's cards (0.4.9): each gallery's title, which leads to the gallery itself, its description as plain text,
 *  its photos in order, each with its alt and its width and height (its room kept before it loads), the line to see the
 *  gallery where something of it is not drawn, and its day. Nothing else: never its place. */
function GalleryCards({ items, look }: { items: BoardModel['items']; look: boolean }) {
  const W = useWords()
  return (
    <ul className="portal-cards wall-cards">
      {items.map((it, i) => (
        <li key={i} className="portal-card">
          {it.title && <p className="portal-card-t">{it.href ? <a className="wall-link" href={it.href}>{it.title}</a> : it.title}</p>}
          {it.text && <p className="portal-card-p">{it.text}</p>}
          {it.pictures?.map((p, k) => <img key={k} className="wall-card-pic wall-photo" src={p.src} alt={p.alt} width={p.width} height={p.height} loading="lazy" />)}
          {it.caption && <p className="portal-age">{it.caption}</p>}
          {it.date && <p className="portal-age">{W.when(it.dated && datedIn(W, it.dated), look ? W.day(it.date) : it.date)}</p>}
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
  const W = useWords(), placed = items.filter(i => i.at)
  return (
    <figure className={turns ? 'wall-places wall-globe' : 'wall-places'}>
      {turns && !look && placed.length > 0 && <p className="wall-globe-now" />}
      {turns && look && placed.length > 0 && (
        <aside className="wall-globe-side"><p className="wall-globe-now" /><h3 className="wall-turn-h">{W.turnTo}</h3>
          {placed.slice(0, 7).map((it, i) => <a className="wall-turn" href={it.href} data-turn={it.at!.join(',')} key={i}><Av name={it.title ?? ''} /><span>{it.title}{it.text && <small>{it.text}</small>}</span></a>)}
        </aside>
      )}
      {placed.length > 0 && (
        <svg viewBox="0 0 360 150" role="group" aria-label={W.mapOf(placed.length)}>
          <use href="#wall-land" className="wall-land" />
          {placed.map((it, i) => {
            const [lat, lon] = it.at!
            const dot = <circle className="wall-pin" cx={tenth(lon + 180)} cy={tenth(90 - lat)} r={1.8} data-lat={lat} data-lon={lon}><title>{it.title}</title></circle>
            return it.href ? <a key={i} href={it.href} aria-label={it.title}>{dot}</a> : <g key={i}>{dot}</g>
          })}
        </svg>
      )}
      <figcaption className="portal-card-p">{W.pointed(placed.length, items.length)}</figcaption>
      {look && placed.length < items.length && <details className="wall-noplace"><summary>{W.noPoint(items.length - placed.length)}</summary><ul className="wall-faces">{items.filter(i => !i.at).map((it, i) => <li key={i}><Av name={it.title ?? ''} /><span className="wall-face-n">{it.href ? <a href={it.href}>{it.title}</a> : it.title}</span></li>)}</ul></details>}
    </figure>
  )
}

/** The map (spec §4 Network): the groups on a ring, a line between two that are linked: solid when both sides
 *  published the link, faint when one has. Positions are computed; every look is the portal sheet's. */
function MapBoard({ items }: { items: BoardModel['items'] }) {
  const S = useWords(), nodes = items.filter(i => i.caption === 'node'), edges = items.filter(i => i.caption === 'edge')
  const W = 640, H = 360, R = 130, cx = W / 2, cy = H / 2
  const at = new Map(nodes.map((n, i) => { const a = -Math.PI / 2 + (2 * Math.PI * i) / Math.max(nodes.length, 1); return [n.title!, { x: cx + R * Math.cos(a) * 1.5, y: cy + R * Math.sin(a) }] }))
  return (
    <figure className="wall-map">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={S.groupsLinks(nodes.length, edges.length)}>
        {edges.map((e, i) => { const a = at.get(e.title!), b = at.get(e.text!); return a && b ? <line key={i} className={e.meta === S.edge.both ? 'wall-map-edge' : 'wall-map-edge wall-map-faint'} x1={a.x} y1={a.y} x2={b.x} y2={b.y} /> : null })}
        {nodes.map(n => { const p = at.get(n.title!)!; return <g key={n.title}><circle className="wall-map-node" cx={p.x} cy={p.y} r={7} /><text className="wall-map-label" x={p.x} y={p.y + 24} textAnchor="middle">{n.title}</text></g> })}
      </svg>
      <figcaption className="portal-card-p">{edges.length === 0 ? S.noLinks : S.linksBoth(edges.filter(e => e.meta === S.edge.both).length, edges.length)}</figcaption>
    </figure>
  )
}

const tiesOf = (W: Words, items: BoardModel['items']) => ({ nodes: items.filter(i => i.caption === 'node').map(i => ({ name: i.title!, says: i.meta })), ties: items.filter(i => i.caption === 'edge').map(i => ({ a: i.title!, b: i.text!, both: i.meta === W.edge.both })) })
/** How the groups are tied, as a constellation (wall6 board 07; Luiz, 10 Dec 2026: "Yes, Constellation"), from the link records
 *  the groups publish and nothing else. A group's mark is larger the more it is tied, hollow where it is only named, ringed
 *  where it publishes notes. A tie is a curve: heavy in the accent where both name it, with a head toward the one named where
 *  one does. Hovering or focusing a group lights it, its ties and the groups at their other end, by CSS alone. On a phone the
 *  drawing gives way to the ledger. */
function Ties({ id, items }: { id: string; items: BoardModel['items'] }) {
  const W = useWords(), { nodes, ties } = tiesOf(W, items), names = nodes.map(n => n.name), at = layTies(names, ties), both = ties.filter(t => t.both).length
  const deg = degreesOf(names, ties), key = new Map(names.map((n, i) => [n, `n${i + 1}`])), says = new Map(nodes.map(n => [n.name, n.says]))
  const named = (n: string) => says.get(n) === W.says.none, r = (n: string) => named(n) ? 5 : tenth(Math.min(13, 6 + 2 * Math.sqrt(deg.get(n)!.out + deg.get(n)!.in)))
  const f = `${id}-ties-f`
  const lit = names.map(n => { const near = [...new Set(ties.flatMap(t => t.a === n ? [t.b] : t.b === n ? [t.a] : []))].sort((x, y) => names.indexOf(x) - names.indexOf(y)), k = key.get(n)!
    return `#${f}:has([data-n=${k}]:is(:hover, :focus-visible)) :is([data-a=${k}], [data-b=${k}], [data-n=${k}]${near.map(m => `, [data-n=${key.get(m)}]`).join('')}) { --wall-lit: 1; }` }).join('\n')
  const kinds = { notes: nodes.some(n => n.says === W.says.notes), named: nodes.some(n => named(n.name)), one: both < ties.length }
  return (
    <figure className="wall-ties">
      <style>{lit}</style>
      <div className="wall-ties-f" id={f} tabIndex={0} role="group" aria-label={W.tiesScroll}>
      <svg viewBox="0 0 1000 540" role="img" aria-labelledby={`${id}-ties`}>
        {names.filter(n => !named(n)).map(n => { const p = at.get(n)!; return <circle key={n} className="wall-tie-glow" cx={p.x} cy={p.y} r={tenth(r(n) * 2.6)} /> })}
        {ties.map((t, i) => {
          const a = at.get(t.a)!, b = at.get(t.b)!, mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, dx = b.x - a.x, dy = b.y - a.y, L = Math.hypot(dx, dy) || 1, k = 0.14 * L
          const c = { x: mx - dy / L * k, y: my + dx / L * k }, toward = (p: { x: number; y: number }, by: number) => { const d = Math.hypot(c.x - p.x, c.y - p.y) || 1; return { x: p.x + (c.x - p.x) / d * by, y: p.y + (c.y - p.y) / d * by } }
          const p0 = toward(a, r(t.a) + 3), p1 = toward(b, r(t.b) + 3)
          return <g key={i} className={t.both ? 'wall-tie wall-tie-both' : 'wall-tie'} data-a={key.get(t.a)} data-b={key.get(t.b)}><path d={`M${tenth(p0.x)} ${tenth(p0.y)} Q${tenth(c.x)} ${tenth(c.y)} ${tenth(p1.x)} ${tenth(p1.y)}`} />{!t.both && <Head p0={p0} c={c} p1={p1} />}</g>
        })}
        {names.map(n => { const p = at.get(n)!, s = says.get(n); return <g key={n} className={named(n) ? 'wall-tie-g wall-tie-named' : 'wall-tie-g'} data-n={key.get(n)} tabIndex={0} aria-label={[n, ...tieWords(W, deg.get(n)!), ...(s === W.says.some ? [] : [s])].join(', ')}>
          {s === W.says.notes && <circle className="wall-tie-ring" cx={p.x} cy={p.y} r={tenth(r(n) + 5)} />}
          <circle className="wall-tie-node" cx={p.x} cy={p.y} r={r(n)} /><text className="wall-tie-name" x={p.label.x} y={p.label.y} textAnchor={p.label.anchor}>{n}</text>
        </g> })}
      </svg>
      </div>
      <Ledger names={names} ties={ties} deg={deg} says={says} />
      <figcaption>
        <p id={`${id}-ties`}>{W.tiesCaption(ties.length, nodes.length, both)}</p>
        <ul className="wall-tie-key">
          <li><svg viewBox="0 0 26 14" aria-hidden="true"><circle className="wall-tie-node" cx="13" cy="7" r="5.5" /></svg>{W.tieKey.publishes}</li>
          {kinds.named && <li><svg viewBox="0 0 26 14" aria-hidden="true"><g className="wall-tie-named"><circle className="wall-tie-node" cx="13" cy="7" r="4.5" /></g></svg>{W.tieKey.named}</li>}
          {kinds.notes && <li><svg viewBox="0 0 26 14" aria-hidden="true"><circle className="wall-tie-node" cx="13" cy="7" r="3.5" /><circle className="wall-tie-ring" cx="13" cy="7" r="6.5" /></svg>{W.tieKey.notes}</li>}
          {both > 0 && <li><svg viewBox="0 0 26 14" aria-hidden="true"><g className="wall-tie wall-tie-both"><path d="M1 7 H25" /></g></svg>{W.tieKey.both}</li>}
          {kinds.one && <li><svg viewBox="0 0 26 14" aria-hidden="true"><g className="wall-tie"><path d="M1 7 H25" /><path className="wall-tie-head" d="M-4 -3.2 L3.5 0 L-4 3.2z" transform="translate(16 7)" /></g></svg>{W.tieKey.one}</li>}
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
const tieWords = (W: Words, v: Deg) => W.tieWords(v.out, v.in, v.both)
/** A small head along a tie named from one side, pointing toward the group named. */
function Head({ p0, c, p1, at = 0.6 }: { p0: { x: number; y: number }; c: { x: number; y: number }; p1: { x: number; y: number }; at?: number }) {
  const u = 1 - at, x = u * u * p0.x + 2 * u * at * c.x + at * at * p1.x, y = u * u * p0.y + 2 * u * at * c.y + at * at * p1.y
  const dx = 2 * u * (c.x - p0.x) + 2 * at * (p1.x - c.x), dy = 2 * u * (c.y - p0.y) + 2 * at * (p1.y - c.y)
  return <path className="wall-tie-head" d="M-4 -3.2 L3.5 0 L-4 3.2z" transform={`translate(${tenth(x)} ${tenth(y)}) rotate(${tenth(Math.atan2(dy, dx) * 180 / Math.PI)})`} />
}
/** The ties as a ledger (wall6), which reads at any width: a row for each group, most tied first, the ties as arcs in the
 *  margin. The page shows it on a phone in place of the drawing. */
function Ledger({ names, ties, deg, says }: { names: string[]; ties: { a: string; b: string; both: boolean }[]; deg: Map<string, Deg>; says: Map<string, string | undefined> }) {
  const W = useWords(), RH = 46, G = 54, quiet = (n: string) => says.get(n) === W.says.none, sum = (n: string) => deg.get(n)!.out + deg.get(n)!.in
  const order = [...names].sort((x, y) => Number(quiet(x)) - Number(quiet(y)) || sum(y) - sum(x) || x.localeCompare(y)), row = new Map(order.map((n, i) => [n, i])), y = (i: number) => i * RH + RH / 2
  return <div className="wall-tie-ledger" style={{ '--rh': `${RH}px`, '--g': `${G}px` } as CSSProperties}>
    <svg className="wall-tie-gutter" width={G + 2} height={order.length * RH} viewBox={`0 0 ${G + 2} ${order.length * RH}`} aria-hidden="true">{ties.map((t, i) => {
      const y0 = y(row.get(t.a)!), y1 = y(row.get(t.b)!), k = Math.min(G - 10, 12 + Math.abs(row.get(t.b)! - row.get(t.a)!) * 8)
      return <g key={i} className={t.both ? 'wall-tie wall-tie-both' : 'wall-tie'}><path d={`M${G} ${y0} C${G - k} ${y0} ${G - k} ${y1} ${G} ${y1}`} />{!t.both && <circle className="wall-tie-end" cx={G - 1} cy={y1} r="2.4" />}</g>
    })}</svg>
    <ol className="wall-tie-rows">{order.map(n => <li key={n} className={quiet(n) ? 'wall-tie-row wall-tie-named' : 'wall-tie-row'}><i className={says.get(n) === W.says.notes ? 'wall-tie-dot wall-tie-dot-notes' : 'wall-tie-dot'} aria-hidden="true" /><span className="wall-tie-ln">{n}</span> <span className="wall-tie-lw">{tieWords(W, deg.get(n)!).join(' · ') || W.noTies}</span></li>)}</ol>
  </div>
}
function TieRows({ items }: { items: BoardModel['items'] }) {
  const W = useWords()
  return <ul className="portal-ledger">{tiesOf(W, items).ties.map((t, i) => <li key={i} className="portal-row portal-row-w"><span className="portal-row-m"><span className="portal-row-t">{W.tieRow(t.a, t.b, t.both)}</span><span className="portal-row-s">{t.both ? W.bothSay : W.oneSays}</span></span></li>)}</ul>
}
