import { FieldRow, FieldTable } from '../design/FieldRow.tsx'
import { RefName, orgAnchor } from './Organisations.tsx'
import { portalDate, showsUnconfirmed, type PortalModel, type PortalOrganisation, type PortalRef } from './portal.ts'
import { Checked } from './ProjectRows.tsx'
import { RecordRow, RecordRows, useOpenFromHash } from './RecordRow.tsx'

/** Where an organisation is joined or reached (spec 2026-11-12 §5.6, "its own way in: site, forum or join form"): its own
 *  join link, else its site; none when it has neither. */
export const wayInHref = (o: PortalOrganisation): string | undefined => o.wayIn?.href ?? o.site

/** Organisations (spec 2026-11-12 §5.6): one record row per organisation the model holds — its name over its type and its
 *  line, its last check at its end. Never a status: an organisation's standing is not the page's to say. Opened: its line,
 *  "way in →", and its public projects (each a link to its row in Projects). Each row is at the organisation's anchor
 *  (`org-<slug>`), where the board's card leads. In the members' view and the preview, one that has not said yes carries
 *  the dashed mark, and an old check "to check". */
export function OrganisationRows({ model, anchors }: { model: PortalModel; anchors: Set<string> }) {
  useOpenFromHash()
  const members = showsUnconfirmed(model)
  const projects = new Map((model.projects ?? []).map(p => [p.id, p]))
  return (
    <RecordRows label="Organisations">
      {(model.organisations ?? []).map(o => {
        const way = wayInHref(o)
        const own: PortalRef[] = o.projects.flatMap(id => { const p = projects.get(id); return p ? [{ id, name: p.name, linked: true }] : [] })
        return (
          <RecordRow key={o.id} id={orgAnchor(o.id)} kind="organisation" title={o.name}
            sub={<>{o.type && <span>{o.type}</span>}{o.line && <span>{o.line}</span>}</>}
            mark={members && o.consented === false ? { mark: 'draft', label: 'not yet confirmed by the organisation' } : null}
            end={<Checked date={o.lastChecked} model={model} />}>
            <div className="portal-rec">
              {o.line && <p className="portal-rec-line">{o.line}</p>}
              <FieldTable label={`${o.name}, its record`}>
                {o.type && <FieldRow label="Type">{o.type}</FieldRow>}
                <FieldRow label="Way in">{way ? <a href={way}>{o.wayIn?.href ? 'way in →' : 'site →'}</a> : <span className="portal-faint">{o.wayIn?.label ?? 'none on record'}</span>}</FieldRow>
                <FieldRow label="Projects">
                  {own.length > 0
                    ? own.map((r, i) => <span key={r.id}>{i > 0 && ' · '}<RefName to={r} anchors={anchors} /></span>)
                    : <span className="portal-faint">none shown</span>}
                </FieldRow>
                <FieldRow label="Last checked">{o.lastChecked ? portalDate(o.lastChecked) : <span className="portal-faint">no check on record</span>}</FieldRow>
              </FieldTable>
            </div>
          </RecordRow>
        )
      })}
    </RecordRows>
  )
}
