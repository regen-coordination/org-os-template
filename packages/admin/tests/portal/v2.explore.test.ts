// Explore's own page (LD-2026-077, Q23): a portal file of its own, built like any page. The picked row is a cards board
// whose items are groups' pages, each with the line it was picked for; a board that says `begin:` (the address of the
// Open yours step) gives each card with a page a "Begin from this" link there, the page's address filled in. The full
// list and contributions wait, saying so, until publications and needs exist. Every name and place is invented.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { PortalConfigError } from '../../server/portal/config.ts'
import { buildPortalSite } from '../../server/portal/site.ts'
import { arrangementText } from '../../server/portal/v2/beginFrom.ts'
import { parseWallConfig } from '../../server/portal/v2/shape.ts'
import { mkdtempSync } from './made.ts'

const OPEN = 'https://example.org/portals/open.html'
const SEED = 'https://example.org/lower-valley/'
const EXPLORE = `portal: 2
starter: network
theme: plain
copy: { title: "Explore: starting points & contributions", headline: "Pages groups made, to begin your own from." }
boards:
  - kind: cards
    heading: Picked by the keeper
    begin: "${OPEN}"
    source:
      list:
        - { title: Lower Valley Seed Library, href: "${SEED}", text: "Picked for its shelf of notes kept by the people who grow the seeds.", caption: An invented example }
        - { title: Riverside Tool Shed, href: "https://example.org/tool-shed/?a=1", text: "Picked for a calendar that says when the shed is open.", caption: An invented example }
        - { title: Without a page yet, text: "Picked, and waiting for its page." }
  - kind: cards
    heading: Every listed page
    waits: { text: "None yet in public: a page is listed here once its group publishes it." }
    source: { list: [] }
  - kind: cards
    heading: Contributions
    waits: { text: "None yet: work a group opens to anyone comes here once needs can say so." }
    source: { list: [] }
publish: { target: github-pages, repo: example/explore, url: "https://example.org/explore/" }
audience: public
`
const parse = (t: string) => parseWallConfig(t, 'explore')
const refused = (t: string, part: string) => { expect(() => parse(t)).toThrow(PortalConfigError); expect(() => parse(t)).toThrow(part) }
const begin = (page: string) => `${OPEN}?from=${encodeURIComponent(page)}`

describe('a board that says where to begin', () => {
  it('reads begin as the https address of the Open yours step', () => {
    expect(parse(EXPLORE).boards[0]!.begin).toBe(OPEN)
    expect(parse(EXPLORE).boards[1]!.begin).toBeUndefined()
  })

  it('refuses a begin that is not https, on a board that does not list pages, or on a members\' board', () => {
    refused(EXPLORE.replace(`begin: "${OPEN}"`, 'begin: "http://example.org/open.html"'), 'https')
    refused(EXPLORE.replace(`begin: "${OPEN}"`, 'begin: open.html'), 'https')
    const calendar = `portal: 2\nstarter: group\ntheme: plain\ncopy: { title: X, headline: Y }\nboards:\n  - kind: calendar\n    begin: "${OPEN}"\n    source: { calendar: "https://example.org/x.ics" }\naudience: public\n`
    refused(calendar, 'begin')
    const members = `portal: 2\nstarter: group\ntheme: plain\ncopy: { title: X, headline: Y }\nboards:\n  - kind: cards\n    layer: member\n    begin: "${OPEN}"\n    source: { members: members }\naudience: members\n`
    refused(members, 'begin')
  })

  it('is never carried when another group begins from the page', () => {
    expect(arrangementText(parse(EXPLORE), 'my-explore').text).not.toContain(OPEN)
  })
})

describe('Explore\'s page', () => {
  const offline = (() => { throw new Error('no fetch') }) as unknown as typeof fetch
  async function built(text: string) {
    const repo = mkdtempSync(join(tmpdir(), 'portal-xr-')), appDist = mkdtempSync(join(tmpdir(), 'portal-xd-'))
    mkdirSync(join(repo, 'portals')); writeFileSync(join(repo, 'portals', 'explore.yaml'), text)
    writeFileSync(join(appDist, 'index.html'), '<!doctype html><html lang="en"><head><title>x</title></head><body><div id="root"></div></body></html>')
    const out = join(mkdtempSync(join(tmpdir(), 'portal-xo-')), 'o')
    await buildPortalSite({ repo, name: 'explore', appDist, out, fetch: offline, audience: 'public' })
    return readFileSync(join(out, 'site', 'portal.html'), 'utf8')
  }

  it('gives each picked page a Begin from this link to the Open yours step, its address filled in', async () => {
    const html = await built(EXPLORE)
    expect(html).toContain(`href="${begin(SEED).replace(/&/g, '&amp;')}"`)
    expect(html).toContain(`href="${begin('https://example.org/tool-shed/?a=1').replace(/&/g, '&amp;')}"`)
    expect(html.match(/>Begin from this</g)).toHaveLength(2)
  })

  it('shows each pick\'s reason and marks the invented ones', async () => {
    const html = await built(EXPLORE)
    expect(html).toContain('Picked for its shelf of notes')
    expect(html.match(/An invented example/g)).toHaveLength(2)
  })

  it('says the full list and contributions are waiting', async () => {
    const html = await built(EXPLORE)
    expect(html).toContain('None yet in public')
    expect(html).toContain('None yet: work a group opens to anyone')
  })

  it('a board without begin draws no such link', async () => {
    const html = await built(EXPLORE.replace(`    begin: "${OPEN}"\n`, ''))
    expect(html).not.toContain('Begin from this')
  })
})
