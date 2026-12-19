// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, cleanup, createEvent, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { renderToString } from 'react-dom/server'
import { PortalPage } from './PortalPage.tsx'
import { BOARD_HINT } from './MapPlate.tsx'
import { MembersOnly } from './MembersOnly.tsx'
import { Router } from 'wouter'
import { memoryLocation } from 'wouter/memory-location'
import { CONNECTION_LABEL, confirmedOnly, portalLead, withoutPeople, type PortalDocument, type PortalModel, type PortalProject } from './portal.ts'
import { HouseNode } from '../map/HouseNode.tsx'
import App from '../App.tsx'
import { renderAt } from '../test/render.tsx'
import { flowEnv } from '../test/flowEnv.ts'
import { PORTAL_PUBLIC } from '../test/fixtures/house/portal.ts'
import { BOARD_PROJECTS, NETWORK_PROJECTS, PORTAL_BOARD_MEMBERS, PORTAL_BOARD_PUBLIC, PORTAL_NETWORK_MEMBERS, PORTAL_NETWORK_PUBLIC, RKC_SETTINGS } from '../test/fixtures/house/portalNetwork.ts'
import { PORTAL_RIM_MEMBERS, PORTAL_RIM_PUBLIC } from '../test/fixtures/house/portalRim.ts'
import { PORTAL_RC_PREVIEW, PORTAL_RC_PUBLIC } from '../test/fixtures/house/portalRc.ts'
import { MAP_NODES } from '../test/fixtures/house/map.ts'
import { FIXED_NOW } from '../test/fixtures/parts.ts'
import { SAFE } from '../test/fixtures/house/org.ts'
import { TREASURY_SIGNERS } from '../test/fixtures/house/systems.ts'

const css = readFileSync(join(process.cwd(), '../portals/assets/portal.css'), 'utf8') // vitest runs from packages/admin
const house = readFileSync(join(process.cwd(), 'app/src/design/skins/house.css'), 'utf8')
const rule = (sel: string, from = css) => {
  const at = from.indexOf(`${sel} {`)
  expect(at, `no rule for ${sel}`).toBeGreaterThanOrEqual(0)
  return from.slice(from.indexOf('{', at) + 1, from.indexOf('}', at))
}
const narrow = css.slice(css.indexOf('@media (max-width: 899px) {'))

beforeEach(() => {
  flowEnv()
  // the map plate is 1000 wide, as on a desktop; the rest as flowEnv sizes it
  Object.defineProperty(HTMLElement.prototype, 'offsetWidth', { configurable: true, get() {
    return (this as HTMLElement).classList.contains('hmap') ? 1000 : parseFloat((this as HTMLElement).style.width) || 1
  } })
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }))
})
afterEach(() => { vi.unstubAllGlobals(); delete document.documentElement.dataset.theme })

const portal = (model: PortalModel = PORTAL_PUBLIC) => render(<PortalPage model={model} now={FIXED_NOW} />)
const section = (name: string) => screen.getByRole('region', { name })
/** The calls an organisation's panel draws: its "Calls it hosts" group's record rows. */
const hostedCalls = (panelId: string) => [...document.getElementById(panelId)!.querySelectorAll<HTMLElement>('.rim-group')]
  .find(g => g.getAttribute('aria-label') === 'Calls it hosts')!.querySelectorAll<HTMLDetailsElement>('details.portal-prow')
const drawn = async () => { await waitFor(() => expect(document.querySelectorAll('.portal-plate .react-flow__node').length).toBeGreaterThan(0)) }

describe('the top (§12.1)', () => {
  it('the neutral seal on a 26px solid square, the name in Fraunces; nav Who holds what · What we fund · Treasury · Decisions; Members (secondary) → sign-in', () => {
    portal()
    const top = screen.getByRole('banner')
    expect(top.querySelector('.portal-seal svg')).not.toBeNull()
    expect(top.querySelector('.portal-seal img')).toBeNull()
    expect(top.querySelector('.portal-name')!.textContent).toBe('Example DAO')
    const nav = within(top).getByRole('navigation', { name: 'The portal' })
    const plain = [...nav.querySelectorAll<HTMLAnchorElement>('.portal-nav-a')].map(a => [a.textContent, a.getAttribute('href')])
    expect(plain).toEqual([['Who holds what', '#who'], ['What we fund', '#fund'], ['Treasury', '#treasury'], ['Decisions', '#decisions']])
    const members = within(nav).getByRole('link', { name: 'Members' })
    expect(members.getAttribute('href')).toBe('/sign-in') // E-29: L5's route
    expect(members.className).toBe('btn secondary portal-members')
    expect(rule('.portal-seal')).toMatch(/inline-size: var\(--w-portal-seal\); block-size: var\(--w-portal-seal\)/)
    expect(rule('.portal-seal')).toContain('background: var(--solid)')
    expect(house).toMatch(/--w-portal-seal: 26px;/)
    expect(rule('.portal-name')).toMatch(/font: var\(--fw-medium\) var\(--fs-d-mark\)\/var\(--lh-ui\) var\(--display\)/)
    expect(house).toMatch(/--fs-d-mark: 1\.1875rem;/)
    expect(rule('.portal-nav')).toMatch(/font-size: var\(--fs-meta\); color: var\(--mute\)/)
  })

  it('the org’s own mark when its records give one', () => {
    portal({ ...PORTAL_PUBLIC, org: { ...PORTAL_PUBLIC.org, mark: '/mark.png' } })
    expect(screen.getByRole('banner').querySelector('.portal-seal img')!.getAttribute('src')).toBe('/mark.png')
  })

  it('under 900px the nav folds into a Menu button opening a sheet; Members stays', () => {
    portal()
    expect(rule('.portal-nav-a', narrow)).toContain('display: none')
    expect(rule('.portal-menu', narrow)).toContain('display: block')
    expect(rule('.portal-menu')).toContain('display: none')
    expect(narrow).not.toMatch(/portal-members/)
    const menu = screen.getByLabelText('Menu')
    const details = menu.closest('details')!
    expect(details.open).toBe(false)
    fireEvent.click(menu)
    expect(details.open).toBe(true)
    const sheet = details.querySelector('.portal-sheet')!
    expect([...sheet.querySelectorAll('a')].map(a => a.textContent)).toEqual(['Who holds what', 'What we fund', 'Treasury', 'Decisions'])
    expect(within(sheet as HTMLElement).queryByRole('link', { name: 'Members' })).toBeNull()
    // a followed link closes it; so does Esc, focus back on Menu
    fireEvent.click(sheet.querySelector('a')!)
    expect(details.open).toBe(false)
    fireEvent.click(menu)
    fireEvent.keyDown(sheet, { key: 'Escape' })
    expect(details.open).toBe(false)
    expect(document.activeElement).toBe(menu)
  })

  it('names the Hub’s sign-in at its own origin, and leaves Members out when the portal has no members’ side (L9)', () => {
    const { unmount } = portal({ ...PORTAL_PUBLIC, membersOrigin: 'https://hub.example.org/' })
    expect(screen.getByRole('link', { name: 'Members' }).getAttribute('href')).toBe('https://hub.example.org/sign-in')
    unmount()
    portal({ ...PORTAL_PUBLIC, membersOrigin: null })
    expect(screen.queryByRole('link', { name: 'Members' })).toBeNull()
  })
})

describe('the hero (§12.2)', () => {
  it('the H1 holds one <em>, the moss phrase; facts are figure over label', () => {
    portal()
    const h1 = screen.getByRole('heading', { level: 1 })
    expect(h1.textContent).toBe('Seeds and tools, shared along the river.')
    expect([...h1.querySelectorAll('em')].map(e => e.textContent)).toEqual(['shared along the river.'])
    expect(rule('.portal-h1 em')).toMatch(/font-style: italic; color: var\(--accent\)/)
    expect(document.querySelector('.portal-eyebrow')!.textContent).toBe('A growers’ cooperative · since 2024')
    const facts = [...document.querySelectorAll('.portal-hero .portal-fact')].map(f => [f.firstElementChild!.className, f.firstElementChild!.textContent, f.lastElementChild!.textContent])
    expect(facts).toEqual([
      ['portal-fact-f', '4 of 8', 'signers move funds'], ['portal-fact-f', '7', 'chains, one treasury'], ['portal-fact-f', '2', 'grant pools'],
    ])
    expect(rule('.portal-fact')).toContain('display: grid')
    expect(rule('.portal-fact-f')).toMatch(/var\(--fs-d-fact\)\/var\(--lh-ui\) var\(--display\)/)
  })

  it('does not print the description again when it is the tagline', () => {
    // the fixture's own tagline, with its phrase inside it (main's fixture since 0.7: the growers' cooperative)
    const line = PORTAL_PUBLIC.org.tagline
    portal({ ...PORTAL_PUBLIC, org: { ...PORTAL_PUBLIC.org, description: line } })
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(line)
    expect(document.querySelector('.portal-desc')).toBeNull()
  })

  it('two columns 1.25 : 1, bottom-aligned; one under 900px', () => {
    expect(rule('.portal-hero')).toMatch(/grid-template-columns: minmax\(0, 1\.25fr\) minmax\(0, 1fr\);[^}]*align-items: end/)
    expect(rule('.portal-hero', narrow)).toContain('grid-template-columns: minmax(0, 1fr)')
  })
})

describe('the map plate (§12.3)', () => {
  it('"How the DAO is arranged", "Read from its own records · 4 min ago"; nodes are links to the sections that show them', async () => {
    portal()
    const plate = section('How the DAO is arranged')
    expect(plate.querySelector('.portal-eyebrow')!.textContent).toBe('Read from its own records · 4 min ago')
    expect(plate.querySelector('time[data-volatile]')).not.toBeNull()
    await drawn()
    const links = [...plate.querySelectorAll<HTMLAnchorElement>('a.hnode')]
    expect(links.map(a => a.getAttribute('href')).sort()).toEqual(
      PORTAL_PUBLIC.map.items.flatMap(d => (d.href ? [d.href] : [])).sort())
    expect(links.find(a => a.getAttribute('href') === '#treasury')!.getAttribute('aria-label')).toMatch(/^Treasury, Safe/)
    // the linked Systems with no section are words, not controls
    expect(within(plate).queryByRole('link', { name: /^Karma GAP/ })).toBeNull()
    expect(rule('.portal-plate')).toMatch(/background: var\(--raised\);[^}]*border-radius: var\(--radius-plate\); box-shadow: var\(--shadow-raise\)/)
  })

  it('no attention, staged or draft state, even when the nodes carry them (C-32)', async () => {
    const lit = MAP_NODES.map((d, i) => ({ ...d, href: '#who', states: i === 0 ? [...d.states, 'draft' as const] : d.states }))
    expect(lit.some(d => d.states.includes('staged'))).toBe(true)
    expect(lit.some(d => d.need)).toBe(true)
    portal({ ...PORTAL_PUBLIC, map: { ...PORTAL_PUBLIC.map, items: lit } })
    await drawn()
    const plate = section('How the DAO is arranged')
    expect(plate.querySelectorAll('.is-needs, .is-staged, .is-draft, .hnode-dot, .hnode-tag')).toHaveLength(0)
    expect(plate.textContent).not.toMatch(/needs you|staged|not deployed/i)
  })
})

describe('the sections (§12.4)', () => {
  it('a 240px sticky label column (number in Mono, the name), leads 34em at most, sections --sp-17 above and --sp-15 below', () => {
    portal()
    const labels = [...document.querySelectorAll('.portal-sec')].map(s => [s.id, s.querySelector('.portal-sec-no')!.textContent, s.querySelector('h2')!.textContent])
    expect(labels).toEqual([['who', '01', 'Who holds what'], ['fund', '02', 'What we fund'], ['treasury', '03', 'Treasury'], ['decisions', '04', 'Decisions'], ['writing', '05', 'Writing']])
    expect(rule('.portal-sec')).toMatch(/grid-template-columns: var\(--w-portal-label\) minmax\(0, 1fr\);[^}]*padding-block: var\(--sp-17\) var\(--sp-15\)/)
    expect(house).toMatch(/--w-portal-label: 240px;/)
    expect(rule('.portal-sec-l')).toMatch(/position: sticky; inset-block-start: var\(--sp-12\)/)
    expect(rule('.portal-lead')).toMatch(/max-inline-size: var\(--w-portal-lead\); font: var\(--fw-regular\) var\(--fs-d-lead\)\/var\(--lh-d-lead\) var\(--display\)/)
    expect(house).toMatch(/--w-portal-lead: 34em;/)
    expect(rule('.portal')).toMatch(/max-inline-size: var\(--w-portal\); margin-inline: auto; padding-inline: var\(--sp-13\)/)
    expect(rule('.portal', narrow)).toContain('padding-inline: var(--sp-10)')
    expect(rule('.portal-sec', narrow)).toContain('grid-template-columns: minmax(0, 1fr)')
    expect(rule('.portal-sec-l', narrow)).toContain('position: static')
  })

  it('hats in Fraunces 18 indented by level, "open" for an empty hat; no wearer names', () => {
    portal()
    const who = section('Who holds what')
    const hats = [...who.querySelectorAll('.portal-hat')].map(li => [li.getAttribute('data-level'), li.querySelector('.portal-hat-n')!.textContent, li.querySelector('.portal-hat-l')!.textContent])
    expect(hats.slice(0, 4)).toEqual([['0', 'Steward Council', '5 wear it'], ['1', 'Treasury signer', '8 wear it'], ['0', 'Operations', '1 wears it'], ['1', 'Finance', '1 wears it']])
    expect(hats.find(h => h[1] === 'Regional coordinator')![2]).toBe('open')
    expect(rule('.portal-hat-n')).toMatch(/font: var\(--fw-regular\) var\(--fs-d-hat\)\/var\(--lh-d-row\) var\(--display\)/)
    expect(house).toMatch(/--fs-d-hat: 1\.125rem;/)
    expect(rule('.portal-hat[data-level="1"] .portal-hat-n')).toContain('padding-inline-start: var(--sp-12)')
    expect(who.textContent).not.toMatch(/0x[0-9a-f]{4}/i)
    for (const a of TREASURY_SIGNERS) expect(document.body.innerHTML).not.toContain(a)
    expect(who.textContent).not.toMatch(/Steward [AB]|Council steward|Ops lead|Treasury steward/)
  })

  it('pool cards: the balance figure and the unit in Mono, the purpose, the address chip; the open-decisions note', () => {
    portal()
    const fund = section('What we fund')
    const cards = [...fund.querySelectorAll('.portal-pool')]
    expect(cards.map(c => [c.querySelector('.portal-eyebrow')!.textContent, c.querySelector('h3')!.textContent, c.querySelector('.amt-v')!.textContent,
      c.querySelector('.amt-u')!.textContent!.trim(), c.querySelector('.portal-pool-p')!.textContent])).toEqual([
      ['Grant pool · Celo', 'Network Projects', '1,271', 'USDGLO', 'Work that serves the whole network'],
      ['Grant pool · Celo', 'Local Starter', '3,100', 'USDGLO', 'Seed funding for new local nodes'],
    ])
    expect(within(cards[0] as HTMLElement).getByRole('button', { name: /^Copy address 0x/ })).toBeTruthy()
    expect(rule('.portal-fig .amt-u')).toMatch(/var\(--mono\)/)
    expect(rule('.portal-fig .amt-v')).toMatch(/var\(--fs-d-fig\)\/var\(--lh-ui\) var\(--display\)/)
    expect(rule('.portal-card')).toContain('border-radius: var(--radius-portal-card)')
    expect(house).toMatch(/--radius-portal-card: 18px;/)
    const note = fund.querySelector('.portal-note')!
    expect(note.querySelector('.portal-pill')!.textContent).toBe('Open')
    expect(note.textContent).toBe('OpenThe Council is considering returning both pools to the treasury — DR-2026-010.')
  })

  it('treasury: signer dots, filled for the threshold, "Any 4 of 8", the full address in Mono, chain chips, "balances read 4 min ago"', () => {
    portal()
    const t = section('Treasury')
    const dots = t.querySelector('.portal-dots')!
    expect(dots.getAttribute('aria-label')).toBe('4 of 8 signatures needed')
    expect(dots.querySelectorAll('.portal-dot')).toHaveLength(8)
    expect(dots.querySelectorAll('.portal-dot.is-on')).toHaveLength(4)
    expect(within(t).getByRole('heading', { level: 3, name: 'Any 4 of 8' })).toBeTruthy()
    expect(t.textContent).toContain('Signers are whoever wears the Treasury signer hat.')
    const addr = t.querySelector('.addr-full')!
    expect(addr.textContent).toBe(SAFE)
    expect([...t.querySelectorAll('.chain-list .chain')].map(c => c.textContent)).toEqual(['Ethereum', 'Optimism', 'Arbitrum', 'Gnosis', 'Polygon', 'Base', 'Celo'])
    expect(t.querySelector('.portal-age')!.textContent).toBe('balances read 4 min ago')
    expect(rule('.portal-dot')).toMatch(/inline-size: var\(--w-portal-dot\);[^}]*border: var\(--w-portal-dot-ring\) solid var\(--accent\)/)
    expect(rule('.portal-dot.is-on')).toContain('background: var(--accent)')
    expect(house).toMatch(/--w-portal-dot: 20px;/)
  })

  it('decisions ledger: id Mono faint, title Fraunces 19, route and date, state pill (Executed in moss soft)', () => {
    portal()
    const d = section('Decisions')
    const rows = [...d.querySelectorAll('.portal-row')].map(r => [r.querySelector('.portal-row-id')!.textContent, r.querySelector('.portal-row-t')!.textContent,
      r.querySelector('.portal-row-s')!.textContent, r.querySelector('.portal-pill')!.textContent, r.querySelector('.portal-pill')!.className])
    expect(rows).toEqual([
      ['DR-2026-010', 'Return the Gardens pools to the treasury', 'Council · route T3 · opened 28 Sep 2026', 'Open', 'portal-pill'],
      ['DR-2026-011', 'Return the G$ to the treasury', 'Council · route T2 · executed 8 Oct 2026', 'Executed', 'portal-pill is-done'],
      ['DR-2026-009', 'A change to a restricted collection', 'Ops lead · route T1 · decided 14 Sep 2026', 'Decided', 'portal-pill'],
    ])
    expect(d.textContent).not.toContain('stipends') // the members-level decision is not on the portal
    expect(rule('.portal-row-id')).toMatch(/var\(--mono\);[^}]*color: var\(--faint\)/)
    expect(rule('.portal-row')).toContain('grid-template-columns: var(--w-portal-id) minmax(0, 1fr) auto')
    expect(rule('.portal-row-t')).toMatch(/var\(--fs-d-row\)\/var\(--lh-d-row\) var\(--display\)/)
    expect(house).toMatch(/--fs-d-row: 1\.1875rem;/)
    expect(rule('.portal-pill.is-done')).toMatch(/background: var\(--accent-soft\); color: var\(--accent\)/)
  })

  it('writing: the published pages as a ledger of titles and dates', () => {
    portal()
    const w = section('Writing')
    expect([...w.querySelectorAll('.portal-row')].map(r => [r.querySelector('a')!.textContent, r.querySelector('time')!.textContent]))
      .toEqual([['How the treasury is signed', '2 Oct 2026'], ['The spring call for local nodes: what was funded', '21 Sep 2026']])
  })
})

