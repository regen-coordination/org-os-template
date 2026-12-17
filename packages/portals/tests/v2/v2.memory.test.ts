import { readdirSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { run, type Io } from '@org-os/portals/cli'
import { buildSite } from '@org-os/portals/build'
import { engineWriter, memoryFolder } from '@org-os/portals/site'
import { parseWallConfig, type WallConfig } from '@org-os/portals/shape'
import type { AccountReader } from '@org-os/portals/sources/account'
import { buildInMemory, sha256 } from '../../src/memory.ts'
import { shippedOf } from '../../src/shipped.ts'
import { DISK } from '../../src/disk.ts'
import { nodeReached } from './graph.ts'
import { mkdtempSync } from './made.ts'

/** 0.2.0, item 7: a wall's static page made in memory is the page `portals build` writes, file for file and byte for byte,
 *  each file's sha256 taken by Web Crypto. Every group, account, host, note and picture here is invented; nothing is sent. */
const ROOT = fileURLToPath(new URL('../..', import.meta.url))
const asset = (path: string) => readFile(join(ROOT, 'assets', path)).then(b => new Uint8Array(b))
const walk = (dir: string, rel = ''): string[] => readdirSync(join(dir, rel), { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(dir, `${rel}${e.name}/`) : [`${rel}${e.name}`])
const offline = (() => { throw new Error('the engine fetched: it reads only through the reader it is handed') }) as unknown as typeof fetch

/** Each file of a built folder, by its path under site/, and the sha256 of its bytes. */
async function onDisk(out: string): Promise<Record<string, string>> {
  const site = join(out, 'site'), got: Record<string, string> = {}
  for (const f of walk(site).sort()) got[f] = await sha256(new Uint8Array(readFileSync(join(site, f))))
  return got
}
async function inMemory(files: Map<string, Uint8Array>): Promise<Record<string, string>> {
  const got: Record<string, string> = {}
  for (const f of [...files.keys()].sort()) got[f] = await sha256(files.get(f)!)
  return got
}

const DID = `did:plc:${'memorytest'.padEnd(24, 'a')}`, PDS = 'https://pds.example.org', KB = 'org.example.seeds.kb'
const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 7, 7, 7])
const note = (id: string, o: object = {}) => ({ id, title: `Note ${id}`, public_use: 'reviewed-for-explanation', maturity: 'reviewed', last_reviewed: '2026-11-20', ...o })
const HELD: Record<string, Record<string, unknown>[]> = {
  'app.certified.actor.organization': [{ displayName: 'Example Seed Library' }],
  [`${KB}.resource`]: [note('a', { domain: 'soil' }), note('b', { domain: 'soil', last_reviewed: '2026-12-01' }), note('q', { domain: 'soil', title: 'Ada Quillfeather speaks' }), note('c', { domain: 'seed' })],
  'cx.vmx.matadisco': [
    { $type: 'cx.vmx.matadisco', resource: 'https://data.example.org/seeds.json', publishedAt: '2026-11-20T09:30:00Z', preview: { mimeType: 'image/png', url: 'https://img.example.org/seeds.png' } },
    { $type: 'cx.vmx.matadisco', resource: 'https://data.example.org/soil.json', publishedAt: '2026-03-15T00:00:00Z' },
  ],
}
/** An invented reader of the group's own server, with a picture to read. */
const reader: AccountReader = {
  async resolveDid(did) { return did === DID ? { pds: PDS } : { problem: 'Not read: no such account.' } },
  async json(url) {
    const u = new URL(url), q = u.searchParams
    if (u.pathname.endsWith('describeRepo')) return { json: { did: DID, collections: Object.keys(HELD) } }
    const c = q.get('collection')!, from = Number(q.get('cursor') ?? 0), n = Number(q.get('limit')), rows = HELD[c] ?? []
    return { json: { records: rows.slice(from, from + n).map((value, i) => ({ uri: `at://${DID}/${c}/${from + i}`, value })), ...(from + n < rows.length ? { cursor: String(from + n) } : {}) } }
  },
  async bytes(url) { return url === 'https://img.example.org/seeds.png' ? { bytes: PNG, type: 'image/png' } : { problem: 'Not read.' } },
  pageLimit: 100, listMaxBytes: 1024 * 1024,
}
const noAda = () => (t: string | undefined) => !/quillfeather/i.test(t ?? '')
const ACCOUNT_WALL = (publish = false) => `portal: 2
starter: group
about: "${DID}"
theme: meadow
mode: dark
${publish ? 'publish: { target: github-pages, repo: example/site, url: "https://seeds.example.org/" }\n' : ''}copy: { title: Example Seed Library, headline: "What the library keeps & shares." }
boards:
  - kind: collections
    heading: What it knows
    page: true
    source: { account: { did: "${DID}", subjects: 1, limit: 1 } }
  - kind: notes
    heading: Its notes
    page: true
    source: { account: { did: "${DID}", limit: 1 } }
  - kind: cards
    heading: Datasets
    source: { account: { did: "${DID}", reads: datasets, limit: 6 } }
  - { kind: joining, source: { list: [{ title: Bring a bucket }] } }
`

