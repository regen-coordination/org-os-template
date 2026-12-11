import { useEffect, useRef, useSyncExternalStore } from 'react'
import { Menu, type MenuEntry } from '../design/Menu.tsx'
import { setOrgTheme, shownOrgTheme, shownTheme, watchAppearance } from '../orgTheme.ts'
import { setTheme, systemTheme } from '../theme.ts'
import type { PortalBarModel, PortalTheme } from './bar.model.ts'

/** The instance's shared bar over a portal: org-os 0.7.1's sites bar (frame/SitesBar.tsx), drawn from the portal's
 *  model instead of the house's API, so a portal sits beside the instance's other sites under the same bar and the
 *  same worlds. Two changes from the house's: a rooted path is a plain link (a portal is a static site with no router),
 *  and nothing is asked of a server. The skin (`/instance-skin.css`) styles it; `design/css/sites.css` is the base. */

/** The site switcher: the bar shows only the site this is, as part of the lockup ("Org / Site ▾"). Opened, it lists the
 *  instance's sites in its order, each with its one-line note; the current one carries the lit dot and `aria-current`,
 *  a site elsewhere opens in its own tab and says so. A `<details>` disclosure; Escape or a click outside closes it. */
function SiteSwitch({ bar }: { bar: PortalBarModel }) {
  const box = useRef<HTMLDetailsElement>(null)
  useEffect(() => {
    const d = box.current
    if (!d) return
    const away = (e: MouseEvent) => { if (d.open && !d.contains(e.target as Node)) d.open = false }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape' && d.open) { e.stopPropagation(); d.open = false; d.querySelector('summary')?.focus() } }
    document.addEventListener('click', away)
    d.addEventListener('keydown', esc)
    return () => { document.removeEventListener('click', away); d.removeEventListener('keydown', esc) }
  }, [])
  const here = bar.sites.find(s => s.current)
  const whose = bar.label ? `${bar.label} sites` : 'Sites'
  return (
    <details ref={box} className="sites-switch">
      <summary aria-label={here ? `${whose}: you are on ${here.label}` : whose}>
        <span className="sites-here">{here ? here.label : 'Sites'}</span>
        <svg className="sites-chev" aria-hidden="true" width="10" height="10" viewBox="0 0 10 10"><path d="M2 3.5 5 6.5 8 3.5" fill="none" stroke="currentColor" strokeWidth="1.4" /></svg>
      </summary>
      <div className="sites-panel">
        <ul className="sites-l">
          {bar.sites.map(s => {
            const inside = <>
              <i className={s.current ? 'sites-dot lit' : 'sites-dot'} aria-hidden="true" />
              <span className="sites-text"><span className="sites-label">{s.label}</span>{s.note && <span className="sites-note">{s.note}</span>}</span>
            </>
            return (
              <li key={`${s.label} ${s.href}`}>
                {s.href.startsWith('/')
                  ? <a className="sites-a" href={s.href} aria-current={s.current ? 'page' : undefined}>{inside}</a>
                  : <a className="sites-a" href={s.href} aria-current={s.current ? 'page' : undefined} target="_blank" rel="noopener noreferrer">
                      {inside}<span className="sites-out" aria-hidden="true">↗</span><span className="sr-only"> (opens in a new tab)</span>
                    </a>}
              </li>
            )
          })}
        </ul>
      </div>
    </details>
  )
}

/** The bar's theme control: the instance's themes under Auto (its own look, light or dark as the device says); its
 *  face names what shows now. With none, one button that turns the page light or dark. */
function ThemeControl({ themes }: { themes: PortalTheme[] }) {
  const theme = useSyncExternalStore(watchAppearance, shownTheme, () => null)
  const picked = useSyncExternalStore(watchAppearance, shownOrgTheme, () => null)
  if (themes.length === 0) {
    const to = (theme ?? systemTheme()) === 'dark' ? 'light' : 'dark'
    return <button type="button" className="sites-theme" aria-label={`Switch to the ${to} theme`} onClick={() => { setOrgTheme(null); setTheme(to) }}>{to === 'light' ? 'Light' : 'Dark'}</button>
  }
  const on = themes.find(t => t.id === picked)
  const items: MenuEntry[] = [
    { type: 'radio', label: 'Auto', hint: 'Light or dark, as this device says', checked: !on && theme === null, onSelect: () => { setOrgTheme(null); setTheme(null) } },
    { type: 'separator' },
    ...themes.map(t => ({ type: 'radio' as const, label: t.label, ...(t.note ? { hint: t.note } : {}), checked: on?.id === t.id,
      onSelect: () => setOrgTheme({ id: t.id, scheme: t.scheme }) })),
  ]
  const face = <><i className="sites-swatch" aria-hidden="true" /><span className="sr-only">Theme: </span><span className="sites-theme-nm">{on ? on.label : theme === 'light' ? 'Light' : theme === 'dark' ? 'Dark' : 'Auto'}</span></>
  return <Menu label="Theme" face="sites-theme" text={face} items={items} trail={null} />
}

/** The bar: the lockup (the Orb a skin may draw, whose sites these are, the site switcher), the page's own sections
 *  when it is the page's only bar (`nav`, a commons portal: one bar, as the Commons site has), and at the far end the
 *  theme control. The home link goes to the current site. No sites, no bar. */
export function PortalBar({ bar, themes = [], nav = [] }: { bar: PortalBarModel; themes?: PortalTheme[]; nav?: { id: string; name: string }[] }) {
  if (bar.sites.length === 0) return null
  const home = bar.sites.find(s => s.current)?.href ?? bar.sites[0]!.href
  return (
    <nav className="sites" aria-label={bar.label ? `${bar.label} sites` : 'Sites'}>
      <div className="sites-lockup">
        {bar.label && <>
          <a className="sites-home" href={home} aria-label={`${bar.label}: home`}><span className="sites-mark" aria-hidden="true" /><span className="sites-org">{bar.label}</span></a>
          <span className="sites-slash" aria-hidden="true">/</span>
        </>}
        <SiteSwitch bar={bar} />
      </div>
      {nav.length > 0 && <div className="sites-nav">{nav.map(n => <a key={n.id} className="sites-nav-a" href={`#${n.id}`}>{n.name}</a>)}</div>}
      <div className="sites-tools"><ThemeControl themes={themes} /></div>
    </nav>
  )
}