describe('members only (§6.3)', () => {
  it('reveals nothing: a lock glyph and "Members only", no title, kind or count', () => {
    const { container } = render(<MembersOnly />)
    const slot = container.firstElementChild!
    expect(slot.textContent).toBe('Members only')
    expect(slot.querySelector('svg')!.getAttribute('aria-hidden')).toBe('true')
    expect(slot.querySelectorAll('*:not(svg):not(svg *)')).toHaveLength(0)
    expect(MembersOnly.length).toBe(0) // it takes nothing it could show
  })
})

describe('the foot (§12.5)', () => {
  it('"Also on …", the daoURI with "EIP-4824", "A DAO-OS Hub"', () => {
    portal()
    const foot = screen.getByRole('contentinfo')
    const lines = [...foot.querySelectorAll('.portal-foot-p')].map(p => p.textContent)
    expect(lines).toEqual(['Also on Snapshot · Karma GAP · Gitcoin', 'daoURI https://door.example.org/.well-known/dao.json · EIP-4824', 'A DAO-OS Hub'])
    expect(within(foot).getByRole('link', { name: 'Snapshot' }).getAttribute('href')).toBe('https://snapshot.box/#/s:exampledao.eth')
    expect(foot.querySelector('.portal-uri')!.getAttribute('href')).toBe('https://door.example.org/.well-known/dao.json')
    expect(rule('.portal-uri')).toContain('font-family: var(--mono)')
  })

  it('no daoURI line without one', () => {
    const { daoUri: _, ...model } = PORTAL_PUBLIC
    portal(model)
    expect(screen.getByRole('contentinfo').textContent).not.toContain('EIP-4824')
  })
})

describe('the portal as a whole', () => {
  it('says "Hub", never "house": in its words, its accessible names and its title (Q66, E-28)', async () => {
    renderAt(<App />, '/portal')
    await drawn()
    const named = [...document.querySelectorAll('[aria-label], [title], [alt]')].map(e => `${e.getAttribute('aria-label')} ${e.getAttribute('title')} ${e.getAttribute('alt')}`)
    expect(`${document.body.textContent} ${named.join(' ')} ${document.title}`).not.toMatch(/house/i)
    expect(document.title).toBe('Example DAO')
  })

  it('follows the system’s light/dark: it clears a stored data-theme while mounted, without storing, and restores it on leaving (C-29); no theme toggle', () => {
    localStorage.setItem('org-os-admin.theme', 'dark')
    document.documentElement.dataset.theme = 'dark'
    const set = vi.spyOn(Storage.prototype, 'setItem')
    const { unmount } = portal()
    expect(document.documentElement.dataset.theme).toBeUndefined()
    expect(set).not.toHaveBeenCalled()
    expect(localStorage.getItem('org-os-admin.theme')).toBe('dark')
    expect(screen.queryByRole('button', { name: /theme|dark|light|appearance/i })).toBeNull()
    unmount()
    expect(document.documentElement.dataset.theme).toBe('dark')
    localStorage.removeItem('org-os-admin.theme')
  })

  // B4 (fix wave): /portal stands outside the Hub's frame, so it mounts its own live region — a copy is said to someone.
  it('says a copy out loud, through the portal’s own live region (4.1.3)', async () => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => {} }, configurable: true })
    try {
      // the portal alone, as the app draws it: no frame, and so no Hub provider with its region
      const loc = memoryLocation({ path: '/portal', record: true })
      render(<Router hook={loc.hook} searchHook={loc.searchHook}><App /></Router>)
      await drawn()
      fireEvent.click(screen.getAllByRole('button', { name: /^Copy address / })[0]!)
      await waitFor(() => expect(screen.getByTestId('live').textContent).toMatch(/^Copied 0x/))
    } finally { Reflect.deleteProperty(navigator, 'clipboard') }
  })

  it('/portal shows no write control, no frame and no tray, and says its values are fixtures', async () => {
    renderAt(<App />, '/portal')
    await drawn()
    expect(document.querySelectorAll('input, textarea, select, form, [contenteditable]')).toHaveLength(0)
    const buttons = screen.getAllByRole('button').map(b => b.getAttribute('aria-label') ?? b.textContent)
    for (const name of buttons) expect(name, `a control on the portal: ${name}`).toMatch(/^(Copy address .+|Fit to view)$/)
    expect(screen.queryByRole('region', { name: 'Changes' })).toBeNull()
    expect(screen.queryByRole('navigation', { name: 'Hub' })).toBeNull()
    expect(screen.getAllByRole('main')).toHaveLength(1)
    expect(screen.getByText(/^Sample values: this portal is drawn from fixtures\./)).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Skip to the portal' }).getAttribute('href')).toBe('#portal-main')
  })
})

/** How many times a row's summary shows that something is not confirmed (its visible words, the screen reader's own
 *  left out): the row's one mark. */
const notConfirmed = (row: Element) => {
  const summary = row.querySelector('summary')!.cloneNode(true) as HTMLElement
  summary.querySelectorAll('.sr-only').forEach(x => x.remove())
  return (summary.textContent!.match(/not (yet )?confirmed/g) ?? []).length
}

