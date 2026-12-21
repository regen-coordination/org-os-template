import { FieldRow, FieldTable } from '../design/FieldRow.tsx'
import { FundRows } from './Funds.tsx'
import { GroupHead } from './GroupHead.tsx'
import { RecordRow, RecordRows, rowMark, useOpenFromHash } from './RecordRow.tsx'
import { RefName } from './Organisations.tsx'
import { PersonName, RowName, statusMark } from './Projects.tsx'
import { callState, homeRefOf, homeWords, jointRows, portalDate, type PortalFund, type PortalModel, type PortalOpportunity, type PortalProject, type PortalProposal } from './portal.ts'

const slugOf = (id: string) => id.slice(id.indexOf('/') + 1)

/** Whether it is open, as the record says: "closes 1 Dec 2026" (or "closed …"), else "open" or "closed"; nothing when
 *  the record does not say. */
function when(f: PortalOpportunity, justClosed = false): string | null {
  if (f.closeDate) return `${f.isOpen === false ? 'closed' : 'closes'} ${portalDate(f.closeDate)}${justClosed ? ' · just closed' : ''}`
  return f.isOpen === undefined ? null : f.isOpen ? 'open' : 'closed'
}

/** Who is on a proposal: "proposed by <name> · with <names> and N others"; only the named are named (the builder and
 *  `confirmedOnly` decide who). In the members' preview its record marks who has not said yes with a StatusMark; its
 *  row (`inRow`) with the dashed glyph and hidden words, so the row's one StatusMark stays its own. */
function People({ p, members, inRow = false }: { p: PortalProposal; members: boolean; inRow?: boolean }) {
  const Name = inRow ? RowName : PersonName
  const n = p.othersCount ?? 0
  const others = n === 1 ? '1 other' : `${n} others`
  const parts = []
  if (p.proposer) parts.push(<span key="by">proposed by <Name person={p.proposer} members={members} /></span>)
  const contributors = p.contributors ?? []
  if (contributors.length > 0) {
    parts.push(
      <span key="with">with {contributors.map((c, i) => <span key={`${c.name}-${i}`}>{i > 0 && ', '}<Name person={c} members={members} /></span>)}
        {n > 0 && ` and ${others}`}</span>,
    )
  } else if (n > 0) parts.push(<span key="with">with {n === 1 ? '1 person' : `${n} people`}</span>)
  if (parts.length === 0) return null
  return <span className={inRow ? 'portal-row-s' : undefined}>{parts.map((x, i) => <span key={i}>{i > 0 && ' · '}{x}</span>)}</span>
}

/** A project row in the joint-fundraising block: its title over its line, its lead and its home; its status at its end;
 *  opened, its record in short, with its links (a summary holds no link: it is the row's own control). It sits at its own
 *  anchor (`joint-<slug>`; the project's own row is in the rim radial's panel). In the members' preview, its one mark. */
function JointProject({ p, anchors, members }: { p: PortalProject; anchors: Set<string>; members: boolean }) {
  const home = homeRefOf(p.home)
  return (
    <RecordRow id={`joint-${p.slug}`} kind="project" title={p.name}
      sub={<>
        {p.line && <span>{p.line}</span>}
        <span>{p.lead ? <>led by <RowName person={p.lead} members={members} /></> : 'no lead named'}</span>
        {homeWords(p.home) && <span>home: {homeWords(p.home)}</span>}
      </>}
      mark={rowMark(members, p.confirmed, 'lead', p.lead)}
      end={statusMark(p.status)}>
      <div className="portal-rec">
        {p.line && <p className="portal-rec-line">{p.line}</p>}
        <FieldTable label={`${p.name}, its record`}>
          {homeWords(p.home) && <FieldRow label="Home">{home ? <RefName to={home} anchors={anchors} /> : homeWords(p.home)}</FieldRow>}
          <FieldRow label="Lead">{p.lead ? <PersonName person={p.lead} members={members} /> : <span className="portal-faint">no lead named</span>}</FieldRow>
          <FieldRow label="Status">{statusMark(p.status)}</FieldRow>
          {(p.links.length > 0 || p.weave) && (
            <FieldRow label="Links">
              {[...p.links, ...(p.weave ? [{ label: 'Its page in Weave', href: p.weave }] : [])].map((l, i) => <span key={l.label}>{i > 0 && ' · '}<a href={l.href}>{l.label}</a></span>)}
            </FieldRow>
          )}
        </FieldTable>
      </div>
    </RecordRow>
  )
}

/** Joint fundraising, first: the container proposed for fundraising together (under discussion, with its
 *  note) and the matching layer behind it (the projects the settings name in `matching`, the RKC's Furrow Commons and
 *  Weave, as the model holds them). Nothing when the model has none of these. */
