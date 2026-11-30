/** What a person says of a note (its maturity, where it now is, who says so, and the day) is one answer. Waiting in a tray or in a
 *  proposal while the trunk moves, it goes whole or stays whole, and it is never put on words that were not read. By the doors
 *  a person has: stage, Keep mine or Take theirs, Apply; propose, replay. A fresh instance each time. */
import { execSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { parse, stringify } from 'yaml'
import { afterEach, describe, expect, it } from 'vitest'
import { createApp } from '../../../server/app.ts'
import { mountProposals } from '../../../server/proposals/routes.ts'
import { mountKnowledge } from '../../../server/knowledge/routes.ts'
import { isStale, mergeOp, rebaseOp } from '../../../server/changes/merge.ts'
import { baseOf } from '../../../server/changes/canonical.ts'
import { mergeLedgers } from '../../../lib/proposals.mjs'
import { sittingOps } from '../../../lib/workspace/review.mjs'
import { FIXTURE_NOW, makeKmsInstance, type FixtureInstance } from './fixture.ts'

let instance: FixtureInstance | null = null
afterEach(() => { instance?.cleanup(); instance = null })
const CLAIMS = 'data/kb/claim-evidence.yaml', SLUG = 'seed-swap-notes', RECORD = `knowledge:claim-evidence/${SLUG}`
const ME = { id: 'member-b', name: 'Member B', kind: 'person' }, DAY = '2026-11-29'
const MEMBERS = `schema_version: "2.0"
members:
  - { id: member-b, name: Member B, kind: person, handles: { git: ["member-b@example.test"] } }
  - { id: steward-a, name: Steward A, kind: person, handles: { git: ["steward-a@example.test"] } }
`
const ASKED = `schema_version: "2.0"
governance:
  model: consensus
  roles:
    maintainer: { members: [steward-a] }
    member: { all: true }
  rules:
    - { id: publishing, applies_to: [workspace], propose: member, decide: { by: maintainer, method: approve, count: 1 } }
  decisions: []
`
const git = (dir: string, c: string) => execSync(`git -C "${dir}" ${c}`, { stdio: 'pipe' }).toString()
function world(o: Record<string, unknown>, rules?: string): string {
  instance = makeKmsInstance(); const dir = instance.dir; const p = join(dir, CLAIMS)
  const doc = parse(readFileSync(p, 'utf8')); Object.assign(doc.entries[SLUG], o); writeFileSync(p, stringify(doc).replace(/last_reviewed: (\d{4}-\d{2}-\d{2})$/gm, 'last_reviewed: "$1"')) // a day as the Hub writes it
  writeFileSync(join(dir, 'data/members.yaml'), MEMBERS); if (rules) writeFileSync(join(dir, 'data/governance.yaml'), rules)
  git(dir, 'init -q -b main'); git(dir, 'config user.email member-b@example.test'); git(dir, 'config user.name Test'); git(dir, 'add -A'); git(dir, 'commit -qm fixture'); return dir
}
const entry = (dir: string): Record<string, unknown> => parse(readFileSync(join(dir, CLAIMS), 'utf8')).entries[SLUG]
async function post(dir: string, path: string, body: unknown) {
  const app = createApp(dir, (a, ctx) => { mountProposals(a, { repo: dir, withLock: ctx.withLock, startBranch: 'main', now: () => new Date(FIXTURE_NOW) }); mountKnowledge(a, { repo: dir, withLock: ctx.withLock, now: () => FIXTURE_NOW }) })
  const r = await app.request(path, { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } })
  return { status: r.status, body: await r.json().catch(() => null) as unknown }
}
const answer = (verdict: string, by = ME.id, day = DAY) => sittingOps([{ record: RECORD, verdict }], { by, day })
const X = 'steward-a', RAW = { maturity: 'raw', lifecycle_state: 'raw-lead' }
const TRACED_BY_X = { maturity: 'source-linked', lifecycle_state: 'source-linked', reviewed_by: X }, TRACED_BY_ME = { ...TRACED_BY_X, reviewed_by: ME.id }
const REVIEWED_BY_X = { maturity: 'reviewed', lifecycle_state: 'human-reviewed', reviewed_by: X, last_reviewed: '2026-11-28' }
/** The note as it is on the trunk, changed there by somebody else and committed. */
function trunk(dir: string, o: Record<string, unknown>) {
  const p = join(dir, CLAIMS), doc = parse(readFileSync(p, 'utf8')); Object.assign(doc.entries[SLUG], o)
  writeFileSync(p, stringify(doc).replace(/last_reviewed: (\d{4}-\d{2}-\d{2})$/gm, 'last_reviewed: "$1"')); git(dir, 'commit -qam outside')
}
const view = async (dir: string) => (await (await createApp(dir).request('/api/changes')).json()) as { ops: { set: Record<string, unknown> }[]; stale: number[] }
async function waiting(had: Record<string, unknown>, mine: string, since: Record<string, unknown>, set: Record<string, unknown> = {}) {
  const dir = world(had); const ops = answer(mine).map(op => ({ ...op, set: { ...op.set, ...set } }))
  const st = await post(dir, '/api/changes/ops', { ops }); expect(st.status, JSON.stringify(st.body)).toBe(200); trunk(dir, since); return dir
}
const keep = (dir: string, which: 'mine' | 'theirs') => post(dir, '/api/changes/ops/0/rebase', { keep: which })
const apply = (dir: string) => post(dir, '/api/changes/apply', {})
const OTHER = 'Other words, that nobody read.', MOVED = /Its words changed since you read it/, UNTOLD = /cannot be told/
const ASKED_OF_ALL = ASKED.replace('applies_to: [workspace]', 'applies_to: [workspace, publication]')
const FOUR = ['maturity', 'lifecycle_state', 'reviewed_by', 'last_reviewed']
const said = (e: Record<string, unknown>) => Object.fromEntries(FOUR.filter(k => e[k] !== undefined).map(k => [k, e[k]]))

