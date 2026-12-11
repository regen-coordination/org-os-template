import { useQuery } from '@tanstack/react-query'
import { api } from '../api.ts'
import { Note } from '../design/Note.tsx'
import { PageHead } from '../design/PageHead.tsx'
import { Section } from '../design/Section.tsx'
import { Skeleton } from '../design/Skeleton.tsx'
import { DataList } from '../elements/rows/DataList.tsx'
import { DataRow } from '../elements/rows/DataRow.tsx'
import { LibrarySwitch } from '../elements/knowledge/LibrarySwitch.tsx'
import { TheirNoteRow } from '../elements/knowledge/TheirNoteRow.tsx'
import { NO_ORDER, ageNote, asOfReading, countsLine, readLine, subjectHref } from '../elements/knowledge/acrossWords.ts'

const SUBJECTS = 'The subjects as the groups already name them. Ones your library has notes on come first.'
const LATELY = 'The newest notes from the accounts the index reads, on any subject, by the date each note gives, else the day the index first read it. Not a feed: nothing to follow, nothing to set.'

/** /c/knowledge/across, the window's way in (W1): what other groups know, subject by subject, beside what this group
 *  knows, and the newest notes the index read. Members only; read-only; nothing here is sent anywhere. */
export default function Across() {
  const read = useQuery({ queryKey: ['knowledge', 'across'], queryFn: api.knowledgeAcross })
  if (read.isPending) return <div className="knowledge-page"><PageHead title="Across groups" /><Skeleton rows={4} shape="row" label="Across groups" /></div>
  if (read.error) return <div className="knowledge-page"><PageHead title="Across groups" /><Note state="error">{read.error.message}</Note></div>
  const v = read.data
  const r = v.reading
  const who = v.instance ?? 'your group'
  const note = ageNote(r)
  return (
    <div className="knowledge-page">
      <PageHead title="Across groups"
        about={`What other groups know, subject by subject, beside what ${who} knows. Read from what each group published.`}
        meta={['Knowledge', r.configured && `the index reads ${r.accounts} ${r.accounts === 1 ? 'account' : 'accounts'}`, readLine(r)]}>
        <LibrarySwitch at="across" />
      </PageHead>
      {!v.configured && <Note state="empty">{v.reason}</Note>}
      {note && <Note state="notYet">{note}</Note>}
      {v.configured && (
        <Section label="Subjects" count={v.subjects.length} note={SUBJECTS}>
          {v.subjects.length === 0
            ? <Note state="empty">No note on either side names a subject yet.</Note>
            : (
              <DataList label="Subjects">
                {v.subjects.map(s => (
                  <DataRow key={s.subject} kind="subject" icon="book" title={s.subject} href={subjectHref(s.subject)} marks={[]}
                    second={<span>{countsLine(s)}</span>} trailing={<span className="faint">open</span>} />
                ))}
              </DataList>
            )}
        </Section>
      )}
      {r.configured && r.state !== 'stopped' && (
        <Section label="Published lately" count={v.lately.items.length} note={LATELY}>
          {!v.lately.ordered
            ? <Note state="notYet">{NO_ORDER}</Note>
            : v.lately.items.length === 0
              ? <Note state="empty">No group the index reads has published a note yet.</Note>
              : <DataList label="Published lately">{v.lately.items.map(n => <TheirNoteRow key={n.uri} note={n} asOf={asOfReading(r)} withSubject />)}</DataList>}
        </Section>
      )}
    </div>
  )
}
