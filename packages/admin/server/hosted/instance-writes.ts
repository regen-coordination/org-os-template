// The writes-off switch (Lane 3 Task 11, C1): `HOUSE_INSTANCE_WRITES`. While it is off the house writes nothing to the
// instance: every route that commits to the instance's repository, stages for it or ratifies answers 403
// `INSTANCE_READ_ONLY`; a proposal's page visit builds no branch and records no reading; the start-up reconcile does not
// run; and no Pusher is made, whatever `ORG_OS_PUSH` says. Sign-in, sign-out, what is kept per member outside the
// instance (wizard drafts, board layouts) and the private store's conversation and per-member state (comments, read
// marks, notifications read, view state) and presence go on (plan D-6). Hosted, it is off unless the environment says
// on; locally, on.
//
// A hosted house refuses to start with it on while `BEFORE_PILOT_OPEN` names a known defect on a write path. Each entry
// is a ruling of the L5 review that has to be fixed before a pilot Hub writes; the writes lane removes each as it lands.

import type { MiddlewareHandler } from 'hono'
import { answeringRoute } from './writes.ts'

export type InstanceWrites = 'on' | 'off'

export const INSTANCE_WRITES_ENV = 'HOUSE_INSTANCE_WRITES'

/** The answer to every refused write, and the code beside it. */
export const READ_ONLY = 'This Hub is read-only until writes are turned on. Nothing was written.'

/** Ledger 149, 232 M8, 249, 257 (L5 rulings log, "before any pilot Hub"). The Dec–Jan writes lane removes each as it is
 *  fixed; while one is listed, a hosted house does not start with writes on. */
export const BEFORE_PILOT_OPEN: readonly string[] = ['ledger-149', 'ledger-232-M8', 'ledger-249', 'ledger-257']

const pilotRefusal = (open: readonly string[]) =>
  `${INSTANCE_WRITES_ENV} is on, but this org-os still has ${open.length} write ${open.length === 1 ? 'defect' : 'defects'} to fix before a hosted Hub writes (${open.join(', ')}). Set ${INSTANCE_WRITES_ENV}=off, or run a release that fixes them, then start again.`

/** Hosted default `off`; local default `on`. Only `on` or `off` (any case) are read; anything else refuses the start, so a
 *  typo never turns writes on. Hosted with `on` is refused while `open` (BEFORE_PILOT_OPEN) is not empty. */
export function readInstanceWrites(env: Record<string, string | undefined>, hosted: boolean, open: readonly string[] = BEFORE_PILOT_OPEN): InstanceWrites | { refuse: string } {
  const raw = env[INSTANCE_WRITES_ENV]?.trim()
  const mode = raw === undefined || raw === '' ? (hosted ? 'off' : 'on') : raw.toLowerCase()
  if (mode !== 'on' && mode !== 'off') return { refuse: `${INSTANCE_WRITES_ENV} is "${raw}", not on or off.` }
  if (hosted && mode === 'on' && open.length > 0) return { refuse: pilotRefusal(open) }
  return mode
}

/** What the switch does with a write route:
 *  - `instance`: refused while off. It commits to the instance, stages for a commit, ratifies, or (sync, push, the
 *    claim, commands) moves the repository or runs something in it;
 *  - `state`: kept in the admin state folder, per member, never in the instance (drafts, layouts);
 *  - `session`: sign-in and sign-out (the private store's sessions and links, never the instance);
 *  - `conversation`: the private store's conversation and per-member state, and presence (held in memory): comments
 *    and their resolve, reopen and delete, read marks, notifications read, a collection's view state. Never the
 *    instance; what a read-only Hub still writes (plan D-6). */
export type InstanceClass = 'instance' | 'state' | 'session' | 'conversation'

export interface InstanceWrite {
  method: 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  path: string
  class: InstanceClass
  /** The before-pilot items (BEFORE_PILOT_OPEN) whose code path the route is. */
  pilot?: readonly string[]
}

const w = (cls: InstanceClass) => (method: InstanceWrite['method'], path: string, pilot?: readonly string[]): InstanceWrite =>
  ({ method, path, class: cls, ...(pilot ? { pilot } : {}) })
const instance = w('instance'), state = w('state'), session = w('session'), conversation = w('conversation')