describe('a proposal’s base that is not where its op was staged', () => {
  const proposed = async (had: Record<string, unknown>, mine: string | Record<string, unknown>, since: Record<string, unknown>) => {
    const dir = world(had, ASKED_OF_ALL); const st = await post(dir, '/api/changes/ops', { ops: typeof mine === 'string' ? answer(mine) : [{ op: 'update', record: RECORD, set: mine }] }); expect(st.status, JSON.stringify(st.body)).toBe(200)
    const made = await post(dir, '/api/proposals', { title: 'An answer' }); expect(made.status, JSON.stringify(made.body)).toBe(201)
    const id = git(dir, 'for-each-ref --format="%(refname:short)" refs/heads/proposal').trim().replace('proposal/', ''); if (Object.keys(since).length > 0) trunk(dir, since)
    const ledger = () => (parse(readFileSync(join(dir, 'data/proposals.yaml'), 'utf8')).proposals as Record<string, unknown>[]).find(q => q.id === id)!
    return { dir, id, ledger, replay: (choose: string) => post(dir, `/api/proposals/${id}/replay`, { choose }), branch: (): Record<string, unknown> => parse(git(dir, `show refs/heads/proposal/${id}:${CLAIMS}`)).entries[SLUG] }
  }
  // By hand, or by a merge of two ledgers: the base is put past the words' change, so the record there is the one as it now is.
  const past = async (had: Record<string, unknown>, mine: string | Record<string, unknown>) => {
    const p = await proposed(had, mine, { claim: OTHER }); const f = join(p.dir, 'data/proposals.yaml'); const tip = git(p.dir, 'rev-parse HEAD').trim()
    writeFileSync(f, readFileSync(f, 'utf8').split(String(p.ledger().base)).join(tip)); git(p.dir, 'commit -qam past'); expect(p.ledger().base).toBe(tip); return p
  }
  it.each([['Reviewed', TRACED_BY_ME, 'reviewed'], ['a public use', { ...REVIEWED_BY_X, public_use: 'internal-only' }, { public_use: 'reviewed-for-explanation' }]])('%s is not carried: what the note said when it was read cannot be told', async (_n, had, mine) => {
    const p = await past(had, mine as never); const was = p.ledger(); const r = await p.replay('mine'); expect(r.status, JSON.stringify(r.body)).toBe(409); expect(JSON.stringify(r.body)).toMatch(UNTOLD); expect(p.ledger()).toEqual(was)
  })
  it('what takes the note back is', async () => {
    const p = await past({ ...REVIEWED_BY_X, public_use: 'ok-with-caveat' }, { public_use: 'internal-only' }); const r = await p.replay('mine'); expect(r.status, JSON.stringify(r.body)).toBe(200); expect(p.branch()).toMatchObject({ public_use: 'internal-only', claim: OTHER })
  })
  // The same by two clones and Sync: one revises the proposal to Reviewed, the other's words move and it replays it later. The later
  // revise gives the ops and the later replay gives the base (lib/proposals.mjs `mergeLedgers`).
  it('nor by Sync: one clone’s answer over a base where the other’s words had moved', async () => {
    const p = await proposed({ ...TRACED_BY_ME, public_use: 'ok-with-caveat' }, { public_use: 'internal-only' }, {}); const f = join(p.dir, 'data/proposals.yaml'); const was = p.ledger(), start = git(p.dir, 'rev-parse HEAD').trim()
    const at = async (path: string, body: unknown, when: string, status = 200) => { const app = createApp(p.dir, (a, ctx) => { mountProposals(a, { repo: p.dir, withLock: ctx.withLock, startBranch: 'main', now: () => new Date(when) }) }); const r = await app.request(path, { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } }); const text = await r.text(); expect(r.status, text).toBe(status); return text }
    const op = (was.ops as { base: string }[])[0]!
    await at(`/api/proposals/${p.id}/revise`, { ops: [{ op: 'update', record: RECORD, set: { maturity: 'reviewed', lifecycle_state: 'human-reviewed', reviewed_by: ME.id, last_reviewed: DAY }, base: op.base }] }, '2026-11-29T10:00:00Z'); const revised = p.ledger()
    git(p.dir, 'branch revised'); git(p.dir, `checkout -q -B main ${start}`); git(p.dir, `update-ref -d refs/heads/proposal/${p.id}`); trunk(p.dir, { claim: OTHER })
    await at(`/api/proposals/${p.id}/replay`, { choose: 'mine' }, '2026-11-29T11:00:00Z'); const replayed = p.ledger()
    const merged = mergeLedgers([was], [revised], [replayed]) as unknown as { ok: boolean; entries: Record<string, unknown>[] }; expect(merged.ok, JSON.stringify(merged)).toBe(true); const e = merged.entries[0]!
    expect(e.ops).toEqual(revised.ops); expect(e.base).toBe(replayed.base); expect(e.base).not.toBe(revised.base) // what Sync gives
    const doc = parse(readFileSync(f, 'utf8')) as { proposals: Record<string, unknown>[] }; doc.proposals = doc.proposals.map(q => (q.id === p.id ? e : q)); writeFileSync(f, stringify(doc)); git(p.dir, 'commit -qam sync')
    expect(await at(`/api/proposals/${p.id}/replay`, { choose: 'mine' }, '2026-11-29T12:00:00Z', 409)).toMatch(UNTOLD); expect(p.ledger()).toEqual(e)
  })
})

