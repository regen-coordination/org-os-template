import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { WallPage } from '@org-os/portals/page/WallPage'
import { parseWallConfig } from '@org-os/portals/shape'
import { openIndex } from '@org-os/portals/sources/index'
import { buildWall } from '../../server/portal/v2/wall.ts'
import { mkdtempSync } from './made.ts'
/** Nobody has asked to be left off: an empty list is a list (0.4.0, swarm C1 F1: a build for anyone needs one). */
const NOBODY = { dids: [] as string[], sites: [] as string[] }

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
const wall = (t: string) => buildWall(instance(), parseWallConfig(t, 'x'), { leaveOff: NOBODY, fetch: offline })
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
  const css = readFileSync(fileURLToPath(new URL('../../../portals/assets/wall.css', import.meta.url)), 'utf8')
  it('each kind has its own face in the themes\' stylesheet', () => {
    for (const k of ['claim', 'site', 'signal', 'lineage']) expect(css, k).toContain(`[data-wall] .wall-face-${k} {`)
    expect(css).toContain('[data-wall] .wall-face-k {'); expect(css).toContain('[data-wall] .wall-face-host {')
  })
  it('a note\'s card opens as a drawer at the side, the page\'s full height (item 13), still with no script', async () => {
    expect(css).toMatch(/\[data-wall\] \.wall-card \{ position: fixed; inset: 0 0 0 auto; margin: 0;[^}]*block-size: 100dvh;/)
    expect(await page(file())).toMatch(/<aside class="wall-card" popover="auto" id="[^"]+"/)
  })
})

describe('wall6: a network\'s collections, read from the index, open on tiles with their records\' kinds', () => {
  const B = 'did:plc:bbbbbbbbbbbbbbbbbbbbbbbb'
  /** One file of records for each kind, all on the subject "soil": the record's type says its kind. */
  function reading() {
    const dir = mkdtempSync(join(tmpdir(), 'portal-fi-')), files: Record<string, string> = {}
    const put = (name: string, collection: string, title: string, d: string, o: object = {}) => { const t = JSON.stringify({ collection, records: [{ uri: `at://${B}/${name}/1`, did: B, value: { title, domain: 'soil', public_use: 'ok-with-caveat', createdAt: `${d}T00:00:00Z`, ...o } }] }); writeFileSync(join(dir, 'records', `${name}.json`), t); files[`records/${name}.json`] = createHash('sha256').update(t).digest('hex') }
    mkdirSync(join(dir, 'records'))
    put('e', 'xyz.example.kb.encyclopediaEntry', 'Soil, an entry', '2026-11-26')
    put('c', 'xyz.example.kb.claimEvidence', 'Soil, a claim', '2026-11-25')
    put('l', 'xyz.example.kb.conceptLineage', 'Soil, a lineage', '2026-11-24')
    put('s', 'xyz.example.kb.signal', 'Soil, a signal', '2026-11-23')
    put('r', 'xyz.example.kb.resource', 'Soil, a site', '2026-11-22', { url: 'https://soil.example/guide' })
    put('n', 'xyz.example.kb.resource', 'Soil, a resource with no address', '2026-11-21')
    writeFileSync(join(dir, 'snapshot.json'), JSON.stringify({ readAt: new Date().toISOString(), accounts: [{ name: 'Birch', did: B }], files }))
    return openIndex(dir, { leaveOff: { dids: [], sites: [], checked: [] } as never })
  }
  const net = (theme = 'atlas') => buildWall(instance(), parseWallConfig(`portal: 2\nstarter: network\ntheme: ${theme}\ncopy: { title: T, headline: H. }\nboards:\n  - { kind: collections, source: { index: { subjects: 1, limit: 10 } } }\n`, 'x'), { leaveOff: NOBODY, fetch: offline, index: reading() })
  it('in the six themes it opens on its tiles; elsewhere as it did', async () => {
    for (const t of ['linen', 'atlas', 'meadow', 'commons', 'evening', 'refi']) expect((await net(t)).boards[0]!.variant, t).toBe('tiles')
    expect((await net('plain')).boards[0]!.variant).toBe('rows')
  })
  it('a site from the index shows its address on its face, as one from a file does', async () => {
    const h = renderToString(createElement(WallPage, { model: await net() })).replace(/<!-- -->/g, '')
    expect(faces(h).find(f => f.cls === 'wall-face wall-face-site')!.html).toContain('<span class="wall-face-host">soil.example</span>')
  })
  it('each note has its record\'s kind; a resource is a site only where it has an address', async () => {
    const m = await net()
    expect(m.boards[0]!.items.map(i => [i.title, i.noteKind])).toEqual([['Soil, an entry', 'entry'], ['Soil, a claim', 'claim'], ['Soil, a lineage', 'lineage'], ['Soil, a signal', 'signal'], ['Soil, a site', 'site'], ['Soil, a resource with no address', undefined]])
  })
})
