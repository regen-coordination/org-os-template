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
import { isStale, rebaseOp } from '../../../server/changes/merge.ts'
import { baseOf } from '../../../server/changes/canonical.ts'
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

describe('Take theirs gives the whole answer up', () => {
  it.each([['draft', TRACED_BY_X], ['source-linked', { maturity: 'draft', lifecycle_state: 'extracted', reviewed_by: X }]])('my %s, after X reviewed it: X is the reviewer, on X’s day', async (mine, had) => {
    const dir = await waiting(had, mine, REVIEWED_BY_X); expect((await keep(dir, 'theirs')).status).toBe(200); await apply(dir); expect(said(entry(dir))).toEqual(REVIEWED_BY_X)
  })
  it('where X is new on the trunk too', async () => { const dir = await waiting(RAW, 'draft', REVIEWED_BY_X); await keep(dir, 'theirs'); await apply(dir); expect(said(entry(dir))).toEqual(REVIEWED_BY_X) })
  it('my Reviewed, for X’s "A draft": no day of mine and no name of mine is left on it', async () => {
    const now = { maturity: 'draft', lifecycle_state: 'extracted', reviewed_by: X }; const dir = await waiting(TRACED_BY_X, 'reviewed', now); await keep(dir, 'theirs'); await apply(dir); expect(said(entry(dir))).toEqual(now)
  })
  it('my Reviewed, where only the words moved', async () => {
    const dir = await waiting(TRACED_BY_ME, 'reviewed', { claim: OTHER }); expect((await keep(dir, 'theirs')).status).toBe(200); expect((await view(dir)).ops).toEqual([])
    expect(entry(dir)).toMatchObject({ ...TRACED_BY_ME, claim: OTHER }); expect(entry(dir)).not.toHaveProperty('last_reviewed')
  })
  it('what is no part of it stays: where the note may be shown', async () => {
    const dir = await waiting(TRACED_BY_X, 'draft', REVIEWED_BY_X, { review_needs: 'mine' }); await keep(dir, 'theirs'); expect((await apply(dir)).status).toBe(200)
    expect(said(entry(dir))).toEqual(REVIEWED_BY_X); expect(entry(dir).review_needs).toBe('mine')
  })
  it('it stays whole where none of it moved, nor the words: another field of the change did', async () => {
    const dir = await waiting(TRACED_BY_ME, 'reviewed', { review_needs: 'theirs' }, { review_needs: 'mine' }); expect((await view(dir)).stale).toEqual([0])
    await keep(dir, 'theirs'); expect((await apply(dir)).status).toBe(200); expect(entry(dir)).toMatchObject({ maturity: 'reviewed', reviewed_by: ME.id, last_reviewed: DAY, review_needs: 'theirs' })
  })
})

describe('Keep mine keeps the whole answer', () => {
  it('a second Reviewed by the same person, after the maturity moved', async () => {
    const dir = await waiting(TRACED_BY_ME, 'reviewed', { maturity: 'candidate' }); expect((await keep(dir, 'mine')).status).toBe(200)
    const r = await apply(dir); expect(r.status, JSON.stringify(r.body)).toBe(200); expect(entry(dir)).toMatchObject({ maturity: 'reviewed', reviewed_by: ME.id, last_reviewed: DAY, lifecycle_state: 'human-reviewed' })
  })
  it('after X reviewed it the same day: mine is the one that stands, name and day', async () => {
    const dir = await waiting(TRACED_BY_ME, 'reviewed', { maturity: 'field-informed', reviewed_by: X, last_reviewed: DAY }); await keep(dir, 'mine'); expect((await view(dir)).ops[0]!.set).toMatchObject({ maturity: 'reviewed', reviewed_by: ME.id, last_reviewed: DAY })
    expect((await apply(dir)).status).toBe(200); expect(entry(dir)).toMatchObject({ maturity: 'reviewed', reviewed_by: ME.id, last_reviewed: DAY })
  })
  it.each(['draft', 'source-linked'])('"%s" is not carried onto words that moved: it is said of them too', async mine => {
    const dir = await waiting(mine === 'draft' ? RAW : { ...TRACED_BY_ME, maturity: 'draft' }, mine, { claim: OTHER }); const was = readFileSync(join(dir, CLAIMS), 'utf8'); expect((await view(dir)).stale).toEqual([0])
    const r = await keep(dir, 'mine'); expect(r.status, JSON.stringify(r.body)).toBe(409); expect(JSON.stringify(r.body)).toMatch(MOVED); expect((await apply(dir)).status).toBe(409); expect(readFileSync(join(dir, CLAIMS), 'utf8')).toBe(was)
    await keep(dir, 'theirs'); expect((await view(dir)).ops).toEqual([])
  })
  it('where the trunk says all of it already, nothing is left to say', async () => {
    const dir = await waiting(TRACED_BY_ME, 'reviewed', { maturity: 'reviewed', lifecycle_state: 'human-reviewed', last_reviewed: DAY }); await keep(dir, 'mine'); expect((await view(dir)).ops).toEqual([])
  })
})

