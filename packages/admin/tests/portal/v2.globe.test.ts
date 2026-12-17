import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import vm from 'node:vm'
import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { WallPage } from '@org-os/portals/page/WallPage'
import { GLOBE_SCRIPT } from '@org-os/portals/globe'
import { dryRunWall } from '../../server/portal/v2/publishWall.ts'
import { parseWallConfig } from '@org-os/portals/shape'
import { openIndex } from '@org-os/portals/sources/index'
import { buildWall } from '../../server/portal/v2/wall.ts'
import { mkdtempSync } from './made.ts'

const did = (c: string) => `did:plc:${c.repeat(24)}`
function reads(opts: { points?: boolean } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'portal-globe-')), files: Record<string, string> = {}
  const put = (rel: string, body: object) => { const t = JSON.stringify(body); mkdirSync(join(dir, rel, '..'), { recursive: true }); writeFileSync(join(dir, rel), t); files[rel] = createHash('sha256').update(t).digest('hex') }
  const at = opts.points === false ? {} : { lat: 10.1, lon: 20.6 }
  put('certified/groups.json', { groups: [
    { did: did('a'), name: 'Seed "Library" <x>', types: ['nonprofit'], place: { name: 'Exampletown, Kenya', ...at }, short: { link: `https://certified.app/${did('a')}` } },
    { did: did('b'), name: 'River Group', types: [], place: { name: 'Ciudad Ejemplo, Venezuela' }, short: { link: `https://certified.app/${did('b')}` } },
  ] })
  writeFileSync(join(dir, 'snapshot.json'), JSON.stringify({ readAt: new Date().toISOString(), accounts: [], files }))
  return openIndex(dir, { leaveOff: { dids: [], sites: [] } })
}
const FILE = (more = '') => `portal: 2\nstarter: network\ntheme: plain\ncopy: { title: T, headline: H. }\nboards:\n  - kind: globe\n    source: { certified: { show: groups, limit: 300 } }\n${more}`
const LINKS = '  - kind: links\n    source: { list: [{ title: One, href: "https://example.org/1" }] }\n'
const build = (text: string, index = reads()) => buildWall(mkdtempSync(join(tmpdir(), 'portal-g-')), parseWallConfig(text, 'x'), { fetch: (() => { throw new Error('no fetch') }) as unknown as typeof fetch, index })
const page = async (text: string, index = reads()) => renderToString(createElement(WallPage, { model: await build(text, index) }))
const pane = (h: string, v: string) => { const at = h.indexOf(`data-variant="${v}"`), next = h.indexOf('data-variant="', at + 1), end = h.indexOf('</details>', at); return at < 0 ? '' : h.slice(at, next > 0 && next < end ? next : end) }

describe('the globe board', () => {
  it('opens on the globe, and has the flat map, cards and rows', async () => {
    const m = await build(FILE())
    expect(m.boards[0]!.variant).toBe('globe')
    const h = await page(FILE())
    for (const v of ['globe', 'flat', 'cards', 'rows']) expect(h, v).toContain(`data-variant="${v}"`)
  })
  it('with scripts off the globe pane is the flat map, each point a link with its name', async () => {
    const h = await page(FILE())
    for (const v of ['globe', 'flat']) {
      const p = pane(h, v)
      expect(p, v).toContain('<svg')
      expect(p, v).toContain(`href="https://certified.app/${did('a')}"`)
      expect(p, v).toContain('Seed &quot;Library&quot; &lt;x&gt;')
      expect(p, v).toContain('data-lat="10.1"')
      expect(p, v).not.toContain('River Group') // no point: not placed by guess
    }
    expect(pane(h, 'rows')).toContain('River Group')
    expect(pane(h, 'globe')).toContain('1 of 2 have a point')
  })
  it('no group has a point: the map says so and no script is loaded', async () => {
    const h = await page(FILE(), reads({ points: false }))
    expect(h).toContain('0 of 2 have a point')
    expect(h).not.toMatch(/<script/i)
  })
  it('loads one script, from its own site; a wall without a globe loads none', async () => {
    const h = await page(FILE(LINKS))
    expect(h.match(/<script/gi)).toHaveLength(1)
    expect(h).toMatch(/<script src="assets\/wall-globe\.js" defer=""><\/script>/)
    expect(await page(`portal: 2\nstarter: network\ntheme: plain\ncopy: { title: T, headline: H. }\nboards:\n${LINKS}`)).not.toMatch(/<script/i)
  })
  it('reads groups, not updates, and no other source', () => {
    expect(() => parseWallConfig(FILE().replace('show: groups', 'show: updates'), 'x')).toThrow('globe reads certified groups')
    expect(() => parseWallConfig(FILE().replace('limit: 300', 'limit: 501'), 'x')).toThrow('from 1 to 500')
  })
})

