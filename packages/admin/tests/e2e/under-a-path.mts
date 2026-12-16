// A page hosted below a domain's root, as it is DRAWN (0.3.2; p7D's brief, 16 Dec 2026; tried on released 0.3.0 by w5:p89:
// three sheets 404 under /commons/, the page unstyled). Each of the six starters, built as `new` prints it with an
// address that has a path, served at /commons/ and at a root: every file the page asks of its own site answers 200,
// and the page is drawn in its look (the body's font is one the page loaded). Invented pages, nothing beyond this machine.
//   npx tsx tests/e2e/under-a-path.mts      (needs a Chrome; exits 1 on any fault, saying which starter, where and what)
import { chromium } from 'playwright-core'
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs'
import { extname, join } from 'node:path'
import { buildStarters } from '../portal/starters-built.ts'

const TYPES: Record<string, string> = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.woff2': 'font/woff2', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.txt': 'text/plain' }
// what runs in the page, as text: the build's helpers never reach the page
const PROBE = `(async function () {
  await document.fonts.ready;
  var loaded = []; document.fonts.forEach(function (f) { if (f.status === 'loaded') loaded.push(f.family.replace(/["']/g, '')); });
  var body = getComputedStyle(document.body).fontFamily.split(',')[0].trim().replace(/["']/g, '');
  var sheets = Array.prototype.filter.call(document.styleSheets, function (s) { try { return s.cssRules.length > 0; } catch (e) { return false; } }).length;
  return { loaded: loaded, body: body, sheets: sheets };
})()`
const faults: string[] = []
const made: string[] = []
const built = await buildStarters(prefix => { const d = mkdtempSync(prefix); made.push(d); return d })
const browser = await chromium.launch({ channel: 'chrome', headless: true })
for (const b of built) {
  for (const base of ['/commons/', '/']) {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } })
    const p = await ctx.newPage(), asked: string[] = []
    await p.route('**/*', r => {
      const u = new URL(r.request().url())
      if (u.host !== 'riverbend.test') return r.abort()
      const path = decodeURIComponent(u.pathname), rel = path.startsWith(base) ? path.slice(base.length) || 'portal.html' : null
      const f = rel === null ? null : join(b.site, rel)
      const ok = f !== null && existsSync(f) && statSync(f).isFile()
      asked.push(`${ok ? 200 : 404} ${path}`)
      return ok ? r.fulfill({ status: 200, body: readFileSync(f!), contentType: TYPES[extname(f!)] ?? 'application/octet-stream' }) : r.fulfill({ status: 404, body: '' })
    })
    await p.goto(`http://riverbend.test${base}portal.html`, { waitUntil: 'networkidle' })
    const seen = await p.evaluate(PROBE) as { loaded: string[]; body: string; sheets: number }
    const bad = asked.filter(a => !a.startsWith('200 '))
    for (const a of bad) faults.push(`${b.starter} at ${base}: ${a}`)
    if (seen.sheets < 3) faults.push(`${b.starter} at ${base}: ${seen.sheets} sheets applied, where the page names 3`)
    if (!seen.loaded.includes(seen.body)) faults.push(`${b.starter} at ${base}: the body is drawn in ${seen.body}, which the page did not load (loaded: ${seen.loaded.join(', ') || 'none'})`)
    console.log(`${b.starter} at ${base}: ${asked.length} asked, ${bad.length} not answered; ${seen.sheets} sheets; drawn in ${seen.body}`)
    await ctx.close()
  }
}
await browser.close()
for (const d of made) rmSync(d, { recursive: true })
if (faults.length) { console.error(faults.join('\n')); process.exit(1) }
console.log('every starter, at /commons/ and at a root: every file it asks answered, its sheets applied, drawn in the font it loaded')
