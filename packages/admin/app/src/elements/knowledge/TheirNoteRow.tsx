import type { ReactNode } from 'react'
import type { TheirNote } from '../../api.ts'
import { ButtonLink } from '../../design/Button.tsx'
import { StatusMark } from '../../design/StatusMark.tsx'
import { DataRow } from '../rows/DataRow.tsx'
import { dateWords } from './acrossWords.ts'

/** Another group's note as the window shows it (W1): the title, its group, its subject when asked, its honest date, and
 *  "Stated" (the group published it itself). It stays theirs: no copy here. When the note names its own page, a link opens
 *  it there; otherwise it says "no page named", its address on that phrase's hover. `below`: the lines under it.
 *  `asOf`: the day dates are said against (the index's reading): a year other than its own is spelled out. `actions`: what
 *  this library may do with it (Connect, W3), beside the link to its page. */
export function TheirNoteRow({ note, asOf, withSubject = false, below, actions }: { note: TheirNote; asOf: Date; withSubject?: boolean; below?: ReactNode; actions?: ReactNode }) {
  const date = dateWords(note.date, asOf)
  return (
    <DataRow kind="note" icon="book" title={note.title} marks={[]}
      second={<>
        <span className="shelf-org">{note.library}</span>
        {withSubject && note.subject && <span>{note.subject}</span>}
        {date && <span>{date}</span>}
        {!note.page && <span className="faint" title={note.uri}>no page named</span>}
        {below}
      </>}
      trailing={<StatusMark mark="done" label="Stated" />}
      action={note.page || actions
        ? <>{note.page && <ButtonLink small variant="ghost" href={note.page} external>Open on their site</ButtonLink>}{actions}</>
        : undefined} />
  )
}
