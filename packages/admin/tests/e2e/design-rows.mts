// Three rows of the design pass, as they are DRAWN (0.4.1; ELEMENTS.md rows 1, 3 and 24, cleared by p7D, 17 Dec 2026). For
// each of the six looks, at 320, 390 and 1280 wide:
//   row 1: a heavy title set tight keeps its word spaces: the page's title and each board's heading have a word space
//          above none, and tracking no tighter than -0.028em;
//   row 3: the bar: a long group name shrinks and ends in an ellipsis inside the bar, and the page is never wider than
//          the screen; a board's name in the bar is never cut mid-word (white-space: nowrap), and where more names are
//          to the side the bar's edge fades;
//   row 24: the keyboard ring of a tile is drawn inside the tile's edge, so the scrolling shelf does not cut it.
//   row 10 (pilot 1, rows 10 and 21; 0.4.0's wall.css:283): on every board's own page, a word in a table cell is never
//          broken inside where it could stand whole.
// Invented library, subjects, notes and names.
//   npx tsx tests/e2e/design-rows.mts      (needs a Chrome; exits 1 on any fault, saying which look, width and row)
import { chromium } from 'playwright-core'
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { extname, join } from 'node:path'
import { mkdtempSync } from 'node:fs'
import { LOOK_THEMES } from '@org-os/portals/model'
import { buildPortalSite } from '../../server/portal/site.ts'

