// A subject's tile as it is DRAWN (0.3.1, the Catalunya pilot's 19 and 20; p7D, 16 Dec 2026): the HTML was right and the
// page was wrong, so this looks at the page in Chrome. For each of the six looks, at 390 and 1280 wide: every subject's
// tile shows its name (a box with height, inside the tile, its text the largest on the tile), lists at most the board's
// limit of notes, and nothing drawn on it is cut (no child past the tile's edge, nothing scrolled away). Invented
// library, subjects and notes; long titles, and two notes in both subjects that are first in one and not in the other
// (the pilot's 8 notes where the limit was 6).
//   npx tsx tests/e2e/subject-tiles.mts      (needs a Chrome; exits 1 on any fault, saying which look, width and tile)
import { chromium } from 'playwright-core'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { extname, join } from 'node:path'
import { mkdtempSync } from 'node:fs'
import { LOOK_THEMES } from '@org-os/portals/model'
import { buildPortalSite } from '../../server/portal/site.ts'

const LIMIT = 6
const offline = (() => { throw new Error('no fetch') }) as unknown as typeof fetch
const long = ['Assemblea ciutadana pel clima i la transició ecosocial', 'Emergència climàtica declarada pel Parlament', 'Objectius de Desenvolupament Sostenible a escala local', 'Zona de Baixes Emissions metropolitana', 'Aules ambientals de barri', 'Consum responsable i cooperatiu']
function library(): string {
  const r = mkdtempSync(join(tmpdir(), 'portal-tiles-'))
  for (const d of ['data/kb', 'public/api', 'portals', 'private']) mkdirSync(join(r, d), { recursive: true })
  writeFileSync(join(r, 'kms.yaml'), 'portal: { people: private/people.yaml }\npublish: { base_url: "https://lib.example" }\n')
  writeFileSync(join(r, 'private', 'people.yaml'), 'people: []\n')
  const notes = Array.from({ length: 24 }, (_x, i) => ({ id: String(i), title: `${long[i % long.length]} (${i})`, public_use: 'reviewed-for-explanation', maturity: 'reviewed', ai_assisted: false,
    last_reviewed: `2026-11-${String(28 - i).padStart(2, '0')}T00:00:00.000Z`, domain: i < 6 ? 'delta' : i < 8 ? ['valls-del-baix-llobregat-i-el-garraf', 'delta'] : 'valls-del-baix-llobregat-i-el-garraf' }))
  writeFileSync(join(r, 'data', 'kb', 'encyclopedia-entry.yaml'), JSON.stringify({ entries: Object.fromEntries(notes.map(n => [`n${n.id}`, n])) }))
  writeFileSync(join(r, 'public', 'api', 'encyclopedia-entry.json'), JSON.stringify({ items: notes }))
  return r
}
const TYPES: Record<string, string> = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.woff2': 'font/woff2', '.json': 'application/json', '.svg': 'image/svg+xml' }
// what runs in the page, as text: the build's helpers never reach the page
const PROBE = `function (limit) {
  var all = [];
  document.querySelectorAll('.wall-tiles .wall-tile').forEach(function (tile, n) {
    var face = tile.querySelector('.wall-face'), name = face && face.querySelector('.wall-face-t'), t = 'tile ' + (n + 1) + ': ';
    if (!name) { all.push(t + 'no name'); return; }
    var f = face.getBoundingClientRect(), r = name.getBoundingClientRect();
    var size = function (e) { return parseFloat(getComputedStyle(e).fontSize); };
    if (r.height < 4 || r.width < 4) all.push(t + 'its name is drawn ' + Math.round(r.width) + 'x' + Math.round(r.height) + ' px');
    if (r.top < f.top - 0.5 || r.bottom > f.bottom + 0.5 || r.left < f.left - 0.5 || r.right > f.right + 0.5) all.push(t + 'its name is outside its tile');
    var others = Array.prototype.filter.call(face.querySelectorAll('*'), function (e) { return e !== name && !name.contains(e) && e.innerText && e.innerText.trim(); });
    if (others.some(function (e) { return size(e) >= size(name); })) all.push(t + 'its name is not the largest text');
    var past = Array.prototype.find.call(face.querySelectorAll('*'), function (e) { var b = e.getBoundingClientRect(); return b.height > 0 && (b.bottom > f.bottom + 0.5 || b.right > f.right + 0.5); });
    if (past) all.push(t + past.tagName.toLowerCase() + '.' + (past.className || '') + " runs past the tile edge");
    if (face.scrollHeight > face.clientHeight + 1) all.push(t + (face.scrollHeight - face.clientHeight) + ' px of it cut');
    var listed = face.querySelectorAll('ul li').length;
    if (listed > limit) all.push(t + listed + ' notes listed where the limit is ' + limit);
  });
  return all;
}`
const faults: string[] = []
const browser = await chromium.launch({ channel: 'chrome', headless: true })
for (const theme of LOOK_THEMES) {
  const repo = library()
  writeFileSync(join(repo, 'portals', 'x.yaml'), `portal: 2\nstarter: library\ntheme: ${theme}\ncopy: { title: Riverbend Library, headline: H. }\nboards:\n  - { kind: collections, heading: Its subjects, source: { library: { own: true, subjects: 4, limit: ${LIMIT} } } }\n`)
  const app = mkdtempSync(join(tmpdir(), 'portal-tiles-a-')), out = join(mkdtempSync(join(tmpdir(), 'portal-tiles-o-')), 'o')
  mkdirSync(join(app, 'assets')); writeFileSync(join(app, 'assets', 'i.css'), 'x{}'); writeFileSync(join(app, 'index.html'), '<!doctype html><html lang="en"><head><title>x</title></head><body><div id="root"></div></body></html>')
  await buildPortalSite({ repo, name: 'x', audience: 'public', appDist: app, out, fetch: offline, static: true } as never)
  const site = join(out, 'site')
  for (const width of [390, 1280]) {
    const ctx = await browser.newContext({ viewport: { width, height: 900 }, deviceScaleFactor: 1, reducedMotion: 'reduce' })
    const p = await ctx.newPage()
    await p.route('**/*', r => { const u = new URL(r.request().url()), f = join(site, decodeURIComponent(u.pathname)); if (u.host !== 'portal.test' || !existsSync(f)) return r.fulfill({ status: 404, body: '' }); return r.fulfill({ status: 200, body: readFileSync(f), contentType: TYPES[extname(f)] ?? 'application/octet-stream' }) })
    await p.goto('http://portal.test/portal.html', { waitUntil: 'networkidle' })
    await p.evaluate(() => document.fonts.ready)
    const seen = await p.evaluate(`(${PROBE})(${LIMIT})`) as string[]
    const tiles = await p.locator('.wall-tiles .wall-tile').count()
    if (tiles < 2) faults.push(`${theme} ${width}: ${tiles} subject tiles drawn, where 2 were built`)
    for (const s of seen) faults.push(`${theme} ${width}: ${s}`)
    console.log(`${theme} ${width}px: ${tiles} tiles, ${seen.length === 0 ? 'every name drawn, nothing cut' : `${seen.length} faults`}`)
    await ctx.close()
  }
}
await browser.close()
if (faults.length) { console.error(faults.join('\n')); process.exit(1) }
console.log('subject tiles: every name drawn first and largest, at most the limit, nothing cut, in every look at 390 and 1280')
