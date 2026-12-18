import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parseWallConfig } from '@org-os/portals/shape'
import { buildWall } from '@org-os/portals/wall'
import { openIndex, INDEX_MADE } from '../../src/sources/index.ts'
import { networkLinks } from '../../src/sources/link-state.js'
import { mkdtempSync } from './made.ts'

/** A snapshot made before the index wrote links/state.json draws no tie (0.4.2, one membership rule): its map loses its
 *  ties and its networks board its memberships. The build SAYS so, by the board's place, with the index command that
 *  writes them (p7D, 18 Dec 2026, '0.4.2 at 76a80595, READ BY ME' (A)); a page never quietly loses a board's content.
 *  Every account and name here is invented. */
const did = (s: string) => `did:plc:${s.padEnd(24, 'a')}`
const A = did('nostatesalder'), B = did('nostatesbirch'), NET = did('nostatesnet')
const LINK = 'org.orgosnetwork.link', AT = '2026-12-01T00:00:00Z'
const links = [
  { uri: `at://${A}/${LINK}/1`, did: A, value: { subject: B, relation: 'peerOf', createdAt: AT } },
  { uri: `at://${B}/${LINK}/2`, did: B, value: { subject: A, relation: 'peerOf', createdAt: AT } },
  { uri: `at://${A}/${LINK}/3`, did: A, value: { subject: NET, relation: 'memberOf', network: 'Kelp Network', createdAt: AT } },
  { uri: `at://${NET}/${LINK}/4`, did: NET, value: { subject: A, relation: 'hasMember', network: 'Kelp Network', createdAt: AT } },
]
function snapshot(withStates: boolean) {
  const dir = mkdtempSync(join(tmpdir(), 'nostates-')), files: Record<string, string> = {}
  const put = (rel: string, body: object) => { const t = JSON.stringify(body); mkdirSync(join(dir, rel, '..'), { recursive: true }); writeFileSync(join(dir, rel), t); files[rel] = createHash('sha256').update(t).digest('hex') }
  put('records/links.json', { collection: LINK, records: links })
  if (withStates) put('links/state.json', { readAt: AT, links: networkLinks(new Map([A, B, NET].map(d => [d, { records: links.filter(r => r.did === d), readAt: AT }]))) })
  writeFileSync(join(dir, 'snapshot.json'), JSON.stringify({ readAt: new Date().toISOString(), accounts: [{ name: 'Alder Commons', did: A }, { name: 'Birch Library', did: B }, { name: 'Kelp Network', did: NET }], files }))
  return dir
}
const BOARDS = `  - kind: needs\n    heading: Needs\n    source: { index: { limit: 5 } }\n  - kind: map\n    heading: Ties\n    source: { index: {} }\n  - kind: networks\n    heading: Networks\n    source: { index: { limit: 5, member: "${A}" } }\n`
const build = async (withStates: boolean, preview = false) => {
  const said: string[] = []
  const model = await buildWall(mkdtempSync(join(tmpdir(), 'nostates-r-')), parseWallConfig(`portal: 2\nstarter: group\nabout: "${A}"\ntheme: linen\ncopy: { title: Example, headline: H. }\nboards:\n${BOARDS}`, 'nostates'), {
    fetch: (async () => { throw new Error('offline') }) as never, reader: {} as never, names: () => () => true,
    index: openIndex(snapshot(withStates)), say: s => said.push(s), ...(preview ? { preview: true } : {}),
  })
  return { said, shown: JSON.stringify(model) }
}
const line = (n: number) => `board ${n}: the snapshot holds no link states (links/state.json), so it draws no tie; a snapshot made again writes them (${INDEX_MADE})`

describe('a snapshot without link states: the build says so', () => {
  it('the map and the networks board each say it, by their place; a board that reads no tie says nothing', async () => {
    const { said, shown } = await build(false)
    expect(said).toContain(line(2))
    expect(said).toContain(line(3))
    expect(said.filter(s => s.includes('link states'))).toHaveLength(2)
    expect(shown).not.toContain('Birch Library and')
  })
  it('a preview says it too', async () => {
    expect((await build(false, true)).said).toContain(line(2))
  })
  it('a snapshot with link states says nothing of them, and draws its ties', async () => {
    const { said, shown } = await build(true)
    expect(said.join('\n')).not.toContain('link states')
    expect(shown).toContain('"title":"Alder Commons","text":"Birch Library"')
  })
  it('the reader says it holds none; one with the file does not', () => {
    expect(openIndex(snapshot(false)).noLinkStates).toBe(true)
    expect(openIndex(snapshot(true)).noLinkStates).toBeUndefined()
  })
  it('the README says it', () => {
    const readme = readFileSync(new URL('../../README.dist.md', import.meta.url), 'utf8').replace(/\s+/g, ' ')
    expect(readme).toContain('A snapshot without `links/state.json` draws no tie, and the build says so for each map and networks board, by its place, with the command that writes them.')
  })
})