describe('what takes a note back is never held up, from where nothing had been read of it either', () => {
  const SHOWN = { ...RAW, public_use: 'source-linked-unreviewed' }
  const waits = async (had: Record<string, unknown>, what: Record<string, unknown>, since: Record<string, unknown>) => {
    const dir = world(had); const st = await post(dir, '/api/changes/ops', { ops: [{ op: 'update', record: RECORD, set: what }] }); expect(st.status, JSON.stringify(st.body)).toBe(200); trunk(dir, since); return dir
  }
  it.each(['held', 'deprecated', 'archived'])('a raw note shown marked, "%s", and its words moved: saved', async maturity => {
    const dir = await waits(SHOWN, { maturity }, { claim: OTHER }); expect((await view(dir)).stale).toEqual([]); const r = await apply(dir); expect(r.status, JSON.stringify(r.body)).toBe(200); expect(entry(dir)).toMatchObject({ maturity, claim: OTHER })
  })
})

describe('the operator’s flag and the AI mark are where a note stands, and not its words', () => {
  const staged = async (had: Record<string, unknown>, what: Record<string, unknown>, since: Record<string, unknown>) => {
    const dir = world(had); const st = await post(dir, '/api/changes/ops', { ops: [{ op: 'update', record: RECORD, set: what }] }); expect(st.status, JSON.stringify(st.body)).toBe(200); trunk(dir, since); expect((await view(dir)).stale).toEqual([0]); return dir
  }
  const SINCE: [string, Record<string, unknown>][] = [['the flag', { publish: true }], ['the mark', { ai_assisted: false }]]
  it.each(SINCE)('%s moved: an answer is asked of the person, and Keep mine keeps it', async (_n, since) => {
    const dir = await staged(TRACED_BY_ME, { maturity: 'reviewed', lifecycle_state: 'human-reviewed', reviewed_by: ME.id, last_reviewed: DAY }, since)
    const k = await keep(dir, 'mine'); expect(k.status, JSON.stringify(k.body)).toBe(200); expect((await apply(dir)).status).toBe(200); expect(entry(dir)).toMatchObject({ maturity: 'reviewed', reviewed_by: ME.id, last_reviewed: DAY, ...since })
  })
  it.each(SINCE)('%s moved: a public use is not carried, and it is said to be where it stands', async (_n, since) => {
    const dir = await staged({ ...REVIEWED_BY_X, public_use: 'internal-only' }, { public_use: 'reviewed-for-explanation' }, since); const k = await keep(dir, 'mine'); expect(k.status).toBe(409); expect(JSON.stringify(k.body)).toMatch(/Where it stands changed since you read it/)
  })
})

