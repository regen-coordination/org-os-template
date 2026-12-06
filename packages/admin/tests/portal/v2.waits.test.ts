import { mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { WallPage } from '../../app/src/portal/wall/WallPage.tsx'
import { buildPortalSite, builtSite } from '../../server/portal/site.ts'
import { parseWallConfig } from '../../server/portal/v2/shape.ts'
import { buildWall } from '../../server/portal/v2/wall.ts'
import { wallText } from '../../server/portal/v2/write.ts'
import { mkdtempSync } from './made.ts'

/** The boards that were taken out (Luiz, 4 Dec 2026: "the weave integration / board(s) should be there"): a board that waits
 *  says what it will read and why nothing is shown yet; a members' board can be shown locked on a public page, naming
 *  nothing of what it holds. Both are the file's own words and nothing else. Every name here is invented. */
const M = 'PRIVATE-MARKER'
const HEAD = (theme = 'meadow') => `portal: 2\nstarter: network\ntheme: ${theme}\ncopy: { title: T, headline: H. }\nboards:\n`
const OPEN = '  - kind: links\n    source: { list: [{ title: Public link, href: "https://example.org/1" }] }\n'
const WAITS = '  - kind: fund\n    heading: Funding\n    source: { list: [] }\n    waits: { text: "This board will read a catalog of funds once the people who run it agree.", href: "https://funds.example.org/", link: "Open the catalog" }\n'
const ASKS = '  - kind: asks\n    heading: Asked and offered\n    source: { list: [] }\n    waits: { text: "No group has published a need or an offer yet." }\n'
const LOCKED = '  - kind: list\n    layer: member\n    heading: For members\n    locked: "Three boards open to the working group: decisions, calls and working notes. No list of people."\n    source: { members: decisions }\n'
const DECISIONS = `- title: "${M} a decision"\n  text: "${M} what was settled"\n  date: "2026-11-20"\n`
const offline = (() => { throw new Error('no fetch') }) as unknown as typeof fetch
function repo(file: string, people = '[]') {
  const r = mkdtempSync(join(tmpdir(), 'portal-waits-'))
  mkdirSync(join(r, 'portals')); mkdirSync(join(r, 'private', 'portal'), { recursive: true })
  writeFileSync(join(r, 'portals', 'net.yaml'), file); writeFileSync(join(r, 'private', 'portal', 'decisions.yaml'), DECISIONS)
  writeFileSync(join(r, 'kms.yaml'), 'portal: { people: people.yaml }\n'); writeFileSync(join(r, 'people.yaml'), `people: ${people}\n`)
  return r
}
const wall = (file: string, audience?: 'public' | 'members') => buildWall(repo(file), parseWallConfig(file, 'net'), { fetch: offline, ...(audience ? { audience } : {}) })
const page = async (file: string, audience?: 'public' | 'members') => renderToString(createElement(WallPage, { model: await wall(file, audience) })).replace(/<!-- -->/g, '')
const dist = () => { const d = mkdtempSync(join(tmpdir(), 'portal-wd-')); writeFileSync(join(d, 'index.html'), '<!doctype html><html lang="en"><head><title>x</title></head><body><div id="root"></div></body></html>'); return d }
const out = () => join(mkdtempSync(join(tmpdir(), 'portal-wo-')), 'o')

describe('a board that waits, in the file', () => {
  const bad = (b: string, why: string) => expect(() => parseWallConfig(HEAD() + b, 'net'), b).toThrow(why)
  it('says what it will read in a sentence, with an optional https link and its words', () => {
    const b = parseWallConfig(HEAD() + WAITS, 'net').boards[0]!
    expect(b.waits).toEqual({ text: 'This board will read a catalog of funds once the people who run it agree.', href: 'https://funds.example.org/', link: 'Open the catalog' })
    expect(parseWallConfig(HEAD() + ASKS, 'net').boards[0]!.waits).toEqual({ text: 'No group has published a need or an offer yet.' })
  })
  it('refuses anything else: no text, a link that is not https, words with no link, a key it does not know', () => {
    bad('  - kind: fund\n    source: { list: [] }\n    waits: {}\n', 'waits.text')
    bad('  - kind: fund\n    source: { list: [] }\n    waits: "one sentence"\n', 'waits must be a mapping')
    bad('  - kind: fund\n    source: { list: [] }\n    waits: { text: T, href: "http://x.example.org/" }\n', 'waits.href')
    bad('  - kind: fund\n    source: { list: [] }\n    waits: { text: T, href: "mailto:a@example.org" }\n', 'waits.href')
    bad('  - kind: fund\n    source: { list: [] }\n    waits: { text: T, link: Go }\n', 'waits.link needs waits.href')
    bad('  - kind: fund\n    source: { list: [] }\n    waits: { text: T, show: true }\n', 'unknown key "show"')
  })
  it('is never a members\' board: a members\' board is locked or left out', () => {
    bad('  - kind: list\n    layer: member\n    waits: { text: T }\n    source: { members: decisions }\n', 'a members\' board does not wait')
  })
  it('is written back as it was read', () => {
    const c = parseWallConfig(HEAD() + WAITS + ASKS + LOCKED, 'net')
    expect(parseWallConfig(wallText(c), 'net')).toEqual(c)
  })
})

describe('a board that waits, on the page', () => {
  it('is kept where its source has nothing, and says what its file says, marked as waiting', async () => {
    const m = await wall(HEAD() + OPEN + WAITS + ASKS)
    expect(m.boards.map(b => b.heading)).toEqual(['Links', 'Funding', 'Asked and offered'])
    const h = await page(HEAD() + OPEN + WAITS + ASKS)
    expect(h).toMatch(/<div class="wall-waits"><b>Waiting<\/b><p>This board will read a catalog of funds once the people who run it agree\.<\/p><a class="wall-link-out" href="https:\/\/funds\.example\.org\/">Open the catalog ↗<\/a><\/div>/)
    expect(h).toMatch(/<div class="wall-waits"><b>Waiting<\/b><p>No group has published a need or an offer yet\.<\/p><\/div>/)
  })
  it('draws no variant switch, no source line and no empty drawing', async () => {
    const h = await page(HEAD() + WAITS), board = h.slice(h.indexOf('<details'), h.indexOf('</details>'))
    for (const s of ['wall-variants', 'wall-from', 'data-variant']) expect(board, s).not.toContain(s)
  })
  it('where its source has something, draws that and not the waiting line', async () => {
    const t = HEAD() + '  - kind: fund\n    heading: Funding\n    source: { list: [{ title: A fund, href: "https://example.org/f" }] }\n    waits: { text: Nothing yet. }\n'
    const h = await page(t)
    expect(h).toContain('A fund'); expect(h).not.toContain('wall-waits'); expect(h).not.toContain('Nothing yet.')
  })
  it('is not counted at the top as if it held something', async () => {
    const m = await wall(HEAD().replace('boards:\n', 'opening: boards\nboards:\n') + OPEN + WAITS)
    expect(m.opening?.map(c => c.label) ?? []).not.toContain('Funding')
  })
  it('waits in every theme, the plain ones too', async () => {
    for (const theme of ['plain', 'house', 'atlas']) expect(await page(HEAD(theme) + WAITS), theme).toContain('wall-waits')
  })
})

describe('a members\' board shown locked on a public page', () => {
  const bad = (b: string, why: string) => expect(() => parseWallConfig(HEAD() + b, 'net'), b).toThrow(why)
  it('is a sentence on a members\' board only', () => {
    expect(parseWallConfig(HEAD() + LOCKED, 'net').boards[0]!.locked).toBe('Three boards open to the working group: decisions, calls and working notes. No list of people.')
    bad('  - kind: links\n    locked: "x"\n    source: { list: [{ title: A }] }\n', 'only a members\' board is locked')
    bad('  - kind: list\n    layer: member\n    locked: ""\n    source: { members: decisions }\n', 'locked must be a non-empty string')
  })
  it('the public page shows its heading, its sentence and a lock, and never reads its source', async () => {
    let read = 0
    const members = () => { read++; throw new Error('a members\' source was read') }
    const t = HEAD() + OPEN + LOCKED, m = await buildWall(repo(t), parseWallConfig(t, 'net'), { fetch: offline, members })
    expect(read).toBe(0)
    expect(m.boards.map(b => b.heading)).toEqual(['Links', 'For members'])
    expect(m.boards[1]!.items).toEqual([])
    const h = renderToString(createElement(WallPage, { model: m })).replace(/<!-- -->/g, '')
    expect(h).toMatch(/<div class="wall-locked"><svg[^>]*aria-hidden="true"[\s\S]*?<\/svg><p>Three boards open to the working group: decisions, calls and working notes\. No list of people\.<\/p><\/div>/)
    expect(JSON.stringify(m) + h).not.toContain(M)
  })
  it('a members\' board with no sentence is still left out of a public page, as before', async () => {
    const t = HEAD() + OPEN + '  - kind: list\n    layer: member\n    heading: Decisions\n    source: { members: decisions }\n'
    expect(await page(t)).not.toContain('Decisions')
  })
  it('the members\' build draws the board itself, not the lock', async () => {
    const h = await page(HEAD() + OPEN + LOCKED, 'members')
    expect(h).toContain(`${M} a decision`); expect(h).not.toContain('wall-locked')
  })
  it('the built public site holds no marker, in the page or its model', async () => {
    const t = HEAD() + OPEN + LOCKED, o = out()
    await buildPortalSite({ repo: repo(t), name: 'net', audience: 'public', appDist: dist(), out: o, fetch: offline })
    const s = builtSite(o)
    expect(s.page).toContain('wall-locked'); expect(s.page + s.model).not.toContain(M)
  })
})

describe('their words are checked as any of the page\'s are', () => {
  const PERSON = '[{ handle: ana-example, title: Ana Example, full_name: Ana Example, consent_status: unasked, roles: [] }]'
  it('a waiting line or a lock that names somebody in the people file stops the build', async () => {
    for (const b of [
      '  - kind: fund\n    source: { list: [] }\n    waits: { text: "Ana Example keeps this catalog." }\n',
      '  - kind: list\n    layer: member\n    locked: "Ana Example reads these."\n    source: { members: decisions }\n',
    ]) {
      const t = HEAD() + OPEN + b
      await expect(buildPortalSite({ repo: repo(t, PERSON), name: 'net', audience: 'public', appDist: dist(), out: out(), fetch: offline }), b).rejects.toThrow('a person\'s name')
    }
  })
})