describe('Reviewed is of the words that were read', () => {
  const had: [string, Record<string, unknown>][] = [['a first', RAW], ['a second', TRACED_BY_ME], ['on a note without the mark', { ...RAW, ai_assisted: false }]]
  it.each(had)('%s: the words moved while it waited, so it is stale, and Apply writes nothing', async (_n, o) => {
    const dir = await waiting(o, 'reviewed', { claim: OTHER }); expect((await view(dir)).stale).toEqual([0]); const was = readFileSync(join(dir, CLAIMS), 'utf8')
    expect((await apply(dir)).status).toBe(409); expect(readFileSync(join(dir, CLAIMS), 'utf8')).toBe(was)
  })
  it.each(had)('%s: Keep mine does not carry it over, says why, and leaves it in the tray', async (_n, o) => {
    const dir = await waiting(o, 'reviewed', { claim: OTHER }); const r = await keep(dir, 'mine'); expect(r.status).toBe(409); expect(JSON.stringify(r.body)).toMatch(MOVED)
    expect((await view(dir)).stale).toEqual([0]); expect((await apply(dir)).status).toBe(409)
  })
  it('a word that came, and one that went, are words that moved', async () => {
    const dir = await waiting(TRACED_BY_ME, 'reviewed', { limits: 'new' }); expect((await view(dir)).stale).toEqual([0])
    instance!.cleanup(); const d2 = await waiting({ ...TRACED_BY_ME, limits: 'old' }, 'reviewed', { limits: undefined }); expect((await view(d2)).stale).toEqual([0])
  })
  it.each([['where it may be shown', { public_use: 'internal-only' }], ['what it needs', { review_needs: 'x' }], ['an id that publishing gave it', { id: '00000000-0000-4000-8000-000000000001' }], ['a private line', { notes: 'x' }]])('not words: %s. It is moved on and saved, as before', async (_n, since) => {
    const dir = await waiting(TRACED_BY_ME, 'reviewed', since); expect((await view(dir)).stale).toEqual([]); const r = await apply(dir); expect(r.status, JSON.stringify(r.body)).toBe(200); expect(entry(dir)).toMatchObject({ maturity: 'reviewed', reviewed_by: ME.id, ...since })
  })
  it('given up and answered again, it is of the words as they are', async () => {
    const dir = await waiting(TRACED_BY_ME, 'reviewed', { claim: OTHER }); await keep(dir, 'theirs'); expect((await post(dir, '/api/changes/ops', { ops: answer('reviewed') })).status).toBe(200)
    expect((await view(dir)).stale).toEqual([]); expect((await apply(dir)).status).toBe(200); expect(entry(dir)).toMatchObject({ claim: OTHER, maturity: 'reviewed', reviewed_by: ME.id, last_reviewed: DAY })
  })
  it('the same answer staged again over the one that waits does not make it fresh', async () => {
    const dir = await waiting(TRACED_BY_ME, 'reviewed', { claim: OTHER }); await post(dir, '/api/changes/ops', { ops: answer('reviewed') }); expect((await view(dir)).stale).toEqual([0]); expect((await apply(dir)).status).toBe(409)
  })
  it.each([REVIEWED_BY_X, { maturity: 'candidate' }])('an edit that answers nothing is no conflict of what is said of it: %o on the trunk', async since => {
    const dir = world(TRACED_BY_X); expect((await post(dir, '/api/changes/ops', { ops: [{ op: 'update', record: RECORD, set: { audience: 'growers' } }] })).status).toBe(200); trunk(dir, since)
    expect((await view(dir)).stale).toEqual([]); expect((await apply(dir)).status).toBe(200); expect(entry(dir)).toMatchObject({ audience: 'growers', maturity: since.maturity })
    // It changes the words, so a review given while it waited goes with them (round two's rule; the tray says so before Apply).
    if ('last_reviewed' in since) { expect(entry(dir)).not.toHaveProperty('reviewed_by'); expect(entry(dir)).not.toHaveProperty('last_reviewed') }
  })
})

