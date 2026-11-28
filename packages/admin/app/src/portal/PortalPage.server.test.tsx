// @vitest-environment node
import { describe, it, expect } from 'vitest'
import { renderToString } from 'react-dom/server'
import { PortalPage } from './PortalPage.tsx'
import { MembersOnly } from './MembersOnly.tsx'
import { portalSections } from './portal.ts'
import { PORTAL_PUBLIC } from '../test/fixtures/house/portal.ts'
import { NETWORK_PROJECTS, PORTAL_NETWORK_MEMBERS, PORTAL_NETWORK_PUBLIC } from '../test/fixtures/house/portalNetwork.ts'
import { FIXED_NOW } from '../test/fixtures/parts.ts'

/** L9 renders the portal on the server (E-A2; L9 plan Tasks 15–16): `renderToString(<PortalPage model={model} />)` with no
 *  `window`, and the HTML read without script holds every section and the map's node names as links. */
const html = () => renderToString(<PortalPage model={PORTAL_PUBLIC} now={FIXED_NOW} />)
const unescape = (s: string) => s.replace(/&#x27;/g, '’').replace(/&amp;/g, '&').replace(/&quot;/g, '"')

describe('the portal on the server', () => {
  it('draws with no window, as L9 calls it, with or without a clock', () => {
    expect(typeof window).toBe('undefined')
    expect(() => renderToString(<PortalPage model={PORTAL_PUBLIC} />)).not.toThrow()
  })

  it('holds the map’s node names as links, each to the section that shows it', () => {
    const out = html()
    const still = out.slice(out.indexOf('<ul class="portal-map-still"'), out.indexOf('</ul>', out.indexOf('<ul class="portal-map-still"')))
    const links = [...still.matchAll(/<a [^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g)].map(m => ({ href: m[1], text: unescape(m[2]!.replace(/<[^>]+>/g, '')) }))
    const want = PORTAL_PUBLIC.map.items.filter(d => d.href)
    expect(links).toHaveLength(want.length)
    for (const d of want) expect(links.some(l => l.href === d.href && l.text.startsWith(d.item.name)), d.item.name).toBe(true)
  })

  it('holds every present section’s heading, numbered without gaps, and the foot', () => {
    const out = unescape(html())
    for (const s of portalSections(PORTAL_PUBLIC)) {
      expect(out).toContain(`id="${s.id}"`)
      expect(out).toMatch(new RegExp(`>${s.no}</p><h2 [^>]*>${s.name}</h2>`))
    }
    expect(out).toContain('A DAO-OS Hub')
    expect(out).not.toMatch(/house/i)
  })

  it('Members links to the members’ origin /sign-in; a portal-only site has no Members button', () => {
    expect(renderToString(<PortalPage model={{ ...PORTAL_PUBLIC, membersOrigin: 'https://hub.example.org' }} now={FIXED_NOW} />))
      .toContain('href="https://hub.example.org/sign-in"')
    expect(renderToString(<PortalPage model={{ ...PORTAL_PUBLIC, membersOrigin: null }} now={FIXED_NOW} />)).not.toContain('Members<')
  })

  it('draws "Members only" for an embed that does not resolve, with nothing else', () => {
    expect(renderToString(<MembersOnly />)).toMatch(/^<p class="portal-mo"><svg [^>]*aria-hidden="true"[^>]*>[\s\S]*<\/svg>Members only<\/p>$/)
  })
})

describe('the network sections on the server', () => {
  it('renders on the server: every record is in the HTML, inside its row, with no window', () => {
    expect(typeof window).toBe('undefined')
    const out = unescape(renderToString(<PortalPage model={PORTAL_NETWORK_MEMBERS} now={FIXED_NOW} />))
    for (const p of NETWORK_PROJECTS) {
      expect(out).toMatch(new RegExp(`<details class="portal-prow" id="project-${p.slug}"><summary`))
      expect(out).toContain(`project/${p.slug}</span>`) // the record's id line: drawn, not fetched later
    }
    expect(out).toContain('not yet confirmed by its lead')
    expect(out).toContain('last checked 5 Nov 2026')
    expect(out).not.toContain('Connected, with no project here')
    expect(out).toContain('id="docs"')
    expect(out).toContain('id="proposal-local-ai-bid"')
    expect(out).not.toMatch(/repos\//)
    expect(out).not.toMatch(/house/i)
    const pub = renderToString(<PortalPage model={PORTAL_NETWORK_PUBLIC} now={FIXED_NOW} />)
    expect(pub).not.toContain('not yet confirmed')
    expect(pub).toContain('and 2 others')
    expect(pub).not.toContain('group only')
    expect(pub).not.toContain('proposal-vault-bid')
  })
})
