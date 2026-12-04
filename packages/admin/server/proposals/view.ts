// packages/admin/server/proposals/view.ts
//
// What a proposal looks like to the one who asks (0.6 P2 spec §3.14, §3.15): the ledger entry with where it stands
// (`derived`), what its rules say (`evaluation`, and each rule as a sentence), which ops are stale, whether its branch
// stands, whether it waits on the actor (`needsYou`), and what the actor may write now (`can`, the machine's answer).
// Reading never writes, with two exceptions the spec asks for, both made inside the write lock: the page of a proposal
// builds its branch (a cache, §3.5) where this process has not, and the page of a proposal waiting on an outside
// system reads it and records what changed (P2-R12, §3.11 "Who triggers a read").

import { HttpError } from '../errors.ts'
import { isKnown, type Actor } from '../actor.ts'
import { Refusal } from '../changes/apply.ts'
import { MachineRefusal } from '../machines.ts'
import { readRuleContext } from '../governance/effective.ts'
import { diffText, isAncestor, mergesSaying, messageOf, resolveRev, showFile } from '../git.ts'
import type { RuleSummary } from '../changes/types.ts'
import { currentOf } from '../changes/stage.ts'
import { OUTCOME_TTL_MS } from '../systems/reader.ts'
import { buildBranch, buildFailureWords, builtRev, trunkMovedUnder, type BranchProposal } from './branch.ts'
import { readLedger, resolveTrunk } from './ledger.ts'
import { canWrite, cannotWrite, mayCheck, currentAttach, judgedBy, proposalContext, readOutcome, recordOutcome, type OutcomeSource } from './events.ts'
import type { ProposeDeps } from './propose.ts'
import { actHats, decidersOf, liveEvents, methodOf, type Proposal } from '../../lib/proposals.mjs'
import { HOUSE_IDENT, TRAILER, parseTrailers } from '../../lib/trailers.mjs'
import { gitOpsOf } from '../../lib/ops.mjs'
import { pagesMadePublic, splitPage } from '../../lib/workspace/pages.mjs'
import { gitPages } from '../workspace/files.ts'
import { readConfig } from '../visibility/config.ts'
import type { ShownPrivate } from '../private/proposals.ts'
import { hatRef, parseHatRef } from '../../lib/hats.mjs'
import { describeRule, isWorkspaceSuggest, maintainerHat, validTrunkName, type Rule, type RoleBook } from '../../lib/rules.mjs'
import type { HatObservation } from '../../lib/hat-readings.mjs'
import type { evaluateAll } from '../../lib/evaluate.mjs'

export type BranchState = 'built' | 'missing'

/** The entry, its rule snapshot replaced by sentences (each rule as `evaluation.parts` holds it, too), and the rest. */
export interface ProposalView extends Omit<Proposal, 'rules'> {
  derived: string
  /** Set on a proposal built from a join request (network N2): where the change came from. */
  origin?: { kind: 'federation-request'; request: string; from: string }
  evaluation: ReturnType<typeof evaluateAll>
  rules: RuleSummary[]
  /** The positions of the ops whose record changed on the trunk since they were staged. */
  stale: number[]
  /** The actor's say is still wanted: a decider whose approval or ballot would count, who has not given one. */
  needsYou: boolean
  /** Who each actor of the proposal is, by id (walk fix wave 4, G9; routes.ts `withNames`): its author, everyone who wrote
   *  an event, who closed it. A member's answer only; absent for the public. */
  names?: Record<string, string>
  /** The events the actor may write now, as the proposal machine says (P4 §3.2: the client never decides). */
  can: string[]
  /** Each event the actor may not write now, with the machine's sentence: what a disabled action says (spec §3.14).
   *  Empty for one who is no member (they only read, and the page says why). */
  cannot: Record<string, string>
  /** Whether Check now may ask the outside system for a reading: true, or why not (POST …/check's guards). */
  check: true | string
  /** Whether `proposal/<id>` stands and, while the proposal is open, holds its current rev (an outdated branch is missing). */
  branchState: BranchState
  /** A read of the outside system failed, or its reading could not be recorded; or it read a mismatch the outside service
   *  has not seen, which is never recorded (fix I-1): its detail is then `mismatch`, and the prepared card says it. */
  attention?: { level: 'warn' | 'alert'; text: string; mismatch?: string }
  /** A proposal on private data (L5 §9.6), as shown to a viewer admitted to all of it: its private ops, merged from the
   *  store, beside its git `ops` (routes.ts, private/proposals.ts `shownTo`). */
  private?: ShownPrivate[]
  /** A proposal on private data shown to a viewer not admitted to it (rule 8): its title is "A change to a restricted
   *  collection" and it carries no op list. */
  restricted?: true
  /** The wearer list that stands for a deciding role's hat was not read whole (L2-C4: a tree off Celo, Ethereum and
   *  Sepolia, or a list that could not be read): the page says "wearer list partial" beside the tally, so "2 of 3" never
   *  reads as the whole role (L5 spec §7.3, Review Focus 5). Absent otherwise. */
  partial?: true
  /** With `partial`: the ids of the rules whose deciding role's hat has that list, so the page says it beside their
   *  tally only, never beside a rule decided by a role written with members (Task 9 M3). */
  partialRules?: string[]
}