/** The Hub's build of a look (buildSite with the engine's static writer, into its folder), and the command's build in memory. */
async function both(wall: WallConfig, preview: boolean) {
  const repo = mkdtempSync(join(tmpdir(), 'memory-')), folder = memoryFolder()
  const disk = await buildSite({ repo, wall, audience: 'public', preview, folder, writer: engineWriter({ folder, audience: 'public', preview, static: true, check: () => {} }), fetch: offline, reader, static: true, names: noAda })
  // the same check the disk build is handed above, which refuses nothing: a page of notes is never built in memory with none
  const mem = await buildInMemory({ repo, wall, preview, fetch: offline, reader, names: noAda, disk: DISK, asset, check: () => {} })
  return { disk: await inMemory(new Map([...folder.files].filter(([p]) => p.startsWith('site/')).map(([p, b]) => [p.slice('site/'.length), b]))), mem: await inMemory(mem.files), said: [disk.warnings, mem.warnings] }
}

describe('a page made in memory is the page the build writes (item 7)', () => {
  it('an account\'s page, public, with board pages, a dataset\'s picture, the look\'s dark half, its arrangement and Explore lines', async () => {
    const { disk, mem, said } = await both(parseWallConfig(ACCOUNT_WALL(true), 'seeds'), false)
    expect(Object.keys(disk)).toEqual(expect.arrayContaining(['index.html', 'portal.html', 'portal-arrangement.yaml', 'assets/wall.css', 'robots.txt', '_headers']))
    expect(Object.keys(disk).filter(f => f.startsWith('previews/'))).toHaveLength(1)
    expect(Object.keys(disk).filter(f => /^board-\d+\.html$/.test(f)).length).toBeGreaterThanOrEqual(2)
    expect(Object.keys(disk).filter(f => /OFL-.*\.txt$/.test(f)).length).toBeGreaterThan(0)
    expect(mem).toEqual(disk)
    expect(said[1]).toEqual(said[0])
  })

  it('the same account as a preview: no arrangement, no Explore lines, the members\' headers and robots', async () => {
    const { disk, mem } = await both(parseWallConfig(ACCOUNT_WALL(true), 'seeds'), true)
    expect(Object.keys(disk)).not.toContain('portal-arrangement.yaml')
    expect(mem).toEqual(disk)
  })

  it('a page the command builds from a folder: the same files, by `portals build` itself', async () => {
    const r = mkdtempSync(join(tmpdir(), 'memory-cli-')), text = `portal: 2
starter: library
theme: atlas
publish: { target: github-pages, repo: tidepool/site, url: "https://tidepool.example.org/" }
copy: { title: Tidepool Commons, headline: What the tidepool keeps. }
boards:
  - { kind: joining, source: { list: [{ title: Bring a bucket }, { title: Count the crabs }] } }
`
    mkdirSync(join(r, 'portals')); writeFileSync(join(r, 'portals', 'tidepool.yaml'), text)
    const io: Io = { out: () => {}, err: () => {}, cwd: r, now: () => '2026-12-16T00:00:00.000Z' }
    for (const preview of [false, true]) {
      const out = preview ? 'preview' : 'public'
      expect(await run(['build', 'tidepool', '--out', out, ...(preview ? ['--preview'] : [])], io)).toBe(0)
      const mem = await buildInMemory({ repo: r, wall: parseWallConfig(text, 'tidepool'), preview, fetch: offline, reader, disk: DISK, asset })
      expect(await inMemory(mem.files), out).toEqual(await onDisk(join(r, out)))
    }
  })

  it('a check that refuses a page refuses it in memory too, and nothing is made', async () => {
    const wall = parseWallConfig(ACCOUNT_WALL(), 'seeds')
    await expect(buildInMemory({ wall, preview: false, fetch: offline, reader, names: noAda, asset, check: html => { if (html.includes('Note a')) throw new Error('a page would name somebody') } })).rejects.toThrow('a page would name somebody')
  })

  it('reaches nothing of Node, and is in the browser entry', async () => {
    expect(nodeReached(ROOT, ['src/memory.ts']).tainted).toEqual([])
    const browser = await import('../../src/browser.ts') as Record<string, unknown>
    expect(typeof browser.buildInMemory).toBe('function')
  })
})

describe('a picture the file names, in a build that reads no folder (a browser\'s, 6.2)', () => {
  it('draws the caption and no picture, and writes no copy', async () => {
    const wall = parseWallConfig('portal: 2\nstarter: group\ntheme: linen\ncopy: { title: Example Seed Library, headline: H. }\nboards:\n  - kind: picture\n    source: { list: [{ image: pictures/beds.png, caption: The north beds in spring. }] }\n', 'seeds')
    const mem = await buildInMemory({ wall, preview: false, fetch: offline, reader, names: noAda, asset, check: () => {} })
    const page = new TextDecoder().decode(mem.files.get('portal.html'))
    expect(page).toContain('The north beds in spring.')
    expect(page).not.toMatch(/<img/)
    expect([...mem.files.keys()].filter(k => k.startsWith('previews/'))).toEqual([])
  })
})

describe('what the package ships, by hash (0.4.0, condition A)', () => {
  it('every file the in-memory build marks as shipped is one the Hub\'s gate is handed, in each of the six looks', async () => {
    const all = await shippedOf(asset)
    for (const theme of ['linen', 'atlas', 'meadow', 'commons', 'evening', 'refi']) {
      const wall = parseWallConfig(`portal: 2\nstarter: project\ntheme: ${theme}\ncopy: { title: Tidepool, headline: H. }\nboards:\n  - kind: offer\n    source: { list: [{ title: Bring a bucket }] }\n`, 'tidepool')
      const { shipped } = await buildInMemory({ wall, preview: false, fetch: offline, reader: {} as AccountReader, asset })
      expect(shipped.size, theme).toBeGreaterThan(0)
      for (const h of shipped) expect(all.has(h), `${theme}: ${h}`).toBe(true)
    }
  })
})
