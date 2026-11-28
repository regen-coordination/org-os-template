import { Fragment, useId, type ReactNode } from 'react'
import { FieldRow, FieldTable } from '../design/FieldRow.tsx'
import { GroupHead } from './GroupHead.tsx'
import { PortalSection } from './PortalSection.tsx'
import { ATPROTO_STAGE_LABEL, KOI_STATUS_LABEL, apiOnly, type CommonsStep, type PortalCommons } from './commons.model.ts'

/** The Commons view (refi-dao-os `docs/agent-plans/2026-11-16-commons-portal.md`, A4): a published knowledge commons as
 *  the way in for its peers and their machines. The board (sources → the commons → ways in → peers, a proposed peer
 *  dashed), then its sections: what's inside, the ways in, the asks and the next steps (the last two only when the
 *  config has them). Styles: `design/css/commons.css`. A status is never guessed: a node not read is a snapshot. */

export type CommonsSectionId = 'inside' | 'ways' | 'asks' | 'next'
export const COMMONS_SECTION_NAMES: Readonly<Record<CommonsSectionId, string>> = {
  inside: 'What’s inside', ways: 'Ways in', asks: 'Asks', next: 'What’s next',
}
export const COMMONS_LEADS: Readonly<Record<CommonsSectionId, string>> = {
  inside: 'What the commons holds: its sources, and the knowledge drawn from them, by type.',
  ways: 'The same published set, through each system. Each has a stable address, and its label shows who can read it today.',
  asks: 'What we need to know before connecting.',
  next: 'What has to happen next, in the order it can happen.',
}