/** GET /api/proposals/:id: the view and the diff `git diff <trunk>...proposal/<id>`, null with `note` when there is none. */
export interface ProposalDetail extends ProposalView {
  diff: string | null
  note?: string
  /** Each op's record as the trunk holds it now (null when there is none): what an op changes, and what a stale op finds. */
  current: (Record<string, unknown> | null)[]
  /** DAO-OS L6 Task 16b (R-L6-SUGGEST): for each git op that writes a page (`pages/<id>.md`), Compare's two texts, the page's
   *  body at the proposal's base (`was`; null for a page the base does not hold) and as the op writes it (`now`; null for a
   *  delete); null for any other op. Absent when no op writes a page. `widens` (Task 20 review I2): the op makes the page
   *  public, with this many subpages that take its level. */
  compare?: ({ was: string | null; now: string | null; widens?: number } | null)[]
}

/** A page's file (L6 §4.1): the only files Compare draws on a proposal. */
const PAGE_FILE = /^pages\/[^/]+\.md$/

type Book = RoleBook

/** What every view of one request reads once: the governance and members now, the reading of who asks (their hats, as
 *  observations), the moment, and who asks (null: no member). Each proposal's book is built from these and its own
 *  observations (`judge`, L5 spec §7.3). */
export interface ViewContext { governance: Record<string, unknown>; members: Record<string, unknown>[]; extra: HatObservation[]; now: Date; actor: string | null }

export function viewContext(repo: string, actor: Actor, now: Date): ViewContext {
  const rc = readRuleContext(repo, actor)
  if (rc.governance === null) {
    throw new HttpError(409, `data/governance.yaml cannot be read (${rc.problems[0] ?? rc.shape}), so no proposal can be evaluated.`)
  }
  return { governance: rc.governance, members: rc.members ?? [], extra: rc.observations ?? [], now, actor: isKnown(actor) ? actor.id : null }
}

/** The book proposal `entry` is judged by in this view, and who may write to it. */
export function judge(vc: ViewContext, entry: Proposal): { book: Book; known: string[] } {
  return judgedBy(vc.governance, vc.members, entry, vc.extra)
}

/**
 * The ids of the proposal's rules whose deciding role's hat has a partial wearer list (§7.3; per rule, Task 9 M3): of the
 * readings the proposal recorded on that hat (`opened_as`, each event's `as`, `closed.as`), the one with the highest
 * block, then the latest read time, then the later in the ledger, holds a list that was not read whole (`complete` not true). A complete list read later
 * says, for every account the proposal observed, whether it wears the hat, so it stands over an earlier partial one.
 */
export function partialRules(entry: Proposal, book: Book): string[] {
  const rules = entry.rules ?? []
  const partial = partialHats(entry, actHats(rules, book, 'approve'))
  return rules.filter(r => partial.includes(actHats([r], book, 'approve')[0] ?? '')).map(r => String(r.id))
}

/** Of `hats`, those whose standing list (the latest reading the proposal recorded on it) was not read whole. */
function partialHats(entry: Proposal, hats: string[]): string[] {
  if (hats.length === 0) return []
  const closed = entry.closed as { as?: unknown } | null | undefined
  const acts = [entry.opened_as, ...(entry.events ?? []).map(e => (e as { as?: unknown }).as), closed?.as]
    .filter((a): a is { hat: string; block: number; readAt: string; complete?: unknown } =>
      a !== null && typeof a === 'object' && typeof (a as { block?: unknown }).block === 'number' && typeof (a as { hat?: unknown }).hat === 'string')
  return hats.filter(hat => {
    let held: (typeof acts)[number] | null = null
    for (const a of acts) {
      const p = parseHatRef(a.hat)
      if (!p || hatRef(p.chain, p.hatId) !== hat) continue
      if (!held || a.block > held.block || (a.block === held.block && Date.parse(a.readAt) >= Date.parse(held.readAt))) held = a
    }
    return held !== null && held.complete !== true
  })
}

