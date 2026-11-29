/** The knowledge routes: the collection, one entry, the peers and the runs. Reads only — the gate preview (T2) and
 *  prepared edits (T3) mount from their own files, so a reader can see that this file writes nothing. */
import type { Context, Hono } from 'hono'
import { HttpError } from '../errors.ts'
import { JobStore, type JobRecord } from '../state.ts'
import { acrossOf, entryShelfOf, shelfViewOf } from './across.ts'
import { putForwardOf } from './put-forward.ts'
import { dryRead, previewEntry, publishPlan } from './gate.ts'
import { readEntry, readKnowledge } from './read.ts'
import { checkAddress, publicZip, publicationOf, publish, setAddress, type ReadAddress } from './publication.ts'
import { reviewQueueOf } from './review.ts'
import { agentOf, setAgent, startAgent, stopAgent, type AgentSet } from './agent.ts'
import { addFiles, askForDrafts, loadingOf, takeIn } from './loading.ts'
import { bringNeeds, libraryNeeds } from './needs.ts'
import { applyEdit, prepareEdit, type EditRequest } from './write.ts'
import { knownActorOf, readerOf } from '../request.ts'
import { fileReader } from '../workspace/reads.ts'
import type { RunRow } from './types.ts'

export interface KnowledgeRoutesDeps {
  repo: string
  /** The repository's one write lock: an apply writes a file and makes a commit. */
  withLock?: <T>(fn: () => Promise<T>) => Promise<T>
  /** The app's own job records — the runs that touched the commons, with their receipts (§4.5). */
  jobs?: JobStore
  /** The clock, for tests. */
  now?: () => string
  /** The network index the window's shelf reads (W1): a SQLite file or a snapshot directory, opened read-only; null: none. */
  indexPath?: string | null
  /** The list in force of who asked not to be shown (a path; null: none), asked at each reading: the portals' own
   *  (portal/v2/leaveOffList.ts). Not given, the one the environment names. */
  leaveOff?: () => string | null
  /** How the address of the public files is read back (L3). Tests give their own; else the server's guarded fetch. */
  readAddress?: ReadAddress
}

/** Which runs are the commons': this lane's own operations, and the connector ingest that feeds the canon. */
const isKnowledgeRun = (op: string): boolean => op.startsWith('knowledge.') || op === 'connector.ingest'

/** A job record as the row the page draws: the house's own sentence, and what it changed. */
export const runRow = (job: JobRecord): RunRow => ({
  id: job.id,
  op: job.op,
  label: job.op === 'connector.ingest' ? 'ingest' : job.op.replace(/^knowledge\./, ''),
  status: job.status,
  at: job.created,
  sentence: job.sentence ?? '',
  changed: job.changed ?? [],
})

const BODY = 'The body must be {"fields": {…}} — the entry’s fields, with the values to set.'

/** An edit's body: `{ fields }`, and for an apply the `base` the prepare answered with. */
async function readEdit(c: { req: { json: () => Promise<unknown> } }): Promise<EditRequest> {
  let body: unknown
  try { body = await c.req.json() } catch { throw new HttpError(400, BODY) }
  if (body === null || typeof body !== 'object' || Array.isArray(body)) throw new HttpError(400, BODY)
  const { fields, base } = body as { fields?: unknown; base?: unknown }
  if (fields === null || typeof fields !== 'object' || Array.isArray(fields)) throw new HttpError(400, BODY)
  return { fields: fields as EditRequest['fields'], ...(typeof base === 'string' ? { base } : {}) }
}

