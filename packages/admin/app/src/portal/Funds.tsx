import { FieldRow, FieldTable } from '../design/FieldRow.tsx'
import { AddressChip } from '../elements/atoms/AddressChip.tsx'
import { shortAddress } from '../elements/atoms/chain.ts'
import { RefName } from './Organisations.tsx'
import { statusMark } from './Projects.tsx'
import { RecordRow, RecordRows } from './RecordRow.tsx'
import { FUND_KIND_LABEL, type PortalFund } from './portal.ts'

const slugOf = (id: string) => id.slice(id.indexOf('/') + 1)
const faint = (s: string) => <span className="portal-faint">{s}</span>
const sourceText = (s: string) => s.replace(/^https?:\/\//i, '').replace(/^www\./i, '').replace(/\/$/, '')

/** One of the network's own funds (iteration 4e), as the house draws every record: the fund glyph, its name over its
 *  kind, chain and status and, in the members' preview, its one mark ("not yet reviewed"); opened, its record: Belongs
 *  to, Kind, Chain, Address (shortened; the whole in the link to its page, or copied from the chip), Signers (a count,
 *  never who; only when a source gives the Safe's own, R62), Status, Sources. Never an amount but as its line, from its source. Its anchor (`fund-<slug>`) is in
 *  Funding only (`anchored`); a panel draws it again without one. */
export function FundRow({ f, anchors, members, anchored = true }: { f: PortalFund; anchors: Set<string>; members: boolean; anchored?: boolean }) {
  return (
    <RecordRow id={anchored ? `fund-${slugOf(f.id)}` : undefined} kind="fund" title={f.title}
      sub={<>
        <span>{FUND_KIND_LABEL[f.kind]}</span>
        {f.chain && <span>{f.chain}</span>}
        <span>{f.status}</span>
      </>}
      mark={members && !f.confirmed ? { mark: 'draft', label: 'not yet reviewed' } : null}>
      <div className="portal-rec">
        {f.line && <p className="portal-rec-line">{f.line}</p>}
        <FieldTable label={`${f.title}, its record`}>
          <FieldRow label="Belongs to"><RefName to={f.of} anchors={anchors} /></FieldRow>
          <FieldRow label="Kind">{FUND_KIND_LABEL[f.kind]}</FieldRow>
          <FieldRow label="Chain">{f.chain ?? faint('not on record')}</FieldRow>
          <FieldRow label="Address">
            {!f.address ? faint('not on record')
              : f.url ? <a href={f.url} title={f.address}>{shortAddress(f.address)}</a>
                : <AddressChip value={f.address} />}
          </FieldRow>
          {f.url && !f.address && <FieldRow label="Its page"><a href={f.url}>{sourceText(f.url)}</a></FieldRow>}
          {f.signers !== undefined && <FieldRow label="Signers">{String(f.signers)}</FieldRow>}
          <FieldRow label="Status">{statusMark(f.status)}</FieldRow>
          <FieldRow label="Sources">
            {f.sources.length > 0
              ? <ol className="portal-src">{f.sources.map(s => <li key={s}><a href={s}>{sourceText(s)}</a></li>)}</ol>
              : faint('none on record')}
          </FieldRow>
        </FieldTable>
      </div>
    </RecordRow>
  )
}

/** Funds as the house's list of rows. */
export function FundRows({ funds, anchors, members, label, anchored = true }: { funds: PortalFund[]; anchors: Set<string>; members: boolean; label: string; anchored?: boolean }) {
  return <RecordRows label={label}>{funds.map(f => <FundRow key={f.id} f={f} anchors={anchors} members={members} anchored={anchored} />)}</RecordRows>
}
