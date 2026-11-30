import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'wouter'
import { api, isKnownActor, type ReviewNote } from '../api.ts'
import { useActor } from '../actor.ts'
import { useChanges } from '../changes/useChanges.ts'
import { Button } from '../design/Button.tsx'
import { Choice } from '../design/inputs/index.ts'
import { Note } from '../design/Note.tsx'
import { PageHead } from '../design/PageHead.tsx'
import { Section } from '../design/Section.tsx'
import { announce } from '../parts/live.tsx'
import { useCanWrite, useViewer } from '../viewAs/ViewAs.tsx'
import { VERDICTS, sittingOps } from '../../../lib/workspace/review.mjs'
import { entryHref } from './Commons.tsx'

const SOURCELESS = 'It names no link that others can open, so it would go out as unreviewed and not as traced.'
const answers = (n: number) => `${n} ${n === 1 ? 'answer' : 'answers'}`

/** The review sitting (library L3): the notes awaiting a person, by the source they came from, each with its own answer.
 *  Nothing is ticked in advance and nothing answers for several notes (LD-2026-055). The answers go into the member's
 *  change in one step; applying or proposing it is the change's own page, under the group's rules. */
export default function Review() {
  const q = useQuery({ queryKey: ['knowledge', 'review'], queryFn: api.knowledgeReview })
  const ch = useChanges()
  const { actor } = useActor()
  const { viewer } = useViewer()
  const may = useCanWrite() && actor !== null && actor !== undefined && isKnownActor(actor)
  const [given, setGiven] = useState<Record<string, { verdict: string; version: string }>>({})
  const [busy, setBusy] = useState(false)
  const [said, setSaid] = useState<{ text: string; done: boolean } | null>(null)

  if (viewer.as === 'public') return <div className="knowledge-page"><PageHead title="Review" /><Note state="empty">What waits for review is the group’s own.</Note></div>
  if (q.isPending) return <div className="knowledge-page"><Note state="loading">Reading what waits for review…</Note></div>
  if (q.error) return <div className="knowledge-page"><Note state="error">Couldn’t read the queue: {(q.error as Error).message}</Note></div>
  const v = q.data!
  const notes = [...v.groups.flatMap(g => g.notes), ...v.answered]
  // An answer is to the text it was given on: one drawn again with other text has none.
  const verdictOf = (n: ReviewNote): string | null => (given[n.record]?.version === n.version ? given[n.record]!.verdict : null)
  const who = may && 'id' in actor ? actor.id : ''
  const ops = who === '' ? [] : sittingOps(notes.map(n => ({ record: n.record, verdict: verdictOf(n) })), { by: who, day: new Date().toISOString().slice(0, 10) })

  const put = async () => {
    setBusy(true); setSaid(null)
    try {
      // The tray takes a note as it is when staged, so a note that moved since it was read would carry an answer to words
      // nobody read: the queue is read again, and only notes still as they were read are answered.
      const again = (await q.refetch({ throwOnError: true })).data!
      const now = new Map([...again.groups.flatMap(g => g.notes), ...again.answered].map(n => [n.record, n.version]))
      const moved = notes.filter(n => ops.some(o => o.record === n.record) && now.get(n.record) !== n.version)
      const still = ops.filter(o => !moved.some(n => n.record === o.record))
      // And each says what its note was read as: the Hub refuses it where the note moved between that reading and this.
      const read = new Map(notes.map(n => [n.record, n.version]))
      if (still.length > 0) await ch.stage(still.map(o => ({ ...o, read: read.get(o.record)! })))
      const put = still.length > 0 ? `${answers(still.length)} ${still.length === 1 ? 'is' : 'are'} in your change. Nothing is written until you apply or propose it.` : ''
      const text = [put, ...moved.map(n => `${n.title} changed since you read it, so your answer on it was not put in: read it again.`)].filter(Boolean).join(' ')
      setSaid({ text, done: still.length > 0 }); setGiven({}); announce(text)
    } catch (err) { setSaid({ text: (err as Error).message, done: false }) } finally { setBusy(false) }
  }

  return (
    <div className="knowledge-page">
      <PageHead title="Review" meta={[v.count === 1 ? '1 note waits for a person' : `${v.count} notes wait for a person`]} />
      {!v.configured && <Note state="empty">{v.reason ?? 'This instance has no knowledge library yet.'}</Note>}
      {v.configured && v.count === 0 && <Note state="empty">Nothing is waiting for a person.</Note>}
      {v.groups.map(g => (
        <Section key={g.source ?? ''} label={g.source ?? 'No source named'} count={g.notes.length}>
          {g.notes.map(n => <One key={n.record} note={n} may={may} verdict={verdictOf(n)}
            onAnswer={id => { setSaid(null); setGiven(x => ({ ...x, [n.record]: { verdict: id, version: n.version } })) }} />)}
        </Section>
      ))}
      {v.answered.length > 0 && (
        <Section label="Answered before, not reviewed" count={v.answered.length}>
          <p className="meta">An agent wrote these, and they say so wherever they are shown. They are not asked again; answer one here if you have now read it.</p>
          {v.answered.map(n => <One key={n.record} note={n} may={may} verdict={verdictOf(n)} before={VERDICTS.find(x => x.id === n.maturity)?.label}
            onAnswer={id => { setSaid(null); setGiven(x => ({ ...x, [n.record]: { verdict: id, version: n.version } })) }} />)}
        </Section>
      )}
      {said && (
        <div className="note-block">
          <Note state={said.done ? 'empty' : 'error'}>{said.text}</Note>
          {said.done && <Link href="/changes">Open your change</Link>}
        </div>
      )}
      {may && notes.length > 0 && (
        <div className="kn-row">
          <Button primary disabled={ops.length === 0} busy={busy ? 'Putting them in…' : undefined} onClick={() => void put()}>{`Put ${answers(ops.length)} in your change`}</Button>
        </div>
      )}
    </div>
  )
}

/** One note, whole, and its own answer. */
function One({ note: n, may, verdict, before, onAnswer }: { note: ReviewNote; may: boolean; verdict: string | null; before?: string; onAnswer: (id: string) => void }) {
  return (
    <article className="note-block">
      <h3>{n.title}</h3>
      <p className="meta">{n.drafted ? 'An agent drafted it. ' : ''}{before ? `Answered: ${before}` : n.why} · <Link href={entryHref(n)}>Open the entry</Link></p>
      <dl>{n.fields.map(f => <div key={f.field}><dt className="k">{f.label}</dt><dd>{f.value}</dd></div>)}</dl>
      {may && (
        <fieldset className="wiz-doors">
          <legend className="sr-only">{`Your answer on ${n.title}`}</legend>
          {VERDICTS.map(x => <Choice key={x.id} type="card" name={n.record} checked={verdict === x.id} label={x.label} hint={x.id === 'source-linked' && n.sourceless ? `${x.help} ${SOURCELESS}` : x.help} onChange={() => onAnswer(x.id)} />)}
        </fieldset>
      )}
    </article>
  )
}
