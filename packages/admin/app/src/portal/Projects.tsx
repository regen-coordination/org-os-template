import type { ReactNode } from 'react'
import { FieldRow, FieldTable } from '../design/FieldRow.tsx'
import { Icon, type IconName } from '../design/Icon.tsx'
import { StatusMark, type Mark } from '../design/StatusMark.tsx'
import { RADIAL, RADIAL_POINT } from '../record/MiniMap.tsx'
import { CONNECTION_LABEL, homeRefOf, homeWords, portalDate, type PortalPerson, type PortalProject, type PortalRef, type ProjectStatus } from './portal.ts'
import { PORTAL_GLYPH } from './glyphs.ts'
import { RefName, orgAnchor, projectAnchor } from './Organisations.tsx'
import { RecordRow, rowMark } from './RecordRow.tsx'

/** What the project parts need to know of the page: the members' preview or the public view, which ids are drawn
 *  with an anchor, and (in the preview) which projects are not yet confirmed. */
export interface ProjectsView { members: boolean; anchors: Set<string>; unconfirmed: Set<string> }

const STATUS_MARK: Record<ProjectStatus, Mark> = { active: 'ok', early: 'open', paused: 'aged', ended: 'closed' }
export const statusMark = (s: ProjectStatus) => <StatusMark mark={STATUS_MARK[s]} label={s} />

