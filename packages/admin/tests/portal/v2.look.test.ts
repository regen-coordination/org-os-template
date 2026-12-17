import { sheetAsWritten } from '@org-os/portals/site'
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { WallPage } from '@org-os/portals/page/WallPage'
import { buildPortalSite } from '../../server/portal/site.ts'
import { dryRunWall } from '../../server/portal/v2/publishWall.ts'
import { parseWallConfig, THEMES } from '@org-os/portals/shape'
import { openIndex } from '@org-os/portals/sources/index'
import { buildWall } from '../../server/portal/v2/wall.ts'
import { lookCss, lookFonts, wearLook } from '@org-os/portals/look'
import { mkdtempSync } from './made.ts'

/** Slice L: the form that was chosen (LD-2026-054), in the engine. Every name and place is invented. */
const LOOK = ['linen', 'atlas', 'meadow', 'commons', 'evening', 'refi']
const assets = fileURLToPath(new URL('../../../portals/assets/', import.meta.url))
const A = 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa', B = 'did:plc:bbbbbbbbbbbbbbbbbbbbbbbb', OFF = 'did:plc:cccccccccccccccccccccccc'
function reads() {
  const dir = mkdtempSync(join(tmpdir(), 'portal-look-')), files: Record<string, string> = {}
  const put = (r: string, b: object) => { const t = JSON.stringify(b); mkdirSync(join(dir, r, '..'), { recursive: true }); writeFileSync(join(dir, r), t); files[r] = createHash('sha256').update(t).digest('hex') }
  put('certified/groups.json', { readAt: '2026-11-27T23:57:38.000Z', groups: ([[A, 'Seed Library', 'Kenya'], [B, 'River Group', undefined], [OFF, 'Left Off', 'Peru']] as const).map(([did, name, c]) => ({ did, name, types: ['nonprofit'], place: { name: c, ...(c ? { lat: 1, lon: 2 } : {}) }, short: { link: `https://certified.app/${did}` } })) })
  put('certified/updates.json', { readAt: '2026-11-28T01:10:00.000Z', updates: ([[A, '2026-11-27'], [B, '2026-11-02'], [A, '2026-10-30'], [OFF, '2026-11-28']] as const).map(([did, d], i) => ({ did, short: { date: `${d}T10:00:00Z`, link: `https://certified.app/${did}/activity/${i}` } })) })
  put('records/n.json', { collection: 'xyz.example.kb.resource', records: [{ uri: 'at://1', did: A, value: { title: 'A note', domain: 'soil', public_use: 'ok-with-caveat', createdAt: '2026-11-20T00:00:00Z' } }, { uri: 'at://2', did: A, value: { title: 'Kept back', domain: 'soil', public_use: 'internal', createdAt: '2026-11-20T00:00:00Z' } }] })
  writeFileSync(join(dir, 'snapshot.json'), JSON.stringify({ readAt: new Date().toISOString(), accounts: [{ name: 'Seed Library', did: A }, { name: 'Left Off', did: OFF }], files }))
  return openIndex(dir, { leaveOff: { dids: [OFF], sites: [] } })
}
const BOARDS = '  - kind: record\n    lead: Why it is here.\n    source: { certified: { show: updates } }\n  - kind: links\n    source: { list: [{ title: One, href: "https://example.org/1" }, { title: Two }] }\n'
function undated() { const r = reads(); return Object.assign(r, { at: undefined }) }
const PLAIN = '  - kind: links\n    source: { list: [{ title: One }] }\n'
const file = (o: { theme?: string; copy?: string; top?: string; boards?: string } = {}) => `portal: 2\nstarter: network\ntheme: ${o.theme ?? 'atlas'}\ncopy: { title: T, headline: "What groups know, each in its own place."${o.copy ?? ''} }\n${o.top ?? ''}boards:\n${o.boards ?? BOARDS}`
const offline = (() => { throw new Error('no fetch') }) as unknown as typeof fetch
function instance(people = '[]') { const r = mkdtempSync(join(tmpdir(), 'portal-lw-')); writeFileSync(join(r, 'kms.yaml'), 'portal: { people: people.yaml }\n'); writeFileSync(join(r, 'people.yaml'), `people: ${people}\n`); return r }
const wall = (t: string, people?: string) => buildWall(instance(people), parseWallConfig(t, 'x'), { fetch: offline, index: reads() })
const page = async (t: string) => renderToString(createElement(WallPage, { model: await wall(t) })).replace(/<!-- -->/g, '')
const cells = (h: string) => [...h.matchAll(/<li class="wall-read"[^>]*>([\s\S]*?)<\/li>/g)].map(m => m[1]!.replace(/<[^>]+>/g, '|').replace(/\|+/g, '|'))
function site(t: string) {
  const repo = mkdtempSync(join(tmpdir(), 'portal-ls-')), appDist = mkdtempSync(join(tmpdir(), 'portal-ld-'))
  // 0.4.0 (p7D, 16 Dec 2026): a build that leaves the Hub needs a people file; an empty one is a list
  writeFileSync(join(repo, 'kms.yaml'), 'portal: { people: people.yaml }\n'); writeFileSync(join(repo, 'people.yaml'), 'people: []\n')
  mkdirSync(join(repo, 'portals')); writeFileSync(join(repo, 'portals', 'net.yaml'), t)
  writeFileSync(join(appDist, 'index.html'), '<!doctype html><html lang="en"><head><title>x</title></head><body><div id="root"></div></body></html>')
  return { repo, name: 'net', appDist, out: join(mkdtempSync(join(tmpdir(), 'portal-lo-')), 'o'), fetch: offline, index: reads() }
}

