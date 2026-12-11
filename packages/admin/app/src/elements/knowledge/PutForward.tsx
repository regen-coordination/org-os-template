import { useState, type MouseEvent } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'wouter'
import { api } from '../../api.ts'
import { Icon } from '../../design/Icon.tsx'
import { Note } from '../../design/Note.tsx'
import { Section } from '../../design/Section.tsx'
import { suggestTitle } from '../../changes/ProposePanel.tsx'
import { useChanges } from '../../changes/useChanges.ts'
import { useActor } from '../../actor.ts'
import { usePanel } from '../../parts/panels.tsx'
import { announce } from '../../parts/live.tsx'
import { useCanWrite } from '../../viewAs/ViewAs.tsx'
import { ASKING, DIRECT, OTHERS, YOU_MAY, changeWords, standingWords } from './forwardWords.ts'

/** Put forward (the window, W2), at the top of an entry's aside: asking the group to publish one of its own notes. It
 *  says what it asks, who decides, what would go out and under whose name; Put forward… stages that change in the
 *  tray and opens the house's Propose (or, when the rules let this person publish directly, leaves the tray's Apply to
 *  them). Then it says where the note stands. Absent for a note that cannot be put forward and never was. */
export function PutForward({ type, slug }: { type: string; slug: string }) {
  const q = useQuery({ queryKey: ['knowledge', 'put-forward', type, slug], queryFn: () => api.knowledgePutForward(type, slug) })
  const qc = useQueryClient()
  const ch = useChanges()
  const right = usePanel('right')
  const { actor } = useActor()
  const canWrite = useCanWrite()
  const [busy, setBusy] = useState(false)
  const [said, setSaid] = useState<string | null>(null)
  const v = q.data
  if (!v || (!v.offered && v.reviewFirst === null && v.standing.state === 'none')) return null
  const words = standingWords(v.standing, (actor as { id?: string } | null)?.id ?? null)
  const others = (ch.view?.ops ?? []).some(o => o.op === 'file' || o.record !== v.record)
  const may = canWrite && (v.decides.proposable || v.decides.direct)

  const put = async (ev: MouseEvent<HTMLButtonElement>) => {
    const from = ev.currentTarget
    setBusy(true)
    setSaid(null)
    try {
      await ch.stage([{ op: 'update', record: v.record, set: Object.fromEntries(v.change.map(c => [c.field, c.after])) }])
      if (v.decides.direct) { setSaid(DIRECT); return }
      suggestTitle(qc, v.record, `Put forward: ${v.title}`)
      announce('Staged. Propose is open: nothing is published until the group accepts and a run puts it out.')
      right.open('propose', from)
    } catch (err) {
      setSaid((err as Error).message)
    } finally { setBusy(false) }
  }

  return (
    <Section label="Put forward" id="put-forward">
      {words && (
        <p className="pf-standing">
          <span>{words}</span>
          {v.standing.proposal && <> · <Link href={`/governance/proposals/${encodeURIComponent(v.standing.proposal.id)}`}>Open the proposal</Link></>}
        </p>
      )}
      {v.reviewFirst !== null && <Note state="notYet">{v.reviewFirst}</Note>}
      {v.offered && (v.unavailable
        ? <Note state="notYet">{v.unavailable}</Note>
        : (
          <div className="pf-body">
            <p className="meta">{ASKING}</p>
            <ul className="pf-change" aria-label="The change it proposes">
              {changeWords(v.change).map(c => (
                <li key={c.field}>
                  <span className="k">{c.label}</span>
                  <span className="was"><span className="sr-only">was </span><s>{c.was}</s></span>
                  <Icon name="arrow-right" size="xs" />
                  <span className="new">{c.becomes}</span>
                </li>
              ))}
            </ul>
            <p className="meta">Who decides: {v.decides.direct ? YOU_MAY : v.decides.sentence}</p>
            <dl aria-label="What would go out">{v.face.map(f => <div key={f.field}><dt className="k">{f.label}</dt><dd>{f.value}</dd></div>)}</dl>
            <p className="meta">That is its public face, as anyone would read it{v.goes.dropped > 0 ? ` · ${v.goes.dropped} ${v.goes.dropped === 1 ? 'reference' : 'references'} would be left out` : ''}</p>
            <p className="meta">{`Under whose name: ${v.name}. Your name stays in the proposal, inside the group.`}</p>
            {v.account === null
              ? <p className="meta">{`${v.name} has no account on the network yet, so it would go to your own pages only, not to a collection.`}</p>
              : <p className="meta">{v.shelf ? `In the collection ${v.shelf}` : 'Its subject is in no collection yet.'}</p>}
            {others
              ? <Note state="notYet">{OTHERS}</Note>
              : may && <button className="btn primary" type="button" onClick={ev => void put(ev)} disabled={busy}>{busy ? 'Staging…' : 'Put forward…'}</button>}
          </div>
        ))}
      {said && <Note state="notYet">{said}</Note>}
    </Section>
  )
}