const isUrl = (s: string) => /^https?:\/\//i.test(s)
const isEmail = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)
/** Where a contact is reached: its URL, or mailto: for an address; null for any other text (it is shown, not linked). */
export const contactHref = (c: string): string | null => (isUrl(c) ? c : isEmail(c) ? `mailto:${c}` : null)
/** A contact as the row shows it: a URL without its scheme, "www." or a trailing slash. */
const contactText = (c: string) => c.replace(/^https?:\/\//i, '').replace(/^www\./i, '').replace(/\/$/, '')

/** A person's name; in the members' preview, "not confirmed" or "withdrawn" beside it. In a record, not in a row's
 *  sub-line: a row says its unconfirmed state once (`rowMark`). */
export function PersonName({ person, members }: { person: PortalPerson; members: boolean }) {
  const mark = !members ? null
    : person.withdrawn ? <StatusMark mark="closed" label="withdrawn" />
      : !person.confirmed ? <StatusMark mark="draft" label="not confirmed" /> : null
  return <span>{person.name}{mark && <> {mark}</>}</span>
}

/** A person's name in a row's line or a panel's chip: in the members' preview, an unconfirmed (or withdrawn) person's
 *  name carries the dashed glyph (the legend's dashed outline) and, for a screen reader, "not confirmed" (or
 *  "withdrawn"); no visible word, so the row's one StatusMark stays its only mark (final review, M3/M8). */
export function NameFlag({ person, members, glyph = true }: { person: { confirmed: boolean; withdrawn?: boolean }; members: boolean; glyph?: boolean }) {
  const word = !members ? null : person.withdrawn ? 'withdrawn' : !person.confirmed ? 'not confirmed' : null
  if (!word) return null
  // `glyph` false: the name is in a pill that is already dashed (a panel's chip), so only the hidden words are added
  return <>{glyph && <span className="portal-unconf" aria-hidden="true" />}<span className="sr-only"> ({word})</span></>
}
export function RowName({ person, members }: { person: PortalPerson; members: boolean }) {
  return <span>{person.name}<NameFlag person={person} members={members} /></span>
}

/** The participants: each named, then "and N others" for those counted, not named. */
function Participants({ p, members }: { p: PortalProject; members: boolean }) {
  const n = p.othersCount ?? 0
  const participants = p.participants ?? []
  const others = n === 1 ? '1 other' : `${n} others`
  if (participants.length === 0) return <>{n === 1 ? '1 person' : `${n} people`}</>
  return (
    <>
      {participants.map((x, i) => <span key={`${x.name}-${i}`}>{i > 0 && ', '}<PersonName person={x} members={members} /></span>)}
      {n > 0 && ` and ${others}`}
    </>
  )
}

function joinNodes(nodes: ReactNode[], sep = ' · '): ReactNode {
  return nodes.map((n, i) => <span key={i}>{i > 0 && sep}{n}</span>)
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
/** "Its earlier home, until Nov 2026.": the came-from connection's scope (`ended:2026-11`) as a month, when it has one. */
function cameFromHelp(p: PortalProject): string {
  const scope = p.connections.find(c => c.kind === 'hosted_by')?.scope ?? ''
  const m = /^ended:(\d{4})-(\d{2})/.exec(scope)
  const month = m ? MONTHS[Number(m[2]) - 1] : undefined
  return month ? `Its earlier home, until ${month} ${m![1]}.` : 'Its earlier home.'
}

/** One neighbour on the small map: a reference (an organisation, a project) or a person. */
type Neighbour = { key: string; name: string; icon: IconName; href?: string; dashed: boolean }

/** The project's small map (the house's mini map, §8.6, as a still picture): the project in ink at the centre and up
 *  to six of what it touches on the fixed radial template — its home, where it came from and is moving to, its
 *  connections, its people — each a link to its band or record where the page draws one. Dashed, in the members'
 *  preview: a person not confirmed (or withdrawn) and a project not yet confirmed. Plain HTML: it draws on the server
 *  and needs no script. */
function ProjectMiniMap({ p, view }: { p: PortalProject; view: ProjectsView }) {
  const seen = new Set<string>()
  const out: Neighbour[] = []
  const ref = (r: PortalRef | undefined) => {
    if (!r || seen.has(r.id)) return
    seen.add(r.id)
    const project = r.id.startsWith('project/')
    const href = r.linked && view.anchors.has(r.id) ? `#${project ? projectAnchor(r.id.slice('project/'.length)) : orgAnchor(r.id)}` : undefined
    out.push({ key: r.id, name: r.name, icon: project ? PORTAL_GLYPH.project : PORTAL_GLYPH.organisation, href, dashed: view.members && view.unconfirmed.has(r.id) })
  }
  const person = (x: PortalPerson | null, i: number) => {
    if (!x) return
    out.push({ key: `person-${i}`, name: x.name, icon: PORTAL_GLYPH.person, dashed: view.members && (!x.confirmed || x.withdrawn === true) })
  }
  const homeRef = homeRefOf(p.home)
  if (homeRef) ref(homeRef)
  ref(p.cameFrom)
  ref(p.movingTo)
  for (const c of p.connections) ref(c.to)
  person(p.lead ?? null, 0)
  for (const [i, x] of (p.participants ?? []).entries()) person(x, i + 1)
  const shown = out.slice(0, RADIAL.length)
  const extra = out.length - shown.length
  return (
    <div className="mini-w" role="group" aria-label={`What ${p.name} touches`}>
      <div className="mini mini-inspector">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          {shown.map((n, i) => { const [x, y] = RADIAL_POINT[RADIAL[i]!]; return <line key={n.key} x1={50} y1={50} x2={x} y2={y} /> })}
        </svg>
        <span className="mini-at mini-at-centre"><span className="mini-n is-me"><Icon name={PORTAL_GLYPH.project} size="xs" /><span className="mini-nm">{p.name}</span></span></span>
        {shown.map((n, i) => {
          const cls = n.dashed ? 'mini-n is-dashed' : 'mini-n'
          const body = <><Icon name={n.icon} size="xs" /><span className="mini-nm">{n.name}</span></>
          return (
            <span key={n.key} className={`mini-at mini-at-${RADIAL[i]}`}>
              {n.href ? <a className={cls} href={n.href}>{body}</a> : <span className={cls}>{body}</span>}
            </span>
          )
        })}
      </div>
      <div className="mini-foot"><span className="mini-more">Its home, its connections and its people{extra > 0 && ` · ${extra} more in its record`}</span></div>
    </div>
  )
}

/** A project's record, drawn in its row when the row is opened: the id line (status, home, the members' label), the
 *  line, "last checked <date>" and "Correct this" (to the contact); then its fields beside its small map. */
function ProjectRecord({ p, view }: { p: PortalProject; view: ProjectsView }) {
  const href = contactHref(p.contact)
  const connections = p.connections.filter(c => c.kind !== 'hosted_by') // came from is drawn once, as its own field
  const link = (l: { label: string; href: string }) => <a href={l.href}>{l.label}</a>
  return (
    <div className="portal-rec">
      <div className="rh" data-kind="project">
        <div className="rh-top">
          <span className="rh-id">{p.id}</span>
          {statusMark(p.status)}
          {homeWords(p.home) && <span className="rh-route">{homeWords(p.home)}</span>}
          {view.members && !p.confirmed && <StatusMark mark="draft" label="not yet confirmed by its lead" />}
        </div>
        {p.line && <p className="portal-rec-line">{p.line}</p>}
        <div className="rh-meta">
          <span className="rh-m">{p.lastChecked ? `last checked ${portalDate(p.lastChecked)}` : 'no check on record'}</span>
          {href ? <span className="rh-m"><a href={href}>Correct this</a></span>
            : p.contact && <span className="rh-m">To correct this, ask {p.contact}</span>}
        </div>
      </div>
      <div className="portal-rec-cols">
        <FieldTable label={`${p.name}, its record`}>
          {homeWords(p.home) && <FieldRow label="Home">{(r => (r ? <RefName to={r} anchors={view.anchors} /> : homeWords(p.home)))(homeRefOf(p.home))}</FieldRow>}
          {p.cameFrom && <FieldRow label="Came from" help={cameFromHelp(p)}><RefName to={p.cameFrom} anchors={view.anchors} /></FieldRow>}
          {p.movingTo && <FieldRow label="Moving to"><RefName to={p.movingTo} anchors={view.anchors} /></FieldRow>}
          <FieldRow label="Lead">{p.lead ? <PersonName person={p.lead} members={view.members} /> : <span className="portal-faint">no lead named</span>}</FieldRow>
          {((p.participants ?? []).length > 0 || (p.othersCount ?? 0) > 0) && <FieldRow label="Participants"><Participants p={p} members={view.members} /></FieldRow>}
          <FieldRow label="Contact">{href ? <a href={href}>{contactText(p.contact)}</a> : p.contact || <span className="portal-faint">no contact on record</span>}</FieldRow>
          <FieldRow label="Status">{statusMark(p.status)}</FieldRow>
          {p.links.length > 0 && <FieldRow label="Links">{joinNodes(p.links.map(link))}</FieldRow>}
          {(p.linear ?? []).length > 0 && <FieldRow label="Linear">{joinNodes(p.linear!.map(link))}</FieldRow>}
          {connections.length > 0 && (
            <FieldRow label="Connections">
              {joinNodes(connections.map(c => <>{CONNECTION_LABEL[c.kind]} <RefName to={c.to} anchors={view.anchors} />{c.mechanism && ` (${c.mechanism})`}</>))}
            </FieldRow>
          )}
          {p.hatchedFrom && <FieldRow label="Hatched from">{p.hatchedFrom.href ? <a href={p.hatchedFrom.href}>{p.hatchedFrom.title}</a> : p.hatchedFrom.title}</FieldRow>}
          {p.weave && <FieldRow label="Weave"><a href={p.weave}>Its page in Weave</a></FieldRow>}
          <FieldRow label="Sources">
            {p.sources.length > 0
              ? <ol className="portal-src">{p.sources.map(s => <li key={s}><a href={s}>{contactText(s)}</a></li>)}</ol>
              : <span className="portal-faint">none on record</span>}
          </FieldRow>
        </FieldTable>
        <ProjectMiniMap p={p} view={view} />
      </div>
    </div>
  )
}

/** A project's row: its name over its lead, its contact and status at the end; in the members' preview, its one mark:
 *  "not yet confirmed by its lead", or "withdrawn" when its lead withdrew (the record marks each person). It opens to its record, from
 *  its anchor (`project-<slug>`) too; drawn a second time (a person's panel, joint fundraising's) it has no anchor
 *  (`anchored`), so each record has one. `role` says what the panel's person does on it ("leads", "takes part"). */
export function ProjectRow({ p, view, anchored = true, role }: { p: PortalProject; view: ProjectsView; anchored?: boolean; role?: string }) {
  return (
    <RecordRow id={anchored ? projectAnchor(p.slug) : undefined} kind="project" title={p.name}
      sub={<>
        {role ? <span>{role}</span> : <span>{p.lead ? <>led by <RowName person={p.lead} members={view.members} /></> : 'no lead named'}</span>}
        {p.movingTo && <span>moving to {p.movingTo.name}</span>}
      </>}
      mark={rowMark(view.members, p.confirmed, 'lead', p.lead)}
      end={<>
        {p.contact && <span className="portal-prow-contact">{contactText(p.contact)}</span>}
        {statusMark(p.status)}
      </>}>
      <ProjectRecord p={p} view={view} />
    </RecordRow>
  )
}