describe('a public use is said of the words too', () => {
  const PUBLIC = { ...REVIEWED_BY_X, public_use: 'ok-with-caveat' }, HOME = { ...REVIEWED_BY_X, public_use: 'internal-only' }
  const set = async (had: Record<string, unknown>, what: Record<string, unknown>, since: Record<string, unknown>) => {
    const dir = world(had); const st = await post(dir, '/api/changes/ops', { ops: [{ op: 'update', record: RECORD, set: what }] }); expect(st.status, JSON.stringify(st.body)).toBe(200); trunk(dir, since); return dir
  }
  const wider: [string, Record<string, unknown>, Record<string, unknown>][] = [
    ['put forward', HOME, { public_use: 'reviewed-for-explanation' }], ['put forward unreviewed', { ...RAW, public_use: 'internal-only' }, { public_use: 'source-linked-unreviewed' }],
    ['wider than it was', PUBLIC, { public_use: 'reviewed-for-guidance' }], ['let go where it was held', { ...RAW, maturity: 'held', public_use: 'ok-with-caveat' }, { maturity: 'candidate' }],
    ['marked, where it was held back for nobody having reviewed it', { ...TRACED_BY_X, public_use: 'ok-with-caveat' }, { public_use: 'source-linked-unreviewed' }], ['high risk cleared', { ...TRACED_BY_X, public_use: 'source-linked-unreviewed', high_risk: true }, { high_risk: false }],
    ['high risk cleared on a reviewed one', { ...PUBLIC, high_risk: true }, { high_risk: null }], ['a person’s own draft made deprecated, which counts as reviewed', { ai_assisted: false, maturity: 'draft', lifecycle_state: 'extracted', public_use: 'ok-with-caveat' }, { maturity: 'deprecated' }],
    ['an agent’s draft made deprecated, where an old name and day make it count', { ...REVIEWED_BY_X, maturity: 'draft', lifecycle_state: 'extracted', public_use: 'ok-with-caveat' }, { maturity: 'deprecated' }], ['a deprecated one made a draft', { ...TRACED_BY_X, maturity: 'deprecated', public_use: 'source-linked-unreviewed' }, { maturity: 'draft' }],
    ['"Traced" over a review: it says the source was read', PUBLIC, { maturity: 'source-linked', reviewed_by: ME.id }], ['only who', TRACED_BY_X, { reviewed_by: ME.id }], ['only where it now is', TRACED_BY_X, { lifecycle_state: 'human-reviewed' }],
    ['the operator’s flag', { ...TRACED_BY_X, public_use: 'internal-only' }, { publish: true }],
    ['from no public use', { ...REVIEWED_BY_X, public_use: undefined }, { public_use: 'ok-with-caveat' }], ['put back in use where it was withdrawn and held', { ...PUBLIC, maturity: 'held' }, { maturity: 'deprecated' }],
  ]
  it.each(wider)('%s: the words moved while it waited. Apply, and Keep mine, write nothing; Take theirs gives it up', async (_n, had, what) => {
    const dir = await set(had, what, { claim: OTHER }); const was = readFileSync(join(dir, CLAIMS), 'utf8'); expect((await view(dir)).stale).toEqual([0])
    expect((await apply(dir)).status).toBe(409); const r = await keep(dir, 'mine'); expect(r.status, JSON.stringify(r.body)).toBe(409); expect(JSON.stringify(r.body)).toMatch(MOVED); expect((await apply(dir)).status).toBe(409)
    expect((await keep(dir, 'theirs')).status).toBe(200); expect((await view(dir)).ops).toEqual([]); expect(readFileSync(join(dir, CLAIMS), 'utf8')).toBe(was)
  })
  it.each(wider)('%s: saved as before where nothing moved', async (_n, had, what) => { const dir = world(had); await post(dir, '/api/changes/ops', { ops: [{ op: 'update', record: RECORD, set: what }] }); const r = await apply(dir); expect(r.status, JSON.stringify(r.body)).toBe(200); for (const [k, v] of Object.entries(what)) expect(entry(dir)[k] ?? null, k).toBe(v) })
  const back: [string, Record<string, unknown>, Record<string, unknown>][] = [
    ['out of public use', PUBLIC, { public_use: 'internal-only' }], ['held', PUBLIC, { maturity: 'held' }], ['deprecated', PUBLIC, { maturity: 'deprecated' }], ['narrower', { ...PUBLIC, public_use: 'reviewed-for-guidance' }, { public_use: 'source-linked-unreviewed' }],
    ['"A draft" over a review', PUBLIC, { maturity: 'draft', reviewed_by: ME.id }], ['the review taken back', PUBLIC, { reviewed_by: null, last_reviewed: null, maturity: 'draft' }], ['both', PUBLIC, { public_use: 'internal-only', maturity: 'held' }], ['marked high risk', { ...PUBLIC, high_risk: false }, { high_risk: true }], ['an unreviewed one deprecated', { ...TRACED_BY_X, public_use: 'source-linked-unreviewed' }, { maturity: 'deprecated' }], ['"A draft" over "Traced"', TRACED_BY_X, { maturity: 'draft', reviewed_by: ME.id }], ['archived', PUBLIC, { maturity: 'archived' }], ['the operator’s flag taken away', { ...PUBLIC, publish: true }, { publish: false }], ['and cleared', { ...PUBLIC, publish: true }, { publish: null }], ['raw again', PUBLIC, { maturity: 'raw' }],
  ]
  it.each([['the review taken back', { maturity: 'draft', lifecycle_state: 'extracted', reviewed_by: X, last_reviewed: undefined }], ['marked high risk', { high_risk: true }], ['held', { maturity: 'held' }]])('put forward, and where it stands moved (%s): not put forward by that', async (_n, since) => {
    const dir = await set(HOME, { public_use: 'reviewed-for-explanation' }, since); expect((await view(dir)).stale).toEqual([0]); expect((await apply(dir)).status).toBe(409)
    const r = await keep(dir, 'mine'); expect(r.status, JSON.stringify(r.body)).toBe(409); expect(JSON.stringify(r.body)).toMatch(/Where it stands changed since you read it/); expect((await keep(dir, 'theirs')).status).toBe(200); expect((await view(dir)).ops).toEqual([]); expect(entry(dir).public_use).toBe('internal-only')
  })
  it('an answer, and the note marked high risk since: it is asked of the person, and Keep mine keeps it', async () => {
    const dir = await waiting(TRACED_BY_ME, 'reviewed', { high_risk: true }); expect((await view(dir)).stale).toEqual([0]); expect((await keep(dir, 'mine')).status).toBe(200); expect((await apply(dir)).status).toBe(200); expect(entry(dir)).toMatchObject({ maturity: 'reviewed', reviewed_by: ME.id, high_risk: true })
  })
  it.each(back)('what takes a note back is never held up: %s, and the words moved', async (_n, had, what) => {
    const dir = await set(had, what, { claim: OTHER }); expect((await view(dir)).stale).toEqual([]); const r = await apply(dir); expect(r.status, JSON.stringify(r.body)).toBe(200)
    expect(entry(dir).claim).toBe(OTHER); for (const [k, v] of Object.entries(what)) expect(entry(dir)[k] ?? null, k).toBe(v)
  })
  // The direction decides where the standing moved too (E, F and J of the seed's): X's later day on it, or the risk marked by somebody else.
  it.each(back)('nor by where it stands having moved: %s', async (_n, had, what) => {
    const since = 'last_reviewed' in had && had.last_reviewed !== undefined && !('last_reviewed' in what) ? { last_reviewed: '2026-11-29' } : 'high_risk' in what ? { ai_assisted: false } : { high_risk: true }
    const dir = await set(had, what, since); expect((await view(dir)).stale).toEqual([]); const r = await apply(dir); expect(r.status, JSON.stringify(r.body)).toBe(200); for (const [k, v] of Object.entries({ ...since, ...what })) expect(entry(dir)[k] ?? null, k).toBe(v)
  })
  it.each([['out of public use', { public_use: 'internal-only' }, { public_use: 'reviewed-for-guidance' }], ['held', { maturity: 'held' }, { maturity: 'field-informed' }], ['marked high risk', { high_risk: true }, { high_risk: 'false' }], ['deprecated', { maturity: 'deprecated' }, { maturity: 'pattern-generating' }]])('nor by its own field having moved, words and all: Keep mine carries it (%s)', async (_n, what, since) => {
    const dir = await set({ ...PUBLIC, high_risk: false }, what, { ...since, claim: OTHER, last_reviewed: '2026-11-29' }); expect((await view(dir)).stale).toEqual([0]); const k = await keep(dir, 'mine'); expect(k.status, JSON.stringify(k.body)).toBe(200)
    expect((await apply(dir)).status).toBe(200); expect(entry(dir)).toMatchObject({ claim: OTHER, last_reviewed: '2026-11-29', ...what })
  })
  it.each(back)('nor by Keep mine, where the note was in conflict besides: %s', async (_n, had, what) => {
    const dir = await set(had, { ...what, review_needs: 'mine' }, { claim: OTHER, review_needs: 'theirs' }); expect((await view(dir)).stale).toEqual([0]); const k = await keep(dir, 'mine'); expect(k.status, JSON.stringify(k.body)).toBe(200)
    expect((await apply(dir)).status).toBe(200); expect(entry(dir)).toMatchObject({ claim: OTHER, review_needs: 'mine' }); for (const [f, v] of Object.entries(what)) expect(entry(dir)[f] ?? null, f).toBe(v)
  })
  it.each(back)('nor given up by Take theirs of another field: %s', async (_n, had, what) => {
    const dir = await set(had, { ...what, review_needs: 'mine' }, { claim: OTHER, review_needs: 'theirs' }); expect((await keep(dir, 'theirs')).status).toBe(200); expect((await apply(dir)).status).toBe(200)
    expect(entry(dir)).toMatchObject({ claim: OTHER, review_needs: 'theirs' }); for (const [f, v] of Object.entries(what)) expect(entry(dir)[f] ?? null, f).toBe(v)
  })
  it('a review said with a narrower use is a review: the whole is held', async () => {
    const dir = await set({ ...TRACED_BY_ME, public_use: 'ok-with-caveat' }, { maturity: 'reviewed', reviewed_by: ME.id, last_reviewed: DAY, public_use: 'internal-only' }, { claim: OTHER }); expect((await view(dir)).stale).toEqual([0]); expect((await keep(dir, 'mine')).status).toBe(409)
    expect((await keep(dir, 'theirs')).status).toBe(200); expect((await view(dir)).ops[0]!.set).toEqual({ public_use: 'internal-only' }); expect((await apply(dir)).status).toBe(200); expect(entry(dir)).toMatchObject({ ...TRACED_BY_ME, public_use: 'internal-only' })
  })
  it('an answer and a wider use in one change, and the risk marked since: the use is not carried by the answer', async () => {
    const dir = await set({ ...TRACED_BY_ME, public_use: 'internal-only' }, { maturity: 'reviewed', reviewed_by: ME.id, last_reviewed: DAY, lifecycle_state: 'human-reviewed', public_use: 'reviewed-for-explanation' }, { high_risk: true }); expect((await view(dir)).stale).toEqual([0])
    const r = await keep(dir, 'mine'); expect(r.status, JSON.stringify(r.body)).toBe(409); await keep(dir, 'theirs'); expect((await view(dir)).ops[0]!.set).not.toHaveProperty('public_use'); expect((await apply(dir)).status).toBe(200); expect(entry(dir)).toMatchObject({ maturity: 'reviewed', reviewed_by: ME.id, last_reviewed: DAY, public_use: 'internal-only', high_risk: true })
  })
  it.each([['words', { claim: OTHER }, []], ['standing', { high_risk: true }, [{ maturity: 'deprecated' }]]])('the mark cleared together with "deprecated", and the %s moved: the mark stays, and nothing is let out by what is left', async (_n, since, left) => {
    const dir = await set({ ...RAW, maturity: 'draft', lifecycle_state: 'extracted', public_use: 'ok-with-caveat' }, { ai_assisted: false, maturity: 'deprecated' }, since); expect((await view(dir)).stale).toEqual([0])
    expect((await keep(dir, 'theirs')).status).toBe(200); expect((await view(dir)).ops.map(o => o.set)).toEqual(left); await apply(dir); expect(entry(dir)).toMatchObject({ ai_assisted: true, maturity: left.length > 0 ? 'deprecated' : 'draft' })
  })
  it('the mark cleared by hand with a step back is not let through as one', async () => {
    const dir = await set(PUBLIC, { ai_assisted: false, maturity: 'draft' }, { claim: OTHER }); expect((await view(dir)).stale).toEqual([0])
  })
})

