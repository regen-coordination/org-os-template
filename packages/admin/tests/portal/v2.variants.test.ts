import { mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { WallPage } from '@org-os/portals/page/WallPage'
import { BOARD_KINDS } from '@org-os/portals/model'
import { PortalConfigError } from '../../server/portal/config.ts'
import { parseWallConfig, VARIANTS_OF } from '@org-os/portals/shape'
import { buildWall } from '../../server/portal/v2/wall.ts'
import { mkdtempSync } from './made.ts'

const file = (board: string) => `portal: 2\nstarter: network\ntheme: plain\ncopy: { title: T, headline: H. }\nboards:\n${board}\n`
const LINKS = '  - kind: links\n    source: { list: [{ title: One, href: "https://example.org/1" }, { title: Two, href: "https://example.org/2", text: Second }] }'
const CARDS = '  - kind: cards\n    source: { list: [{ title: One, href: "https://example.org/1" }, { title: Two, text: Second }] }'
function repo() { const r = mkdtempSync(join(tmpdir(), 'portal-variants-')); mkdirSync(join(r, 'portals')); writeFileSync(join(r, 'portals', 'x.yaml'), ''); return r }
const model = (board: string) => buildWall(repo(), parseWallConfig(file(board), 'x'), { fetch: (() => { throw new Error('no fetch') }) as unknown as typeof fetch })

describe('variants', () => {
  it('every board kind has at least one, the first being how it is drawn today', () => {
    for (const k of BOARD_KINDS) expect(VARIANTS_OF[k].length, k).toBeGreaterThan(0)
    expect(VARIANTS_OF.links[0]).toBe('rows'); expect(VARIANTS_OF.cards[0]).toBe('cards'); expect(VARIANTS_OF.map[0]).toBe('map')
    expect(VARIANTS_OF.picture).toEqual(['picture']); expect(VARIANTS_OF.standing).toEqual(['standing'])
  })
  it('a variant a board does not have stops the file, naming the board', () => {
    const bad = () => parseWallConfig(file(`${LINKS}\n    variant: globe`), 'x')
    expect(bad).toThrow(PortalConfigError)
    expect(bad).toThrow('boards[0].variant "globe" must be one of rows, cards')
  })
  it('a file without a variant parses as before, and its board takes the first', async () => {
    const parsed = parseWallConfig(file(LINKS), 'x')
    expect(Object.keys(parsed.boards[0]!)).toEqual(['kind', 'source'])
    expect((await model(LINKS)).boards[0]!.variant).toBe('rows')
  })
  it('a file that names one has it, over the same items', async () => {
    const a = await model(LINKS), b = await model(`${LINKS}\n    variant: cards`)
    expect(b.boards[0]!.variant).toBe('cards')
    expect(b.boards[0]!.items).toEqual(a.boards[0]!.items)
  })
})

describe('a board is framed, folds and switches', () => {
  const html = async (board: string) => renderToString(createElement(WallPage, { model: await model(board) }))
  const pane = (h: string, v: string) => { const at = h.indexOf(`data-variant="${v}"`); const next = h.indexOf('data-variant="', at + 1); return at < 0 ? '' : h.slice(at, next < 0 ? undefined : next) }
  it('is a details, open, its heading in the summary', async () => {
    const h = await html(LINKS)
    expect(h).toMatch(/<details[^>]*id="board-1"[^>]*open=""[^>]*>\s*<summary[^>]*>[\s\S]*?Links[\s\S]*?<\/summary>/)
  })
  it('draws every variant of the kind, the named one opened', async () => {
    const h = await html(`${LINKS}\n    variant: cards`)
    expect(h.match(/data-variant="rows"/g)).toHaveLength(1)
    expect(h.match(/data-variant="cards"/g)).toHaveLength(1)
    expect(h).toMatch(/<input[^>]*type="radio"[^>]*value="cards"[^>]*checked=""|<input[^>]*checked=""[^>]*value="cards"/)
    expect(h).not.toMatch(/<input[^>]*value="rows"[^>]*checked/)
  })
  it('every variant draws the same items, in the same order', async () => {
    const h = await html(LINKS)
    const hrefs = (p: string) => [...p.matchAll(/href="(https:[^"]+)"/g)].map(m => m[1])
    expect(hrefs(pane(h, 'rows'))).toEqual(['https://example.org/1', 'https://example.org/2'])
    expect(hrefs(pane(h, 'cards'))).toEqual(hrefs(pane(h, 'rows')))
    for (const t of ['One', 'Two', 'Second']) for (const v of ['rows', 'cards']) expect(pane(h, v), `${v} ${t}`).toContain(t)
  })
  it('a kind with one variant has no switch', async () => {
    const h = await html('  - kind: standing\n    source: { list: [{ title: One }] }\n    today: [A thing]')
    expect(h).not.toContain('type="radio"')
  })
  it('loads no script and nothing from anywhere: no script element, no inline handler', async () => {
    const h = await html(`${LINKS}\n${CARDS}`)
    expect(h).not.toMatch(/<script/i)
    expect(h).not.toMatch(/ on[a-z]+="/i)
  })
  it('a name holding markup is drawn as text', async () => {
    const h = await html('  - kind: cards\n    source: { list: [{ title: "<b>bold</b>" }] }')
    expect(h).not.toContain('<b>bold')
    expect(h).toContain('&lt;b&gt;bold')
  })
  it('a row leads with the title, as its card does; a board read as rows before keeps what it led with', async () => {
    const main = (h: string) => [...pane(h, 'rows').matchAll(/class="portal-row-t"[^>]*>([^<]*)</g)].map(m => m[1])
    for (const k of ['list', 'cards', 'offer', 'joining', 'runs']) expect(main(await html(`  - kind: ${k}\n    source: { list: [{ title: The title, text: The text }] }`)), k).toEqual(['The title'])
    expect(main(await html(LINKS))).toEqual(['One', 'Two'])
  })
  it('the live draw reads no file: a picture board draws its caption and no picture (6.2)', async () => {
    const h = await html('  - kind: picture\n    source: { list: [{ image: pictures/beds.png, caption: The north beds in spring. }] }')
    expect(h).toContain('The north beds in spring.')
    expect(h).not.toMatch(/<img/)
  })
  it('a row a portal file wrote leads with its title on every kind whose rows lead with the text, the text under it (6.1)', async () => {
    const sub = (h: string) => [...pane(h, 'rows').matchAll(/class="portal-row-s"[^>]*>([^<]*)</g)].map(m => m[1])
    const main = (h: string) => [...pane(h, 'rows').matchAll(/class="portal-row-t"[^>]*>([^<]*)</g)].map(m => m[1])
    for (const k of ['build', 'links', 'asks', 'needs', 'networks', 'calls', 'calendar']) {
      const h = await html(`  - kind: ${k}\n    source: { list: [{ title: Saturday digging, text: Every Saturday morning, href: "https://example.org/d" }] }`)
      expect(main(h), k).toEqual(['Saturday digging'])
      expect(sub(h)[0], k).toContain('Every Saturday morning')
    }
  })
})
