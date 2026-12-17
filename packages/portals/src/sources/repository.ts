/** The `repository` source (spec 2026-11-27 §3.3): a public repository's address, licence and latest release, read
 *  from GitHub with no credentials at build time: never typed into the portal file. A repository that does not
 *  answer as public stops the build, so a private one can never be named on a page. */
import type { Admitted, WallItem } from '../model.ts'
import type { AccountGuard, AccountReader } from './account.ts'
import { PortalConfigError } from '../errors.ts'
import { admit } from '../membrane.ts'
import { WORDS, type Words } from '../words.ts'

const SLUG = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/

/** What one answer of GitHub's may weigh (0.4.1). */
export const REPOSITORY_MAX_BYTES = 256 * 1024

/** Read through the account reader's guard (0.4.1, item 1): a public host, no redirect, one deadline, a size cap; never a
 *  plain fetch, and no credentials. */
export async function readRepository(slug: string, reader: AccountReader, guard: AccountGuard, W: Words = WORDS.en, say?: (line: string) => void): Promise<Admitted<WallItem>[]> {
  const bad = (why: string): never => { throw new PortalConfigError(`repository ${slug}: ${why}`) }
  if (!SLUG.test(slug)) bad('must be owner/name')
  const api = `https://api.github.com/repos/${slug}`
  const get = (url: string) => reader.json(url, guard, { maxBytes: REPOSITORY_MAX_BYTES, ...(guard.signal ? { signal: guard.signal } : {}) })
  const r = await get(api)
  if ('problem' in r) {
    const status = /answered (\d{3})/.exec(r.problem)?.[1]
    if (status === '403' || status === '429') bad('GitHub refused for now (rate limit); build again later')
    if (status !== undefined) bad(`${slug} does not answer as a public repository (${status}); a private one is never shown`)
    bad(`could not reach GitHub (${r.problem.replace(/^Not read: /, '').replace(/\.$/, '')}); a build that names a repository needs the network`)
  }
  if (!('json' in r)) return bad('GitHub did not answer JSON')
  const repo = r.json as Record<string, any>
  if (repo.private !== false || typeof repo.html_url !== 'string') bad('not a public repository')
  const rel = await get(`${api}/releases/latest`)
  const release = 'json' in rel ? rel.json as Record<string, unknown> : undefined
  // no release yet (404) is not a failure; any other answer that is not one is said, and the board drawn without it (0.4.1)
  if ('problem' in rel && /answered (\d{3})/.exec(rel.problem)?.[1] !== '404') say?.(`repository ${slug}: its latest release could not be read (${rel.problem.replace(/^Not read: /, '').replace(/\.$/, '')}); the board is drawn without it`)
  const why = 'a public repository' as const
  return (['address', 'licence', 'release'] as const).map(field => admit(why, { field, repo, ...(release ? { release } : {}) }, W)).filter((x): x is Admitted<WallItem> => x !== null)
}
