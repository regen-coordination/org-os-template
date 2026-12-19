import type { ReactNode } from 'react'
import { FieldRow, FieldTable } from '../design/FieldRow.tsx'
import { Icon } from '../design/Icon.tsx'
import { StatusMark } from '../design/StatusMark.tsx'
import { CONNECTION_LABEL, homeRefOf, homeWords, portalDate, showsUnconfirmed, toCheck, type PortalModel, type PortalProject } from './portal.ts'
import { PORTAL_GLYPH } from './glyphs.ts'
import { RefName, projectAnchor } from './Organisations.tsx'
import { contactHref, statusMark } from './Projects.tsx'
import { RecordRow, RecordRows, projectMark, useOpenFromHash } from './RecordRow.tsx'

/** "checked 1 Nov 2026" (or "no check on record"), and, where the page draws what is unconfirmed, "to check" beside it
 *  when that check is older than the portal's limit (`toCheck`). A row's end and a record's meta line alike. */
export function Checked({ date, model }: { date: string | undefined; model: PortalModel }) {
  return <>
    <span>{date ? `checked ${portalDate(date)}` : 'no check on record'}</span>
    {toCheck(date, model) && <> <StatusMark mark="aged" label="to check" /></>}
  </>
}

/** Where "Correct this →" goes: the home organisation's own channel (`contact`, a URL or an address), else the portal's
 *  link named Forum; null when there is neither (nothing is drawn). Never a person. */
export function correctHref(p: PortalProject, model: PortalModel): string | null {
  const homeId = homeRefOf(p.home)?.id
  const home = homeId === undefined ? undefined : (model.organisations ?? []).find(o => o.id === homeId)
  const own = home?.contact ? contactHref(home.contact) : null
  return own ?? model.links?.find(l => l.name === 'Forum')?.href ?? null
}

const joined = (nodes: ReactNode[]) => nodes.map((n, i) => <span key={i}>{i > 0 && ' · '}{n}</span>)

/** Projects (spec 2026-11-12 §5.4): one record row per project, with no people — its name over "home · status", and
 *  "· tool" (the tool glyph) when it is tooling built here; its last check at its end. Opened: its one line, its links,
 *  its connections in the house's words, and "Correct this →" to its home organisation's channel (else the forum). Each
 *  row is at its project's anchor (`project-<slug>`), where the board's card and any reference lead. In the members'
 *  view and the preview a row not yet confirmed carries its mark (dashed), and an old check says "to check". */
export function ProjectRows({ model, anchors }: { model: PortalModel; anchors: Set<string> }) {
  useOpenFromHash()
  const members = showsUnconfirmed(model)
  return (
    <RecordRows label="Projects">
      {(model.projects ?? []).map(p => {
        const correct = correctHref(p, model)
        return (
          <RecordRow key={p.id} id={projectAnchor(p.slug)} kind="project" title={p.name}
            sub={<span>{homeWords(p.home) && <>{homeWords(p.home)} · </>}{p.status}{p.tool && <> · <Icon name={PORTAL_GLYPH.tool} size="xs" /> tool</>}</span>}
            mark={projectMark(members, p, model)}
            end={<Checked date={p.lastChecked} model={model} />}>
            <div className="portal-rec">
              <div className="rh" data-kind="project">
                <div className="rh-top">
                  <span className="rh-id">{p.id}</span>
                  {statusMark(p.status)}
                  {homeWords(p.home) && <span className="rh-route">{homeWords(p.home)}</span>}
                </div>
                {p.line && <p className="portal-rec-line">{p.line}</p>}
                <div className="rh-meta">
                  <span className="rh-m">{p.lastChecked ? `last checked ${portalDate(p.lastChecked)}` : 'no check on record'}</span>
                  {correct && <span className="rh-m"><a href={correct}>Correct this →</a></span>}
                </div>
              </div>
              <FieldTable label={`${p.name}, its record`}>
                {homeWords(p.home) && <FieldRow label="Home">{(r => (r ? <RefName to={r} anchors={anchors} /> : homeWords(p.home)))(homeRefOf(p.home))}</FieldRow>}
                <FieldRow label="Status">{statusMark(p.status)}</FieldRow>
                {p.links.length > 0 && <FieldRow label="Links">{joined(p.links.map(l => <a href={l.href}>{l.label}</a>))}</FieldRow>}
                {p.connections.length > 0 && (
                  <FieldRow label="Connections">
                    {joined(p.connections.map(c => <>{CONNECTION_LABEL[c.kind]} <RefName to={c.to} anchors={anchors} /></>))}
                  </FieldRow>
                )}
              </FieldTable>
            </div>
          </RecordRow>
        )
      })}
    </RecordRows>
  )
}
