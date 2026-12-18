/** The gallery, built by the engine (boards library, step 3): every board kind drawn from the invented world in each of its
 *  variants and each look asked for, and the six starters as whole pages, each through the engine's own build path, names
 *  check and page check, as any portal is built. Its bytes do not move with the day it is built on, and it says which
 *  engine drew it. A stub has no picture; nothing a page must never show is in any file. */
import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, relative } from 'node:path'
import { parse } from 'yaml'
import { describe, expect, it, vi } from 'vitest'
import { mkdtempSync } from './made.ts'
import { ASSETS_AT, buildGallery, engineCommit, engineVersion, type GalleryJson } from '../../gallery/build.ts'
import { BOARD_KINDS, variantsOf } from '../../src/model.ts'
import { STARTERS } from '../../src/shape.ts'
import { pageProblemsOf } from '../../src/nameRules.ts'
import { openWorld } from '../../gallery/world.ts'

const LOOKS = ['linen', 'atlas'] as const
// its folders are made through ./made.ts, which takes them away when this file ends
const fresh = () => mkdtempSync(join(tmpdir(), 'portals-gallery-'))
const files = (dir: string): string[] => readdirSync(dir).flatMap((f: string) => { const p = join(dir, f); return statSync(p).isDirectory() ? files(p) : [p] })
const sums = (dir: string) => Object.fromEntries(files(dir).map(f => [relative(dir, f), createHash('sha256').update(readFileSync(f)).digest('hex')]))

const out = fresh()
const built = await buildGallery({ out, looks: [...LOOKS] })
const data = JSON.parse(readFileSync(join(out, 'gallery.json'), 'utf8')) as GalleryJson