/** A rule of the snapshot as the Governance page writes a rule in force: one sentence, and where it is written. */
const summary = (id: string, rule: Rule, maintainers: string | null = null): RuleSummary =>
  ({ direct: methodOf(rule) === 'direct', sentence: `${describeRule(rule)}${maintainers ?? ''}`, source: `data/proposals.yaml ${id} rules: ${rule.id}` })

/** DAO-OS L6 R-L6-SUGGEST-2: for a member, who decides a suggestion under workspace/suggest, from data/members.yaml (the
 *  id where a member has no name); '' for any other rule. A `maintainer` role sourced from a hat is whoever wears it: the
 *  proposal's own readings name only those who acted, so it is said as the hat, with the wearers read so far (fix round
 *  2, review I2), never "nobody". */
function maintainersOf(rule: Rule, book: Book, members: Record<string, unknown>[]): string {
  if (!isWorkspaceSuggest(rule)) return ''
  const names = decidersOf(rule, book).map(m => String(members.find(e => String(e.id) === m)?.name ?? m))
  if (maintainerHat(book) !== undefined) {
    return `. The maintainers decide: whoever wears the hat the maintainer role is sourced from${names.length > 0 ? ` (read so far: ${names.join(', ')})` : ''}`
  }
  return `. The maintainers decide: ${names.length > 0 ? names.join(', ') : 'nobody, now'}`
}

/**
 * Whether the branch stands for the proposal as it is. While the proposal is open, a branch built from another rev (its
 * tip says which, `revMark`: a revise whose build failed leaves the old tip) is outdated, and reads missing until it is
 * built again. A closed proposal's branch is kept as it is and never rebuilt, so it is built when it is there.
 */
export async function branchStateOf(repo: string, entry: Proposal): Promise<BranchState> {
  if (entry.state === 'open') return (await builtRev(repo, String(entry.id))) === entry.rev ? 'built' : 'missing'
  return (await resolveRev(repo, `refs/heads/proposal/${entry.id}`)) === null ? 'missing' : 'built'
}

/**
 * Whether the proposal waits on `actor`: it is open and not stale, and some rule of it that collects approvals or
 * ballots is still pending, names the actor among its deciders, would count their approval (not the author's unless
 * the rule sets `self_approve`), and the machine lets them give it now; and they have not acted yet (an approval or
 * ballot on the current rev, or an objection it has not answered). A consent window asks nobody to act.
 */
export function needsYou(entry: Proposal, state: string, evaluation: ReturnType<typeof evaluateAll>, can: string[], actor: string, book: Book): boolean {
  if (entry.state !== 'open' || state === 'stale') return false
  const acted = liveEvents(entry as never).some(e => e.by === actor && (e.kind === 'approve' || e.kind === 'vote' || (e.kind === 'object' && !e.answered)))
  if (acted) return false
  return evaluation.parts.some(({ rule, evaluation: ev }) => {
    const method = methodOf(rule)
    if (ev.state !== 'pending' || !['approve', 'direct', 'vote'].includes(String(method))) return false
    if (!decidersOf(rule, book).includes(actor)) return false
    if (method !== 'vote' && actor === entry.author && (rule as { self_approve?: boolean }).self_approve !== true) return false
    return can.includes(method === 'vote' ? 'vote' : 'approve')
  })
}

/** Whether a mechanical replay of an open proposal would bring anything from the trunk's tip (final review I4). */
async function replayWanted(repo: string, entry: Proposal): Promise<boolean> {
  if (entry.state !== 'open') return false
  const trunk = await resolveTrunk(repo)
  return trunkMovedUnder(repo, entry, validTrunkName(trunk) === true ? `refs/heads/${trunk}` : 'HEAD')
}

