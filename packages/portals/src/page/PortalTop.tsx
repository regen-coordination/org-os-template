/** @jsxRuntime automatic */
/** @jsxImportSource react */
import { useRef, useState, type KeyboardEvent, type MouseEvent } from 'react'
import { useWords } from './words.tsx'

/** The organisation the top names: its mark, if it has one, and its name. */
export interface OrgMark { name: string; mark: string | null }
export interface PortalNavItem { id: string; name: string }

/** The members' sign-in on the Hub at `origin` ("" is this one); null when the portal has no members' side. */
export const membersHref = (origin: string | null | undefined): string | null =>
  origin === null || origin === undefined ? null : `${origin.replace(/\/+$/, '')}/sign-in`

/** The neutral seal, where the organisation has no mark: the house's glyph, drawn as admin's Icon draws it. */
const Seal = () => (
  <svg className="i i-sm i-solid" viewBox="0 0 24 24" focusable="false" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" fill="none" aria-hidden={true}>
    <path d="M12 3.5c3 2.6 5.5 5.9 5.5 9.4a5.5 5.5 0 0 1-11 0c0-3.5 2.5-6.8 5.5-9.4z" />
  </svg>
)

/** Menu's three lines, as the Hub's icon set (lucide-react 1.63.0) draws them. */
const MenuLines = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="lucide lucide-menu i i-md" focusable="false" aria-hidden={true}>
    <path d="M4 5h16" />
    <path d="M4 12h16" />
    <path d="M4 19h16" />
  </svg>
)

/** The portal's top, the engine's own (line d, step 4), the same HTML as admin's portal/PortalTop.tsx with no design kit
 *  behind it: its button classes are written out and its two icons drawn here. A copy with an end: admin's draws the
 *  older portal's top and goes with the older portal; tests/portal/engine.install.test.ts draws both and compares them
 *  until then. What it does is admin's comment's: the wordmark, the sections as links, Members to the Hub's sign-in,
 *  and under 900px a native Menu disclosure that Esc and a followed link close. */
export function PortalTop({ org, nav, members, links = [] }: { org: OrgMark; nav: PortalNavItem[]; members: string | null; links?: { name: string; href: string }[] }) {
  const W = useWords(), [open, setOpen] = useState(false)
  const summary = useRef<HTMLElement>(null)
  const close = (refocus: boolean) => { setOpen(false); if (refocus) summary.current?.focus() }
  const navLinks = nav.map(n => <a key={n.id} className="portal-nav-a" href={`#${n.id}`}>{n.name}</a>)
  return (
    <header className="portal-top">
      <span className="portal-mark">
        <span className="portal-seal" aria-hidden="true">{org.mark ? <img src={org.mark} alt="" /> : <Seal />}</span>
        <span className="portal-name">{org.name}</span>
      </span>
      <nav className="portal-nav" aria-label={W.portalNav}>
        {navLinks}
        {links.map(l => <a key={l.href} className="portal-link" href={l.href}>{l.name} →</a>)}
        {members !== null && <a className="btn secondary portal-members" href={members}>{W.members}</a>}
        {(nav.length > 0 || links.length > 0) && (
          <details className="portal-menu" open={open} onToggle={e => setOpen(e.currentTarget.open)}
            onKeyDown={(e: KeyboardEvent) => { if (e.key === 'Escape' && open) { e.preventDefault(); close(true) } }}>
            <summary ref={summary} className="btn ghost icon" aria-label={W.menu}
              onClick={e => { e.preventDefault(); setOpen(o => !o) }}>
              <MenuLines />
            </summary>
            <div className="portal-sheet" onClick={(e: MouseEvent) => { if ((e.target as HTMLElement).closest('a')) close(false) }}>
              {nav.map(n => <a key={n.id} className="portal-sheet-a" href={`#${n.id}`}>{n.name}</a>)}
              {links.map(l => <a key={l.href} className="portal-sheet-a" href={l.href}>{l.name} →</a>)}
            </div>
          </details>
        )}
      </nav>
    </header>
  )
}