const offline = (() => { throw new Error('no fetch') }) as unknown as typeof fetch
const LONG_NAME = 'The Lower Riverbend Seed and Soil Library of the Eastern Floodplain Commons'
function library(theme: string): string {
  const r = mkdtempSync(join(tmpdir(), 'portal-rows-'))
  for (const d of ['data/kb', 'public/api', 'portals', 'private']) mkdirSync(join(r, d), { recursive: true })
  writeFileSync(join(r, 'kms.yaml'), 'portal: { people: private/people.yaml }\npublish: { base_url: "https://lib.example" }\n')
  writeFileSync(join(r, 'private', 'people.yaml'), 'people: []\n')
  const notes = Array.from({ length: 12 }, (_x, i) => ({ id: String(i), title: `Intergenerational seedkeeping and floodplain stewardship, season ${i}`, public_use: 'reviewed-for-explanation', maturity: 'reviewed', ai_assisted: false,
    last_reviewed: `2026-11-${String(28 - i).padStart(2, '0')}T00:00:00.000Z`, domain: ['delta', 'upper-valley', 'estuary', 'terraces'][i % 4] }))
  writeFileSync(join(r, 'data', 'kb', 'encyclopedia-entry.yaml'), JSON.stringify({ entries: Object.fromEntries(notes.map(n => [`n${n.id}`, n])) }))
  writeFileSync(join(r, 'public', 'api', 'encyclopedia-entry.json'), JSON.stringify({ items: notes }))
  const lists = ['What it runs on', 'How the seed exchange works', 'Where the terraces are kept', 'Who looks after the floodplain', 'What the library lends']
    .map(h => `  - { kind: list, heading: "${h}", source: { list: [{ title: A first line }, { title: A second line }] } }`).join('\n')
  writeFileSync(join(r, 'portals', 'x.yaml'), `portal: 2\nstarter: library\ntheme: ${theme}\ncopy: { title: "${LONG_NAME}", headline: What it runs on. }\nshelves: ${JSON.stringify([{ name: 'Soil', notes: ['Soil after the flood', 'Seed kept dry', 'Terraces in spring', 'The lower meadow', 'Rain on clay'].map((title, i) => ({ title, library: 'Example Library', how: 'site', read: `2026-11-2${i}`, href: `https://library.example.org/n${i}`, caveat: 'Read from a page it published; not checked.' })) }, { name: 'Water', notes: ['Floodplain stewardship agreements of the terraced lower valleys', 'Seedkeeping cooperatives and their intergenerational exchanges', 'Groundwater recharge measurements, interpreted collaboratively'].map((title, i) => ({ title, library: 'Lower Valley Seedkeepers Cooperative Library', how: 'site', read: `2026-10-1${i}`, href: `https://seedkeepers.example.org/w${i}` })) }])}\nboards:\n  - { kind: collections, heading: Its subjects, source: { library: { own: true, subjects: 4, limit: 3 } } }\n  - { kind: collections, heading: Read from others, source: { shelves: true }, variant: tiles }\n${lists}\n`)
  return r
}
const TYPES: Record<string, string> = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.woff2': 'font/woff2', '.json': 'application/json', '.svg': 'image/svg+xml' }
// what runs in the page, as text
const PROBE = `function () {
  var all = [], doc = document.documentElement;
  if (doc.scrollWidth > window.innerWidth + 0.5) all.push('row 3: the page is ' + (doc.scrollWidth - window.innerWidth) + ' px wider than the screen');
  var name = document.querySelector('.portal-top .portal-name'), top = document.querySelector('.portal-top');
  if (!name) all.push('row 3: no group name in the bar');
  else {
    var n = getComputedStyle(name), b = top.getBoundingClientRect(), r = name.getBoundingClientRect();
    if (r.right > Math.min(b.right, window.innerWidth) + 0.5) all.push('row 3: the group name runs ' + Math.round(r.right - Math.min(b.right, window.innerWidth)) + ' px past the bar');
    if (name.scrollWidth > name.clientWidth + 1 && n.textOverflow !== 'ellipsis') all.push('row 3: the group name is cut with no ellipsis');
  }
  document.querySelectorAll('.portal-nav .portal-nav-a').forEach(function (a) { if (getComputedStyle(a).whiteSpace !== 'nowrap') all.push('row 3: a board name in the bar can break'); });
  var nav = document.querySelector('.portal-nav');
  if (window.innerWidth >= 1000 && !(nav && nav.scrollWidth > nav.clientWidth + 1)) all.push('row 3: no board names to the side at this width, so the fade is not tested');
  if (nav && getComputedStyle(nav).display !== 'none' && nav.scrollWidth > nav.clientWidth + 1) {
    var m = getComputedStyle(nav).maskImage || getComputedStyle(nav).webkitMaskImage || 'none';
    if (m === 'none') all.push('row 3: more board names to the side, and the bar\\'s edge does not fade');
  }
  var heads = [document.querySelector('.portal-h1')].concat(Array.prototype.slice.call(document.querySelectorAll('.wall-board-h .portal-sec-t')));
  if (!heads[0]) all.push('row 1: no title found to check');
  if (heads.length < 3) all.push('row 1: ' + (heads.length - 1) + ' board headings found to check, where the page has seven');
  heads.forEach(function (h, i) {
    if (!h) return;
    var s = getComputedStyle(h), fs = parseFloat(s.fontSize), ls = s.letterSpacing === 'normal' ? 0 : parseFloat(s.letterSpacing), ws = s.wordSpacing === 'normal' ? 0 : parseFloat(s.wordSpacing);
    var what = i === 0 ? 'the title' : 'heading ' + i;
    if (ls < -0.028 * fs - 0.01) all.push('row 1: ' + what + ' is tracked ' + (ls / fs).toFixed(3) + 'em, tighter than -0.028em');
    if (!(ws > 0)) all.push('row 1: ' + what + ' has no word space added');
  });
  return all;
}`
// pilot 1 rows 10 and 21 (0.4.0's wall.css:283, the board page's table cells): a word is never broken inside where it
// could stand whole; a token longer than 320 px (an address) may still be
const WORDS_WHOLE = `function () {
  var out = [], seen = 0;
  document.querySelectorAll('.wall-table td').forEach(function (el) {
    if (el.getBoundingClientRect().width === 0) return;
    var walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), t;
    while ((t = walk.nextNode())) {
      var re = /\\S{3,}/g, m;
      while ((m = re.exec(t.data))) {
        var r = document.createRange(); r.setStart(t, m.index); r.setEnd(t, m.index + m[0].length);
        var lines = {}; Array.prototype.forEach.call(r.getClientRects(), function (x) { if (x.width > 0) lines[Math.round(x.top)] = 1; });
        var probe = document.createElement('span'); probe.style.cssText = 'position:absolute;visibility:hidden;white-space:nowrap'; probe.textContent = m[0];
        (t.parentElement || el).appendChild(probe); var w = probe.getBoundingClientRect().width; probe.remove();
        seen++;
        if (Object.keys(lines).length > 1 && w <= 320) out.push('row 10: a word of ' + m[0].length + ' letters broken inside a cell ' + Math.round(el.getBoundingClientRect().width) + ' px wide (it needs ' + Math.round(w) + ')');
      }
    }
  });
  if (seen === 0) out.push('row 10: no table cell found to check');
  return out;
}`
const RING = `function () {
  var open = document.activeElement, tile = open && open.closest('.wall-tile'), shelf = tile && tile.closest('.wall-tiles');
  if (!tile || !shelf) return ['row 24: no tile on a shelf has the keyboard'];
  var drawn = [tile, tile.querySelector('.wall-face')].filter(function (e) { if (!e) return false; var c = getComputedStyle(e); return c.outlineStyle !== 'none' && parseFloat(c.outlineWidth) > 0; });
  if (drawn.length === 0) return ['row 24: no ring on the tile'];
  var out = [], s = shelf.getBoundingClientRect();
  drawn.forEach(function (e) {
    var c = getComputedStyle(e), r = e.getBoundingClientRect(), d = parseFloat(c.outlineOffset) + parseFloat(c.outlineWidth);
    var ring = { top: r.top - d, left: r.left - d, right: r.right + d, bottom: r.bottom + d };
    if (ring.top < s.top - 0.5 || ring.left < s.left - 0.5 || ring.bottom > s.bottom + 0.5) out.push('row 24: the ring is drawn ' + Math.round(Math.max(s.top - ring.top, s.left - ring.left, ring.bottom - s.bottom)) + ' px outside the shelf, which cuts it');
  });
  return out;
}`
const faults: string[] = []
const browser = await chromium.launch({ channel: 'chrome', headless: true })
for (const theme of LOOK_THEMES) {
  const repo = library(theme)
  const app = mkdtempSync(join(tmpdir(), 'portal-rows-a-')), out = join(mkdtempSync(join(tmpdir(), 'portal-rows-o-')), 'o')
  mkdirSync(join(app, 'assets')); writeFileSync(join(app, 'assets', 'i.css'), 'x{}'); writeFileSync(join(app, 'index.html'), '<!doctype html><html lang="en"><head><title>x</title></head><body><div id="root"></div></body></html>')
  await buildPortalSite({ repo, name: 'x', audience: 'public', appDist: app, out, fetch: offline, static: true, leaveOff: { dids: [], sites: [] } } as never)
  const site = join(out, 'site')
  for (const width of (process.env.DESIGN_WIDTHS ? process.env.DESIGN_WIDTHS.split(",").map(Number) : [320, 390, 1280])) {
    const ctx = await browser.newContext({ viewport: { width, height: 900 }, deviceScaleFactor: 1, reducedMotion: 'reduce' })
    const p = await ctx.newPage()
    await p.route('**/*', r => { const u = new URL(r.request().url()), f = join(site, decodeURIComponent(u.pathname)); if (u.host !== 'portal.test' || !existsSync(f)) return r.fulfill({ status: 404, body: '' }); return r.fulfill({ status: 200, body: readFileSync(f), contentType: TYPES[extname(f)] ?? 'application/octet-stream' }) })
    await p.goto('http://portal.test/portal.html', { waitUntil: 'networkidle' })
    await p.evaluate(() => document.fonts.ready)
    const seen = await p.evaluate(`(${PROBE})()`) as string[]
    if (await p.locator('.wall-tiles:not(.wall-tiles-grid) .wall-tile > .wall-open').count() < 2) seen.push('row 24: fewer than two tiles on a scrolling shelf drawn')
    else {
      for (let k = 0; k < 400; k++) { await p.keyboard.press('Tab'); if (await p.evaluate(() => !!document.activeElement?.matches('.wall-tiles:not(.wall-tiles-grid) .wall-tile > .wall-open'))) break }
      seen.push(...await p.evaluate(`(${RING})()`) as string[])
    }
    // the check can fail: each rule broken in the page, the check must say so (swarm H1, ruled 17 Dec 2026)
    const control = async (css: string, row: string, run: () => Promise<string[]>) => {
      const tag = await p.addStyleTag({ content: css })
      const got = await run()
      await tag.evaluate(e => (e as Element).remove())
      if (!got.some(x => x.startsWith(row))) faults.push(`${theme} ${width}: the check did not see ${row} broken (control)`)
    }
    await control('[data-wall] .portal-h1, [data-wall] .wall-board-h .portal-sec-t { letter-spacing: -.05em !important; word-spacing: normal !important; }', 'row 1', () => p.evaluate(`(${PROBE})()`) as Promise<string[]>)
    if (width < 1000) await control('[data-wall] .portal-name { overflow: visible !important; text-overflow: clip !important; } [data-wall] .portal-mark { max-inline-size: none !important; flex: none !important; }', 'row 3', () => p.evaluate(`(${PROBE})()`) as Promise<string[]>)
    if (width >= 1000) await control('[data-wall] .portal-nav { mask-image: none !important; -webkit-mask-image: none !important; }', 'row 3: more board names', () => p.evaluate(`(${PROBE})()`) as Promise<string[]>)
    if (seen.every(x => !x.startsWith('row 24: fewer'))) await control('[data-wall] .wall-tile:has(> .wall-open:focus-visible) { outline: none !important; } [data-wall] .wall-tile:has(> .wall-open:focus-visible) .wall-face { outline: 2px solid red !important; outline-offset: 2px !important; }', 'row 24', () => p.evaluate(`(${RING})()`) as Promise<string[]>)
    // row 10 cannot pass unseen: a look with no board page, or none holding a table, is a fault, not a pass (swarm J1 3)
    const pages = readdirSync(site).filter(f => /^board-\d+(-\d+)?\.html$/.test(f))
    if (pages.length === 0) seen.push('row 10: no board page found to check')
    let tabled = 0
    for (const f of pages) {
      await p.goto(`http://portal.test/${f}`, { waitUntil: 'networkidle' }); await p.evaluate(() => document.fonts.ready)
      const words = await p.evaluate(`(${WORDS_WHOLE})()`) as string[]
      if (!words.some(x => x.includes('no table cell'))) { tabled++; seen.push(...words.map(x => `${f}: ${x}`)); await control('[data-wall] .wall-table { table-layout: fixed !important; min-inline-size: 0 !important; inline-size: 300px !important; } [data-wall] .wall-table td { overflow-wrap: anywhere !important; }', 'row 10', () => p.evaluate(`(${WORDS_WHOLE})()`) as Promise<string[]>) }
    }
    if (pages.length > 0 && tabled === 0) seen.push('row 10: no board page holds a table to check')
    for (const s of seen) faults.push(`${theme} ${width}: ${s}`)
    console.log(`${theme} ${width}px: ${seen.length === 0 ? 'rows 1, 3, 10 and 24 hold' : `${seen.length} faults`}`)
    await ctx.close()
  }
}
await browser.close()
if (faults.length) { console.error(faults.join('\n')); process.exit(1) }
console.log('design rows 1, 3, 10 and 24: word spaces kept, the bar fits and fades, table words whole, the tile ring inside its edge, in every look at 320, 390 and 1280')
