import { FieldRow, FieldTable } from '../design/FieldRow.tsx'
import { GroupHead } from './GroupHead.tsx'
import { RefName } from './Organisations.tsx'
import { homeRefOf, type DocumentKind, type PortalDocument, type PortalOrganisation, type PortalProject } from './portal.ts'
import { RecordRow, RecordRows, useOpenFromHash } from './RecordRow.tsx'

const slugOf = (id: string) => id.slice(id.indexOf('/') + 1)
const access = (d: PortalDocument) => (d.access === 'open' ? 'open' : 'group only')
/** A link as the record shows it: without its scheme, "www." or a trailing slash. */
const linkText = (u: string) => u.replace(/^https?:\/\//i, '').replace(/^www\./i, '').replace(/\/$/, '')

/** A document that names what it is of by that thing's own title ("Toolkit master doc" of "Toolkit master doc", or of
 *  its first words) says nothing by printing it. */
const selfReference = (d: PortalDocument) => {
  const name = d.of?.name.trim().toLowerCase()
  if (!name) return false
  const title = d.title.trim().toLowerCase()
  return title === name || (title.startsWith(name) && /[^\p{L}\p{N}]/u.test(title.charAt(name.length)))
}

/** The kinds, in the section's order, each with its group's heading (ruling R40). */
export const DOC_KINDS: readonly { kind: DocumentKind; name: string }[] = [
  { kind: 'doc', name: 'Docs' }, { kind: 'notes', name: 'Notes' }, { kind: 'dataset', name: 'Datasets' },
  { kind: 'repo', name: 'Repositories' }, { kind: 'board', name: 'Boards' }, { kind: 'site', name: 'Sites' },
]

interface Group { kind: DocumentKind; name: string; documents: PortalDocument[] }

/** The documents grouped by kind (ruling R40), in `DOC_KINDS`' order, a kind with none left out. Inside a kind: what is
 *  the own of each organisation `first` names (the portal's settings: the RKC's, then Reeds Cooperations'), or its
 *  projects' (a project homed in it or in its own list), in `first`'s order; then the rest A–Z by the title of what they
 *  are of, then those of nothing; in the model's order within each. */
export function docGroups(documents: PortalDocument[], projects: PortalProject[] = [], organisations: PortalOrganisation[] = [], first: readonly string[] = []): Group[] {
  const homes = new Map(projects.map(p => [p.id, homeRefOf(p.home)?.id ?? null]))
  const listed = (org: string, id: string) => organisations.find(o => o.id === org)?.projects.includes(id) ?? false
  const ofOrg = (org: string, id: string) => id === org || homes.get(id) === org || listed(org, id)
  const rest = first.length
  const rank = (d: PortalDocument) => {
    if (!d.of) return rest + 1
    const at = first.findIndex(org => ofOrg(org, d.of!.id))
    return at < 0 ? rest : at
  }
  const sorted = documents.map((d, i) => ({ d, i, r: rank(d) }))
    .sort((a, b) => a.r - b.r || (a.r === rest ? a.d.of!.name.localeCompare(b.d.of!.name) : 0) || a.i - b.i)
    .map(x => x.d)
  return DOC_KINDS.map(k => ({ ...k, documents: sorted.filter(d => d.kind === k.kind) })).filter(g => g.documents.length > 0)
}

/** Docs & artifacts: the documents, boards and repositories the work lives in, grouped by kind (a small heading with its
 *  count per kind), as record rows — its kind's glyph, its title over its kind and what it is of (not when that is the
 *  document's own title); in the members' preview, "open" or "group only" at its end. Open, its record: its kind, its
 *  access, what it belongs to, its line and its link. The public view holds only the open ones (`confirmedOnly`). Each
 *  row is at its anchor (`document-<slug>`), each kind's group at its own (`docs-<kind>`: the board's card of a kind). */
export function Docs({ documents, projects = [], organisations = [], first = [], anchors, members }: {
  documents: PortalDocument[]; projects?: PortalProject[]; organisations?: PortalOrganisation[]
  /** Whose documents come first (`docGroups`). */
  first?: readonly string[]; anchors: Set<string>; members: boolean
}) {
  useOpenFromHash()
  return <>
    {docGroups(documents, projects, organisations, first).map(g => (
      <div key={g.kind} id={`docs-${g.kind}`} data-group={g.kind}>
        <GroupHead head={g.name} n={g.documents.length} />
        <RecordRows label={`Docs and artifacts: ${g.name}`}>
          {g.documents.map(d => {
            const of = d.of && !selfReference(d) ? d.of : undefined
            return (
              <RecordRow key={d.id} id={`document-${slugOf(d.id)}`} kind={d.kind} title={d.title}
                sub={<><span>{d.kind}</span>{of && <span>of {of.name}</span>}</>}
                end={members ? <span className="portal-pill">{access(d)}</span> : undefined}>
                <div className="portal-rec">
                  {d.line && <p className="portal-rec-line">{d.line}</p>}
                  <FieldTable label={`${d.title}, its record`}>
                    <FieldRow label="Kind">{d.kind}</FieldRow>
                    <FieldRow label="Access">{access(d)}</FieldRow>
                    {(of || !d.of) && <FieldRow label="Of">{of ? <RefName to={of} anchors={anchors} /> : <span className="portal-faint">nothing named</span>}</FieldRow>}
                    <FieldRow label="Link"><a href={d.url}>{linkText(d.url)}</a></FieldRow>
                  </FieldTable>
                </div>
              </RecordRow>
            )
          })}
        </RecordRows>
      </div>
    ))}
  </>
}
