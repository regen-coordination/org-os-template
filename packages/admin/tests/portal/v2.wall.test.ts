import { mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { WallPage } from '@org-os/portals/page/WallPage'
import { parseWallConfig } from '@org-os/portals/shape'
import { WORDS } from '@org-os/portals/words'
import { buildWall } from '../../server/portal/v2/wall.ts'
import { mkdtempSync } from './made.ts'

const M = 'PRIVATE-MARKER'
const ORG_OS = `
portal: 2
starter: project
theme: plain
copy: { title: org-os, eyebrow: Organise, headline: A group gives itself a structure and runs from it. }
boards:
  - kind: offer
    source: { list: [{ title: "Your structure, in files you own.", text: "Members and roles, projects, decisions." }] }
  - kind: standing
    lead: Four groups run on it.
    source: { development: org-os }
    today: ["Four groups run on it, each with its own files."]
    next: [A guided setup.]
  - kind: with
    lead: org-os is complete without either.
    source: { portals: [co-fund] }
  - kind: build
    source: { repository: regen-coordination/org-os-template }
  - kind: list
    heading: Nothing yet
    source: { list: [] }
  - kind: fund
    source: { list: [{ title: How the three tools get further development, href: "https://example.org/fund" }] }
`
const CO_FUND = 'portal: 2\nstarter: project\ntheme: plain\ncopy: { title: co-fund, headline: Funding a group can see. }\nboards:\n  - kind: offer\n    source: { list: [{ title: A }] }\n'
function repo() {
  const r = mkdtempSync(join(tmpdir(), 'portal-wall-'))
  mkdirSync(join(r, 'portals')); mkdirSync(join(r, 'data'))
  writeFileSync(join(r, 'portals', 'org-os.yaml'), ORG_OS)
  writeFileSync(join(r, 'portals', 'co-fund.yaml'), CO_FUND)
  writeFileSync(join(r, 'data', 'development.yaml'), `projects:\n  - { id: org-os, layer: organise, standing: in-first-use, next: "${M}", waits: [{ what: "${M}" }] }\n`)
  return r
}
const API = 'https://api.github.com/repos/regen-coordination/org-os-template'
const fetchFn = (async (url: string) => url === API
  ? new Response(JSON.stringify({ html_url: 'https://github.com/regen-coordination/org-os-template', full_name: 'regen-coordination/org-os-template', private: false, license: { spdx_id: 'MIT' } }), { status: 200 })
  : new Response('', { status: 404 })) as unknown as typeof fetch

describe('a wall', () => {
  it('a with board with no heading of its own says what it shows, the group\'s other pages, naming no count (6.4)', async () => {
    expect(parseWallConfig(ORG_OS, 'org-os').boards.find(b => b.kind === 'with')!.heading).toBeUndefined()
    const model = await buildWall(repo(), parseWallConfig(ORG_OS, 'org-os'), { fetch: fetchFn, lookup: async () => ['93.184.216.34'] })
    const board = model.boards.find(b => b.kind === 'with')!
    expect(board.heading).toBe(WORDS.en.headings.with)
    expect(board.heading).toBe('Its other pages')
    expect(board.heading).not.toMatch(/\b(one|two|three|four|five|\d+)\b/i)
    const html = renderToString(createElement(WallPage, { model }))
    expect(html).toMatch(/<h2[^>]*>Its other pages<\/h2>/)
  })
  it('builds the boards in order, each from its own source, leaving out an empty one', async () => {
    const r = repo()
    const model = await buildWall(r, parseWallConfig(ORG_OS, 'org-os'), { fetch: fetchFn, lookup: async () => ['93.184.216.34'] })
    expect(model.name).toBe('org-os')
    expect(model.theme).toBe('plain')
    expect(model.boards.map(b => b.heading)).toEqual(['What it gives your group', 'Standing', 'Its other pages', 'If you build', 'If you fund'])
    expect(model.boards[1]!.standing).toEqual({ word: 'in-first-use', layer: 'organise' })
    expect(model.boards[2]!.items).toEqual([{ title: 'co-fund', text: 'Funding a group can see.', href: '../co-fund/' }])
    expect(JSON.stringify(model)).not.toContain(M)
  })

  it('draws the page: the headline, every board, the standing on its scale', async () => {
    const model = await buildWall(repo(), parseWallConfig(ORG_OS, 'org-os'), { fetch: fetchFn, lookup: async () => ['93.184.216.34'] })
    const html = renderToString(createElement(WallPage, { model }))
    expect(html).toContain('A group gives itself a structure and runs from it.')
    expect(html).toContain('Organise')
    for (const h of ['What it gives your group', 'Standing', 'Its other pages', 'If you build', 'If you fund']) expect(html).toContain(h)
    expect(html).toMatch(/aria-current="step"[^>]*>in first use</)
    expect(html).toContain('MIT')
    expect(html).toContain('<ul class="portal-cards wall-cards">') // a list of cards sits on the band's edge, no list indent
    expect(html).toContain('<a class="wall-link" href="../co-fund/">') // a card's title link: never the top bar's, which folds away under 900px
    expect(html).not.toContain('Nothing yet')
    expect(html).not.toContain(M)
  })

  it('a map board draws its members and links from the index', async () => {
    const cfg = parseWallConfig('portal: 2\nstarter: network\ntheme: plain\ncopy: { title: T, headline: H }\nboards:\n  - kind: map\n    source: { index: {} }\n', 'net')
    const { admit, MADE } = await import('@org-os/portals/membrane')
    const synth = (record: object) => admit('published to the index', { member: { name: 'the index', did: '' }, collection: '', uri: '', record: record as Record<string, unknown>, made: MADE })!
    const index = (kind: string) => kind === 'map' ? [synth({ title: 'A', caption: 'node' }), synth({ title: 'B', caption: 'node' }), synth({ title: 'A', text: 'B', caption: 'edge', meta: 'one side published' })] : []
    const model = await buildWall(repo(), cfg, { fetch: fetchFn, index })
    const html = renderToString(createElement(WallPage, { model }))
    expect(html).toContain('class="wall-map-edge wall-map-faint"')
    expect(html).toContain('>A</text>')
    expect(html).toContain('0 of 1 links published by both sides')
    // a map draws groups: whether they are members of anything is the network's to say, not the map's (LD-2026-048 Q6)
    expect(html.slice(html.indexOf('wall-map'))).not.toMatch(/member/i)
    expect(html).toContain('aria-label="2 groups, 1 link"')
  })

  it('a latest board needs the index', async () => {
    const cfg = parseWallConfig('portal: 2\nstarter: collection\ntheme: plain\ncopy: { title: T, headline: H }\nboards:\n  - kind: latest\n    source: { index: {} }\n', 'shelf')
    await expect(buildWall(repo(), cfg, { fetch: fetchFn, lookup: async () => ['93.184.216.34'] })).rejects.toThrow('a latest board reads the index')
  })
})
