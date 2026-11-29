import { useState, type FormEvent } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../api.ts'
import { Button } from '../design/Button.tsx'
import { Note } from '../design/Note.tsx'
import { PageHead } from '../design/PageHead.tsx'
import { Section } from '../design/Section.tsx'
import { Needs } from '../elements/knowledge/Needs.tsx'
import { announce } from '../parts/live.tsx'
import { useCanWrite, useViewer } from '../viewAs/ViewAs.tsx'

const fileCount = (n: number) => `${n} ${n === 1 ? 'file is' : 'files are'}`

/** Close and publish (the no-developer round, L3): what would go out, note by note, with what stays home and why; the address
 *  the files will be served at; one button that closes and writes them into one folder; a download of exactly those; and a
 *  look at the address, when asked. Nothing is sent anywhere. */
export default function Publish() {
  const q = useQuery({ queryKey: ['knowledge', 'publication'], queryFn: api.knowledgePublication, retry: false })
  const qc = useQueryClient()
  const { viewer } = useViewer()
  const canWrite = useCanWrite()
  const [busy, setBusy] = useState<'publish' | 'address' | 'check' | null>(null)
  const [said, setSaid] = useState<string | null>(null)
  const [wrong, setWrong] = useState<string | null>(null)
  const [checked, setChecked] = useState<{ ok: boolean; lines: string[] } | null>(null)
  const [address, setAddress] = useState('')

  if (viewer.as === 'public') return <div className="knowledge-page"><PageHead title="Close and publish" /><Note state="empty">What a group publishes is decided by its members.</Note></div>
  if (q.isPending) return <div className="knowledge-page"><Note state="loading">Reading what would go out…</Note></div>
  if (q.error) return <div className="knowledge-page"><Note state="error">Couldn’t read it: {(q.error as Error).message}</Note></div>
  const v = q.data!
  const again = () => qc.invalidateQueries({ queryKey: ['knowledge'] })
  const act = async (what: 'publish' | 'address' | 'check', run: () => Promise<void>) => {
    setBusy(what); setWrong(null); setChecked(null)
    if (what !== 'check') setSaid(null)
    try { await run() } catch (err) { setWrong((err as Error).message) } finally { setBusy(null); if (what !== 'check') await again() }
  }
  const publish = () => act('publish', async () => {
    const got = await api.knowledgePublish(v.seen)
    const line = `${fileCount(got.files)} in the folder ${v.folder}. Nothing was sent.`
    setSaid(line); announce(line)
  })
  const save = (e: FormEvent) => { e.preventDefault(); void act('address', async () => { await api.knowledgeSetAddress(address.trim()); announce('The address is saved.') }) }
  const check = () => act('check', async () => { const got = await api.knowledgeCheckAddress(); setChecked(got); announce(got.lines.join(' ')) })
  const needsAddress = v.address.problem !== null
  const ready = v.refused === null && v.leftOut && !needsAddress

  return (
    <div className="knowledge-page">
      <PageHead title="Close and publish" meta={['your own files, in one folder']} />
      <Needs may={canWrite} />
      <p className="meta">{`This closes the round and writes the public files into the folder ${v.folder}, on this machine. Nothing is sent anywhere: putting them on a host is a step of yours.`}</p>
      {v.refused !== null && <Note state="notYet">{v.refused}</Note>}
      {!v.leftOut && v.refused === null && <Note state="notYet">{`Git would keep the folder ${v.folder} here. Put the line /${v.folder}/ in .gitignore, and commit that. Then the files can be written.`}</Note>}

      <Section label="Goes out" count={v.goes.length}>
        {v.goes.length === 0 && v.leaves.length === 0 ? <Note state="empty">No note may be shown yet. A note goes out once it is reviewed and put forward, or marked to be shown unreviewed.</Note> : (
          <ul>
            {v.goes.map(g => <li key={g.record}><span>{g.title}</span> <span className="meta">{g.kind}</span>{g.mark && <> <b>{g.mark}</b></>}{g.standing === 'new' && <> <span className="meta">New</span></>}</li>)}
            {v.leaves.map(l => <li key={l.title}><span>{l.title}</span> <span className="meta">No longer goes out</span></li>)}
          </ul>
        )}
      </Section>

      {needsAddress && (
        <Section label="The address">
          <p className="meta">{v.address.value === null ? 'The files carry the address they are served at, and whoever reads them believes it. Choose it before they are written: moving later breaks the links others hold.' : v.address.problem}</p>
          {canWrite && (
            <form className="wiz-field" onSubmit={save}>
              <label htmlFor="pub-address">The address these files will be served at</label>
              <input id="pub-address" className="input" type="text" inputMode="url" autoComplete="off" placeholder="https://library.example.org" value={address} onChange={e => setAddress(e.target.value)} />
              <Button type="submit" busy={busy === 'address' ? 'Saving…' : undefined} disabled={busy !== null && busy !== 'address'}>Save the address</Button>
            </form>
          )}
        </Section>
      )}

      {wrong && <Note state="error">{wrong}</Note>}
      {said && <p role="status">{said}</p>}
      {ready && (!canWrite ? null : v.may.direct
        ? <Button primary busy={busy === 'publish' ? 'Closing and writing…' : undefined} disabled={busy !== null && busy !== 'publish'} onClick={() => void publish()}>Close and write the public files</Button>
        : <Note state="notYet">{v.may.sentence}</Note>)}

      {v.written && (
        <Section label="The files" count={v.written.files}>
          <p className="meta">{v.address.value ? `They are meant for ${v.address.value}.` : 'They are in the folder.'} Upload everything in the download, the files that begin with a dot too. Never point a host at the library’s own folder: it holds your drafts.</p>
          <span className="kn-row">
            <a className="btn" href="/api/knowledge/publication/zip" download>Download the files</a>
            {canWrite && !needsAddress && <Button busy={busy === 'check' ? 'Reading it back…' : undefined} disabled={busy !== null && busy !== 'check'} onClick={() => void check()}>Check the address</Button>}
          </span>
          {checked && checked.lines.map(l => <Note key={l} state={checked.ok ? 'empty' : 'error'}>{l}</Note>)}
        </Section>
      )}

      <Section label="Stays home" count={v.stays.length}>
        {v.stays.length === 0 ? <Note state="empty">Every note goes out.</Note>
          : <ul>{v.stays.map(s => <li key={`${s.kind}/${s.title}`}><span>{s.title}</span> <span className="meta">{s.kind}</span> <span className="meta">{s.why}</span></li>)}</ul>}
      </Section>
    </div>
  )
}
