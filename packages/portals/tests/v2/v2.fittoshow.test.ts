import { readFileSync, readdirSync, statSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { describe, expect, it } from 'vitest'
import { run, type Io } from '@org-os/portals/cli'
import { sheetAsWritten } from '@org-os/portals/site'
import { mkdtempSync } from './made.ts'

/** 0.4.5 (p7D, "FIT TO SHOW, RULED", 22 Dec 2026, from a person's page built on 0.4.4): a page can leave off the engine's
 *  workings, be built for a path under a host, ship its sheets without the engine's design notes, link an email from a
 *  contact item, and say which portals made it. Everything is invented. */
const BOARDS = `boards:
  - kind: work
    heading: What we make
    source: { list: [{ title: Rope nets, text: Knotted by hand. }, { title: Buoys, text: Painted each spring. }] }
  - kind: offer
    heading: Working together
    source: { list: [{ title: Mending, text: Bring the net. }] }
  - kind: calls
    heading: Write to us
    source:
      list:
        - { title: Email, text: nets@tidepool.example }
        - { title: The harbour site, href: "https://tidepool.example/" }`
const page = (extra = '') => `portal: 2\nstarter: group\ntheme: linen\ncopy: { title: Tidepool Nets, headline: What the net makers do. }\n${extra}${BOARDS}\n`

/** The same page, its email item linked: `href` as given, and its other fields. */
const mailed = (href: string, more = '') => page().replace('{ title: Email, text: nets@tidepool.example }', `{ title: Email, text: nets@tidepool.example, href: "${href}"${more} }`)

function build(text: string, args: string[] = []) {
  const r = mkdtempSync(join(tmpdir(), 'portals-fit-')); mkdirSync(join(r, 'portals')); writeFileSync(join(r, 'portals', 'tidepool.yaml'), text)
  const out: string[] = [], err: string[] = [], o: Io = { out: l => { out.push(l) }, err: l => { err.push(l) }, cwd: r, now: () => '2026-12-22T00:00:00.000Z' }
  return run(['build', 'tidepool', '--out', 'out', ...args], o).then(code => ({ code, out, err, site: join(r, 'out', 'site') }))
}
const files = (dir: string, at = ''): string[] => readdirSync(join(dir, at)).flatMap(f => statSync(join(dir, at, f)).isDirectory() ? files(dir, join(at, f)) : [join(at, f)])
const index = (site: string) => readFileSync(join(site, 'index.html'), 'utf8')

describe('a page that leaves off its workings (0.4.5, a)', () => {
  it('as released, the page shows each board\'s switch, where it reads from, and the foot', async () => {
    const b = await build(page())
    expect(b.code, b.err.join('\n')).toBe(0)
    const h = index(b.site)
    expect(h).toContain('class="wall-variants"')
    expect(h).toContain('class="wall-from"')
    expect(h).toContain('class="wall-foot"')
  })
  it('with workings: false, no switch, no read-from line and no foot; each board draws its one drawing', async () => {
    const b = await build(page('workings: false\n'))
    expect(b.code, b.err.join('\n')).toBe(0)
    const h = index(b.site)
    expect(h).not.toContain('wall-variants')
    expect(h).not.toContain('wall-from')
    expect(h).not.toContain('wall-foot')
    expect(h).not.toMatch(/Read from|Variant|How this page is made/)
    expect(h.match(/class="wall-pane /g)).toHaveLength(3)
    // what the boards hold is all still drawn
    for (const w of ['Rope nets', 'Buoys', 'Mending', 'The harbour site']) expect(h).toContain(w)
  })
  it('workings takes true or false only, and says so', async () => {
    const b = await build(page('workings: hidden\n'))
    expect(b.code).not.toBe(0)
    expect(b.err.join('\n')).toMatch(/workings "hidden" must be true or false/)
  })
})

describe('a build for a path under a host (0.4.5, b)', () => {
  it('as released, a build writes _headers, robots.txt and portal.html beside index.html', async () => {
    const b = await build(page())
    expect(files(b.site)).toEqual(expect.arrayContaining(['_headers', 'robots.txt', 'portal.html', 'index.html']))
  })
  it('with --under-path, none of the three: the page is index.html, and nothing names portal.html', async () => {
    const b = await build(page(), ['--under-path'])
    expect(b.code, b.err.join('\n')).toBe(0)
    const all = files(b.site)
    expect(all).toContain('index.html')
    for (const f of ['_headers', 'robots.txt', 'portal.html']) expect(all).not.toContain(f)
    for (const f of all.filter(f => /\.(html|css|js)$/.test(f))) expect(readFileSync(join(b.site, f), 'utf8'), f).not.toContain('portal.html')
    expect(b.out.join('\n')).toMatch(/for a path under a host: no _headers, robots\.txt or portal\.html/)
  })
  it('a preview built so still says not to index it, in its page', async () => {
    const b = await build(page(), ['--under-path', '--preview'])
    expect(b.code, b.err.join('\n')).toBe(0)
    expect(index(b.site)).toMatch(/<meta name="robots" content="noindex/)
  })
  it('is refused where the file\'s address is a domain\'s root, whose publication file a path cannot hold', async () => {
    const b = await build(page('publish: { url: "https://tidepool.example" }\npublication: "at://did:plc:aaaaaaaaaaaaaaaaaaaaaaaa/site.standard.publication/3kaaaaaaaaaaa"\n'), ['--under-path'])
    expect(b.code).not.toBe(0)
    expect(b.err.join('\n')).toMatch(/--under-path.*publication/)
  })
})

describe('the sheets a build ships carry no comments (0.4.5, c)', () => {
  it('no stylesheet a build writes holds a comment', async () => {
    for (const args of [[], ['--preview']]) {
      const b = await build(page(), args)
      expect(b.code, b.err.join('\n')).toBe(0)
      const sheets = files(b.site).filter(f => f.endsWith('.css'))
      expect(sheets.length).toBeGreaterThanOrEqual(3)
      for (const f of sheets) expect(readFileSync(join(b.site, f), 'utf8'), f).not.toContain('/*')
    }
  })
  it('a comment is taken out, and what looks like one inside a quoted string is kept', () => {
    const css = '/* a note */\na { content: "/* kept */"; color: red; } /* trailing */\nb::after { content: \'*/\'; }\n'
    const w = sheetAsWritten(css)
    expect(w).not.toContain('a note')
    expect(w).not.toContain('trailing')
    expect(w).toContain('content: "/* kept */"')
    expect(w).toContain("content: '*/'")
    expect(w).toContain('color: red;')
  })
})

describe('a contact item may link an email (0.4.5, d)', () => {
  it('a list item\'s href may be mailto: one address, drawn as its link', async () => {
    const b = await build(mailed('mailto:nets@tidepool.example'))
    expect(b.code, b.err.join('\n')).toBe(0)
    expect(index(b.site)).toContain('href="mailto:nets@tidepool.example"')
  })
  it('any other scheme is still refused', async () => {
    const b = await build(mailed('javascript:alert(1)'))
    expect(b.code).not.toBe(0)
  })
  for (const [why, href] of [
    ['a query (a subject, a copy to someone)', 'mailto:nets@tidepool.example?subject=Hello'],
    ['two addresses', 'mailto:nets@tidepool.example,buoys@tidepool.example'],
    ['no address', 'mailto:'],
  ] as const) {
    it(`is refused with ${why}`, async () => {
      const b = await build(mailed(href))
      expect(b.code).not.toBe(0)
      expect(b.err.join('\n')).toMatch(/must be an https:\/\/ address or mailto: one email address/)
    })
  }
  it('a page that was read is never an email', async () => {
    const b = await build(mailed('mailto:nets@tidepool.example', ', read: 2026-12-01'))
    expect(b.code).not.toBe(0)
    expect(b.err.join('\n')).toMatch(/read: a page that was read has an https:\/\/ href/)
  })
})

describe('the page says which portals made it (0.4.5, e)', () => {
  it('a public page\'s generator line carries the version', async () => {
    const b = await build(page())
    expect(b.code, b.err.join('\n')).toBe(0)
    const h = index(b.site)
    expect(h).toContain('<meta name="generator" content="portals 0.4.7" />')
    expect(h.match(/name="generator"/g)).toHaveLength(1)
  })
})