describe('what lets a note out, or makes it count as reviewed, takes nothing back', () => {
  const HELD = { ...RAW, maturity: 'held', public_use: 'ok-with-caveat' } // an agent's, that nobody reviewed: no name, no day
  it.each([['out of "held" by "deprecated": a library that does not mark would show it', HELD, { maturity: 'deprecated' }], ['by "archived"', HELD, { maturity: 'archived' }], ['by nothing in its place', HELD, { maturity: null }],
    ['a person’s own draft, at home, made deprecated: it counts as reviewed from then on', { ai_assisted: false, maturity: 'draft', lifecycle_state: 'extracted', public_use: 'internal-only' }, { maturity: 'deprecated' }]])('%s', async (_n, had, what) => {
    const dir = world(had as never); const st = await post(dir, '/api/changes/ops', { ops: [{ op: 'update', record: RECORD, set: what }] }); expect(st.status, JSON.stringify(st.body)).toBe(200); trunk(dir, { claim: OTHER }); const was = readFileSync(join(dir, CLAIMS), 'utf8')
    expect((await view(dir)).stale).toEqual([0]); expect((await apply(dir)).status).toBe(409); expect((await keep(dir, 'mine')).status).toBe(409); expect(readFileSync(join(dir, CLAIMS), 'utf8')).toBe(was)
  })
})

describe('an answer cleared takes the note back, with no other maturity in its place', () => {
  it.each([['who and the day, left on a draft', { ...REVIEWED_BY_X, maturity: 'draft', lifecycle_state: 'extracted' }, { reviewed_by: null, last_reviewed: null }], ['the whole answer of a review', { ...REVIEWED_BY_X, public_use: 'ok-with-caveat' }, { maturity: null, reviewed_by: null, last_reviewed: null }]])('%s, and the words moved: saved', async (_n, had, what) => {
    const dir = world(had); const st = await post(dir, '/api/changes/ops', { ops: [{ op: 'update', record: RECORD, set: what }] }); expect(st.status, JSON.stringify(st.body)).toBe(200); trunk(dir, { claim: OTHER }); expect((await view(dir)).stale).toEqual([])
    const r = await apply(dir); expect(r.status, JSON.stringify(r.body)).toBe(200); expect(entry(dir)).toMatchObject({ claim: OTHER }); for (const k of Object.keys(what)) expect(entry(dir), k).not.toHaveProperty(k)
  })
})

