import type { PortalModel } from './portal.ts'

const isoDay = (at: string | undefined): string | null => (at && /^\d{4}-\d{2}-\d{2}/.test(at) ? at.slice(0, 10) : null)

/** The portal's foot (§12.5): "Also on" and the org's other public places (its link Systems), the daoURI in Mono with
 *  "EIP-4824", and what the portal is: "A DAO-OS Hub" (Q66, E-28). A commons portal is not a Hub (`hub={false}`), and
 *  a foot with nothing to say is not drawn. */
export function PortalFoot({ also, daoUri, rc, hub = true }: { also: PortalModel['also']; daoUri?: string; rc?: Pick<PortalModel, 'links' | 'builtAt' | 'builtOn' | 'licence'>; hub?: boolean }) {
  if (rc) return <RcFoot {...rc} />
  if (also.length === 0 && !daoUri && !hub) return null
  return (
    <footer className="portal-foot">
      {also.length > 0 && (
        <p className="portal-foot-p">Also on {also.map((a, i) => <span key={a.href}>{i > 0 && ' · '}<a href={a.href}>{a.name}</a></span>)}</p>
      )}
      {daoUri && <p className="portal-foot-p">daoURI <a className="portal-uri" href={daoUri}>{daoUri}</a> · EIP-4824</p>}
      {hub && <p className="portal-foot-p">A DAO-OS Hub</p>}
    </footer>
  )
}

/** The rc foot (spec 2026-11-12 §5.7): the portal's links, the line that each organisation confirms its own entry (the
 *  forum link is the links entry named Forum), how an organisation joins (only with a Forum link), the day of the build
 *  (`builtOn`, the build machine's own day; else `builtAt`'s), and the licence of the text. */
function RcFoot({ links = [], builtAt, builtOn, licence }: Pick<PortalModel, 'links' | 'builtAt' | 'builtOn' | 'licence'>) {
  const forum = links.find(l => l.name === 'Forum')
  const built = isoDay(builtOn) ?? isoDay(builtAt)
  return (
    <footer className="portal-foot">
      {links.length > 0 && <p className="portal-foot-p">{links.map((l, i) => <span key={l.href}>{i > 0 && ' · '}<a href={l.href}>{l.name} →</a></span>)}</p>}
      <p className="portal-foot-p">Each organisation confirms its own entry. Something wrong? Tell us on {forum ? <a href={forum.href}>the forum</a> : 'the forum'}.</p>
      {forum && <p className="portal-foot-p">Want your organisation here? <a href={forum.href}>Ask on the forum</a>.</p>}
      {built && <p className="portal-foot-p">Built {built}</p>}
      <p className="portal-foot-p">Text: {licence ?? 'CC BY-SA 4.0'}</p>
    </footer>
  )
}
