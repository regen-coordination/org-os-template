import { useState, type ReactElement } from 'react'
import { useQuery } from '@tanstack/react-query'
import { api, type ConnectedRow, type Line, type OwnNote, type ShelfView, type TheirNote } from '../api.ts'
import { Note } from '../design/Note.tsx'
import { PageHead } from '../design/PageHead.tsx'
import { Section } from '../design/Section.tsx'
import { Skeleton } from '../design/Skeleton.tsx'
import { StatusMark } from '../design/StatusMark.tsx'
import { DataList } from '../elements/rows/DataList.tsx'
import { DataRow } from '../elements/rows/DataRow.tsx'
import { LibrarySwitch } from '../elements/knowledge/LibrarySwitch.tsx'
import { LINES_LEGEND, ShelfLines } from '../elements/knowledge/ShelfLines.tsx'
import { TheirNoteRow } from '../elements/knowledge/TheirNoteRow.tsx'
import { ageNote, asOfReading, readLine, shortDay } from '../elements/knowledge/acrossWords.ts'
import { kindGlyph, LANE_MARK, laneWord } from '../elements/knowledge/marks.ts'
import { entryHref } from './Commons.tsx'
import { Button } from '../design/Button.tsx'
import { ConnectPanel, useConnectedStage } from '../elements/knowledge/Connect.tsx'
import { markSeen, removeConnection } from '../../../lib/workspace/connected.mjs'
import { ButtonLink } from '../design/Button.tsx'
import { standingShort } from '../elements/knowledge/forwardWords.ts'
import { mayPutForward } from '../../../lib/workspace/put-forward.mjs'

const YOURS = 'Every lane, as your members see it. Only “In the collection” is seen by other groups.'
const OTHERS = 'Only what each group published, read from the index. Each stays its group’s.'

/** How the shelf names a note in a line: "your “…”", or "<group>’s “…”". */
function namer(v: ShelfView): (id: string) => string {
  const names = new Map<string, string>()
  for (const n of v.yours) names.set(n.id, `your “${n.title}”`)
  for (const g of v.theirs) for (const n of g.notes) names.set(n.uri, `${n.library}’s “${n.title}”`)
  return id => names.get(id) ?? 'a note'
}

/** One of the group's own notes on the shelf: its lane's mark and word, or "In the collection" once a run has put it out on
 *  atproto (only then do other groups see it), with the lines that touch it. Opens the entry page. */
function OwnNoteRow({ note, lines, nameOf, asOf }: { note: OwnNote; lines: Line[]; nameOf: (id: string) => string; asOf: Date }) {
  const out = note.lane === 'published' && note.atUri !== null
  const lane = LANE_MARK[note.lane as keyof typeof LANE_MARK] ?? LANE_MARK.draft
  // Put forward (W2): where it stands, in a word, in place of its lane's; and the way to put it forward from its page.
  const standing = note.standing ?? { state: 'none' as const, proposal: null }
  const short = standingShort(standing)
  const offer = mayPutForward({ lane: note.lane, peer: null, reviewFirst: note.reviewFirst }, standing)
  return (
    <DataRow kind="note" icon={kindGlyph(note.type)} title={note.title} href={entryHref(note)} marks={[]}
      second={<>
        {out && note.updated && <span>since {shortDay(note.updated, asOf)}</span>}
        <ShelfLines id={note.id} lines={lines} nameOf={nameOf} />
      </>}
      trailing={out ? <StatusMark mark="done" label="In the collection" />
        : short ? <StatusMark mark={standing.state === 'awaiting' || standing.state === 'accepted' ? 'open' : 'closed'} label={short} />
          : <StatusMark mark={lane.mark} label={laneWord(note.lane as keyof typeof LANE_MARK, note.mark as { word: string } | null)} />}
      action={offer ? <ButtonLink small variant="ghost" href={`${entryHref(note)}#put-forward`}>Put forward</ButtonLink> : undefined} />
  )
}

/** /c/knowledge/across/<subject>, a shelf (W1, layout A): the group's own notes beside other groups' published notes on
 *  one subject, with the lines between them. Two columns, one on a phone. Members only; read-only. */
const CONNECTED = 'Other groups’ notes your library points to on this subject. Theirs, with their origin.'

/** What this library may do with another group's note (W3): Connect, or why not, or that it already points to it. */
function connectOf(n: TheirNote, onConnect: (n: TheirNote) => void): { actions?: ReactElement; why?: ReactElement } {
  if (n.connected) return { actions: <span className="faint">Connected</span> }
  if (n.connectable === false) return { why: <span className="shelf-why">{`${n.why ?? `${n.library} asks not to be connected.`} Read it on their side.`}</span> }
  return { actions: <Button small variant="ghost" onClick={() => onConnect(n)}>Connect</Button> }
}

/** Connected into your view (W3): the group's pointers on this subject, each with where it stands; Remove the pointer and
 *  Mark as seen stage their change to the connections file. Of a note the reading does not hold nothing says whose it is:
 *  its group may have asked to be left off. */
