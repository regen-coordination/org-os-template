// @vitest-environment node
/** The Commons view inside the portal page (refi-dao-os `docs/agent-plans/2026-11-16-commons-portal.md`, A4): a model
 *  built from a commons-only config draws the hero, the board and the commons' numbered sections, with the nav pointing
 *  at them; no network plate or rim. Styles come in through design.css. */
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { renderToString } from 'react-dom/server'
import { PortalPage } from './PortalPage.tsx'
import type { PortalModel } from './portal.ts'
import type { PortalCommons } from './commons.model.ts'

const COMMONS: PortalCommons = {
  name: 'Test Commons', site: 'https://knowledge.example', readAt: '2026-11-19T12:00:00.000Z', total: 10, typed: 4,
  origins: [{ name: 'Airtable', count: 3 }], types: [{ name: 'resource', count: 3 }],
  koi: { status: 'live', address: 'https://koi.example/koi-net', rid: 'orn:koi-net.node:test+abc', admission: 'allowlist', peers: 0, checkedAt: '2026-11-19T12:00:00.000Z' },
  atproto: { did: 'did:plc:test', records: 5, lexicons: ['xyz.example.kb.resource'], stage: 'development' },
  mcp: { endpoint: 'https://knowledge.example/mcp', tools: ['search_commons'] },
  api: { address: 'https://knowledge.example/api/index.json', readers: 'Steward login' },
  peers: [{ name: 'Regen KOI', line: 'their coordinator', state: 'proposed' }],
  asks: [{ title: 'The coordinator edge', text: 'Its node RID and the handshake URL.' }],
  next: [],
}
const MODEL: PortalModel = {
  org: { name: 'Test Commons', mark: null, tagline: 'What it knows, open to its peers.', phrase: '', since: '', description: '' },
  facts: [], map: { items: [], links: [], readAt: '2026-11-19T12:00:00.000Z' }, hats: [], pools: [], decisions: [], also: [], writing: [],
  view: 'members', commons: COMMONS, portal: { name: 'test-commons', views: ['commons'] },
}
const NOW = new Date('2026-11-19T12:00:00Z')

describe('PortalPage with a commons-only model', () => {
  const html = renderToString(<PortalPage model={MODEL} now={NOW} />)

  it('draws the hero, the board and the commons’ sections, numbered from 01', () => {
    expect(html).toContain('What it knows, open to its peers.')
    expect(html).toContain('class="commons-board"')
    for (const id of ['commons-inside', 'commons-ways', 'commons-asks']) expect(html).toContain(`id="${id}"`)
    expect(html).not.toContain('id="commons-next"')
  })

  it('has no "A DAO-OS Hub" foot: a commons portal is not a Hub, and an empty foot is not drawn', () => {
    expect(html).not.toContain('DAO-OS Hub')
    expect(html).not.toContain('portal-foot')
  })

  it('points the nav at the commons’ sections', () => {
    for (const id of ['commons-inside', 'commons-ways', 'commons-asks']) expect(html).toContain(`href="#${id}"`)
  })

  it('draws no network plate or rim, and no Commons view at all for a model without one', () => {
    expect(html).not.toContain('portal-rim')
    const { commons: _c, ...without } = MODEL
    expect(renderToString(<PortalPage model={without} now={NOW} />)).not.toContain('commons-board')
  })
})

describe('design.css', () => {
  it('imports commons.css', () => {
    expect(readFileSync(new URL('../design/design.css', import.meta.url), 'utf8')).toContain("@import './css/commons.css';")
  })
})

describe('PortalPage with the instance’s shared bar', () => {
  const bar = { label: 'River DAO', sites: [
    { label: 'Commons', href: 'https://knowledge.example', current: false, note: 'What it knows' },
    { label: 'Portal', href: '/portal', current: true },
  ] }
  const themes = [{ id: 'cloud', label: 'Cloud', scheme: 'light' as const, note: 'Day.' }, { id: 'deep', label: 'Deep', scheme: 'dark' as const }]
  const html = renderToString(<PortalPage model={{ ...MODEL, bar, themes }} now={NOW} />)

  it('draws the bar above the portal: the label, the site this is, the others opening elsewhere', () => {
    expect(html).toMatch(/<nav class="sites" aria-label="River DAO sites">/)
    expect(html.indexOf('class="sites"')).toBeLessThan(html.indexOf('class="portal"'))
    expect(html).toContain('<span class="sites-org">River DAO</span>')
    expect(html).toMatch(/aria-current="page"[^>]*>.*?Portal/s)
    expect(html).toContain('href="https://knowledge.example"')
    expect(html).toContain('target="_blank"')
  })

  it('offers the instance’s themes under Auto', () => {
    expect(html).toContain('class="sites-theme"')
    expect(html).toContain('Auto')
  })

  it('is one bar, as the Commons site is: the sections in the bar, no portal top, the notice a quiet line', () => {
    const one = renderToString(<PortalPage model={{ ...MODEL, bar, themes }} now={NOW} notice="Shared with a login." />)
    expect(one).toMatch(/<div class="sites-nav"><a class="sites-nav-a" href="#commons-inside">/)
    expect(one).not.toContain('class="portal-top"')
    expect(one).not.toContain('class="portal-notice"')
    expect(one).toContain('<p class="portal-shared">Shared with a login.</p>')
  })

  it('keeps its own top under no bar', () => {
    expect(renderToString(<PortalPage model={MODEL} now={NOW} />)).toContain('class="portal-top"')
  })

  it('draws no bar without one', () => {
    expect(renderToString(<PortalPage model={MODEL} now={NOW} />)).not.toContain('class="sites"')
  })
})

describe('sites.css', () => {
  const css = readFileSync(new URL('../design/css/sites.css', import.meta.url), 'utf8')
  it('is imported by design.css, and styles every class the bar draws', () => {
    expect(readFileSync(new URL('../design/design.css', import.meta.url), 'utf8')).toContain("@import './css/sites.css';")
    const source = readFileSync(new URL('./PortalBar.tsx', import.meta.url), 'utf8')
    const drawn = new Set([...source.matchAll(/className=["{`']*([a-z -]+)/g)].flatMap(m => m[1]!.split(' ')).filter(c => c.startsWith('sites-') || c === 'sites'))
    // two are text the skin may style and the base leaves alone, as on 0.7.1
    for (const c of drawn) if (c !== 'sites-here' && c !== 'sites-org') expect(css, c).toMatch(new RegExp(`\\.${c}\\b`))
  })
  it('gives the portal page its world’s ground when the skin has one, its paper when not', () => {
    expect(css).toMatch(/\.portal-page \{[^}]*background: var\(--page-bg, var\(--paper\)\)/)
  })
})
