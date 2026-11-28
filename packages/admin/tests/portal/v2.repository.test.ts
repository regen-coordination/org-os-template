import { describe, expect, it } from 'vitest'
import { whyOf } from '../../server/portal/v2/membrane.ts'
import { readRepository } from '../../server/portal/v2/sources/repository.ts'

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
    const items = await readRepository('regen-coordination/org-os-template', f)
    expect(items).toEqual([
      { title: 'Repository', text: 'regen-coordination/org-os-template', href: 'https://github.com/regen-coordination/org-os-template' },
      { title: 'Licence', text: 'MIT' },
      { title: 'Latest release', text: 'v0.7.6', date: '2026-11-26', href: 'https://github.com/regen-coordination/org-os-template/releases/tag/v0.7.6' },
    ])
    expect(items.map(whyOf)).toEqual(['a public repository', 'a public repository', 'a public repository'])
  })
  it('leaves the release out when there is none, and says so when there is no licence', async () => {
    const { f } = fake({ [API]: { status: 200, body: { ...REPO, license: null } } })
    const items = await readRepository('regen-coordination/org-os-template', f)
    expect(items.map(i => i.title)).toEqual(['Repository', 'Licence'])
    expect(items[1]!.text).toBe('no licence file')
  })
  it('sends no credentials', async () => {
    const { f, seen } = fake({ [API]: { status: 200, body: REPO } })
    await readRepository('regen-coordination/org-os-template', f)
    expect(seen.length).toBe(2)
    for (const s of seen) { expect(s.headers.authorization).toBeUndefined(); expect(s.headers.cookie).toBeUndefined() }
  })
  it('a repository that does not answer as public stops the build', async () => {
    await expect(readRepository('a/hidden', fake({}).f)).rejects.toThrow('a/hidden does not answer as a public repository')
    await expect(readRepository('regen-coordination/org-os-template', fake({ [API]: { status: 200, body: { ...REPO, private: true } } }).f)).rejects.toThrow('not a public repository')
  })
  it('a rate limit stops the build saying so', async () =>
    await expect(readRepository('regen-coordination/org-os-template', fake({ [API]: { status: 403 } }).f)).rejects.toThrow('rate limit'))
  it('no network stops the build saying so', async () => {
    const off = (async () => { throw new TypeError('fetch failed') }) as unknown as typeof fetch
    await expect(readRepository('regen-coordination/org-os-template', off)).rejects.toThrow('could not reach GitHub')
  })
  it('a slug that is not owner/name is refused before any request', async () => {
    const { f, seen } = fake({})
    await expect(readRepository('https://github.com/a/b', f)).rejects.toThrow('owner/name')
    expect(seen.length).toBe(0)
  })
})