/** The view of one entry. */
export async function viewOf(repo: string, entry: Proposal, vc: ViewContext): Promise<ProposalView> {
  const trunkMoved = vc.actor !== null && (await replayWanted(repo, entry))
  const { book, known } = judge(vc, entry)
  const { state, context, evaluation, stale } = proposalContext(repo, entry, vc.now, book, known, { trunkMoved })
  const can = vc.actor === null ? [] : canWrite(state, context, entry, vc.actor)
  const cannot = vc.actor === null ? {} : cannotWrite(state, context, entry, vc.actor)
  const { rules, ...rest } = entry
  return {
    ...rest, derived: state, evaluation, rules: (rules ?? []).map(r => summary(String(entry.id), r, vc.actor === null ? null : maintainersOf(r, book, vc.members))), stale,
    needsYou: vc.actor === null ? false : needsYou(entry, state, evaluation, can, vc.actor, book),
    can, cannot, check: vc.actor === null ? 'only a member can ask the system for a reading.' : mayCheck(entry, state, context),
    branchState: await branchStateOf(repo, entry),
    ...(() => { const ids = partialRules(entry, book); return ids.length > 0 ? { partial: true as const, partialRules: ids } : {} })(),
  }
}

/** The entries of the ledger, or a 409 that says why the file cannot be read. */
function entriesOf(repo: string): Proposal[] {
  const read = readLedger(repo)
  if (read.problems.length > 0) throw new Refusal(409, { code: 'LEDGER', error: read.problems[0]! })
  return read.entries
}

/** The view of proposal `id` as `actor` sees it now; 404 when the ledger does not hold it. */
export async function viewById(repo: string, id: string, actor: Actor, now: Date): Promise<ProposalView> {
  const entry = entriesOf(repo).find(e => String(e.id) === id)
  if (!entry) throw new HttpError(404, `The ledger has no proposal ${id}.`)
  return viewOf(repo, entry, viewContext(repo, actor, now))
}

/** GET /api/proposals: every proposal the ledger holds, in its order, as the one who asks (`actor`) sees it. */
export async function listViews(repo: string, actor: Actor, now: Date): Promise<ProposalView[]> {
  const vc = viewContext(repo, actor, now)
  const out: ProposalView[] = []
  for (const entry of entriesOf(repo)) out.push(await viewOf(repo, entry, vc))
  return out
}

export interface DetailDeps extends Pick<ProposeDeps, 'build' | 'startBranch'> {
  withLock: <T>(fn: () => Promise<T>) => Promise<T>
  now: Date
  /** The outside systems' reader. Absent: a visit reads nothing and says so. */
  systems?: OutcomeSource
  /** When each attach was last read by a visit, and what it raised: a visit reads at most once per the reader's window. */
  visits: Map<string, { at: number; attention?: ProposalView['attention'] }>
  /** The last page build that failed, per proposal: the rev and the trunk tip it was tried at, and the note. It is not
   *  tried again at the same rev and tip, which would fail the same way (and run the hooks again). */
  failedBuilds: Map<string, { rev: string; tip: string; note: string }>
  /** The commit this process built for an open proposal's page (`buildPage`), per proposal: of which ops, and on which commit. */
  drawn: Map<string, { ops: string; from: string; commit: string }>
  /** Hosted (L9 §5.5): the branch a visit builds is authored by the Hub. */
  hosted?: boolean
  /** Writes are off (Lane 3 Task 11, C1): a visit builds no branch and records no system reading. */
  readOnly?: boolean
  /** The Hub's builds of the pages (draft 007): a visit that finds none asks for one here, and builds nothing itself. */
  pages: { want: (id: string) => void }
}

/** The note a visit answers while the Hub builds the proposal's page (draft 007): the page is told when it is built. */
export const BEING_BUILT = (id: string) => `There is no diff to show yet: proposal ${id} is being built, and this page shows it when it is.`

/** The note a visit answers while writes are off and the proposal's branch is missing or outdated. */
export const READ_ONLY_NO_DIFF = (id: string) => `There is no diff to show: this Hub is read-only, so it builds no branch for proposal ${id}.`

const firstLine = (err: unknown): string => (err instanceof Error ? err.message : String(err)).trim().split('\n')[0] ?? ''

/**
 * A page visit's system read (P2-R12): when the proposal is open and has a live attach on its current rev, and the one
 * visiting is a member, read the outcome as POST …/check does (outside the write lock), and record a changed reading
 * (inside it). At most once per attach per the reader's window (`OUTCOME_TTL_MS`). A failed read records nothing and is
 * the view's attention; so is a reading that could not be recorded, and a mismatch the outside service has not seen
 * (fix I-1: never recorded, so every member who visits is told by the attention). A proposal the machine takes no system event for now
 * (a stale one) is not read.
 */
