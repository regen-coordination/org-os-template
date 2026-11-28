/** The `repository` source (spec 2026-11-27 §3.3): a public repository's address, licence and latest release, read
 *  from GitHub with no credentials at build time: never typed into the portal file. A repository that does not
 *  answer as public stops the build, so a private one can never be named on a page. */
import type { Admitted, WallItem } from '../../../../app/src/portal/wall/wall.model.ts'
import { PortalConfigError } from '../../config.ts'
import { admit } from '../membrane.ts'

const SLUG = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/
const HEADERS = { accept: 'application/vnd.github+json', 'user-agent': 'org-os-portal' }

export async function readRepository(slug: string, fetchFn: typeof fetch): Promise<Admitted<WallItem>[]> {
  const bad = (why: string): never => { throw new PortalConfigError(`repository ${slug}: ${why}`) }
  if (!SLUG.test(slug)) bad('must be owner/name')
  const api = `https://api.github.com/repos/${slug}`
  const get = async (url: string): Promise<Response> => {
    try { return await fetchFn(url, { headers: HEADERS, credentials: 'omit' }) } catch { return bad('could not reach GitHub; a build that names a repository needs the network') }
  }
  const r = await get(api)
  if (r.status === 403 || r.status === 429) bad('GitHub refused for now (rate limit); build again later')
  if (r.status !== 200) bad(`${slug} does not answer as a public repository (${r.status}); a private one is never shown`)
  const repo = await r.json() as { html_url?: string; full_name?: string; private?: boolean; license?: { spdx_id?: string | null } | null }
  if (repo.private !== false || typeof repo.html_url !== 'string') bad('not a public repository')
  const why = 'a public repository' as const
  const spdx = repo.license?.spdx_id
  const items: Admitted<WallItem>[] = [
    admit<WallItem>({ title: 'Repository', text: repo.full_name ?? slug, href: repo.html_url! }, why),
    admit<WallItem>({ title: 'Licence', text: spdx && spdx !== 'NOASSERTION' ? spdx : 'no licence file' }, why),
  ]
  const rel = await get(`${api}/releases/latest`)
  if (rel.status === 200) {
    const x = await rel.json() as { tag_name?: string; published_at?: string; html_url?: string }
    if (typeof x.tag_name === 'string') {
      items.push(admit<WallItem>({ title: 'Latest release', text: x.tag_name, ...(x.published_at ? { date: x.published_at.slice(0, 10) } : {}), ...(typeof x.html_url === 'string' && x.html_url.startsWith('https://') ? { href: x.html_url } : {}) }, why))
    }
  }
  return items
}
