import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join, normalize } from 'node:path'
import { leadsOutside } from '../resources/mount.ts'
import { readRegistry } from '../registry.ts'
import { gitUrlProblem } from '../../launcher/git-write.ts'
import { HttpError } from '../errors.ts'
import { failingFileChecks } from '../resources/adapters/modules.ts'
import { idOf, list, str } from '../resources/util.ts'
import { readYamlObject } from '../resources/util.ts'
import { fetchRemote, validBranchName } from '../git.ts'
import { checkLinksAndRecords, lookupTarget } from '../federation/atproto/read.ts'
import { networkFetch, networkLookup, networkResolveTxt } from '../net.ts'
import { publishLinksOperation } from '../federation/atproto/publish.ts'
import { federationNodeOperations } from '../federation/node.ts'
import { federationHubOperations } from '../federation/hub.ts'
import { resolveTrunk } from '../proposals/ledger.ts'
import { kmsSrc, vendorProblem } from '../knowledge/kms.ts'
import { validTrunkName } from '../../lib/rules.mjs'
import type { Kind, Resource } from '../resources/types.ts'
import type { FetchLike } from '../systems/driver.ts'
import { publishNotOffered } from '../knowledge/publish-offer.ts'

/** True when the instance's own .gitignore names the mount (or repos/ above it): read from the file, since an adopted repo keeps its own. */
function mountIgnored(repo: string, mount: string): boolean {
  let text: string
  try { text = readFileSync(join(repo, '.gitignore'), 'utf8') } catch { return false }
  const parts = mount.split('/')
  const names = new Set<string>()
  for (let n = 1; n <= parts.length; n++) {
    const dir = parts.slice(0, n).join('/')
    for (const f of [dir, `${dir}/`, `${dir}/*`, `${dir}/**`]) { names.add(f); names.add(`/${f}`) }
  }
  return text.split(/\r?\n/).some(l => names.has(l.trim()))
}

/** A command the executor spawns (never through a shell), and the repository paths it may change. */
export interface Planned { cmd: string; args: string[]; writes: string[] }
/** Work done inside the server process: it changes no file, and answers the text for the job's log. `summary` is what a
 *  confirmation shows, for one that reaches the network (the `fetch` operation). */
export interface InProcess { inProcess: (repo: string, signal: AbortSignal) => Promise<string>; summary?: string }
export interface Variant { label: string; params: Record<string, unknown>; unavailable: string | null }

export interface ParamsSchema {
  type: 'object'; additionalProperties: false
  properties?: Record<string, Record<string, unknown>>; required?: string[]
}

export type Refreshed = 'records' | 'modules' | 'crew' | 'fleet' | 'sources' | 'federation'

/** The adapters to read again when `op` ends. */
export const refreshedAdapters = (op: Pick<Operation, 'refreshes'>): Refreshed[] => [op.refreshes].flat()

export interface Operation {
  id: string
  kinds: Kind[]
  label: (r: Resource) => string
  effect: 'reads' | 'changes'
  network: boolean
  timeoutMs: number
  params: ParamsSchema
  /** One action per variant (a module's command checks); the UI sends the variant's params. */
  variants?: (r: Resource) => Variant[]
  /** null when the operation can run on this resource; otherwise the sentence saying why not. */
  unavailable: (r: Resource, repo: string) => string | null
  /** `ctx.startBranch` is the branch the server started on (the trunk when governance names none). A plan may be async. */
  plan: (r: Resource, params: Record<string, unknown>, repo: string, ctx?: { startBranch?: string }) => Planned | InProcess | Promise<Planned | InProcess>
  /** The adapter to read again when a job ends, because what it shows may have changed. */
  refreshes: Refreshed | Refreshed[]
}

/** The server asks for a confirmation (a planned nonce) before anything that changes a file or
 *  a running agent, and before anything that reaches the network. */
export const needsConfirm = (op: Pick<Operation, 'effect' | 'network'>): boolean => op.effect === 'changes' || op.network

const mountPath = (r: Resource): string | null => {
  const m = r.facts.mount
  return m && typeof m === 'object' && typeof (m as { path?: unknown }).path === 'string' ? (m as { path: string }).path : null
}

/** The System's entry in data/systems.yaml, read server-side. */
const entryOf = (repo: string, r: Resource): Record<string, unknown> | null => {
  try { return (readRegistry(repo, 'systems').entries ?? []).find(e => `system:${String(e.id)}` === r.id) ?? null } catch { return null }
}

