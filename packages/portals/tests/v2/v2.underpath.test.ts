import { readdirSync, readFileSync } from 'node:fs'
import { join, posix } from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'
import { mkdtempSync } from './made.ts'
import { buildStarters, UNDER, type Built } from './starters-built.ts'

/** 0.3.2 (p7D's brief, 16 Dec 2026; tried on released 0.3.0 by w5:p89): a page hosted below a domain's root was drawn
 *  with no styles, since it named its sheets, their fonts, its icon and its share picture from the domain's root. Every
 *  starter, built as `new` prints it with an address that has a path: nothing a built file names begins at the root,
 *  and every address it names in its own folder is a file there, resolved against the file that names it, so it
 *  answers alike at a root and below one. */
const walk = (dir: string, rel = ''): string[] => readdirSync(join(dir, rel), { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(dir, `${rel}${e.name}/`) : [`${rel}${e.name}`])
// what a page asks a file of: its href and src, and the share picture's meta; a sheet: every url() it names (a look's
// sheet is written with the rules of the fonts it ships only, so each is a file beside it)
const named = (rel: string, text: string): string[] => rel.endsWith('.css')
  ? [...text.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/g)].map(m => m[1]!)
  : [...text.matchAll(/\s(?:href|src)="([^"]*)"/g), ...text.matchAll(/<meta property="og:image" content="([^"]*)"/g)].map(m => m[1]!)
const outside = (ref: string) => /^(?:[a-z][a-z0-9+.-]*:|#|$)/i.test(ref)

let built: Built[] = []
beforeAll(async () => { built = await buildStarters(mkdtempSync) }, 120_000)

describe('a page hosted below a domain\'s root (0.3.2)', () => {
  it('builds all six starters', () => { expect(built.map(b => b.starter)).toEqual(['library', 'collection', 'network', 'group-account', 'group', 'project']) })
  it('no built file names anything from the domain\'s root', () => {
    const found: string[] = []
    for (const b of built) for (const rel of walk(b.site).filter(r => /\.(html|css|js)$/.test(r))) {
      const text = readFileSync(join(b.site, rel), 'utf8')
      for (const m of text.matchAll(/(?:="\/(?!\/)|url\(\s*["']?\/(?!\/))[^"')\s]*/g)) found.push(`${b.starter} ${rel}: ${m[0]}`)
    }
    expect(found).toEqual([])
  })
  it('every address a page or sheet names in its own folder is a file there, resolved against the file that names it', () => {
    const missing: string[] = []
    for (const b of built) {
      const files = new Set(walk(b.site))
      for (const rel of [...files].filter(r => /\.(html|css)$/.test(r))) {
        for (const ref of named(rel, readFileSync(join(b.site, rel), 'utf8')).filter(r => !outside(r) && !r.startsWith('/'))) {
          const at = posix.normalize(posix.join(posix.dirname(rel), ref.replace(/[?#].*$/, '')))
          if (!files.has(at)) missing.push(`${b.starter} ${rel}: ${ref}`)
        }
      }
    }
    expect(missing).toEqual([])
  })
  it('every page names its two sheets and its look\'s sheet, and each sheet names at least one font it ships', () => {
    for (const b of built) {
      const page = readFileSync(join(b.site, 'portal.html'), 'utf8')
      for (const s of ['page.css', 'portal.css', 'wall.css']) expect(page, `${b.starter} ${s}`).toMatch(new RegExp(`href="assets/${s.replace('.', '\\.')}\\?v=[0-9a-f]{10}"`))
      expect(readFileSync(join(b.site, 'assets', 'page.css'), 'utf8'), b.starter).toMatch(/url\("[a-z0-9-]+\.woff2"\)/)
    }
  })
  it('a sheet is named by the version of the bytes written', async () => {
    const { createHash } = await import('node:crypto')
    for (const b of built) {
      const page = readFileSync(join(b.site, 'portal.html'), 'utf8')
      for (const s of ['page.css', 'portal.css', 'wall.css']) {
        const v = createHash('sha256').update(readFileSync(join(b.site, 'assets', s))).digest('hex').slice(0, 10)
        expect(page, `${b.starter} ${s}`).toContain(`assets/${s}?v=${v}"`)
      }
    }
  })
  it('names the address it is published at nowhere a page asks a file of', () => {
    for (const b of built) expect(readFileSync(join(b.site, 'portal.html'), 'utf8'), b.starter).not.toContain(`${UNDER}/assets`)
  })
})
