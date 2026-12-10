// Begin from a page (LD-2026-077, Q22): a public build writes the page's arrangement beside it, portal-arrangement.yaml,
// holding what beginning from it takes (starter, look, boards in their order and their titles) and nothing of its
// content; `portal new <name> --from <page address>` reads it from there. No network: every fetch is a fake one, every
// name and place is invented, every repository is a throwaway one under the temp directory.
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parseNewArgs } from '../../scripts/portal.ts'
import { buildPortalSite } from '../../server/portal/site.ts'
import { ARRANGEMENT_FILE, arrangementAddress, beginFromPage, pageOf, publishedArrangement } from '../../server/portal/v2/beginFrom.ts'
import { parseWallConfig } from '../../server/portal/v2/shape.ts'
import { mkdtempSync } from './made.ts'

const THEIRS = 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa'
const PAGE = 'https://example.org/lower-valley/'
const SEED = `portal: 2
starter: group
about: "${THEIRS}"
theme: meadow
mode: dark
copy: { title: Lower Valley Seed Library, eyebrow: "A seed library · since 2019", headline: "Seeds kept by the neighbours who grow them." }
boards:
  - kind: collections
    heading: What it keeps
    lead: "Our notes on the valley's beans."
    source: { library: { name: valley-beans, limit: 40 } }
  - kind: calls
    heading: Come by
    way: Visit on Saturdays
    source:
      list:
        - { title: "Saturday swap at the old mill", date: 2026-12-12, href: "https://example.org/lower-valley/swap" }
  - kind: calendar
    source: { calendar: "https://example.org/lower-valley/days.ics" }
  - kind: facts
    heading: Its own words
    source: { account: { did: "${THEIRS}", collection: app.certified.actor.organization, limit: 5 } }
publish: { target: github-pages, repo: lower-valley/seed-library, url: "${PAGE}" }
audience: public
began_from: "https://example.org/upper-valley/"
leave_off: "https://example.org/lower-valley/leave-off"
test_accounts: ["${THEIRS}"]
`
const THEIR_WORDS = ['Lower Valley', 'Seeds kept by', 'since 2019', "valley's beans", 'Saturday swap', 'Visit on Saturdays', 'days.ics', 'valley-beans', THEIRS, 'lower-valley/seed-library', 'leave-off', 'upper-valley']

