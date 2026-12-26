import type { Hono } from 'hono'
import { decisionsUnread } from '../../lib/visibility.mjs'
import { ratifiersOf } from '../../lib/rules.mjs'
import { HttpError } from '../errors.ts'
import { viewerOf } from '../request.ts'
import { gateGovernance, Levels, PUBLIC_VIEWER } from '../visibility/gate.ts'
import { readFilesConfig } from '../visibility/config.ts'
import { noStore, reach, type PrivateAccess } from '../private/ops.ts'
import { fileReader, mayReadRecordsOf } from '../workspace/reads.ts'
import { readRuleContext } from './effective.ts'
import { governanceView, decisionMarkdown } from './read.ts'

/** 0.7.9: the policy check's warning on DECISIONS.md's level (lib/visibility.mjs `decisionsUnread`), with the Roles this
 *  house's store holds, which the repository's own check cannot know. Null: nothing to say. */
function decisionsProblem(repo: string, access: PrivateAccess): string | null {
  const files = readFilesConfig(repo)
  if (files === null) return null
  const { store } = reach(access)
  const rolesOf = (id: string): string[] | null => { try { return store ? store.person(id)?.roles ?? [] : null } catch { return null } }
  const rc = readRuleContext(repo, { unknown: '' })
  const said = decisionsUnread(files, ratifiersOf(rc.governance, rc.members ?? []).map(r => ({ hats: r.hats, hubRoles: r.id === null ? [] : rolesOf(r.id) })))
  return said ? `data/visibility.yaml ${said.path}: ${said.message}.` : null
}

export function mountGovernance(app: Hono, repo: string, privateStore: PrivateAccess = noStore): void {
  // Gated (L5 spec §9.5): the public reads only what the governance document makes public.
  // 0.7.2 (review C2): a member data/governance.yaml is kept from (the `files` section) reads it as the public does.
  app.get('/api/governance', c => {
    const viewer = viewerOf(c)
    const as = viewer.kind === 'member' && !mayReadRecordsOf(repo, viewer, 'governance') ? PUBLIC_VIEWER : viewer
    // 0.7.9: no row of DECISIONS.md to a member it is kept from; and its level's warning, to who may read the policy.
    const view = gateGovernance(as, governanceView(repo, fileReader(c, repo)), new Levels(repo))
    const problem = as.kind === 'member' && mayReadRecordsOf(repo, viewer, 'visibility') ? decisionsProblem(repo, privateStore) : null
    return c.json(problem === null ? view : { ...view, problems: [...view.problems, problem] })
  })
  // DECISIONS.md is members' (the public is refused it before this route: visibility/gate.ts publicReads); a member it is
  // kept from (0.7.9) is answered as for an anchor that is not there.
  app.get('/api/governance/decisions/:anchor', c => {
    const anchor = c.req.param('anchor')
    const markdown = decisionMarkdown(repo, anchor, fileReader(c, repo))
    if (markdown === null) {
      throw new HttpError(404, `No decision "${anchor}" in DECISIONS.md. GET /api/governance lists the decisions with their anchors.`)
    }
    return c.json({ markdown })
  })
}