async function visitRead(repo: string, actor: Actor, entry: Proposal, deps: DetailDeps): Promise<ProposalView['attention']> {
  const attach = currentAttach(entry)
  // Recording a reading appends to the ledger (ledger 149's path): not while writes are off.
  if (deps.readOnly || entry.state !== 'open' || !attach) return undefined
  const key = `${entry.id}\0${attach.id}`
  const last = deps.visits.get(key)
  // Fix I-1: one who is no member asks for no read, but is told of the unrecorded mismatch a member's read found for this
  // attach (a signer may be no member of the Hub): nothing else of the reading, which is the members'.
  if (!isKnown(actor)) return last?.attention?.mismatch !== undefined ? last.attention : undefined
  if (last && deps.now.getTime() - last.at < OUTCOME_TTL_MS) return last.attention
  let attention: ProposalView['attention']
  try {
    const read = await readOutcome(repo, actor, String(entry.id), deps.systems, deps.now)
    deps.visits.set(key, { at: deps.now.getTime() })
    const recorded = await deps.withLock(() => recordOutcome(repo, actor, String(entry.id), read, { now: () => deps.now, startBranch: deps.startBranch }))
    attention = recorded.attention
  } catch (err) {
    if (err instanceof MachineRefusal) return undefined
    if (!(err instanceof HttpError)) throw err
    attention = { level: 'warn', text: `the system's reading was not recorded: ${firstLine(err)}` }
  }
  deps.visits.set(key, { at: deps.now.getTime(), ...(attention ? { attention } : {}) })
  return attention
}

/** The merge on the trunk that ratified `entry`: a merge whose trailers name the proposal and, where the ledger records it,
 *  its decision; the newest such. Null where the trunk holds none. Reads only. */
async function landedMerge(repo: string, trunk: string, entry: Proposal): Promise<string | null> {
  const id = String(entry.id)
  const closed = entry.closed !== null && typeof entry.closed === 'object' ? entry.closed as { decision?: unknown } : {}
  const decision = typeof closed.decision === 'string' && closed.decision !== '' ? closed.decision : null
  const words = [`${TRAILER.proposal}: ${id}`, ...(decision ? [`${TRAILER.decision}: ${decision}`] : [])]
  for (const sha of await mergesSaying(repo, `refs/heads/${trunk}`, words)) {
    const said = parseTrailers(await messageOf(repo, sha))
    if (said.proposal === id && (decision === null || said.decision === decision)) return sha
  }
  return null
}

const NO_OPS = (id: string) => `There is no diff to show: proposal ${id} changes no file.`
const NO_TRUNK = (id: string, trunk: string) => `There is no diff to show: this repository has no branch "${trunk}" to build proposal/${id} on.`

/** Where proposal `entry`'s branch stands, if that is a commit of the trunk (at `tip`) and the branch holds its current rev;
 *  else null. */
async function standsOn(repo: string, entry: Proposal, tip: string | null): Promise<string | null> {
  if (tip === null || (await branchStateOf(repo, entry)) === 'missing') return null
  const parent = await resolveRev(repo, `refs/heads/proposal/${String(entry.id)}^`)
  return parent !== null && (await isAncestor(repo, parent, tip)) ? parent : null
}

/** The commit this process built of `entry`'s ops, where its branch stands; null where it built none, or git no longer keeps it. */
async function builtFor(repo: string, trunk: string, entry: Proposal, deps: Pick<DetailDeps, 'drawn'>): Promise<string | null> {
  const tip = await resolveRev(repo, `refs/heads/${trunk}`), known = deps.drawn.get(String(entry.id))
  if (!known || known.ops !== JSON.stringify(entry.ops) || known.from !== (await standsOn(repo, entry, tip))) return null
  return (await resolveRev(repo, `${known.commit}^{commit}`)) === null ? null : known.commit
}

/** What the Hub builds for an open proposal's page (draft 007; a visit never builds): inside the write lock, and only if,
 *  read there, it is still open and still needs it; on where its branch stands, else the trunk's tip; as ratify builds,
 *  the repository's hooks and all. A build that fails is kept as the page's note, and not tried again until the
 *  proposal's rev or the trunk's tip moves. Writes off: nothing. */