function JointFundraising({ joint, projects, matching, anchors, members }: {
  joint?: PortalModel['jointFundraising']; projects: PortalProject[]; matching: readonly string[]; anchors: Set<string>; members: boolean
}) {
  const rows = jointRows(joint, projects, matching)
  if (rows.length === 0) return null
  const container = joint?.proposedContainer
  const layer = rows.flatMap(r => (r.kind === 'project' ? [r.project] : []))
  return <>
    <GroupHead head="Joint fundraising" id="joint-fundraising-group" />
    <RecordRows label="Joint fundraising">
      {container && (
        <RecordRow id="joint-fundraising" kind="organisation" title={container.ref.name}
          sub={<><span>proposed container, under discussion</span>{container.note && <span>{container.note}</span>}</>}>
          <div className="portal-rec">
            <p className="portal-rec-line">{container.note || 'Proposed as the shared container for fundraising together.'}</p>
            <FieldTable label={`${container.ref.name}, its record`}>
              <FieldRow label="Status">proposed container, under discussion</FieldRow>
            </FieldTable>
          </div>
        </RecordRow>
      )}
      {layer.map(p => <JointProject key={p.id} p={p} anchors={anchors} members={members} />)}
    </RecordRows>
  </>
}

/** A proposal in preparation, in its own row (`proposal-<slug>`): its title over its status, the call it is for, what it
 *  is centred on, its partners and its people (named only with their yes), as words; opened, its record links them, its
 *  people (each marked in the members' preview) and its page in Weave (a summary holds no link: it is the row's own
 *  control); in the members' preview, its one mark. What is not submitted is said to be in preparation, never as if it were
 *  an application. Drawn again elsewhere (a person's panel, joint fundraising's), it has no anchor (`anchored`). */
export function ProposalRow({ p, calls, anchors, members, anchored = true }: { p: PortalProposal; calls: Set<string>; anchors: Set<string>; members: boolean; anchored?: boolean }) {
  const preparing = p.status === 'idea' || p.status === 'drafting'
  const refs = (rs: PortalProposal['centredOn']) => rs.map((r, i) => <span key={r.id}>{i > 0 && ' · '}<RefName to={r} anchors={anchors} /></span>)
  return (
    <RecordRow id={anchored ? `proposal-${slugOf(p.id)}` : undefined} kind="proposal" title={p.title}
      sub={<>
        <span>{preparing ? `in preparation · ${p.status}` : p.status}</span>
        <span>for {p.opportunity.name}</span>
        {p.centredOn.length > 0 && <span>centred on {p.centredOn.map(r => r.name).join(' · ')}</span>}
        {p.partners.length > 0 && <span>with {p.partners.map(r => r.name).join(' · ')}</span>}
        <People p={p} members={members} inRow />
      </>}
      mark={rowMark(members, p.confirmed, 'proposer', p.proposer)}>
      <div className="portal-rec">
        {p.line && <p className="portal-rec-line">{p.line}</p>}
        <FieldTable label={`${p.title}, its record`}>
          <FieldRow label="Status">{p.status}</FieldRow>
          <FieldRow label="Call">{calls.has(p.opportunity.id) ? <a href={`#opportunity-${slugOf(p.opportunity.id)}`}>{p.opportunity.name}</a> : p.opportunity.name}</FieldRow>
          {p.centredOn.length > 0 && <FieldRow label="Centred on">{refs(p.centredOn)}</FieldRow>}
          {p.partners.length > 0 && <FieldRow label="Partners">{refs(p.partners)}</FieldRow>}
          {(p.proposer || (p.contributors ?? []).length > 0 || (p.othersCount ?? 0) > 0) && <FieldRow label="People"><People p={p} members={members} /></FieldRow>}
          {p.weave && <FieldRow label="Weave"><a href={p.weave}>Its page in Weave</a></FieldRow>}
        </FieldTable>
      </div>
    </RecordRow>
  )
}

/** A funding call's record: what it is and when it closes, then its fields — the funder, its caveat, when it closes,
 *  its mechanism, the projects it fits, the proposals being prepared for it (each a link to its own row), and its links (the call, its page in
 *  Weave, the grant pool). Never an amount. */
