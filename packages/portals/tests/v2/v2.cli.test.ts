import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { starterWordsLeft } from '../../src/starter.ts'
import { buildLine, CONTAINMENT, run, USAGE, type Io } from '@org-os/portals/cli'
import { accountReader } from '@org-os/portals/reader'
import { LICENCE_OF } from '@org-os/portals/site'
import { mkdtempSync } from './made.ts'
import { listFiles } from '../../src/site.ts'

/** The portals command (P1, portals 0.1.0), called as a function: a group's page without the Hub. Every group, page,
 *  name and account here is invented; nothing reaches beyond this machine. */
const io = (cwd: string) => { const said = { out: [] as string[], err: [] as string[] }; const it: Io = { out: l => said.out.push(l), err: l => said.err.push(l), cwd, now: () => '2026-12-16T00:00:00.000Z' }; return { io: it, said } }
const walk = (dir: string, rel = ''): string[] => readdirSync(join(dir, rel), { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(dir, `${rel}${e.name}/`) : [`${rel}${e.name}`])
const WALL = (o: { theme?: string; headline?: string; top?: string; publish?: string } = {}) => `portal: 2
starter: library
theme: ${o.theme ?? 'linen'}
${o.top ?? ''}${o.publish ? `publish: { target: github-pages, repo: tidepool/site, url: ${o.publish} }\n` : ''}copy: { title: Tidepool Commons, headline: ${o.headline ?? 'What the tidepool keeps.'} }
boards:
  - { kind: joining, source: { list: [{ title: Bring a bucket }] } }
`
const repo = (walls: Record<string, string>) => { const r = mkdtempSync(join(tmpdir(), 'portals-cli-')); mkdirSync(join(r, 'portals')); for (const [n, t] of Object.entries(walls)) writeFileSync(join(r, 'portals', `${n}.yaml`), t); return r }

describe('portals new', () => {
  it('writes a starter\'s file into the folder it is run in, and never over one already there', async () => {
    const r = repo({}), { io: o, said } = io(r)
    expect(await run(['new', 'tidepool', '--starter', 'library'], o)).toBe(0)
    expect(readFileSync(join(r, 'portals', 'tidepool.yaml'), 'utf8')).toContain('starter: library')
    expect(said.out[0]).toBe('wrote portals/tidepool.yaml: nothing is committed')
    expect(await run(['new', 'tidepool', '--starter', 'library'], o)).toBe(1)
    expect(said.err.at(-1)).toMatch(/already there/)
  })
  it('refuses a starter there is none of, and an account given to a starter that is not the group\'s', async () => {
    const r = repo({}), { io: o, said } = io(r)
    expect(await run(['new', 'x', '--starter', 'garden'], o)).toBe(1)
    expect(await run(['new', 'x', '--starter', 'library', '--account', 'did:plc:abcdefghijklmnopqrstuvwx'], o)).toBe(1)
    expect(said.err.join('\n')).toMatch(/no starter "garden"/)
    expect(existsSync(join(r, 'portals', 'x.yaml'))).toBe(false)
  })
})

describe('portals build', () => {
  it('builds the public view as plain static files: the page, its index, the two sheets, the look, their fonts, and no script nor model', async () => {
    const r = repo({ tidepool: WALL() }), { io: o, said } = io(r)
    expect(await run(['build', 'tidepool', '--out', 'out'], o)).toBe(0)
    const files = walk(join(r, 'out'))
    expect(files).toEqual(expect.arrayContaining(['site/index.html', 'site/portal.html', 'site/assets/page.css', 'site/assets/portal.css', 'site/assets/wall.css', 'site/_headers', 'site/robots.txt']))
    expect(files.filter(f => /\.js$|api\/|functions\//.test(f))).toEqual([])
    const page = readFileSync(join(r, 'out', 'site', 'index.html'), 'utf8')
    expect(page).toContain('Bring a bucket')
    // 0.3.2: named from the page's own folder, so it is drawn at a domain's root and below one alike
    expect([...page.matchAll(/<link rel="stylesheet" href="assets\/([a-z.]+)\?v=/g)].map(m => m[1])).toEqual(['page.css', 'portal.css', 'wall.css'])
    expect(page).not.toMatch(/="\/(?!\/)/)
    expect(page).not.toMatch(/<script\b/)
    expect(readFileSync(join(r, 'out', 'site', 'robots.txt'), 'utf8')).toContain('Allow: /')
    for (const f of files.filter(f => f.endsWith('.woff2'))) expect(readFileSync(join(r, 'out', f)).subarray(0, 4).toString(), f).toBe('wOF2')
    expect(said.out).toEqual([`built portals/tidepool.yaml: ${files.length} files in out`])
  })
  it('a static build carries each font\'s licence beside its fonts, and only those of the fonts it keeps (0.2.0, item 10)', async () => {
    const r = repo({ tidepool: WALL() }), { io: o } = io(r)
    expect(await run(['build', 'tidepool', '--out', 'out'], o)).toBe(0)
    const files = walk(join(r, 'out')), fonts = files.filter(f => f.endsWith('.woff2')), licences = files.filter(f => /\/OFL-[A-Za-z]+\.txt$/.test(f))
    expect(fonts.length).toBeGreaterThan(0)
    const wanted = [...new Set(fonts.map(f => `site/assets/${LICENCE_OF(f.slice('site/assets/'.length))}`))].sort()
    expect(licences.sort()).toEqual(wanted)
    for (const l of licences) expect(readFileSync(join(r, 'out', l)).equals(readFileSync(new URL(`../../assets/fonts/${l.slice('site/assets/'.length)}`, import.meta.url))), l).toBe(true)
  })
  it('every font the engine ships has its licence, shipped beside it', () => {
    const dir = new URL('../../assets/fonts/', import.meta.url), all = readdirSync(dir)
    for (const f of all.filter(f => f.endsWith('.woff2'))) expect(all, f).toContain(LICENCE_OF(f))
  })
  it('a preview says so to robots and in its head', async () => {
    const r = repo({ tidepool: WALL() }), { io: o } = io(r)
    expect(await run(['build', 'tidepool', '--out', 'out', '--preview'], o)).toBe(0)
    expect(readFileSync(join(r, 'out', 'site', 'portal.html'), 'utf8')).toContain('<meta name="robots" content="noindex, nofollow" />')
    expect(readFileSync(join(r, 'out', 'site', 'robots.txt'), 'utf8')).toContain('Disallow: /')
  })
  it.each(['house', 'bare', 'rc', 'plain', 'instance'])('refuses the Hub\'s own %s theme with a sentence, and writes nothing', async theme => {
    const r = repo({ tidepool: WALL({ theme }) }), { io: o, said } = io(r)
    expect(await run(['build', 'tidepool', '--out', 'out'], o)).toBe(1)
    expect(said.err[0]).toMatch(new RegExp(`wears the ${theme} theme, which is the Hub's own`))
    expect(existsSync(join(r, 'out'))).toBe(false)
  })
  it('refuses a members portal, an out folder that is not empty, and a build with no --out', async () => {
    const r = repo({ m: WALL({ top: 'audience: members\n' }), tidepool: WALL() }), { io: o, said } = io(r)
    expect(await run(['build', 'm', '--out', 'a'], o)).toBe(1)
    mkdirSync(join(r, 'b')); writeFileSync(join(r, 'b', 'kept.txt'), 'kept')
    expect(await run(['build', 'tidepool', '--out', 'b'], o)).toBe(1)
    expect(await run(['build', 'tidepool'], o)).toBe(1)
    expect(said.err.map(e => e.split('\n')[0])).toEqual(['portals/m.yaml is a members portal: this command builds the public view only', 'the out folder is not empty: b', 'build needs --out <an empty folder>'])
    expect(readdirSync(join(r, 'b'))).toEqual(['kept.txt'])
  })
  it('the refusal names the list entry that holds it by its line in the names file, never its words (0.4.0, the practice pilot)', async () => {
    const LIST = '# ours, never published\n\nAda Quillfeather\nWren Halvorsen\nnever: kelpwort\n'
    const one = repo({ tidepool: WALL({ headline: 'A morning with Wren Halvorsen' }) }), a = io(one)
    writeFileSync(join(one, 'names.txt'), LIST)
    expect(await run(['build', 'tidepool', '--out', 'out', '--names', 'names.txt'], a.io)).toBe(1)
    expect(a.said.err[0]).toMatch(/ \(the list's line 4\)\. Nothing is written\./)
    const two = repo({ tidepool: WALL({ headline: 'Wren Halvorsen and the kelpwort beds' }) }), b = io(two)
    writeFileSync(join(two, 'names.txt'), LIST)
    expect(await run(['build', 'tidepool', '--out', 'out', '--names', 'names.txt'], b.io)).toBe(1)
    expect(b.said.err[0]).toMatch(/ \(the list's lines 4 and 5\)\. Nothing is written\./)
    expect([...a.said.out, ...a.said.err, ...b.said.out, ...b.said.err].join('\n')).not.toMatch(/Wren|Halvorsen|kelpwort|Quillfeather/)
  })
  it('with a names list, a page that names somebody on it is not written, and neither the name nor the list is said', async () => {
    const r = repo({ tidepool: WALL({ headline: 'A morning with Wren Halvorsen' }) }), { io: o, said } = io(r)
    writeFileSync(join(r, 'names.txt'), '# ours, never published\nWren Halvorsen\n@quillon.example\n')
    expect(await run(['build', 'tidepool', '--out', 'out', '--names', 'names.txt'], o)).toBe(1)
    expect(existsSync(join(r, 'out', 'site', 'portal.html'))).toBe(false)
    expect([...said.out, ...said.err].join('\n')).not.toMatch(/Wren|Halvorsen|quillon|names\.txt/)
    expect(said.err[0]).toMatch(/would name somebody on the names list/)
    // which file and which kind of place, and how many; never the name (0.3.1, item B)
    expect(said.err[0]).toMatch(/^a page would name somebody on the names list: site\/portal\.html, in its words \(1\), in other attributes \(\d+\) \(the list's line 2\)\. Nothing is written\./)
  })
  it('0.4.0, the gate: a name in a file that is no page (the well-known file) refuses the build, and nothing is written, the out folder not made', async () => {
    const top = 'publication: at://did:web:wren-halvorsen.example/site.standard.publication/3kabcdefghij2\npublish: { url: https://tidepool.example }\n'
    const r = repo({ tidepool: WALL({ top }) }), { io: o, said } = io(r)
    writeFileSync(join(r, 'names.txt'), 'Wren Halvorsen\n')
    expect(await run(['build', 'tidepool', '--out', 'out', '--names', 'names.txt'], o)).toBe(1)
    expect(existsSync(join(r, 'out'))).toBe(false)
    expect(said.err[0]).toMatch(/^a page would name somebody on the names list: site\/\.well-known\/site\.standard\.publication, /)
    expect(said.err[0]).toMatch(/Nothing is written\./)
    expect([...said.out, ...said.err].join('\n')).not.toMatch(/Wren|Halvorsen/)
  })
  it('says a name in a link apart from one in the words, and counts each (0.3.1, item B)', async () => {
    const linked = WALL().replace('[{ title: Bring a bucket }]', '[{ title: Bring a bucket, href: "https://tidepool.example/wren-halvorsen" }, { title: Mend a net, href: "https://wren-halvorsen.example/" }]')
    const r = repo({ tidepool: linked }), { io: o, said } = io(r)
    writeFileSync(join(r, 'names.txt'), 'Wren Halvorsen\n')
    expect(await run(['build', 'tidepool', '--out', 'out', '--names', 'names.txt'], o)).toBe(1)
    expect(said.err[0]).toMatch(/^a page would name somebody on the names list: site\/portal\.html, in links \(2\) \(the list's line 1\)\. Nothing is written\./)
    expect(said.err[0]).not.toMatch(/in its words/)
    expect([...said.out, ...said.err].join('\n')).not.toMatch(/Wren|Halvorsen/)
  })
  it('says how many names the titles were checked against, a count only: an empty list is accepted and checks against none', async () => {
    const r = repo({ tidepool: WALL() }), { io: o, said } = io(r)
    writeFileSync(join(r, 'empty.txt'), '')
    writeFileSync(join(r, 'two.txt'), '# ours\nWren Halvorsen\n@quillon.example\n')
    expect(await run(['build', 'tidepool', '--out', 'a', '--names', 'empty.txt'], o)).toBe(0)
    expect(await run(['build', 'tidepool', '--out', 'b', '--names', 'two.txt'], o)).toBe(0)
    expect(await run(['build', 'tidepool', '--out', 'c'], o)).toBe(0)
    // a name of one word is not looked for: the line says how many were, and how many were left out, never which (p7D, 16 Dec 2026)
    writeFileSync(join(r, 'four.txt'), 'Wren Halvorsen\n@quillon.example\nWren\nHalvorsen\n')
    expect(await run(['build', 'tidepool', '--out', 'd', '--names', 'four.txt'], o)).toBe(0)
    // 0.4.0: never-show words are their own number, counts only (GATE.md part 2)
    writeFileSync(join(r, 'never.txt'), 'Wren Halvorsen\n@quillon.example\nnever: Tidewater\nnever: Saltmarsh Commons\n')
    expect(await run(['build', 'tidepool', '--out', 'e', '--names', 'never.txt'], o)).toBe(0)
    expect(said.out.filter(l => l.startsWith('titles and pages checked'))).toEqual([
      'titles and pages checked against 0 names from --names',
      'titles and pages checked against 2 names from --names',
      'titles and pages checked against 2 names from --names; 2 left out, as a name of one word is not looked for',
      'titles and pages checked against 2 names and 2 words that must never show, from --names',
    ])
    expect(said.out.join('\n')).not.toMatch(/Wren|Halvorsen|quillon|Tidewater|Saltmarsh/)
  })
  it('a names list that cannot be read stops the build', async () => {
    const r = repo({ tidepool: WALL() }), { io: o, said } = io(r)
    expect(await run(['build', 'tidepool', '--out', 'out', '--names', 'missing.txt'], o)).toBe(1)
    expect(said.err[0]).toMatch(/given with --names cannot be read/)
    expect(existsSync(join(r, 'out'))).toBe(false)
  })
})

describe('portals tile and publish', () => {
  it('a tile of a finished build is written into an empty folder, the containment sentence last', async () => {
    const r = repo({ tidepool: WALL() }), { io: o, said } = io(r)
    expect(await run(['build', 'tidepool', '--out', 'out'], o)).toBe(0)
    // the tile always needs --names (0.4.1, ruled B): an empty list says nobody is on it
    writeFileSync(join(r, 'nobody.txt'), '')
    expect(await run(['tile', 'out', '--out', 'tile', '--name', 'Tidepool Commons', '--names', 'nobody.txt'], o)).toBe(0)
    // a real build carries _headers, which a tile does not: left out, and said (it once refused every real build)
    expect(said.out).toContain('left out: _headers')
    expect(said.out.at(-1)).toBe(CONTAINMENT)
    expect(said.out).toContain('nothing is published, and no record is written to any account')
    expect(readdirSync(join(r, 'tile')).length).toBeGreaterThan(0)
  })
  it('0.4.0, the gate: with --names, a tile whose build or whose own name names somebody is refused, and nothing is written', async () => {
    const r = repo({ tidepool: WALL({ headline: 'A morning with Wren Halvorsen' }), calm: WALL() }), { io: o, said } = io(r)
    writeFileSync(join(r, 'names.txt'), 'Wren Halvorsen\n')
    expect(await run(['build', 'tidepool', '--out', 'named'], o)).toBe(0)
    expect(await run(['tile', 'named', '--out', 'tile', '--name', 'Tidepool Commons', '--names', 'names.txt'], o)).toBe(1)
    // the gate reads the files in the order of their paths: a static build's index.html is the first that names
    expect(said.err.at(-1)).toMatch(/^a page would name somebody on the names list: site\/index\.html, in its words \(1\)/)
    expect(existsSync(join(r, 'tile'))).toBe(false)
    expect(await run(['build', 'calm', '--out', 'calm'], o)).toBe(0)
    expect(await run(['tile', 'calm', '--out', 'tile', '--name', 'With Wren Halvorsen', '--names', 'names.txt'], o)).toBe(1)
    expect(said.err.at(-1)).toMatch(/^a page would name somebody on the names list: the tile's record\.json, /)
    expect(existsSync(join(r, 'tile'))).toBe(false)
    expect([...said.out, ...said.err].join('\n')).not.toMatch(/Wren|Halvorsen/)
    expect(await run(['tile', 'calm', '--out', 'tile', '--name', 'Tidepool Commons', '--names', 'names.txt'], o)).toBe(0)
    expect(readdirSync(join(r, 'tile')).sort()).toEqual(['blobs', 'record.json'])
  })
  it('publish says the record a publish would write, only as a dry run, and writes nothing', async () => {
    const r = repo({ tidepool: WALL({ publish: 'https://tidepool.example' }), bare: WALL() }), { io: o, said } = io(r)
    const before = walk(r)
    expect(await run(['publish', 'tidepool'], o)).toBe(1)
    expect(said.err[0]).toMatch(/this version does not publish/)
    expect(await run(['publish', 'tidepool', '--dry-run'], o)).toBe(0)
    expect(JSON.parse(said.out.find(l => l.startsWith('{'))!)).toEqual({ $type: 'site.standard.publication', url: 'https://tidepool.example', name: 'Tidepool Commons', description: 'What the tidepool keeps.', preferences: { showInDiscover: true } })
    expect(await run(['publish', 'bare', '--dry-run'], o)).toBe(1)
    expect(said.err.at(-1)).toMatch(/names no address to publish at/)
    expect(walk(r)).toEqual(before)
  })
  it('an unknown command or flag is refused with the usage', async () => {
    const r = repo({}), { io: o, said } = io(r)
    expect(await run(['serve'], o)).toBe(2)
    expect(await run(['build', 'x', '--out', 'o', '--colour', 'red'], o)).toBe(1)
    expect(await run([], o)).toBe(2)
    expect(said.err[0]).toBe(`no command "serve"\n${USAGE}`)
    expect(said.err[1]).toBe(`unknown flag --colour\n${USAGE}`)
  })
})

describe('the command\'s own account reader, on the shared core', () => {
  const DID = 'did:plc:abcdefghijklmnopqrstuvwx'
  const answer = (doc: unknown) => async () => new Response(JSON.stringify(doc), { status: 200, headers: { 'content-type': 'application/json' } })
  const PUBLIC = async () => ['93.184.216.34']
  const doc = (o: { id?: string; pds?: string } = {}) => ({ id: o.id ?? DID, service: [{ id: '#atproto_pds', type: 'AtprotoPersonalDataServer', serviceEndpoint: o.pds ?? 'https://pds.tidepool.example/' }] })
  const guard = { fetch: (() => { throw new Error('the guard\'s fetch is never used: the core connects by itself') }) as unknown as typeof fetch }
  it('a DID is read to its PDS from the PLC directory, through the core\'s guards', async () => {
    expect(await accountReader({ fetchImpl: answer(doc()), lookup: PUBLIC }).resolveDid(DID, guard)).toEqual({ pds: 'https://pds.tidepool.example' })
  })
  it('refuses a document for another DID, a PDS that is not public https, a host that is not public, and a DID it cannot resolve', async () => {
    const said = async (d: unknown, lookup = PUBLIC, did = DID) => { const r = await accountReader({ fetchImpl: answer(d), lookup }).resolveDid(did, guard); return 'problem' in r ? r.problem : 'read' }
    expect(await said(doc({ id: 'did:plc:zzzzzzzzzzzzzzzzzzzzzzzz' }))).toMatch(/for another DID/)
    expect(await said(doc({ pds: 'http://pds.tidepool.example' }))).toMatch(/not a public https address/)
    expect(await said(doc({ pds: 'https://localhost' }))).toMatch(/not a public https address/)
    expect(await said(doc(), async () => ['10.0.0.7'])).toMatch(/Not read: plc\.directory does not resolve to a public address/)
    expect(await said(doc(), PUBLIC, 'did:key:z6Mk')).toMatch(/not a did:plc or did:web/)
  })
  it('a JSON answer is handed back, and bytes with the type the answer says', async () => {
    const reader = accountReader({ fetchImpl: answer({ records: [] }), lookup: PUBLIC })
    expect(await reader.json('https://pds.tidepool.example/xrpc/x', guard, { maxBytes: 1024 })).toEqual({ json: { records: [] } })
    expect(await reader.json('http://pds.tidepool.example/xrpc/x', guard, { maxBytes: 1024 })).toEqual({ problem: 'Not read: pds.tidepool.example is not a public https address.' })
    const got = await accountReader({ fetchImpl: async () => new Response(new Uint8Array([1, 2, 3]), { status: 200, headers: { 'content-type': 'image/png' } }), lookup: PUBLIC }).bytes!('https://pds.tidepool.example/blob', guard, { maxBytes: 1024 })
    expect(got).toEqual({ bytes: new Uint8Array([1, 2, 3]), type: 'image/png' })
  })
})

describe('the leave-off list, with or without an index (A LEAVE-OFF FAULT, 17 Dec 2026)', () => {
  const FILE = 'portal: 2\nstarter: network\ntheme: linen\ncopy: { title: Tidepool, headline: H. }\nleave_off: "https://tide.example/leave-off"\nboards:\n  - kind: networks\n    heading: Near us\n    source: { list: [{ title: Kelp Commons, href: "https://kelp.example", read: "2026-12-01" }, { title: Marsh Hall, href: "https://marsh.example", read: "2026-12-01" }] }\n'
  const folder = () => {
    const d = mkdtempSync(join(tmpdir(), 'portals-lo-')); mkdirSync(join(d, 'portals'))
    writeFileSync(join(d, 'portals', 'tidepool.yaml'), FILE); writeFileSync(join(d, 'names.txt'), '')
    writeFileSync(join(d, 'off.json'), JSON.stringify({ dids: [], sites: ['https://marsh.example'] }))
    writeFileSync(join(d, 'none.json'), JSON.stringify({ dids: [], sites: [] }))
    return d
  }
  it('a group on the list given is left off with no --index: its item is not drawn, nor in any file', async () => {
    const d = folder(), { io: o, said } = io(d)
    expect(await run(['build', 'tidepool', '--out', 'out', '--names', 'names.txt', '--leave-off', 'off.json'], o), said.err.join('\n')).toBe(0)
    const all = listFiles(join(d, 'out')).map(f => readFileSync(join(d, 'out', f), 'utf8')).join('\n')
    expect(all).toContain('Kelp Commons')
    expect(all).not.toContain('Marsh Hall')
    expect(all).not.toContain('marsh.example')
  })
  it('a public build that draws groups read from their pages, with no list given, is refused, nothing written; an empty list is a list; a preview is built', async () => {
    const d = folder(), { io: o, said } = io(d)
    expect(await run(['build', 'tidepool', '--out', 'out', '--names', 'names.txt'], o)).toBe(1)
    expect(said.err.join('\n')).toContain('needs the list of who asked to be left off (--leave-off)')
    expect(existsSync(join(d, 'out'))).toBe(false)
    expect(await run(['build', 'tidepool', '--out', 'out2', '--names', 'names.txt', '--leave-off', 'none.json'], io(d).io)).toBe(0)
    expect(await run(['build', 'tidepool', '--out', 'out3', '--names', 'names.txt', '--preview'], io(d).io)).toBe(0)
  })
})

describe('0.1.1: every starter the command offers, new then the line it prints, run as printed in an empty folder', () => {
  const DID = 'did:plc:abcdefghijklmnopqrstuvwx'
  const printed = (out: string[]) => out[out.indexOf('build it with:') + 1]!.trim()
  /** The printed line as a command's arguments, its placeholders given invented folders. */
  const argv = (line: string, give: Record<string, string> = {}) => { let l = line; for (const [k, v] of Object.entries(give)) l = l.replace(k, v); expect(l).not.toMatch(/<[^>]+>/); return l.split(' ').slice(1) }
  const empty = () => mkdtempSync(join(tmpdir(), 'portals-qs-'))
  /** An invented index snapshot that holds nothing, and a keeper's leave-off list that asks for nothing. */
  // read on the test's own clock, the one the command is given (it reads a snapshot's age by it: swarm F3, 2)
  const index = () => { const d = empty(); writeFileSync(join(d, 'snapshot.json'), JSON.stringify({ readAt: '2026-12-16T00:00:00.000Z', accounts: [], files: {} })); return d }
  const leaveOff = () => { const f = join(empty(), 'leave-off.json'); writeFileSync(f, JSON.stringify({ dids: [], sites: [] })); return f }
  /** An invented account with no notes and no profile: its DID document and an empty PDS. */
  const account = { lookup: async () => ['93.184.216.34'], fetchImpl: (async (url: string) => {
    const u = new URL(url), json = (v: unknown) => new Response(JSON.stringify(v), { status: 200, headers: { 'content-type': 'application/json' } })
    if (u.hostname === 'plc.directory') return json({ id: DID, service: [{ id: '#atproto_pds', type: 'AtprotoPersonalDataServer', serviceEndpoint: 'https://pds.tidepool.example' }] })
    if (u.pathname.endsWith('describeRepo')) return json({ did: DID, collections: [] })
    // one record by its key, as a PDS answers it: none here, so 400 (0.4.3, seat 043b)
    if (u.pathname.endsWith('getRecord')) return new Response(JSON.stringify({ error: 'RecordNotFound' }), { status: 400, headers: { 'content-type': 'application/json' } })
    return json({ records: [] })
  }) as never }
  const quick = async (d: string, argvNew: string[], give: Record<string, string> = {}, more: Partial<Io> = {}) => {
    const { io: o, said } = io(d)
    Object.assign(o, more)
    expect(await run(argvNew, o), said.err.join('\n')).toBe(0)
    writeFileSync(join(d, 'names.txt'), '')
    const line = printed(said.out)
    const code = await run(argv(line, give), o)
    return { code, said, line }
  }

  describe('a picture the file names is carried into the build, through the gate (6.2)', () => {
    const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4])
    const FILE = (image: string) => `portal: 2\nstarter: group\ntheme: linen\ncopy: { title: Tidepool, headline: H. }\nboards:\n  - kind: picture\n    source: { list: [{ image: "${image}", caption: The north beds in spring. }] }\n`
    const folder = (image: string, bytes?: Uint8Array) => {
      const d = empty(); mkdirSync(join(d, 'portals')); mkdirSync(join(d, 'pictures'))
      writeFileSync(join(d, 'portals', 'tidepool.yaml'), FILE(image)); writeFileSync(join(d, 'names.txt'), '')
      if (bytes) writeFileSync(join(d, image), bytes)
      return d
    }
    const build = async (d: string) => { const { io: o, said } = io(d); const code = await run(['build', 'tidepool', '--out', 'out', '--names', 'names.txt'], o); return { code, said } }
    it('the copy is in the build, named by the sha256 of its bytes, the page names it, and the build line counts it as not read', async () => {
      const d = folder('pictures/garden.png', PNG), { code, said } = await build(d)
      expect(code, said.err.join('\n')).toBe(0)
      const sha = createHash('sha256').update(PNG).digest('hex')
      expect(readFileSync(join(d, 'out', 'site', 'previews', `${sha}.png`))).toEqual(Buffer.from(PNG))
      const page = readFileSync(join(d, 'out', 'site', 'index.html'), 'utf8')
      expect(page).toContain(`src="previews/${sha}.png"`)
      expect(page).not.toContain('pictures/garden.png')
      expect(said.out).toContain('1 file not read by the names check: it is not text (a picture, or words in another encoding)')
    })
    it('a missing file, one whose bytes are no picture, and one over the bound are each refused at the file\'s line, nothing written', async () => {
      const over = new Uint8Array(512 * 1024 + 1); over.set(PNG)
      for (const [d, why] of [[folder('pictures/garden.png'), 'cannot be read'], [folder('pictures/garden.png', new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>')), 'not a png'], [folder('pictures/garden.png', over), 'more than']] as const) {
        const { code, said } = await build(d)
        expect(code, why).toBe(1)
        expect(said.err.join('\n'), why).toContain('boards[0].source.list[0].image')
        expect(said.err.join('\n'), why).toContain(why)
        expect(existsSync(join(d, 'out', 'site')), why).toBe(false)
      }
    })
    it('an svg and a path out of the folder are refused when the file is read', async () => {
      for (const [image, why] of [['pictures/garden.svg', 'never .svg'], ['../garden.png', 'must be a path inside the repo']] as const) {
        const { code, said } = await build(folder(image))
        expect(code, image).toBe(1)
        expect(said.err.join('\n'), image).toContain(why)
      }
    })
  })
  it('the command passes the build its day: a calendar counts what is coming from today, not the machine\'s clock (6.3)', async () => {
    const d = empty(); mkdirSync(join(d, 'portals'))
    writeFileSync(join(d, 'portals', 'tidepool.yaml'), 'portal: 2\nstarter: network\ntheme: linen\ncopy: { title: Tidepool, headline: H. }\nboards:\n  - kind: calendar\n    source: { calendar: "https://cal.tidepool.example/a.ics" }\n')
    writeFileSync(join(d, 'names.txt'), '')
    const ICS = ['BEGIN:VCALENDAR', 'BEGIN:VEVENT', 'SUMMARY:The day before', 'DTSTART;VALUE=DATE:20261215', 'END:VEVENT', 'BEGIN:VEVENT', 'SUMMARY:The day itself', 'DTSTART;VALUE=DATE:20261216', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n')
    const { io: o, said } = io(d); o.reader = { fetchImpl: (async () => new Response(ICS, { status: 200 })) as never, lookup: async () => ['93.184.216.34'] }
    vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2031-06-01T00:00:00Z'))
    try { expect(await run(['build', 'tidepool', '--out', 'out', '--names', 'names.txt', '--preview'], o), said.err.join('\n')).toBe(0) } finally { vi.useRealTimers() }
    const page = readFileSync(join(d, 'out', 'site', 'index.html'), 'utf8')
    expect(page).toContain('The day itself')
    expect(page).not.toContain('The day before')
  })
  it('the build line says how many files the names check did not read, not being text: a dataset\'s picture (p7D, 17 Dec 2026)', async () => {
    const d = empty(); mkdirSync(join(d, 'portals'))
    writeFileSync(join(d, 'portals', 'tidepool.yaml'), `portal: 2\nstarter: group\nabout: "${DID}"\ntheme: linen\ncopy: { title: Tidepool, headline: H. }\nboards:\n  - kind: cards\n    heading: Datasets\n    source: { account: { did: "${DID}", reads: datasets, limit: 6 } }\n`)
    writeFileSync(join(d, 'names.txt'), '')
    const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 7, 7, 7])
    const pictured = { lookup: account.lookup, fetchImpl: (async (url: string) => {
      const u = new URL(url), json = (v: unknown) => new Response(JSON.stringify(v), { status: 200, headers: { 'content-type': 'application/json' } })
      if (u.hostname === 'plc.directory') return json({ id: DID, service: [{ id: '#atproto_pds', type: 'AtprotoPersonalDataServer', serviceEndpoint: 'https://pds.tidepool.example' }] })
      if (u.hostname === 'img.tidepool.example') return new Response(PNG, { status: 200, headers: { 'content-type': 'image/png' } })
      if (u.pathname.endsWith('describeRepo')) return json({ did: DID, collections: ['cx.vmx.matadisco'] })
      if (u.pathname.endsWith('getRecord')) return new Response(JSON.stringify({ error: 'RecordNotFound' }), { status: 400, headers: { 'content-type': 'application/json' } })
      if (u.searchParams.get('collection') === 'cx.vmx.matadisco') return json({ records: [{ uri: `at://${DID}/cx.vmx.matadisco/0`, value: { $type: 'cx.vmx.matadisco', resource: 'https://data.tidepool.example/seeds.json', publishedAt: '2026-11-20T09:30:00Z', preview: { mimeType: 'image/png', url: 'https://img.tidepool.example/seeds.png' } } }] })
      return json({ records: [] })
    }) as never }
    const { io: o, said } = io(d); Object.assign(o, { reader: pictured })
    expect(await run(['build', 'tidepool', '--out', 'out', '--names', 'names.txt', '--preview'], o), said.err.join('\n')).toBe(0)
    expect(said.out).toContain('1 file not read by the names check: it is not text (a picture, or words in another encoding)')
  })
  it('library: the line builds a page with nothing else, its empty boards left out and said', async () => {
    const d = empty(), { code, said, line } = await quick(d, ['new', 'tidepool', '--starter', 'library'])
    expect(line).toBe('portals build tidepool --out site --names names.txt --preview')
    expect(readFileSync(join(d, 'site', 'site', 'portal.html'), 'utf8')).toContain('wall-preview-mark')
    expect(code, said.err.join('\n')).toBe(0)
    expect(existsSync(join(d, 'site', 'site', 'index.html'))).toBe(true)
    expect(said.err.some(l => /had nothing to show, and is left out/.test(l))).toBe(true)
  })
  it('collection: the line is a preview with no index, and builds; the boards that read the index are left out and said (Catalunya 13)', async () => {
    const d = empty(), { code, said, line } = await quick(d, ['new', 'tidepool', '--starter', 'collection'])
    expect(line).toBe('portals build tidepool --out site --names names.txt --preview')
    expect(code, said.err.join('\n')).toBe(0)
    expect(said.err.some(l => /3 boards read the network's index, which this preview was not given \(--index\), and are left out: board 1, board 2, board 3; a public build refuses them without it/.test(l)), said.err.join('\n')).toBe(true)
    expect(said.out).toContain('Its boards that read the network\'s index are drawn with --index <the index folder>, which a public build needs.')
    for (const l of said.err.filter(x => x.startsWith('note: '))) expect(l.split('portals/tidepool.yaml').length - 1, `named once: ${l}`).toBeLessThanOrEqual(1)
    expect(said.err.some(l => l.startsWith('note: portals/tidepool.yaml: 3 boards read the network')), said.err.join('\n')).toBe(true)
    const { io: o, said: s2 } = io(d)
    expect(await run(['build', 'tidepool', '--out', 'public', '--names', 'names.txt'], o)).toBe(1)
    // no leave_off and no index: one sentence says both (F1 on H, ruled 17 Dec 2026), before anything is read
    expect(s2.err[0]).toMatch(/has no leave_off: .*; and it reads the network's index, which this build was not given \(--index; .*: give leave_off in the file and the index, or build a preview/)
    expect(said.out).toContain('Before it is published, give leave_off in the file the address of a page where a group can ask not to be shown.')
  })
  it('network: the line names --index and --leave-off, builds with both, and says what publishing still needs', async () => {
    const d = empty(), { code, said, line } = await quick(d, ['new', 'tidepool', '--starter', 'network'], { '<the index folder>': index(), '<the leave-off list>': leaveOff() })
    expect(line).toBe('portals build tidepool --out site --names names.txt --index <the index folder> --leave-off <the leave-off list> --preview')
    expect(code, said.err.join('\n')).toBe(0)
    expect(said.out).toContain('Before it is published, give leave_off in the file the address of a page where a group can ask not to be shown.')
  })
  it('a build says where the starter\'s own words are still in the file, by place, never the words; `new` says they are there (0.4.1, E)', async () => {
    const d = empty(), { io: o, said } = io(d)
    expect(await run(['new', 'tidepool', '--starter', 'library'], o)).toBe(0)
    expect(said.out.some(l => /Its words a page shows .* are the starter's own, for the group to write over/.test(l)), said.out.join('\n')).toBe(true)
    writeFileSync(join(d, 'names.txt'), '')
    const left = async () => {
      const { io: b, said: s } = io(d)
      expect(await run(['build', 'tidepool', '--out', mkdtempSync(join(tmpdir(), 'e-out-')), '--names', 'names.txt', '--preview'], b), s.err.join('\n')).toBe(0)
      const line = [...s.out, ...s.err].find(l => /still holds the starter's words in/.test(l))
      return line
    }
    const first = await left()
    expect(first).toMatch(/still holds the starter's words in (\d+) places(, the first five: | \()copy\.eyebrow, copy\.headline, /)
    expect(first).not.toContain('One sentence')
    const n = Number(/in (\d+) places/.exec(first!)![1])
    const file = join(d, 'portals', 'tidepool.yaml')
    writeFileSync(file, readFileSync(file, 'utf8').replace('"One sentence: what this group knows, and who keeps it."', '"Seeds the valley keeps."'))
    const second = await left()
    expect(second).toMatch(new RegExp(`in ${n - 1} place`))
    expect(second).not.toContain('copy.headline')
  })
  it('network: a public build of a page that draws groups with no leave_off is refused, nothing written; its preview is built (0.4.1, H)', async () => {
    const d = empty(), { line } = await quick(d, ['new', 'tidepool', '--starter', 'network'], { '<the index folder>': index(), '<the leave-off list>': leaveOff() })
    const { io: o, said } = io(d)
    const pub = argv(line, { '<the index folder>': index(), '<the leave-off list>': leaveOff() }).filter(a => a !== '--preview').map(a => a === 'site' ? 'public' : a)
    expect(await run(pub, o)).toBe(1)
    expect(said.err.join('\n')).toContain('has no leave_off: the page says no way to be left off, so it is not built for the public: give leave_off in the file, or build a preview (--preview)')
    expect(existsSync(join(d, 'public'))).toBe(false)
  })
  it('group with --account: the line builds a preview; a public build says what the account lacks and names --preview', async () => {
    const d = empty(), { code, said, line } = await quick(d, ['new', 'tidepool', '--starter', 'group', '--account', DID], {}, { reader: account })
    expect(line).toBe('portals build tidepool --out site --names names.txt --preview')
    expect(code, said.err.join('\n')).toBe(0)
    expect(said.out.some(l => l.startsWith('A public build needs a name on the account: the organisation\'s profile record, which org-os publishes, or else a display name on its ordinary profile'))).toBe(true)
    const { io: o, said: s2 } = io(d); o.reader = account
    expect(await run(['build', 'tidepool', '--out', 'public', '--names', 'names.txt'], o)).toBe(1)
    expect(s2.err[0]).toContain('set a display name on the account, or publish an organisation\'s profile record (org-os publishes one); --preview builds the page without it')
  })
  it('network: a preview without --index is built, its index boards and its opening left out and said; a public build refuses (Catalunya 13)', async () => {
    const d = empty(), { io: o, said } = io(d)
    expect(await run(['new', 'tidepool', '--starter', 'network'], o)).toBe(0)
    writeFileSync(join(d, 'names.txt'), '')
    expect(await run(['build', 'tidepool', '--out', 'site', '--names', 'names.txt', '--leave-off', leaveOff(), '--preview'], o), said.err.join('\n')).toBe(0)
    expect(said.err.some(l => /boards? reads? the network's index, which this preview was not given \(--index\), and (is|are) left out: /.test(l)), said.err.join('\n')).toBe(true)
    const { io: o2, said: s2 } = io(d)
    expect(await run(['build', 'tidepool', '--out', 'public', '--names', 'names.txt', '--leave-off', leaveOff()], o2)).toBe(1)
    expect(s2.err[0]).toMatch(/--index/)
  })
  it('every starter\'s line builds a preview, and new says how the public build is asked for (0.3.1, item G)', async () => {
    for (const [starter, give] of [['library', {}], ['collection', {}], ['network', { '<the index folder>': index(), '<the leave-off list>': leaveOff() }]] as const) {
      const d = empty(), { said, line } = await quick(d, ['new', 'tidepool', '--starter', starter], give)
      expect(line.endsWith(' --preview'), starter).toBe(true)
      expect(said.out, starter).toContain('This builds a preview, marked on its page and never published; the public build is the same line without --preview.')
    }
  })
  it('the group and collection starters carry the leave_off line, commented, and new says what a public build needs, after the preview line (p89, ruled 17 Dec 2026)', () => {
    const SAYS = 'Before it is published, give leave_off in the file the address of a page where a group can ask not to be shown.'
    for (const f of ['group', 'collection', 'network']) expect(readFileSync(join(import.meta.dirname, '..', '..', 'starters', `${f}.yaml`), 'utf8'), f).toMatch(/^# leave_off: "https:\/\/…" +# the page where a group asks not to be shown; a page that draws groups needs it to be published$/m)
    for (const [starter, o] of [['group', { repo: '.' }], ['collection', {}], ['network', {}]] as const) {
      const { then } = buildLine('tidepool', starter, o)
      expect(then, starter).toContain(SAYS)
      expect(then.indexOf('This builds a preview, marked on its page and never published; the public build is the same line without --preview.'), starter).toBeLessThan(then.indexOf(SAYS))
    }
    expect(buildLine('tidepool', 'group', { account: DID }).then).not.toContain(SAYS)
  })
  it('project, and group without --account: new refuses them in a folder that is not named an org-os instance', async () => {
    for (const argvNew of [['new', 'tidepool', '--starter', 'project'], ['new', 'tidepool', '--starter', 'group']]) {
      const d = empty(), { io: o, said } = io(d)
      expect(await run(argvNew, o)).toBe(1)
      expect(said.err[0]).toMatch(/reads an org-os instance.*: give --repo <its folder>/)
      expect(existsSync(join(d, 'portals'))).toBe(false)
    }
  })
  it('project with --repo: the line builds once the file names its repository, the standing board left out where there is no project record', async () => {
    const inst = empty(), d = empty()
    const github = (async (url: string) => { const u = new URL(url); return u.pathname === '/repos/owner/tidepool' ? new Response(JSON.stringify({ private: false, html_url: 'https://github.com/owner/tidepool', full_name: 'owner/tidepool', license: { spdx_id: 'MIT' } }), { status: 200 }) : new Response('{}', { status: 404 }) }) as unknown as typeof fetch
    const { code, said, line } = await quick(d, ['new', 'tidepool', '--starter', 'project', '--repo', inst], {}, { reader: { fetchImpl: github as never, lookup: async () => ['93.184.216.34'] } })
    expect(line).toBe(`portals build tidepool --out site --names names.txt --repo ${inst} --preview`)
    expect(said.out).toContain('Name the project\'s public repository in the file\'s repository board before you build.')
    expect(code, said.err.join('\n')).toBe(0)
    expect(said.err.some(l => /reads data\/development\.yaml, which this folder does not hold, and is left out/.test(l))).toBe(true)
    // the board left out draws none of its words, so none is counted as the starter's still on the page (swarm G1 3)
    const left = said.out.find(l => /still holds the starter's words/.test(l)) ?? ''
    const project = readFileSync(new URL('../../starters/project.yaml', import.meta.url), 'utf8')
    const all = starterWordsLeft(readFileSync(join(existsSync(join(d, 'portals', 'tidepool.yaml')) ? d : inst, 'portals', 'tidepool.yaml'), 'utf8'), [project])
    expect(all.some(p => p.startsWith('boards[1].')), 'the standing board is boards[1]').toBe(true)
    expect(left, left).toContain(`in ${all.filter(p => !p.startsWith('boards[1].')).length} places`)
  })
  it('a line run before names.txt is written says what to write', async () => {
    const d = empty(), { io: o, said } = io(d)
    expect(await run(['new', 'tidepool', '--starter', 'library'], o)).toBe(0)
    expect(await run(argv(printed(said.out)), o)).toBe(1)
    expect(said.err[0]).toMatch(/cannot be read \(.*names\.txt\): write it first, one name or @handle a line/)
  })
})
