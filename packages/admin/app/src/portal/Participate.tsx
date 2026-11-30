import type { ReactNode } from 'react'
import { KindTile } from '../design/KindTile.tsx'
import { CallRows, callHost } from './Calls.tsx'
import { PORTAL_GLYPH } from './glyphs.ts'
import { GroupHead } from './GroupHead.tsx'
import { showsUnconfirmed, waysIn, type PortalModel } from './portal.ts'
import { RecordRows, useOpenFromHash } from './RecordRow.tsx'

/** A small heading with its count over its rows. */
function Group({ id, head, n, children }: { id: string; head: string; n: number; children: ReactNode }) {
  return (
    <div data-group={id}>
      <GroupHead head={head} n={n} />
      {children}
    </div>
  )
}

/** Ways to participate, the page's last section: where to show up and how to join.
 *  - **Calls:** each meeting call as its record row (`CallRow`, as in the panels) at its anchor (`call-<slug>`, the one
 *    the RKC panel's "In Ways to participate ↓" lands on). Public holds only the confirmed (`confirmedOnly`).
 *  - **Ways in:** each organisation with a way in of its own (`waysIn`: the join or participation link it publishes,
 *    never its site, ruling R55), as a compact house row that is itself the link: its glyph, its name over its line (one
 *    line, cut by CSS), and "Join" at its end. One tab stop, ↓ and ↑ between them. A group of one stays a group. An
 *    organisation whose way in is not defined yet is the same row with no link, "not defined yet" at its end (not a
 *    stop of the list's keys: it does nothing). */
export function Participate({ model }: { model: PortalModel }) {
  useOpenFromHash()
  const members = showsUnconfirmed(model)
  const calls = model.calls ?? []
  const ways = waysIn(model)
  return <>
    {calls.length > 0 && (
      <Group id="calls" head="Calls" n={calls.length}>
        <CallRows calls={calls} hostOf={callHost(model.organisations)} members={members} label="Calls" anchored />
      </Group>
    )}
    {ways.length > 0 && (
      <Group id="ways-in" head="Ways in" n={ways.length}>
        <RecordRows label="Ways in">
          {ways.map(o => {
            const inner = <>
              <KindTile kind="organisation" icon={PORTAL_GLYPH.organisation} />
              <span className="drow-main">
                <span className="drow-t">{o.name}</span>
                {o.line && <span className="drow-s"><span className="portal-way-line">{o.line}</span></span>}
              </span>
            </>
            return (
              <li key={o.id} className="drow-li">
                {o.wayIn!.href
                  ? <a className="drow portal-way" data-row="" data-kind="organisation" href={o.wayIn!.href}>{inner}<span className="drow-end"><span className="portal-way-go">{o.wayIn!.label}</span></span></a>
                  : <div className="drow portal-way" data-kind="organisation">{inner}<span className="drow-end"><span className="portal-way-none">{o.wayIn!.label}</span></span></div>}
              </li>
            )
          })}
        </RecordRows>
      </Group>
    )}
  </>
}
