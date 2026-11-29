import type { CSSProperties, FocusEvent } from 'react'
import { Icon, kindIcon, type IconName } from '../design/Icon.tsx'
import { Spinner } from '../design/Spinner.tsx'
import { kindWord } from '../elements/records/RecordHeader.tsx'
import { RestrictedValue } from '../viewAs/VisibilityMarker.tsx'
import type { MapItem } from './layers.ts'

/** A node's states (§8.3's table). `selected` and `dim` are usually the map's to give (the selection and its path);
 *  the others come with the data. Restricted has no state: a node the viewer may not see is not drawn (§6.3). */
export type NodeState = 'default' | 'selected' | 'needs' | 'staged' | 'aged' | 'failed' | 'reading' | 'linked' | 'empty-hat' | 'draft' | 'dim'
  /** A person on the portal's members' preview who has not said yes, or has withdrawn it: drawn dashed. */
  | 'unconfirmed'
  /** On the portal, what is proposed and not agreed (a container under discussion, a proposal still being prepared):
   *  drawn dashed. */
  | 'proposed'

/** One node of the map: its item (for layout and visibility), its one line of facts in Mono (`hat 13.1 · 8 wear it`,
 *  `4 of 8 · 7 chains`), its states, the need it is lit for (§8.5), its deployment order on the compose canvas, and
 *  its page on the portal. `factsKept` is the hat word when the viewer is not admitted to the record's `status` (rule 3,
 *  E-70): the line then reads "<hat> only", drawn as every restricted field is, and `facts` is empty. */
export interface MapNodeData {
  item: MapItem; facts: string; factsKept?: string; states: NodeState[]; need?: string; order?: number; href?: string
  /** A sentence more, shown on hover (the node's title): what a proposed node's facts line cannot hold. */
  note?: string
  /** The name as drawn, when the frame round the node already says its first words ("portal" in the Reeds Hearthold
   *  Commons' frame). The full `item.name` stays the node's accessible name, and its title. */
  shown?: string
  /** The glyph drawn in place of the kind's (the portal's kinds: a project, a call, a funding call). */
  glyph?: IconName
  /** A card that stands for a frame's worth of cards (the portal's board: a home, the people with no project of their
   *  own): a small control on its edge, a button with `aria-expanded`, opens it and closes it again. Drawn only when
   *  `onToggle` is given (the map that keeps the state gives it). `label` is the button's name, the same open or shut. */
  toggle?: { open: boolean; label: string; onToggle?(): void }
  /** Words said to a screen reader and not drawn: what the node's dashed border says ("not yet confirmed"). In its
   *  name after its facts, and a visually hidden span in its body. */
  sr?: string
}

/** The states the portal never shows, even if given: what needs a member, and what members have staged or composed
 *  (C-32). */
const NOT_ON_THE_PORTAL: ReadonlySet<NodeState> = new Set<NodeState>(['needs', 'staged', 'draft'])

export function statesFor(d: MapNodeData, variant: 'members' | 'portal'): NodeState[] {
  return d.states.filter(s => s !== 'default' && (variant === 'members' || !NOT_ON_THE_PORTAL.has(s)))
}

/** The facts line as read: "reading…" while a read runs; an empty hat says it has no wearer; a restricted status reads
 *  "<hat> only", the words the node draws in its place. */
export function factsLine(d: MapNodeData, states: readonly NodeState[] = d.states): string {
  if (states.includes('reading')) return 'reading…'
  if (states.includes('empty-hat')) return d.facts ? `${d.facts} · no wearer` : 'no wearer'
  return d.factsKept === undefined ? d.facts : `${d.factsKept} only`
}

/** A node's accessible name (0.6 `nodeName` + `cardName`): first the words it draws, in the order it draws them — the
 *  name (and its short form, when that is drawn and is not the name's end), the kind's eyebrow on the main Safe, the facts line (or "reading…"), a picture's third line, then the tags on
 *  its top edge — so the visible words are in the name as they read (2.5.3); then what it does not draw: the kind, what
 *  it needs. A failed node's facts line says "couldn’t read" once. `drawn` is what the node draws beside its data. */
export function nodeName(d: MapNodeData, states: readonly NodeState[] = d.states, drawn: { big?: boolean; tag?: string; more?: string } = {}): string {
  const has = (s: NodeState) => states.includes(s)
  const kind = kindWord(d.item.kind)
  // a name drawn short that is not the end of the full one is said again as drawn, so the words drawn are in the name
  // as they read (2.5.3): "Ontology v1 candidate, Ontology v1, early"
  const words = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
  const shortToo = d.shown !== undefined && d.item.nameKept === undefined && !` ${words(d.item.name)}`.endsWith(` ${words(d.shown)}`) ? d.shown : null
  return [
    d.item.name, shortToo, drawn.big ? kind : null, has('reading') ? 'reading…' : factsLine(d, states) || null, d.sr ?? null, drawn.more ?? null,
    drawn.tag ?? null, has('staged') ? 'staged' : null, has('draft') ? 'not deployed' : null,
    has('draft') && d.order !== undefined ? String(d.order) : null,
    drawn.big ? null : kind, has('needs') ? (d.need ? `needs you: ${d.need}` : 'needs you') : null,
  ].filter(Boolean).join(', ')
}