const NO_PARAMS: ParamsSchema = { type: 'object', additionalProperties: false }
const SEC = 1000

const crewScript = (repo: string) => join(repo, 'scripts', 'crew.mjs')
const noCrew = (repo: string) => (existsSync(crewScript(repo)) ? null : "crew isn't installed here (no scripts/crew.mjs)")
const doctorScript = (r: Resource) => `${idOf(r.id).replace(/^org-os-/, '')}:doctor`
const npmScripts = (repo: string): Record<string, unknown> => {
  try { return (JSON.parse(readFileSync(join(repo, 'package.json'), 'utf8')) as { scripts?: Record<string, unknown> }).scripts ?? {} }
  catch { return {} }
}
/** The kms CLI the commons is read from (`kmsSrc`: the repository's own, else the one this server shipped beside). */
const kmsCli = (repo: string) => join(kmsSrc(repo), 'cli.mjs')
const noKms = (repo: string) => (existsSync(kmsCli(repo)) ? vendorProblem(repo) : 'the KMS is not here (no org-os-kms cli.mjs beside this repository or this app)')

/** Characters that mean something only to a shell. The platform runs commands without one, so
 *  a check that needs them would not do what its author meant; it is left to a terminal. */
const SHELL = /[|&;<>()$`\\"'*?~{}[\]#\n]/

/** Operations the spec leaves out of the platform (§5.1, §3.15: stash, clean, reset and force; push exists only as the share operation). A command
 *  check naming one is refused even when it has no shell character, because it would run anyway. */
const RULED_OUT = ['stash', 'clean', 'reset', 'clean-worktrees', '--force', '--force-with-lease', '-f', '--hard', '--yes', '-D', 'push', '--mirror', '--delete']

export function commandArgv(text: string): { cmd: string; args: string[] } | string {
  if (SHELL.test(text)) return `"${text}" holds a shell character; the platform runs commands without a shell, so run this check in a terminal`
  const [cmd, ...args] = text.trim().split(/\s+/)
  const ruled = [cmd, ...args].find(t => RULED_OUT.includes(t))
  if (ruled !== undefined) return `"${text}" names ${ruled}, which the platform never runs (spec §5.1: stash, clean, reset and force are left out); run it in a terminal if you mean it`
  return cmd ? { cmd, args } : 'the check names no command'
}

/** A record's id as crew may take it: a plain positional that cannot start an option and cannot
 *  climb out of crew's memory folder. Anything else is refused, never escaped. */
const SAFE_ID = /^[A-Za-z0-9][A-Za-z0-9._-]*$/
export const safeId = (id: string): string | null => (SAFE_ID.test(id) ? id : null)
const unsafeId = (id: string) => `this id cannot be passed to crew safely: "${id}"`
/** The reason a crew call cannot take this resource's id, or null. */
const idProblem = (r: Resource): string | null => (safeId(idOf(r.id)) === null ? unsafeId(idOf(r.id)) : null)
const refuse = (problem: string | null): void => { if (problem !== null) throw new HttpError(409, `Not run: ${problem}.`) }

/** What the two atproto operations reach the network with (ruling R12). A running server uses `LIVE`; the acceptance
 *  pilot hands `startServer` a fake network in-process, which `catalogueWith` puts in their place. There is no switch, flag
 *  or environment variable for it: `allowPlaceholderLexicons` reaches the publisher only through this object. */
export interface OperationNetwork {
  fetch: FetchLike
  lookup: (host: string) => Promise<string[]>
  resolveTxt: (name: string) => Promise<string[][]>
  /** Lets the publisher write `example.*` lexicons (ruling R10). The network's own lexicon is not one, so it changes
   *  nothing unless a placeholder is set in its place. Only tests and the acceptance pilot set it. */
  allowPlaceholderLexicons?: boolean
  /** Where the publisher reads `ATPROTO_APP_PASSWORD`. Default: the server's own environment. Two servers in one process
   *  (the pilot) each get their own. */
  env?: Record<string, string | undefined>
}
const LIVE: OperationNetwork = { fetch: networkFetch, lookup: networkLookup, resolveTxt: networkResolveTxt }

/** `federation.check-links`, reading through `net`. */
const checkLinksOperation = (net: OperationNetwork): Operation => ({
  // N2 Tasks 2 and 3: read another instance's federation.json, and atproto records. With `address` it looks that one
  // hub up (the Ask form's "Look it up"); with `did` or `handle`, that one account, checked both ways (migration's
  // "Look it up"); without, every peer that has a url and no folder here, and every DID federation.yaml lists, this
  // instance's own included, each from its own PDS. It writes only the caches, under stateDir, outside the
  // repository, so the executor sees no changed file.
  id: 'federation.check-links', kinds: ['instance'], label: () => 'Check links', effect: 'reads', network: true,
  timeoutMs: 120 * SEC,
  params: { type: 'object', additionalProperties: false, properties: {
    address: { type: 'string', maxLength: 2048 }, did: { type: 'string', maxLength: 2048 }, handle: { type: 'string', maxLength: 253 },
  } },
  refreshes: 'fleet',
  unavailable: r => (r.facts.self === true ? null : "offered on this instance's own card"),
  plan: (_r, params) => {
    const target = lookupTarget(params)
    if ('problem' in target) throw new HttpError(422, target.problem)
    const summary = target.kind === 'address' ? `read ${target.value}: a download, it changes no file`
      : target.kind === 'did' ? `look up ${target.value} on atproto: a download, it changes no file`
      : target.kind === 'handle' ? `look up ${target.value} on atproto, both ways: a download, it changes no file`
      : "read the federation.json of each peer that has a url and no folder here, and the atproto records of every DID federation.yaml lists, this instance's own included: a download, it changes no file"
    return {
      summary,
      inProcess: (repo, signal) => checkLinksAndRecords(repo, params, { fetch: net.fetch, lookup: net.lookup, resolveTxt: net.resolveTxt }, signal),
    }
  },
})

export const CATALOGUE: Operation[] = [
  {
    // The commons' one run (spec §4.3, K-1): the app plans it and shows the receipt; the CLI writes. `--apply` is what
    // makes it a write, and the static plane it writes is declared so a surprise is a surprise.
    id: 'knowledge.publish', kinds: ['knowledge'], label: () => 'Publish the commons', effect: 'changes', network: true,
    timeoutMs: 300 * SEC, params: NO_PARAMS, refreshes: 'sources',
    // Offered only in a public plane: elsewhere the sequence, in plain words, instead of a command that ends in a refusal.
    unavailable: (_r, repo) => noKms(repo) ?? publishNotOffered(existsSync(join(repo, 'kms.yaml')) ? readYamlObject(join(repo, 'kms.yaml')) : {}),
    plan: (_r, _p, repo) => {
      const kms = existsSync(join(repo, 'kms.yaml')) ? readYamlObject(join(repo, 'kms.yaml')) as Record<string, unknown> : {}
      const publish = (kms.publish ?? {}) as Record<string, unknown>
      const dir = typeof publish.static_dir === 'string' && publish.static_dir !== '' ? publish.static_dir : 'public'
      return { cmd: process.execPath, args: [kmsCli(repo), 'publish', '--apply', '--dir', repo], writes: [`${dir}/`, 'data/kms-published.json'] }
    },
  },
  {
    id: 'module.checks', kinds: ['module'], label: () => 'Re-run checks', effect: 'reads', network: false,
    timeoutMs: 30 * SEC, params: NO_PARAMS, refreshes: 'modules',
    unavailable: r => (list(r.facts.fileChecks).length ? null : 'this module declares no file checks'),
    plan: r => ({
      inProcess: async repo => list(r.facts.fileChecks).map(p => {
        const [fails] = failingFileChecks(repo, [p])
        return fails ? `✗ ${fails}\n` : `✓ ${p}\n`
      }).join(''),
    }),
  },
  {
    id: 'module.command-check', kinds: ['module'], label: () => 'Run check', effect: 'changes', network: true,
    timeoutMs: 300 * SEC, refreshes: 'modules',
    params: { type: 'object', additionalProperties: false, required: ['index'], properties: { index: { type: 'integer', minimum: 0 } } },
    variants: r => list(r.facts.commandChecks).map((text, index) => {
      const argv = commandArgv(text)
      return { label: `Run check: ${text}`, params: { index }, unavailable: typeof argv === 'string' ? argv : null }
    }),
    unavailable: r => (list(r.facts.commandChecks).length ? null : 'this module declares no command checks'),
    plan: (r, p) => {
      const text = list(r.facts.commandChecks)[Number(p.index)]
      if (text === undefined) throw new HttpError(422, `This module has no command check number ${String(p.index)}.`)
      const argv = commandArgv(text)
      if (typeof argv === 'string') throw new HttpError(409, `Not run: ${argv}.`)
      return { ...argv, writes: [] }
    },
  },
  {
    id: 'module.doctor', kinds: ['module'], label: () => 'Run doctor', effect: 'reads', network: true,
    timeoutMs: 120 * SEC, params: NO_PARAMS, refreshes: 'modules',
    unavailable: (r, repo) => (npmScripts(repo)[doctorScript(r)] ? null : `no "${doctorScript(r)}" script in package.json`),
    plan: r => ({ cmd: 'npm', args: ['run', doctorScript(r)], writes: [] }),
  },
  {
    id: 'seat.report', kinds: ['seat'], label: () => 'Read latest report', effect: 'reads', network: false,
    timeoutMs: 10 * SEC, params: NO_PARAMS, refreshes: 'crew',
    unavailable: (r, repo) => idProblem(r) ?? (existsSync(join(repo, 'memory', 'crew', `${idOf(r.id)}.md`)) ? null : 'this seat has no record file'),
    plan: r => {
      refuse(idProblem(r))
      return {
        inProcess: async repo => {
          const text = readFileSync(join(repo, 'memory', 'crew', `${idOf(r.id)}.md`), 'utf8')
          return text.length > 65_536 ? `…\n${text.slice(-65_536)}` : text
        },
      }
    },
  },
  {
    id: 'seat.read-pane', kinds: ['seat'], label: () => 'Read pane', effect: 'reads', network: false,
    timeoutMs: 10 * SEC, params: NO_PARAMS, refreshes: 'crew',
    unavailable: r => (!str(r.facts.pane) ? 'this seat records no herdr pane' : r.facts.state === null ? 'the seat has no live agent' : null),
    plan: r => ({ cmd: 'herdr', args: ['pane', 'read', String(r.facts.pane), '--source', 'recent', '--lines', '80', '--format', 'text'], writes: [] }),
  },
  {
    id: 'seat.focus', kinds: ['seat'], label: () => 'Focus in herdr', effect: 'reads', network: false,
    timeoutMs: 10 * SEC, params: NO_PARAMS, refreshes: 'crew',
    unavailable: r => (str(r.facts.workspace) ? null : 'this seat records no herdr workspace'),
    plan: r => ({ cmd: 'herdr', args: ['workspace', 'focus', String(r.facts.workspace)], writes: [] }),
  },
  {
    id: 'seat.nudge', kinds: ['seat'], label: () => 'Nudge', effect: 'changes', network: false,
    timeoutMs: 60 * SEC, params: NO_PARAMS, refreshes: 'crew',
    unavailable: (r, repo) => idProblem(r) ?? noCrew(repo) ?? (r.facts.state === null ? 'the seat has no live agent' : null),
    plan: (r, _p, repo) => {
      refuse(idProblem(r))
      return { cmd: process.execPath, args: [crewScript(repo), 'nudge', idOf(r.id)], writes: ['memory/crew/'] }
    },
  },
  {
    id: 'seat.release', kinds: ['seat'], label: () => 'Release', effect: 'changes', network: false,
    timeoutMs: 120 * SEC, refreshes: 'crew',
    params: { type: 'object', additionalProperties: false, required: ['outcome'], properties: { outcome: { enum: ['done', 'abandoned'] } } },
    unavailable: (r, repo) => idProblem(r) ?? noCrew(repo),
    plan: (r, p, repo) => {
      refuse(idProblem(r))
      return { cmd: process.execPath, args: [crewScript(repo), 'release', idOf(r.id), '--outcome', String(p.outcome)], writes: ['memory/crew/'] }
    },
  },
  {
    id: 'role.seat', kinds: ['role'], label: r => `Seat ${idOf(r.id)}`, effect: 'changes', network: false,
    timeoutMs: 120 * SEC, refreshes: 'crew',
    params: {
      type: 'object', additionalProperties: false, required: ['brief', 'title'],
      properties: {
        brief: { type: 'string', minLength: 1, maxLength: 4000 },
        title: { type: 'string', minLength: 1, maxLength: 24 },
        task: { type: 'string', pattern: '^[A-Za-z0-9._-]+$' },
        base: { type: 'string', pattern: '^[A-Za-z0-9._][A-Za-z0-9._/-]*$' },
      },
    },
    unavailable: (r, repo) => idProblem(r) ?? noCrew(repo),
    // The brief goes last, after `--`, so a brief that starts with a dash is never read as a flag.
    plan: (r, p, repo) => {
      refuse(idProblem(r))
      return {
        cmd: process.execPath,
        args: [crewScript(repo), 'seat', idOf(r.id), '--title', String(p.title),
          ...(p.task ? ['--task', String(p.task)] : []), ...(p.base ? ['--base', String(p.base)] : []), '--', String(p.brief)],
        writes: ['memory/crew/'],
      }
    },
  },
  {
    // Clone a repo System into its mount (network N1, R10): only under repos/, which the instance ignores in git. The url is
    // checked by the launcher's rule and follows `--`; `ext::` transports are off. git refuses a non-empty folder itself.
    id: 'system.clone', kinds: ['system'], label: () => 'Clone', effect: 'changes', network: true,
    timeoutMs: 300 * SEC, params: NO_PARAMS, refreshes: 'records',
    unavailable: (r, repo) => {
      if (r.facts.kind !== 'repo') return 'Only a repo System can be cloned.'
      const mount = mountPath(r)
      if (mount === null) return 'This System has no mount to clone into.'
      const norm = normalize(mount)
      if (!/^repos\/[^/]/.test(norm) || norm.split(/[\\/]/).includes('..')) return 'Clone works for mounts under repos/, which the instance ignores in git.'
      if (leadsOutside(repo, norm)) return `${norm} leads outside this instance.`
      if (!mountIgnored(repo, norm)) return "Add repos/ to this instance's .gitignore first, so the clone stays out of its history."
      try { if (readdirSync(join(repo, norm)).length > 0) return `${norm} is already there, with files in it.` } catch { /* not there: fine */ }
      // The address comes from the registry here, never from the resource's facts (which every client reads).
      const url = entryOf(repo, r)?.url
      if (typeof url !== 'string' || url === '') return 'This System has no address to clone from.'
      return gitUrlProblem(url)
    },
    plan: async (r, _p, repo) => {
      const mount = normalize(mountPath(r) ?? '')
      const entry = entryOf(repo, r)
      // An absent branch means the remote's default: git is told no branch, so a repo whose default is master clones too.
      const branch = str(entry?.branch)
      if (branch !== null && !(await validBranchName(repo, branch))) throw new HttpError(409, `Not cloned: "${branch}" is not a branch name git accepts. Nothing was changed.`)
      return { cmd: 'git', args: ['-c', 'protocol.ext.allow=never', 'clone', ...(branch !== null ? ['--branch', branch] : []), '--', String(entry?.url), join(repo, mount)], writes: [`${mount}/`] }
    },
  },
  {
    id: 'instance.assess', kinds: ['instance'], label: () => 'Assess', effect: 'reads', network: false,
    timeoutMs: 180 * SEC, params: NO_PARAMS, refreshes: 'fleet',
    unavailable: (r, repo) => !existsSync(join(repo, 'scripts', 'doctor.mjs')) ? 'instance-doctor is not here (no scripts/doctor.mjs)'
      : !str(r.facts.localPath) ? 'no clone of this instance on this machine' : null,
    plan: (r, _p, repo) => ({ cmd: process.execPath, args: [join(repo, 'scripts', 'doctor.mjs'), 'assess', '--dir', String(r.facts.localPath)], writes: [] }),
  },
  {
    id: 'instance.analyze', kinds: ['instance'], label: () => 'Re-analyze fleet', effect: 'changes', network: false,
    timeoutMs: 300 * SEC, params: NO_PARAMS, refreshes: 'fleet',
    unavailable: (r, repo) => r.facts.self !== true ? "offered on this instance's own card"
      : !existsSync(join(repo, 'scripts', 'analyze-instances.mjs')) ? 'no scripts/analyze-instances.mjs here'
      : !existsSync(join(repo, 'data', 'instances.yaml')) ? 'no data/instances.yaml to analyze' : null,
    plan: (_r, _p, repo) => ({ cmd: process.execPath, args: [join(repo, 'scripts', 'analyze-instances.mjs')], writes: ['memory/reports/'] }),
  },
  {
    // The one network read of the proposal loop (0.6 P2 spec §3.12, P2-R31): `git fetch origin`, through git.ts's guard. It
    // writes only the remote-tracking refs and FETCH_HEAD, so it declares no writes and moves no HEAD. Sync starts with it.
    id: 'fetch', kinds: ['instance'], label: () => 'Fetch', effect: 'reads', network: true,
    timeoutMs: 120 * SEC, params: NO_PARAMS, refreshes: 'fleet',
    unavailable: r => (r.facts.self === true ? null : "offered on this instance's own card"),
    plan: () => ({
      summary: 'fetch origin: it downloads, it changes no file',
      inProcess: async repo => { await fetchRemote(repo, 'origin'); return 'Fetched origin.\n' },
    }),
  },
  {
    // Share (0.6 P2 spec §3.10, P2-R18, R28, R31): push the trunk to origin, never forced. The refspec is built here from
    // the trunk, which is checked first: there is no argument to carry a `+`, a second ref, a flag or another remote. An
    // explicit refspec on the command line overrides a configured `remote.origin.push`. The executor runs it like any
    // command; it moves no HEAD and writes no file, so it declares no writes.
    id: 'share', kinds: ['instance'], label: () => 'Share', effect: 'changes', network: true,
    timeoutMs: 120 * SEC, params: NO_PARAMS, refreshes: 'fleet',
    unavailable: r => (r.facts.self === true ? null : "offered on this instance's own card"),
    plan: async (_r, _p, repo, ctx) => {
      const trunk = await resolveTrunk(repo, ctx?.startBranch)
      const named = validTrunkName(trunk)
      if (named !== true) throw new HttpError(409, `Not shared: "${trunk}" cannot be the trunk: ${named} Name another in data/governance.yaml (governance.trunk). Nothing was pushed.`)
      if (!(await validBranchName(repo, trunk))) throw new HttpError(409, `Not shared: git does not accept "${trunk}" as a branch name, so it cannot be the trunk. Nothing was pushed.`)
      return { cmd: 'git', args: ['push', '--', 'origin', `refs/heads/${trunk}:refs/heads/${trunk}`], writes: [] }
    },
  },
  checkLinksOperation(LIVE),
  // N2 Task 7: publish this org's own link records, planned from federation.yaml on the trunk and written through its
  // kms atproto session. Its plan reads only the cache of the last check; its job re-reads, re-plans and writes the
  // network and a receipt under stateDir, never a file in the repository.
  publishLinksOperation({ fetch: LIVE.fetch, lookup: LIVE.lookup, env: process.env }),
  // N2 Task 8: the node's side of asking to join. Sending and following the answer are confirmed; they write only under
  // stateDir. Neither publishes on atproto: that stays the separate, confirmed `federation.publish-links`.
  ...federationNodeOperations(),
  // N2 Task 9: the hub's side. Polling fills the inbox and replying keeps a receipt, both under stateDir; receiving and
  // deciding are actor routes (server/federation/routes.ts). Neither publishes on atproto: `federation.publish-links` does.
  ...federationHubOperations(),
  {
    id: 'connector.ingest', kinds: ['connector'], label: () => 'Ingest', effect: 'changes', network: true,
    timeoutMs: 600 * SEC, params: NO_PARAMS, refreshes: 'sources',
    unavailable: (_r, repo) => noKms(repo),
    plan: (r, _p, repo) => {
      const target = str(r.facts.target) ?? '.'
      const store = target.replace(/\/+$/, '')
      return {
        cmd: process.execPath, args: [kmsCli(repo), 'ingest', '--connector', idOf(r.id), '--dir', repo],
        writes: store === '.' || store === '' ? ['.'] : [`${store}/`, 'data/kms-cursors.json'],
      }
    },
  },
]

export const opById = (id: string): Operation | undefined => CATALOGUE.find(o => o.id === id)

/** The catalogue with `net` in place of the live network for the two atproto operations (ruling R12): every other
 *  operation is the same object. `startServer({ network })` mounts it; nothing else does. */
export function catalogueWith(net: OperationNetwork): Operation[] {
  return CATALOGUE.map(op => op.id === 'federation.check-links' ? checkLinksOperation(net)
    : op.id === 'federation.publish-links'
      ? publishLinksOperation({ fetch: net.fetch, lookup: net.lookup, env: net.env ?? process.env, ...(net.allowPlaceholderLexicons ? { allowPlaceholderLexicons: true } : {}) })
      : op)
}
