import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { run, type Io } from '@org-os/portals/cli'
import { keptAddress, publicationOf, wellKnownPlace } from '@org-os/portals/discover'
import { parseWallConfig, type WallConfig } from '@org-os/portals/shape'
import { WORDS } from '@org-os/portals/words'
import { engineWriter, HEADERS, memoryFolder } from '@org-os/portals/site'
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
    expect(w.publish).toEqual({ url: 'https://riverbend.example' })
    expect(w.publication).toBe(MINE)
    expect(publicationOf(w)?.url).toBe('https://riverbend.example')
  })
  it('keeps the github-pages form as it was', () => {
    expect(parse(file(PAGES, `publication: "${MINE}"\n`)).publish).toEqual({ target: 'github-pages', repo: 'riverbend/site', url: 'https://riverbend.example' })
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

/** The account the file is about, as a publish dry run reads it since 0.4.3 (which profile names it, Q21 x Explore): an
 *  invented DID document and a PDS holding an organisation's profile, nothing else. */
const ORG_ACCOUNT = { lookup: async () => ['93.184.216.34'], fetchImpl: (async (url: string) => {
  const u = new URL(url), json = (v: unknown) => new Response(JSON.stringify(v), { status: 200, headers: { 'content-type': 'application/json' } })
  if (u.hostname === 'plc.directory') return json({ id: A, service: [{ id: '#atproto_pds', type: 'AtprotoPersonalDataServer', serviceEndpoint: 'https://pds.riverbend.example' }] })
  const c = u.searchParams.get('collection')
  return json({ records: c === 'app.certified.actor.organization' ? [{ uri: `at://${A}/${c}/self`, value: { displayName: 'Riverbend Commons' } }] : [] })
}) as never }
const io = (cwd: string) => { const said = { out: [] as string[], err: [] as string[] }; const o: Io = { out: l => said.out.push(l), err: l => said.err.push(l), cwd, now: () => '2026-12-16T00:00:00.000Z', reader: ORG_ACCOUNT }; return { o, said } }
const repo = (text: string) => { const r = mkdtempSync(join(tmpdir(), 'portals-address-')); mkdirSync(join(r, 'portals')); writeFileSync(join(r, 'portals', 'riverbend.yaml'), text); return r }
const walk = (dir: string, rel = ''): string[] => readdirSync(join(dir, rel), { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(dir, `${rel}${e.name}/`) : [`${rel}${e.name}`])

describe('portals publish with the address alone', () => {
  it('a dry run says the page is the group\'s to host at that address and that nothing is sent, then the record; exit 0', async () => {
    const r = repo(file(ALONE, `publication: "${MINE}"\n`)), { o, said } = io(r), before = walk(r)
    expect(await run(['publish', 'riverbend', '--dry-run'], o)).toBe(0)
    expect(said.out[0]).toBe(WORDS.en.addressOnly('https://riverbend.example'))
    expect(JSON.parse(said.out.find(l => l.startsWith('{'))!).url).toBe('https://riverbend.example')
    expect(walk(r)).toEqual(before)
  })
  it('a publish refuses with the sentence that it has nowhere to send the page', async () => {
    const r = repo(file(ALONE)), { o, said } = io(r), before = walk(r)
    expect(await run(['publish', 'riverbend'], o)).toBe(1)
    expect(said.err.at(-1)).toBe(WORDS.en.addressOnlyNotPublished('https://riverbend.example'))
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
      expect(() => engineWriter({ folder: memoryFolder(), ...o, check: () => {}, wellKnown: MINE })).toThrow(/only a public build that is no preview/)
    }
    expect(() => engineWriter({ folder: memoryFolder(), audience: 'public', preview: false, static: true, check: () => {}, wellKnown: MINE })).not.toThrow()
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

describe('where standard.site looks for the well-known file: the domain\'s root, the page\'s path appended (p7D, 16 Dec 2026)', () => {
  const AT = 'https://riverbend.example/.well-known/site.standard.publication'
  const CASES: [string, string, string, boolean][] = [
    ['https://riverbend.example', 'https://riverbend.example', AT, true],
    ['https://riverbend.example/', 'https://riverbend.example', AT, true],
    ['https://riverbend.example/commons', 'https://riverbend.example/commons', `${AT}/commons`, false],
    ['https://riverbend.example/commons/', 'https://riverbend.example/commons', `${AT}/commons`, false],
    ['https://riverbend.example/groups/commons', 'https://riverbend.example/groups/commons', `${AT}/groups/commons`, false],
    ['https://riverbend.example/groups/commons/', 'https://riverbend.example/groups/commons', `${AT}/groups/commons`, false],
  ]
  const at = (url: string) => file(`publish: { url: "${url}" }\n`, `publication: "${MINE}"\n`)
  it('the record\'s url has no trailing slash, and the place is the root, or the root with the path appended', () => {
    for (const [url, record, place, root] of CASES) {
      expect(publicationOf(parse(at(url)))?.url).toBe(record)
      expect(wellKnownPlace(url)).toEqual({ root, at: place })
      expect(wellKnownOf(parse(at(url)), false)).toBe(root ? MINE : undefined)
    }
  })
  it('portals build writes the file into the site only for a root; for a path it writes none and says the exact address and what it holds', async () => {
    for (const [url, , place, root] of CASES) {
      const r = repo(at(url)), { o, said } = io(r)
      expect(await run(['build', 'riverbend', '--out', 'out'], o)).toBe(0)
      expect(existsSync(join(r, 'out', 'site', WELL))).toBe(root)
      const line = WORDS.en.wellKnownElsewhere(place, MINE)
      if (root) expect(said.out.join('\n')).not.toContain('not at its domain\'s root')
      else { expect(said.out).toContain(line); expect(readFileSync(join(r, 'out', 'site', '_headers'), 'utf8')).toBe(HEADERS.public) }
    }
  })
  it('the sentence names the address, that it is outside this folder and whose it is, and what it holds', () => {
    const s = WORDS.en.wellKnownElsewhere(`${AT}/commons`, MINE)
    for (const part of [`${AT}/commons`, 'outside this folder', 'whoever holds the domain\'s root', MINE, 'plain text']) expect(s).toContain(part)
    expect(WORDS.en.wellKnownElsewhere(`${AT}/commons`, undefined)).toContain('once a publish has written it')
  })
  it('publish --dry-run says it for a page with a path, and not for a root', async () => {
    const r = repo(at('https://riverbend.example/commons/')), { o, said } = io(r)
    expect(await run(['publish', 'riverbend', '--dry-run'], o)).toBe(0)
    expect(said.out).toContain(WORDS.en.wellKnownElsewhere(`${AT}/commons`, MINE))
    expect(JSON.parse(said.out.find(l => l.startsWith('{'))!).url).toBe('https://riverbend.example/commons')
    const root = repo(at('https://riverbend.example/')), b = io(root)
    expect(await run(['publish', 'riverbend', '--dry-run'], b.o)).toBe(0)
    expect(b.said.out.join('\n')).not.toContain('not at its domain\'s root')
  })
  it('the in-memory build follows the same rule', async () => {
    for (const [url, , , root] of CASES) {
      const got = await buildInMemory({ wall: parse(at(url)), preview: false, fetch: offline, reader: nobody, asset })
      expect(got.files.has(WELL)).toBe(root)
    }
  })
})

describe('the page\'s address in one kept form (p7D, 16 Dec 2026, on the swarm\'s second read of the root rule)', () => {
  // single quotes: YAML takes a backslash in them as it is typed
  const at = (url: string) => file(`publish: { url: '${url}' }\n`, `publication: "${MINE}"\n`)
  it('refuses an address with a query, a fragment, a login, a dot segment, an empty segment or a file name, each in its own sentence', () => {
    const REFUSED: [string, RegExp][] = [
      ['https://riverbend.example/commons?x=1', /must have no query/],
      ['https://riverbend.example/commons/?x=1', /must have no query/],
      ['https://riverbend.example/?', /must have no query/],
      ['https://riverbend.example/commons#top', /must have no fragment/],
      ['https://riverbend.example/#', /must have no fragment/],
      ['https://wren@riverbend.example/commons', /must carry no login/],
      ['https://wren:secret@riverbend.example/', /must carry no login/],
      ['https://riverbend.example/./commons', /must have no \. or \.\. segment/],
      ['https://riverbend.example/groups/../commons', /must have no \. or \.\. segment/],
      ['https://riverbend.example/groups/%2e%2e/commons', /must have no \. or \.\. segment/],
      ['https://riverbend.example//commons', /must have no empty segment/],
      ['https://riverbend.example/groups//commons/', /must have no empty segment/],
      ['https://riverbend.example/commons/index.html', /ends in a file name \(index\.html\): give the folder's address/],
      ['https://riverbend.example/page.htm', /ends in a file name \(page\.htm\)/],
      // parsed with new URL, and the typed form must be the kept form (p7D, 16 Dec 2026, on the swarm's read N, F1)
      ['https://riverbend.example\\index.html', /must have no backslash/],
      ['https://riverbend.example\\groups\\..\\secret', /must have no backslash/],
      ['https://riverbend.example:99999/', /is not an address a browser can open/],
      ['https://riverbend.example:abc/', /is not an address a browser can open/],
      ['https://[bad]/', /is not an address a browser can open/],
      ['https://riverbend.example./commons', /host must not end in a dot/],
      ['https://riverbend.example:/commons', /is not written in its one form: write https:\/\/riverbend\.example\/commons/],
      ['https://rivèrbend.example/', /is not written in its one form: write https:\/\/xn--/],
      ['https://riverbend.example/commons/index.html/', /ends in a file name \(index\.html\)/],
      // an encoded dot hides no file name (swarm Q, 0.4.1): the last segment is read decoded
      ['https://riverbend.example/commons/index%2Ehtml', /ends in a file name \(index\.html\)/],
      ['https://riverbend.example/commons/notes%2ejson/', /ends in a file name \(notes\.json\)/],
      // a file name is one of twelve endings, and only those (p7D, 16 Dec 2026): any other dotted
      // segment is a folder, a repository named after a domain among them
      ...['html', 'htm', 'xhtml', 'php', 'asp', 'aspx', 'jsp', 'json', 'xml', 'txt', 'md', 'pdf'].flatMap(x => [
        [`https://riverbend.example/commons/page.${x}`, new RegExp(`ends in a file name \\(page\\.${x}\\)`)] as [string, RegExp],
        [`https://riverbend.example/commons/PAGE.${x.toUpperCase()}/`, new RegExp(`ends in a file name \\(PAGE\\.${x.toUpperCase()}\\)`)] as [string, RegExp],
      ]),
    ]
    for (const [url, said] of REFUSED) refused(at(url), said)
  })
  it('a dotted last segment that is no page nor file of words is a folder: a repository named after a domain, a version', () => {
    for (const url of ['https://riverbend.github.io/my.site', 'https://riverbend.example/v2.0', 'https://riverbend.example/riverbend.example', 'https://riverbend.example/notes.archive']) {
      expect(publicationOf(parse(at(url)))?.url).toBe(url)
    }
  })
  it('the file keeps the address in its kept form, what every reader of it is handed (swarm Q, 0.4.1)', () => {
    for (const [typed, kept] of [['https://RiverBend.Example:443/Commons/', 'https://riverbend.example/Commons'], ['https://riverbend.example/', 'https://riverbend.example'], ['https://riverbend.example/v2%2E0/', 'https://riverbend.example/v2%2E0']]) {
      expect(parse(at(typed)).publish?.url, typed).toBe(kept)
    }
  })
  it('keeps one form, made by one function: lowercase host, no default port, no trailing slash; the record and the place both from it', () => {
    const KEPT: [string, string, string][] = [
      ['https://RiverBend.Example/', 'https://riverbend.example', 'https://riverbend.example/.well-known/site.standard.publication'],
      ['https://RiverBend.Example/Commons/', 'https://riverbend.example/Commons', 'https://riverbend.example/.well-known/site.standard.publication/Commons'],
      ['https://riverbend.example:443/groups/commons/', 'https://riverbend.example/groups/commons', 'https://riverbend.example/.well-known/site.standard.publication/groups/commons'],
      ['https://riverbend.example:8443/commons', 'https://riverbend.example:8443/commons', 'https://riverbend.example:8443/.well-known/site.standard.publication/commons'],
    ]
    for (const [url, kept, place] of KEPT) {
      expect(keptAddress(url)).toBe(kept)
      expect(publicationOf(parse(at(url)))?.url).toBe(kept)
      expect(wellKnownPlace(url).at).toBe(place)
      expect(wellKnownPlace(kept).at).toBe(place)
    }
  })
  it('the command says the kept form wherever it says the address', async () => {
    const r = repo(file('publish: { url: "https://RiverBend.Example/Commons/" }\n', `publication: "${MINE}"\n`)), { o, said } = io(r)
    expect(await run(['publish', 'riverbend', '--dry-run'], o)).toBe(0)
    expect(said.out[0]).toBe(WORDS.en.addressOnly('https://riverbend.example/Commons'))
    expect(said.out.at(-1)).toBe(WORDS.en.wellKnownElsewhere('https://riverbend.example/.well-known/site.standard.publication/Commons', MINE))
  })
  it('a page does not begin from its own address, in any of its forms', () => {
    refused(file('publish: { url: "https://riverbend.example/commons/" }\n', 'began_from: "https://RiverBend.Example/commons"\n'), /began_from is this portal's own address/)
  })
})