/** Every non-GET route of the app. A test lists the app's routes and fails on one missing here (the HOSTED_WRITES
 *  pattern); a write route not named is refused while off, failing closed. */
export const INSTANCE_WRITES: readonly InstanceWrite[] = [
  // Records through the routes that predate the change engine: one commit each.
  instance('PUT', '/api/registries/:name/:id'),
  instance('POST', '/api/registries/:name'),
  instance('DELETE', '/api/registries/:name/:id'),
  // The tray only feeds Apply: with Apply off, staging is off too, so nothing is left half-done.
  instance('POST', '/api/changes/ops'),
  // Writes nothing (the rule a staged change would fall under), but it serves only staging, which is off with writes:
  // refused with the rest, failing closed, and the app hides the form that asks it.
  instance('POST', '/api/changes/rule'),
  instance('DELETE', '/api/changes/ops/:n'),
  instance('POST', '/api/changes/ops/:n/rebase'),
  instance('DELETE', '/api/changes'),
  instance('POST', '/api/changes/apply'),
  instance('POST', '/api/library/receipts/:id/remove'),
  instance('POST', '/api/library/:id/add'),
  // Visibility: the narrowing commit (249: nothing reconciles a store that fails after it).
  instance('POST', '/api/visibility/narrow', ['ledger-249']),
  // Proposals: every route writes the ledger or a proposal branch.
  instance('POST', '/api/proposals'),
  instance('POST', '/api/proposals/:id/revise'),
  instance('POST', '/api/proposals/:id/load'),
  instance('POST', '/api/proposals/:id/replay'),
  instance('POST', '/api/proposals/:id/prepare'),
  instance('POST', '/api/proposals/:id/events', ['ledger-149']),
  instance('POST', '/api/proposals/:id/ratify', ['ledger-232-M8', 'ledger-257']),
  instance('POST', '/api/proposals/:id/check', ['ledger-149']),
  instance('POST', '/api/proposals/:id/close'),
  // L9: sync and the push's retry move the repository; hosted, L9 answers sync first (ONE_WRITER).
  instance('POST', '/api/sync'),
  instance('POST', '/api/push/retry'),
  // The claim writes members.yaml; commands run in the instance. Hosted, L9 answers these first (CLAIM_HOSTED, HOSTED_OFF).
  instance('POST', '/api/bootstrap/claim/plan'),
  instance('POST', '/api/bootstrap/claim/confirm'),
  instance('POST', '/api/operations/:op/plan'),
  instance('POST', '/api/jobs'),
  instance('DELETE', '/api/jobs/:id'),
  // The network (federation/routes.ts): each commits or stages federation.yaml, a request file, the requests ledger or
  // an invite. Clearing a forgotten request writes only the state folder, but it is refused with the rest (conservative).
  // Hosted, L9 answers these first (NETWORK_HOSTED).
  instance('POST', '/api/federation/ask'),
  instance('POST', '/api/federation/outgoing/:id/withdraw'),
  instance('POST', '/api/federation/outgoing/:id/clear'),
  instance('POST', '/api/federation/outgoing/:id/record'),
  instance('POST', '/api/federation/join'),
  instance('POST', '/api/federation/migration'),
  instance('POST', '/api/federation/requests/receive'),
  instance('POST', '/api/federation/requests/:id/decide'),
  instance('POST', '/api/federation/invites'),
  // DAO-OS L6, the workspace (plan D-6): everything that writes records, pages, collections, meetings, knowledge, memory,
  // the deploy's read-back or an editing session is refused while off, even where the target is the private store.
  instance('POST', '/api/collections'),
  instance('PUT', '/api/collections/:id'),
  instance('DELETE', '/api/collections/:id'),
  instance('PUT', '/api/collections/:id/views/:view'), // a saved view is part of the collection's definition
  instance('POST', '/api/pages'),
  instance('POST', '/api/pages/:id/move'),
  instance('DELETE', '/api/pages/:id'),
  instance('POST', '/api/pages/:id/assets'),
  instance('POST', '/api/meetings'),
  instance('POST', '/api/pages/:id/sessions'),
  instance('PUT', '/api/sessions/:sid'),
  instance('POST', '/api/sessions/:sid/close'),
  instance('POST', '/api/sessions/:sid/resolve'),
  instance('POST', '/api/sessions/:sid/suggest'),
  instance('POST', '/api/workspace/records'),
  instance('POST', '/api/memory'),
  instance('POST', '/api/deploy/read-back'),
  // The dry read and a prepared edit write nothing, but they serve only the canon's apply and publication: refused with
  // them, failing closed (as /api/changes/rule), and the app does not ask them while off.
  instance('POST', '/api/knowledge/dry-read'),
  instance('POST', '/api/knowledge/entry/:type/:slug/prepare'),
  instance('POST', '/api/knowledge/entry/:type/:slug/apply'),
  instance('POST', '/api/knowledge/sources'),
  instance('POST', '/api/knowledge/loading/:id/take'),
  instance('POST', '/api/knowledge/needs'),
  instance('POST', '/api/knowledge/publication'),
  instance('POST', '/api/knowledge/publication/address'),
  instance('POST', '/api/knowledge/publication/check'),
  instance('POST', '/api/knowledge/loading/ask'),
  instance('POST', '/api/knowledge/agent'),
  instance('POST', '/api/knowledge/agent/start'),
  instance('POST', '/api/knowledge/agent/stop'),
  // A comment's "Turn into a task" writes a task (D-6).
  instance('POST', '/api/comments/:id/task'),
  // The private store's conversation and per-member state, and presence: what a read-only Hub still writes (D-6).
  conversation('POST', '/api/comments'),
  conversation('POST', '/api/comments/:id/resolve'),
  conversation('POST', '/api/comments/:id/reopen'),
  conversation('DELETE', '/api/comments/:id'),
  conversation('POST', '/api/notifications/read'),
  conversation('POST', '/api/reads'),
  conversation('PUT', '/api/view-state/:collection'),
  conversation('POST', '/api/presence'),
  // The admin state folder, per member: not the instance.
  state('PUT', '/api/wizards/:id/draft'),
  state('DELETE', '/api/wizards/:id/draft'),
  state('PUT', '/api/layout/:board'),
  // The portals screen: a draft checked, or drawn. Neither writes anywhere.
  state('POST', '/api/walls/:name/check'),
  state('POST', '/api/walls/:name/see'),
  // The list of who asked to be left off, in the state folder: a group is left off whether writes are on or not.
  state('POST', '/api/leave-off/start'),
  state('POST', '/api/leave-off'),
  // A build, a folder of the state: nothing of it in the repository.
  state('POST', '/api/walls/:name/build'),
  state('DELETE', '/api/layout/:board'),
  // Sign-in and sign-out, the wallet's and the emailed link's.
  session('POST', '/api/session/nonce'),
  session('POST', '/api/session'),
  session('DELETE', '/api/session'),
  session('POST', '/api/session/email'),
  session('POST', '/api/session/link'),
  // The ReFi DAO Network's sign-in with a Bluesky or Certified account (refi-dao-os network app spec §5.1, B2): the OAuth
  // round-trip's state in the private store, never the instance.
  session('POST', '/api/session/atproto/start'),
  // A member unlinking their own network account (B4): the private store's links, never the instance.
  session('DELETE', '/api/session/atproto/links/:did'),
  // A steward's Remove, Confirm or Decline of a node's network account (B6): the private store's network entries, never
  // the instance, so a read-only Hub still decides them.
  conversation('POST', '/api/network/entries/:id/remove'),
  conversation('POST', '/api/network/entries/:id/confirm'),
  conversation('POST', '/api/network/entries/:id/decline'),
]

const READS = new Set(['GET', 'HEAD', 'OPTIONS'])

/** The switch's middleware. On, it lets everything through. Off, an `instance` route, a route the table does not name
 *  and a write no route answers are 403 `INSTANCE_READ_ONLY`, before the route runs. */
export function instanceWrites(mode: InstanceWrites, table: readonly InstanceWrite[] = INSTANCE_WRITES): MiddlewareHandler {
  const byRoute = new Map(table.map(e => [`${e.method} ${e.path}`, e]))
  return async (c, next) => {
    if (mode === 'on' || READS.has(c.req.method)) return next()
    const path = answeringRoute(c)
    const entry = path === null ? undefined : byRoute.get(`${c.req.method} ${path}`)
    if (!entry || entry.class === 'instance') return c.json({ error: READ_ONLY, code: 'INSTANCE_READ_ONLY' }, 403)
    await next()
  }
}
