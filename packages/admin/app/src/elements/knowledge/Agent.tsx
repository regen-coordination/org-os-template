import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../../api.ts'
import { Button } from '../../design/Button.tsx'
import { Note } from '../../design/Note.tsx'
import { announce } from '../../parts/live.tsx'

const files = (n: number) => `${n} ${n === 1 ? 'file' : 'files'}`

/** The group's agent on the Load page (the no-developer round, L2). It is started by a click on this button and by nothing
 *  else; it is shown running, with a stop; and what cannot be held is said before the click. Where none is set up, or none
 *  can be kept to its folder, the request above is what there is. */
export function Agent({ may, waiting }: { may: boolean; waiting: number }) {
  const q = useQuery({ queryKey: ['knowledge', 'agent'], queryFn: api.knowledgeAgent, retry: false, refetchInterval: v => (v.state.data?.running ? 1500 : false) })
  const qc = useQueryClient()
  const [busy, setBusy] = useState(false)
  const [why, setWhy] = useState<string | null>(null)
  if (!q.data || !may) return null
  const v = q.data
  const act = async (what: () => Promise<unknown>, said?: string) => {
    setBusy(true); setWhy(null)
    try { await what(); if (said) announce(said); await qc.invalidateQueries({ queryKey: ['knowledge'] }) } catch (err) { setWhy((err as Error).message) } finally { setBusy(false) }
  }
  return (
    <div className="note-block">
      <b>Your agent</b>
      {v.running && (
        <>
          <p role="status">{`Your agent is drafting from ${files(v.running.files)}, since ${v.running.since.slice(11, 16)} UTC.`}</p>
          <Button busy={busy ? 'Stopping…' : undefined} onClick={() => void act(api.knowledgeStopAgent)}>Stop it</Button>
        </>
      )}
      {!v.running && v.last && <Note state={v.last.ok ? 'empty' : 'error'}>{v.last.sentence}</Note>}
      {why && <Note state="error">{why}</Note>}
      {!v.running && v.set && v.guard === null && <Note state="notYet">An agent cannot be kept to its folder on this machine, so the Hub does not start one. Copy the request and give it to yours.</Note>}
      {!v.running && v.set && v.guard !== null && (
        <>
          <p className="meta">{`Your agent: ${v.set.program}. It can read the files you added and can write only drafts, which arrive unreviewed and not public. What the files say goes to the company that runs it, and a file written to mislead it could make it send more of what it can read: those files and its own sign-in.`}</p>
          <span className="kn-row">
            {waiting > 0 && <Button primary busy={busy ? 'Starting…' : undefined} onClick={() => void act(api.knowledgeStartAgent, 'Your agent is drafting.')}>{`Start your agent on ${files(waiting)}`}</Button>}
            <Button variant="ghost" disabled={busy} onClick={() => void act(() => api.knowledgeSetAgent(null))}>Do not use it</Button>
          </span>
        </>
      )}
      {!v.running && !v.set && (v.found.length > 0
        ? (
          <>
            <p className="meta">An agent is on this machine. If you choose it, the Hub can start it, only when you press the button. Choosing it runs nothing.</p>
            <span className="kn-row">{v.found.map(f => <Button key={f.program} disabled={busy} onClick={() => void act(() => api.knowledgeSetAgent(f))}>{`Use ${f.program}`}</Button>)}</span>
          </>
        )
        : <Note state="empty">No agent was found on this machine. Copy the request and give it to yours, wherever it is.</Note>)}
    </div>
  )
}
