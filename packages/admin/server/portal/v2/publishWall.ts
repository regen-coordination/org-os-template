/** `portal publish <name> --dry-run` for a wall (spec 2026-11-27 §5, slice 3's first part): the wall built as the
 *  site build does (cleaned and checked before anything is written), into <out>/build, then staged for GitHub
 *  Pages with its manifest into <out>/dry (targets/githubPages.ts). Dry only: no git, no network beyond what the
 *  wall's own sources read at build, no repository created, nothing pushed. */
import { join } from 'node:path'
import { PortalConfigError, readPortalFile } from '../config.ts'
import { buildPortalSite, pageCheckOf } from '../site.ts'
import { peoplePath, readPeople } from '../people.ts'
import type { FundingReader } from '@org-os/portals/sources/funding'
import type { IndexReader } from '@org-os/portals/sources/index'
import { drawsIndexReads, drawsReadGroups } from '@org-os/portals/shape'
import type { LeaveOff } from '@org-os/portals/leaveOff'
import { stageGithubPages, type PagesManifest } from './targets/githubPages.ts'

export async function dryRunWall(opts: { repo: string; name: string; appDist: string; out: string; fetch: typeof fetch; lookup?: (host: string) => Promise<string[]>; index?: IndexReader; /** The keeper's leave-off list, applied with or without an index (17 Dec 2026). */ leaveOff?: LeaveOff; funding?: FundingReader; /** Told what the build warned of. */ warnings?: (w: string[]) => void }): Promise<PagesManifest> {
  const read = readPortalFile(opts.repo, opts.name)
  if (read.shape !== 2) throw new PortalConfigError(`portals/${opts.name}.yaml is not a portal: 2 file; its publish is the Cloudflare one`)
  if (drawsReadGroups(read.wall) && !read.wall.leaveOff) throw new PortalConfigError(`${read.wall.file} draws groups that did not ask to be on it: it is published only with a leave_off, the page where a group asks not to be shown`)
  if (drawsReadGroups(read.wall) && !opts.index?.leftOff && (opts.leaveOff === undefined || drawsIndexReads(read.wall))) throw new PortalConfigError(`${read.wall.file} draws groups that did not ask to be on it: it is published only from a build given the keeper's leave-off list (--leave-off <file>; an empty one is a list)`)
  const build = join(opts.out, 'build')
  const built = await buildPortalSite({ repo: opts.repo, name: opts.name, audience: 'public', appDist: opts.appDist, out: build, fetch: opts.fetch, ...(opts.leaveOff ? { leaveOff: opts.leaveOff } : {}), ...(opts.lookup ? { lookup: opts.lookup } : {}), ...(opts.index ? { index: opts.index } : {}), ...(opts.funding ? { funding: opts.funding } : {}) })
  opts.warnings?.(built.warnings)
  // what the stage would push passes the gate too, against the same people file (0.4.0)
  const check = pageCheckOf(readPeople(opts.repo, peoplePath(opts.repo)))
  // the case the build held goes with it: a page named from its account's ordinary profile is listed only where the file says so (0.4.3)
  return stageGithubPages({ wall: read.wall, site: join(build, 'site'), out: join(opts.out, 'dry'), ...(built.namedFrom ? { named: built.namedFrom } : {}), check: (t, f) => check(t, f) })
}
