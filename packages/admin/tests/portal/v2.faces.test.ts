import { readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { WallPage } from '../../app/src/portal/wall/WallPage.tsx'
import { parseWallConfig } from '../../server/portal/v2/shape.ts'
import { buildWall } from '../../server/portal/v2/wall.ts'
import { mkdtempSync } from './made.ts'

/** wall6 (the operator, 7 Dec 2026, "yes, your recs to all"): in the six themes a Collections board opens on a row of
 *  tiles for each subject, and each tile has the face of its note's kind: an entry, a claim, a lineage, a signal, or a
 *  site. A face says what kind of note it is and nothing the note says. Every name and address here is invented. */
const offline = (() => { throw new Error('no fetch') }) as unknown as typeof fetch
const A = 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa'
const note = (title: string, library: string, rest: string) => `  - { title: ${title}, library: ${library}, read: '2026-11-20', ${rest} }\n`
const NOTES = 'shelves:\n- name: Saving seed\n  notes:\n'
  + note('How beans are dried', 'Valley Seeds', "how: site, href: 'https://seeds.example/dry', kind: entry")
  + note('Kept seed germinates better', 'Valley Seeds', "how: site, href: 'https://seeds.example/kept', kind: claim")
  + note('Where the way of keeping came from', 'River Notes', "how: site, href: 'https://river.example/keeping', kind: lineage")
  + note('Two growers asked for the red maize', 'River Notes', `how: account, account: '${A}', kind: signal`)
  + note('A guide to isolation distances', 'River Notes', "how: site, href: 'https://www.guide.example/isolation'")
  + note('Notes on the autumn returns', 'Valley Seeds', `how: account, account: '${A}'`)
const COLLECTIONS = (variant = '') => `  - kind: collections\n${variant ? `    variant: ${variant}\n` : ''}    source: { shelves: true }\n`
const file = (o: { theme?: string; notes?: string; variant?: string } = {}) =>
  `portal: 2\nstarter: network\ntheme: ${o.theme ?? 'meadow'}\ncopy: { title: T, headline: "What groups know, each in its own place." }\n${o.notes ?? NOTES}boards:\n${COLLECTIONS(o.variant)}`
function instance() { const r = mkdtempSync(join(tmpdir(), 'portal-face-')); writeFileSync(join(r, 'kms.yaml'), 'portal: { people: people.yaml }\n'); writeFileSync(join(r, 'people.yaml'), 'people: []\n'); return r }
const wall = (t: string) => buildWall(instance(), parseWallConfig(t, 'x'), { fetch: offline })
const page = async (t: string) => renderToString(createElement(WallPage, { model: await wall(t) })).replace(/<!-- -->/g, '')
const pane = (h: string, v: string) => { const at = h.indexOf(`data-variant="${v}"`), next = h.indexOf('data-variant="', at + 1), end = h.indexOf('</details>', at); return at < 0 ? '' : h.slice(at, next > 0 && next < end ? next : end) }
/** Each tile's face, in order: its classes and what it holds. */
const faces = (h: string) => [...pane(h, 'tiles').matchAll(/<div class="(wall-face[^"]*)">([\s\S]*?)<\/div>/g)].map(m => ({ cls: m[1]!, html: m[2]! }))

describe('wall6: Collections open on tiles, a row for each subject', () => {
  it('in each of the six themes a Collections board that names no variant opens on its tiles', async () => {
    for (const theme of ['linen', 'atlas', 'meadow', 'commons', 'evening', 'refi']) expect((await wall(file({ theme }))).boards[0]!.variant, theme).toBe('tiles')
  })
  it('a file that names a variant keeps it, and a theme outside the six opens as it did', async () => {
    expect((await wall(file({ variant: 'rows' }))).boards[0]!.variant).toBe('rows')
    expect((await wall(file({ theme: 'plain' }))).boards[0]!.variant).toBe('rows')
  })
  it('the tiles stand beside their subject: its name, and a row of its notes', async () => {
    const p = pane(await page(file()), 'tiles')
    expect(p).toContain('Saving seed'); expect(p.match(/<li class="wall-tile"/g)).toHaveLength(6)
  })
})

describe('wall6: each tile has the face of its note\'s kind', () => {
  it('a note\'s kind is one of five words, said in the file beside how it was read', () => {
    for (const k of ['entry', 'claim', 'lineage', 'signal', 'site']) expect(() => parseWallConfig(file({ notes: 'shelves:\n- name: S\n  notes:\n' + note('N', 'L', `how: site, href: 'https://l.example/n', kind: ${k}`) }), 'x'), k).not.toThrow()
    expect(() => parseWallConfig(file({ notes: 'shelves:\n- name: S\n  notes:\n' + note('N', 'L', "how: site, href: 'https://l.example/n', kind: poem") }), 'x')).toThrow(/kind.*entry, claim, lineage, signal, site/)
  })
  it('each face carries its kind, and says it in a word', async () => {
    const f = faces(await page(file()))
    expect(f.map(x => x.cls)).toEqual(['wall-face wall-face-entry', 'wall-face wall-face-claim', 'wall-face wall-face-lineage', 'wall-face wall-face-signal', 'wall-face wall-face-site', 'wall-face'])
    for (const [i, k] of ['entry', 'claim', 'lineage', 'signal'].entries()) expect(f[i]!.html, k).toContain(`<span class="wall-face-k">${k}</span>`)
  })
  it('a note read from a site that names no kind is a site: its address on its face, and the way out', async () => {
    const site = faces(await page(file()))[4]!.html
    expect(site).toContain('<span class="wall-face-host">guide.example</span>')
    expect(site).toContain('<span class="wall-face-go" aria-hidden="true">↗</span>')
    expect(site).toContain('href="https://www.guide.example/isolation"')
  })
  it('a note with no kind that was not read from a site keeps the plain face, its title alone', async () => {
    const plain = faces(await page(file()))[5]!.html
    expect(plain).not.toContain('wall-face-k'); expect(plain).toContain('Notes on the autumn returns')
  })
  it('a face quotes nothing: the title is the one thing of the note on it (the operator\'s rule of 2 Dec)', async () => {
    for (const { cls, html } of faces(await page(file()))) {
      expect(html, cls).not.toMatch(/<q[ >]|<blockquote|[“”]/)
      expect(html.replace(/<[^>]+>/g, ' '), cls).not.toMatch(/Valley Seeds|River Notes/) // the library is under the tile, not on its face
    }
  })
  it('the same kind is on the note\'s card', async () => {
    const m = await wall(file()), cards = m.boards[0]!.cards!
    expect(cards.map(c => c?.kind)).toEqual(['entry', 'claim', 'lineage', 'signal', 'site', undefined])
  })
  it('a kind changes the face only: the same notes, links and marks are in every drawing', async () => {
    const h = await page(file())
    for (const v of ['tiles', 'grid', 'rows']) for (const x of ['How beans are dried', 'Kept seed germinates better', 'https://seeds.example/kept', 'A guide to isolation distances']) expect(pane(h, v), `${v} ${x}`).toContain(x)
  })
})

describe('wall6: how the faces and a note\'s card are drawn in the six themes', () => {
  const css = readFileSync(fileURLToPath(new URL('../../server/portal/v2/assets/wall.css', import.meta.url)), 'utf8')
  it('each kind has its own face in the themes\' stylesheet', () => {
    for (const k of ['claim', 'site', 'signal', 'lineage']) expect(css, k).toContain(`[data-wall] .wall-face-${k} {`)
    expect(css).toContain('[data-wall] .wall-face-k {'); expect(css).toContain('[data-wall] .wall-face-host {')
  })
  it('a note\'s card opens as a drawer at the side, the page\'s full height (item 13), still with no script', async () => {
    expect(css).toMatch(/\[data-wall\] \.wall-card \{ position: fixed; inset: 0 0 0 auto; margin: 0;[^}]*block-size: 100dvh;/)
    expect(await page(file())).toMatch(/<aside class="wall-card" popover="auto" id="[^"]+"/)
  })
})
