import { useState, type ChangeEvent } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'wouter'
import { api, isKnownActor, type LoadingOrder } from '../api.ts'
import { useActor } from '../actor.ts'
import { Button } from '../design/Button.tsx'
import { Note } from '../design/Note.tsx'
import { PageHead } from '../design/PageHead.tsx'
import { Section } from '../design/Section.tsx'
import { Agent } from '../elements/knowledge/Agent.tsx'
import { Needs } from '../elements/knowledge/Needs.tsx'
import { announce } from '../parts/live.tsx'
import { useCanWrite, useViewer } from '../viewAs/ViewAs.tsx'
import { MAX_BYTES } from '../../../lib/workspace/loading.mjs'

const STATE: Record<LoadingOrder['state'], string> = { waiting: 'Not asked for yet', drafting: 'Asked for', drafted: 'Drafted', taken: 'Taken in', refused: 'Set aside' }
const drafts = (n: number) => `${n} ${n === 1 ? 'draft' : 'drafts'}`
const titleOf = (o: LoadingOrder) => `${o.source.replace(/^sources\//, '')}${o.part ? `, part ${o.part.replace('/', ' of ')}` : ''}`

/** Loading a library (library L4; the no-developer round, L2): files are added on this machine, an agent drafts notes from
 *  them, and a member takes the drafts in. One button asks for all that waits; the request is copied, or the group's own agent
 *  is started by a click. Nobody lists, claims or marks anything; everything arrives unreviewed and not public. */
export default function Load() {
  const q = useQuery({ queryKey: ['knowledge', 'loading'], queryFn: api.knowledgeLoading })
  const qc = useQueryClient()
  const { actor } = useActor()
  const { viewer } = useViewer()
  const may = useCanWrite() && actor !== null && actor !== undefined && isKnownActor(actor)
  const [busy, setBusy] = useState<string | null>(null)
  const [wrong, setWrong] = useState<string[]>([])
  const [copied, setCopied] = useState<string | null>(null)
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
  /** One set after another: each is a commit of its own, and one that is refused does not stop the others. */
  const take = async (sets: LoadingOrder[]) => {
    setBusy(sets.length > 1 ? 'all' : sets[0]!.id); setSaid(null); setWrong([])
    let notes = 0
    const refused: string[] = []
    for (const o of sets) {
      try { notes += (await api.knowledgeTakeIn(o.id)).notes.length } catch (err) { refused.push(sets.length > 1 ? `${titleOf(o)}: ${(err as Error).message}` : (err as Error).message) }
    }
    if (notes > 0) {
      const line = `${notes} ${notes === 1 ? 'note is' : 'notes are'} in the library, unreviewed. Nothing of ${notes === 1 ? 'it' : 'them'} is public.`
      setSaid({ lines: [line], error: false, taken: true }); announce(line)
    }
    setWrong(refused)
    await qc.invalidateQueries({ queryKey: ['knowledge'] })
    setBusy(null)
  }
  const ask = async () => {
    setBusy('ask'); setSaid(null); setWrong([]); setCopied(null)
    try { await api.knowledgeAsk(); announce('The request is ready.'); await qc.invalidateQueries({ queryKey: ['knowledge', 'loading'] }) } catch (err) { setWrong([(err as Error).message]) } finally { setBusy(null) }
  }
  const copy = async (text: string) => {
    try { await navigator.clipboard.writeText(text); setCopied('Copied.'); announce('Copied.') } catch { setCopied('The browser did not let it be copied. Select the text and copy it.') }
  }
  const waiting = v.orders.filter(o => o.state === 'waiting')
  const out = v.orders.filter(o => o.state === 'drafting' || (o.state === 'drafted' && o.problems.length > 0))
  const ready = v.orders.filter(o => o.state === 'drafted' && o.drafts > 0)
  const n = (list: LoadingOrder[]) => { const k = new Set(list.map(o => o.source)).size; return `${k} ${k === 1 ? 'file' : 'files'}` }

  return (
    <div className="knowledge-page">
      <PageHead title="Load" meta={['files in, drafts out, nothing public']} />
      {v.configured && <Needs may={may} />}
      {!v.configured && <Note state="empty">{v.reason ?? 'This instance has no knowledge library yet.'}</Note>}
      {v.configured && (v.leftOut
        ? <p className="meta">Add text files (.md, .txt, .csv; 1 MB each). They stay on this machine, out of git. Then ask for drafts. The Hub starts no agent by itself. Every draft arrives unreviewed.</p>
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
      {wrong.map(l => <Note key={l} state="error">{l}</Note>)}
      {may && waiting.length > 0 && <Button primary busy={busy === 'ask' ? 'Asking…' : undefined} disabled={busy !== null && busy !== 'ask'} onClick={() => void ask()}>{`Ask for drafts from ${n(waiting)}`}</Button>}
      {v.request !== null && out.length > 0 && (
        <Section label="The request">
          <p className="meta">An agent that works in this library’s folder finds it in .workorders/REQUEST.md. For one that does not, copy it.</p>
          <pre className="wiz-log">{v.request}</pre>
          <span className="kn-row">
            <Button onClick={() => void copy(v.request!)}>Copy the request</Button>
            {may && waiting.length === 0 && <Button variant="ghost" disabled={busy !== null} onClick={() => void ask()}>{`Ask again for ${n(out)}`}</Button>}
          </span>
          {copied && <Note state={copied === 'Copied.' ? 'empty' : 'notYet'}>{copied}</Note>}
        </Section>
      )}
      {v.configured && v.leftOut && v.orders.length > 0 && <Agent may={may} waiting={new Set([...waiting, ...out].map(o => o.source)).size} />}
      {may && ready.length > 1 && <Button busy={busy === 'all' ? 'Taking them in…' : undefined} disabled={busy !== null && busy !== 'all'} onClick={() => void take(ready)}>{`Take all ${drafts(ready.reduce((k, o) => k + o.drafts, 0))} in`}</Button>}
      {v.orders.length > 0 && (
        <Section label="Files" count={v.orders.length}>
          {v.orders.map(o => (
            <article className="note-block" key={o.id}>
              <h3>{titleOf(o)}</h3>
              <p className="meta">{STATE[o.state]}</p>
              {o.problems.map(p => <Note key={p} state="error">{p}</Note>)}
              {may && o.state === 'drafted' && o.drafts > 0 && (
                <Button busy={busy === o.id ? 'Taking them in…' : undefined} disabled={busy !== null && busy !== o.id} onClick={() => void take([o])}>{`Take ${drafts(o.drafts)} in`}</Button>
              )}
            </article>
          ))}
        </Section>
      )}
    </div>
  )
}