export function mountKnowledge(app: Hono, { repo, jobs, withLock = fn => fn(), now = () => new Date().toISOString(), indexPath = null, leaveOff, readAddress }: KnowledgeRoutesDeps): void {
  const runs = (): RunRow[] => (jobs ? jobs.list(undefined, 50).filter(j => isKnowledgeRun(j.op)).slice(0, 8).map(runRow) : [])

  // 0.7.2 (review I1): the canon is data/kb/**. A viewer the `files` section keeps it from is answered as for a route that
  // is not there, on every knowledge route, before the canon is read. Each route asks it itself (a catch-all handler would
  // escape the hosted write classes, L9 §5.4).
  const canonKept = (c: Context): void => {
    if (!fileReader(c, repo)('data/kb/x.yaml')) throw new HttpError(404, 'Not found.')
  }
  const k = {
    get: (path: string, h: (c: Context) => Response | Promise<Response>) => app.get(path, c => { canonKept(c); return h(c) }),
    post: (path: string, h: (c: Context) => Response | Promise<Response>) => app.post(path, c => { canonKept(c); return h(c) }),
  }

  // The canon's slash in `<type>/<slug>` is encoded by the client; Hono decodes each segment.
  k.get('/api/knowledge/entry/:type/:slug', async c => {
    const { type, slug } = c.req.param()
    return c.json(await readEntry(repo, type, slug, { now: now() }))
  })

  // What the library needs to work on its own (the no-developer round, L1): the launcher brings it when it opens one; here it
  // is said, and brought when a member asks.
  k.get('/api/knowledge/needs', async c => c.json(libraryNeeds(repo)))
  k.post('/api/knowledge/needs', async c => {
    knownActorOf(c)
    return c.json(await withLock(() => bringNeeds(repo)))
  })

  // Loading (library L4): files added on this machine, what is drafted from them, and taking the drafts in.
  k.get('/api/knowledge/loading', async c => c.json(await loadingOf(repo)))
  // One request for everything that waits (L2). It starts nothing.
  k.post('/api/knowledge/loading/ask', async c => {
    knownActorOf(c)
    return c.json(await withLock(() => askForDrafts(repo)))
  })
  // The group's agent, started by a person's click and by nothing else (L2; the operator, 29 Nov).
  k.get('/api/knowledge/agent', async c => c.json(await agentOf(repo)))
  k.post('/api/knowledge/agent', async c => {
    knownActorOf(c)
    const body = await c.req.json().catch(() => null) as { kind?: unknown; program?: unknown } | null
    setAgent(repo, body?.kind === null ? null : { kind: body?.kind, program: body?.program } as AgentSet)
    return c.json(await agentOf(repo))
  })
  k.post('/api/knowledge/agent/start', async c => {
    knownActorOf(c)
    await withLock(() => startAgent(repo))
    return c.json(await agentOf(repo))
  })
  k.post('/api/knowledge/agent/stop', async c => {
    knownActorOf(c)
    await stopAgent(repo)
    return c.json(await agentOf(repo))
  })
  k.post('/api/knowledge/sources', async c => {
    knownActorOf(c)
    const body = await c.req.json().catch(() => null) as { files?: unknown } | null
    if (!Array.isArray(body?.files) || body.files.length === 0) throw new HttpError(400, 'The body must be {"files": [{"name", "text"}]}.')
    const files = body.files as { name: string; text: string }[]
    return c.json(await withLock(() => addFiles(repo, files)))
  })
  k.post('/api/knowledge/loading/:id/take', async c => {
    const actor = knownActorOf(c)
    const { id } = c.req.param()
    return c.json(await withLock(() => takeIn(repo, id, actor)))
  })

  // The review queue: what awaits a person, by source. A verdict is a tray op, so nothing here writes.
  k.get('/api/knowledge/review', async c => c.json(await reviewQueueOf(repo, { now: now() })))

  k.get('/api/knowledge', async c => c.json(await readKnowledge(repo, { now: now(), runs: runs() })))

  /* ── the window: the library across groups (W1), read-only, members only ─────────────────────────────────────── */
  const across = { repo, indexPath, ...(leaveOff ? { leaveOff } : {}), now: () => new Date(now()) }
  k.get('/api/knowledge/across', async c => c.json(await acrossOf(across)))
  k.get('/api/knowledge/across/entry/:type/:slug', async c => {
    const { type, slug } = c.req.param()
    return c.json(await entryShelfOf(across, type, slug))
  })
  k.get('/api/knowledge/across/:subject', async c => {
    const { subject } = c.req.param()
    return c.json(await shelfViewOf(across, subject))
  })

  // Putting a note forward (the window, W2): what it would do and where it stands, for this person. Read-only: the
  // put forward itself is the tray's op and the house's Propose.
  k.get('/api/knowledge/entry/:type/:slug/put-forward', async c => {
    const { type, slug } = c.req.param()
    return c.json(await putForwardOf(repo, type, slug, readerOf(c), { now: now() }))
  })

  /* ── the gate, read-only (T2): the app plans and previews; only the CLI writes (K-1) ─────────────────────────── */

  // What the commons shows for one entry: the projected face, and the API object beside it (K-5, K-7).
  k.get('/api/knowledge/entry/:type/:slug/preview', async c => {
    const { type, slug } = c.req.param()
    return c.json(await previewEntry(repo, type, slug, { now: now() }))
  })

  // The dry read: the selection run in memory. It writes nothing, and says so in its own answer.
  k.post('/api/knowledge/dry-read', async c => c.json(await dryRead(repo, { now: now() })))

  /* ── close and publish (the no-developer round, L3): it never sends ──────────────────────────────────────────── */
  k.get('/api/knowledge/publication', async c => c.json(await publicationOf(repo, readerOf(c), { now: now() })))
  k.post('/api/knowledge/publication', async c => {
    const actor = knownActorOf(c)
    const body = await c.req.json().catch(() => null) as { seen?: unknown } | null
    return c.json(await withLock(() => publish(repo, body?.seen, actor, { now: now() })))
  })
  k.post('/api/knowledge/publication/address', async c => {
    const actor = knownActorOf(c)
    const body = await c.req.json().catch(() => null) as { address?: unknown } | null
    return c.json(await withLock(() => setAddress(repo, body?.address, actor)))
  })
  k.post('/api/knowledge/publication/check', async c => {
    knownActorOf(c)
    return c.json(await checkAddress(repo, readAddress))
  })
  k.get('/api/knowledge/publication/zip', async c => {
    const { name, data } = await publicZip(repo)
    return new Response(new Uint8Array(data), { headers: { 'content-type': 'application/zip', 'content-disposition': `attachment; filename="${name}"`, 'cache-control': 'no-store' } })
  })

  // The preparation a run would make: joins, leaves, and the command that writes it.
  k.get('/api/knowledge/plan', async c => c.json(await publishPlan(repo, { now: now() })))

  /* ── a prepared edit, and its apply (T3, R-32): the canon's one write ──────────────────────────────────────── */

  // Nothing is written here: the answer is the change, and the base it must still match.
  k.post('/api/knowledge/entry/:type/:slug/prepare', async c => {
    const { type, slug } = c.req.param()
    const edit = await readEdit(c)
    return c.json(await prepareEdit(repo, type, slug, edit, { now: now() }, readerOf(c)))
  })

  // One file, one commit, the house's trailers, judged by the house's rules. A reader writes nothing: a git identity no
  // member holds is refused 403 with the house's sentence, and a hosted request with no session 401 (knownActorOf).
  k.post('/api/knowledge/entry/:type/:slug/apply', async c => {
    const { type, slug } = c.req.param()
    const edit = await readEdit(c)
    const actor = knownActorOf(c)
    return c.json(await withLock(() => applyEdit(repo, type, slug, edit, actor)))
  })
}
