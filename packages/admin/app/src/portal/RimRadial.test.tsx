// @vitest-environment jsdom
import { afterEach, describe, it, expect } from 'vitest'
import { act, fireEvent, render, waitFor, within } from '@testing-library/react'
import { renderToString } from 'react-dom/server'
import { PortalPage } from './PortalPage.tsx'
import { PORTAL_RIM_MEMBERS, PORTAL_RIM_PUBLIC } from '../test/fixtures/house/portalRim.ts'
import { FIXED_NOW } from '../test/fixtures/parts.ts'
import type { PortalModel } from './portal.ts'
import { rimModel } from './rimModel.ts'

const page = (model: PortalModel = PORTAL_RIM_MEMBERS) => render(<PortalPage model={model} now={FIXED_NOW} />)
const fullName = (b: Element) => b.querySelector('.hnode-n')!.textContent
const node = (name: string) => [...document.querySelectorAll<HTMLButtonElement>('button.rim-node')].find(b => fullName(b) === name)!
const panel = (id: string) => document.getElementById(`rim-panel-${id.replace(/[^a-z0-9-]/gi, '-')}`)!
const shown = () => [...document.querySelectorAll<HTMLElement>('.rim-panel')].filter(p => !p.hidden).map(p => p.dataset.rimPanel)
const group = (p: HTMLElement, head: string) => [...p.querySelectorAll<HTMLElement>('.rim-group')].find(g => g.getAttribute('aria-label') === head)!
const drawn = () => [...document.querySelectorAll<SVGPathElement>('#network path.hedge[data-link]')].map(p => p.dataset.link!)
const words = () => [...document.querySelectorAll('#network .rim-edge-label')].map(l => l.textContent)
const rimNames = (net: HTMLElement, label: string) => [...within(net).getByRole('group', { name: label }).querySelectorAll('button.rim-node')].map(fullName)
const lit = () => [...document.querySelectorAll<HTMLButtonElement>('button.rim-node.is-lit')].map(fullName).sort()
const dim = () => [...document.querySelectorAll<HTMLButtonElement>('button.rim-node.is-dim')].map(fullName).sort()
const RHC_PROJECTS = ['orb-kit-lib', 'Reeds Hearthold Commons portal', 'Hearthold Commons topic booth (Lea)', 'Reeds Hearthold Garden (Lea)', 'Reeds Hearthold Commons Toolkit field book',
  'V1 · Commons Conveyor: Desk to Shelves', 'Ontology first sketch', 'Toolkit writing bench']
const RIM1 = ['Reeds Cooperations', 'People of the RHC', 'Joint fundraising', 'Reeds Commons']
const RIM2 = ['Brook Cooperative', 'Furrow Commons', 'Grove Network', 'Meadow Lab', 'Reach Guild', 'Summerfield Guild', 'Willow']
const PEOPLE = 'rkc-people'
/** The people's lines drawn, by the node they reach; the words on them. */
const carried = () => drawn().filter(id => id.startsWith(`${PEOPLE}>`) && id !== `${PEOPLE}>organization/reeds-hearthold-commons`)
const lineCls = (id: string) => document.querySelector(`[data-link="${id}"]`)!.getAttribute('class')!
afterEach(() => { window.location.hash = '' })

