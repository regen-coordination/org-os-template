/** @jsxRuntime automatic */
/** @jsxImportSource react */
/** A page with its own look (0.5.0): the plain document its sheet dresses. The elements, classes and data attributes here
 *  are the README's contract ("What your sheet may rely on"), held by tests/v2/v2.ownlook.test.ts: a change to one is a
 *  release that says it breaks. Every word is the page's file's, an entry's own, or words.ts's. */
import { Fragment, type ReactNode } from 'react'
import { saidAddress, type Block, type Inline } from '../ownText.ts'
import type { Words } from '../words.ts'

export interface OwnMark { id: string; label: string }
export interface OwnItem {
  file: string; kind: 'card' | 'link'; title: string; marks: OwnMark[]; text?: string; site?: { host: string; href: string }; caveat?: string; said: string
  body: Block[]; parts: { name: string; heading: string; blocks: Block[] }[]; sources: Inline[][]
}
export interface OwnEntryLine { title: string; text?: string; href?: string }
export type OwnBoard = { id: string; heading: string; lead?: string } & ({ kind: 'library'; items: OwnItem[]; total: number } | { kind: 'cards' | 'links' | 'list'; lines: OwnEntryLine[] })
/** The opening's sentence, in the page's order: words, and the subjects between them; or the headline alone. */
export type OwnOpening = (string | { id: string; phrase: string })[]
export interface OwnSite {
  title: string; description?: string; preview: boolean; opening: OwnOpening; boards: OwnBoard[]
  leaveOff?: { href: string; text: string; link: string }; sourcesHeading: string
}
export type OwnView = { page: 'front' } | { page: 'subject'; subject: { id: string; label: string; lead?: string }; items: OwnItem[]; limit: number } | { page: 'item'; item: OwnItem }

export const subjectFile = (id: string): string => `subject-${id}.html`
const LONG = 58

const Line = ({ of, source }: { of: Inline[]; source?: true }) => <>{of.map((x, i) => typeof x === 'string' ? <Fragment key={i}>{x}</Fragment> : source ? <a key={i} className="source" href={x.href}>{saidAddress(x.href)}</a> : <a key={i} href={x.href}>{x.href}</a>)}</>
const Blocks = ({ of }: { of: Block[] }) => <>{of.map((b, i) => 'p' in b ? <p key={i}><Line of={b.p} /></p> : <ul key={i}>{b.ul.map((l, k) => <li key={k}><Line of={l} /></li>)}</ul>)}</>
const subjectsSaid = (i: OwnItem): string => i.marks.map(m => m.id).join(' ')

function Opening({ of, here, as: As }: { of: OwnOpening; here?: string; as: 'h1' | 'p' }) {
  return <As className="opening">{of.map((x, i) => typeof x === 'string' ? <Fragment key={i}>{x}</Fragment>
    : <a key={i} className="phrase" data-subject={x.id} href={subjectFile(x.id)} aria-current={x.id === here ? 'page' : undefined}>{x.phrase}</a>)}</As>
}
function PaneHead({ lead, W, title, more }: { lead?: string | undefined; W: Words; title: ReactNode; more?: { count: string; all?: string } }) {
  return (
    <div className="pane-head">
      {title}
      {lead && <p className="pane-lead">{lead}</p>}
      {more && <p className="count">{more.count}</p>}
      {more?.all && <p className="more"><a href={more.all}>{W.own.showEverything}</a></p>}
    </div>
  )
}
function Wall({ items }: { items: OwnItem[] }) {
  return (
    <ul className="wall">{items.map(i => (
      <li key={i.file} className="item" data-kind={i.kind} data-subjects={subjectsSaid(i)} data-title={i.title.length > LONG ? 'long' : undefined}>
        {i.marks.length > 0 && <ul className="marks">{i.marks.map(m => <li key={m.id} className="mark" data-subject={m.id}>{m.label}</li>)}</ul>}
        <h3 className="title"><a href={i.file}>{i.title}</a></h3>
        {i.kind === 'card' && i.text && <p className="text">{i.text}</p>}
        {i.site && <p className="site"><a href={i.site.href}>{i.site.host}</a></p>}
        {i.caveat && <p className="caveat">{i.caveat}</p>}
        <p className="said">{i.said}</p>
      </li>
    ))}</ul>
  )
}
/** How many a wall draws: "5 cards and 7 links", or how many of them it stops at. */
export const countSaid = (W: Words, items: { kind: 'card' | 'link' }[], limit: number): string => {
  const cards = items.filter(i => i.kind === 'card').length
  return items.length > limit ? W.own.firstOf(limit, items.length) : W.own.count(cards, items.length - cards)
}

