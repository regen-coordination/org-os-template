// The rendered comparison (P2, portals 0.1.0): two builds of the same pages, drawn at 1280 and 390 wide, light and
// dark, and the pixels that differ counted. A page's globe canvas is hidden in both, since it turns. Not a test: it
// needs a Chrome on the machine and playwright-core, which nothing here installs.
//   node packages/portals/scripts/render-compare.mjs <before site> <after site> <folder for differing pairs> <page.html>...
// Exits 0 when every page is the same to the pixel; writes each differing pair as <page>-<width>-<scheme>-a/b.png.
import { chromium } from 'playwright-core'
import { readFileSync, existsSync, writeFileSync } from 'node:fs'
import { join, extname } from 'node:path'
const [a, b, outDir, ...pages] = process.argv.slice(2)
const TYPES = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.woff2': 'font/woff2', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp' }
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const shot = async (root, page, width, scheme) => {
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: scheme, deviceScaleFactor: 1, reducedMotion: 'reduce' })
  const p = await ctx.newPage()
  await p.route('**/*', r => { const u = new URL(r.request().url()); const f = join(root, decodeURIComponent(u.pathname)); if (u.host !== 'portal.test' || !existsSync(f)) return r.fulfill({ status: 404, body: '' }); return r.fulfill({ status: 200, contentType: TYPES[extname(f)] ?? 'application/octet-stream', body: readFileSync(f) }) })
  await p.goto(`http://portal.test/${page}`, { waitUntil: 'networkidle' })
  await p.evaluate(() => document.fonts.ready)
  await p.addStyleTag({ content: 'canvas { visibility: hidden !important; }' })
  const png = await p.screenshot({ fullPage: true })
  await ctx.close()
  return png
}
const cmp = await browser.newPage()
let worst = 0
for (const page of pages) for (const width of [1280, 390]) for (const scheme of ['light', 'dark']) {
  const x = await shot(a, page, width, scheme), y = await shot(b, page, width, scheme)
  const r = await cmp.evaluate(async ([x, y]) => {
    const load = s => new Promise(res => { const i = new Image(); i.onload = () => res(i); i.src = 'data:image/png;base64,' + s })
    const [i, j] = await Promise.all([load(x), load(y)])
    if (i.width !== j.width || i.height !== j.height) return { size: `${i.width}x${i.height} vs ${j.width}x${j.height}`, diff: -1 }
    const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d')
    g.drawImage(i, 0, 0); const d1 = g.getImageData(0, 0, c.width, c.height).data
    g.clearRect(0, 0, c.width, c.height); g.drawImage(j, 0, 0); const d2 = g.getImageData(0, 0, c.width, c.height).data
    let n = 0; for (let k = 0; k < d1.length; k += 4) if (d1[k] !== d2[k] || d1[k + 1] !== d2[k + 1] || d1[k + 2] !== d2[k + 2]) n++
    return { size: `${i.width}x${i.height}`, diff: n }
  }, [x.toString('base64'), y.toString('base64')])
  const tag = `${page.replace('.html', '')}-${width}-${scheme}`
  if (r.diff !== 0) { writeFileSync(join(outDir, `${tag}-a.png`), x); writeFileSync(join(outDir, `${tag}-b.png`), y) }
  console.log(tag, r.size, r.diff === 0 ? 'identical' : r.diff < 0 ? 'SIZE DIFFERS' : `${r.diff} pixels differ`)
  worst = Math.max(worst, r.diff === -1 ? Infinity : r.diff)
}
await browser.close()
process.exit(worst === 0 ? 0 : 1)
