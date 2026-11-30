import { useEffect, useState, type ReactNode } from 'react'
import { KindTile } from '../design/KindTile.tsx'
import { StatusMark } from '../design/StatusMark.tsx'
import { DataList } from '../elements/rows/DataList.tsx'
import { PORTAL_GLYPH, PORTAL_KIND_WORD, type PortalKind } from './glyphs.ts'
import type { Awaiting, PortalModel } from './portal.ts'

/** A record's row (the house's data row, §9.2) as the portal draws every record — a project, a funding call, a document:
 *  its kind's glyph (glyphs.ts, never the generic file), its title over its sub-line, what sits at its end; a native
 *  disclosure whose anchor is the record's (`id`), opening to the record with a click, Enter or Space, without script.
 *  The record is in the server's HTML. The summary says whether it is open (`aria-expanded`, kept by the disclosure's own
 *  toggle, so a row opened from its anchor says so too). A record drawn a second time (a person's panel shows a project the
 *  RKC's panel holds) has no `id`: one anchor per record. `mark` is the row's one unconfirmed state, in the members'
 *  preview ("not yet confirmed by its lead", or "withdrawn"): drawn once, as the StatusMark closing the sub-line, so the
 *  sub-line itself names its people plainly (`rowMark`). */
export function RecordRow({ id, kind, title, sub, mark, end, children }: {
  id?: string; kind: PortalKind; title: ReactNode; sub?: ReactNode; mark?: RowMark | null; end?: ReactNode; children: ReactNode
}) {
  const [open, setOpen] = useState(false)
  return (
    <li className="drow-li portal-prow-li">
      <details className="portal-prow" id={id} onToggle={e => setOpen(e.currentTarget.open)}>
        <summary className="drow" data-row="" data-kind={kind} aria-expanded={open}>
          <KindTile kind={kind} icon={PORTAL_GLYPH[kind]} />
          <span className="drow-main">
            <span className="drow-t">{title}</span>
            {PORTAL_KIND_WORD[kind] && <span className="sr-only">, {PORTAL_KIND_WORD[kind]}</span>}
            {(sub !== undefined || mark) && <span className="drow-s">{sub}{mark && <StatusMark mark={mark.mark} label={mark.label} />}</span>}
          </span>
          {end !== undefined && <span className="drow-end">{end}</span>}
        </summary>
        {children}
      </details>
    </li>
  )
}

/** A row's one unconfirmed state (the members' preview only). */
export interface RowMark { mark: 'draft' | 'closed'; label: string }

/** The row's mark, from its record and the person it waits on (its lead, proposer or host's yes): in the members'
 *  preview, "withdrawn" when that person withdrew their yes, else "not yet confirmed by its <by>" while the record is
 *  not confirmed; in public, none (public holds only the confirmed). */
export function rowMark(members: boolean, confirmed: boolean, by: 'lead' | 'proposer' | 'host', person?: { withdrawn?: boolean } | null): RowMark | null {
  if (!members) return null
  if (person?.withdrawn) return { mark: 'closed', label: 'withdrawn' }
  return confirmed ? null : { mark: 'draft', label: `not yet confirmed by its ${by}` }
}

/** What a people-free page says an unconfirmed project waits on (R21): never "lead" on a page with no people. */
const AWAITING_WORDS: Readonly<Record<Awaiting, string>> = {
  lead: 'not yet confirmed by the project',
  organisation: 'not yet confirmed by the organisation',
  both: 'not yet confirmed by the project or its organisation',
}

/** A project's (or a network project's tool row's) mark where the page draws what is unconfirmed. With people, as
 *  `rowMark` by its lead; in a people-free model, by what it waits on (`awaiting`), else plainly "not yet confirmed". */
export function projectMark(members: boolean, p: { confirmed: boolean; awaiting?: Awaiting }, model: Pick<PortalModel, 'peopleMode'>): RowMark | null {
  if (model.peopleMode !== 'none') return rowMark(members, p.confirmed, 'lead')
  if (!members || p.confirmed) return null
  return { mark: 'draft', label: p.awaiting ? AWAITING_WORDS[p.awaiting] : 'not yet confirmed' }
}

/** The rows, as the house's list (one tab stop, ↓ and ↑ between them). */
export function RecordRows({ label, children }: { label: string; children: ReactNode }) {
  return <DataList label={label}>{children}</DataList>
}

/** A link to a record's anchor — from the map, a connection, a funding fit — opens the row that holds it (the row itself,
 *  or the row a proposal sits in). On load the page is drawn after the browser looked for the anchor, so the row is
 *  also scrolled to then (a later hash change scrolls by itself). */
export function useOpenFromHash(): void {
  useEffect(() => {
    const open = (onLoad: boolean) => {
      let id: string
      try { id = decodeURIComponent(window.location.hash.slice(1)) } catch { return }
      if (!id) return
      const el = document.getElementById(id)
      const row = el instanceof HTMLDetailsElement ? el : el?.closest('details.portal-prow')
      if (!(row instanceof HTMLDetailsElement)) return
      row.open = true
      if (onLoad) window.requestAnimationFrame?.(() => el?.scrollIntoView?.({ block: 'start' }))
    }
    const change = () => open(false)
    open(true)
    window.addEventListener('hashchange', change)
    return () => window.removeEventListener('hashchange', change)
  }, [])
}