export type PageBuildDeps = Pick<DetailDeps, 'withLock' | 'build' | 'startBranch' | 'failedBuilds' | 'drawn' | 'hosted' | 'readOnly'>
export async function buildPage(repo: string, id: string, deps: PageBuildDeps): Promise<void> {
  if (deps.readOnly) return
  const trunk = await resolveTrunk(repo, deps.startBranch)
  if (validTrunkName(trunk) !== true) return
  await deps.withLock(async () => {
    const entry = entriesOf(repo).find(e => String(e.id) === id)
    if (!entry || entry.state !== 'open' || entry.ops.length === 0) return
    if (await builtFor(repo, trunk, entry, deps)) return
    const tip = await resolveRev(repo, `refs/heads/${trunk}`)
    if (tip === null) return
    const tried = deps.failedBuilds.get(id)
    if (tried && tried.rev === entry.rev && tried.tip === tip) return
    const places = [...new Set([(await standsOn(repo, entry, tip)) ?? tip, tip])]
    for (const [n, from] of places.entries()) {
      try {
        const made = await (deps.build ?? buildBranch)(repo, { id, author: entry.author, ops: entry.ops as BranchProposal['ops'] }, from, deps.hosted ? { ident: HOUSE_IDENT } : {})
        deps.failedBuilds.delete(id)
        deps.drawn.set(id, { ops: JSON.stringify(entry.ops), from, commit: made.made ?? made.tip })
        return
      } catch (err) {
        if (!(err instanceof Error)) throw err
        if (n < places.length - 1) continue
        // Every viewer reads the note: the field errors, never the local path a failed build used, which is logged here.
        const { words, left } = buildFailureWords(err)
        if (left) console.warn(`proposal/${id} could not be built for its page: ${left}`)
        deps.failedBuilds.set(id, { rev: String(entry.rev), tip, note: `There is no diff to show: proposal/${id} could not be built: ${words}` })
      }
    }
  })
}

/** The Hub's builds of open proposals' pages, one at a time in the background: `want` puts one first (a visit), `warm`
 *  queues every open one (the Hub's start); each that ends tells the pages (`told`). `idle` settles once none is left. */
export function pageBuilds(o: { readOnly?: boolean; open: () => string[]; build: (id: string) => Promise<void>; told: () => void }): { want: (id: string) => void; warm: () => void; idle: () => Promise<void> } {
  const queue: string[] = []
  let running: Promise<void> | null = null
  const run = async () => {
    for (let id = queue.shift(); id !== undefined; id = queue.shift()) {
      try { await o.build(id) } catch (err) { console.warn(`proposal/${id} could not be built for its page: ${err instanceof Error ? err.message : String(err)}`) }
      o.told()
    }
  }
  const kick = () => { if (running === null && queue.length > 0) running = run().finally(() => { running = null; kick() }) }
  return {
    want: id => { if (o.readOnly) return; const at = queue.indexOf(id); if (at >= 0) queue.splice(at, 1); queue.unshift(id); kick() },
    warm: () => { if (o.readOnly) return; for (const id of o.open()) if (!queue.includes(id)) queue.push(id); kick() },
    idle: async () => { while (running !== null) await running },
  }
}

/** The diff of proposal `id` against the trunk. A ratified proposal's is what its merge brought: the commit ratify built from
 *  the approved ops, against the trunk it was built on, whatever a branch of its name holds since. An open proposal's is
 *  drawn from a commit this process built from the ledger's ops (`buildPage`: the Hub's, in the background, never the
 *  visit's), never from what its branch holds: the branch only says where, its parent when that is on the trunk and holds
 *  its current rev, else the trunk's tip. Where the Hub has not built it yet, the visit asks for it and answers at once
 *  that it is being built (draft 007); the page is told when it is. Any other closed one's is its branch, as kept,
 *  where the branch still holds its rev, and none, with the reason, where it does not; so is an open one's while writes are off.
 *  Nothing is built for these: a build is a write.
 *  Null, with the reason, when there is nothing to draw. A build that failed at the proposal's rev and the trunk's tip is
 *  not tried again until one of them moves: its note is answered. */