describe('the same of a proposal, replayed', () => {
  const proposed = async (had: Record<string, unknown>, mine: string | Record<string, unknown>, since: Record<string, unknown>) => {
    const dir = world(had, ASKED_OF_ALL); const st = await post(dir, '/api/changes/ops', { ops: typeof mine === 'string' ? answer(mine) : [{ op: 'update', record: RECORD, set: mine }] }); expect(st.status, JSON.stringify(st.body)).toBe(200)
    const made = await post(dir, '/api/proposals', { title: 'An answer' }); expect(made.status, JSON.stringify(made.body)).toBe(201)
    const id = git(dir, 'for-each-ref --format="%(refname:short)" refs/heads/proposal').trim().replace('proposal/', ''); trunk(dir, since)
    const ledger = () => (parse(readFileSync(join(dir, 'data/proposals.yaml'), 'utf8')).proposals as Record<string, unknown>[]).find(q => q.id === id)!
    return { dir, id, ledger, replay: (choose: string) => post(dir, `/api/proposals/${id}/replay`, { choose }), branch: (): Record<string, unknown> => parse(git(dir, `show refs/heads/proposal/${id}:${CLAIMS}`)).entries[SLUG] }
  }
  it('Keep mine does not carry Reviewed over words that moved, and says why; the branch is as it was', async () => {
    const p = await proposed(TRACED_BY_ME, 'reviewed', { claim: OTHER }); const was = p.branch(); const r = await p.replay('mine')
    expect(r.status, JSON.stringify(r.body)).toBe(409); expect(JSON.stringify(r.body)).toMatch(MOVED); expect(p.branch()).toEqual(was)
  })
  it('Keep mine keeps it whole where only the maturity moved', async () => {
    const p = await proposed(TRACED_BY_ME, 'reviewed', { maturity: 'candidate' }); const r = await p.replay('mine'); expect(r.status, JSON.stringify(r.body)).toBe(200)
    expect(p.branch()).toMatchObject({ maturity: 'reviewed', reviewed_by: ME.id, last_reviewed: DAY })
  })
  // What was approved was approved of the words as they were, and an approval stands while the ops do: so not "A draft" either.
  it.each(['draft', 'source-linked'])('nor "%s", over words that moved: an approval already given would stand for it', async mine => {
    const p = await proposed(RAW, mine, { claim: OTHER }); const was = p.ledger(); const r = await p.replay('mine'); expect(r.status, JSON.stringify(r.body)).toBe(409); expect(JSON.stringify(r.body)).toMatch(MOVED); expect(p.ledger()).toEqual(was)
  })
  it('nor a public use put forward', async () => {
    const p = await proposed({ ...REVIEWED_BY_X, public_use: 'internal-only' }, { public_use: 'reviewed-for-explanation' }, { claim: OTHER }); const r = await p.replay('mine'); expect(r.status, JSON.stringify(r.body)).toBe(409); expect(JSON.stringify(r.body)).toMatch(MOVED); expect(p.branch().public_use).toBe('reviewed-for-explanation'); expect(p.branch().claim).not.toBe(OTHER)
  })
  it.each([['out of public use', { public_use: 'internal-only' }], ['held', { maturity: 'held' }]])('but one that takes it back (%s) is carried, whatever moved', async (_n, set) => {
    const p = await proposed({ ...REVIEWED_BY_X, public_use: 'ok-with-caveat' }, set, { claim: OTHER }); const r = await p.replay('mine'); expect(r.status, JSON.stringify(r.body)).toBe(200); expect(p.branch()).toMatchObject({ claim: OTHER, ...set })
  })
  it('where the record as it was cannot be read, what makes it more reviewed is refused, and what takes it back is not', async () => {
    for (const [mine, ok] of [['reviewed', false], [{ public_use: 'internal-only' }, true]] as const) {
      const p = await proposed({ ...TRACED_BY_ME, public_use: 'ok-with-caveat' }, mine as never, { claim: OTHER }); const f = join(p.dir, 'data/proposals.yaml'); const base = String(p.ledger().base)
      writeFileSync(f, readFileSync(f, 'utf8').split(base).join('0123456789abcdef0123456789abcdef01234567')); git(p.dir, 'commit -qam lost'); const r = await p.replay('mine')
      expect(r.status, JSON.stringify(r.body)).toBe(ok ? 200 : 409); if (!ok) expect(JSON.stringify(r.body)).toMatch(/cannot be told/); instance!.cleanup()
    }
  })
  it('rev moves where what is proposed does, and not where it does not', async () => {
    const same = await proposed({ ...REVIEWED_BY_X, public_use: 'ok-with-caveat' }, { public_use: 'internal-only' }, { claim: OTHER }); const rev = same.ledger().rev; await same.replay('mine'); expect(same.ledger().rev).toBe(rev); instance!.cleanup()
    const less = await proposed({ ...REVIEWED_BY_X, public_use: 'ok-with-caveat' }, { public_use: 'internal-only', maturity: 'held' }, { maturity: 'field-informed' }); const was = less.ledger().rev; const r = await less.replay('theirs'); expect(r.status, JSON.stringify(r.body)).toBe(200)
    expect(less.ledger().rev).not.toBe(was); expect(less.ledger().ops).toMatchObject([{ set: { public_use: 'internal-only' } }])
  })
  it('Keep mine moves it on where nothing of it moved, nor the words', async () => {
    const p = await proposed(TRACED_BY_ME, 'reviewed', { review_needs: 'x' }); const r = await p.replay('mine'); expect(r.status, JSON.stringify(r.body)).toBe(200)
    expect(p.branch()).toMatchObject({ maturity: 'reviewed', reviewed_by: ME.id, last_reviewed: DAY, review_needs: 'x' })
  })
  it('Take theirs gives it up whole: nothing of it is left to build, and the proposal is left as it was, not with half of it', async () => {
    const p = await proposed(TRACED_BY_X, 'draft', REVIEWED_BY_X); const was = p.ledger(); const r = await p.replay('theirs'); expect(p.ledger()).toEqual(was); expect(r.status, JSON.stringify(r.body)).toBe(409); expect(JSON.stringify(r.body)).toMatch(/NOTHING_LEFT/)
  })
})