describe('the network sections (the rim radial, then Funding, Docs & artifacts and Ways to participate)', () => {
  const members = () => portal(PORTAL_NETWORK_MEMBERS)
  const pub = () => portal(PORTAL_NETWORK_PUBLIC)
  const network = () => section('Network')
  const row = (slug: string) => document.getElementById(`project-${slug}`) as HTMLDetailsElement
  const field = (rec: Element, label: string) => {
    const dt = [...rec.querySelectorAll('dt')].find(d => d.textContent === label)
    return dt ? dt.nextElementSibling as HTMLElement : null
  }

  it('draws the board’s plate, then the network, then the numbered sections with their leads; no Projects section', () => {
    members()
    const secs = [...document.querySelectorAll('.portal-sec')].map(s => [s.id, s.querySelector('.portal-sec-no')!.textContent, s.querySelector('h2')!.textContent])
    expect(secs).toEqual([['funding', '02', 'Funding'], ['docs', '03', 'Docs & artifacts'], ['participate', '04', 'Ways to participate']])
    for (const id of ['funding', 'docs', 'participate'] as const) {
      expect(document.getElementById(id)!.querySelector('.portal-lead')!.textContent).toBe(portalLead(PORTAL_NETWORK_MEMBERS, id))
    }
    // hero → the board's plate (unnumbered, no nav entry) → 01 the network
    const plate = document.querySelector('.portal-hero')!.nextElementSibling!
    expect(plate.className).toBe('portal-plate portal-plate-board')
    expect(plate.querySelector('h2')!.textContent).toBe('How these projects connect')
    expect(plate.querySelector('.portal-sec-no')).toBeNull()
    expect(plate.nextElementSibling!.id).toBe('network')
    expect(network().querySelector('h2')!.textContent).toBe('Network')
    // no Projects, Organisations, Calls, Ideas or Writing section, though the model holds calls, ideas and writing
    for (const name of ['Projects', 'Organisations', 'Calls', 'Ideas', 'Writing']) expect(screen.queryByRole('region', { name })).toBeNull()
    expect(document.body.textContent).not.toContain('Ecosystem tech tree')
    expect(document.body.textContent).not.toContain('The funding landscape')
    const nav = [...screen.getByRole('banner').querySelectorAll('.portal-nav-a')].map(a => a.textContent)
    expect(nav).toEqual(['Network', 'Funding', 'Docs & artifacts', 'Participate'])
    expect([...screen.getByRole('banner').querySelectorAll('.portal-nav-a')].map(a => a.getAttribute('href'))).toEqual(['#network', '#funding', '#docs', '#participate'])
    expect(document.querySelector('.portal-sec:last-of-type')!.id).toBe('participate')
    // every project once with its anchor; with no one on rim 1 to hold them here, under the rims
    expect([...network().querySelectorAll('details.portal-prow[id^="project-"]')].map(d => d.id).sort())
      .toEqual(NETWORK_PROJECTS.map(p => `project-${p.slug}`).sort())
    expect(network().textContent).toContain('Inclusion is not endorsement.')
  })

  it('a row shows name · lead · contact · status; it opens as the record, from its anchor too', () => {
    members()
    const s = row('orb-kit').querySelector('summary')!
    expect(s.className).toContain('drow')
    expect(s.querySelector('.drow-s')!.textContent).toBe('led by Nia')
    expect(s.querySelector('.drow-end')!.textContent).toBe('nia@example.orgactive')
    expect(row('kof').querySelector('summary .smark-word:last-child')).not.toBeNull()
    expect(row('kof').querySelector('summary .drow-end')!.textContent).toContain('early')
    expect(row('orb-kit').open).toBe(false)
    window.location.hash = '#project-kof'
    fireEvent(window, new HashChangeEvent('hashchange'))
    expect(row('kof').open).toBe(true)
    window.location.hash = ''
  })

  it('a row says it is open or closed, and what it is, though its glyph is hidden', () => {
    members()
    const s = row('orb-kit').querySelector('summary')!
    expect(s.getAttribute('aria-expanded')).toBe('false')
    expect(s.querySelector('.sr-only')!.textContent).toBe(', project')
    row('orb-kit').open = true
    fireEvent(row('orb-kit'), new Event('toggle'))
    expect(s.getAttribute('aria-expanded')).toBe('true')
    expect(document.getElementById('opportunity-kiln')!.querySelector('summary .sr-only')!.textContent).toBe(', funding call')
  })

  it('↓ and ↑ move between the rows of a list, one tab stop each (the house list)', async () => {
    members()
    const list = network().querySelector('.rim-more .dlist-ul')!
    await waitFor(() => expect([...list.querySelectorAll<HTMLElement>('summary[data-row]')].filter(r => r.tabIndex === 0)).toHaveLength(1))
    const [first, second] = [...list.querySelectorAll<HTMLElement>('summary[data-row]')]
    first!.focus()
    fireEvent.keyDown(first!, { key: 'ArrowDown' })
    expect(document.activeElement).toBe(second)
    expect(second!.tabIndex).toBe(0)
    fireEvent.keyDown(second!, { key: 'ArrowUp' })
    expect(document.activeElement).toBe(first)
  })

  it('a paused project with no lead and people only counted, in public: "no lead named", "3 people"', () => {
    pub()
    const poly = row('polygonum')
    expect(poly.querySelector('summary .drow-s')!.textContent).toBe('no lead named')
    expect(poly.querySelector('summary .drow-end')!.textContent).toBe('polygonum.example.orgpaused')
    expect(field(poly, 'Participants')!.textContent).toBe('3 people')
  })

  it('labels unconfirmed entries only in the members view', () => {
    const { unmount } = members()
    const grainfold = row('grainfold')
    expect(within(grainfold.querySelector('summary')!).getByText('not yet confirmed by its lead')).toBeTruthy()
    // the row shows it once, as its mark; its lead's name carries the dashed glyph and, for a screen reader, the words;
    // the record marks the lead
    const lead = grainfold.querySelector('summary .drow-s > span')!
    expect(lead.textContent).toBe('led by Aldo (not confirmed)')
    expect(lead.querySelector('.portal-unconf')!.getAttribute('aria-hidden')).toBe('true')
    expect(lead.querySelector('.sr-only')!.textContent).toBe(' (not confirmed)')
    expect(notConfirmed(grainfold)).toBe(1)
    expect(field(grainfold, 'Lead')!.textContent).toBe('Aldo not confirmed')
    const orgos = row('orb-kit')
    expect(field(orgos, 'Participants')!.textContent).toBe('Ana, Bo not confirmed, Cy withdrawn')
    expect(section('Funding').textContent).toContain('not yet confirmed by its proposer')
    unmount()
    pub()
    expect(document.body.textContent).not.toMatch(/not yet confirmed|not confirmed|withdrawn/)
    expect(document.getElementById('project-grainfold')).toBeNull()
    expect(document.body.textContent).not.toContain('Aldo')
    expect(document.getElementById('org-ridge-orchards')).toBeNull() // it was connected only through GrainFold
  })

  it('marks a withdrawn lead in the row, in the members’ preview only', () => {
    const withdrawn = (m: PortalModel): PortalModel => ({ ...m, projects: m.projects!.map(p => (p.slug === 'orb-kit' ? { ...p, lead: { ...p.lead!, withdrawn: true } } : p)) })
    const { unmount } = portal(withdrawn(PORTAL_NETWORK_MEMBERS))
    // one mark, the row's own: "withdrawn"; the lead's name carries the dashed glyph and the hidden word
    expect(row('orb-kit').querySelector('summary .drow-s > span')!.textContent).toBe('led by Nia (withdrawn)')
    expect([...row('orb-kit').querySelectorAll('summary .drow-s .smark-word')].map(w => w.textContent)).toEqual(['withdrawn'])
    expect(row('kof').querySelector('summary .drow-s > span')!.textContent).toBe('led by Nia')
    unmount()
    pub()
    expect(row('orb-kit').querySelector('summary .drow-s > span')!.textContent).toBe('led by Nia')
    expect(row('orb-kit').querySelector('summary .drow-s .smark-word')).toBeNull()
  })

  it('names confirmed participants and counts the rest', () => {
    pub()
    expect(field(row('orb-kit'), 'Participants')!.textContent).toBe('Ana and 2 others')
    expect(document.body.textContent).not.toMatch(/\bBo\b|\bCy\b/)
  })

  it('draws an unlinked home as text', () => {
    const { unmount } = members()
    const home = field(row('kof'), 'Home')!
    expect(home.textContent).toBe('Meadow Lab')
    expect(home.querySelector('a')).toBeNull()
    unmount()
    // a home that is a node on the rim links to it
    portal(PORTAL_BOARD_MEMBERS)
    expect(within(field(row('orb-kit'), 'Home')!).getByRole('link', { name: 'Reeds Cooperations', hidden: true }).getAttribute('href')).toBe('#org-reeds-cooperations')
  })

  it('draws nothing for a home the public build kept back (LIB5 K3): no Home row, no route text, no name', () => {
    const withheld = (m: PortalModel): PortalModel => ({ ...m, projects: m.projects!.map(p => (p.slug === 'kof' ? { ...p, home: { withheld: true } } : p)) })
    portal(withheld(PORTAL_NETWORK_MEMBERS))
    expect(field(row('kof'), 'Home')).toBeNull()
    expect(row('kof').querySelector('.rh-route')).toBeNull()
    expect(row('kof').textContent).not.toContain('Meadow Lab')
    expect(field(row('orb-kit'), 'Home')).not.toBeNull()
  })

  it('shows last checked, sources and a correct-this link on each record', () => {
    members()
    for (const p of NETWORK_PROJECTS) {
      const rec = row(p.slug)
      expect(rec.querySelector('.rh-meta')!.textContent).toContain('last checked 5 Nov 2026')
      const correct = within(rec.querySelector('.rh-meta') as HTMLElement).queryByRole('link', { name: 'Correct this' })
      expect(correct, p.slug).not.toBeNull()
      const sources = [...field(rec, 'Sources')!.querySelectorAll('a')].map(a => a.getAttribute('href'))
      expect(sources).toEqual(p.sources)
    }
    expect(within(row('orb-kit').querySelector('.rh-meta') as HTMLElement).getByRole('link', { name: 'Correct this' }).getAttribute('href')).toBe('mailto:nia@example.org')
    expect(field(row('coin-jar'), 'Sources')!.textContent).toBe('none on record')
    expect(document.body.innerHTML).not.toMatch(/repos\//)
  })

  it('the record: line, came from (once), moving to, hatched from, Linear, Willow, connections in the page’s words, and its small map', () => {
    members()
    const grainfold = row('grainfold')
    expect(grainfold.textContent).toContain('Campaigns that buy orchards and lease them back.')
    expect(field(grainfold, 'Came from')!.textContent).toBe('Ridge OrchardsIts earlier home, until Nov 2026.')
    expect(field(grainfold, 'Connections')).toBeNull() // hosted_by is drawn once, as came from
    const kof = row('kof')
    expect(field(kof, 'Moving to')!.textContent).toBe('Ridge Orchards')
    expect(field(kof, 'Hatched from')!.textContent).toBe('A catalogue of catalogues')
    expect(field(kof, 'Weave')!.querySelector('a')!.getAttribute('href')).toBe('https://willow.example.org/kof')
    expect(field(kof, 'Connections')!.textContent).toBe('works with Blackthorn Works · funds coin-jar (a grant round)')
    expect(field(kof, 'Connections')!.querySelector('a[href="#project-coin-jar"]')).not.toBeNull()
    const orgos = row('orb-kit')
    expect(field(orgos, 'Linear')!.querySelector('a')!.textContent).toBe('KC-35')
    expect(field(orgos, 'Connections')!.textContent).toBe(`${CONNECTION_LABEL.uses} KOF`)
    const mini = within(orgos).getByRole('group', { name: 'What orb-kit touches' })
    expect(mini.querySelector('.mini-n.is-me')!.textContent).toBe('orb-kit')
    const pills = [...mini.querySelectorAll('.mini-at:not(.mini-at-centre) .mini-n')].map(n => [n.textContent, n.getAttribute('href')])
    expect(pills).toEqual([['Reeds Cooperations', null], ['KOF', '#project-kof'], ['Nia', null], ['Ana', null], ['Bo', null], ['Cy', null]])
    expect(mini.querySelectorAll('.mini-n.is-dashed')).toHaveLength(2) // Bo not confirmed, Cy withdrawn
  })

  it('Funding carries the "early" pill; a call with a private link reads "ask <contact>", in its host’s panel', () => {
    portal(PORTAL_BOARD_MEMBERS)
    expect(section('Funding').querySelector('.portal-sec-l .portal-pill')!.textContent).toBe('early')
    expect(section('Docs & artifacts').querySelector('.portal-sec-l .portal-pill')).toBeNull()
    const calls = [...hostedCalls('rim-panel-organization-reeds-cooperations')]
    expect(calls.every(c => c.querySelector('summary')!.dataset.kind === 'call' && c.id === '')).toBe(true)
    expect(calls[0]!.textContent).toContain('ask the Reeds Cooperations hub')
    expect(calls[1]!.textContent).toContain('not yet confirmed by its host')
    expect(within(calls[1] as HTMLElement).getByRole('link', { name: 'Join', hidden: true }).getAttribute('href')).toBe('https://meet.example.org/evening')
  })

  it('Docs & artifacts: record rows — the kind’s glyph, title, kind and what it is of; open, its kind, access, of, line and link', () => {
    const { unmount } = members()
    const rows = [...section('Docs & artifacts').querySelectorAll<HTMLDetailsElement>('details.portal-prow')]
    expect(rows.map(r => r.id)).toEqual(['document-handbook', 'document-board'])
    expect(rows.map(r => r.querySelector('summary')!.dataset.kind)).toEqual(['doc', 'board'])
    expect(rows.map(r => r.querySelector('summary .drow-t')!.textContent)).toEqual(['The orb-kit handbook', 'The coordination board'])
    expect(rows[0]!.querySelector('summary .drow-s')!.textContent).toBe('docof orb-kit')
    expect(rows.map(r => r.querySelector('summary .drow-end')!.textContent)).toEqual(['open', 'group only'])
    expect(field(rows[0]!, 'Kind')!.textContent).toBe('doc')
    expect(field(rows[0]!, 'Access')!.textContent).toBe('open')
    expect(field(rows[1]!, 'Access')!.textContent).toBe('group only')
    expect(within(field(rows[0]!, 'Of')!).getByRole('link', { name: 'orb-kit' }).getAttribute('href')).toBe('#project-orb-kit')
    expect(within(field(rows[0]!, 'Link')!).getByRole('link', { name: 'docs.example.org/orb-kit' }).getAttribute('href')).toBe('https://docs.example.org/orb-kit')
    expect(rows[0]!.textContent).toContain('How an instance is run.')
    unmount()
    pub()
    const open = [...section('Docs & artifacts').querySelectorAll('details.portal-prow')]
    expect(open.map(r => r.querySelector('summary .drow-t')!.textContent)).toEqual(['The orb-kit handbook'])
    expect(section('Docs & artifacts').querySelector('summary .drow-end')).toBeNull()
    expect(section('Docs & artifacts').textContent).not.toMatch(/group only/)
    expect(document.body.innerHTML).not.toContain('board.example.org')
  })

  it('a project with no contact at all shows "no contact on record" in its Contact row, and no correct-this', () => {
    portal({ ...PORTAL_NETWORK_MEMBERS, projects: PORTAL_NETWORK_MEMBERS.projects!.map(p => p.slug === 'coin-jar' ? { ...p, contact: '', lead: p.lead && { ...p.lead, contact: undefined } } : p) })
    const rec = row('coin-jar')
    expect(field(rec, 'Contact')!.textContent).toBe('no contact on record')
    expect(rec.querySelector('.rh-meta')!.textContent).not.toMatch(/correct this/i)
  })

  it('a call\'s "ask <contact>" links the contact when it is a URL, or the URL inside it', () => {
    const calls = PORTAL_BOARD_MEMBERS.calls!
    portal({ ...PORTAL_BOARD_MEMBERS, calls: [
      { ...calls[0]!, id: 'call/a', join: { ask: 'the Reeds Cooperations hub (https://hub.regencoordination.xyz)' } },
      { ...calls[0]!, id: 'call/b', join: { ask: 'https://forum.example.org/c/calls' } },
      { ...calls[0]!, id: 'call/c', join: { ask: 'the Reeds Cooperations hub' } },
    ] })
    const rows = [...hostedCalls('rim-panel-organization-reeds-cooperations')]
    expect(rows[0]!.textContent).toContain('ask the Reeds Cooperations hub (https://hub.regencoordination.xyz)')
    expect(within(rows[0] as HTMLElement).getByRole('link', { name: 'https://hub.regencoordination.xyz', hidden: true }).getAttribute('href')).toBe('https://hub.regencoordination.xyz')
    expect(within(rows[1] as HTMLElement).getByRole('link', { name: 'https://forum.example.org/c/calls', hidden: true }).getAttribute('href')).toBe('https://forum.example.org/c/calls')
    expect(rows[2]!.textContent).toContain('ask the Reeds Cooperations hub')
    expect(rows[2]!.querySelector('a')).toBeNull()
  })

  it('draws funding as record rows, without amounts: funder, close date, mechanism, fits, proposals, Willow and grant-pool links', () => {
    members()
    const f = section('Funding')
    const rows = [...f.querySelectorAll<HTMLDetailsElement>('details.portal-prow')].filter(r => r.id.startsWith('opportunity-'))
    expect(rows.map(r => r.id)).toEqual(['opportunity-kiln', 'opportunity-nodes'])
    expect(rows[0]!.querySelector('summary')!.dataset.kind).toBe('funding')
    expect(rows[0]!.querySelector('summary .drow-s')!.textContent).toBe('A Foundationfits KOFMatched in Weave')
    expect(rows[0]!.querySelector('summary .drow-end')!.textContent).toBe('2 proposalscloses 1 Dec 2026')
    expect(rows[1]!.textContent).not.toContain('Matched in Weave')
    expect(field(rows[0]!, 'Funder')!.textContent).toBe('A Foundation')
    expect(field(rows[0]!, 'Closes')!.textContent).toBe('closes 1 Dec 2026')
    expect(field(rows[0]!, 'Mechanism')!.textContent).toBe('Open call')
    expect(within(field(rows[0]!, 'Fits')!).getByRole('link', { name: 'KOF' }).getAttribute('href')).toBe('#project-kof')
    expect([...field(rows[0]!, 'Proposals')!.querySelectorAll('a')].map(a => a.getAttribute('href'))).toEqual(['#proposal-kiln-bid', '#proposal-vault-bid'])
    const links = field(rows[0]!, 'Links')!
    expect(within(links).getByRole('link', { name: 'The call' }).getAttribute('href')).toBe('https://fund.example.org/call')
    expect(within(links).getByRole('link', { name: 'Its page in Weave' }).getAttribute('href')).toBe('https://willow.example.org/kiln')
    expect(within(links).getByRole('link', { name: 'Grant pool' }).getAttribute('href')).toBe('https://pools.example.org/kiln')
    expect(rows[1]!.textContent).not.toMatch(/closes|Willow|Grant pool|Proposal/)
    expect(field(rows[1]!, 'Fits')!.textContent).toBe('no project named yet')
    expect(f.textContent).not.toMatch(/[$€£¥]|\d[\d,.]*\s?(USD|EUR|USDC|USDGLO|DAI|ETH|k|K|M)\b/)
    // a proposal's anchor opens its own row
    const bid = document.getElementById('proposal-kiln-bid') as HTMLDetailsElement
    expect(bid.open).toBe(false)
    window.location.hash = '#proposal-kiln-bid'
    fireEvent(window, new HashChangeEvent('hashchange'))
    expect(bid.open).toBe(true)
    window.location.hash = ''
  })

  it('draws a call\'s caveat under its title and in its record, in both views (an unseen call never reads as seen)', () => {
    const caveat = 'As heard at the 5 Nov sync; not yet seen at source.'
    const withCaveat = (m: PortalModel): PortalModel => ({ ...m, funding: m.funding!.map(f => (f.id === 'opportunity/kiln' ? { ...f, caveat } : f)) })
    for (const model of [PORTAL_NETWORK_MEMBERS, PORTAL_NETWORK_PUBLIC]) {
      const { unmount } = portal(withCaveat(model))
      const row = document.getElementById('opportunity-kiln') as HTMLDetailsElement
      expect(row.querySelector('summary .drow-s')!.textContent, model.view).toContain(caveat)
      expect(field(row, 'Caveat')!.textContent, model.view).toBe(caveat)
      // a call with no caveat draws none
      expect(field(document.getElementById('opportunity-nodes')!, 'Caveat'), model.view).toBeNull()
      unmount()
    }
  })

  it('shows each proposal in its own row, without opening it: its status, its call, what it is centred on, its partners and its people', () => {
    const { unmount } = members()
    const group = section('Funding')
    expect(group.querySelector('#proposals')!.textContent).toBe('Proposals in preparation')
    const bids = ['proposal-kiln-bid', 'proposal-vault-bid'].map(id => document.getElementById(id) as HTMLDetailsElement)
    expect(bids.map(b => b.querySelector('summary .drow-t')!.textContent)).toEqual(['A kiln bid', 'A vault bid'])
    expect(bids.every(b => b.querySelector('summary')!.dataset.kind === 'proposal')).toBe(true)
    // all of it is said in the summary, as words: a summary holds no link (it is the row's own control); opened, the
    // record links them
    const s0 = bids[0]!.querySelector('summary')!
    expect(s0.textContent).toContain('in preparation · idea')
    expect(s0.textContent).toContain('for Kilns and small workshops')
    expect(s0.textContent).toContain('centred on KOF')
    expect(s0.textContent).toContain('with Reeds Cooperations · Blackthorn Works')
    expect(s0.textContent).toContain('proposed by Nia · with Nia, Bo (not confirmed)')
    // a confirmed proposal's unconfirmed contributor: the dashed glyph and the hidden words in its row, no visible mark;
    // its record marks them
    expect(s0.querySelectorAll('.portal-unconf')).toHaveLength(1)
    expect(notConfirmed(bids[0]!)).toBe(0)
    expect(notConfirmed(bids[1]!)).toBe(1)
    expect(field(bids[0]!, 'People')!.textContent).toBe('proposed by Nia · with Nia, Bo not confirmed')
    expect(section('Funding').querySelectorAll('summary a')).toHaveLength(0)
    const rec = bids[0]!.querySelector('.portal-rec') as HTMLElement
    expect(within(rec).getByRole('link', { name: 'Kilns and small workshops', hidden: true }).getAttribute('href')).toBe('#opportunity-kiln')
    expect(within(rec).getByRole('link', { name: 'KOF', hidden: true }).getAttribute('href')).toBe('#project-kof')
    expect(bids[1]!.querySelector('summary')!.textContent).toContain('not yet confirmed by its proposer')
    expect(bids[0]!.textContent).toContain('A joint application for a shared kiln.')
    // the call row says how many proposals answer it; its record links them
    const call = document.getElementById('opportunity-kiln')!
    expect(call.querySelector('summary .drow-end')!.textContent).toContain('2 proposals')
    expect([...call.querySelectorAll('.portal-rec a[href^="#proposal-"]')].map(a => a.getAttribute('href'))).toEqual(['#proposal-kiln-bid', '#proposal-vault-bid'])
    unmount()
    // its Willow link, when it has one: in its record
    const one = { ...PORTAL_NETWORK_MEMBERS, proposals: [PORTAL_NETWORK_MEMBERS.proposals![0]!] }
    portal({ ...one, proposals: [{ ...one.proposals[0]!, weave: 'https://willow.example.org/p/kiln-bid' }] })
    const row = document.getElementById('proposal-kiln-bid')!
    expect(row.querySelector('summary a')).toBeNull()
    expect(within(row.querySelector('.portal-rec') as HTMLElement).getByRole('link', { name: 'Its page in Weave', hidden: true }).getAttribute('href')).toBe('https://willow.example.org/p/kiln-bid')
  })

  it('in public, a proposal is named only with its proposer\'s yes and its people only with theirs; no unconfirmed proposal', () => {
    pub()
    expect(document.getElementById('proposal-vault-bid')).toBeNull()
    const bid = document.getElementById('proposal-kiln-bid')!
    expect(bid.querySelector('summary')!.textContent).toContain('proposed by Nia · with Nia and 1 other')
    expect(document.body.textContent).not.toMatch(/vault bid|\bBo\b|Aldo/)
  })

  it('opens with joint fundraising: Reeds Commons, proposed and under discussion, then Furrow Commons and Willow; then proposals; then calls', () => {
    portal(PORTAL_BOARD_MEMBERS)
    const f = section('Funding')
    expect([...f.querySelectorAll('h3')].map(h => h.textContent)).toEqual(['Joint fundraising', 'Proposals in preparation', 'Funding calls'])
    const ids = [...f.querySelectorAll('details.portal-prow')].map(r => r.id)
    expect(ids).toEqual(['joint-fundraising', 'joint-furrow-commons', 'joint-willow', 'proposal-kiln-bid', 'proposal-vault-bid', 'opportunity-kiln', 'opportunity-nodes'])
    const regen = document.getElementById('joint-fundraising')!
    expect(regen.querySelector('summary')!.dataset.kind).toBe('organisation')
    expect(regen.querySelector('summary .drow-t')!.textContent).toBe('Reeds Commons')
    expect(regen.querySelector('summary')!.textContent).toContain('proposed container, under discussion')
    expect(regen.querySelector('summary')!.textContent).toContain('A shared purse some of them would like; nobody has said yes.')
    const fc = document.getElementById('joint-furrow-commons')!
    expect(fc.querySelector('summary')!.dataset.kind).toBe('project')
    expect(fc.querySelector('summary')!.textContent).toContain('home: Reeds Commons')
    expect(fc.querySelector('summary')!.textContent).toContain('not yet confirmed by its lead')
    expect(notConfirmed(fc)).toBe(1)
    expect(field(fc, 'Status')).not.toBeNull()
  })

  it('draws no joint-fundraising block when the model has none of it, and in public only what is confirmed', () => {
    const none = portal({ ...PORTAL_NETWORK_MEMBERS, jointFundraising: {} })
    expect(section('Funding').textContent).not.toContain('Joint fundraising')
    expect(document.getElementById('joint-fundraising')).toBeNull()
    none.unmount()
    portal(PORTAL_BOARD_PUBLIC)
    // Furrow Commons and Willow are unconfirmed: gone in public; the container, a proposed thing, stays as proposed
    expect(document.getElementById('joint-furrow-commons')).toBeNull()
    expect(document.getElementById('joint-willow')).toBeNull()
    expect(document.getElementById('joint-fundraising')).not.toBeNull()
  })

  it('a closed call stays for 30 days after it closed and is marked "just closed"; an older one is not shown', () => {
    // FIXED_NOW is 2026-10-17
    const call = (slug: string, closeDate: string, isOpen = false) => ({ id: `opportunity/${slug}`, title: slug, funder: 'F', url: '', closeDate, isOpen, fits: [] })
    portal({ ...PORTAL_NETWORK_MEMBERS, proposals: [], jointFundraising: {}, funding: [
      call('d29', '2026-09-18'), call('d30', '2026-09-17'), call('d31', '2026-09-16'), call('open-old', '2026-01-01', true),
    ] })
    const rows = [...section('Funding').querySelectorAll('details.portal-prow')]
    expect(rows.map(r => r.id)).toEqual(['opportunity-d29', 'opportunity-d30', 'opportunity-open-old'])
    expect(rows.map(r => r.querySelector('summary .drow-end')!.textContent!.includes('just closed'))).toEqual([true, true, false])
    // one mark, not two; a closed call whose date is still ahead is plain "closed"
    expect(rows[0]!.querySelector('summary .drow-end')!.textContent).toBe('closed 18 Sep 2026 · just closed')
    expect(rows[0]!.querySelectorAll('summary .drow-end .portal-pill')).toHaveLength(1)
    document.body.innerHTML = ''
    portal({ ...PORTAL_NETWORK_MEMBERS, proposals: [], jointFundraising: {}, funding: [call('ahead', '2026-11-01')] })
    expect(document.getElementById('opportunity-ahead')!.querySelector('summary .drow-end')!.textContent).toBe('closed 1 Nov 2026')
  })

  const publicBoard = () => {
    const person = (name: string) => ({ name, role: 'lead' as const, confirmed: false })
    const projects = BOARD_PROJECTS.map(p => p.slug === 'furrow-commons' ? { ...p, confirmed: true, lead: person('Hidden Lead'), weave: 'https://willow.example.org/fc' }
      : p.slug === 'willow' ? { ...p, confirmed: true } : p)
    const doc = (slug: string, title: string, of?: { id: string; name: string; linked: boolean }) =>
      ({ id: `document/${slug}`, title, kind: 'doc' as const, url: `https://d.example/${slug}`, access: 'open' as const, ...(of ? { of } : {}) })
    return confirmedOnly({ ...PORTAL_BOARD_MEMBERS, projects, documents: [
      doc('of-grainfold', 'GrainFold notes', { id: 'project/grainfold', name: 'GrainFold', linked: true }),
      doc('of-fc', 'FC notes', { id: 'project/furrow-commons', name: 'Furrow Commons', linked: true }),
      doc('of-rc', 'Council notes', { id: 'organization/reeds-cooperations', name: 'Reeds Cooperations', linked: true }),
    ] })
  }

  it('in public, a confirmed Furrow Commons and Willow appear in the joint block, an unnamed lead dropped, with the Willow row', () => {
    portal(publicBoard())
    expect(document.getElementById('joint-furrow-commons')).not.toBeNull()
    expect(document.getElementById('joint-willow')).not.toBeNull()
    const fc = document.getElementById('joint-furrow-commons')!
    expect(fc.querySelector('summary')!.textContent).toContain('no lead named')
    expect(document.body.textContent).not.toContain('Hidden Lead')
    expect(within(field(fc, 'Links')!).getByRole('link', { name: 'Its page in Weave' }).getAttribute('href')).toBe('https://willow.example.org/fc')
    expect(field(document.getElementById('joint-willow')!, 'Links')).toBeNull()
  })

  it('in public, a document of an unconfirmed project names nobody and sits last in its kind; no group-only document', () => {
    portal(publicBoard())
    const groups = [...section('Docs & artifacts').querySelectorAll('[data-group]')]
    expect(groups.map(g => g.querySelector('h3')!.textContent)).toEqual(['Docs · 3'])
    expect([...groups[0]!.querySelectorAll('summary .drow-t')].map(t => t.textContent)).toEqual(['Council notes', 'FC notes', 'GrainFold notes'])
    expect(section('Docs & artifacts').textContent).not.toMatch(/\bof GrainFold|group only/)
  })

  it('Docs & artifacts: grouped by kind — Docs, Notes, Datasets, Repositories, Boards, Sites, each with its count, only those with any', () => {
    const doc = (slug: string, kind: PortalDocument['kind'], access: PortalDocument['access'] = 'open') =>
      ({ id: `document/${slug}`, title: `The ${slug}`, kind, url: `https://d.example/${slug}`, access })
    const kinds: PortalDocument['kind'][] = ['site', 'board', 'repo', 'dataset', 'notes', 'doc']
    const { unmount } = portal({ ...PORTAL_NETWORK_MEMBERS, documents: [...kinds.map(k => doc(k, k)), doc('repo-2', 'repo'), doc('closed-notes', 'notes', 'group')] })
    const heads = () => [...section('Docs & artifacts').querySelectorAll('[data-group] > h3')].map(h => h.textContent)
    expect(heads()).toEqual(['Docs · 1', 'Notes · 2', 'Datasets · 1', 'Repositories · 2', 'Boards · 1', 'Sites · 1'])
    expect([...section('Docs & artifacts').querySelectorAll('[data-group]')].map(g => g.getAttribute('data-group'))).toEqual(['doc', 'notes', 'dataset', 'repo', 'board', 'site'])
    unmount()
    // public: no group-only document, and a kind with none left is not drawn
    portal(confirmedOnly({ ...PORTAL_NETWORK_MEMBERS, documents: [doc('repo', 'repo'), doc('closed-notes', 'notes', 'group')] }))
    expect(heads()).toEqual(['Repositories · 1'])
    expect(document.body.innerHTML).not.toContain('closed-notes')
  })

  it('Docs & artifacts: inside a kind, the commons’ own and its projects’ first, then Reeds Cooperations’s, then others A–Z by what they are of, then those of nothing', () => {
    const RHC = { id: 'organization/reeds-hearthold-commons', name: 'Reeds Hearthold Commons', linked: true }
    const doc = (slug: string, title: string, of?: { id: string; name: string; linked: boolean }) =>
      ({ id: `document/${slug}`, title, kind: 'doc' as const, url: `https://d.example/${slug}`, access: 'open' as const, ...(of ? { of } : {}) })
    const portalProject = { ...NETWORK_PROJECTS.find(p => p.slug === 'orb-kit')!, id: 'project/rhc-portal', slug: 'rhc-portal', name: 'RHC portal', home: RHC }
    const org = (id: string, name: string) => ({ id: `organization/${id}`, name, linked: true })
    portal({ ...PORTAL_NETWORK_MEMBERS, projects: [...NETWORK_PROJECTS, portalProject],
      organisations: [...PORTAL_NETWORK_MEMBERS.organisations!, { id: RHC.id, name: RHC.name, line: '', projects: [] }],
      documents: [
        doc('loose', 'A loose note'), doc('zed', 'Zed paper', org('zed', 'Zed Org')), doc('rc', 'Council notes', org('reeds-cooperations', 'Reeds Cooperations')),
        doc('alpha', 'Alpha paper', org('alpha', 'Alpha Org')), doc('proj', 'Portal notes', { id: 'project/rhc-portal', name: 'RHC portal', linked: true }),
        doc('rhc', 'Commons handbook', RHC), doc('handbook', 'The orb-kit handbook', { id: 'project/orb-kit', name: 'orb-kit', linked: true }),
      ] })
    const titles = [...section('Docs & artifacts').querySelectorAll('summary .drow-t')].map(t => t.textContent)
    // orb-kit is homed in Reeds Cooperations: its document is Reeds Cooperations's
    expect(titles).toEqual(['Portal notes', 'Commons handbook', 'Council notes', 'The orb-kit handbook', 'Alpha paper', 'Zed paper', 'A loose note'])
    // every row says what it is of, the group no longer saying it
    const sub = (id: string) => document.getElementById(`document-${id}`)!.querySelector('summary .drow-s')!.textContent
    expect(sub('proj')).toBe('docof RHC portal')
    expect(sub('rhc')).toBe('docof Reeds Hearthold Commons')
    expect(sub('rc')).toBe('docof Reeds Cooperations')
    expect(sub('loose')).toBe('doc')
  })

  it('Docs & artifacts: no "of …" when a document is of itself (same title, or its title starts with it)', () => {
    const RCO = { id: 'organization/reeds-cooperations', name: 'Reeds Cooperations', linked: true }
    const same = { id: 'document/m', title: 'Toolkit field book', kind: 'doc' as const, url: 'https://d.example/m', access: 'open' as const, of: { id: 'project/toolkit-field-book', name: 'Toolkit field book', linked: false } }
    const starts = { ...same, id: 'document/n', title: 'Toolkit field book, June iteration' }
    const other = { ...same, id: 'document/o', title: 'Annexes', of: RCO }
    const first = portal({ ...PORTAL_NETWORK_MEMBERS, documents: [same, starts, other] })
    const sub = (id: string) => document.getElementById(`document-${id}`)!.querySelector('summary .drow-s')!.textContent
    expect(sub('m')).toBe('doc')
    expect(sub('n')).toBe('doc')
    expect(field(document.getElementById('document-m')!, 'Of')).toBeNull()
    // not a self-reference: it says what it is of
    expect(sub('o')).toBe('docof Reeds Cooperations')
    // word boundary: "Toolkit" is not of "Tool"; an empty name matches nothing
    const tool = { ...same, id: 'document/p', title: 'Toolkit', of: { id: 'project/tool', name: 'Tool', linked: false } }
    const blank = { ...same, id: 'document/q', title: 'Whatever', of: { id: 'project/blank', name: '', linked: false } }
    first.unmount()
    portal({ ...PORTAL_NETWORK_MEMBERS, documents: [tool, blank] })
    expect(field(document.getElementById('document-p')!, 'Of')).not.toBeNull()
    expect(field(document.getElementById('document-q')!, 'Of')).not.toBeNull()
    expect(section('Docs & artifacts').textContent).not.toMatch(/of Toolkit field book/)
  })
})

describe('a deep link on load', () => {
  afterEach(() => { window.location.hash = '' })
  it('opens its row and scrolls to it (the page draws after the browser looked for the anchor)', async () => {
    const seen: Element[] = []
    const was = Element.prototype.scrollIntoView
    Element.prototype.scrollIntoView = function (this: Element) { seen.push(this) }
    try {
      window.location.hash = '#document-handbook'
      portal(PORTAL_NETWORK_MEMBERS)
      const row = document.getElementById('document-handbook') as HTMLDetailsElement
      expect(row.open).toBe(true)
      await waitFor(() => expect(seen).toContain(row))
    } finally { Element.prototype.scrollIntoView = was }
  })
})

describe('the network section', () => {
  afterEach(() => { window.location.hash = '' })
  it('shows its number, 01, as every numbered section does; the network’s hero gives its headline the wider column', () => {
    portal(PORTAL_RIM_MEMBERS)
    expect(document.getElementById('network')!.querySelector('.portal-sec-no')!.textContent).toBe('01')
    expect(document.querySelector('.portal-hero')!.className).toContain('portal-hero-wide')
    expect(rule('.portal-hero-wide')).toContain('grid-template-columns: minmax(0, 2.2fr) minmax(0, 1fr)')
  })

  it('a DAO’s hero keeps 1.25 : 1', () => {
    portal()
    expect(document.querySelector('.portal-hero')!.className).toBe('portal-hero')
  })

  it('#projects, the old Projects section’s anchor, lands on the network (and is scrolled to on load)', async () => {
    const seen: Element[] = []
    const was = Element.prototype.scrollIntoView
    Element.prototype.scrollIntoView = function (this: Element) { seen.push(this) }
    try {
      window.location.hash = '#projects'
      portal(PORTAL_RIM_MEMBERS)
      const target = document.getElementById('projects')!
      expect(target.closest('section')!.id).toBe('network')
      await waitFor(() => expect(seen).toContain(target))
    } finally { Element.prototype.scrollIntoView = was }
  })
})

describe('every in-page link lands on something drawn', () => {
  const dangling = () => [...document.querySelectorAll<HTMLAnchorElement>('a[href^="#"]')]
    .map(a => a.getAttribute('href')!.slice(1)).filter(id => id && !document.getElementById(decodeURIComponent(id)))
  for (const [name, model] of Object.entries({
    'rim members': PORTAL_RIM_MEMBERS, 'rim public': PORTAL_RIM_PUBLIC, 'network members': PORTAL_NETWORK_MEMBERS, 'board public': PORTAL_BOARD_PUBLIC,
    // a public model with no confirmed project: no network section, so no #org- or #project- link at all
    'no project shown': confirmedOnly({ ...PORTAL_BOARD_MEMBERS, projects: PORTAL_BOARD_MEMBERS.projects!.map(p => ({ ...p, confirmed: false })) }),
  })) {
    it(name, () => {
      portal(model)
      expect(dangling()).toEqual([])
    })
  }

  it('with no project to show, a reference to an organisation or project is plain text', () => {
    portal({ ...PORTAL_NETWORK_MEMBERS, projects: [] })
    expect(document.getElementById('network')).toBeNull()
    expect(document.querySelectorAll('a[href^="#org-"], a[href^="#project-"]')).toHaveLength(0)
    expect(document.getElementById('document-handbook')!.textContent).toContain('orb-kit')
  })
})

describe('our own funds (iteration 4e): Funding opens with them', () => {
  const sec = () => section('Funding')
  const field = (rec: Element, label: string) => [...rec.querySelectorAll('dt')].find(d => d.textContent === label)?.nextElementSibling as HTMLElement | undefined

  it('"Our own funds · n" before joint fundraising, each a record row: the fund glyph, kind · chain · status, its one mark; opened, its record', () => {
    portal(PORTAL_RIM_MEMBERS)
    expect([...sec().querySelectorAll('h3')].map(h => h.textContent).slice(0, 2)).toEqual(['Our own funds · 2', 'Joint fundraising'])
    const rows = [...sec().querySelectorAll<HTMLDetailsElement>('details.portal-prow')].filter(d => d.id.startsWith('fund-'))
    expect(rows.map(r => r.id)).toEqual(['fund-rc-tool-pool', 'fund-rc-chest'])
    expect(rows.every(r => r.querySelector('summary')!.dataset.kind === 'fund')).toBe(true)
    const [pool, safe] = rows as [HTMLDetailsElement, HTMLDetailsElement]
    expect([...pool.querySelectorAll('summary .drow-s > span:not(.smark)')].map(s => s.textContent)).toEqual(['Gardens pool', 'Celo', 'active'])
    expect(notConfirmed(pool)).toBe(0)
    expect(pool.querySelector('summary')!.textContent).toContain('not yet reviewed')
    expect(safe.querySelector('summary')!.textContent).not.toContain('not yet reviewed')
    expect([...safe.querySelectorAll('.portal-rec dt')].map(d => d.textContent)).toEqual(['Belongs to', 'Kind', 'Chain', 'Address', 'Signers', 'Status', 'Sources'])
    expect(field(safe, 'Belongs to')!.textContent).toBe('Reeds Cooperations')
    expect(field(safe, 'Signers')!.textContent).toBe('5')
    // the address shortened, the whole of it in its link (the fund's own page)
    const a = within(field(safe, 'Address')!).getByRole('link', { hidden: true })
    expect(a.textContent).toBe('0x0000…00c5')
    expect(a.getAttribute('href')).toBe('https://safe.example.org/rc')
    expect(a.getAttribute('title')).toBe('0x00000000000000000000000000000000000000c5')
    expect(field(pool, 'Address')!.textContent).toBe('not on record')
    expect(field(pool, 'Signers')).toBeUndefined() // R62: a signer count only when a source gives the fund's own
  })

  it('in public: only the reviewed fund', () => {
    portal(PORTAL_RIM_PUBLIC)
    expect([...sec().querySelectorAll('h3')].map(h => h.textContent)[0]).toBe('Our own funds · 1')
    expect([...sec().querySelectorAll('details.portal-prow')].filter(d => d.id.startsWith('fund-')).map(d => d.id)).toEqual(['fund-rc-chest'])
    expect(sec().textContent).not.toMatch(/Gardens pool|not yet reviewed/)
  })
})

describe('who is active: never a count or a date on the page', () => {
  it('the members’ preview and the public page say "joins the syncs" and nothing more', () => {
    for (const model of [PORTAL_RIM_MEMBERS, PORTAL_RIM_PUBLIC]) {
      const { unmount, container } = portal(model)
      expect(container.textContent).toContain('joins the syncs')
      expect(container.textContent).not.toMatch(/syncs_joined|last joined|\d+ syncs|\d+ of the window/i)
      unmount()
    }
    expect(JSON.stringify(PORTAL_RIM_PUBLIC)).not.toMatch(/syncs_joined|last_joined|"window"/)
  })
})

describe('Ways to participate (the last section): the calls, and the ways in', () => {
  const sec = () => section('Ways to participate')
  const group = (head: RegExp) => [...sec().querySelectorAll<HTMLElement>('[data-group]')].find(g => head.test(g.querySelector('h3')!.textContent!))!
  const field = (rec: Element, label: string) => {
    const dt = [...rec.querySelectorAll('dt')].find(d => d.textContent === label)
    return dt ? dt.nextElementSibling as HTMLElement : null
  }
  afterEach(() => { window.location.hash = '' })

  it('the calls as record rows at their anchors: name over host and cadence; opened, its record: Host, Cadence, Time zone, For whom, Join or Ask, Sources', () => {
    portal(PORTAL_RIM_MEMBERS)
    expect(sec().querySelector('.portal-lead')!.textContent).toBe('Where to show up and how to join: the calls, and the doors each group keeps open.')
    expect([...sec().querySelectorAll('[data-group] > h3')].map(h => h.textContent)).toEqual(['Calls · 2', 'Ways in · 2'])
    const rows = [...group(/^Calls/).querySelectorAll<HTMLDetailsElement>('details.portal-prow')]
    expect(rows.map(r => r.id)).toEqual(['call-reeds-hearthold-commons-sync', 'call-rc-open-evening'])
    expect(rows.every(r => r.querySelector('summary')!.dataset.kind === 'call')).toBe(true)
    const [sync, spotlight] = rows as [HTMLDetailsElement, HTMLDetailsElement]
    expect(sync.querySelector('summary .drow-t')!.textContent).toBe('Reeds Hearthold Commons sync')
    expect([...sync.querySelectorAll('summary .drow-s > span:not(.smark)')].map(x => x.textContent)).toEqual(['Reeds Hearthold Commons', 'Every three weeks'])
    expect([...sync.querySelectorAll('.portal-rec dt')].map(d => d.textContent)).toEqual(['Host', 'Cadence', 'Time zone', 'For whom', 'Ask', 'Sources'])
    expect([...spotlight.querySelectorAll('.portal-rec dt')].map(d => d.textContent)).toEqual(['Host', 'Cadence', 'Time zone', 'For whom', 'Join', 'Sources'])
    expect(field(sync, 'Host')!.textContent).toBe('Reeds Hearthold Commons')
    expect(field(sync, 'Time zone')!.textContent).toBe('UTC')
    expect(field(sync, 'For whom')!.textContent).toBe('People working on the commons')
    expect(within(field(sync, 'Sources')!).getByRole('link', { name: 'notes.example.org/sync', hidden: true }).getAttribute('href')).toBe('https://notes.example.org/sync')
    expect(field(spotlight, 'Sources')!.textContent).toBe('none on record')
    // Join when the call has a link of its own, else "ask …"; a summary holds no link
    expect(field(sync, 'Ask')!.textContent).toBe('ask the group')
    expect(field(sync, 'Ask')!.querySelector('a')).toBeNull()
    expect(within(field(spotlight, 'Join')!).getByRole('link', { name: 'Join', hidden: true }).getAttribute('href')).toBe('https://meet.example.org/evening')
    expect(sec().querySelectorAll('summary a')).toHaveLength(0)
    // the members' preview marks an unconfirmed call once
    for (const r of rows) {
      expect(notConfirmed(r)).toBe(1)
      expect(r.querySelector('summary')!.textContent).toContain('not yet confirmed by its host')
    }
  })

  it('the host by its organisation’s name (hostId), else as the call names it', () => {
    const calls = PORTAL_RIM_MEMBERS.calls!
    portal({ ...PORTAL_RIM_MEMBERS, calls: [{ ...calls[0]!, host: 'the RHC' }, { ...calls[1]!, hostId: undefined, host: 'A host of its own' }] })
    const subs = [...group(/^Calls/).querySelectorAll('summary .drow-s > span:first-child')].map(x => x.textContent)
    expect(subs).toEqual(['Reeds Hearthold Commons', 'A host of its own'])
  })

  it('the RHC panel’s link lands on its call’s row here, and opens it', () => {
    portal(PORTAL_RIM_MEMBERS)
    const link = document.querySelector<HTMLAnchorElement>('#rim-panel-organization-reeds-hearthold-commons a[href="#call-reeds-hearthold-commons-sync"]')!
    expect(link).not.toBeNull()
    const target = document.getElementById('call-reeds-hearthold-commons-sync') as HTMLDetailsElement
    expect(target.closest('section')!.id).toBe('participate')
    expect(document.querySelectorAll('[id="call-reeds-hearthold-commons-sync"]')).toHaveLength(1)
    expect(target.open).toBe(false)
    act(() => { window.location.hash = '#call-reeds-hearthold-commons-sync'; fireEvent(window, new HashChangeEvent('hashchange')) })
    expect(target.open).toBe(true)
  })

  it('ways in: only an organisation’s own way in (its join link), never its site — a compact row whose link is it ("Join")', () => {
    portal(PORTAL_RIM_MEMBERS)
    const rows = [...group(/^Ways in/).querySelectorAll<HTMLAnchorElement>('a.drow')]
    expect(rows.map(r => r.querySelector('.drow-t')!.textContent)).toEqual(['Reeds Commons']) // R58: Reeds Cooperations's waits for review
    // the RHC's way in is not defined yet: its row, with no link, "not defined yet" at its end, not a stop of the keys
    const rhc = [...group(/^Ways in/).querySelectorAll<HTMLElement>('.drow')].find(r => r.querySelector('.drow-t')!.textContent === 'Reeds Hearthold Commons')!
    expect(rhc.tagName).toBe('DIV')
    expect(rhc.querySelector('a')).toBeNull()
    expect(rhc.hasAttribute('data-row')).toBe(false)
    expect(rhc.querySelector('.drow-end')!.textContent).toBe('not defined yet')
    expect([...group(/^Ways in/).querySelectorAll('.drow .drow-t')].map(t => t.textContent)).toEqual(['Reeds Hearthold Commons', 'Reeds Commons'])
    const commons = rows.find(r => r.querySelector('.drow-t')!.textContent === 'Reeds Commons')!
    expect(commons.getAttribute('href')).toBe('https://commons.example.org/join')
    expect(commons.querySelector('.drow-end')!.textContent).toBe('Join')
    expect(commons.querySelector('.drow-s')!.textContent).toBe('A commons of members.')
    expect(commons.dataset.kind).toBe('organisation')
    expect(rows.every(r => r.querySelector('.drow-end')!.textContent === 'Join')).toBe(true)
    // an organisation with a site and no way in is not a way in
    expect(group(/^Ways in/).textContent).not.toMatch(/Reach Guild|Reeds Cooperations|Site\b/)
    // one tab stop for the list, ↓ to the next
    expect(rows.filter(r => r.tabIndex === 0)).toHaveLength(1)
  })

  it('ways in: a group of one stays a group ("Ways in · 1")', () => {
    portal({ ...PORTAL_RIM_MEMBERS, calls: [], organisations: PORTAL_RIM_MEMBERS.organisations!.map(o => (o.name === 'Reeds Commons' ? o : { ...o, wayIn: undefined })) })
    expect([...sec().querySelectorAll('[data-group] > h3')].map(h => h.textContent)).toEqual(['Ways in · 1'])
    // and a group of one whose only way in is not defined yet
    cleanup()
    portal({ ...PORTAL_RIM_MEMBERS, calls: [], organisations: PORTAL_RIM_MEMBERS.organisations!.map(o => (o.name === 'Reeds Hearthold Commons' ? o : { ...o, wayIn: undefined })) })
    expect([...sec().querySelectorAll('[data-group] > h3')].map(h => h.textContent)).toEqual(['Ways in · 1'])
    expect(group(/^Ways in/).textContent).toContain('not defined yet')
  })

  it('in public: no unconfirmed call, and only the organisations something shown refers to (as the server lists them)', () => {
    const { unmount } = portal(PORTAL_RIM_PUBLIC)
    expect([...sec().querySelectorAll('[data-group] > h3')].map(h => h.textContent)).toEqual(['Ways in · 2'])
    // the six organisations the demo's public model lists: homes of what is shown, the proposed container, the named
    // person's organisations and the reviewed links' ends; none that only an unnamed person or a draft link brings
    expect(PORTAL_RIM_PUBLIC.organisations!.map(o => o.name)).toEqual(
      ['Reeds Cooperations', 'Reeds Hearthold Commons', 'Reeds Commons', 'Reach Guild', 'Grove Network', 'Brook Cooperative'])
    // of those, the one with a way in of its own
    expect([...group(/^Ways in/).querySelectorAll('a.drow .drow-t')].map(t => t.textContent)).toEqual(['Reeds Commons'])
    // public: the RHC is public, so its "not defined yet" row is drawn
    expect(group(/^Ways in/).textContent).toContain('Reeds Hearthold Commons')
    expect(group(/^Ways in/).textContent).toContain('not defined yet')
    expect(sec().textContent).not.toMatch(/not yet confirmed|sync|Ridge Orchards|Summerfield|Meadow Lab|Gable|Blackthorn Works/)
    unmount()
    portal(PORTAL_NETWORK_PUBLIC)
    const names = [...group(/^Ways in/).querySelectorAll('a.drow .drow-t')].map(t => t.textContent)
    expect(names).toEqual(PORTAL_NETWORK_PUBLIC.organisations!.filter(o => o.wayIn).map(o => o.name))
    expect(names).not.toContain('Blackthorn Works') // no way in
  })

  it('one unconfirmed mark per row, in every row type: projects, proposals, joint fundraising and calls', () => {
    portal(PORTAL_RIM_MEMBERS)
    const summaries = [...document.querySelectorAll('details.portal-prow')]
    const marked = summaries.filter(r => notConfirmed(r) > 0)
    expect(marked.length).toBeGreaterThan(10)
    for (const r of marked) expect(notConfirmed(r), r.id || r.querySelector('.drow-t')!.textContent!).toBe(1)
    for (const r of summaries) expect(r.querySelectorAll('summary .smark').length, r.id).toBeLessThanOrEqual(2) // the status, and the one mark
  })
})

describe('the board’s plate (iteration 4m; spaced, with its connections, 4n): RC ⊃ RHC, People, Reeds Commons, the other homes open — every record on it', () => {
  afterEach(() => { window.location.hash = '' })
  const plate = () => section('How these projects connect')
  const frames = () => [...plate().querySelectorAll('.hmap-group .hmap-linked-k')].map(k => k.textContent!)
  const frameBox = (label: string) => {
    const f = [...plate().querySelectorAll<HTMLElement>('.hmap-group')].find(g => g.querySelector('.hmap-linked-k')!.textContent!.split(' · ')[0] === label)!
    const [x, y] = /translate\(([-\d.]+)px, ([-\d.]+)px\)/.exec(f.style.transform)!.slice(1).map(Number) as [number, number]
    return { x, y, w: parseFloat(f.style.width), h: parseFloat(f.style.height) }
  }
  const at = (id: string) => {
    const n = plate().querySelector<HTMLElement>(`.react-flow__node[data-id="${id}"]`)!
    const [x, y] = /translate\(([-\d.]+)px, ?([-\d.]+)px\)/.exec(n.style.transform)!.slice(1).map(Number) as [number, number]
    return { x, y }
  }
  const within_ = (id: string, label: string) => { const a = at(id); const b = frameBox(label); return a.x >= b.x && a.x <= b.x + b.w && a.y >= b.y && a.y <= b.y + b.h }
  const nodeIds = () => [...plate().querySelectorAll<HTMLElement>('.react-flow__node [data-node-id]')].map(n => n.dataset.nodeId!)
  const edges = () => [...plate().querySelectorAll('.react-flow__edge')].map(e => e.getAttribute('data-testid')!.slice('rf__edge-'.length))
  const card = (id: string) => plate().querySelector<HTMLElement>(`[data-node-id="${id}"]`)!
  const toggles = () => [...within(plate()).getByRole('group', { name: 'Show:' }).querySelectorAll<HTMLButtonElement>('button')]
  const allOn = async () => {
    for (const b of toggles()) fireEvent.click(b)
    await waitFor(() => expect(toggles().every(b => b.getAttribute('aria-pressed') === 'true')).toBe(true))
    await waitFor(() => expect(frames()).toContain('Funding calls'))
  }
  /** The control of the card that stands for a frame: "Also connected · n". */
  const folds = () => [...plate().querySelectorAll<HTMLButtonElement>('.hnode-fold')]
  const closedFolds = () => folds().filter(b => b.getAttribute('aria-expanded') === 'false')
  const foldOf = (id: string) => card(id).parentElement!.querySelector<HTMLButtonElement>('.hnode-fold')!
  const openAll = async () => {
    for (let n = closedFolds().length; n > 0; n = closedFolds().length) {
      fireEvent.click(closedFolds()[0]!)
      await waitFor(() => expect(closedFolds().length).toBe(n - 1))
    }
  }
  const HOMES = ['Reach Guild', 'Meadow Lab', 'Gable Tools', 'Summerfield Guild', 'Brook Cooperative']
  const ACTIVE = ['person-1', 'person-2', 'person-4', 'person-5', 'person-6', 'person-7']

  it('opens with Reeds Cooperations’s frame and the RHC’s nested in it, People, Reeds Commons and every other home, open; the confirm line', async () => {
    portal(PORTAL_RIM_MEMBERS)
    await drawn()
    expect([...plate().querySelectorAll('.portal-plate-note')].map(p => p.textContent)).toEqual(['Inclusion is not endorsement.', RKC_SETTINGS.confirm, BOARD_HINT, 'Show:'])
    expect(RKC_SETTINGS.confirm).toBe('Dashed = not yet confirmed. If it’s yours, tell whoever keeps this page in the RHC chat (or at the next sync) whether it’s right.')
    expect(plate().querySelector('.portal-eyebrow')!.textContent).toMatch(/^Read from its own records/)
    // the container's frame is one card wide here: its eyebrow keeps the tag's first word
    expect(frames()).toEqual(expect.arrayContaining([
      'Reeds Cooperations', 'Reeds Hearthold Commons · part of Reeds Cooperations', 'People', 'Reeds Commons · proposed', ...HOMES,
    ]))
    expect(frames().some(f => /Other homes|Joint fundraising|Grove/.test(f))).toBe(false)
    // nested: the RHC's frame inside RC's, no line between their cards
    const [rc, rhc] = [frameBox('Reeds Cooperations'), frameBox('Reeds Hearthold Commons')]
    expect(rhc.x).toBeGreaterThan(rc.x)
    expect(rhc.y + rhc.h).toBeLessThan(rc.y + rc.h)
    expect(edges().some(e => e.startsWith('organization/reeds-hearthold-commons>organization/reeds-cooperations'))).toBe(false)
    expect(within_('project/orb-kit', 'Reeds Cooperations')).toBe(true)
    // People under RC's; beside them two columns of homes: the ones RC has a link with (Reach Guild first, beside RC's own
    // card), and Reeds Commons at the top of the outer one, Meadow Lab (its partner) under it
    expect(frameBox('People').x).toBe(rc.x)
    expect(frameBox('People').y).toBeGreaterThan(rc.y + rc.h)
    expect(frameBox('Reeds Commons').y).toBe(rc.y)
    expect(frameBox('Reach Guild').y).toBe(rc.y)
    expect(frameBox('Reach Guild').x).toBeGreaterThan(rc.x + rc.w)
    expect(frameBox('Reeds Commons').x).toBeGreaterThan(frameBox('Reach Guild').x + frameBox('Reach Guild').w)
    expect(frameBox('Meadow Lab').x).toBe(frameBox('Reeds Commons').x)
    expect(frameBox('Meadow Lab').y).toBeGreaterThan(frameBox('Reeds Commons').y)
    // RC's own card ends its frame's first row (across it, when its name does not fit a cell): its lines leave into the gutter
    const width = (id: string) => parseFloat(plate().querySelector<HTMLElement>(`.react-flow__node[data-id="${id}"]`)!.style.width)
    expect(at('organization/reeds-cooperations').x + width('organization/reeds-cooperations')).toBeGreaterThanOrEqual(at('project/orb-kit').x + width('project/orb-kit'))
    // the RHC two to a row, a joined pair one under the other, its sync in it
    expect(at('project/orb-kit-lib').x).toBe(at('project/rhc-portal').x)
    expect(at('project/rhc-portal').y).toBeGreaterThan(at('project/orb-kit-lib').y)
    expect(within_('call/reeds-hearthold-commons-sync', 'Reeds Hearthold Commons')).toBe(true)
    // Reeds Commons holds Furrow Commons, the proposal and its call
    for (const id of ['organization/reeds-commons', 'project/furrow-commons', 'proposal/mill-shared-kiln-proposal', 'opportunity/mill-shared-kiln-call']) expect(within_(id, 'Reeds Commons'), id).toBe(true)
    // Grove, nothing on record: its card alone
    expect(nodeIds()).toContain('organization/grove')
    expect(card('organization/grove').querySelector('.hnode-f')!.textContent).toBe('no projects on record')
    expect(within(plate()).getByRole('group', { name: '23 projects, 9 people and joint fundraising, as a map' })).toBeTruthy()
    expect(plate().querySelector('.hnode-g[data-glyph="file"]')).toBeNull()
    expect([...screen.getByRole('banner').querySelectorAll('.portal-nav-a')].map(a => a.textContent)).toEqual(['Network', 'Funding', 'Docs & artifacts', 'Participate'])
  })

  it('people: every active person a card, the projects with no home after them, no empty slot; the rest one card, “Also connected · 3”, that opens', async () => {
    portal(PORTAL_RIM_MEMBERS)
    await drawn()
    expect(nodeIds().filter(id => id.startsWith('person-')).sort()).toEqual(ACTIVE)
    for (const [person, project] of [['person-1', 'project/coin-jar'], ['person-2', 'project/willow'], ['person-4', 'project/polygonum']] as const) {
      expect(at(project).y).toBe(at(person).y)
      expect(at(project).x).toBeGreaterThan(at(person).x)
    }
    expect(card('person-1').querySelector('.hnode-f')!.textContent).toBe('lead · brings: orb-kit')
    expect(card('people/also').querySelector('.hnode-n')!.textContent).toBe('Also connected · 3')
    expect(card('people/also').querySelector('.hnode-f')!.textContent).toBe('Teo, Lee, Hana')
    expect(folds()).toHaveLength(1)
    fireEvent.click(foldOf('people/also'))
    await waitFor(() => expect(frames()).toContain('Also connected'))
    expect(nodeIds().filter(id => id.startsWith('person-'))).toHaveLength(9)
    expect(foldOf('people/also').getAttribute('aria-expanded')).toBe('true')
    expect(frameBox('Also connected').y).toBeGreaterThan(frameBox('People').y)
    fireEvent.click(foldOf('people/also'))
    await waitFor(() => expect(frames()).not.toContain('Also connected'))
  })

  it('every other home is open at rest, its projects drawn; no closed home and no control on it', async () => {
    portal(PORTAL_RIM_MEMBERS)
    await drawn()
    expect(nodeIds()).toEqual(expect.arrayContaining(['project/grainfold', 'project/reeds-kof', 'project/kof', 'project/summerfield-kiln', 'project/brook-mutual-fund']))
    expect(card('organization/reach-guild').querySelector('.hnode-f')!.textContent).toBe('4 projects')
    expect(card('organization/reach-guild').parentElement!.querySelector('.hnode-fold')).toBeNull()
    for (const label of HOMES) expect(frames(), label).toContain(label)
    // names short where a short one exists, whole in their accessible name and title
    // (this plate's cards are 198 wide, a letter short of "Hearthold Garden (Lea)": its tag goes, no word is cut)
    expect(card('project/reeds-hearthold-garden').querySelector('.hnode-n')!.textContent).toBe('Hearthold Garden')
    expect(card('project/reeds-hearthold-garden').getAttribute('title')).toBe('Reeds Hearthold Garden (Lea)')
    expect(card('project/ontology-first').querySelector('.hnode-n')!.textContent).toBe('Ontology first')
    expect(card('project/ontology-first').getAttribute('title')).toBe('Ontology first sketch')
    expect(card('project/ontology-first').getAttribute('aria-label')).toMatch(/^Ontology first sketch, Ontology first, active, not yet confirmed/)
    // a short form that is the full name's end is not said twice (2.5.3 holds already)
    expect(card('project/rhc-portal').getAttribute('aria-label')).toMatch(/^Reeds Hearthold Commons portal, early,/)
  })

  it('toggles: “Show: Docs & artifacts · Funding calls · Calls & funds”, each aria-pressed, off at first; on adds its cards and links', async () => {
    portal(PORTAL_RIM_MEMBERS)
    await drawn()
    expect(toggles().map(b => [b.textContent, b.getAttribute('aria-pressed')])).toEqual([
      ['Docs & artifacts', 'false'], ['Funding calls', 'false'], ['Calls & funds', 'false'],
    ])
    // calls and funds are behind their own toggle, but for the RHC's sync
    expect(nodeIds()).not.toEqual(expect.arrayContaining(['fund/rc-chest']))
    expect(nodeIds()).toContain('call/reeds-hearthold-commons-sync')
    fireEvent.click(toggles()[2]!)
    await waitFor(() => expect(nodeIds()).toEqual(expect.arrayContaining(['fund/rc-chest', 'fund/rc-tool-pool', 'call/rc-open-evening'])))
    expect(within_('fund/rc-chest', 'Reeds Cooperations')).toBe(true)
    fireEvent.click(toggles()[2]!)
    await waitFor(() => expect(nodeIds()).not.toContain('fund/rc-chest'))
    // Grove's tie to RC is drawn at rest (card to card); a person's to it rests until it is reached
    expect(edges()).toContain('organization/grove>organization/reeds-cooperations')
    expect(edges().some(e => e === 'person-2>organization/grove')).toBe(false)
    act(() => card('organization/grove').focus())
    await waitFor(() => expect(edges()).toEqual(expect.arrayContaining(['organization/grove>organization/reeds-cooperations', 'person-2>organization/grove'])))
    expect(nodeIds().some(id => id.startsWith('docs/'))).toBe(false)
    fireEvent.click(toggles()[0]!)
    await waitFor(() => expect(nodeIds()).toEqual(expect.arrayContaining(['docs/doc@organization/reeds-cooperations', 'docs/doc@docs'])))
    expect(card('docs/doc@organization/reeds-cooperations').querySelector('.hnode-n')!.textContent).toBe('Docs · 2')
    // nothing is stored: a new view opens with every toggle off
    cleanup()
    portal(PORTAL_RIM_MEMBERS)
    await drawn()
    expect(toggles().every(b => b.getAttribute('aria-pressed') === 'false')).toBe(true)
  })

  it('at rest: the lines inside a frame, the organisations’ with RC and Reeds Commons, each person’s to what is packed beside them — in right angles; a person pointed at draws all theirs', async () => {
    portal(PORTAL_RIM_MEMBERS)
    await drawn()
    expect(edges().sort()).toEqual([
      'organization/brook-cooperative>organization/reeds-cooperations', 'organization/grove>organization/reeds-cooperations',
      'organization/reach-guild>organization/reeds-cooperations', 'organization/reeds-commons>organization/meadow-lab',
      'person-1>project/coin-jar', 'person-2>project/willow', 'person-4>project/collier-standard', 'person-4>project/dovetail-frame-press', 'person-4>project/polygonum',
      'project/reach-guild-kof-node>project/reach-guild-knowledge-shelf', 'project/reeds-hearthold-garden>project/kb-topic-booth',
      'project/rhc-portal>project/orb-kit-lib', 'project/v1-commons-conveyor>project/ontology-first',
      'proposal/mill-shared-kiln-proposal>opportunity/mill-shared-kiln-call',
    ])
    // the organisations' words on their lines; the in-frame pairs' too, one under the other; a person's line none
    const words = [...plate().querySelectorAll('.hlabel')].map(l => l.textContent).sort()
    expect(words).toEqual(['for', 'member', 'member', 'part of', 'uses', 'uses', 'uses', 'works with', 'works with'])
    // a draft's line (Reeds Commons — Meadow Lab) is dashed
    const pathOf = (id: string) => plate().querySelector(`[data-testid="rf__edge-${id}"] path.hedge`)!
    expect(pathOf('organization/reeds-commons>organization/meadow-lab').getAttribute('class')).toContain('is-dash')
    expect(pathOf('organization/reach-guild>organization/reeds-cooperations').getAttribute('class')).not.toContain('is-dash')
    for (const p of plate().querySelectorAll('.react-flow__edge path.hedge')) {
      const n = (p.getAttribute('d')!.match(/-?[\d.]+/g) ?? []).map(Number)
      for (let i = 2; i < n.length; i += 2) expect(n[i] === n[i - 2] || n[i + 1] === n[i - 1]).toBe(true)
    }
    const lu = plate().querySelector<HTMLElement>('.react-flow__node[data-id="person-1"]')!
    fireEvent.mouseEnter(lu)
    await waitFor(() => expect(edges().filter(e => e.startsWith('person-1>')).sort()).toEqual([
      'person-1>organization/brook-cooperative', 'person-1>organization/reach-guild',
      'person-1>project/coin-jar', 'person-1>project/grainfold', 'person-1>project/orb-kit', 'person-1>project/orb-kit-lib', 'person-1>project/reach-guild-knowledge-shelf',
      'person-1>project/rhc-portal',
    ]))
    const labels = [...plate().querySelectorAll('.hlabel.is-on')].map(l => l.textContent)
    expect(labels).not.toContain('lead')
    expect(labels.every(l => l === 'participant' || l === 'member of')).toBe(true)
    fireEvent.mouseLeave(lu)
    await waitFor(() => expect(edges().filter(e => e.startsWith('person-')).sort()).toEqual([
      'person-1>project/coin-jar', 'person-2>project/willow', 'person-4>project/collier-standard', 'person-4>project/dovetail-frame-press', 'person-4>project/polygonum',
    ]))
  })

  it('an organisation link between two other homes rests until either end is reached: Reach Guild and Meadow Lab, through KOF', async () => {
    portal(PORTAL_RIM_MEMBERS)
    await drawn()
    expect(edges()).toContain('organization/brook-cooperative>organization/reeds-cooperations')
    expect(edges()).not.toContain('organization/reach-guild>organization/meadow-lab')
    act(() => card('organization/reach-guild').focus())
    await waitFor(() => expect(edges()).toContain('organization/reach-guild>organization/meadow-lab'))
    act(() => card('organization/meadow-lab').focus())
    await waitFor(() => expect(edges()).toContain('organization/reach-guild>organization/meadow-lab'))
  })

  it('on a touch, the first tap on a card with hidden links shows them, the second follows it', async () => {
    portal(PORTAL_RIM_MEMBERS)
    await drawn()
    const kms = plate().querySelector<HTMLElement>('a[data-node-id="project/rhc-portal"]')!
    const press = (el: HTMLElement, pointerType: string) => { const ev = createEvent.pointerDown(el); Object.defineProperty(ev, 'pointerType', { value: pointerType }); fireEvent(el, ev) }
    const tap = (el: HTMLElement) => { press(el, 'touch'); fireEvent.mouseEnter(el.closest('.react-flow__node')!); return fireEvent.click(el, { detail: 1 }) }
    expect(tap(kms)).toBe(false) // the first tap is kept: no navigation
    await waitFor(() => expect(edges()).toContain('person-1>project/rhc-portal'))
    expect(tap(kms)).toBe(true) // the second follows the link
    fireEvent.click(plate().querySelector('.react-flow__pane')!)
    await waitFor(() => expect(edges()).not.toContain('person-1>project/rhc-portal'))
  })

  it('Reeds Commons, dashed: its frame “proposed container”, its card “1 project”, the note on hover, a link to its node on the rim', async () => {
    portal(PORTAL_RIM_MEMBERS)
    await drawn()
    const rc = card('organization/reeds-commons')
    expect(rc.classList.contains('is-proposed')).toBe(true)
    expect(rc.querySelector('.hnode-f')!.textContent).toBe('1 project')
    expect(rc.getAttribute('title')).toBe(PORTAL_RIM_MEMBERS.jointFundraising!.proposedContainer!.note)
    expect(rc.getAttribute('href')).toBe('#org-reeds-commons')
    expect(rule('.portal-plate .hnode:is(.is-unconfirmed, .is-proposed)')).toMatch(/border-style: dashed/)
    expect(card('proposal/mill-shared-kiln-proposal').classList.contains('is-proposed')).toBe(true)
  })

  it('dashes the unconfirmed in the members’ preview only, saying so only to a screen reader; public draws only the confirmed and no unnamed person', async () => {
    const { unmount } = portal(PORTAL_RIM_MEMBERS)
    await drawn()
    const dashed = () => [...plate().querySelectorAll<HTMLElement>('.hnode.is-unconfirmed')].map(n => n.dataset.nodeId!)
    expect(dashed().filter(id => id.startsWith('person-')).sort()).toEqual(['person-2', 'person-4', 'person-5', 'person-6', 'person-7'])
    expect(dashed()).toEqual(expect.arrayContaining(['people/also', 'project/grainfold', 'project/reeds-kof']))
    expect(card('project/grainfold').querySelector('.hnode-f')!.textContent).toBe('active')
    expect(card('project/grainfold').querySelector('.sr-only')!.textContent).toBe('not yet confirmed')
    // Ada's line says her roles; what she brings, too long for it, is in her card's title and its name
    expect(card('person-2').querySelector('.sr-only')!.textContent).toBe('not confirmed, brings: Furrow Commons, Willow')
    expect(card('person-2').querySelector('.hnode-f')!.textContent).toBe('lead · proposer')
    expect(card('person-2').getAttribute('title')).toBe('brings: Furrow Commons, Willow')
    await openAll()
    await allOn()
    expect(dashed().filter(id => id.startsWith('person-')).sort()).toEqual(['person-2', 'person-3', 'person-4', 'person-5', 'person-6', 'person-7', 'person-8', 'person-9'])
    expect(dashed()).toEqual(expect.arrayContaining(['call/rc-open-evening', 'fund/rc-tool-pool']))
    unmount()
    portal(PORTAL_RIM_PUBLIC)
    await drawn()
    expect(dashed()).toEqual([])
    expect(plate().querySelectorAll('.portal-plate-note')[1]!.textContent).toBe(BOARD_HINT) // no confirm line in public
    expect(nodeIds().filter(id => id.startsWith('person-'))).toEqual(['person-1'])
    expect(at('project/coin-jar').y).toBe(at('person-1').y)
    await openAll()
    await allOn()
    expect(frames().map(f => f.split(' · ')[0]).sort()).toEqual(['Docs & artifacts', 'Funding calls', 'People', 'Reach Guild', 'Reeds Commons', 'Reeds Cooperations', 'Reeds Hearthold Commons'])
    // Brook Cooperative and Grove, nothing confirmed on record: their cards alone
    expect(nodeIds()).toEqual(expect.arrayContaining(['organization/brook-cooperative', 'organization/grove']))
    expect(plate().textContent).not.toMatch(/\b(Ada|Teo|Dev|Max|Rae|Kai|Lee|Hana)\b|not confirmed|Gardens pool|grainfold|Sync notes/i)
  })

  it('no activity count or date in the plate: a person card says their roles, never how active or when', async () => {
    portal(PORTAL_RIM_MEMBERS)
    await drawn()
    await openAll()
    for (const id of nodeIds().filter(x => x.startsWith('person-'))) {
      expect(`${card(id).textContent} ${card(id).getAttribute('aria-label')}`).not.toMatch(/\d|active|syncs|ago|last/i)
    }
  })

  it('every card is a link to an id the page draws, toggles off and on, live and in the server’s still lists, members and public', async () => {
    const missing = (root: ParentNode, doc: Document) => [...root.querySelectorAll<HTMLAnchorElement>('a[href^="#"]')]
      .map(a => a.getAttribute('href')!.slice(1)).filter(id => !doc.getElementById(decodeURIComponent(id)))
    for (const model of [PORTAL_RIM_MEMBERS, PORTAL_RIM_PUBLIC, PORTAL_NETWORK_MEMBERS, PORTAL_BOARD_PUBLIC]) {
      const { unmount } = portal(model)
      await drawn()
      for (const round of ['off', 'on']) {
        if (round === 'on' && within(plate()).queryByRole('group', { name: 'Show:' })) {
          for (const b of toggles()) fireEvent.click(b)
          await waitFor(() => expect(toggles().every(b => b.getAttribute('aria-pressed') === 'true')).toBe(true))
          await openAll()
        }
        const links = plate().querySelectorAll('a[data-node-id]')
        expect(links.length).toBe(nodeIds().filter(id => card(id).tagName === 'A').length)
        expect(links.length).toBeGreaterThan(0)
        expect(missing(plate(), document), `${model.view} ${round}`).toEqual([])
      }
      unmount()
      const doc = new DOMParser().parseFromString(renderToString(<PortalPage model={model} now={FIXED_NOW} />), 'text/html')
      expect(doc.querySelector('.portal-plate .portal-map-still')).not.toBeNull()
      expect(missing(doc.querySelector('.portal-plate')!, doc)).toEqual([])
    }
  })

  it('every record the page draws is on the board, once, with every toggle on (members and public); its documents reached', async () => {
    for (const model of [PORTAL_RIM_MEMBERS, PORTAL_RIM_PUBLIC]) {
      const { unmount } = portal(model)
      await drawn()
      await openAll()
      await allOn()
      const outside = [...document.querySelectorAll<HTMLElement>('[id]')].filter(el => !el.closest('.portal-plate')).map(el => el.id)
      const records = outside.filter(id => /^(project|org|fund|proposal|opportunity|call)-/.test(id) || /^rim-panel-person-/.test(id))
      expect(records.length).toBeGreaterThan(10)
      const hrefs = [...plate().querySelectorAll<HTMLAnchorElement>('a[data-node-id]')].map(a => a.getAttribute('href')!.slice(1))
      for (const id of records) expect(hrefs.filter(h => h === id), `${model.view} ${id}`).toHaveLength(1)
      // a document's row: a card leads to it, or to its kind's group
      for (const row of outside.filter(id => id.startsWith('document-'))) {
        const group = document.getElementById(row)!.closest<HTMLElement>('[data-group]')!.id
        expect(hrefs.includes(row) || hrefs.includes(group), `${model.view} ${row}`).toBe(true)
      }
      unmount()
    }
  })

  it('a person’s card opens their panel in the radial, as the radial’s own deep link does', async () => {
    portal(PORTAL_RIM_MEMBERS)
    await drawn()
    fireEvent.click(foldOf('people/also')) // person-8 is one of the people also connected
    await waitFor(() => expect(nodeIds()).toContain('person-8'))
    const href = card('person-8').getAttribute('href')!
    expect(href).toBe('#rim-panel-person-8')
    const panel = document.getElementById(href.slice(1))!
    expect(panel.hidden).toBe(true)
    act(() => { window.location.hash = href })
    await waitFor(() => expect(panel.hidden).toBe(false))
    const row = document.getElementById(card('project/kb-topic-booth').getAttribute('href')!.slice(1))!
    act(() => { window.location.hash = '#project-kb-topic-booth' })
    await waitFor(() => expect((row.closest('[data-rim-panel]') as HTMLElement).hidden).toBe(false))
  })

  it('keeps a still list of the whole board without script, toggles or not: by home, the people, the proposed container, the secondary groups', () => {
    const doc = new DOMParser().parseFromString(renderToString(<PortalPage model={PORTAL_RIM_MEMBERS} now={FIXED_NOW} />), 'text/html')
    const still = doc.querySelector('.portal-plate')!
    expect(still.nextElementSibling!.id).toBe('network')
    expect(still.querySelector('.react-flow')).toBeNull()
    expect(still.querySelector('[aria-pressed]')).toBeNull() // no toggle without script: the lists hold everything
    expect([...still.querySelectorAll('.portal-map-still-h')].map(h => h.textContent)).toEqual([
      'Projects by home', 'People', 'Reeds Commons', 'Funding calls', 'Docs & artifacts',
    ])
    const [byHome, people, joint, calls, docs] = [...still.querySelectorAll<HTMLUListElement>('ul.portal-map-still')]
    const homeHrefs = [...byHome!.querySelectorAll('a.hnode')].map(a => a.getAttribute('href'))
    expect(homeHrefs.slice(0, 2)).toEqual(['#org-reeds-cooperations', '#project-orb-kit'])
    const rhc = homeHrefs.indexOf('#org-reeds-hearthold-commons')
    expect(homeHrefs.slice(rhc, rhc + 11)).toEqual([
      '#org-reeds-hearthold-commons', '#project-orb-kit-lib', '#project-rhc-portal', '#project-kb-topic-booth', '#project-reeds-hearthold-garden', '#project-toolkit-field-book',
      '#project-v1-commons-conveyor', '#project-ontology-first', '#project-toolkit-writing-bench', '#call-reeds-hearthold-commons-sync', '#document-field-book',
    ])
    const rows = [...people!.querySelectorAll(':scope > li')]
    expect(rows.map(li => li.querySelector('.hnode-n')!.textContent)).toEqual(['Nia', 'Ada', 'Dev', 'Max', 'Rae', 'Kai', 'Teo', 'Lee', 'Hana'])
    expect([...rows[0]!.querySelectorAll('a')].map(a => a.getAttribute('href'))).toEqual(expect.arrayContaining(['#project-coin-jar', '#project-orb-kit', '#org-reach-guild']))
    const items = [...joint!.querySelectorAll(':scope > li')]
    expect(items.map(li => li.querySelector('.hnode-n')!.textContent)).toEqual(['Reeds Commons', 'Furrow Commons', 'A joint proposal for a kiln', 'A call for shared kilns'])
    expect(items[0]!.querySelector('.portal-band-line')!.textContent).toBe(PORTAL_RIM_MEMBERS.jointFundraising!.proposedContainer!.note)
    expect(items[2]!.querySelector('.portal-band-line')!.textContent).toBe('for A call for shared kilns · centred on KOF')
    expect([...calls!.querySelectorAll('.hnode-n')].map(n => n.textContent)).toEqual(['Rooms for tools and repair'])
    expect([...byHome!.querySelectorAll('.hnode-n')].map(n => n.textContent)).toContain('Grove Network')
    expect([...docs!.querySelectorAll('.hnode-n')].map(n => n.textContent)).toEqual(['Docs · 1'])
  })
})

describe('the map plate on a DAO', () => {
  it('keeps the DAO heading on a DAO model', async () => {
    portal()
    await drawn()
    const dao = section('How the DAO is arranged')
    expect(within(dao).queryByRole('group', { name: 'Map view' })).toBeNull()
    expect(dao.querySelector('.hmap-group')).toBeNull()
    expect(screen.queryByText('Inclusion is not endorsement.')).toBeNull()
    expect(screen.queryByRole('region', { name: 'How these projects connect' })).toBeNull()
    expect(document.getElementById('network')).toBeNull()
  })
})

describe('the public preview', () => {
  const BANNER = 'Preview — not public. Dashed entries are not yet confirmed.'
  const preview: PortalModel = { ...PORTAL_NETWORK_MEMBERS, view: 'public', preview: true, peopleMode: 'none', people: undefined }
  it('opens <main> with the banner, once', () => {
    const html = renderToString(<PortalPage model={preview} now={FIXED_NOW} />)
    expect(html).toContain(BANNER)
    expect(html.split(BANNER).length).toBe(2)
    expect(html).toMatch(/<main id="portal-main"><p class="portal-preview"[^>]*>Preview — not public\. Dashed entries are not yet confirmed\.<\/p>/)
  })
  it('has no banner on the public page or the members\' view', () => {
    expect(renderToString(<PortalPage model={PORTAL_NETWORK_PUBLIC} now={FIXED_NOW} />)).not.toContain('Preview — not public')
    expect(renderToString(<PortalPage model={PORTAL_NETWORK_MEMBERS} now={FIXED_NOW} />)).not.toContain('Preview — not public')
  })
  it('draws the unconfirmed as the members\' view does', () => {
    const marks = (m: PortalModel) => (renderToString(<PortalPage model={m} now={FIXED_NOW} />).replace(BANNER, '').match(/not yet confirmed/g) ?? []).length
    expect(marks(preview)).toBeGreaterThan(0)
    expect(marks(preview)).toBe(marks(withoutPeople(PORTAL_NETWORK_MEMBERS)))
    expect(marks(PORTAL_NETWORK_PUBLIC)).toBe(0)
  })
  it('the banner uses the house tokens only', () => {
    expect(rule('.portal-preview')).toContain('var(--attn-soft)')
    expect(rule('.portal-preview')).not.toMatch(/#[0-9a-f]{3,6}\b/i)
  })
})

describe('the rc skin: top, hero and foot', () => {
  const RC: PortalModel = {
    ...PORTAL_NETWORK_PUBLIC, skin: 'rc', peopleMode: 'none', people: undefined, membersOrigin: '',
    org: { name: 'Reeds Cooperations', mark: '/assets/mark.svg', tagline: 'Collaborative Pathways to Regeneration', phrase: '', since: '', description: 'Makers who keep one workshop.' },
    facts: [{ figure: '3', label: 'organisations' }],
    links: [{ name: 'Forum', href: 'https://hub.regencoordination.xyz' }],
    builtAt: '2026-11-20T10:00:00Z',
  }
  it('the top shows the mark beside the name, the links with an arrow, and no sign-in', () => {
    portal(RC)
    const top = screen.getByRole('banner')
    expect(top.querySelector('img')!.getAttribute('src')).toBe('/assets/mark.svg')
    expect(top.querySelector('img')!.getAttribute('alt')).toBe('')
    // the bar's own link (the Menu's sheet lists it again for a narrow page)
    expect(top.querySelector('.portal-nav > .portal-link')!.textContent).toBe('Forum →')
    expect(top.querySelector('.portal-nav > .portal-link')!.getAttribute('href')).toBe('https://hub.regencoordination.xyz')
    expect(document.querySelector('a[href$="/sign-in"]')).toBeNull()
  })
  it('the hero has one H1, the org name, and the tagline once, as a paragraph', () => {
    portal(RC)
    const h1 = screen.getAllByRole('heading', { level: 1 })
    expect(h1.map(h => h.textContent)).toEqual(['Reeds Cooperations'])
    const tag = screen.getAllByText('Collaborative Pathways to Regeneration')
    expect(tag).toHaveLength(1)
    expect(tag[0]!.tagName).toBe('P')
    expect(document.querySelector('.portal-hero-rc em')).toBeNull()
    expect(screen.getByText('organisations')).toBeTruthy()
  })
  it('the foot holds the confirm line, the build day and the licence', () => {
    portal(RC)
    const foot = screen.getByRole('contentinfo')
    expect(foot.textContent).toContain('Each organisation confirms its own entry. Something wrong? Tell us on the forum.')
    expect(within(foot).getByRole('link', { name: 'the forum' }).getAttribute('href')).toBe('https://hub.regencoordination.xyz')
    expect(foot.textContent).toContain('Built 2026-11-20')
    expect(foot.textContent).toContain('Text: CC BY-SA 4.0')
    portal({ ...RC, licence: 'MIT License' })
    expect(screen.getAllByRole('contentinfo').at(-1)!.textContent).toContain('Text: MIT License')
  })
  it('under 900px the links leave the bar for the sheet, after the sections; the org name never breaks mid-word (M1)', () => {
    portal({ ...RC, links: [{ name: 'Forum', href: 'https://hub.regencoordination.xyz' }, { name: 'GitHub', href: 'https://github.com/reeds-cooperations' }] })
    const sheet = [...document.querySelectorAll<HTMLAnchorElement>('.portal-sheet a')]
    const names = sheet.map(a => a.textContent)
    expect(names.slice(-2)).toEqual(['Forum →', 'GitHub →'])
    expect(sheet.at(-1)!.getAttribute('href')).toBe('https://github.com/reeds-cooperations')
    expect(sheet.slice(-2).every(a => a.classList.contains('portal-sheet-a'))).toBe(true)
    // the bar's own links stay for the wide page
    expect(document.querySelectorAll('.portal-top .portal-nav > .portal-link')).toHaveLength(2)
    const plain = css.replace(/\/\*[\s\S]*?\*\//g, '')
    const narrowRules = plain.slice(plain.indexOf('@media (max-width: 899px) {'))
    expect(rule('.portal-link', narrowRules.slice(0, narrowRules.indexOf('\n}')))).toMatch(/display: none/)
    expect(rule('[data-skin="rc"] .portal-name', plain)).toMatch(/overflow-wrap: normal/)
    expect(rule('[data-skin="rc"] .portal-name', plain)).not.toMatch(/anywhere|break-all/)
  })
  it('a portal with links but no sections still has a Menu to hold them under 900px', () => {
    portal({ ...RC, projects: [], organisations: [], tools: [], portal: { ...RC.portal!, views: ['projects'] } })
    expect([...document.querySelectorAll('.portal-sheet a')].map(a => a.textContent)).toContain('Forum →')
  })
  it('the foot says how an organisation joins, to the Forum link; none without one; Built is the build machine\'s day (M7)', () => {
    portal({ ...RC, builtOn: '2026-11-19' })
    const foot = screen.getByRole('contentinfo')
    expect(foot.textContent).toContain('Want your organisation here? Ask on the forum.')
    const ask = [...foot.querySelectorAll('a')].find(a => a.closest('p')!.textContent!.startsWith('Want your organisation here?'))!
    expect(ask.textContent).toBe('Ask on the forum')
    expect(ask.getAttribute('href')).toBe('https://hub.regencoordination.xyz')
    // the day the builder wrote, never the UTC day of builtAt
    expect(foot.textContent).toContain('Built 2026-11-19')
    expect(foot.textContent).not.toContain('2026-11-20')
    cleanup()
    portal({ ...RC, links: [{ name: 'GitHub', href: 'https://github.com/reeds-cooperations' }] })
    expect(screen.getByRole('contentinfo').textContent).not.toContain('Want your organisation here?')
  })
  it('with no skin the page draws as before: no rc hero, no links, no confirm line', () => {
    portal(PORTAL_NETWORK_PUBLIC)
    expect(document.querySelector('.portal-hero-rc')).toBeNull()
    expect(screen.queryByText(/Each organisation confirms/)).toBeNull()
  })
  it('keeps the preview banner first in <main>', () => {
    const html = renderToString(<PortalPage model={{ ...RC, preview: true }} now={FIXED_NOW} />)
    expect(html).toMatch(/<main id="portal-main"><p class="portal-preview"/)
  })
  it('the rc rules sit under [data-skin="rc"], the only place --brand-gradient is used', () => {
    expect(rule('[data-skin="rc"] .portal-hero-rc')).toContain('var(--brand-gradient)')
    expect(css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\[data-skin="rc"\][^{]*\{[^}]*\}/g, '')).not.toContain('--brand-gradient')
  })
  it('the hero draws the configured mark large, decorative, and nothing without one', () => {
    portal(RC)
    const img = document.querySelector('.portal-hero-rc img')!
    expect(img.getAttribute('src')).toBe('/assets/mark.svg')
    expect(img.getAttribute('alt')).toBe('')
    expect(rule('[data-skin="rc"] .portal-hero-mark')).toMatch(/inline-size: var\(--sp-17\)/)
    cleanup()
    portal({ ...RC, org: { ...RC.org, mark: null } })
    expect(document.querySelector('.portal-hero-rc img')).toBeNull()
  })
})

describe('the rc sections: Network (the board, no people), Projects, Tooling, Organisations as record rows', () => {
  const rows = (name: string) => [...section(name).querySelectorAll<HTMLDetailsElement>('details.portal-prow')]
  const row = (name: string, title: string) => rows(name).find(r => r.querySelector('.drow-t')!.textContent === title)!
  const sub = (r: Element) => r.querySelector('.drow-s')!.textContent!.replace(/\s+/g, ' ')
  const end = (r: Element) => r.querySelector('.drow-end')?.textContent ?? ''
  const group = (head: string) => {
    const h = [...section('Tooling').querySelectorAll('h3')].find(x => x.textContent!.startsWith(head))!
    return h.nextElementSibling as HTMLElement
  }
  const dangling = () => [...document.querySelectorAll<HTMLAnchorElement>('a[href^="#"]')]
    .map(a => a.getAttribute('href')!.slice(1)).filter(id => id && !document.getElementById(decodeURIComponent(id)))

  it('the headings, in order: Network, Projects, Tooling, Organisations; the nav names Network and the three sections', () => {
    portal(PORTAL_RC_PUBLIC)
    expect([...document.querySelectorAll('main h2')].map(h => h.textContent)).toEqual(['Network', 'Projects', 'Tooling', 'Organisations'])
    expect([...document.querySelectorAll('.portal-sec')].map(s => s.id)).toEqual(['projects', 'tooling', 'organisations'])
    const nav = within(screen.getByRole('banner')).getByRole('navigation', { name: 'The portal' })
    expect([...nav.querySelectorAll('.portal-nav-a')].map(a => a.textContent)).toEqual(['Network', 'Projects', 'Tooling', 'Organisations'])
  })

  it('the board is headed Network, holds no person and says no people', async () => {
    portal(PORTAL_RC_PUBLIC)
    const plate = section('Network')
    expect(plate.classList.contains('portal-plate-board')).toBe(true)
    await drawn()
    expect(plate.querySelectorAll('[data-node-id^="person-"], [data-node-id^="people/"]')).toHaveLength(0)
    expect([...plate.querySelectorAll('.hmap-group .hmap-linked-k')].map(k => k.textContent)).not.toContain('People')
    expect(plate.textContent).not.toMatch(/\bpeople\b|Also connected/i)
    expect(plate.querySelector('[aria-label$=", as a map"]')?.getAttribute('aria-label') ?? '').not.toMatch(/people|person/)
  })

  it('Projects: one row, p1, its home · status · tool, checked <date> at its end', () => {
    portal(PORTAL_RC_PUBLIC)
    expect(rows('Projects')).toHaveLength(1)
    const p1 = row('Projects', 'P One')
    expect(p1.id).toBe('project-p1')
    expect(sub(p1)).toBe('Org X · active · tool')
    expect(end(p1)).toBe('checked 1 Nov 2026')
    expect(p1.querySelector('.drow .ktile')).not.toBeNull()
  })

  it('a project opened: its line, links, connections, and Correct this → to its home organisation’s contact, else the forum, else nothing', () => {
    const withConn: PortalModel = { ...PORTAL_RC_PUBLIC, projects: [{ ...PORTAL_RC_PUBLIC.projects![0]!, connections: [{ kind: 'collaborates_with', to: { id: 'organization/x', name: 'Org X', linked: true }, source: '' }] }] }
    portal(withConn)
    const p1 = row('Projects', 'P One')
    expect(p1.textContent).toContain('The first project, a tool built here.')
    expect(within(p1).getByRole('link', { name: 'Site' }).getAttribute('href')).toBe('https://p1.test')
    expect(p1.textContent).toContain(`${CONNECTION_LABEL.collaborates_with} Org X`)
    expect(within(p1).getByRole('link', { name: 'Correct this →' }).getAttribute('href')).toBe('https://x.test/forum')
    expect(p1.textContent).not.toMatch(/\bLead\b|Participants|Contact|the p1 forum/)
    cleanup()
    const noContact = { ...PORTAL_RC_PUBLIC, organisations: PORTAL_RC_PUBLIC.organisations!.map(({ contact: _c, ...o }) => o) }
    portal(noContact)
    expect(within(row('Projects', 'P One')).getByRole('link', { name: 'Correct this →' }).getAttribute('href')).toBe('https://forum.example')
    cleanup()
    portal({ ...noContact, links: [] })
    expect(within(row('Projects', 'P One')).queryByRole('link', { name: 'Correct this →' })).toBeNull()
  })

  it('Tooling: Built here holds p1; Shared tools holds Gardens, by its maker, used by 1, its users listed when opened', () => {
    portal(PORTAL_RC_PUBLIC)
    const built = [...group('Built here').querySelectorAll('.drow-t')].map(t => t.textContent)
    const shared = [...group('Shared tools').querySelectorAll('.drow-t')].map(t => t.textContent)
    expect(built).toEqual(['P One'])
    expect(shared).toEqual(['Gardens'])
    const gardens = row('Tooling', 'Gardens')
    expect(sub(gardens)).toContain('Community pools and conviction voting.')
    expect(sub(gardens)).toContain('by The Gardens makers')
    expect(end(gardens)).toBe('used by 1')
    expect(gardens.id).toBe('tool-gardens')
    expect(within(gardens).getByRole('link', { name: 'P One' }).getAttribute('href')).toBe('#project-p1')
    const p1 = row('Tooling', 'P One')
    expect(p1.id).toBe('') // its record's anchor is its project row
    expect(sub(p1)).not.toContain('by Org X')
  })

  it('Organisations: x, never y; its type and line, site → (its way in falls back to its site), its public projects, checked <date>, and no status', () => {
    portal(PORTAL_RC_PUBLIC)
    expect(rows('Organisations').map(r => r.querySelector('.drow-t')!.textContent)).toEqual(['Org X'])
    expect(section('Organisations').textContent).not.toContain('Org Y')
    const x = row('Organisations', 'Org X')
    expect(x.id).toBe('org-x')
    expect(sub(x)).toContain('network')
    expect(sub(x)).toContain('Org X\'s own line.')
    expect(end(x)).toBe('checked 1 Nov 2026')
    expect(within(x).getByRole('link', { name: 'site →' }).getAttribute('href')).toBe('https://x.test') // x has a site and no way in of its own
    expect(within(x).getByRole('link', { name: 'P One' }).getAttribute('href')).toBe('#project-p1')
    expect(x.querySelector('.smark')).toBeNull()
    expect(x.textContent).not.toMatch(/\b(active|early|paused|ended)\b/)
  })

  it('every in-page link lands on something drawn, public and preview', () => {
    portal(PORTAL_RC_PUBLIC)
    expect(dangling()).toEqual([])
    cleanup()
    portal(PORTAL_RC_PREVIEW)
    expect(dangling()).toEqual([])
  })

  it('the preview draws p2, y and Snap dashed with their mark; public never does', () => {
    portal(PORTAL_RC_PREVIEW)
    expect(row('Projects', 'P Two').querySelector('.smark-draft')).not.toBeNull()
    expect(row('Organisations', 'Org Y').querySelector('.smark-draft')).not.toBeNull()
    expect(row('Projects', 'P One').querySelector('.smark-draft')).toBeNull()
    expect(rows('Tooling').map(r => r.querySelector('.drow-t')!.textContent)).toEqual(['P One', 'Gardens', 'Snap'])
    cleanup()
    portal(PORTAL_RC_PUBLIC)
    expect(document.querySelectorAll('.portal-sec .smark-draft')).toHaveLength(0)
  })

  it('a people-free preview says what an unconfirmed project waits on, never “lead”: the project, the organisation, or both (I2)', () => {
    const label = (awaiting: PortalProject['awaiting']) => {
      const p2 = { ...PORTAL_RC_PREVIEW.projects![1]!, awaiting }
      const tools = PORTAL_RC_PREVIEW.tools!.map(t => (t.id === 'project/p1' ? { ...t, confirmed: false, awaiting } : t))
      const p1 = { ...PORTAL_RC_PREVIEW.projects![0]!, confirmed: false, awaiting }
      portal({ ...PORTAL_RC_PREVIEW, projects: [p1, p2], tools })
      const words = [row('Projects', 'P Two'), row('Projects', 'P One'), rows('Tooling').find(r => r.querySelector('.drow-t')!.textContent === 'P One')!]
        .map(r => r.querySelector('.smark-word')!.textContent)
      expect(document.querySelector('main')!.textContent).not.toMatch(/\blead\b/)
      cleanup()
      return words
    }
    expect(label('organisation')).toEqual(Array(3).fill('not yet confirmed by the organisation'))
    expect(label('lead')).toEqual(Array(3).fill('not yet confirmed by the project'))
    expect(label('both')).toEqual(Array(3).fill('not yet confirmed by the project or its organisation'))
    expect(label(undefined)).toEqual(Array(3).fill('not yet confirmed'))
  })

  it('to check: in the preview only, for a last check older than staleMonths before the build (never the clock), or none on record', () => {
    const at = (builtAt: string, preview: boolean): PortalModel => ({ ...PORTAL_RC_PREVIEW, builtAt, preview })
    const flagged = () => [...document.querySelectorAll('.portal-sec details.portal-prow')]
      .filter(r => r.querySelector('.drow-end')?.textContent?.includes('to check')).map(r => `${r.closest('section')!.id}:${r.querySelector('.drow-t')!.textContent}`)
    // built 5 Nov 2026: only what has no check on record (p2, y)
    portal(at('2026-11-05T12:00:00Z', true))
    expect(flagged()).toEqual(['projects:P Two', 'organisations:Org Y'])
    cleanup()
    // built 2 May 2027: p1 (as a project and as a tool) and x, checked 1 Nov 2026, are older than 6 months; Gardens and
    // Snap, checked 2 Nov 2026, are not
    portal(at('2027-05-02T00:00:00Z', true))
    expect(flagged()).toEqual(['projects:P One', 'projects:P Two', 'tooling:P One', 'organisations:Org X', 'organisations:Org Y'])
    cleanup()
    portal({ ...at('2027-05-02T00:00:00Z', true), limits: { lineWarnChars: 160, staleMonths: 12, passMonths: 3 } })
    expect(flagged()).toEqual(['projects:P Two', 'organisations:Org Y'])
    cleanup()
    portal({ ...PORTAL_RC_PUBLIC, builtAt: '2028-01-01T00:00:00Z' })
    expect(flagged()).toEqual([])
  })

  it('the RHC board keeps its heading; a model with these sections not in its views draws none of them', () => {
    portal(PORTAL_NETWORK_PUBLIC)
    expect(section('How these projects connect')).toBeTruthy()
    expect(screen.queryByRole('region', { name: 'Projects' })).toBeNull()
    expect(screen.queryByRole('region', { name: 'Tooling' })).toBeNull()
    expect(screen.queryByRole('region', { name: 'Organisations' })).toBeNull()
    cleanup()
    portal({ ...PORTAL_RC_PUBLIC, portal: { ...PORTAL_RC_PUBLIC.portal!, views: ['board', 'projects'] } })
    expect([...document.querySelectorAll('main h2')].map(h => h.textContent)).toEqual(['Network', 'Projects'])
  })
})

describe('the rc portal: one tab stop for the board, a skip link, touch targets, the nav and the plate', () => {
  const nodes = () => [...section('Network').querySelectorAll<HTMLElement>('[data-node-id]')]
  const wayIn = (m: PortalModel, o: Partial<NonNullable<PortalModel['organisations']>[number]>): PortalModel =>
    ({ ...m, organisations: m.organisations!.map((x, i) => (i === 0 ? { ...x, ...o } : x)) })

  it('the board is one tab stop: one pill has tabindex 0, the rest -1, and an arrow moves focus to another pill', async () => {
    portal(PORTAL_RC_PUBLIC)
    await drawn()
    const stops = nodes().filter(n => n.getAttribute('tabindex') === '0')
    expect(stops).toHaveLength(1)
    const reachable = nodes().filter(n => n.tagName === 'A')
    expect(reachable.length).toBeGreaterThan(1)
    expect(reachable.filter(n => n !== stops[0]).every(n => n.getAttribute('tabindex') === '-1')).toBe(true)
    act(() => stops[0]!.focus())
    const first = document.activeElement
    for (const key of ['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp']) fireEvent.keyDown(document.activeElement!, { key })
    const moved = new Set<Element | null>([first])
    for (const key of ['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp']) { fireEvent.keyDown(document.activeElement!, { key }); moved.add(document.activeElement) }
    expect(moved.size).toBeGreaterThan(1)
    expect([...moved].every(e => e instanceof HTMLElement && e.hasAttribute('data-node-id'))).toBe(true)
  })

  it('the skip link is the first focusable element, and the board says its entries are listed as rows below (rc only)', () => {
    portal(PORTAL_RC_PUBLIC)
    const focusable = [...document.querySelectorAll<HTMLElement>('a[href], button, summary, [tabindex="0"]')]
    expect(focusable[0]!.classList.contains('skip')).toBe(true)
    expect(document.getElementById(focusable[0]!.getAttribute('href')!.slice(1))!.tagName).toBe('MAIN')
    expect(section('Network').textContent).toContain('The same entries are listed as rows below.')
    cleanup()
    portal(PORTAL_NETWORK_PUBLIC)
    expect(document.body.textContent).not.toContain('The same entries are listed as rows below.')
  })

  it('under rc the plate has the stable id network and the nav lists Network first; RHC keeps both as they were', () => {
    portal(PORTAL_RC_PUBLIC)
    expect(section('Network').id).toBe('network')
    const nav = within(screen.getByRole('banner')).getByRole('navigation', { name: 'The portal' })
    const links = [...nav.querySelectorAll<HTMLAnchorElement>('.portal-nav-a')].map(a => [a.textContent, a.getAttribute('href')])
    expect(links).toEqual([['Network', '#network'], ['Projects', '#projects'], ['Tooling', '#tooling'], ['Organisations', '#organisations']])
    expect(document.querySelectorAll('#network')).toHaveLength(1)
    cleanup()
    portal(PORTAL_NETWORK_PUBLIC)
    expect(section('How these projects connect').id).not.toBe('network')
    // RHC's Network is its rim radial, already in its nav once; the plate adds no second anchor of that id
    expect(document.querySelectorAll('.portal-nav-a[href="#network"]')).toHaveLength(1)
    expect(document.querySelectorAll('#network')).toHaveLength(1)
    expect(document.querySelector('.portal-plate')!.id).toBe('')
  })

  it('a non-rc portal with a board but no network view draws no board, as before this branch (M4)', () => {
    portal({ ...PORTAL_NETWORK_PUBLIC, portal: { ...PORTAL_NETWORK_PUBLIC.portal!, views: ['board', 'funding', 'docs'] } })
    expect(document.querySelector('.portal-plate')).toBeNull()
    expect(document.querySelector('.hmap')).toBeNull()
    cleanup()
    // the rc portal keeps its board with no rim radial
    portal(PORTAL_RC_PUBLIC)
    expect(document.querySelector('.portal-plate')).not.toBeNull()
  })

  it('one predicate decides the plate id and the nav entry: an rc portal with a network view has one #network, a board with no project has none', () => {
    const withRim: PortalModel = { ...PORTAL_RC_PUBLIC, portal: { ...PORTAL_RC_PUBLIC.portal!, views: ['board', 'network', 'projects'] } }
    portal(withRim)
    expect(document.querySelectorAll('[id="network"]').length).toBeLessThanOrEqual(1)
    expect(document.querySelectorAll('.portal-nav-a[href="#network"]').length).toBe(document.querySelectorAll('[id="network"]').length)
    cleanup()
    portal({ ...PORTAL_RC_PUBLIC, projects: [] })
    expect(document.querySelectorAll('[id="network"]')).toHaveLength(0)
    expect(document.querySelector('.portal-nav-a[href="#network"]')).toBeNull()
  })

  it('a real way in is labelled way in →, a fall-back to the organisation’s site is labelled site →', () => {
    const row = () => document.getElementById('org-x')!
    portal(wayIn(PORTAL_RC_PUBLIC, { wayIn: { label: 'Join', href: 'https://x.test/join' } }))
    expect(within(row()).getByRole('link', { name: 'way in →' }).getAttribute('href')).toBe('https://x.test/join')
    expect(within(row()).queryByRole('link', { name: 'site →' })).toBeNull()
    cleanup()
    portal(PORTAL_RC_PUBLIC)
    expect(within(row()).getByRole('link', { name: 'site →' }).getAttribute('href')).toBe('https://x.test')
    expect(within(row()).queryByRole('link', { name: 'way in →' })).toBeNull()
  })

  it('a section heading never breaks mid-word in rc: no anywhere-wrap, and the label column holds its longest word', () => {
    const heading = css.replace(/\/\*[\s\S]*?\*\//g, '')
    expect(rule('[data-skin="rc"] .portal-sec-t', heading)).toMatch(/overflow-wrap: normal/)
    expect(rule('[data-skin="rc"] .portal-sec-t', heading)).not.toMatch(/anywhere|break-word|break-all/)
    const wide = heading.slice(heading.indexOf('@media (min-width: 900px)'))
    // min-content: the column grows to the longest single word only, so a multi-word name ("Ways to participate") wraps
    // at its spaces instead of widening the label column and squeezing the content
    expect(wide).toMatch(/\[data-skin="rc"\] \.portal-sec \{[^}]*grid-template-columns: minmax\(var\(--w-portal-label\), min-content\)/)
    expect(wide).not.toMatch(/max-content/)
  })

  it('on a coarse pointer the board’s cards, record rows and skip link are 44px targets', () => {
    const coarse = css.slice(css.indexOf('@media (pointer: coarse)'), css.indexOf('/* Under 900px'))
    expect(coarse).toMatch(/\.portal-plate \.hnode-fold[^{]*\{[^}]*var\(--h-ctl-touch\)/)
    expect(coarse).toMatch(/\.portal-prow > summary[^{]*\{[^}]*min-block-size: var\(--h-ctl-touch\)/)
    expect(coarse).toMatch(/\.skip:focus[^{]*\{[^}]*var\(--h-ctl-touch\)/)
  })
})
