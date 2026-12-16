import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { run, type Io } from '@org-os/portals/cli'
import { publicationOf } from '@org-os/portals/discover'
import { parseWallConfig, type WallConfig } from '@org-os/portals/shape'
import { WORDS } from '@org-os/portals/words'
import { engineWriter, HEADERS } from '@org-os/portals/site'
import type { AccountReader } from '@org-os/portals/sources/account'
import { WELL_KNOWN_HEADERS, wellKnownOf } from '../../src/siteCore.ts'
import { buildInMemory } from '../../src/memory.ts'
import { mkdtempSync } from './made.ts'

/** A publish with the address alone (portals 0.3.0, p7D's brief of 16 Dec 2026): a page taken away from the website goes on
 *  any static host, and its file keeps its publication record's address with `publish: { url }` and no target. Every group,
 *  account and address here is invented. */
const A = 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa', MINE = `at://${A}/site.standard.publication/3mabcdefghijk`
const file = (publish: string, top = '') => `portal: 2
starter: library
theme: linen
about: "${A}"
${top}${publish}copy: { title: Riverbend Commons, headline: What the river keeps. }
boards:
  - { kind: joining, source: { list: [{ title: Bring a net }] } }
`
const ALONE = 'publish: { url: "https://riverbend.example/" }\n'
const PAGES = 'publish: { target: github-pages, repo: riverbend/site, url: "https://riverbend.example/" }\n'
const parse = (text: string) => parseWallConfig(text, 'riverbend')
const refused = (text: string, said: RegExp) => expect(() => parse(text)).toThrow(said)

describe('the portal file: publish with the address alone', () => {
  it('takes the address alone, and a publication beside it, as the taken-away file has them', () => {
    const w = parse(file(ALONE, `publication: "${MINE}"\n`))
    expect(w.publish).toEqual({ url: 'https://riverbend.example/' })
    expect(w.publication).toBe(MINE)
    expect(publicationOf(w)?.url).toBe('https://riverbend.example/')
  })
  it('keeps the github-pages form as it was', () => {
    expect(parse(file(PAGES, `publication: "${MINE}"\n`)).publish).toEqual({ target: 'github-pages', repo: 'riverbend/site', url: 'https://riverbend.example/' })
  })
  it('still refuses a publication with no publish, with the same sentence', () => {
    refused(file('', `publication: "${MINE}"\n`), /^portals\/riverbend\.yaml: publication needs publish: the address the record gives$/)
  })
  it('still refuses github-pages without its repo, a repo without github-pages, another target, and an address that is no https page', () => {
    refused(file('publish: { target: github-pages, url: "https://riverbend.example/" }\n'), /publish\.repo/)
    refused(file('publish: { repo: riverbend/site, url: "https://riverbend.example/" }\n'), /publish\.repo needs target: github-pages/)
    refused(file('publish: { target: netlify, url: "https://riverbend.example/" }\n'), /publish\.target/)
    refused(file('publish: { url: "http://riverbend.example/" }\n'), /publish\.url .* must be an https:\/\/ address/)
    refused(file('publish: {}\n'), /publish\.url/)
  })
})