describe('the radial on the page (iteration 4k: the bridges and what they reach; its people, 4n)', () => {
  it('is the network section, 01, after the hero and the board’s plate: the centre, the bridges (its people one of them), what they reach — no projects, no person', () => {
    page()
    const net = document.getElementById('network')!
    expect(document.querySelector('.portal-hero')!.nextElementSibling!.className).toBe('portal-plate portal-plate-board')
    expect(document.querySelector('.portal-plate')!.nextElementSibling).toBe(net)
    expect(rimNames(net, 'The centre')).toEqual(['Reeds Hearthold Commons'])
    expect(rimNames(net, 'Rim 1, through')).toEqual(RIM1)
    expect(rimNames(net, 'Rim 2, it reaches').sort()).toEqual(RIM2)
    expect([...net.querySelectorAll('.rim-label')].map(l => l.textContent)).toEqual(['Through', 'It reaches'])
    // no list of people, no person on the stage, none of the centre's projects
    expect(net.querySelector('.rim-people')).toBeNull()
    expect(net.querySelectorAll('button.rim-person, button.rim-node.is-person')).toHaveLength(0)
    for (const p of RHC_PROJECTS) expect(node(p), p).toBeUndefined()
    expect(node('Reeds Commons').className).toContain('is-proposed')
    expect(node('Joint fundraising').className).toContain('is-proposed')
    // the second lines: a bridge's tie word, the people's count of the active, an organisation's projects, a project's
    // status — never a person's name
    const sub = (name: string) => node(name).querySelector('.hnode-f')!.textContent
    expect(sub('Reeds Cooperations')).toBe('part of')
    expect(sub('People of the RHC')).toBe('6 active')
    expect(sub('Joint fundraising')).toBe('1 proposal')
    expect(sub('Reeds Commons')).toBe('proposed container')
    expect(sub('Grove Network')).toBe('no projects on record')
    expect(sub('Reach Guild')).toBe('4 projects')
    expect(sub('Willow')).toBe('early')
    expect(sub('Meadow Lab')).toBe('1 project')
    expect([...net.querySelectorAll('button.rim-node .hnode-f')].map(f => f.textContent).join('|')).not.toMatch(/also via|\b(Nia|Ada|Max|Rae)\b/)
  })

  it('every line of the records at rest carries its word, the people’s none (whose they are shows when lit); the quiet one rests; dashed, dotted and solid as the legend says', () => {
    page()
    const rim = rimModel(PORTAL_RIM_MEMBERS)
    expect(drawn().sort()).toEqual(rim.links.filter(l => !l.quiet).map(l => l.id).sort())
    expect(words().sort()).toEqual(rim.links.filter(l => !l.quiet && !l.by).map(l => l.edge).sort())
    expect(words()).toEqual(expect.arrayContaining(['part of', 'its people', 'fundraising', 'proposed', 'proposed in', 'member', 'works with', 'with']))
    const cls = lineCls
    expect(cls('organization/reeds-hearthold-commons>organization/reeds-cooperations')).not.toMatch(/is-dash|is-person/)
    expect(cls('organization/reeds-hearthold-commons>joint')).toContain('is-dash')
    expect(cls('organization/reeds-hearthold-commons>organization/reeds-commons')).toContain('is-dash')
    expect(cls('joint>organization/reeds-commons')).toContain('is-dash')
    expect(cls('joint>project/willow')).not.toContain('is-person')
    // the people's lines: one, dotted, to each node an active person carries
    expect(carried().sort()).toEqual(['organization/brook-cooperative', 'organization/grove', 'organization/reach-guild', 'organization/summerfield', 'project/furrow-commons', 'project/willow'].map(id => `${PEOPLE}>${id}`))
    for (const id of carried()) expect(cls(id), id).toContain('is-person')
    expect(document.querySelector('[data-link="organization/reach-guild>organization/meadow-lab"]')).toBeNull()
    const legend = document.querySelector('.rim-legend')!
    expect(legend.textContent).toContain('Inclusion is not endorsement.')
    expect([...legend.querySelectorAll('.rim-key')].map(k => k.textContent)).toEqual(['from the records', 'proposed or draft, or not yet confirmed', 'carried by a person'])
  })

  it('pointing at a node lights it, its ties and what they reach, and fades the rest; a quiet line shows while an end is pointed at', () => {
    page()
    act(() => { fireEvent.mouseEnter(node('Reach Guild')) })
    // Reach Guild: its ties — Reeds Cooperations, its people and (by the quiet record) Meadow Lab — and what RC and Meadow Lab reach
    // (never through the people, who carry most)
    expect(lit()).toEqual(['Brook Cooperative', 'Grove Network', 'Meadow Lab', 'People of the RHC', 'Reeds Commons', 'Reeds Cooperations', 'Reeds Hearthold Commons'])
    expect(dim()).toEqual(['Furrow Commons', 'Joint fundraising', 'Summerfield Guild', 'Willow'])
    // its people's line is lit, with whose it is
    expect(lineCls(`${PEOPLE}>organization/reach-guild`)).toContain('is-on')
    expect(words()).toContain('Nia')
    expect(drawn()).toContain('organization/reach-guild>organization/meadow-lab')
    expect(words()).toContain('works with')
    expect(document.querySelector('[data-link="organization/reach-guild>organization/reeds-cooperations"]')!.getAttribute('class')).toContain('is-on')
    act(() => { fireEvent.mouseLeave(node('Reach Guild')) })
    expect(lit()).toEqual([])
    expect(dim()).toEqual([])
    expect(drawn()).not.toContain('organization/reach-guild>organization/meadow-lab')
    // focus does the same; open, it stays
    act(() => { node('Meadow Lab').focus() })
    expect(drawn()).toContain('organization/reach-guild>organization/meadow-lab')
    act(() => { node('Meadow Lab').blur(); fireEvent.click(node('Joint fundraising'), { detail: 1 }) })
    // the fundraising: its container, its projects and who carries them (its people) lit
    expect(dim()).toEqual(['Brook Cooperative', 'Grove Network', 'Reach Guild', 'Reeds Cooperations', 'Summerfield Guild'])
  })

  it('one tab stop per rim: ← → move along it, ↓ to the next rim, Enter opens, Escape closes and gives focus back', () => {
    page()
    const stops = [...document.querySelectorAll<HTMLButtonElement>('button.rim-node')].filter(b => b.tabIndex === 0)
    expect(stops.map(fullName)).toEqual(['Reeds Hearthold Commons', 'Reeds Cooperations', expect.any(String)])
    const rc = node('Reeds Cooperations')
    act(() => { rc.focus() })
    fireEvent.keyDown(rc, { key: 'ArrowRight' })
    expect(fullName(document.activeElement!)).toBe('People of the RHC')
    expect((document.activeElement as HTMLButtonElement).tabIndex).toBe(0)
    expect(rc.tabIndex).toBe(-1)
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowLeft' })
    expect(document.activeElement).toBe(rc)
    fireEvent.keyDown(rc, { key: 'End' })
    expect(fullName(document.activeElement!)).toBe('Reeds Commons')
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' })
    expect((document.activeElement as HTMLElement).closest('[role="group"]')!.getAttribute('aria-label')).toBe('Rim 2, it reaches')
    const willow = node('Willow')
    act(() => { willow.focus() })
    act(() => { fireEvent.click(willow, { detail: 0 }) })
    expect(shown()).toEqual(['project/willow'])
    expect(willow.getAttribute('aria-expanded')).toBe('true')
    expect(document.activeElement).toBe(panel('project/willow'))
    act(() => { fireEvent.keyDown(panel('project/willow'), { key: 'Escape' }) })
    expect(shown()).toEqual([])
    expect(document.activeElement).toBe(willow)
    fireEvent.keyDown(willow, { key: 'ArrowUp' })
    expect((document.activeElement as HTMLElement).closest('[role="group"]')!.getAttribute('aria-label')).toBe('Rim 1, through')
  })

  it('the centre’s panel: its projects as record rows, its people as chips that open theirs, its call, its docs; Escape gives focus back to the centre', () => {
    page()
    act(() => { fireEvent.click(node('Reeds Hearthold Commons'), { detail: 0 }) })
    const p = panel('organization/reeds-hearthold-commons')
    expect(p.hidden).toBe(false)
    const projects = group(p, 'Its projects')
    expect(projects.querySelector('.portal-eyebrow')!.textContent).toBe('Its projects · 8')
    // each project's own record row, anchored here
    const rows = [...projects.querySelectorAll<HTMLDetailsElement>('details.portal-prow')]
    expect(rows.map(r => r.querySelector('.drow-t')!.textContent)).toEqual(RHC_PROJECTS)
    expect(rows.map(r => r.id)).toEqual(['project-orb-kit-lib', 'project-rhc-portal', 'project-kb-topic-booth', 'project-reeds-hearthold-garden', 'project-toolkit-field-book',
      'project-v1-commons-conveyor', 'project-ontology-first', 'project-toolkit-writing-bench'])
    const people = group(p, 'People')
    expect([...people.querySelectorAll('.portal-eyebrow')].map(e => e.textContent)).toEqual(['People · 9', 'Active · 6', 'Also connected'])
    expect([...people.querySelectorAll('button.portal-pill')].map(b => b.firstChild!.textContent)).toEqual(['Nia', 'Ada', 'Dev', 'Max', 'Rae', 'Kai', 'Teo', 'Lee', 'Hana'])
    const call = group(p, 'Its call')
    expect(call.querySelector('summary')!.getAttribute('data-kind')).toBe('call')
    expect(within(call).getByRole('link', { name: 'In Ways to participate ↓' }).getAttribute('href')).toBe('#call-reeds-hearthold-commons-sync')
    expect([...group(p, 'Its docs').querySelectorAll('a.drow')].map(a => a.getAttribute('href'))).toEqual(['#document-hearthold-commons-repo', '#document-rhc-sync-notes'])
    expect([...p.querySelector('.rim-panel-h .rim-chips')!.querySelectorAll('button')].map(b => b.firstChild!.textContent)).toEqual(RIM1)
    // a chip opens the person's panel; Escape closes it and focus goes back to the centre
    act(() => { ([...people.querySelectorAll<HTMLButtonElement>('button.portal-pill')].find(b => b.firstChild!.textContent === 'Ada')!).click() })
    expect(shown()).toEqual(['person-2'])
    act(() => { fireEvent.keyDown(panel('person-2'), { key: 'Escape' }) })
    expect(shown()).toEqual([])
    expect(document.activeElement).toBe(node('Reeds Hearthold Commons'))
  })

  it('the centre’s panel lists its People first when it is opened from a person’s panel, its projects first otherwise (4l)', () => {
    page()
    const heads = () => [...panel('organization/reeds-hearthold-commons').querySelectorAll('.rim-group > .portal-eyebrow, .portal-eyebrow')].map(e => e.textContent).filter(t => /^(Its projects|People) · /.test(t!)).map(t => t!.split(' · ')[0])
    act(() => { fireEvent.click(node('Reeds Hearthold Commons'), { detail: 0 }) })
    expect(heads()).toEqual(['Its projects', 'People'])
    act(() => { fireEvent.click(node('Reeds Hearthold Commons'), { detail: 0 }) })
    const link = group(panel('organization/reeds-hearthold-commons'), 'People').querySelector<HTMLButtonElement>('button.portal-pill')!
    act(() => { link.click() })
    expect(shown()).toHaveLength(1)
    expect(shown()[0]).toMatch(/^person-/)
    act(() => { fireEvent.click(node('Reeds Hearthold Commons'), { detail: 0 }) })
    expect(shown()).toEqual(['organization/reeds-hearthold-commons'])
    expect(heads()).toEqual(['People', 'Its projects'])
    act(() => { fireEvent.click(node('Reeds Hearthold Commons'), { detail: 0 }) })
    act(() => { fireEvent.click(node('Reeds Hearthold Commons'), { detail: 0 }) })
    expect(heads()).toEqual(['Its projects', 'People'])
  })

  it('every person the board’s cards link to opens from the centre’s panel: a chip each, and the panel by its link', () => {
    page()
    const rim = rimModel(PORTAL_RIM_MEMBERS)
    act(() => { fireEvent.click(node('Reeds Hearthold Commons'), { detail: 1 }) })
    const chips = [...group(panel('organization/reeds-hearthold-commons'), 'People').querySelectorAll<HTMLButtonElement>('button.portal-pill')]
    expect(chips).toHaveLength(rim.people.length)
    for (const person of rim.people) {
      act(() => { window.location.hash = `#rim-panel-${person.id}`; fireEvent(window, new HashChangeEvent('hashchange')) })
      expect(shown(), person.id).toEqual([person.id])
    }
  })

  it('a link to a project opens the panel that holds its row, and the row; a link to a node or a person’s panel opens it', async () => {
    page()
    expect(document.getElementById('project-coin-jar')!.closest('.rim-panel')!.getAttribute('data-rim-panel')).toBe('person-1')
    act(() => { window.location.hash = '#project-coin-jar'; fireEvent(window, new HashChangeEvent('hashchange')) })
    expect(shown()).toEqual(['person-1'])
    expect((document.getElementById('project-coin-jar') as HTMLDetailsElement).open).toBe(true)
    act(() => { window.location.hash = '#project-orb-kit-lib'; fireEvent(window, new HashChangeEvent('hashchange')) })
    expect(shown()).toEqual(['organization/reeds-hearthold-commons'])
    expect((document.getElementById('project-orb-kit-lib') as HTMLDetailsElement).open).toBe(true)
    act(() => { window.location.hash = '#project-willow'; fireEvent(window, new HashChangeEvent('hashchange')) })
    expect(shown()).toEqual(['project/willow'])
    act(() => { window.location.hash = '#org-reach-guild'; fireEvent(window, new HashChangeEvent('hashchange')) })
    expect(shown()).toEqual(['organization/reach-guild'])
    act(() => { window.location.hash = '#rim-panel-person-3'; fireEvent(window, new HashChangeEvent('hashchange')) })
    expect(shown()).toEqual(['person-3'])
    for (const p of PORTAL_RIM_MEMBERS.projects!) expect(document.querySelectorAll(`#project-${p.slug}`), p.slug).toHaveLength(1)
    // a link to the hash already in the URL opens its panel again
    act(() => { fireEvent.keyDown(panel('person-3'), { key: 'Escape' }) })
    const a = document.createElement('a')
    a.href = '#rim-panel-person-3'
    document.body.appendChild(a)
    act(() => { fireEvent.click(a) })
    await waitFor(() => expect(shown()).toEqual(['person-3']))
    a.remove()
  })

  it('a brought project’s panel is its record: the house row, opened, at its anchor; what it links to; the people on it', () => {
    page()
    act(() => { fireEvent.click(node('Willow'), { detail: 0 }) })
    const p = panel('project/willow')
    expect(document.activeElement).toBe(p)
    expect(p.querySelector('.portal-eyebrow')!.textContent).toBe('Project · not yet confirmed by its lead')
    const record = p.querySelector<HTMLDetailsElement>('details#project-willow')!
    expect(record.open).toBe(true)
    expect([...p.querySelector('.rim-panel-h .rim-chips')!.querySelectorAll('button')].map(b => b.firstChild!.textContent)).toEqual(['Joint fundraising', 'People of the RHC'])
    expect([...group(p, 'Its people').querySelectorAll('button.portal-pill')].map(b => b.firstChild!.textContent)).toEqual(['Ada'])
    act(() => { (group(p, 'Its people').querySelector('button.portal-pill') as HTMLButtonElement).click() })
    expect(shown()).toEqual(['person-2'])
  })

  it('an organisation’s panel: its own way in (else its site), the calls it hosts and its funds as records, its people as chips that open theirs', () => {
    page()
    act(() => { node('Reeds Cooperations').click() })
    const rc = panel('organization/reeds-cooperations')
    const head = (p: HTMLElement) => [...p.querySelectorAll<HTMLAnchorElement>('.rim-panel-h a')].map(a => [a.textContent!.replace(/\(.*/, '').trim(), a.getAttribute('href')])
    expect(head(rc)).toEqual([['Site', 'https://reeds-cooperations.example.org']])
    expect(group(rc, 'Calls it hosts').querySelector('.drow-t')!.textContent).toBe('Open evening')
    expect(group(rc, 'Its funds').querySelector('.portal-eyebrow')!.textContent).toBe('Its funds · 2')
    const here = group(rc, 'Its people here')
    const kai = [...here.querySelectorAll<HTMLButtonElement>('button.portal-pill')].find(x => x.firstChild!.textContent === 'Kai')!
    expect(kai.className).toContain('is-dash')
    expect(kai.textContent).toBe('Kai (not confirmed)')
    act(() => { kai.click() })
    expect(shown()).toEqual(['person-7'])
  })

  it('a person’s panel: inside the RHC, outside it by home, and what they propose; never a count or a date of activity', () => {
    page()
    act(() => { window.location.hash = '#rim-panel-person-2'; fireEvent(window, new HashChangeEvent('hashchange')) })
    const p = panel('person-2')
    expect(p.querySelector('.portal-eyebrow')!.textContent).toBe('Person · joins the syncs · not yet confirmed')
    expect(panel('person-3').querySelector('.portal-eyebrow')!.textContent).toBe('Person · not yet confirmed')
    expect(document.getElementById('network')!.textContent).not.toMatch(/\d+ (syncs|calls)|last joined|syncs_joined/i)
    expect(group(p, 'Inside the RHC').querySelector('.portal-eyebrow')!.textContent).toBe('Inside the RHC · 3')
    expect([...group(p, 'Outside it').querySelectorAll('.rim-sub > .portal-eyebrow')].map(e => e.textContent)).toEqual(['Reeds Commons', 'Independent'])
    expect(group(p, 'Proposing').querySelector('details')!.id).toBe('')
    expect(group(p, 'Outside it').querySelector('details#project-willow')).toBeNull() // Willow's row is its own node's
    expect([...p.querySelector('.rim-panel-h .rim-chips')!.querySelectorAll('button')].map(b => b.firstChild!.textContent)).toEqual(['Grove Network', 'Reeds Commons'])
  })

  it('who is active by an item alone is said to be "active in its work", never "joins the syncs"', () => {
    page({ ...PORTAL_RIM_MEMBERS, people: PORTAL_RIM_MEMBERS.people!.map(m => (m.id === 'person-5' ? { ...m, activeBy: 'work' as const } : m)) })
    expect(panel('person-5').querySelector('.portal-eyebrow')!.textContent).toBe('Person · active in its work · not yet confirmed')
    expect(document.getElementById('network')!.textContent).not.toMatch(/Max, joins the syncs/)
  })

  it('in public: only the confirmed are named, the rest one plain count; nobody unnamed on the stage or in a line', () => {
    page(PORTAL_RIM_PUBLIC)
    const net = document.getElementById('network')!
    expect(rimNames(net, 'Rim 1, through')).toEqual(RIM1)
    expect(rimNames(net, 'Rim 2, it reaches').sort()).toEqual(['Brook Cooperative', 'Grove Network', 'Reach Guild'])
    // its people count only who said yes (Nia), and carry only Nia's
    expect(node('People of the RHC').querySelector('.hnode-f')!.textContent).toBe('1 active')
    expect(carried().sort()).toEqual([`${PEOPLE}>organization/brook-cooperative`, `${PEOPLE}>organization/reach-guild`])
    expect(node('Grove Network').querySelector('.hnode-f')!.textContent).toBe('no projects on record') // never "2 others"
    expect(net.querySelector('[data-link*="meadow-lab"]')).toBeNull()
    expect(net.textContent).not.toMatch(/\b(Ada|Teo|Dev|Max|Rae|Kai|Lee|Hana)\b|not yet confirmed|a member/)
    expect(net.querySelectorAll('.is-unconfirmed')).toHaveLength(0)
    expect(document.querySelector('.rim-legend')!.textContent).toContain('proposed or draft')
    expect(document.querySelector('.rim-legend')!.textContent).not.toContain('not yet confirmed')
    // the centre's panel: the one named person and one plain count at the end
    act(() => { node('Reeds Hearthold Commons').click() })
    const people = group(panel('organization/reeds-hearthold-commons'), 'People')
    expect([...people.querySelectorAll('button.portal-pill')].map(b => b.firstChild!.textContent)).toEqual(['Nia'])
    expect(people.querySelector('.portal-band-line')!.textContent).toBe('and 6 others')
    act(() => { node('Grove Network').click() })
    expect(group(panel('organization/grove'), 'Its people here').textContent).toBe('Its people here · 2and 2 others')
  })

  it('a fund is in the panel that holds its owner: the centre (its own and its projects’), a brought project’s node, the person holding a project’s row, an organisation', () => {
    const fund = (id: string, ofId: string, name: string) => ({ id, title: name, kind: 'gardens-pool' as const, of: { id: ofId, name, linked: true }, status: 'active' as const, line: '', sources: [], confirmed: true })
    page({ ...PORTAL_RIM_MEMBERS, funds: [
      ...PORTAL_RIM_MEMBERS.funds!,
      fund('fund/rhc-pool', 'organization/reeds-hearthold-commons', 'The commons pool'),
      fund('fund/lib-pool', 'project/orb-kit-lib', 'The kms pool'), // the kms's row is the centre's
      fund('fund/willow-pool', 'project/willow', 'The willow pool'),
      fund('fund/coin-jar-pool', 'project/coin-jar', 'The coin-jar pool'), // coin-jar's row is Nia's
    ] })
    const titles = (id: string) => [...group(panel(id), id === 'person-1' ? 'Funds of what they hold here' : 'Its funds').querySelectorAll('details.portal-prow .drow-t')].map(t => t.textContent)
    expect(titles('organization/reeds-hearthold-commons')).toEqual(['The commons pool', 'The kms pool'])
    expect(titles('project/willow')).toEqual(['The willow pool'])
    expect(titles('person-1')).toEqual(['The coin-jar pool'])
    expect(titles('organization/reeds-cooperations')).toEqual(['The tool pool', 'The workshop chest'])
  })

  it('the people’s pill (4o): faint lines at rest, all lit and named while pointed at; it opens in place, a pill per person inside, each lighting only theirs and opening their panel', () => {
    page()
    const pill = node('People of the RHC')
    // at rest its lines are drawn but not on (the stylesheet draws them faint and thin)
    for (const id of carried()) expect(lineCls(id), id).not.toContain('is-on')
    act(() => { fireEvent.mouseEnter(pill) })
    for (const id of carried()) expect(lineCls(id), id).toContain('is-on')
    expect(words()).toEqual(expect.arrayContaining(['Nia', 'Nia, Rae', 'Ada, Max', 'Ada', 'Rae']))
    act(() => { fireEvent.mouseLeave(pill) })
    expect(words()).not.toContain('Ada, Max')
    // Enter opens it in place, not a panel: a pill per active person, then the also connected; focus on the first
    const box = document.getElementById(pill.getAttribute('aria-controls')!)!
    expect(box.hidden).toBe(true)
    act(() => { fireEvent.click(pill, { detail: 0 }) })
    expect(shown()).toEqual([])
    expect(pill.getAttribute('aria-expanded')).toBe('true')
    expect(box.hidden).toBe(false)
    expect(box.getAttribute('aria-label')).toBe('People of the RHC')
    const pills = () => [...box.querySelectorAll<HTMLButtonElement>('button.portal-pill')]
    const named = (n: string) => pills().find(b => b.firstChild!.textContent === n)!
    expect(pills().map(b => b.firstChild!.textContent)).toEqual(['Nia', 'Ada', 'Dev', 'Max', 'Rae', 'Kai', 'Teo', 'Lee', 'Hana'])
    expect([...box.querySelectorAll('.rim-chips')].map(r => r.getAttribute('aria-label'))).toEqual(['Active · 6', 'Also connected'])
    expect(document.activeElement).toBe(named('Nia'))
    // arrows move between the people (one tab stop)
    fireEvent.keyDown(named('Nia'), { key: 'ArrowRight' })
    expect(document.activeElement).toBe(named('Ada'))
    expect(pills().filter(b => b.tabIndex === 0)).toEqual([named('Ada')])
    act(() => { fireEvent.blur(named('Ada')) })
    // a person's pill pointed at: only their lines lit, their name on them, the rest faded
    act(() => { fireEvent.mouseEnter(named('Ada')) })
    const hers = [`${PEOPLE}>organization/grove`, `${PEOPLE}>project/furrow-commons`, `${PEOPLE}>project/willow`]
    for (const id of carried()) expect(lineCls(id), id).toContain(hers.includes(id) ? 'is-on' : 'is-dim')
    expect(lineCls('organization/reeds-hearthold-commons>organization/reeds-cooperations')).toContain('is-dim')
    expect(words().filter(w => /^[A-Z][a-z]+$/.test(w!) && !['Through'].includes(w!))).toEqual(['Ada', 'Ada', 'Ada'])
    expect(lit()).toEqual(['Furrow Commons', 'Grove Network', 'Willow'])
    act(() => { fireEvent.mouseLeave(named('Ada')) })
    // opened and nobody pointed at: all its lines on
    for (const id of carried()) expect(lineCls(id), id).toContain('is-on')
    // focus does the same as pointing (a keyboard user's)
    act(() => { fireEvent.focus(named('Rae')) })
    expect(words()).toEqual(expect.arrayContaining(['Rae']))
    expect(lineCls(`${PEOPLE}>organization/summerfield`)).toContain('is-on')
    expect(lineCls(`${PEOPLE}>organization/reach-guild`)).toContain('is-dim')
    act(() => { fireEvent.blur(named('Rae')) })
    // someone who carries nothing out there (Dev) lights no line
    act(() => { fireEvent.mouseEnter(named('Dev')) })
    expect(carried().filter(id => lineCls(id).includes('is-on'))).toEqual([])
    act(() => { fireEvent.mouseLeave(named('Dev')) })
    // Escape closes it, focus back on the pill
    act(() => { fireEvent.keyDown(named('Rae'), { key: 'Escape' }) })
    expect(box.hidden).toBe(true)
    expect(pill.getAttribute('aria-expanded')).toBe('false')
    expect(document.activeElement).toBe(pill)
    // a press outside closes it too; a click opens it with focus on the opened pill itself
    act(() => { fireEvent.click(pill, { detail: 1 }) })
    expect(document.activeElement).toBe(box)
    act(() => { fireEvent.pointerDown(document.body) })
    expect(box.hidden).toBe(true)
    // a person's pill opens their panel under the stage, as everywhere; Escape there comes back to the pill
    act(() => { fireEvent.click(pill, { detail: 0 }) })
    act(() => { fireEvent.click(named('Ada'), { detail: 0 }) })
    expect(box.hidden).toBe(true)
    expect(shown()).toEqual(['person-2'])
    act(() => { fireEvent.keyDown(panel('person-2'), { key: 'Escape' }) })
    expect(shown()).toEqual([])
    expect(document.activeElement).toBe(pill)
  })

  it('draws on the server: every panel and its rows in the HTML, hidden until opened', () => {
    const out = renderToString(<PortalPage model={PORTAL_RIM_MEMBERS} now={FIXED_NOW} />)
    for (const p of PORTAL_RIM_MEMBERS.projects!) expect(out).toMatch(new RegExp(`<details class="portal-prow" id="project-${p.slug}"><summary`))
    expect(out).toMatch(/<div class="rim-panel" id="rim-panel-person-1"[^>]*hidden=""/)
    expect(out).toMatch(/<div class="rim-panel" id="rim-panel-project-willow"[^>]*hidden=""/)
    expect(out).not.toMatch(/rim-people|rim-panel-project-orb-kit-lib/)
  })
})

describe('on a narrow stage', () => {
  it('the same nodes as stacked groups: each bridge a heading over what it reaches with the tie word, no lines', () => {
    const W = Object.getOwnPropertyDescriptor(Element.prototype, 'getBoundingClientRect')!
    Object.defineProperty(Element.prototype, 'getBoundingClientRect', { configurable: true, value() { return { width: 390, height: 900, top: 0, left: 0, right: 390, bottom: 900, x: 0, y: 0 } } })
    try {
      page()
      const net = document.getElementById('network')!
      expect(net.dataset.mode).toBe('rows')
      expect(net.querySelector('svg.rim-lines')).toBeNull()
      expect(drawn()).toEqual([])
      const groups = [...net.querySelectorAll<HTMLElement>('.rim-rows-g')]
      expect(groups.map(g => g.getAttribute('aria-label'))).toEqual(RIM1.map(n => `${n}, and what it reaches`))
      const names = (g: HTMLElement) => [...g.querySelectorAll('button.rim-node')].map(fullName)
      expect(names(groups[0]!)).toEqual(['Reeds Cooperations', 'Reach Guild', 'Grove Network', 'Brook Cooperative'])
      expect(names(groups[2]!)).toEqual(['Joint fundraising', 'Furrow Commons', 'Willow'])
      expect(names(groups[3]!)).toEqual(['Reeds Commons', 'Meadow Lab'])
      const sub = (name: string) => node(name).querySelector('.hnode-f')!.textContent
      expect(sub('Reach Guild')).toBe('member · 4 projects')
      expect(sub('Brook Cooperative')).toBe('works with · 1 project')
      expect(sub('Willow')).toBe('with · early')
      // the people's group: what only they reach, a button; then each network they carry, a row with whose it is
      expect(names(groups[1]!)).toEqual(['People of the RHC', 'Summerfield Guild'])
      expect(sub('Summerfield Guild')).toBe('via Rae · 1 project')
      const rows = [...groups[1]!.querySelectorAll('.rim-rows-carried li')].map(li => li.textContent)
      expect(rows).toEqual(['Reach Guild via Nia', 'Brook Cooperative via Nia, Rae', 'Grove Network via Ada, Max', 'Furrow Commons via Ada', 'Willow via Ada'])
      // still one tab stop per rim, and a node opens its panel
      expect([...net.querySelectorAll<HTMLButtonElement>('button.rim-node')].filter(b => b.tabIndex === 0).map(fullName)).toEqual(['Reeds Hearthold Commons', 'Reeds Cooperations', 'Reach Guild'])
      act(() => { node('Reach Guild').click() })
      expect(shown()).toEqual(['organization/reach-guild'])
    } finally { Object.defineProperty(Element.prototype, 'getBoundingClientRect', W) }
  })
})