function FundingRecord({ f, bids, anchors }: { f: PortalOpportunity; bids: PortalProposal[]; anchors: Set<string> }) {
  const state = when(f)
  const links = [
    ...(f.url ? [{ label: 'The call', href: f.url }] : []),
    ...(f.weave ? [{ label: 'Its page in Weave', href: f.weave }] : []),
    ...(f.grantPoolUri ? [{ label: 'Grant pool', href: f.grantPoolUri }] : []),
  ]
  return (
    <div className="portal-rec">
      <div className="rh" data-kind="funding">
        <div className="rh-top">
          <span className="rh-id">{f.id}</span>
          {state && <span className="portal-pill">{state}</span>}
          <span className="rh-route">{f.funder}</span>
        </div>
      </div>
      <FieldTable label={`${f.title}, its record`}>
        <FieldRow label="Funder">{f.funder}</FieldRow>
        {f.caveat && <FieldRow label="Caveat">{f.caveat}</FieldRow>}
        <FieldRow label="Closes">{state ?? <span className="portal-faint">not on record</span>}</FieldRow>
        {f.mechanism && <FieldRow label="Mechanism">{f.mechanism}</FieldRow>}
        <FieldRow label="Fits">
          {f.fits.length > 0
            ? f.fits.map((r, i) => <span key={r.id}>{i > 0 && ' · '}<RefName to={r} anchors={anchors} /></span>)
            : <span className="portal-faint">no project named yet</span>}
        </FieldRow>
        {bids.length > 0 && (
          <FieldRow label="Proposals">{bids.map((p, i) => <span key={p.id}>{i > 0 && ' · '}<a href={`#proposal-${slugOf(p.id)}`}>{p.title}</a></span>)}</FieldRow>
        )}
        {links.length > 0 && <FieldRow label="Links">{links.map((l, i) => <span key={l.label}>{i > 0 && ' · '}<a href={l.href}>{l.label}</a></span>)}</FieldRow>}
      </FieldTable>
    </div>
  )
}

/** The funding section, in the order the group fundraises: its own funds first ("Our own funds · n", iteration 4e: a
 *  Gardens pool, a Safe, each its record row at `fund-<slug>`), then joint fundraising (the container proposed, and the
 *  matching layer), then the proposals in preparation, each in its own row, then the calls they answer. A call is a record row at
 *  its anchor (`opportunity-<slug>`): the funder, the projects it fits and its caveat, "Matched in Weave" when it has a
 *  page there; at its end, when it closes (a call closed within the last 30 days is marked "just closed", an older one is
 *  not shown) and how many proposals answer it (its record links them). The section carries the "early" pill (PortalPage). */
export function Funding({ funding, proposals = [], joint, projects = [], matching = [], funds = [], anchors, members = false, now = new Date() }: {
  funding: PortalOpportunity[]; proposals?: PortalProposal[]; joint?: PortalModel['jointFundraising']; projects?: PortalProject[]
  /** The slugs of the joint fundraising's matching layer (`jointRows`). */
  matching?: readonly string[]
  funds?: PortalFund[]; anchors: Set<string>; members?: boolean; now?: Date
}) {
  useOpenFromHash()
  const calls = funding.filter(f => callState(f, now) !== 'dropped')
  const shown = new Set(calls.map(f => f.id))
  return <>
    {funds.length > 0 && <>
      <GroupHead head="Our own funds" n={funds.length} id="own-funds" />
      <FundRows funds={funds} anchors={anchors} members={members} label="Our own funds" />
    </>}
    <JointFundraising joint={joint} projects={projects} matching={matching} anchors={anchors} members={members} />
    {proposals.length > 0 && <>
      <GroupHead head="Proposals in preparation" id="proposals" />
      <RecordRows label="Proposals in preparation">
        {proposals.map(p => <ProposalRow key={p.id} p={p} calls={shown} anchors={anchors} members={members} />)}
      </RecordRows>
    </>}
    {calls.length > 0 && <>
      <GroupHead head="Funding calls" id="calls" />
      <RecordRows label="Funding calls">
        {calls.map(f => {
          const recent = callState(f, now) === 'just-closed'
          const state = when(f, recent)
          const bids = proposals.filter(p => p.opportunity.id === f.id)
          return (
            <RecordRow key={f.id} id={`opportunity-${slugOf(f.id)}`} kind="funding" title={f.title}
              sub={<>
                <span>{f.funder}</span>
                {f.fits.length > 0 && <span>fits {f.fits.map(r => r.name).join(', ')}</span>}
                {f.weave && <span>Matched in Weave</span>}
                {f.caveat && <span>{f.caveat}</span>}
              </>}
              end={<>
                {bids.length > 0 && <span>{bids.length === 1 ? '1 proposal' : `${bids.length} proposals`}</span>}
                {state && <span className="portal-pill">{state}</span>}
              </>}>
              <FundingRecord f={f} bids={bids} anchors={anchors} />
            </RecordRow>
          )
        })}
      </RecordRows>
    </>}
  </>
}