const io = (cwd: string) => { const said = { out: [] as string[], err: [] as string[] }; const o: Io = { out: l => said.out.push(l), err: l => said.err.push(l), cwd, now: () => '2026-12-16T00:00:00.000Z' }; return { o, said } }
const repo = (text: string) => { const r = mkdtempSync(join(tmpdir(), 'portals-address-')); mkdirSync(join(r, 'portals')); writeFileSync(join(r, 'portals', 'riverbend.yaml'), text); return r }
const walk = (dir: string, rel = ''): string[] => readdirSync(join(dir, rel), { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(dir, `${rel}${e.name}/`) : [`${rel}${e.name}`])

describe('portals publish with the address alone', () => {
  it('a dry run says the page is the group\'s to host at that address and that nothing is sent, then the record; exit 0', async () => {
    const r = repo(file(ALONE, `publication: "${MINE}"\n`)), { o, said } = io(r), before = walk(r)
    expect(await run(['publish', 'riverbend', '--dry-run'], o)).toBe(0)
    expect(said.out[0]).toBe(WORDS.en.addressOnly('https://riverbend.example/'))
    expect(JSON.parse(said.out.slice(2).join('\n')).url).toBe('https://riverbend.example/')
    expect(walk(r)).toEqual(before)
  })
  it('a publish refuses with the sentence that it has nowhere to send the page', async () => {
    const r = repo(file(ALONE)), { o, said } = io(r), before = walk(r)
    expect(await run(['publish', 'riverbend'], o)).toBe(1)
    expect(said.err.at(-1)).toBe(WORDS.en.addressOnlyNotPublished('https://riverbend.example/'))
    expect(walk(r)).toEqual(before)
  })
  it('a publish of a file it cannot read, missing or broken, gets the refusal it always got, not a read error', async () => {
    const r = repo('portal: 2\nstarter: nothing\n'), { o, said } = io(r)
    expect(await run(['publish', 'riverbend'], o)).toBe(1)
    expect(said.err.at(-1)).toMatch(/^this version does not publish/)
    expect(await run(['publish', 'elsewhere'], o)).toBe(1)
    expect(said.err.at(-1)).toMatch(/^this version does not publish/)
    expect(await run(['publish', 'riverbend', '--dry-run'], o)).toBe(1)
    expect(said.err.at(-1)).not.toMatch(/^this version does not publish/)
  })
  it('the two sentences say the address, that the page is the group\'s to host, and that nothing is sent anywhere', () => {
    for (const s of [WORDS.en.addressOnly('https://riverbend.example/'), WORDS.en.addressOnlyNotPublished('https://riverbend.example/')]) {
      expect(s).toContain('https://riverbend.example/'); expect(s).toContain('the group\'s to host'); expect(s).toContain('nothing is sent anywhere')
    }
  })
})

const WELL = '.well-known/site.standard.publication'
const ROOT = new URL('../..', import.meta.url).pathname
const asset = (path: string) => readFile(join(ROOT, 'assets', path)).then(b => new Uint8Array(b))
const offline = (() => { throw new Error('the engine fetched') }) as unknown as typeof fetch
const nobody = { list: async () => [] } as unknown as AccountReader

describe('the well-known file a public static build carries (0.3.0, item 4)', () => {
  it('portals build writes the publication\'s address there, in either publish form, with one _headers block', async () => {
    for (const publish of [ALONE, PAGES]) {
      const r = repo(file(publish, `publication: "${MINE}"\n`)), { o } = io(r)
      expect(await run(['build', 'riverbend', '--out', 'out'], o)).toBe(0)
      expect(readFileSync(join(r, 'out', 'site', WELL), 'utf8')).toBe(MINE)
      expect(readFileSync(join(r, 'out', 'site', '_headers'), 'utf8')).toBe('/*\n  Referrer-Policy: no-referrer\n/.well-known/site.standard.publication\n  Content-Type: text/plain; charset=utf-8\n')
    }
  })
  it('a preview never carries it, nor a file with no publication', async () => {
    const r = repo(file(ALONE, `publication: "${MINE}"\n`)), { o } = io(r)
    expect(await run(['build', 'riverbend', '--out', 'out', '--preview'], o)).toBe(0)
    expect(existsSync(join(r, 'out', 'site', '.well-known'))).toBe(false)
    expect(readFileSync(join(r, 'out', 'site', '_headers'), 'utf8')).toBe(HEADERS.members)
    const bare = repo(file(ALONE)), b = io(bare)
    expect(await run(['build', 'riverbend', '--out', 'out'], b.o)).toBe(0)
    expect(existsSync(join(bare, 'out', 'site', '.well-known'))).toBe(false)
    expect(readFileSync(join(bare, 'out', 'site', '_headers'), 'utf8')).toBe(HEADERS.public)
  })
  it('a members\' portal or a preview has none to carry, and the writer refuses to give one to them', () => {
    expect(wellKnownOf(parse(file(ALONE, `publication: "${MINE}"\n`)), false)).toBe(MINE)
    expect(wellKnownOf(parse(file(ALONE, `publication: "${MINE}"\n`)), true)).toBeUndefined()
    expect(wellKnownOf(parse(file(ALONE)), false)).toBeUndefined()
    // a members' file cannot be written with a publication (the parser refuses it), so the guard is held on one made by hand
    const members: WallConfig = { ...parse(file(ALONE, `publication: "${MINE}"\n`)), audience: 'members' }
    expect(members.publication).toBe(MINE)
    expect(wellKnownOf(members, false)).toBeUndefined()
    for (const o of [{ audience: 'members' as const, preview: false, static: true }, { audience: 'public' as const, preview: true, static: true }, { audience: 'public' as const, preview: false, static: false }]) {
      expect(() => engineWriter({ out: join(mkdtempSync(join(tmpdir(), 'portals-writer-')), 'out'), ...o, check: () => {}, wellKnown: MINE })).toThrow(/only a public build that is no preview/)
    }
    expect(() => engineWriter({ out: join(mkdtempSync(join(tmpdir(), 'portals-writer-')), 'out'), audience: 'public', preview: false, static: true, check: () => {}, wellKnown: MINE })).not.toThrow()
  })
  it('the in-memory build carries the same file, and a preview of it none', async () => {
    const wall = parse(file(ALONE, `publication: "${MINE}"\n`))
    const pub = await buildInMemory({ wall, preview: false, fetch: offline, reader: nobody, asset })
    expect(new TextDecoder().decode(pub.files.get(WELL))).toBe(MINE)
    expect(new TextDecoder().decode(pub.files.get('_headers'))).toBe(`${HEADERS.public}${WELL_KNOWN_HEADERS}`)
    const pre = await buildInMemory({ wall, preview: true, fetch: offline, reader: nobody, asset })
    expect(pre.files.has(WELL)).toBe(false)
    expect(new TextDecoder().decode(pre.files.get('_headers'))).toBe(HEADERS.members)
  })
})
