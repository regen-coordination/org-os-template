import { describe, expect, it } from 'vitest'
import { whyOf } from '@org-os/portals/membrane'
import { readRepository } from '@org-os/portals/sources/repository'
import { accountReader } from '@org-os/portals/reader'

const PUBLIC = async () => ['93.184.216.34']
/** The guarded reader over a fetch, as the command hands it, and the guard the wall hands with it (0.4.1, item 1). */
const via = (f: typeof fetch, lookup = PUBLIC) => [accountReader({ fetchImpl: f as never, lookup }), { fetch: f, lookup }] as const

type Route = Record<string, { status: number; body?: unknown }>
/** A fetch that answers from a table and remembers every request. */
function fake(routes: Route) {
  const seen: { url: string; headers: Record<string, string> }[] = []
  const f = (async (url: string, init?: RequestInit) => {
    seen.push({ url, headers: Object.fromEntries(new Headers(init?.headers).entries()) })
    const r = routes[url] ?? { status: 404 }
    return new Response(r.body === undefined ? '' : JSON.stringify(r.body), { status: r.status })
  }) as unknown as typeof fetch
  return { f, seen }
}
const API = 'https://api.github.com/repos/regen-coordination/org-os-template'
const REPO = { html_url: 'https://github.com/regen-coordination/org-os-template', full_name: 'regen-coordination/org-os-template', private: false, license: { spdx_id: 'MIT' } }

describe('the repository source', () => {
  it('reads the address, the licence and the latest release', async () => {
    const { f } = fake({ [API]: { status: 200, body: REPO }, [`${API}/releases/latest`]: { status: 200, body: { tag_name: 'v0.7.6', published_at: '2026-11-26T10:00:00Z', html_url: `${REPO.html_url}/releases/tag/v0.7.6` } } })
    const items = await readRepository('regen-coordination/org-os-template', ...via(f))
    expect(items).toEqual([
      { title: 'Repository', text: 'regen-coordination/org-os-template', href: 'https://github.com/regen-coordination/org-os-template' },
      { title: 'Licence', text: 'MIT' },
      { title: 'Latest release', text: 'v0.7.6', date: '2026-11-26', href: 'https://github.com/regen-coordination/org-os-template/releases/tag/v0.7.6' },
    ])
    expect(items.map(whyOf)).toEqual(['a public repository', 'a public repository', 'a public repository'])
  })
  it('leaves the release out when there is none, and says so when there is no licence', async () => {
    const { f } = fake({ [API]: { status: 200, body: { ...REPO, license: null } } })
    const items = await readRepository('regen-coordination/org-os-template', ...via(f))
    expect(items.map(i => i.title)).toEqual(['Repository', 'Licence'])
    expect(items[1]!.text).toBe('no licence file')
  })
  it('a releases request that fails is said, and the board is drawn without its release; none (404) says nothing (0.4.1, item 7)', async () => {
    for (const [status, why] of [[500, 'answered 500'], [429, 'answered 429'], [403, 'answered 403']] as const) {
      const said: string[] = [], { f } = fake({ [API]: { status: 200, body: REPO }, [`${API}/releases/latest`]: { status } })
      const items = await readRepository('regen-coordination/org-os-template', ...via(f), undefined, l => { said.push(l) })
      expect(items.map(i => i.title)).not.toContain('Latest release')
      expect(said).toHaveLength(1)
      expect(said[0]).toContain('repository regen-coordination/org-os-template: its latest release could not be read')
      expect(said[0]).toContain(why)
      expect(said[0]).toContain('the board is drawn without it')
    }
    const quiet: string[] = [], { f } = fake({ [API]: { status: 200, body: REPO } })
    await readRepository('regen-coordination/org-os-template', ...via(f), undefined, l => { quiet.push(l) })
    expect(quiet, 'no release yet is not a failure').toEqual([])
  })

  it('sends no credentials', async () => {
    const { f, seen } = fake({ [API]: { status: 200, body: REPO } })
    await readRepository('regen-coordination/org-os-template', ...via(f))
    expect(seen.length).toBe(2)
    for (const s of seen) { expect(s.headers.authorization).toBeUndefined(); expect(s.headers.cookie).toBeUndefined() }
  })
  it('a repository that does not answer as public stops the build', async () => {
    await expect(readRepository('a/hidden', ...via(fake({}).f))).rejects.toThrow('a/hidden does not answer as a public repository')
    await expect(readRepository('regen-coordination/org-os-template', ...via(fake({ [API]: { status: 200, body: { ...REPO, private: true } } }).f))).rejects.toThrow('not a public repository')
  })
  it('a rate limit stops the build saying so', async () =>
    await expect(readRepository('regen-coordination/org-os-template', ...via(fake({ [API]: { status: 403 } }).f))).rejects.toThrow('rate limit'))
  it('no network stops the build saying so', async () => {
    const off = (async () => { throw new TypeError('fetch failed') }) as unknown as typeof fetch
    await expect(readRepository('regen-coordination/org-os-template', ...via(off))).rejects.toThrow('could not reach GitHub')
  })
  it('is read through the guarded reader: a host on a private address and a redirect are refused (0.4.1, item 1)', async () => {
    await expect(readRepository('regen-coordination/org-os-template', ...via(fake({ [API]: { status: 200, body: REPO } }).f, async () => ['10.0.0.7']))).rejects.toThrow('could not reach GitHub')
    const moved = (async () => new Response('', { status: 301, headers: { location: 'https://elsewhere.example/' } })) as unknown as typeof fetch
    await expect(readRepository('regen-coordination/org-os-template', ...via(moved))).rejects.toThrow('redirect')
  })
  it('a slug that is not owner/name is refused before any request', async () => {
    const { f, seen } = fake({})
    await expect(readRepository('https://github.com/a/b', ...via(f))).rejects.toThrow('owner/name')
    expect(seen.length).toBe(0)
  })
})
