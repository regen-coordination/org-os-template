import { useState, type ChangeEvent } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'wouter'
import { api, isKnownActor, type LoadingOrder } from '../api.ts'
import { useActor } from '../actor.ts'
import { Button } from '../design/Button.tsx'
import { Note } from '../design/Note.tsx'
import { PageHead } from '../design/PageHead.tsx'
import { Section } from '../design/Section.tsx'
import { Needs } from '../elements/knowledge/Needs.tsx'
import { announce } from '../parts/live.tsx'
import { useCanWrite, useViewer } from '../viewAs/ViewAs.tsx'
import { MAX_BYTES } from '../../../lib/workspace/loading.mjs'

const STATE: Record<LoadingOrder['state'], string> = { waiting: 'Waiting for your agent', drafting: 'Being drafted', drafted: 'Drafted', taken: 'Taken in', refused: 'Set aside' }
const drafts = (n: number) => `${n} ${n === 1 ? 'draft' : 'drafts'}`
const titleOf = (o: LoadingOrder) => `${o.source.replace(/^sources\//, '')}${o.part ? `, part ${o.part.replace('/', ' of ')}` : ''}`

/** Loading a library (library L4): files are added on this machine, an agent of the member's drafts notes from them, and a
 *  member takes the drafts in. The Hub starts no agent and reads no address; everything arrives unreviewed and not public. */
export default function Load() {
  const q = useQuery({ queryKey: ['knowledge', 'loading'], queryFn: api.knowledgeLoading })
  const qc = useQueryClient()
  const { actor } = useActor()
  const { viewer } = useViewer()
  const may = useCanWrite() && actor !== null && actor !== undefined && isKnownActor(actor)
  const [busy, setBusy] = useState<string | null>(null)
  const [said, setSaid] = useState<{ lines: string[]; error: boolean; taken?: boolean } | null>(null)

  if (viewer.as === 'public') return <div className="knowledge-page"><PageHead title="Load" /><Note state="empty">What a group loads is its own.</Note></div>
  if (q.isPending) return <div className="knowledge-page"><Note state="loading">Reading what is there to draft…</Note></div>
  if (q.error) return <div className="knowledge-page"><Note state="error">Couldn’t read it: {(q.error as Error).message}</Note></div>
  const v = q.data!

  const add = async (e: ChangeEvent<HTMLInputElement>) => {
    const picked = [...(e.target.files ?? [])]
    setBusy('add'); setSaid(null)
    try {
      const small = picked.filter(f => f.size <= MAX_BYTES)
      const lines = picked.filter(f => f.size > MAX_BYTES).map(f => `"${f.name}" is over 1 MB. Nothing was added.`)
      if (small.length > 0) {
        const got = await api.knowledgeAddFiles(await Promise.all(small.map(async f => ({ name: f.name, text: await f.text() }))))
        if (got.already.length > 0) lines.unshift(`Already here: ${got.already.join(', ')}.`)
        if (got.added.length > 0) lines.unshift(`Added: ${got.added.join(', ')}.`)
        lines.push(...got.refused)
      }
      setSaid({ lines, error: false }); announce(lines.join(' '))
      await qc.invalidateQueries({ queryKey: ['knowledge', 'loading'] })
    } catch (err) { setSaid({ lines: [(err as Error).message], error: true }) } finally { setBusy(null) }
  }
  const take = async (o: LoadingOrder) => {
    setBusy(o.id); setSaid(null)
    try {
      const { notes } = await api.knowledgeTakeIn(o.id)
      const line = `${notes.length} ${notes.length === 1 ? 'note is' : 'notes are'} in the library, unreviewed. Nothing of ${notes.length === 1 ? 'it' : 'them'} is public.`
      setSaid({ lines: [line], error: false, taken: true }); announce(line)
      await qc.invalidateQueries({ queryKey: ['knowledge'] })
    } catch (err) { setSaid({ lines: [(err as Error).message], error: true }) } finally { setBusy(null) }
  }

  return (
    <div className="knowledge-page">
      <PageHead title="Load" meta={['files in, drafts out, nothing public']} />
      {v.configured && <Needs may={may} />}
      {!v.configured && <Note state="empty">{v.reason ?? 'This instance has no knowledge library yet.'}</Note>}
      {v.configured && (v.leftOut
        ? <p className="meta">Add text files (.md, .txt, .csv; 1 MB each). They stay on this machine, out of git. The Hub starts no agent: you give yours what each file says below, and take in what it drafts. Every draft arrives unreviewed.</p>
        : <div className="note-block"><b>Git would keep added files here.</b><Note state="empty">Put the lines sources/ and .workorders/ in .gitignore, and commit that. Then files can be added.</Note></div>)}
      {v.configured && v.reason && <Note state="error">{v.reason}</Note>}
      {may && v.configured && v.leftOut && (
        <div className="wiz-field">
          <label htmlFor="load-files">Add files</label>
          <input id="load-files" className="input" type="file" multiple accept=".md,.markdown,.txt,.csv" disabled={busy !== null} onChange={e => void add(e)} />
        </div>
      )}
      {said && (
        <div className="note-block">
          {said.lines.map(l => <Note key={l} state={said.error ? 'error' : 'empty'}>{l}</Note>)}
          {said.taken && <Link href="/c/knowledge/review">Review them</Link>}
        </div>
      )}
      {v.orders.length > 0 && (
        <Section label="Files" count={v.orders.length}>
          {v.orders.map(o => (
            <article className="note-block" key={o.id}>
              <h3>{titleOf(o)}</h3>
              <p className="meta">{STATE[o.state]}</p>
              {o.problems.map(p => <Note key={p} state="error">{p}</Note>)}
              {(o.state === 'waiting' || o.state === 'drafting' || o.problems.length > 0) && <><p className="meta">What to give your agent</p><pre className="wiz-log">{o.ask}</pre></>}
              {may && o.state === 'drafted' && o.drafts > 0 && (
                <Button busy={busy === o.id ? 'Taking them in…' : undefined} disabled={busy !== null && busy !== o.id} onClick={() => void take(o)}>{`Take ${drafts(o.drafts)} in`}</Button>
              )}
            </article>
          ))}
        </Section>
      )}
    </div>
  )
}
