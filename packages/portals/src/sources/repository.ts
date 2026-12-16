/** The `repository` source (spec 2026-11-27 §3.3): a public repository's address, licence and latest release, read
 *  from GitHub with no credentials at build time: never typed into the portal file. A repository that does not
 *  answer as public stops the build, so a private one can never be named on a page. */
import type { Admitted, WallItem } from '../model.ts'
import { PortalConfigError } from '../errors.ts'
import { admit } from '../membrane.ts'
import { WORDS, type Words } from '../words.ts'

const SLUG = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/
const HEADERS = { accept: 'application/vnd.github+json', 'user-agent': 'org-os-portal' }

export async function readRepository(slug: string, fetchFn: typeof fetch, W: Words = WORDS.en): Promise<Admitted<WallItem>[]> {
  const bad = (why: string): never => { throw new PortalConfigError(`repository ${slug}: ${why}`) }
  if (!SLUG.test(slug)) bad('must be owner/name')
  const api = `https://api.github.com/repos/${slug}`
  const get = async (url: string): Promise<Response> => {
    try { return await fetchFn(url, { headers: HEADERS, credentials: 'omit' }) } catch { return bad('could not reach GitHub; a build that names a repository needs the network') }
  }
  const r = await get(api)
  if (r.status === 403 || r.status === 429) bad('GitHub refused for now (rate limit); build again later')
  if (r.status !== 200) bad(`${slug} does not answer as a public repository (${r.status}); a private one is never shown`)
  const repo = await r.json() as Record<string, any>
  if (repo.private !== false || typeof repo.html_url !== 'string') bad('not a public repository')
  const rel = await get(`${api}/releases/latest`)
  const release = rel.status === 200 ? await rel.json() as Record<string, unknown> : undefined
  const why = 'a public repository' as const
  return (['address', 'licence', 'release'] as const).map(field => admit(why, { field, repo, ...(release ? { release } : {}) }, W)).filter((x): x is Admitted<WallItem> => x !== null)
}
