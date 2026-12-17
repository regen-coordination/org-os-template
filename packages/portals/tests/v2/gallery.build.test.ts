/** The gallery, built by the engine (boards library, step 3): every board kind drawn from the invented world in each of its
 *  variants and each look asked for, and the six starters as whole pages, each through the engine's own build path, names
 *  check and page check, as any portal is built. Its bytes do not move with the day it is built on, and it says which
 *  engine drew it. A stub has no picture; nothing a page must never show is in any file. */
import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative } from 'node:path'
import { parse } from 'yaml'
import { describe, expect, it, vi } from 'vitest'
import { mkdtempSync } from './made.ts'
import { buildGallery, engineVersion, type GalleryJson } from '../../gallery/build.ts'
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
      // the picture board's picture is not yet carried into a build (step 6.2, 0.4.1): its one exception, until then
      for (const [, ref] of html.matchAll(/(?:href|src)="((?:assets|pictures)\/[^"?#]+)/g)) if (!(/\/picture\.[a-z-]+\.html$/.test(f) && ref!.startsWith('pictures/'))) expect(existsSync(join(f, '..', ref!)), `${f}: ${ref}`).toBe(true)
    }
    for (const f of files(out).filter(f => f.endsWith('.css'))) for (const [, ref] of readFileSync(f, 'utf8').matchAll(/url\("?([^")]+)"?\)/g)) if (!ref!.startsWith('data:')) expect(existsSync(join(f, '..', ref!)), `${f}: ${ref}`).toBe(true)
    expect(built.pages).toBeGreaterThan(50)
  })

  it('builds the same bytes on another day', async () => {
    const again = fresh()
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2031-06-01T08:00:00Z') })
    try { await buildGallery({ out: again, looks: [...LOOKS] }) } finally { vi.useRealTimers() }
    expect(sums(again)).toEqual(sums(out))
  })
})
