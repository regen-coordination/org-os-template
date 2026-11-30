/** A member that is not a person makes no note an agent drafted more reviewed (the operator's orchestrator, 30 Nov): an answer, the
 *  risk cleared, the publish flag and the mark cleared are refused to it at every door a change of a note goes through; its change
 *  of the words takes the answer a person gave with it, seen before anybody presses; what takes a note back stays open to it. By the
 *  doors themselves; a fresh instance each time. */
import { execSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { parse, stringify } from 'yaml'
import { afterEach, describe, expect, it } from 'vitest'
import { createApp } from '../../../server/app.ts'
import { mountProposals } from '../../../server/proposals/routes.ts'
import { mountKnowledge } from '../../../server/knowledge/routes.ts'
import { ChangeStore } from '../../../server/changes/store.ts'
import { applyOps } from '../../../server/changes/apply.ts'
import { applyEdit, prepareEdit } from '../../../server/knowledge/write.ts'
import { revMark } from '../../../server/proposals/branch.ts'
import { revOf } from '../../../lib/proposals.mjs'
import { sittingOps } from '../../../lib/workspace/review.mjs'
import { FIXTURE_NOW, makeKmsInstance, type FixtureInstance } from './fixture.ts'

let instance: FixtureInstance | null = null
afterEach(() => { instance?.cleanup(); instance = null })
const CLAIMS = 'data/kb/claim-evidence.yaml', SLUG = 'seed-swap-notes', RECORD = `knowledge:claim-evidence/${SLUG}`
const ME = { id: 'member-b', name: 'Member B', kind: 'person' }, DAY = '2026-11-29'
const BOT = { id: 'bot', name: 'Bot', kind: 'agent' }
const MEMBERS = `schema_version: "2.0"
members:
  - { id: member-b, name: Member B, kind: person, handles: { git: ["member-b@example.test"] } }
  - { id: bot, name: Bot, kind: agent, handles: { git: ["bot@example.test"] } }
  - { id: guild, name: Guild, kind: organization, handles: { git: ["guild@example.test"] } }
  - { id: desk, name: Desk, kind: role, handles: { git: ["desk@example.test"] } }
  - { id: steward-a, name: Steward A, kind: person, handles: { git: ["steward-a@example.test"] } }
`
const ASKED = `schema_version: "2.0"
governance:
  model: consensus
  roles:
    maintainer: { members: [steward-a] }
    member: { members: [member-b, steward-a, bot, guild, desk] }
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


const SAID = /Only a person /
const REVIEW = { maturity: 'reviewed', lifecycle_state: 'human-reviewed', reviewed_by: ME.id, last_reviewed: DAY }
const RAW_OUT = { ...RAW, public_use: 'internal-only' }, REVIEWED_OUT = { ...REVIEW, last_reviewed: '2026-11-20', public_use: 'internal-only' }
const as = (dir: string, who: string) => git(dir, `config user.email ${who}@example.test`)
const by = (o: Record<string, unknown>, who = 'bot', rules?: string) => { const dir = world(o, rules); as(dir, who); return dir }
const stage = (dir: string, set: Record<string, unknown>) => post(dir, '/api/changes/ops', { ops: [{ op: 'update', record: RECORD, set }] })
const file = (dir: string) => readFileSync(join(dir, CLAIMS), 'utf8')
/** What an agent may not write of a note with the mark, and from what. */
const WRITES: [string, Record<string, unknown>, Record<string, unknown>][] = [
  ['a first review', RAW_OUT, REVIEW], ['a review with a person’s name, and its own words', RAW_OUT, { ...REVIEW, claim: OTHER }], ['only the maturity, on a note that has a name and a day', { ...REVIEWED_OUT, maturity: 'draft' }, { maturity: 'reviewed' }],
  ['another review’s maturity', REVIEWED_OUT, { maturity: 'field-informed' }], ['the third of them', REVIEWED_OUT, { maturity: 'pattern-generating' }], ['only who', REVIEWED_OUT, { reviewed_by: 'steward-a' }], ['only the day', REVIEWED_OUT, { last_reviewed: DAY }],
  ['the name it has already', REVIEWED_OUT, { reviewed_by: ME.id }], ['the maturity it has already', REVIEWED_OUT, { maturity: 'reviewed', audience: 'growers' }], ['its own name', RAW_OUT, { ...REVIEW, reviewed_by: 'bot' }],
  ['"Traced to its source", which names who', RAW_OUT, { maturity: 'source-linked', lifecycle_state: 'source-linked', reviewed_by: ME.id }], ['"A draft", which names who', RAW_OUT, { maturity: 'draft', reviewed_by: ME.id }],
  ['the mark put on with it', { ...RAW_OUT, ai_assisted: false }, { ...REVIEW, ai_assisted: true }], ['the mark taken off with it', RAW_OUT, { ...REVIEW, ai_assisted: false }], 
  // the seed's walks (30 Nov): a person's answer raised in their name, and what lets a note out
  ['"A draft" raised to traced, under the name that is there', { ...RAW_OUT, maturity: 'draft', lifecycle_state: 'extracted', reviewed_by: X }, { maturity: 'source-linked', lifecycle_state: 'source-linked' }], ['only the maturity raised', { ...RAW_OUT, maturity: 'draft', reviewed_by: X }, { maturity: 'source-linked' }], ['raw raised to a draft', RAW_OUT, { maturity: 'draft' }],
  ['only where it stands raised', { ...RAW_OUT, maturity: 'source-linked', lifecycle_state: 'raw-lead', reviewed_by: X }, { lifecycle_state: 'source-linked' }], ['a held note let go', { ...RAW_OUT, maturity: 'held', public_use: 'ok-with-caveat' }, { maturity: 'draft' }],
  ['high risk cleared', { ...RAW_OUT, high_risk: true }, { high_risk: false }], ['high risk cleared by nothing', { ...RAW_OUT, high_risk: 'funding' }, { high_risk: null }], ['the publish flag', RAW_OUT, { publish: true }], ['the mark cleared and a review, nobody named', { ...RAW_OUT, public_use: 'source-linked-unreviewed' }, { ai_assisted: false, maturity: 'reviewed', lifecycle_state: 'human-reviewed', public_use: 'reviewed-for-explanation' }],
]

describe.each(WRITES)('an agent writes %s', (_n, o, set) => {
  it('staged: refused in words, and nothing is staged', async () => {
    const dir = by(o); const was = file(dir); const r = await stage(dir, set); expect(r.status, JSON.stringify(r.body)).toBe(422); expect(JSON.stringify(r.body)).toMatch(SAID); expect((await view(dir)).ops).toEqual([]); expect(file(dir)).toBe(was)
  })
  it('on the entry page, prepared and saved', async () => {
    const dir = by(o); const was = file(dir); const fields = set as never
    await expect(prepareEdit(dir, 'claim-evidence', SLUG, { fields }, { now: FIXTURE_NOW }, BOT as never)).rejects.toThrow(SAID)
    const { base } = await prepareEdit(dir, 'claim-evidence', SLUG, { fields: { audience: 'x' } }, { now: FIXTURE_NOW }, BOT as never)
    await expect(applyEdit(dir, 'claim-evidence', SLUG, { fields, base }, BOT as never)).rejects.toThrow(SAID); expect(file(dir)).toBe(was)
  })
  it('written by whatever makes a commit in its name', async () => {
    const dir = by(o); const was = file(dir); const head = git(dir, 'rev-parse HEAD')
    await expect(applyOps(dir, [{ op: 'update', record: RECORD, set }], { message: 'm', trailers: { actor: 'bot', change: 'chg_x' } })).rejects.toMatchObject({ errors: [{ record: RECORD, message: expect.stringMatching(SAID) }] }); expect(file(dir)).toBe(was); expect(git(dir, 'rev-parse HEAD')).toBe(head)
  })
})

/** A change an agent's tray held from before the rule: an edit staged, and the review written into it beside. */
const held = async (dir: string, set: Record<string, unknown>) => {
  const r = await stage(dir, { audience: 'growers' }); expect(r.status, JSON.stringify(r.body)).toBe(200); const store = new ChangeStore(dir); const c = store.load('bot')!
  store.save({ ...c, ops: c.ops.map(x => (x.op === 'update' ? { ...x, set: { ...x.set, ...set } } : x)) }); return c.ops[0] as { base: string }
}
const ids = (dir: string) => git(dir, 'for-each-ref --format="%(refname:short)" refs/heads/proposal').trim().replace('proposal/', '')
const ledger = (dir: string) => parse(readFileSync(join(dir, 'data/proposals.yaml'), 'utf8')) as { proposals: Record<string, unknown>[] }
const propose = async (dir: string) => { const r = await post(dir, '/api/proposals', { title: 'Its own' }); expect(r.status, JSON.stringify(r.body)).toBe(201); return ids(dir) }
/** A proposal of an agent's written before the rule, or brought by Sync: its ops are put into the ledger as they would stand there. */
const older = async (o: Record<string, unknown>, set: Record<string, unknown>) => {
  const dir = by(o, 'bot', ASKED_OF_ALL); expect((await stage(dir, { audience: 'growers' })).status).toBe(200); const id = await propose(dir)
  const doc = ledger(dir); const p = doc.proposals.find(q => q.id === id)!; const ops = (p.ops as { set: object }[]).map(x => ({ ...x, set: { ...x.set, ...set } })); p.ops = ops; p.rev = revOf(ops as never)
  writeFileSync(join(dir, 'data/proposals.yaml'), stringify(doc)); git(dir, 'commit -qam older'); return { dir, id, rev: String(p.rev), set: { audience: 'growers', ...set } }
}
describe('the doors a change already held can go through', () => {
  it('the tray’s Apply', async () => { const dir = by(RAW_OUT); await held(dir, REVIEW); const was = file(dir); const r = await post(dir, '/api/changes/apply', {}); expect(r.status, JSON.stringify(r.body)).toBe(422); expect(JSON.stringify(r.body)).toMatch(SAID); expect(file(dir)).toBe(was) })
  it('Propose', async () => { const dir = by(RAW_OUT, 'bot', ASKED_OF_ALL); await held(dir, REVIEW); const head = git(dir, 'rev-parse HEAD'); const r = await post(dir, '/api/proposals', { title: 'Mine' }); expect(r.status, JSON.stringify(r.body)).toBe(422); expect(JSON.stringify(r.body)).toMatch(SAID); expect(git(dir, 'rev-parse HEAD')).toBe(head) })
  it('Revise', async () => {
    const dir = by(RAW_OUT, 'bot', ASKED_OF_ALL); const op = await held(dir, {}); const id = await propose(dir); const head = git(dir, 'rev-parse HEAD')
    const r = await post(dir, `/api/proposals/${id}/revise`, { ops: [{ op: 'update', record: RECORD, set: { audience: 'growers', ...REVIEW }, base: op.base }] }); expect(r.status, JSON.stringify(r.body)).toBe(422); expect(JSON.stringify(r.body)).toMatch(SAID); expect(git(dir, 'rev-parse HEAD')).toBe(head)
  })
  it('replay, of a proposal written before', async () => {
    const p = await older(RAW_OUT, REVIEW); trunk(p.dir, { review_needs: 'x' }); const was = ledger(p.dir)
    for (const choose of ['mine', 'theirs']) { const r = await post(p.dir, `/api/proposals/${p.id}/replay`, { choose }); expect(r.status, JSON.stringify(r.body)).toBeGreaterThanOrEqual(400); expect(JSON.stringify(r.body)).toMatch(SAID); expect(ledger(p.dir)).toEqual(was) }
  })
  it('ratify, by a person, of a proposal written before', async () => {
    const p = await older(RAW_OUT, REVIEW); as(p.dir, 'steward-a'); await post(p.dir, `/api/proposals/${p.id}/events`, { kind: 'approve' }); const was = file(p.dir)
    const r = await post(p.dir, `/api/proposals/${p.id}/ratify`, {}); expect(r.status, JSON.stringify(r.body)).toBeGreaterThanOrEqual(400); expect(JSON.stringify(r.body)).toMatch(SAID); expect(file(p.dir)).toBe(was)
  })
  it('ratify, of a branch made elsewhere and already on the trunk’s tip', async () => {
    const p = await older(RAW_OUT, REVIEW); as(p.dir, 'steward-a'); await post(p.dir, `/api/proposals/${p.id}/events`, { kind: 'approve' })
    git(p.dir, `checkout -q -B proposal/${p.id} main`); const at = join(p.dir, CLAIMS), doc = parse(readFileSync(at, 'utf8')); Object.assign(doc.entries[SLUG], p.set); writeFileSync(at, stringify(doc)); git(p.dir, 'add -A'); git(p.dir, `commit -q -m "proposal ${p.id}: by hand" -m "${revMark(p.rev)}"`); git(p.dir, 'checkout -q main')
    const was = file(p.dir); const r = await post(p.dir, `/api/proposals/${p.id}/ratify`, {}); expect(r.status, JSON.stringify(r.body)).toBeGreaterThanOrEqual(400); expect(JSON.stringify(r.body)).toMatch(SAID); expect(file(p.dir)).toBe(was)
  })
})

describe('the mark is not taken off first, by an agent', () => {
  it.each([[false], [null], ['false']])('ai_assisted: %s', async to => { const dir = by(RAW_OUT); const r = await stage(dir, { ai_assisted: to }); expect(r.status, JSON.stringify(r.body)).toBe(422); expect(JSON.stringify(r.body)).toMatch(/Only a person/); expect((await view(dir)).ops).toEqual([]) })
  it('nor by Apply, Propose or the entry page', async () => {
    const a = by(RAW_OUT); await held(a, { ai_assisted: false }); expect((await post(a, '/api/changes/apply', {})).status).toBe(422); instance!.cleanup()
    const b = by(RAW_OUT, 'bot', ASKED_OF_ALL); await held(b, { ai_assisted: false }); expect((await post(b, '/api/proposals', { title: 'Mine' })).status).toBe(422); instance!.cleanup()
    const c = by(RAW_OUT); await expect(prepareEdit(c, 'claim-evidence', SLUG, { fields: { ai_assisted: false } }, { now: FIXTURE_NOW }, BOT as never)).rejects.toThrow(/Only a person/)
  })
  it('a person’s is as it was', async () => { const dir = by(RAW_OUT, 'member-b'); expect((await stage(dir, { ai_assisted: false })).status).toBe(200); expect((await apply(dir)).status).toBe(200); expect(entry(dir).ai_assisted).toBe(false) })
})

describe('a roster that cannot be read takes nobody for a person', () => {
  it.each([['bot'], ['member-b']])('what makes a commit in the name of %s asks, and says why', async who => {
    const dir = by(RAW_OUT); writeFileSync(join(dir, 'data/members.yaml'), 'schema_version: "2.0"\nmembers: [ { id: bot, kind: agent\n  - broken: [\n'); git(dir, 'commit -qam broken'); const was = file(dir)
    await expect(applyOps(dir, [{ op: 'update', record: RECORD, set: REVIEW }], { message: 'm', trailers: { actor: who, change: 'chg_x' } })).rejects.toMatchObject({ errors: [{ record: RECORD, message: expect.stringMatching(/Only a person .*data\/members\.yaml could not be read/) }] }); expect(file(dir)).toBe(was)
  })
  it('one that is not there, and a name it does not hold, are as they were', async () => {
    for (const break_ of [(dir: string) => git(dir, 'rm -q data/members.yaml'), () => '']) { const dir = by(RAW_OUT); break_(dir); if (git(dir, 'status --porcelain') !== '') git(dir, 'commit -qm gone'); await applyOps(dir, [{ op: 'update', record: RECORD, set: REVIEW }], { message: 'm', trailers: { actor: 'someone-signed-in', change: 'chg_x' } }); expect(entry(dir)).toMatchObject(REVIEW); instance!.cleanup() }
  })
})

describe('who is refused, and who is not', () => {
  it.each(['guild', 'desk'])('a member that is neither a person nor an agent (%s) is refused the same', async who => { const dir = by(RAW_OUT, who); const r = await stage(dir, REVIEW); expect(r.status, JSON.stringify(r.body)).toBe(422); expect(JSON.stringify(r.body)).toMatch(SAID) })
  it('a person is not, by any door', async () => {
    const a = by(RAW_OUT, 'member-b'); expect((await stage(a, REVIEW)).status).toBe(200); expect((await apply(a)).status).toBe(200); expect(entry(a)).toMatchObject(REVIEW); instance!.cleanup()
    const b = by(RAW_OUT, 'member-b'); const fields = REVIEW as never; const { base } = await prepareEdit(b, 'claim-evidence', SLUG, { fields }, { now: FIXTURE_NOW }, ME as never); await applyEdit(b, 'claim-evidence', SLUG, { fields, base }, ME as never); expect(entry(b)).toMatchObject(REVIEW); instance!.cleanup()
    const c = by(RAW_OUT, 'member-b', ASKED_OF_ALL); expect((await stage(c, REVIEW)).status).toBe(200); const id = await propose(c); as(c, 'steward-a'); await post(c, `/api/proposals/${id}/events`, { kind: 'approve' }); const r = await post(c, `/api/proposals/${id}/ratify`, {}); expect(r.status, JSON.stringify(r.body)).toBe(200); expect(entry(c)).toMatchObject(REVIEW)
  })
  it.each([['a note without the mark, its maturity', { ai_assisted: false, maturity: 'draft', lifecycle_state: 'extracted' }, { maturity: 'reviewed' }], ['its words', RAW_OUT, { claim: OTHER }], ['its public use', REVIEWED_OUT, { public_use: 'reviewed-for-explanation' }], ['a step back that names nobody', REVIEWED_OUT, { maturity: 'draft' }], ['an answer cleared', REVIEWED_OUT, { maturity: 'draft', reviewed_by: null, last_reviewed: null }], ['raw again', REVIEWED_OUT, { maturity: 'raw', lifecycle_state: 'raw-lead' }], ['a lead again', { ...RAW_OUT, maturity: 'source-linked', lifecycle_state: 'source-linked', reviewed_by: X }, { lifecycle_state: 'raw-lead' }], ['a narrower use', { ...REVIEWED_OUT, public_use: 'ok-with-caveat' }, { public_use: 'internal-only' }], ['the flag taken away', { ...REVIEWED_OUT, publish: true }, { publish: false }], ['what it has already', { ...RAW_OUT, audience: 'x' }, { maturity: 'raw', lifecycle_state: 'raw-lead', audience: 'growers' }], ['held', REVIEWED_OUT, { maturity: 'held' }], ['the risk', RAW_OUT, { high_risk: true }], ['the mark put on', { ...RAW_OUT, ai_assisted: false }, { ai_assisted: true }]])('an agent still writes %s', async (_n, o, set) => {
    const dir = by(o as Record<string, unknown>); const r = await stage(dir, set as Record<string, unknown>); expect(r.status, JSON.stringify(r.body)).toBe(200); const p = await prepareEdit(dir, 'claim-evidence', SLUG, { fields: set as never }, { now: FIXTURE_NOW }, BOT as never); expect(p.changes.length).toBeGreaterThan(0)
  })
  it('and another collection’s record', async () => { const dir = by(RAW_OUT); const r = await post(dir, '/api/changes/ops', { ops: [{ op: 'update', record: 'members:guild', set: { name: 'The Guild' } }] }); expect(r.status, JSON.stringify(r.body)).toBe(200) })
})

/** The answer a person gave, as it goes: whole, and the note waits for a person again. */
const GONE: [string, Record<string, unknown>, Record<string, unknown>][] = [
  ['a review, in public use for explanation', { ...REVIEWED_BY_X, public_use: 'reviewed-for-explanation' }, { maturity: 'draft', lifecycle_state: 'extracted' }], ['a review, at home', REVIEWED_OUT, { maturity: 'draft', lifecycle_state: 'raw-lead' }], ['field-informed', { ...REVIEWED_OUT, maturity: 'field-informed' }, { maturity: 'draft', lifecycle_state: 'raw-lead' }],
  ['"Traced to its source"', { ...TRACED_BY_X, public_use: 'source-linked-unreviewed' }, { maturity: 'draft', lifecycle_state: 'raw-lead' }], ['"A draft"', { ...RAW_OUT, maturity: 'draft', reviewed_by: X }, { maturity: 'draft', lifecycle_state: 'raw-lead' }], ['one deprecated since', { ...REVIEWED_OUT, maturity: 'deprecated' }, { maturity: 'deprecated' }],
]
const WORDS: [string, Record<string, unknown>][] = [['its claim', { claim: OTHER }], ['its source', { source_lineage: 'https://elsewhere.example.org/other' }], ['a word that comes', { limits: 'new' }], ['a word that goes', { claim: null }]]
const waits = (e: Record<string, unknown>) => { expect(e).not.toHaveProperty('reviewed_by'); expect(e).not.toHaveProperty('last_reviewed'); expect(e.ai_assisted).toBe(true) }
describe.each(GONE)('an agent changes the words of a note with an answer: %s', (_n, had, left) => {
  it.each(WORDS)('%s: it is staged with the answer gone, seen in the tray, and so it is written', async (_w, set) => {
    const dir = by(had); const st = await stage(dir, set); expect(st.status, JSON.stringify(st.body)).toBe(200); const [op] = (await view(dir)).ops; expect(op!.set).toMatchObject(set)
    for (const k of ['reviewed_by', 'last_reviewed']) if (k in had) expect(op!.set[k], k).toBeNull(); if (had.maturity !== left.maturity) expect(op!.set).toMatchObject({ maturity: left.maturity })
    const r = await apply(dir); expect(r.status, JSON.stringify(r.body)).toBe(200); const e = entry(dir); waits(e); expect(e).toMatchObject(left); for (const [k, v] of Object.entries(set)) expect(e[k] ?? null).toBe(v)
  })
  it('on the entry page: shown in what is prepared, and written', async () => {
    const dir = by(had); const fields = { claim: OTHER } as never; const p = await prepareEdit(dir, 'claim-evidence', SLUG, { fields }, { now: FIXTURE_NOW }, BOT as never); expect(p.changes.map(c => c.field)).toEqual(expect.arrayContaining(['claim', 'reviewed_by'])); await applyEdit(dir, 'claim-evidence', SLUG, { fields, base: p.base }, BOT as never); waits(entry(dir)); expect(entry(dir)).toMatchObject({ claim: OTHER, ...left })
  })
  it('proposed: the proposal and its branch hold it gone', async () => {
    const dir = by(had, 'bot', ASKED_OF_ALL); expect((await stage(dir, { claim: OTHER })).status).toBe(200); const id = await propose(dir); const p = ledger(dir).proposals.find(q => q.id === id)!; expect((p.ops as { set: Record<string, unknown> }[])[0]!.set).toMatchObject({ claim: OTHER, reviewed_by: null })
    const b = parse(git(dir, `show refs/heads/proposal/${id}:${CLAIMS}`)).entries[SLUG]; waits(b); expect(b).toMatchObject({ claim: OTHER, ...left })
  })
})
describe('it is asked of the note as it is when it is written', () => {
  it('an edit that waited while a person reviewed takes that review too, and the tray shows it before Apply', async () => {
    const dir = by(RAW_OUT); expect((await stage(dir, { claim: OTHER })).status).toBe(200); expect(Object.keys((await view(dir)).ops[0]!.set)).toEqual(['claim']); trunk(dir, REVIEWED_BY_X)
    expect((await view(dir)).ops[0]!.set).toMatchObject({ claim: OTHER, maturity: 'draft', reviewed_by: null, last_reviewed: null }); expect((await apply(dir)).status).toBe(200); waits(entry(dir)); expect(entry(dir)).toMatchObject({ claim: OTHER, maturity: 'draft' })
  })
  it('proposed after it waited, the proposal holds it gone', async () => {
    const dir = by(RAW_OUT, 'bot', ASKED_OF_ALL); await stage(dir, { claim: OTHER }); trunk(dir, REVIEWED_BY_X); const id = await propose(dir); expect((ledger(dir).proposals.find(q => q.id === id)!.ops as { set: object }[])[0]!.set).toMatchObject({ claim: OTHER, maturity: 'draft', reviewed_by: null, last_reviewed: null })
  })
  it('a proposal that waited, replayed', async () => {
    const dir = by(RAW_OUT, 'bot', ASKED_OF_ALL); await stage(dir, { claim: OTHER }); const id = await propose(dir); trunk(dir, REVIEWED_BY_X); const r = await post(dir, `/api/proposals/${id}/replay`, { choose: 'mine' }); expect(r.status, JSON.stringify(r.body)).toBe(200); const b = parse(git(dir, `show refs/heads/proposal/${id}:${CLAIMS}`)).entries[SLUG]; waits(b); expect(b).toMatchObject({ claim: OTHER, maturity: 'draft' })
  })
  it('a proposal revised with other words: the ledger and the branch hold it gone', async () => {
    const dir = by(REVIEWED_OUT, 'bot', ASKED_OF_ALL); await stage(dir, { audience: 'growers' }); const op = (await view(dir)).ops[0] as unknown as { base: string }; const id = await propose(dir); const r = await post(dir, `/api/proposals/${id}/revise`, { ops: [{ op: 'update', record: RECORD, set: { claim: OTHER }, base: op.base }] }); expect(r.status, JSON.stringify(r.body)).toBe(200)
    expect((ledger(dir).proposals.find(q => q.id === id)!.ops as { set: object }[])[0]!.set).toMatchObject({ claim: OTHER, maturity: 'draft', reviewed_by: null }); const b = parse(git(dir, `show refs/heads/proposal/${id}:${CLAIMS}`)).entries[SLUG]; waits(b)
  })
  it('a proposal written before the rule: its branch, built by anybody, holds it gone; ratified, so does the trunk', async () => {
    const p = await older({ ...REVIEWED_OUT }, { claim: OTHER }); as(p.dir, 'steward-a'); await post(p.dir, `/api/proposals/${p.id}/events`, { kind: 'approve' }); const r = await post(p.dir, `/api/proposals/${p.id}/ratify`, {}); expect(r.status, JSON.stringify(r.body)).toBe(200); waits(entry(p.dir)); expect(entry(p.dir)).toMatchObject({ claim: OTHER, maturity: 'draft' })
  })
  it('a branch made by hand on the trunk’s tip, that keeps the review, is built again', async () => {
    const p = await older({ ...REVIEWED_OUT }, { claim: OTHER }); as(p.dir, 'steward-a'); await post(p.dir, `/api/proposals/${p.id}/events`, { kind: 'approve' })
    git(p.dir, `checkout -q -B proposal/${p.id} main`); const at = join(p.dir, CLAIMS), doc = parse(readFileSync(at, 'utf8')); Object.assign(doc.entries[SLUG], { claim: OTHER, audience: 'growers' }); writeFileSync(at, stringify(doc)); git(p.dir, 'add -A'); git(p.dir, `commit -q -m "proposal ${p.id}: by hand" -m "${revMark(p.rev)}"`); git(p.dir, 'checkout -q main')
    const r = await post(p.dir, `/api/proposals/${p.id}/ratify`, {}); expect(r.status, JSON.stringify(r.body)).toBe(200); waits(entry(p.dir)); expect(entry(p.dir)).toMatchObject({ claim: OTHER, maturity: 'draft' })
  })
  it.each([['traced', { ...TRACED_BY_X, public_use: 'internal-only' }, 'draft'], ['said to be a draft', { ...RAW_OUT, maturity: 'draft', reviewed_by: X }, 'draft'], ['deprecated since', { ...REVIEWED_OUT, maturity: 'deprecated' }, 'deprecated']])('the words changed and the mark put on, in one edit, on a note a person %s', async (_n, had, left) => {
    const dir = by({ ...had, ai_assisted: false }); const st = await stage(dir, { claim: OTHER, ai_assisted: true }); expect(st.status, JSON.stringify(st.body)).toBe(200); expect((await view(dir)).ops[0]!.set).toMatchObject({ claim: OTHER, ai_assisted: true, reviewed_by: null }); expect((await apply(dir)).status).toBe(200); waits(entry(dir)); expect(entry(dir)).toMatchObject({ claim: OTHER, maturity: left })
  })
  it('and on one that says reviewed it is refused, as it was: the mark asks who and when of the change itself', async () => { const dir = by({ ...REVIEWED_OUT, ai_assisted: false }); const r = await stage(dir, { claim: OTHER, ai_assisted: true }); expect(r.status).toBe(422); expect((await view(dir)).ops).toEqual([]) })
  it('two edits in one tray: the second finds the first', async () => { const dir = by(REVIEWED_OUT); await stage(dir, { public_use: 'not-public-yet' }); await stage(dir, { claim: OTHER }); expect((await view(dir)).ops[0]!.set).toMatchObject({ public_use: 'not-public-yet', claim: OTHER, maturity: 'draft', reviewed_by: null, last_reviewed: null }); expect((await apply(dir)).status).toBe(200); waits(entry(dir)) })
})
describe('and no more than that goes', () => {
  it('a person’s edit of the words takes who and the day, and no more (edited-since.test.ts)', async () => { const dir = by(REVIEWED_OUT, 'member-b'); await stage(dir, { claim: OTHER }); expect((await view(dir)).ops[0]!.set).toEqual({ claim: OTHER }); expect((await apply(dir)).status).toBe(200); const { reviewed_by: _w, last_reviewed: _d, ...rest } = REVIEWED_OUT as Record<string, unknown>; const e = entry(dir); expect(e).toMatchObject({ claim: OTHER, ...rest }); expect(e).not.toHaveProperty('reviewed_by'); expect(e).not.toHaveProperty('last_reviewed') })
  it('a person’s proposal, ratified by anyone, the same', async () => { const dir = by(REVIEWED_OUT, 'member-b', ASKED_OF_ALL); await stage(dir, { claim: OTHER }); const id = await propose(dir); as(dir, 'steward-a'); await post(dir, `/api/proposals/${id}/events`, { kind: 'approve' }); expect((await post(dir, `/api/proposals/${id}/ratify`, {})).status).toBe(200); const { reviewed_by: _w, last_reviewed: _d, ...rest } = REVIEWED_OUT as Record<string, unknown>; const e = entry(dir); expect(e).toMatchObject({ claim: OTHER, ...rest }); expect(e).not.toHaveProperty('reviewed_by'); expect(e).not.toHaveProperty('last_reviewed') })
  it.each([['its public use', { public_use: 'not-public-yet' }], ['the risk marked', { high_risk: true }], ['held', { maturity: 'held' }], ['what it needs', { review_needs: 'x' }], ['a word it has already', { title: 'Seed swap notes' }]])('an agent’s edit that changes no word keeps who and the day: %s', async (_n, set) => { const dir = by(REVIEWED_OUT); expect((await stage(dir, { ...set, notes: 'x' })).status).toBe(200); expect((await apply(dir)).status).toBe(200); expect(entry(dir)).toMatchObject({ reviewed_by: ME.id, last_reviewed: '2026-11-20' }) })
  it('a note without the mark keeps its maturity', async () => { const dir = by({ ...REVIEWED_OUT, ai_assisted: false }); await stage(dir, { claim: OTHER }); expect((await apply(dir)).status).toBe(200); expect(entry(dir)).toMatchObject({ claim: OTHER, maturity: 'reviewed', reviewed_by: ME.id }) })
  it('a note nobody answered has nothing to lose', async () => { const dir = by(RAW_OUT); await stage(dir, { claim: OTHER }); expect((await view(dir)).ops[0]!.set).toEqual({ claim: OTHER }); expect((await apply(dir)).status).toBe(200); expect(entry(dir)).toMatchObject({ claim: OTHER, maturity: 'raw' }) })
  it('with its own step back, the step stays as it was said', async () => { const dir = by(REVIEWED_OUT); await stage(dir, { claim: OTHER, maturity: 'held' }); expect((await apply(dir)).status).toBe(200); waits(entry(dir)); expect(entry(dir)).toMatchObject({ claim: OTHER, maturity: 'held' }) })
  it('another collection’s record is as it was', async () => { const dir = by(RAW_OUT); await post(dir, '/api/changes/ops', { ops: [{ op: 'update', record: 'members:guild', set: { name: 'The Guild' } }] }); expect((await view(dir)).ops[0]!.set).toEqual({ name: 'The Guild' }) })
})

describe('what its words take is worked out wherever it is asked, and is no part of what the tray keeps', () => {
  const kept = (dir: string) => new ChangeStore(dir).load('bot')?.ops.map(o => ('set' in o ? o.set : null)) ?? []
  it('staged: the tray keeps its words, and shows what goes with them', async () => { const dir = by(REVIEWED_OUT); await stage(dir, { claim: OTHER }); expect(kept(dir)).toEqual([{ claim: OTHER }]); expect((await view(dir)).ops[0]!.set).toMatchObject({ claim: OTHER, maturity: 'draft', reviewed_by: null, last_reviewed: null }) })
  it('its words put back as they were: nothing is left, and nothing goes', async () => { const dir = by(REVIEWED_OUT); const claim = entry(dir).claim; const was = file(dir); await stage(dir, { claim: OTHER }); await stage(dir, { claim }); expect((await view(dir)).ops).toEqual([]); expect(kept(dir)).toEqual([]); expect((await apply(dir)).status).toBe(400); expect(file(dir)).toBe(was) })
  it('its words put back, beside a change of no word: only that is left', async () => { const dir = by(REVIEWED_OUT); const claim = entry(dir).claim; await stage(dir, { claim: OTHER, review_needs: 'x' }); await stage(dir, { claim }); expect((await view(dir)).ops[0]!.set).toEqual({ review_needs: 'x' }); expect((await apply(dir)).status).toBe(200); expect(entry(dir)).toMatchObject(REVIEWED_OUT) })
  it('reviewed again while it waited: what is there when it is applied goes', async () => { const dir = by({ ...RAW_OUT }); await stage(dir, { claim: OTHER }); as(dir, 'member-b'); trunk(dir, REVIEW); as(dir, 'bot'); expect((await view(dir)).ops[0]!.set).toMatchObject({ maturity: 'draft', reviewed_by: null, last_reviewed: null }); expect((await apply(dir)).status).toBe(200); const e = entry(dir); expect(e).toMatchObject({ claim: OTHER, maturity: 'draft' }); expect(e).not.toHaveProperty('last_reviewed') })
})