async function diffOf(repo: string, id: string, deps: DetailDeps): Promise<{ diff: string | null; note?: string }> {
  const trunk = await resolveTrunk(repo, deps.startBranch)
  const named = validTrunkName(trunk)
  if (named !== true) return { diff: null, note: `There is no diff to show: "${trunk}" cannot be the trunk: ${named}` }
  const ref = `refs/heads/proposal/${id}`
  const read = () => entriesOf(repo).find(e => String(e.id) === id) ?? null
  const draw = async (rev: string) => ({ diff: await diffText(repo, `refs/heads/${trunk}`, rev) })
  const first = read()
  if (first && first.state === 'ratified') {
    const merge = await landedMerge(repo, trunk, first)
    if (merge) return { diff: await diffText(repo, `${merge}^2^`, `${merge}^2`) }
  }
  if (first && first.state === 'open') {
    const have = await builtFor(repo, trunk, first, deps)
    if (have) return draw(have)
    if (deps.readOnly) return (await branchStateOf(repo, first)) === 'missing' ? { diff: null, note: READ_ONLY_NO_DIFF(id) } : draw(ref)
    // Draft 007: a visit builds nothing. What would stop the Hub's build is said as it was; otherwise the Hub is asked to
    // build it, first, and the page is told when it is.
    if (first.ops.length === 0) return { diff: null, note: NO_OPS(id) }
    const tip = await resolveRev(repo, `refs/heads/${trunk}`)
    if (tip === null) return { diff: null, note: NO_TRUNK(id, trunk) }
    const tried = deps.failedBuilds.get(id)
    if (tried && tried.rev === first.rev && tried.tip === tip) return { diff: null, note: tried.note }
    deps.pages.want(id)
    return { diff: null, note: BEING_BUILT(id) }
  }
  if ((await resolveRev(repo, ref)) === null) {
    return { diff: null, note: `There is no diff to show: proposal ${id} is ${first?.state ?? 'not in the ledger'}, and its branch proposal/${id} is not in this repository.` }
  }
  // A closed proposal with nothing to read on the trunk: its branch only while it holds the rev it was closed at.
  if (first && first.state !== 'open' && (await builtRev(repo, id)) !== first.rev) {
    return { diff: null, note: `There is no diff to show: proposal ${id} is ${first.state}, and its branch proposal/${id} no longer holds what it proposed.` }
  }
  return draw(ref)
}

/** GET /api/proposals/:id: the view, the diff, each op's record now, and a visit's system read. 404 for a proposal the ledger does not hold. */
export async function detailView(repo: string, id: string, actor: Actor, deps: DetailDeps): Promise<ProposalDetail> {
  const found = entriesOf(repo).find(e => String(e.id) === id)
  if (!found) throw new HttpError(404, `The ledger has no proposal ${id}.`)
  const attention = await visitRead(repo, actor, found, deps)
  const diff = await diffOf(repo, id, deps)
  const entry = entriesOf(repo).find(e => String(e.id) === id) ?? found
  const view = await viewOf(repo, entry, viewContext(repo, actor, deps.now))
  // The git ops' records (a private placeholder names none): positions as `stale` counts them.
  const current = gitOpsOf(entry.ops).map(op => (op.op === 'file' ? null : currentOf(repo, String(op.record))))
  // DAO-OS L6 Task 16b: a page's text at the proposal's base beside the text its op writes (Compare, old next to new).
  const compare = await Promise.all(gitOpsOf(entry.ops).map(async raw => {
    const op = raw as { op: string; path?: unknown; text?: unknown }
    if (op.op !== 'file' || typeof op.path !== 'string' || !PAGE_FILE.test(op.path)) return null
    const was = entry.base ? await showFile(repo, String(entry.base), op.path).catch(() => null) : null
    // Task 20 review I2 (PF-R97): an open proposal that makes the page public says how many of its subpages go public with
    // it (those that take its level), read against the git pages as they are; every member reads a git page.
    const page = op.path.slice('pages/'.length, -'.md'.length)
    const made = entry.state === 'open' && typeof op.text === 'string' ? pagesMadePublic(gitPages(repo), page, op.text, readConfig(repo)) : []
    return { was: was === null ? null : splitPage(was).body, now: typeof op.text === 'string' ? splitPage(op.text).body : null,
      ...(made.includes(page) ? { widens: made.length - 1 } : {}) }
  }))
  return { ...view, ...diff, current, ...(compare.some(c => c !== null) ? { compare } : {}), ...(attention ? { attention } : {}) }
}