describe('the gallery', () => {
  it('says which engine drew it, and which looks', () => {
    expect(data.engine).toBe(engineVersion())
    expect(data.engine).toMatch(/^\d+\.\d+\.\d+$/)
    expect(data.engine).not.toBe('0.0.0')
    expect(data.looks).toEqual([...LOOKS])
    expect(readFileSync(join(out, 'index.html'), 'utf8')).toContain(data.engine)
    // until the version is released, the commit beside it, and every page of the gallery's own says so (p7D, 17 Dec 2026)
    expect(data.engineCommit).toBe(engineCommit())
    expect(data.released).toBe(false)
    for (const f of files(out).filter(f => f.endsWith('.html') && !f.includes('/drawn/'))) expect(readFileSync(f, 'utf8'), f).toContain(`${data.engine}, unreleased (commit ${data.engineCommit.slice(0, 8)})`)
  })

  it('holds every kind of the model once, in the five families', () => {
    expect(data.families.map(f => f.id)).toEqual(['who', 'published', 'asks', 'with', 'runs'])
    const listed = data.families.flatMap(f => f.kinds)
    expect([...listed].sort()).toEqual([...BOARD_KINDS].sort())
    expect(data.kinds.map(k => k.kind)).toEqual(listed)
  })

  it('draws every kind but a stub that draws nothing, in each look and each of its variants there, opening at its board', () => {
    for (const k of data.kinds) {
      if (k.kind === 'cites') { expect(k.drawn, k.kind).toBeUndefined(); continue }
      expect(k.drawn, k.kind).toBeDefined()
      for (const look of LOOKS) {
        expect(Object.keys(k.drawn!.pages[look]!), `${k.kind} ${look}`).toEqual([...variantsOf(k.kind as never, look)])
        for (const page of Object.values(k.drawn!.pages[look]!)) {
          const html = readFileSync(join(out, page), 'utf8')
          expect(html, `${page}`).toContain(`id="${k.drawn!.anchor}"`)
        }
      }
    }
  })

  it('writes each kind\'s lines as a portal file reads them, and what the engine knows of it from the engine', () => {
    for (const k of data.kinds) {
      const board = parse(`boards:\n${k.lines}`).boards[0]
      expect(board.kind, k.kind).toBe(k.kind)
      expect(k.variants.linen, k.kind).toEqual([...variantsOf(k.kind as never, 'linen')])
      for (const l of k.lines.split('\n')) expect(l.length, `${k.kind}: ${l}`).toBeLessThanOrEqual(72)
      if (k.mark !== 'ready') expect(k.markLine, k.kind).toBeTruthy()
      for (const s of k.never) expect(typeof s, k.kind).toBe('string')
    }
    expect(data.kinds.find(k => k.kind === 'collections')!.starters).toEqual(expect.arrayContaining(['group', 'group-account', 'library', 'project']))
    expect(data.kinds.find(k => k.kind === 'calls')!.pairedWith).toBe('calendar')
  })

  it('draws the six starters as whole pages, and says why a board of one is not on it', () => {
    expect(data.starters.map(s => s.starter).sort()).toEqual([...STARTERS, 'group-account'].sort())
    for (const s of data.starters) {
      for (const look of LOOKS) expect(existsSync(join(out, s.drawn[look]!)), `${s.starter} ${look}`).toBe(true)
      expect(s.boards.length, s.starter).toBeGreaterThan(0)
      for (const b of s.boards) if (!b.drawn) expect(b.why, `${s.starter}: ${b.heading}`).toBeTruthy()
    }
    // a stub is never drawn, so the collection starter says why its cites board is not there
    expect(data.starters.find(s => s.starter === 'collection')!.boards.find(b => b.kind === 'cites')!.drawn).toBe(false)
  })

  it('passes the page check on every page it wrote, and shows nothing a page must never show', () => {
    const world = openWorld()
    try {
      for (const f of files(out).filter(f => f.endsWith('.html'))) {
        const html = readFileSync(f, 'utf8')
        expect(pageProblemsOf(world.names, html), f).toEqual([])
        expect(html.includes('never drawn'), f).toBe(false)
      }
    } finally { world.close() }
  })

  it('keeps the pages of a look in one folder, beside every file they name, and names none from the domain\'s root', () => {
    for (const f of files(out).filter(f => f.endsWith('.html'))) {
      const html = readFileSync(f, 'utf8')
      expect(html.match(/(?:href|src)="\/(?!\/)[^"]*"/g) ?? [], f).toEqual([])
      if (!f.includes('/drawn/')) continue
      for (const [, ref] of html.matchAll(/(?:href|src)="((?:assets|pictures|previews)\/[^"?#]+)/g)) expect(existsSync(join(f, '..', ref!)), `${f}: ${ref}`).toBe(true)
    }
    for (const f of files(out).filter(f => f.endsWith('.css'))) for (const [, ref] of readFileSync(f, 'utf8').matchAll(/url\("?([^")]+)"?\)/g)) if (!ref!.startsWith('data:')) expect(existsSync(join(f, '..', ref!)), `${f}: ${ref}`).toBe(true)
    expect(built.pages).toBeGreaterThan(50)
  })

  it('leaves off a group on the leave-off list before its picture is read: its picture is not even there (0.4.1, B4)', async () => {
    // the fixture lives here, never in the world or the library: no file the gallery shows carries a left-off address
    const site = 'https://heronmere.example', at = join(fresh(), 'gallery')
    const library = readFileSync(join(import.meta.dirname, '../../gallery/boards.yaml'), 'utf8').replace(
      '{ image: pictures/garden.png, caption: "The north beds in spring." }',
      `{ image: pictures/garden.png, caption: "The north beds in spring." }, { title: "Heronmere Pond", href: "${site}", read: "2026-11-20", image: pictures/heronmere.png, caption: "The pond from the reeds." }`)
    expect(library).toContain(site)
    expect(existsSync(join(import.meta.dirname, '../../gallery/world/instance/pictures/heronmere.png')), 'the left-off picture must not exist: a build that read it would fail').toBe(false)
    await buildGallery({ out: at, looks: ['linen'], library, leaveOff: { dids: [], sites: [site] } })
    for (const f of files(join(at, 'drawn'))) expect(readFileSync(f, 'latin1').toLowerCase().includes('heronmere'), f).toBe(false)
    const garden = createHash('sha256').update(readFileSync(join(import.meta.dirname, '../../gallery/world/instance/pictures/garden.png'))).digest('hex')
    expect(readdirSync(join(at, 'drawn', 'linen', 'previews'))).toEqual([`${garden}.png`])
    // and the gallery the world builds on its own carries no such address anywhere
    for (const f of files(out)) expect(readFileSync(f, 'latin1').toLowerCase().includes('heronmere'), f).toBe(false)
  }, 60_000) // a build inside the test: CI's machine took past the 5 s default (run 50196369098)

  it('names every place in gallery.json from the gallery\'s own root, and each look\'s files are where it says', () => {
    const g = JSON.parse(readFileSync(join(out, 'gallery.json'), 'utf8')) as GalleryJson
    const strings: string[] = []
    const walk = (v: unknown): void => { if (typeof v === 'string') strings.push(v); else if (v && typeof v === 'object') Object.values(v).forEach(walk) }
    walk(g)
    expect(strings.filter(t => t.startsWith('/'))).toEqual([])
    expect(g.assets).toBe(ASSETS_AT)
    for (const look of g.looks) expect(existsSync(join(out, g.assets.replace('{look}', look))), look).toBe(true)
    expect(existsSync(join(out, 'assets'))).toBe(false)
  })

  it('writes nothing when it stops part way, and leaves no folder of its own behind', async () => {
    const gone = join(fresh(), 'gallery'), before = readdirSync(dirname(gone))
    const broken = readFileSync(join(import.meta.dirname, '../../gallery/boards.yaml'), 'utf8').replace('image: pictures/garden.png', 'image: pictures/not-there.png')
    await expect(buildGallery({ out: gone, looks: ['linen'], library: broken })).rejects.toThrow(/boards\[0\]\.source\.list\[0\]\.image/) // 0.4.1 names the place in the file
    expect(existsSync(gone)).toBe(false)
    expect(readdirSync(dirname(gone))).toEqual(before)
  }, 60_000)

  it('puts its own pages and gallery.json through the one gate: a name on the list there refuses the whole gallery', async () => {
    const gone = join(fresh(), 'gallery')
    const named = readFileSync(join(import.meta.dirname, '../../gallery/boards.yaml'), 'utf8').replace('says: "a picture the portal file names, inside the group\'s folder"', 'says: "a picture Nobody Listed Here took"')
    await expect(buildGallery({ out: gone, looks: ['linen'], library: named })).rejects.toThrow(/^gallery: (boards\/picture\.html|gallery\.json) would name somebody on the names list$/)
    expect(existsSync(gone)).toBe(false)
  }, 60_000)

  it('builds the same bytes on another day', async () => {
    const again = fresh()
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2031-06-01T08:00:00Z') })
    try { await buildGallery({ out: again, looks: [...LOOKS] }) } finally { vi.useRealTimers() }
    expect(sums(again)).toEqual(sums(out))
  }, 60_000)
})