describe('the globe script', () => {
  const src = readFileSync(GLOBE_SCRIPT, 'utf8')
  it('fetches nothing, holds no address and writes no markup', () => {
    for (const w of ['fetch', 'XMLHttpRequest', 'import(', 'import ', 'http', 'WebSocket', 'EventSource', 'sendBeacon', 'eval', 'Function(', 'innerHTML', 'insertAdjacentHTML', 'document.write', 'localStorage', 'sessionStorage', 'cookie']) expect(src, w).not.toContain(w)
  })
  it('asks for reduced motion before it turns anything', () => { expect(src).toContain('prefers-reduced-motion') })
  it('is valid on its own and does nothing on a page without a globe', () => {
    const asked: string[] = []
    const doc = { querySelectorAll: (s: string) => { asked.push(s); return [] }, readyState: 'complete', addEventListener() {} }
    vm.runInNewContext(src, { document: doc, window: {}, matchMedia: () => ({ matches: false, addEventListener() {} }) })
    expect(asked).toContain('.wall-globe')
  })
})

describe('publishing a globe', () => {
  it('the dry run lists the script and the page loads nothing else', async () => {
    const repo = mkdtempSync(join(tmpdir(), 'portal-gp-')), appDist = mkdtempSync(join(tmpdir(), 'portal-gd-'))
    // 0.4.0 (p7D, 16 Dec 2026): a build that leaves the Hub needs a people file; an empty one is a list
    writeFileSync(join(repo, 'kms.yaml'), 'portal: { people: people.yaml }\n'); writeFileSync(join(repo, 'people.yaml'), 'people: []\n')
    mkdirSync(join(repo, 'portals')); writeFileSync(join(repo, 'portals', 'net.yaml'), `${FILE(LINKS)}leave_off: "https://example.org/leave"\n`)
    mkdirSync(join(appDist, 'assets')); writeFileSync(join(appDist, 'assets', 'index-abc.js'), 'x'); writeFileSync(join(appDist, 'assets', 'index.css'), '')
    writeFileSync(join(appDist, 'index.html'), '<!doctype html><html lang="en"><head><title>org-os admin</title><script type="module" src="/assets/index-abc.js"></script><link rel="stylesheet" href="/assets/index.css"></head><body><div id="root"></div></body></html>')
    const out = join(mkdtempSync(join(tmpdir(), 'portal-go-')), 'o')
    const m = await dryRunWall({ repo, name: 'net', appDist, out, fetch: (() => { throw new Error('no fetch') }) as unknown as typeof fetch, index: reads() })
    const paths = m.files.map(f => f.path)
    expect(paths).toContain('assets/wall-globe.js')
    expect(paths).not.toContain('assets/index-abc.js')
    const f = join(out, 'dry', 'pages', 'assets', 'wall-globe.js')
    expect(existsSync(f)).toBe(true)
    expect(readFileSync(f, 'utf8')).toBe(readFileSync(GLOBE_SCRIPT, 'utf8'))
  })
  it('a wall with no globe leaves without the script', async () => {
    const repo = mkdtempSync(join(tmpdir(), 'portal-gq-')), appDist = mkdtempSync(join(tmpdir(), 'portal-ge-'))
    mkdirSync(join(repo, 'portals')); writeFileSync(join(repo, 'portals', 'net.yaml'), `portal: 2\nstarter: network\ntheme: plain\ncopy: { title: T, headline: H. }\nboards:\n${LINKS}`)
    writeFileSync(join(appDist, 'index.html'), '<!doctype html><html lang="en"><head><title>x</title></head><body><div id="root"></div></body></html>')
    const m = await dryRunWall({ repo, name: 'net', appDist, out: join(mkdtempSync(join(tmpdir(), 'portal-gr-')), 'o'), fetch: (() => { throw new Error('no fetch') }) as unknown as typeof fetch })
    expect(m.files.map(f => f.path).some(p => p.endsWith('.js'))).toBe(false)
  })
})