describe('the arrangement a public page carries', () => {
  const w = parseWallConfig(SEED, 'seed-library')

  it('reads as a portal file: the starter, the look, the boards in their order with their titles', () => {
    const a = parseWallConfig(publishedArrangement(w), 'seed-library')
    expect([a.starter, a.theme, a.mode]).toEqual(['group', 'meadow', 'dark'])
    expect(a.boards.map(b => [b.kind, b.heading])).toEqual([['collections', 'What it keeps'], ['calls', 'Come by'], ['calendar', undefined], ['facts', 'Its own words']])
  })

  it('holds none of the group\'s content: no words, items, addresses, accounts, nor what it began from', () => {
    const text = publishedArrangement(w)
    for (const word of THEIR_WORDS) expect(text).not.toContain(word)
    expect(parseWallConfig(text, 'seed-library').beganFrom).toBeUndefined()
  })

  it('says what it is and how to begin from it', () => {
    expect(publishedArrangement(w)).toMatch(/^# .*arrangement/)
    expect(publishedArrangement(w)).toContain('portal new <name> --from')
  })
})

describe('where a page\'s arrangement is', () => {
  it('beside the page, whichever way its address is written', () => {
    for (const a of [PAGE, 'https://example.org/lower-valley', `${PAGE}index.html`, `${PAGE}portal.html`, `${PAGE}#boards`]) {
      expect(pageOf(a)).toBe(PAGE)
      expect(arrangementAddress(a)).toBe(`${PAGE}${ARRANGEMENT_FILE}`)
    }
    expect(arrangementAddress('https://example.org')).toBe(`https://example.org/${ARRANGEMENT_FILE}`)
  })

  it('only on an https page', () => {
    for (const a of ['http://example.org/lower-valley/', 'file:///tmp/x/', 'example.org/lower-valley', 'portals/seed-library.yaml']) expect(() => pageOf(a)).toThrow('https')
  })
})

describe('begin from a page', () => {
  const w = parseWallConfig(SEED, 'seed-library')
  const served = (body: string, status = 200) => {
    const asked: string[] = []
    const f = (async (u: string | URL) => { asked.push(String(u)); return new Response(body, { status }) }) as unknown as typeof fetch
    return { f, asked }
  }
  const repo = () => mkdtempSync(join(tmpdir(), 'portal-bp-'))

  it('reads the arrangement beside the page, once, and writes a portal that names the page it began from', async () => {
    const r = repo(), { f, asked } = served(publishedArrangement(w))
    const out = await beginFromPage(r, 'river-seeds', `${PAGE}index.html`, f)
    expect(asked).toEqual([`${PAGE}${ARRANGEMENT_FILE}`])
    expect(out.path).toBe('portals/river-seeds.yaml')
    const text = readFileSync(join(r, out.path), 'utf8'), mine = parseWallConfig(text, 'river-seeds')
    expect(mine.beganFrom).toBe(PAGE)
    expect(mine.boards.map(b => b.heading)).toEqual(['What it keeps', 'Come by', undefined, 'Its own words'])
    for (const word of THEIR_WORDS) expect(text).not.toContain(word)
  })

  it('names another address it began from when asked to', async () => {
    const r = repo(), { f } = served(publishedArrangement(w))
    const pub = `at://${THEIRS}/site.standard.publication/seed-library`
    const out = await beginFromPage(r, 'river-seeds', PAGE, f, pub)
    expect(parseWallConfig(readFileSync(join(r, out.path), 'utf8'), 'river-seeds').beganFrom).toBe(pub)
  })

  it('says so when the page carries no arrangement, and writes nothing', async () => {
    const r = repo(), { f } = served('not found', 404)
    await expect(beginFromPage(r, 'river-seeds', PAGE, f)).rejects.toThrow(`no arrangement at ${PAGE}${ARRANGEMENT_FILE}`)
    expect(existsSync(join(r, 'portals', 'river-seeds.yaml'))).toBe(false)
  })

  it('refuses what is not an arrangement: too large, or not a portal file', async () => {
    const big = served(`# x\n${'a'.repeat(70 * 1024)}`), junk = served('<!doctype html><html></html>')
    await expect(beginFromPage(repo(), 'river-seeds', PAGE, big.f)).rejects.toThrow('too large')
    await expect(beginFromPage(repo(), 'river-seeds', PAGE, junk.f)).rejects.toThrow()
  })

  it('never writes over a portal, and asks the network nothing for an http page', async () => {
    const r = repo(); mkdirSync(join(r, 'portals')); writeFileSync(join(r, 'portals', 'river-seeds.yaml'), 'mine')
    const { f, asked } = served(publishedArrangement(w))
    await expect(beginFromPage(r, 'river-seeds', PAGE, f)).rejects.toThrow('already there')
    expect(readFileSync(join(r, 'portals', 'river-seeds.yaml'), 'utf8')).toBe('mine')
    await expect(beginFromPage(repo(), 'river-seeds', 'http://example.org/lower-valley/', f)).rejects.toThrow('https')
    expect(asked).toEqual([])
  })

  it('the command takes a page address after --from', () => {
    expect(parseNewArgs(['river-seeds', '--from', PAGE, '--repo', '/tmp/x'])).toEqual({ command: 'new', name: 'river-seeds', from: PAGE, repo: '/tmp/x' })
  })
})

describe('the build writes it', () => {
  const offline = (() => { throw new Error('no fetch') }) as unknown as typeof fetch
  const file = `portal: 2\nstarter: group\ntheme: plain\ncopy: { title: Lower Valley Seed Circle, headline: "A seed library kept by its neighbours." }\nboards:\n  - kind: links\n    heading: Where to find us\n    source: { list: [{ title: One, href: "https://example.org/1" }] }\npublish: { target: github-pages, repo: example/seed-circle, url: "https://example.org/seed-circle/" }\naudience: public\n`
  function site() {
    const repo = mkdtempSync(join(tmpdir(), 'portal-ar-')), appDist = mkdtempSync(join(tmpdir(), 'portal-ad-'))
    mkdirSync(join(repo, 'portals')); writeFileSync(join(repo, 'portals', 'seed-circle.yaml'), file)
    writeFileSync(join(appDist, 'index.html'), '<!doctype html><html lang="en"><head><title>x</title></head><body><div id="root"></div></body></html>')
    return { repo, name: 'seed-circle', appDist, out: join(mkdtempSync(join(tmpdir(), 'portal-ao-')), 'o'), fetch: offline }
  }

  it('beside a public page, the same text as the page\'s portal file gives', async () => {
    const o = site(); await buildPortalSite({ ...o, audience: 'public' })
    const at = join(o.out, 'site', ARRANGEMENT_FILE)
    expect(readFileSync(at, 'utf8')).toBe(publishedArrangement(parseWallConfig(file, 'seed-circle')))
    for (const theirs of ['title: One', 'example.org/1', 'Lower Valley', 'kept by its neighbours']) expect(readFileSync(at, 'utf8')).not.toContain(theirs)
  })

  it('never beside a preview', async () => {
    const o = site(); await buildPortalSite({ ...o, audience: 'public', preview: true })
    expect(existsSync(join(o.out, 'site', ARRANGEMENT_FILE))).toBe(false)
  })
})