describe('a day is a review’s: a step down that gives one takes nothing back', () => {
  it('"A draft" with a new name and day over a review, and the words moved', async () => {
    const dir = world({ ...REVIEWED_BY_X, public_use: 'internal-only' }); const st = await post(dir, '/api/changes/ops', { ops: [{ op: 'update', record: RECORD, set: { maturity: 'draft', reviewed_by: ME.id, last_reviewed: DAY } }] }); expect(st.status, JSON.stringify(st.body)).toBe(200); trunk(dir, { claim: OTHER }); const was = readFileSync(join(dir, CLAIMS), 'utf8')
    expect((await view(dir)).stale).toEqual([0]); expect((await keep(dir, 'mine')).status).toBe(409); expect(readFileSync(join(dir, CLAIMS), 'utf8')).toBe(was)
  })
})

describe('"raw" again is a step down from a draft too', () => {
  it.each(['draft', 'candidate'])('from "%s", and the words moved: saved', async was => {
    const dir = world({ ...RAW, maturity: was, public_use: 'internal-only' }); const st = await post(dir, '/api/changes/ops', { ops: [{ op: 'update', record: RECORD, set: { maturity: 'raw' } }] }); expect(st.status, JSON.stringify(st.body)).toBe(200); trunk(dir, { claim: OTHER })
    expect((await view(dir)).stale).toEqual([]); const r = await apply(dir); expect(r.status, JSON.stringify(r.body)).toBe(200); expect(entry(dir)).toMatchObject({ maturity: 'raw', claim: OTHER })
  })
})

describe('an edit that takes the note back and says something more in the same breath', () => {
  it.each([['held', { maturity: 'held' }], ['marked high risk', { high_risk: true }]])('%s, and marked for public use: asked of the person; Take theirs keeps what takes it back and gives up the rest', async (_n, back) => {
    const dir = world({ ...RAW, public_use: 'ok-with-caveat' }); const st = await post(dir, '/api/changes/ops', { ops: [{ op: 'update', record: RECORD, set: { ...back, public_use: 'source-linked-unreviewed' } }] }); expect(st.status, JSON.stringify(st.body)).toBe(200); trunk(dir, { claim: OTHER })
    expect((await view(dir)).stale).toEqual([0]); expect((await keep(dir, 'mine')).status).toBe(409); expect((await keep(dir, 'theirs')).status).toBe(200); expect((await view(dir)).ops.map(o => o.set)).toEqual([back])
    expect((await apply(dir)).status).toBe(200); expect(entry(dir)).toMatchObject({ claim: OTHER, public_use: 'ok-with-caveat', ...back })
  })
})

describe('an answer the note already has', () => {
  it('beside a new one, only who and the day are kept of what it has: no other field', async () => {
    const dir = world({ maturity: 'source-linked', lifecycle_state: 'human-reviewed', reviewed_by: ME.id, public_use: 'internal-only' }); const r = await post(dir, '/api/changes/ops', { ops: [{ op: 'update', record: RECORD, set: { maturity: 'reviewed', lifecycle_state: 'human-reviewed', reviewed_by: ME.id, last_reviewed: DAY, public_use: 'internal-only', claim: entry(dir).claim } }] })
    expect(r.status, JSON.stringify(r.body)).toBe(200); expect((await view(dir)).ops.map(o => o.set)).toEqual([{ maturity: 'reviewed', reviewed_by: ME.id, last_reviewed: DAY }])
  })
  it('is no change: nothing waits in the tray, and not a name and a day that change nothing', async () => {
    const dir = world({ maturity: 'reviewed', lifecycle_state: 'human-reviewed', reviewed_by: ME.id, last_reviewed: DAY }); const r = await post(dir, '/api/changes/ops', { ops: answer('reviewed') })
    expect(r.status, JSON.stringify(r.body)).toBe(200); expect((await view(dir)).ops).toEqual([])
  })
})

describe('a record of another collection', () => {
  it('keeps no name and day it has already, whatever its maturity becomes', () => {
    const current = { id: 'a', maturity: 'draft', reviewed_by: ME.id, last_reviewed: DAY }; const set = { maturity: 'reviewed', reviewed_by: ME.id, last_reviewed: DAY }
    expect(mergeOp([], { op: 'update', record: 'projects:a', set }, current)).toMatchObject([{ set: { maturity: 'reviewed' } }]); expect(Object.keys((mergeOp([], { op: 'update', record: 'projects:a', set }, current)[0] as { set: object }).set)).toEqual(['maturity'])
  })
})
