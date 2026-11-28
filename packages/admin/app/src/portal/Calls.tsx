import { FieldRow, FieldTable } from '../design/FieldRow.tsx'
import { callAnchor } from './Organisations.tsx'
import { RecordRow, RecordRows, rowMark } from './RecordRow.tsx'
import type { PortalCall } from './portal.ts'

/** "ask <contact>": the contact as text, with any http(s) URL in it (or the whole contact, when it is one) a link. */
export function Ask({ contact }: { contact: string }) {
  const parts = contact.split(/(https?:\/\/[^\s()<>]+)/i)
  return <span>ask {parts.map((part, i) => (i % 2 ? <a key={i} href={part}>{part}</a> : part))}</span>
}

const faint = (s: string) => <span className="portal-faint">{s}</span>
/** A source as a row shows it: the URL without its scheme or a trailing slash. */
const sourceText = (s: string) => s.replace(/^https?:\/\//i, '').replace(/^www\./i, '').replace(/\/$/, '')

/** A call as a record (iteration 4e), the house's row as every record is: the call glyph, its name over its host and
 *  cadence and, in the members' preview, its one mark ("not yet confirmed by its host"); opened, its record — Host,
 *  Cadence, Time zone, For whom, Join (its link) or Ask ("ask <contact>" when the link is private), Sources. One
 *  component for every place a call is drawn: the RKC's panel, an organisation's panel, Ways to participate. Its anchor
 *  (`call-<slug>`) is in Ways to participate only (`anchored`), so each call has one. Inside its host's panel
 *  (`hostShown`) the sub-line does not say the host again. A summary holds no link: it is the row's own control. */
export function CallRow({ c, host, members, anchored = false, hostShown = false }: {
  c: PortalCall; host: string; members: boolean; anchored?: boolean; hostShown?: boolean
}) {
  const sources = c.sources ?? []
  return (
    <RecordRow id={anchored ? callAnchor(c.id) : undefined} kind="call" title={c.name}
      sub={<>
        {!hostShown && host && <span>{host}</span>}
        {c.cadence && <span>{c.cadence}</span>}
      </>}
      mark={rowMark(members, c.confirmed, 'host')}>
      <div className="portal-rec">
        <FieldTable label={`${c.name}, its record`}>
          <FieldRow label="Host">{host || faint('not on record')}</FieldRow>
          <FieldRow label="Cadence">{c.cadence || faint('not on record')}</FieldRow>
          <FieldRow label="Time zone">{c.timezone || faint('not on record')}</FieldRow>
          <FieldRow label="For whom">{c.forWhom || faint('not on record')}</FieldRow>
          {'href' in c.join
            ? <FieldRow label="Join"><a href={c.join.href}>Join</a></FieldRow>
            : <FieldRow label="Ask"><Ask contact={c.join.ask} /></FieldRow>}
          <FieldRow label="Sources">
            {sources.length > 0
              ? <ol className="portal-src">{sources.map(s => <li key={s}><a href={s}>{sourceText(s)}</a></li>)}</ol>
              : faint('none on record')}
          </FieldRow>
        </FieldTable>
      </div>
    </RecordRow>
  )
}

/** Calls as the house's list of rows (one tab stop, ↓ and ↑ between them). `hostOf` names a call's host (its
 *  organisation's name, by `hostId`). */
export function CallRows({ calls, hostOf, members, label, anchored = false, hostShown = false }: {
  calls: PortalCall[]; hostOf: (c: PortalCall) => string; members: boolean; label: string; anchored?: boolean; hostShown?: boolean
}) {
  return (
    <RecordRows label={label}>
      {calls.map(c => <CallRow key={c.id} c={c} host={hostOf(c)} members={members} anchored={anchored} hostShown={hostShown} />)}
    </RecordRows>
  )
}

/** A call's host as the page names it: its organisation's name (by `hostId`), else the call's own host. */
export const callHost = (organisations: { id: string; name: string }[] | undefined) => (c: PortalCall) =>
  organisations?.find(o => o.id === c.hostId)?.name ?? c.host
