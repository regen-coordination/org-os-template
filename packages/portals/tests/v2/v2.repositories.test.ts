import { mkdtempSync } from './made.ts'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parseWallConfig, REPOSITORIES_MAX } from '@org-os/portals/shape'
import { accountReader } from '@org-os/portals/reader'
import { buildWall } from '../../src/wallCore.ts'

// 0.6.0, the first code on SIDES.md (p7D, 17 Dec 2026 11:28Z): `repository` as a list, capped at twelve, each one's
// place in the file in every refusal. A bare owner/name stays what it was. Nothing new is drawn: a board of several is
// the items of each, in the file's order. Every repository here is invented.
const wall = (repository: string) => parseWallConfig(`portal: 2\nstarter: project\nabout: "Tidepool"\ntheme: linen\ncopy: { title: Tidepool, headline: H. }\nboards:\n  - kind: build\n    heading: Its code\n    source: { repository: ${repository} }\n`, 'tide')
const API = (slug: string) => `https://api.github.com/repos/${slug}`
const REPO = (slug: string, more: object = {}) => ({ html_url: `https://github.com/${slug}`, full_name: slug, private: false, license: { spdx_id: 'MIT' }, ...more })
function fake(routes: Record<string, { status: number; body?: unknown }>) {
  const seen: string[] = []
  const f = (async (url: string) => { seen.push(url); const r = routes[url] ?? { status: 404 }; return new Response(r.body === undefined ? '' : JSON.stringify(r.body), { status: r.status }) }) as unknown as typeof fetch
  return { f, seen }
}
const PUBLIC = async () => ['93.184.216.34']
const build = (w: ReturnType<typeof wall>, f: typeof fetch) => buildWall(mkdtempSync(join(tmpdir(), 'repos-')), w, { fetch: f, lookup: PUBLIC, reader: accountReader({ fetchImpl: f as never, lookup: PUBLIC }), names: () => () => true })

describe('repository, one or a list', () => {
  it('a bare owner/name is read as before; a list is kept in its order', () => {
    expect(wall('tidepool-example/reef').boards[0]!.source).toEqual({ repository: 'tidepool-example/reef' })
    expect(wall('[tidepool-example/reef, tidepool-example/kelp]').boards[0]!.source).toEqual({ repository: ['tidepool-example/reef', 'tidepool-example/kelp'] })
  })
  it('at most twelve: thirteen is refused, twelve is taken', () => {
    const n = (k: number) => `[${Array.from({ length: k }, (_, i) => `tidepool-example/r${i}`).join(', ')}]`
    expect(REPOSITORIES_MAX).toBe(12)
    expect(() => wall(n(13))).toThrow('portals/tide.yaml: boards[0].source.repository names 13 repositories: at most 12')
    expect((wall(n(12)).boards[0]!.source as { repository: string[] }).repository).toHaveLength(12)
  })
  it('an empty list, one that is not owner/name, and one named twice are each refused at its place', () => {
    expect(() => wall('[]')).toThrow('portals/tide.yaml: boards[0].source.repository names no repository: give one owner/name, or a list of them')
    expect(() => wall('[tidepool-example/reef, nonsense]')).toThrow('portals/tide.yaml: boards[0].source.repository[1] "nonsense" must be owner/name')
    expect(() => wall('[tidepool-example/reef, Tidepool-Example/Reef]')).toThrow('portals/tide.yaml: boards[0].source.repository[1] names a repository already named above it')
  })
})

describe('a board of several repositories, built', () => {
  it('reads each in the file\'s order and draws the items of each, one after the other', async () => {
    const { f, seen } = fake({ [API('tidepool-example/reef')]: { status: 200, body: REPO('tidepool-example/reef') }, [API('tidepool-example/kelp')]: { status: 200, body: REPO('tidepool-example/kelp') } })
    const m = await build(wall('[tidepool-example/reef, tidepool-example/kelp]'), f)
    expect(m.boards[0]!.items.map(i => [i.title, i.text])).toEqual([['Repository', 'tidepool-example/reef'], ['Licence', 'MIT'], ['Repository', 'tidepool-example/kelp'], ['Licence', 'MIT']])
    expect(seen.filter(u => !u.endsWith('/releases/latest'))).toEqual([API('tidepool-example/reef'), API('tidepool-example/kelp')])
  })
  it('one that is private stops the build at its own place, after the ones above it; nothing below it is read', async () => {
    const { f, seen } = fake({ [API('tidepool-example/reef')]: { status: 200, body: REPO('tidepool-example/reef') }, [API('tidepool-example/kelp')]: { status: 200, body: REPO('tidepool-example/kelp', { private: true }) } })
    await expect(build(wall('[tidepool-example/reef, tidepool-example/kelp, tidepool-example/sand]'), f)).rejects.toThrow('portals/tide.yaml: boards[0].source.repository[1]: repository tidepool-example/kelp: not a public repository')
    expect(seen.some(u => u.includes('tidepool-example/sand'))).toBe(false)
  })
  it('a bare owner/name refused says its place too, with no number', async () => {
    const { f } = fake({})
    await expect(build(wall('tidepool-example/reef'), f)).rejects.toThrow('portals/tide.yaml: boards[0].source.repository: repository tidepool-example/reef: tidepool-example/reef does not answer as a public repository (404)')
  })
})
