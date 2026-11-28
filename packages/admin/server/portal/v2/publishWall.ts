/** `portal publish <name> --dry-run` for a wall (spec 2026-11-27 §5, slice 3's first part): the wall built as the
 *  site build does (cleaned and checked before anything is written), into <out>/build, then staged for GitHub
 *  Pages with its manifest into <out>/dry (targets/githubPages.ts). Dry only: no git, no network beyond what the
 *  wall's own sources read at build, no repository created, nothing pushed. */
import { join } from 'node:path'
import { PortalConfigError, readPortalFile } from '../config.ts'
import { buildPortalSite } from '../site.ts'
import type { FundingReader } from './sources/funding.ts'
import type { IndexReader } from './sources/index.ts'
import { stageGithubPages, type PagesManifest } from './targets/githubPages.ts'

export async function dryRunWall(opts: { repo: string; name: string; appDist: string; out: string; fetch: typeof fetch; index?: IndexReader; funding?: FundingReader }): Promise<PagesManifest> {
  const read = readPortalFile(opts.repo, opts.name)
  if (read.shape !== 2) throw new PortalConfigError(`portals/${opts.name}.yaml is not a portal: 2 file; its publish is the Cloudflare one`)
  const build = join(opts.out, 'build')
  await buildPortalSite({ repo: opts.repo, name: opts.name, audience: 'public', appDist: opts.appDist, out: build, fetch: opts.fetch, ...(opts.index ? { index: opts.index } : {}), ...(opts.funding ? { funding: opts.funding } : {}) })
  return stageGithubPages({ wall: read.wall, site: join(build, 'site'), out: join(opts.out, 'dry') })
}