function ConnectedSection({ v, asOf, onSaid }: { v: ShelfView; asOf: Date; onSaid: (said: string) => void }) {
  const stage = useConnectedStage(v.file)
  const act = (fn: (text: string | null) => { text: string } | { error: string }) => () => {
    stage(fn).then(() => onSaid('Staged in your change. Apply or propose it from the tray: nothing is published.'), err => onSaid((err as Error).message))
  }
  const remove = (c: ConnectedRow) => <Button small variant="ghost" onClick={act(t => removeConnection(t, c.subject, c.shelf))}>Remove the pointer</Button>
  const message = (c: ConnectedRow): string => c.state === 'withdrawn'
    ? `Withdrawn: the index no longer holds it (read ${v.reading.readAt ? shortDay(v.reading.readAt, asOf) : 'last'}).`
    : c.state === 'nobody' ? `${c.library} now asks not to be connected, so it is no longer drawn here.`
      : 'Not read: the index is too old to say.'
  return (
    <Section label="Connected into your view" count={v.connected.length} note={CONNECTED}>
      <DataList label="Connected into your view">
        {v.connected.map(c => c.theirs
          ? (
            <TheirNoteRow key={c.subject} note={c.theirs} asOf={asOf}
              below={<>{c.state === 'changed' && <span className="faint">changed since you connected</span>}{c.note && <span className="shelf-why">{c.note}</span>}</>}
              actions={<>{c.state === 'changed' && c.theirs.cid && <Button small variant="ghost" onClick={act(t => markSeen(t, c.subject, c.shelf, c.theirs!.cid!))}>Mark as seen</Button>}{remove(c)}</>} />
          )
          : (
            <DataRow key={c.subject} kind="note" icon="book" title={message(c)} marks={[]}
              second={<span className="faint">{c.state === 'nobody' ? c.library : `Kept by ${c.by}, ${shortDay(c.at, asOf)}`}</span>}
              action={remove(c)} />
          ))}
      </DataList>
    </Section>
  )
}

export default function Shelf({ subject }: { subject: string }) {
  const read = useQuery({ queryKey: ['knowledge', 'across', subject], queryFn: () => api.knowledgeShelf(subject) })
  const [connecting, setConnecting] = useState<TheirNote | null>(null)
  const [said, setSaid] = useState<string | null>(null)
  if (read.isPending) return <div className="knowledge-page"><PageHead title={subject} /><Skeleton rows={4} shape="row" label={subject} /></div>
  if (read.error) return <div className="knowledge-page"><PageHead title={subject} /><Note state="error">{read.error.message}</Note></div>
  const v = read.data
  const r = v.reading
  const nameOf = namer(v)
  const note = ageNote(r)
  const theirCount = v.theirs.reduce((s, g) => s + g.notes.length, 0)
  const showTheirs = r.configured && r.state !== 'stopped'
  return (
    <div className="knowledge-page">
      <PageHead title={v.subject} meta={['Across groups', readLine(r)]}>
        <LibrarySwitch at="across" />
      </PageHead>
      {!v.configured && <Note state="empty">{v.reason}</Note>}
      {note && <Note state="notYet">{note}</Note>}
      {said && <Note state="notYet">{said}</Note>}
      {connecting && (
        <ConnectPanel note={connecting} shelf={v.subject} file={v.file}
          onDone={s => { setSaid(s); setConnecting(null) }} onCancel={() => setConnecting(null)} />
      )}
      <div className="shelf-cols">
        <Section label="Yours" count={v.yours.length} note={YOURS}>
          {v.yours.length === 0
            ? <Note state="empty">{`Your library has no notes on ${v.subject}.`}</Note>
            : <DataList label="Yours">{v.yours.map(n => <OwnNoteRow key={n.id} note={n} lines={v.lines} nameOf={nameOf} asOf={asOfReading(r)} />)}</DataList>}
        </Section>
        {showTheirs && (
          <Section label="Other groups" count={theirCount} note={OTHERS}>
            {theirCount === 0
              ? <Note state="empty">{`No other group the index reads has published on ${v.subject}.`}</Note>
              : (
                <DataList label="Other groups">
                  {v.theirs.flatMap(g => g.notes).map(n => {
                    const c = connectOf(n, x => { setSaid(null); setConnecting(x) })
                    return (
                      <TheirNoteRow key={n.uri} note={n} asOf={asOfReading(r)} actions={c.actions}
                        below={<>{c.why}<ShelfLines id={n.uri} lines={v.lines} nameOf={nameOf} /></>} />
                    )
                  })}
                </DataList>
              )}
          </Section>
        )}
      </div>
      {v.lines.length > 0 && <p className="meta shelf-legend">{LINES_LEGEND}</p>}
      {v.connected.length > 0 && <ConnectedSection v={v} asOf={asOfReading(r)} onSaid={setSaid} />}
    </div>
  )
}
