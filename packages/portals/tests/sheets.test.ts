// packages/portals/tests/sheets.test.ts — the page's own sheets (P2, portals 0.1.0): page.css, portal.css and wall.css hold
// every design token they read, the fonts they name are here with their licences, and the frame links them in order.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { pageFontNames, pageShell, SHEETS } from '../src/site.ts'

const here = fileURLToPath(new URL('../', import.meta.url))
const read = (rel: string) => readFileSync(join(here, rel), 'utf8')
const sheets = ['assets/page.css', 'assets/portal.css', 'assets/wall.css'].map(read)
const uncommented = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, '')

/** A rule of the Hub's rc skin: never on a page of the six looks, where the html says data-skin="plain". */
const rcOnly = (css: string) => uncommented(css).replace(/\[data-skin="rc"\][^{]*\{[^}]*\}/g, '')

test('every token the three sheets read is defined by one of them, or set on the element by the page itself', () => {
  const all = sheets.map(rcOnly).join('\n')
  const defined = new Set([...all.matchAll(/(--[\w-]+)\s*:/g)].map(m => m[1]!))
  // set inline by the page's components (style={{ '--g': … }}), so no sheet defines them
  const inline = new Set<string>()
  const walk = (dir: string) => { for (const f of readdirSync(dir, { withFileTypes: true })) { const p = join(dir, f.name); if (f.isDirectory()) walk(p); else if (/\.tsx?$/.test(f.name)) for (const m of readFileSync(p, 'utf8').matchAll(/'(--[\w-]+)':/g)) inline.add(m[1]!) } }
  walk(join(here, 'src'))
  const read = [...all.matchAll(/var\(\s*(--[\w-]+)\s*\)/g)].map(m => m[1]!)
  assert.deepEqual([...new Set(read.filter(t => !defined.has(t) && !inline.has(t)))], [])
})

test('the frame links the page\'s own sheet first, then the portal\'s, each by the hash of what it holds', () => {
  assert.deepEqual([...SHEETS], ['page.css', 'portal.css'])
  // 0.3.2: from the page's own folder, so a page is drawn at a domain's root and below one alike
  const links = [...pageShell().matchAll(/<link rel="stylesheet" href="assets\/([a-z.]+)\?v=([0-9a-f]{10})" \/>/g)].map(m => m[1])
  assert.deepEqual(links, ['page.css', 'portal.css'])
  assert.ok(!/<script\b/.test(pageShell()), 'the frame carries no script')
})

test('each font the page\'s sheet names is here, byte for byte the Hub\'s own copy, with its family\'s licence beside it', () => {
  const names = pageFontNames()
  assert.deepEqual(names.slice().sort(), ['fraunces-latin-ext-italic.woff2', 'fraunces-latin-ext-normal.woff2', 'fraunces-latin-italic.woff2', 'fraunces-latin-normal.woff2', 'geist-mono-latin-ext.woff2', 'geist-mono-latin.woff2'])
  const hub = join(here, '..', 'admin', 'app', 'src', 'design', 'fonts')
  for (const n of names) assert.ok(readFileSync(join(here, 'assets', 'fonts', n)).equals(readFileSync(join(hub, n))), n)
  for (const l of ['OFL-Fraunces.txt', 'OFL-Geist.txt']) assert.ok(existsSync(join(here, 'assets', 'fonts', l)), l)
})