const n = (x: number) => x.toLocaleString('en-US')
const plural = (x: number, one: string, many: string) => `${n(x)} ${x === 1 ? one : many}`
const day = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
/** A link as it reads: without its scheme or a trailing slash. */
const bare = (u: string) => u.replace(/^https?:\/\//i, '').replace(/\/$/, '')
const NOT_READ = <span className="portal-faint">not read at build</span>
/** An ID in Mono that breaks only after its separators (". : + _ /"), never inside a word; `overflow-wrap` is the
 *  last resort for a run longer than the line (a RID's hash at 390px). */
function Id({ children: id }: { children: string }) {
  const parts = id.split(/(?<=[.:+_/])/)
  return <code className="commons-id">{parts.map((p, i) => <Fragment key={i}>{i > 0 && <wbr />}{p}</Fragment>)}</code>
}

const koiPill = (c: PortalCommons) => KOI_STATUS_LABEL[c.koi.status] + (c.koi.status !== 'snapshot' && c.koi.admission ? ` · ${c.koi.admission}` : '')
const MCP_ACCESS = 'Personal token'

/** The board: where the commons comes from, the commons, the ways in, and the peers they reach. */
export function CommonsBoard({ commons: c }: { commons: PortalCommons }) {
  const live = c.koi.status !== 'snapshot'
  const ways: { name: string; pill: string; status: string; line: string }[] = [
    { name: 'KOI node', pill: koiPill(c), status: c.koi.status, line: c.koi.address ? bare(c.koi.address) : plural(c.total, 'object', 'objects') },
    { name: 'AT Proto', pill: ATPROTO_STAGE_LABEL[c.atproto.stage], status: c.atproto.stage, line: `${plural(c.atproto.records, 'record', 'records')} · ${plural(c.atproto.lexicons.length, 'lexicon', 'lexicons')}` },
    { name: 'MCP', pill: MCP_ACCESS, status: 'token', line: plural(c.mcp.tools.length, 'read-only tool', 'read-only tools') },
    { name: 'JSON API', pill: c.api.readers, status: 'login', line: bare(c.site) },
  ]
  return (
    <figure className="commons-board" aria-label={`How ${c.name} connects`}>
      <div className="commons-flow">
        <div className="commons-col">
          <p className="portal-eyebrow">Where it comes from</p>
          <ul className="commons-list">
            {c.origins.map(s => <li key={s.name}><span className="commons-k">{s.name}</span> <span className="commons-n">{n(s.count)}</span></li>)}
          </ul>
        </div>
        <span className="commons-arrow" aria-hidden="true">→</span>
        <div className="commons-col commons-centre">
          <p className="portal-eyebrow">{c.name}</p>
          <p className="commons-total">{n(c.total)}</p>
          <p className="commons-sub">published objects, each with a stable ID, incl. {n(c.typed)} typed</p>
        </div>
        <span className="commons-arrow" aria-hidden="true">→</span>
        <div className="commons-col">
          <p className="portal-eyebrow">Ways in</p>
          <ul className="commons-list">
            {ways.map(w => (
              <li key={w.name}>
                <span className="commons-k">{w.name}</span> <span className="commons-pill" data-status={w.status}>{w.pill}</span>{' '}
                <span className="commons-line">{w.line}</span>
              </li>
            ))}
          </ul>
        </div>
        <span className="commons-arrow" aria-hidden="true">→</span>
        <div className="commons-col">
          <p className="portal-eyebrow">Peers</p>
          <ul className="commons-list">
            {c.peers.map(p => (
              <li key={p.name} className="commons-peer" data-state={p.state}>
                <span className="commons-k">{p.name}</span> <span className="commons-line">{p.line}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
      <figcaption className="commons-cap">
        {live ? `Read from the node · ${day(c.koi.checkedAt ?? c.readAt)}` : `Build snapshot · ${day(c.readAt)}`} · dashed: proposed, not yet connected
      </figcaption>
    </figure>
  )
}

function Way({ id, name, pill, status, line, children }: { id: string; name: string; pill: string; status: string; line: string; children: ReactNode }) {
  const head = useId()
  return (
    <section className="commons-way" id={`commons-way-${id}`} aria-labelledby={head}>
      <h3 className="commons-way-t" id={head}>{name} <span className="commons-pill" data-status={status}>{pill}</span></h3>
      <p className="portal-rec-line">{line}</p>
      <FieldTable label={`${name}, its addresses`}>{children}</FieldTable>
    </section>
  )
}

function Steps({ steps, label }: { steps: CommonsStep[]; label: string }) {
  return (
    <ol className="commons-steps" aria-label={label}>
      {steps.map(s => (
        <li key={s.title}>
          <h3 className="commons-step-t">{s.label && <span className="portal-pill">{s.label}</span>} {s.title}</h3>
          <p>{s.text}</p>
        </li>
      ))}
    </ol>
  )
}

/** The sections the view draws, in order: asks and next steps only when the config has them. */
const sectionIds = (c: PortalCommons): CommonsSectionId[] =>
  ['inside', 'ways', ...(c.asks.length ? ['asks' as const] : []), ...(c.next.length ? ['next' as const] : [])]

/** The portal nav's entries for the view: each section's anchor and name. */
export const commonsNav = (c: PortalCommons, names: Partial<Record<CommonsSectionId, string>> = {}): { id: string; name: string }[] =>
  sectionIds(c).map(id => ({ id: `commons-${id}`, name: names[id] ?? COMMONS_SECTION_NAMES[id] }))

/** The view: the board, then its numbered sections. `names` and `leads` are the config's copy over the defaults. */
export function Commons({ commons: c, names = {}, leads = {} }: {
  commons: PortalCommons; names?: Partial<Record<CommonsSectionId, string>>; leads?: Partial<Record<CommonsSectionId, string>>
}) {
  const ids = sectionIds(c)
  const sec = (id: CommonsSectionId) => ({
    id: `commons-${id}`, no: String(ids.indexOf(id) + 1).padStart(2, '0'),
    name: names[id] ?? COMMONS_SECTION_NAMES[id], lead: leads[id] ?? COMMONS_LEADS[id],
  })
  const gap = apiOnly(c)
  const k = c.koi
  return (
    <div className="commons">
      <CommonsBoard commons={c} />

      <PortalSection {...sec('inside')}>
        <GroupHead head="From the sources" />
        <ul className="commons-tiles">
          {c.origins.map(s => <li key={s.name}><b className="commons-n">{n(s.count)}</b> <span>{s.name}</span></li>)}
        </ul>
        <GroupHead head="Drawn from them, by type" />
        <ul className="commons-tiles">
          {c.types.map(t => <li key={t.name}><b className="commons-n">{n(t.count)}</b> <span>{t.name}</span></li>)}
        </ul>
        <p className="commons-note">
          {n(c.total)} objects on the KOI node · {n(c.atproto.records)} records on AT Proto.
          {gap > 0 && ` The node serves the commons’ pages; ${gap === 1 ? '1 typed object has' : `${n(gap)} typed objects have`} no page, so ${gap === 1 ? 'it is' : 'they are'} only in the API and on AT Proto.`}
        </p>
      </PortalSection>

      <PortalSection {...sec('ways')}>
        <Way id="koi" name="KOI node" pill={koiPill(c)} status={k.status}
          line="A koi-net node over the published set: every object has a RID, and subscribed peers get NEW / UPDATE / FORGET as the set changes.">
          <FieldRow label="Node">{k.address ? <Id>{k.address}</Id> : NOT_READ}</FieldRow>
          <FieldRow label="RID">{k.rid ? <Id>{k.rid}</Id> : NOT_READ}</FieldRow>
          <FieldRow label="Access">{k.status === 'snapshot' ? NOT_READ : `${k.admission ?? 'unstated'} · ${plural(k.peers ?? 0, 'peer', 'peers')}`}</FieldRow>
          <FieldRow label="Objects">{n(c.total)}{k.status === 'snapshot' && ' (build snapshot)'}</FieldRow>
        </Way>
        <Way id="atproto" name="AT Proto" pill={ATPROTO_STAGE_LABEL[c.atproto.stage]} status={c.atproto.stage}
          line="Every typed object is also a record on AT Proto, readable by any AT Proto app or peer without this site.">
          <FieldRow label="Identity">{c.atproto.did ? <Id>{c.atproto.did}</Id> : <span className="portal-faint">none published</span>}</FieldRow>
          <FieldRow label="Records">{plural(c.atproto.records, 'record', 'records')}</FieldRow>
          <FieldRow label="Lexicons">{c.atproto.lexicons.map((l, i) => <span key={l}>{i > 0 && ', '}<Id>{l}</Id></span>)}</FieldRow>
        </Way>
        <Way id="mcp" name="MCP" pill={MCP_ACCESS} status="token"
          line={`For assistants: ${plural(c.mcp.tools.length, 'read-only tool', 'read-only tools')} over the published pages. A steward issues a personal token, which can be revoked.`}>
          <FieldRow label="Endpoint"><Id>{c.mcp.endpoint}</Id></FieldRow>
          <FieldRow label="Tools">{c.mcp.tools.map((t, i) => <span key={t}>{i > 0 && ', '}<Id>{t}</Id></span>)}</FieldRow>
        </Way>
        <Way id="api" name="JSON API" pill={c.api.readers} status="login"
          line="Static, read-only JSON-LD for each type, each entry carrying its AT Proto URI.">
          <FieldRow label="Index"><a href={c.api.address}>{c.api.address}</a></FieldRow>
          <FieldRow label="Site"><a href={c.site}>{bare(c.site)}</a></FieldRow>
        </Way>
      </PortalSection>

      {c.asks.length > 0 && <PortalSection {...sec('asks')}><Steps steps={c.asks} label={sec('asks').name} /></PortalSection>}
      {c.next.length > 0 && <PortalSection {...sec('next')}><Steps steps={c.next} label={sec('next').name} /></PortalSection>}
    </div>
  )
}