describe('L1: the six themes', () => {
  const css = () => readFileSync(join(assets, 'wall.css'), 'utf8')
  const block = (t: string) => new RegExp(`\\[data-wall="${t}"\\]\\s*\\{([^}]*)\\}`).exec(css())?.[1] ?? ''
  const token = (t: string, n: string) => new RegExp(`--${n}:\\s*(#[0-9a-f]{6})`).exec(block(t))?.[1] ?? ''
  it('are themes a portal file names, beside the ones it had', () => {
    for (const t of LOOK) expect(parseWallConfig(file({ theme: t }), 'x').theme).toBe(t)
    for (const t of ['house', 'bare', 'rc', 'plain', 'instance']) expect(THEMES).toContain(t)
    expect(() => parseWallConfig(file({ theme: 'sunset' }), 'x')).toThrow('must be one of')
  })
  it('each sets the same tokens, with its text, greys and links at 4.5 to 1 on both grounds', () => {
    const lum = (h: string) => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i]!, 0)
    const ratio = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p) as [number, number]; return (x + 0.05) / (y + 0.05) }
    expect(css()).toMatch(/\.wall-av \{[^}]*color-mix\(in srgb, var\(--ink\) 8%, transparent\)/)
    const names = (t: string) => [...block(t).matchAll(/--([a-z0-9-]+):/g)].map(m => m[1]).sort()
    for (const t of LOOK) {
      expect(names(t), t).toEqual(names('atlas')); expect(names(t).length, t).toBeGreaterThan(12)
      for (const g of ['ground', 'panel']) {
        for (const c of ['ink', 'mute', 'faint', 'link']) expect(ratio(token(t, c), token(t, g)), `${t}: ${c} on ${g}`).toBeGreaterThanOrEqual(4.5)
        expect(ratio(token(t, 'a1'), token(t, g)), `${t}: a1 (large text) on ${g}`).toBeGreaterThanOrEqual(3)
        const tint = `#${[1, 3, 5].map(i => Math.round(parseInt(token(t, 'ink').slice(i, i + 2), 16) * 0.08 + parseInt(token(t, g).slice(i, i + 2), 16) * 0.92).toString(16).padStart(2, '0')).join('')}`
        expect(ratio(token(t, 'mute'), tint), `${t}: an initial on its tint over ${g}`).toBeGreaterThanOrEqual(4.5)
      }
    }
  })
  it('every font it names ships with its open licence, and nothing is asked of a font host', () => {
    const s = css(), files = [...s.matchAll(/url\("\/assets\/([^"]+)"\)/g)].map(m => m[1]!)
    expect(files.length).toBeGreaterThan(0)
    for (const f of files) expect(readFileSync(join(assets, 'fonts', f)).subarray(0, 4).toString(), f).toBe('wOF2')
    for (const l of ['OFL-Allo.txt', 'OFL-PlexMono.txt', 'OFL-Fraunces.txt', 'OFL-Geist.txt']) expect(readFileSync(join(assets, 'fonts', l), 'utf8')).toContain('SIL Open Font License')
    expect(s).not.toMatch(/https?:|@import|url\((?!"\/assets\/)/)
    // the fonts folder holds the looks' fonts and the page's own sheet's (page.css, P2), and nothing else; each is a woff2
    const page = [...readFileSync(join(assets, 'page.css'), 'utf8').matchAll(/url\("\/assets\/([^"]+)"\)/g)].map(m => m[1]!)
    expect(page.length).toBeGreaterThan(0)
    for (const f of page) expect(readFileSync(join(assets, 'fonts', f)).subarray(0, 4).toString(), f).toBe('wOF2')
    expect(readdirSync(join(assets, 'fonts')).filter(f => f.endsWith('.woff2')).sort()).toEqual([...new Set([...files, ...page])].sort())
  })
  it('a built page names its theme and loads the one sheet; a page in another theme loads none of it', async () => {
    const o = site(file()); await buildPortalSite({ ...o, audience: 'public' })
    const h = readFileSync(join(o.out, 'site', 'portal.html'), 'utf8')
    expect(h).toMatch(/<html[^>]*data-skin="plain"[^>]*data-wall="atlas"/)
    // 0.3.2: named from the page's folder, its fonts beside it
    expect(h.match(/href="assets\/wall\.css\?v=[0-9a-f]{10}"/g)).toHaveLength(1)
    expect(readFileSync(join(o.out, 'site', 'assets', 'wall.css'), 'utf8')).toBe(sheetAsWritten(css(), f => lookFonts('atlas').includes(f)))
    const p = site(file({ theme: 'plain' })); await buildPortalSite({ ...p, audience: 'public' })
    expect(readFileSync(join(p.out, 'site', 'portal.html'), 'utf8')).not.toMatch(/data-wall|wall\.css/)
    expect(existsSync(join(p.out, 'site', 'assets', 'wall.css'))).toBe(false)
  })
  it('the dry run lists the sheet, and only the fonts the theme draws with', async () => {
    const files = async (t: string) => (await dryRunWall(site(file({ theme: t, top: 'leave_off: "https://example.org/leave"\n' })))).files.map(f => f.path).filter(p => /wall\.css|\.woff2/.test(p))
    const atlas = await files('atlas'), refi = await files('refi')
    expect(atlas).toContain('assets/wall.css'); expect(atlas.some(p => /allo/.test(p))).toBe(true); expect(atlas.some(p => /plex/.test(p))).toBe(false)
    expect(refi.some(p => /plex/.test(p))).toBe(true); expect(refi.some(p => /allo/.test(p))).toBe(false)
  })
})

describe('L2: the opening', () => {
  it('sets the headline\'s accented words apart, and only words the headline has', async () => {
    expect(await page(file({ copy: ', accent: "each in its own place."' }))).toMatch(/<h1[^>]*>What groups know, <em>each in its own place\.<\/em><\/h1>/)
    expect(await page(file())).toMatch(/<h1[^>]*>What groups know, each in its own place\.<\/h1>/)
    expect(() => parseWallConfig(file({ copy: ', accent: "not there"' }), 'x')).toThrow('copy.accent')
  })
  it('counts what the snapshot holds, after the gate and the leave-off list', async () => {
    const h = await page(file({ top: 'opening: reads\n' })), c = cells(h)
    expect(c).toHaveLength(3)
    expect(c[0]).toMatch(/Certified accounts.*\|2\|.*accounts read.*3 updates on their work\. 1 names a country\./)
    expect(c[1]).toMatch(/Libraries.*\|1\|.*note/)
    expect(c[2]).toMatch(/The network index.*\|1\|.*account read/)
    expect(h).not.toContain('Left Off')
  })
  it('or counts the page\'s own boards', async () => {
    expect(cells(await page(file({ top: 'opening: boards\n' })))).toEqual(['|The record|3|on this page|', '|Links|2|on this page|'])
  })
  it('has ways in to its first boards, and a page that asks for neither has no counts', async () => {
    const h = await page(file())
    expect(h).toMatch(/<a class="wall-way[^"]*" href="#board-1">The record<\/a><a class="wall-way[^"]*" href="#board-2">Links<\/a>/)
    expect(h).not.toContain('wall-read')
  })
  it('opening takes one of two words, and reads needs the snapshot', async () => {
    expect(() => parseWallConfig(file({ top: 'opening: all\n' }), 'x')).toThrow('opening')
    await expect(buildWall('/nowhere', parseWallConfig(file({ top: 'opening: reads\n', boards: PLAIN }), 'x'), { fetch: offline })).rejects.toThrow('--index')
  })
})

describe('L2: the frame', () => {
  it('a board says where it was read from, in its head, so it shows while folded (10 Dec 2026)', async () => {
    expect([...(await page(file())).matchAll(/<p class="wall-from"[^>]*>([\s\S]*?)<\/p>/g)].map(m => m[1]!.replace(/<[^>]+>/g, ''))).toEqual(['Read from Certified · 27 Nov 2026', 'Read from this portal’s file'])
  })
  it('the heading, its number and its lead are in what folds; the variants are one control', async () => {
    const h = await page(file()), s = /<summary class="wall-board-h">([\s\S]*?)<\/summary>/.exec(h)![1]!
    for (const t of ['01', 'The record', 'Why it is here.']) expect(s).toContain(t)
    expect(h).toMatch(/<fieldset class="wall-variants"><legend[^>]*>Variant<\/legend>/)
  })
  it('the foot says what was read and what never is, and claims nothing of a source the page does not use', async () => {
    const h = await page(file()), foot = h.slice(h.indexOf('<footer'))
    expect(foot).toMatch(/Read from[\s\S]*Certified[\s\S]*this portal’s file/)
    expect(foot).toMatch(/Left out[\s\S]*Groups that asked to be left off[\s\S]*Accounts Certified marks as tests/)
    expect((await page(file({ boards: PLAIN }))).split('<footer')[1]).not.toContain('Certified')
  })
  it('the top bar\'s links scroll inside it, never the page: a wall of ten boards is wider than a screen (6 Dec 2026)', () => {
    const rule = /\[data-wall\] \.portal-nav \{([^}]*)\}/.exec(readFileSync(join(assets, 'wall.css'), 'utf8'))?.[1] ?? ''
    expect(rule).toContain('overflow-x: auto'); expect(rule).toContain('min-width: 0')
  })
  it('loads no script of its own', async () => { expect(await page(file({ top: 'opening: reads\n' }))).not.toMatch(/<script| on[a-z]+="/) })
})

const pane = (h: string, v: string) => { const at = h.indexOf(`data-variant="${v}"`), next = h.indexOf('data-variant="', at + 1), end = h.indexOf('</details>', at); return at < 0 ? '' : h.slice(at, next > 0 && next < end ? next : end) }
const text = (h: string) => h.replace(/<[^>]+>/g, '|').replace(/\|+/g, '|')
describe('L3: the record, cards and collections', () => {
  it('the record is a stream: initials, who, through what, when, and a link; never a picture', async () => {
    const p = pane(await page(file()), 'stream')
    expect(p.match(/<article class="wall-post">/g)).toHaveLength(3)
    expect(text(p)).toMatch(/\|SL\|.*Seed Library.*via Certified.*posted an update.*27 Nov 2026.*Read it where the group published it/)
    expect(p).not.toMatch(/<img|2026-11-27</)
    expect(p).toContain(`href="https://certified.app/${A}/activity/0"`)
  })
  it('or a ledger by month, newest first, each month with its count', async () => {
    const p = pane(await page(file()), 'ledger')
    expect([...p.matchAll(/<h3 class="wall-month">([\s\S]*?)<\/h3>/g)].map(m => m[1]!.replace(/<[^>]+>/g, ''))).toEqual(['November 2026 · 2', 'October 2026 · 1'])
    expect(p.indexOf('/activity/0')).toBeLessThan(p.indexOf('/activity/1')); expect(p.indexOf('/activity/1')).toBeLessThan(p.indexOf('/activity/2'))
  })
  it('an update with no date is in both, in a place of its own', async () => {
    const m = await wall(file()); delete (m.boards[0]!.items[2] as { date?: string }).date
    const h = renderToString(createElement(WallPage, { model: m })).replace(/<!-- -->/g, '')
    expect(pane(h, 'ledger')).toContain('No date · 1'); expect(pane(h, 'stream').match(/<article/g)).toHaveLength(3)
  })
  it('a card of a group has its initials, its country and its kinds', async () => {
    const p = pane(await page(file({ boards: '  - kind: globe\n    source: { certified: { show: groups, limit: 50 } }\n' })), 'cards')
    expect(text(p)).toMatch(/\|SL\|Seed Library\|Kenya\|nonprofit\|/)
  })
  it('initials are drawn from any name, and are for the eye only', async () => {
    for (const [n, i] of [['Árvore Viva', 'ÁV'], ['one', 'O'], ['  ', '·'], ['🌱 Seeds', 'S'], ['三 木', '三木'], ['A&B "Co"', 'AC']] as const) {
      const { initials } = await import('@org-os/portals/page/WallPage'); expect(initials(n), n).toBe(i)
    }
    expect(pane(await page(file()), 'stream')).toMatch(/<span class="wall-av" aria-hidden="true">SL<\/span>/)
  })
  it('collections are tiles, a grid and rows, over the same notes, an unreviewed one marked in each', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'portal-lc-')); mkdirSync(join(dir, 'libraries'))
    const t = JSON.stringify({ home: 'https://lib.example', notes: [['One', 'reviewed-for-explanation'], ['Two', 'source-linked-unreviewed']].map(([title, publicUse], i) => ({ publicUse, ...(i === 0 ? { review: 'reviewed', maturity: 'reviewed' } : {}), short: { title, link: `https://lib.example/${i}`, group: 'Seeds', date: '2026-11-20' } })) })
    writeFileSync(join(dir, 'libraries', 'seeds.json'), t); writeFileSync(join(dir, 'snapshot.json'), JSON.stringify({ readAt: new Date().toISOString(), accounts: [], files: { 'libraries/seeds.json': createHash('sha256').update(t).digest('hex') } }))
    const r = mkdtempSync(join(tmpdir(), 'portal-lp-')); writeFileSync(join(r, 'kms.yaml'), 'portal: { people: p.yaml }\n'); writeFileSync(join(r, 'p.yaml'), 'people: []\n')
    const h = renderToString(createElement(WallPage, { model: await buildWall(r, parseWallConfig(file({ boards: '  - kind: collections\n    source: { library: { name: seeds } }\n' }), 'x'), { fetch: offline, index: openIndex(dir) }) }))
    for (const v of ['tiles', 'grid', 'rows']) { const p = pane(h, v); for (const x of ['One', 'Two', 'https://lib.example/0', 'https://lib.example/1']) expect(p, `${v} ${x}`).toContain(x); expect(p.match(/unreviewed/g), v).toHaveLength(1) }
  })
})

describe('L4: the globe\'s place', () => {
  const G = '  - kind: globe\n    source: { certified: { show: groups, limit: 50 } }\n'
  it('has the groups to turn to beside it, as links that work without the script', async () => {
    const p = pane(await page(file({ boards: G })), 'globe')
    expect(p).toContain('Turn to')
    expect(p).toMatch(new RegExp(`<a class="wall-turn" href="https://certified\\.app/${A}" data-turn="1,2">`))
    // a group with no point is not turned to, nor on the map: it is named under it, folded (spec 2026-11-29 §11)
    expect(p.split('<details class="wall-noplace">')[0]).not.toContain('River Group')
  })
  it('the script turns to what the list holds, and reads nothing else', () => {
    const s = readFileSync(join(assets, 'wall-globe.js'), 'utf8')
    expect(s).toContain('data-turn')
    for (const w of ['fetch', 'http', 'innerHTML', 'eval', 'localStorage', 'import ']) expect(s, w).not.toContain(w)
  })
})

describe('the form is the six themes\' and nothing else\'s', () => {
  const GLOBE = '  - kind: globe\n    source: { certified: { show: groups, limit: 50 } }\n'
  const FORM = ['wall-ways', 'wall-from', 'wall-foot', 'wall-tools', 'wall-turn', 'wall-post', 'wall-av', 'wall-tile', '"wall-lead"']
  it('a file in another theme draws as it did: no foot, no ways, no source line, its lead and its control where they were', async () => {
    for (const theme of ['plain', 'house', 'bare', 'rc']) {
      const h = await page(file({ theme, boards: BOARDS + GLOBE }))
      for (const c of FORM) expect(h.includes(c), `${theme} ${c}`).toBe(false)
      expect(h).toContain('<p class="portal-lead">Why it is here.</p>'); expect(h).toContain('<legend class="portal-sec-no">Draw as</legend>')
      const m = await wall(file({ theme })); expect(m.foot).toBeUndefined(); expect(m.boards.every(b => b.from === undefined)).toBe(true)
    }
    const h = await page(file({ boards: BOARDS + GLOBE })); for (const c of FORM.filter(c => c !== 'wall-tile')) expect(h.includes(c), c).toBe(true)
  })
  it('a variant a file could name before can still be named, and means the same', async () => {
    for (const [kind, src] of [['record', '{ certified: { show: updates } }'], ['collections', '{ library: { name: seeds } }']]) for (const v of ['rows', 'cards'])
      expect(parseWallConfig(file({ theme: 'plain', boards: `  - kind: ${kind}\n    variant: ${v}\n    source: ${src}\n` }), 'x').boards[0]!.variant).toBe(v)
    const m = await wall(file({ theme: 'plain' })); expect(m.boards[0]!.variant).toBe('rows')
    expect(() => parseWallConfig(file({ theme: 'plain', boards: '  - kind: record\n    variant: stream\n    source: { certified: { show: updates } }\n' }), 'x')).toThrow('variant')
  })
})

describe('the form says nothing that is not so', () => {
  it('the foot claims nothing about places, descriptions or pictures: the points are finer than a country', async () => {
    const h = await page(file({ boards: BOARDS + '  - kind: globe\n    source: { certified: { show: groups } }\n' })), foot = h.slice(h.indexOf('<footer'))
    expect(foot).not.toMatch(/country|place below|description|picture/i)
    expect(foot).toContain('What a group wrote in an update')
  })
  it('"groups that asked to be left off" only where the list was read', async () => {
    const m = await buildWall(instance(), parseWallConfig(file(), 'x'), { fetch: offline, index: Object.assign(reads(), { leftOff: undefined }) })
    expect(m.foot!.leftOut).not.toContain('Groups that asked to be left off')
  })
  it('a count holds only what the page may draw: a note whose title names a person in the people file is not in it', async () => {
    const lib = async (people: string) => (await wall(file({ top: 'opening: reads\n' }), people)).opening!.find(c => c.label === 'Libraries')?.n
    expect(await lib('[]')).toBe(1)
    expect(await lib('[{ handle: a-note, title: A note, full_name: A note, consent_status: unasked, roles: [] }]')).toBeUndefined()
  })
  it('and with no people file nothing is counted: the build is refused', async () => {
    await expect(buildWall(mkdtempSync(join(tmpdir(), 'portal-np-')), parseWallConfig(file({ top: 'opening: reads\n' }), 'x'), { fetch: offline, index: reads() })).rejects.toThrow('people file')
  })
  it('a page that only counts the groups read needs the list of those who asked to be left off, as one that draws them does', async () => {
    const t = (top: string) => file({ top: `opening: reads\n${top}`, boards: PLAIN }), LINE = 'leave_off: "https://example.org/leave"\n'
    const ready = (o: ReturnType<typeof site>) => { writeFileSync(join(o.repo, 'kms.yaml'), 'portal: { people: people.yaml }\n'); writeFileSync(join(o.repo, 'people.yaml'), 'people: []\n'); return o }
    await expect(dryRunWall(ready(site(t(''))))).rejects.toThrow('only with a leave_off')
    await expect(dryRunWall(ready({ ...site(t(LINE)), index: Object.assign(reads(), { leftOff: undefined }) }))).rejects.toThrow('leave-off list')
    expect((await dryRunWall(ready(site(t(LINE))))).files.map(f => f.path)).toContain('index.html')
    expect((await dryRunWall(ready(site(file({ top: 'opening: boards\n', boards: PLAIN }))))).files.map(f => f.path)).toContain('index.html')
  })
  it('and its foot says the reading it counted', async () => {
    const h = await page(file({ top: 'opening: reads\n', boards: PLAIN })), foot = h.slice(h.indexOf('<footer'))
    expect(foot).toMatch(/Read from[\s\S]*this portal’s file[\s\S]*the network’s reading, /); expect(foot).toContain('Groups that asked to be left off')
    const two = await wall(file({ top: 'opening: reads\n', boards: '  - kind: knows\n    source: { index: { limit: 5 } }\n' })); expect(two.foot!.read.filter(r => r.includes('reading'))).toHaveLength(1)
  })
  it('each thing read is dated by its own reading: Certified\'s is not the index\'s', async () => {
    const h = await page(file({ top: 'opening: reads\n' })), c = cells(h), foot = h.slice(h.indexOf('<footer'))
    expect(c[0]).toContain('read 27 Nov 2026, 23:57 UTC'); expect(c[1]).not.toContain('23:57'); expect(c[2]).not.toContain('23:57')
    expect(foot).toContain('Certified, through the network’s reading, 27 Nov 2026, 23:57 UTC')
  })
  it('a count is marked by where it was read, and one of the page\'s own boards by nothing', async () => {
    expect(await page(file({ top: 'opening: boards\n' }))).not.toMatch(/class="wall-read"[^>]*data-from/)
    expect((await page(file({ top: 'opening: reads\n' }))).match(/class="wall-read" data-from="(certified|library|index)"/g)).toHaveLength(3)
    const css = readFileSync(join(assets, 'wall.css'), 'utf8'); for (const r of css.match(/[^{}\n]*\.wall-read-l::before[^{]*\{/g)!) expect(r).toContain('[data-from')
  })
  it('a reading that says no time is given none, never another one\'s', async () => {
    const m = await buildWall(instance(), parseWallConfig(file({ top: 'opening: reads\n' }), 'x'), { fetch: offline, index: undated() })
    expect(m.opening![0]!.when).toBeUndefined(); expect(m.foot!.read[0]).toBe('Certified, through the network’s reading'); expect(m.boards[0]!.from!.at).toBeUndefined()
  })
})

describe("each theme's other half (wall6, 8 Dec 2026)", () => {
  const css = () => readFileSync(join(assets, 'wall.css'), 'utf8')
  const OTHER: Record<string, string> = { linen: 'dark', atlas: 'dark', meadow: 'dark', commons: 'light', evening: 'light', refi: 'light' }
  const half = (t: string) => new RegExp(`(:root[^\\n{]*\\[data-wall="${t}"\\]\\[data-mode="${OTHER[t]}"\\])\\s*\\{([^}]*)\\}`).exec(css())
  const token = (t: string, n: string) => new RegExp(`--${n}:\\s*(#[0-9a-f]{6})`).exec(half(t)?.[2] ?? '')?.[1] ?? ''
  const lum = (h: string) => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i]!, 0)
  const ratio = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p) as [number, number]; return (x + 0.05) / (y + 0.05) }
  it('a file may name the half its theme is drawn in; the six themes only, light or dark', () => {
    expect(parseWallConfig(file({ top: 'mode: dark\n' }), 'x').mode).toBe('dark')
    expect(parseWallConfig(file(), 'x').mode).toBeUndefined()
    expect(() => parseWallConfig(file({ top: 'mode: dusk\n' }), 'x')).toThrow('must be one of')
    expect(() => parseWallConfig(file({ theme: 'plain', top: 'mode: dark\n' }), 'x')).toThrow('mode is for the six themes')
  })
  it('each has its other half, with its text, greys and links at 4.5 to 1 on both grounds, and it outweighs its own half', () => {
    const weight = (sel: string) => (sel.match(/\[|:root/g) ?? []).length
    for (const t of LOOK) {
      const h = half(t); expect(h, t).not.toBeNull()
      expect(h![2]).toContain(`color-scheme: ${OTHER[t]}`)
      const own = new RegExp(`(:root[^\\n{]*\\[data-wall="${t}"\\])\\s*\\{`).exec(css())![1]!
      expect(weight(h![1]!), t).toBeGreaterThan(weight(own))
      for (const g of ['ground', 'panel']) {
        for (const c of ['ink', 'mute', 'faint', 'link']) expect(ratio(token(t, c), token(t, g)), `${t} ${OTHER[t]}: ${c} on ${g}`).toBeGreaterThanOrEqual(4.5)
        expect(ratio(token(t, 'a1'), token(t, g)), `${t} ${OTHER[t]}: a1 on ${g}`).toBeGreaterThanOrEqual(3)
      }
    }
  })
  it('a built page says the half its file names, and one that names none says nothing', async () => {
    const o = site(file({ top: 'mode: dark\n' })); await buildPortalSite({ ...o, audience: 'public' })
    expect(readFileSync(join(o.out, 'site', 'portal.html'), 'utf8')).toMatch(/<html[^>]*data-wall="atlas" data-mode="dark"/)
    const p = site(file()); await buildPortalSite({ ...p, audience: 'public' })
    expect(readFileSync(join(p.out, 'site', 'portal.html'), 'utf8')).not.toContain('data-mode')
  })
})

describe('the sheet wins over the skin it is drawn over', () => {
  const css = () => readFileSync(join(assets, 'wall.css'), 'utf8'), skin = readFileSync(fileURLToPath(new URL('../../app/src/design/skins/plain.css', import.meta.url)), 'utf8')
  const weight = (sel: string) => (sel.match(/\[|:root|:not\(|\.[a-z]/g) ?? []).length - (sel.match(/:not\(/g) ?? []).length
  it('every block that sets a token the skin sets too is heavier than any of the skin\'s, light or dark', () => {
    const skins = [...skin.matchAll(/^\s*(:root\[data-skin="plain"\][^{]*)\{/gm)].map(m => weight(m[1]!))
    expect(skins.length).toBeGreaterThanOrEqual(3)
    for (const t of LOOK) { const sel = new RegExp(`(:root[^\\n{]*\\[data-wall="${t}"\\])\\s*\\{`).exec(css())?.[1] ?? ''; expect(weight(sel), t).toBeGreaterThan(Math.max(...skins)) }
    const map = /(:root[^\n{]*)\{ --paper:/.exec(css())![1]!; expect(weight(map)).toBeGreaterThan(Math.max(...skins))
  })
})

// Luiz, 10 Dec 2026: a fix to the sheet did not reach his browser, which kept the sheet it had read at the same address.
describe('a page names its sheet by what the sheet holds', () => {
  it('the link carries the sheet\'s own hash, so a changed sheet is read again and an unchanged one is not', () => {
    const out = mkdtempSync(join(tmpdir(), 'look-')); mkdirSync(join(out, 'site'), { recursive: true })
    writeFileSync(join(out, 'site', 'portal.html'), '<!doctype html><html lang="en"><head></head><body></body></html>')
    wearLook(out, 'linen')
    const written = sheetAsWritten(lookCss(), f => lookFonts('linen').includes(f)), v = createHash('sha256').update(written).digest('hex').slice(0, 10)
    expect(readFileSync(join(out, 'site', 'portal.html'), 'utf8')).toContain(`<link rel="stylesheet" href="assets/wall.css?v=${v}" />`)
    expect(readFileSync(join(out, 'site', 'assets', 'wall.css'), 'utf8')).toBe(written)
  })
})