describe('where nobody can say what the note was', () => {
  const now = { ...REVIEWED_BY_X, id: 'claim-evidence/a', claim: 'One.' }
  const op = (set: Record<string, unknown>, registry = 'knowledge') => ({ op: 'update', record: `${registry}:claim-evidence/a`, set, base: baseOf({ claim: 'Was.' }), before: null }) as never
  it('Reviewed is not carried over', () => { expect(isStale(op({ maturity: 'reviewed', reviewed_by: ME.id, last_reviewed: DAY }), now)).toBe(true); expect(() => rebaseOp(op({ maturity: 'reviewed', reviewed_by: ME.id, last_reviewed: DAY }), now, 'mine')).toThrow(UNTOLD) })
  it.each([{ last_reviewed: DAY }, { maturity: 'field-informed' }, { maturity: 'pattern-generating' }])('nor what only a review sets: %o', set => { expect(() => rebaseOp(op(set), now, 'mine')).toThrow(UNTOLD) })
  it('another answer is, and another registry’s record is as it was', () => {
    expect(rebaseOp(op({ maturity: 'draft', reviewed_by: X }), now, 'mine')).toMatchObject({ set: { maturity: 'draft', reviewed_by: X } })
    expect(rebaseOp(op({ maturity: 'field-informed', reviewed_by: X }, 'projects'), now, 'mine')).toMatchObject({ set: { maturity: 'field-informed' } })
  })
})