export interface HouseNodeProps {
  data: MapNodeData
  /** The main Safe (§8.3): the kind's eyebrow, the name in the display face, the edge outline. */
  big?: boolean
  variant?: 'members' | 'portal'
  /** A picture's node (a machine diagram): a plain box, not a control. */
  still?: boolean
  /** A word on the top edge (a machine's "initial" and "final"). */
  tag?: string
  /** A third line, faint Mono, for a picture's node (a machine state's own loops). */
  more?: string
  className?: string
  style?: CSSProperties
  tabIndex?: number
  describedBy?: string
  /** The machine diagram's state id. */
  dataState?: string
  onFocus?(e: FocusEvent<HTMLElement>): void
}

/** A map node (§8.3): a `<button>` (an `<a>` on the portal, a plain box there when it has no page), glyph and name on the first line, one line of facts in
 *  Mono on the second, and its states as classes (`is-<state>`), tags and the clay dot. Its name is `nodeName`; the
 *  drawn text is decoration for it. */
export function HouseNode({ data: d, big = false, variant = 'members', still = false, tag, more, className, style, tabIndex, describedBy, dataState, onFocus }: HouseNodeProps) {
  const states = statesFor(d, variant)
  const has = (s: NodeState) => states.includes(s)
  const glyph: IconName = has('linked') ? 'link' : d.glyph ?? kindIcon(d.item.kind)
  const lead: IconName | null = has('failed') ? 'alert' : has('aged') ? 'clock' : null
  const dot = variant === 'members' && (has('needs') || has('failed') || has('empty-hat'))
  const fold = d.toggle?.onToggle !== undefined && variant === 'portal' ? d.toggle : undefined
  const cls = ['hnode', big ? 'hnode-big' : null, fold ? 'has-fold' : null, ...states.map(s => `is-${s}`), className].filter(Boolean).join(' ')
  // The text in the order `nodeName` says it, a space between the parts (the grid does not draw it): the name, the main
  // Safe's eyebrow (drawn above it, by its order), the facts, then the tags placed on the top edge (2.5.3).
  const body = <>
    <span className="hnode-t">
      {!big && !still && <span className="hnode-g" data-glyph={glyph}><Icon name={glyph} size="sm" /></span>}
      <span className={big ? 'hnode-n hnode-display' : 'hnode-n'}>
        {d.item.nameKept === undefined ? d.shown ?? d.item.name : <RestrictedValue hat={d.item.nameKept} />}
      </span>
    </span>{' '}
    {big && <><span className="hnode-k">{kindWord(d.item.kind)}</span>{' '}</>}
    <span className="hnode-f">
      {has('reading') ? <><Spinner />reading…</> : <>
        {lead && <span className="hnode-lead" data-glyph={lead}><Icon name={lead} size="xs" /></span>}
        {d.factsKept === undefined ? factsLine(d, states) : <RestrictedValue hat={d.factsKept} />}{has('linked') && <span aria-hidden="true"> ↗</span>}
      </>}
    </span>
    {d.sr !== undefined && <>{' '}<span className="sr-only">{d.sr}</span></>}
    {more !== undefined && <>{' '}<span className="hnode-more">{more}</span></>}
    {tag !== undefined && <>{' '}<span className="hnode-tag hnode-tag-plain">{tag}</span></>}
    {has('staged') && <>{' '}<span className="hnode-tag">staged</span></>}
    {has('draft') && <>{' '}<span className="hnode-tag hnode-tag-draft">not deployed</span></>}
    {has('draft') && d.order !== undefined && <>{' '}<span className="hnode-order">{d.order}</span></>}
    {dot && <span className="hnode-dot" aria-hidden="true" />}
  </>
  // the title: the full name where the node draws it shorter, then a proposed node's note; on the portal the full name
  // always (a name cut short reads whole on hover)
  const full = variant === 'portal' || d.shown !== undefined ? d.item.name : undefined
  const title = d.note !== undefined && d.shown !== undefined ? `${d.item.name} — ${d.note}` : d.note ?? full
  const common = {
    className: cls, style, 'data-node-id': d.item.id, 'data-state': dataState, tabIndex, title,
    'aria-describedby': describedBy, 'aria-busy': has('reading') ? true : undefined, onFocus,
  }
  if (still) return <div {...common}>{body}</div>
  const name = nodeName(d, states, { big, tag, more })
  if (variant === 'portal') {
    // the portal's node is a link to its public page; with no page it is no control, only its words (B8 review M-4)
    const card = d.href
      ? <a {...common} href={d.href} aria-label={name}>{body}</a>
      : <div {...common} tabIndex={undefined}>{body}</div>
    if (!fold) return card
    // the fold's button sits beside the card, never inside the link
    return (
      <div className="hnode-wrap">
        {card}
        <button type="button" className="hnode-fold" aria-expanded={fold.open} aria-label={fold.label} onClick={fold.onToggle}>
          <Icon name={fold.open ? 'chevron-down' : 'chevron-right'} size="xs" />
        </button>
      </div>
    )
  }
  return <button type="button" {...common} aria-label={name} aria-current={has('selected') ? 'true' : undefined}>{body}</button>
}
