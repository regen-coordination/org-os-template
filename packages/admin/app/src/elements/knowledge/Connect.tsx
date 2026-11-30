import { useId, useState } from 'react'
import type { ConnectedFile, TheirNote } from '../../api.ts'
import { Button } from '../../design/Button.tsx'
import { Section } from '../../design/Section.tsx'
import { useActor } from '../../actor.ts'
import { useChanges } from '../../changes/useChanges.ts'
import { announce } from '../../parts/live.tsx'
import { CONNECTED_PATH, NOTE_MAX, addConnection } from '../../../../lib/workspace/connected.mjs'

/** Said once a connections change is staged. */
export const STAGED = 'Staged in your change. Apply or propose it from the tray: nothing is published.'

type Edit = (text: string | null) => { text: string } | { error: string }

/** Stage an edit of the connections file (W3) as the tray's file op. A file op already staged on it is built on — its text
 *  and the base it was staged against — so two connections before an apply are one op over the trunk's file. */
export function useConnectedStage(file: ConnectedFile): (edit: Edit) => Promise<void> {
  const ch = useChanges()
  return async edit => {
    const staged = (ch.view?.ops ?? []).find(o => o.op === 'file' && o.path === CONNECTED_PATH) as { text: string | null; base: string | null } | undefined
    const made = edit(staged ? staged.text : file.text)
    if ('error' in made) throw new Error(made.error)
    await ch.stage([{ op: 'file', path: CONNECTED_PATH, text: made.text, base: staged ? staged.base : file.base }])
    announce(STAGED)
  }
}

/** Connect (W3): the four lines that say what happens, an optional line on why it belongs here, and Add to my change. */
export function ConnectPanel({ note, shelf, file, onDone, onCancel }:
  { note: TheirNote; shelf: string; file: ConnectedFile; onDone: (said: string) => void; onCancel: () => void }) {
  const stage = useConnectedStage(file)
  const { actor } = useActor()
  const [why, setWhy] = useState('')
  const [busy, setBusy] = useState(false)
  const [refused, setRefused] = useState<string | null>(null)
  const id = useId()
  const add = async () => {
    setBusy(true)
    setRefused(null)
    try {
      const by = (actor as { id?: string } | null)?.id ?? 'unknown'
      await stage(text => addConnection(text, { subject: note.uri, seen: note.cid, shelf, ...(why.trim() ? { note: why.trim() } : {}), by, at: new Date().toISOString() }))
      onDone(STAGED)
    } catch (err) { setRefused((err as Error).message) } finally { setBusy(false) }
  }
  return (
    <Section label="Connect" note={note.title}>
      <div className="cn-panel">
        <p>{`It stays ${note.library}’s: your library keeps a pointer to it, not a copy.`}</p>
        <p>{`Stored in your group’s files (${CONNECTED_PATH}), through your change.`}</p>
        <p>Seen by your members, in this collection.</p>
        <p>Nothing is published.</p>
        <label className="meta" htmlFor={id}>Why it belongs here (optional)</label>
        <input id={id} className="input" maxLength={NOTE_MAX} value={why} onChange={e => setWhy(e.target.value)} autoComplete="off" />
        {refused && <p className="meta">{refused}</p>}
        <span className="kn-row">
          <Button primary onClick={() => void add()} disabled={busy}>{busy ? 'Staging…' : 'Add to my change'}</Button>
          <Button onClick={onCancel} disabled={busy}>Cancel</Button>
        </span>
      </div>
    </Section>
  )
}
