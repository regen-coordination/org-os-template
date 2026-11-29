import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../../api.ts'
import { Button } from '../../design/Button.tsx'
import { Note } from '../../design/Note.tsx'
import { announce } from '../../parts/live.tsx'

/** What the library lacks to work on its own (the no-developer round, L1), said where a member meets it, with one button.
 *  Absent when nothing is missing, or when it cannot be asked. The launcher has usually done this already. */
export function Needs({ may }: { may: boolean }) {
  const q = useQuery({ queryKey: ['knowledge', 'needs'], queryFn: api.knowledgeNeeds, retry: false })
  const qc = useQueryClient()
  const [busy, setBusy] = useState(false)
  const [why, setWhy] = useState<string | null>(null)
  if (!q.data?.library || q.data.missing.length === 0) return null
  const bring = async () => {
    setBusy(true); setWhy(null)
    try {
      const got = await api.knowledgeBring()
      if (got.why) setWhy(got.why)
      else announce('In place.')
      await qc.invalidateQueries({ queryKey: ['knowledge'] })
    } catch (err) { setWhy((err as Error).message) } finally { setBusy(false) }
  }
  return (
    <div className="note-block">
      <b>This library is missing something it needs to work on its own.</b>
      <Note state={why ? 'error' : 'empty'}>{why ?? 'The Hub has it, and can put it in place. Nothing is downloaded, and git sees no change.'}</Note>
      {may && <Button busy={busy ? 'Putting it in place…' : undefined} onClick={() => void bring()}>Put it in place</Button>}
    </div>
  )
}