export function OwnPage({ site, view, W, libraryLimit }: { site: OwnSite; view: OwnView; W: Words; libraryLimit: number }) {
  const library = site.boards.find(b => b.kind === 'library')
  return (
    <>
      <a className="skip" href="#main">{W.own.skip}</a>
      {site.preview && <p className="preview">{`${W.preview.mark}. ${W.preview.note}`}</p>}
      <header className="bar"><div className="bar-in">
        <a className="name" href="index.html">{site.title}</a>
        <nav>{site.boards.map(b => <a key={b.id} href={`index.html#${b.id}`}>{b.heading}</a>)}</nav>
      </div></header>
      <main id="main">
        {view.page === 'front' && <>
          <Opening of={site.opening} as="h1" />
          {site.description && <p className="lead">{site.description}</p>}
          {site.boards.map(b => (
            <section key={b.id} className="pane" id={b.id} data-board={b.kind}>
              <PaneHead lead={b.lead} W={W} title={<h2 className="pane-title">{b.heading}</h2>} {...(b.kind === 'library' ? { more: { count: countSaid(W, b.items, libraryLimit) } } : {})} />
              {b.kind === 'library' ? <Wall items={b.items.slice(0, libraryLimit)} /> : (
                <ul className="entries">{b.lines.map((l, i) => (
                  <li key={i} className="entry"><h3 className="title">{l.href ? <a href={l.href}>{l.title}</a> : l.title}</h3>{l.text && <p className="text">{l.text}</p>}</li>
                ))}</ul>
              )}
            </section>
          ))}
        </>}
        {view.page === 'subject' && library && <>
          <Opening of={site.opening} here={view.subject.id} as="p" />
          <section className="pane" id={library.id} data-board="library">
            <PaneHead lead={view.subject.lead} W={W} title={<h1 className="pane-title">{view.subject.label}</h1>} more={{ count: countSaid(W, view.items, view.limit), all: `index.html#${library.id}` }} />
            <Wall items={view.items.slice(0, view.limit)} />
          </section>
        </>}
        {view.page === 'item' && library && (({ item: i }) => (
          <article className="piece" data-kind={i.kind} data-subjects={subjectsSaid(i)}>
            <p className="back"><a href={`index.html#${library.id}`}>{library.heading}</a></p>
            {i.marks.length > 0 && <ul className="marks">{i.marks.map(m => <li key={m.id} className="mark" data-subject={m.id}><a href={subjectFile(m.id)}>{m.label}</a></li>)}</ul>}
            <h1 className="title">{i.title}</h1>
            <p className="kind">{i.kind === 'card' ? W.own.card : W.own.link}</p>
            {i.site && <p className="site"><a href={i.site.href}>{i.site.host}</a></p>}
            {i.body.length > 0 && <div className="body"><Blocks of={i.body} /></div>}
            {i.caveat && <p className="caveat">{i.caveat}</p>}
            {i.parts.map(p => <section key={p.name} className="part" data-part={p.name}><h2>{p.heading}</h2><Blocks of={p.blocks} /></section>)}
            {i.sources.length > 0 && <section className="part" data-part="sources"><h2>{site.sourcesHeading}</h2><ul>{i.sources.map((s, k) => <li key={k}><Line of={s} source /></li>)}</ul></section>}
            <p className="said">{i.said}</p>
          </article>
        ))(view)}
      </main>
      {site.leaveOff && <footer className="foot"><p className="leave-off">{site.leaveOff.text.slice(0, site.leaveOff.text.indexOf(site.leaveOff.link))}<a href={site.leaveOff.href}>{site.leaveOff.link}</a>{site.leaveOff.text.slice(site.leaveOff.text.indexOf(site.leaveOff.link) + site.leaveOff.link.length)}</p></footer>}
    </>
  )
}
