import { FieldRow, FieldTable } from '../design/FieldRow.tsx'
import { StatusMark } from '../design/StatusMark.tsx'
import { GroupHead } from './GroupHead.tsx'
import { RefName } from './Organisations.tsx'
import { portalDate, showsUnconfirmed, toCheck, type PortalModel, type PortalTool } from './portal.ts'
import { RecordRow, RecordRows, projectMark, useOpenFromHash, type RowMark } from './RecordRow.tsx'

/** A link as the record shows it: without its scheme, "www." or a trailing slash. */
const linkText = (u: string) => u.replace(/^https?:\/\//i, '').replace(/^www\./i, '').replace(/\/$/, '')
/** An outside tool: a `tool` entry (Gardens, Safe…), not one of the network's projects. */
const outside = (t: PortalTool) => t.id.startsWith('tool/')

/** A tool's one unconfirmed state, in the members' view and the preview: a network project waits on what its project
 *  row says it waits on (`projectMark`); an outside tool on its review. */
const toolMark = (t: PortalTool, members: boolean, model: PortalModel): RowMark | null => (outside(t)
  ? (members && !t.confirmed ? { mark: 'draft', label: 'not yet confirmed' } : null)
  : projectMark(members, t, model))

function ToolRow({ t, model, anchors, members }: { t: PortalTool; model: PortalModel; anchors: Set<string>; members: boolean }) {
  const n = t.usedBy.length
  const flag = toCheck(t.lastChecked, model)
  return (
    // only an outside tool has its anchor here; a network project's is its row in Projects (one anchor per record)
    <RecordRow id={outside(t) ? `tool-${t.slug}` : undefined} kind="tool" title={t.name}
      sub={<>{t.line && <span>{t.line}</span>}{outside(t) && t.maker && <span>by {t.maker}</span>}</>}
      mark={toolMark(t, members, model)}
      end={n > 0 || flag ? <>{n > 0 && <span>used by {n}</span>}{flag && <StatusMark mark="aged" label="to check" />}</> : undefined}>
      <div className="portal-rec">
        {t.line && <p className="portal-rec-line">{t.line}</p>}
        <FieldTable label={`${t.name}, its record`}>
          {t.href && <FieldRow label="Link"><a href={t.href}>{linkText(t.href)}</a></FieldRow>}
          {outside(t) && t.maker && <FieldRow label="Made by">{t.maker}</FieldRow>}
          {n > 0 && (
            <FieldRow label="Used by">
              {t.usedBy.map((u, i) => <span key={u.id}>{i > 0 && ' · '}<RefName to={u} anchors={anchors} /></span>)}
            </FieldRow>
          )}
          <FieldRow label="Last checked">{t.lastChecked ? portalDate(t.lastChecked) : <span className="portal-faint">no check on record</span>}</FieldRow>
        </FieldTable>
      </div>
    </RecordRow>
  )
}

/** Tooling (spec 2026-11-12 §5.5): two groups of record rows — Built here (the network's projects marked as tools) and
 *  Shared tools (what at least one shown project uses: an outside tool, by its maker, or another network project). Each
 *  row: its name over its line, "used by N" at its end; opened, its link and the projects that use it. In the members'
 *  view and the preview, a row not yet confirmed carries its mark, and an old check "to check". */
export function Tooling({ model, anchors }: { model: PortalModel; anchors: Set<string> }) {
  useOpenFromHash()
  const members = showsUnconfirmed(model)
  const tools = model.tools ?? []
  const groups = [
    { head: 'Built here', tools: tools.filter(t => t.builtHere) },
    { head: 'Shared tools', tools: tools.filter(t => !t.builtHere) },
  ].filter(g => g.tools.length > 0)
  return <>
    {groups.map(g => (
      <div key={g.head} data-group={g.head}>
        <GroupHead head={g.head} n={g.tools.length} />
        <RecordRows label={`Tooling: ${g.head}`}>
          {g.tools.map(t => <ToolRow key={t.id} t={t} model={model} anchors={anchors} members={members} />)}
        </RecordRows>
      </div>
    ))}
  </>
}
