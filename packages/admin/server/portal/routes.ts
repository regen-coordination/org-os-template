/** The portal's routes: the public model and the members' preview, built from the instance's canon (build.ts). Reads
 *  only. An instance without the network-map pack — a DAO instance — answers `{ configured: false }`, and `/portal`
 *  draws its fixtures.
 *
 *  Who may ask: the app's one gate (`publicReads`, app.ts) decides, as it does for `/api/knowledge`. The public model is
 *  listed in `PUBLIC_READS` (it is kms's public selection through `confirmedOnly`, nothing more); the members' preview
 *  is not, so the public is refused it with 401 before this route runs. Locally, as for `/api/knowledge`, the caller is
 *  git's identity, a member: the preview is local-only until Lane I's sign-in serves members on a hosted Hub.
 *
 *  A failed build answers the public one generic sentence, with the status only: the reason can quote the people file,
 *  the gate or the canon. The members' preview answers the reason itself. */
import type { Hono } from 'hono'
import { HttpError } from '../errors.ts'
import { buildPortalModel } from './build.ts'

export const PUBLIC_FAILURE = 'the portal could not be built'

export function mountPortal(app: Hono, { repo, now = () => new Date().toISOString() }: { repo: string; now?: () => string }): void {
  /** `?portal=<name>`: that portal; absent or empty, the instance's first. */
  const portalOf = (q: string | undefined) => (q ? { portal: q } : {})
  app.get('/api/portal', async c => {
    let model: Awaited<ReturnType<typeof buildPortalModel>>
    try { model = await buildPortalModel(repo, { view: 'public', now: now(), ...portalOf(c.req.query('portal')) }) } catch (err) {
      throw new HttpError(err instanceof HttpError ? err.status : 500, PUBLIC_FAILURE)
    }
    // The count of entries the people list kept back (HELD ENTRIES IN A PORTAL BUILD, RULED, Q1): a key here only, for the
    // screen to say; never in a written file. None of a held entry is in the model.
    const held = (model as { heldForNames?: number } | null)?.heldForNames ?? 0
    // LIB5 K6: the same lines the build's report says, counts only, for the Hub's screen; never a key of the model itself
    const kept = (model as { keptBack?: string[] } | null)?.keptBack ?? []
    return c.json(model ? { ...model, ...(held > 0 ? { heldForNames: held } : {}), ...(kept.length ? { keptBack: kept } : {}) } : { configured: false })
  })
  app.get('/api/portal/members', async c => c.json(await buildPortalModel(repo, { view: 'members', now: now(), ...portalOf(c.req.query('portal')) }) ?? { configured: false }))
}
