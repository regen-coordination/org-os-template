/** One change of a note may hold what takes it back and something more. Where the words moved, Apply writes what takes it back at
 *  once, and the rest waits: a withdrawal is never held up by what was said beside it (the operator's orchestrator, 30 Nov). And
 *  what the sitting sends says which words were read. A fresh instance each time. */
import { execSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { parse, stringify } from 'yaml'
import { afterEach, describe, expect, it } from 'vitest'
import { createApp } from '../../../server/app.ts'
import { ChangeStore } from '../../../server/changes/store.ts'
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


const SHOWN = { ...RAW, public_use: 'ok-with-caveat' }, MARKED = { public_use: 'source-linked-unreviewed' }
const staged = async (had: Record<string, unknown>, set: Record<string, unknown>, since: Record<string, unknown>, rules?: string) => {
  const dir = world(had, rules); const st = await post(dir, '/api/changes/ops', { ops: [{ op: 'update', record: RECORD, set }] }); expect(st.status, JSON.stringify(st.body)).toBe(200); trunk(dir, since); return dir
}
const sets = async (dir: string) => (await view(dir)).ops.map(o => o.set)
const BACK: [string, Record<string, unknown>][] = [['held', { maturity: 'held' }], ['marked high risk', { high_risk: true }], ['deprecated', { maturity: 'deprecated' }], ['raw again and nobody’s', { maturity: 'raw', reviewed_by: null }]]
const from = (back: Record<string, unknown>) => ('reviewed_by' in back ? { ...TRACED_BY_X, public_use: 'ok-with-caveat' } : SHOWN)

describe('Apply, where the words moved under one change that says two things', () => {
  it.each(BACK)('%s is written at once; the wider use beside it is not, and waits', async (_n, back) => {
    const dir = await staged(from(back), { ...back, ...MARKED }, { claim: OTHER }); expect((await view(dir)).stale).toEqual([0])
    const r = await apply(dir); expect(r.status, JSON.stringify(r.body)).toBe(200); expect(r.body).toMatchObject({ waiting: 1 }); expect((r.body as { commit: string }).commit).toMatch(/^[0-9a-f]{40}$/)
    const e = entry(dir); expect(e).toMatchObject({ claim: OTHER, public_use: 'ok-with-caveat' }); for (const [k, v] of Object.entries(back)) expect(e[k] ?? null, k).toBe(v)
    expect(await sets(dir)).toEqual([MARKED]); expect(git(dir, 'status --porcelain')).toBe('')
  })
  it.each(BACK)('%s, and what waits does not slip through after it: the note is not shown now, and the use is as wide as it was', async (_n, back) => {
    const dir = await staged(from(back), { ...back, ...MARKED }, { claim: OTHER }); await apply(dir); expect((await view(dir)).stale).toEqual([0])
    const was = readFileSync(join(dir, CLAIMS), 'utf8'); expect((await apply(dir)).status).toBe(409); expect((await keep(dir, 'mine')).status).toBe(409); expect(readFileSync(join(dir, CLAIMS), 'utf8')).toBe(was); await keep(dir, 'theirs'); expect(await sets(dir)).toEqual([])
  })
  it('an answer beside a withdrawal waits the same', async () => {
    const dir = await staged({ ...TRACED_BY_ME, public_use: 'ok-with-caveat' }, { maturity: 'reviewed', lifecycle_state: 'human-reviewed', reviewed_by: ME.id, last_reviewed: DAY, public_use: 'internal-only' }, { claim: OTHER })
    const r = await apply(dir); expect(r.status, JSON.stringify(r.body)).toBe(200); expect(entry(dir)).toMatchObject({ ...TRACED_BY_ME, public_use: 'internal-only', claim: OTHER }); expect(entry(dir)).not.toHaveProperty('last_reviewed'); expect(await sets(dir)).toEqual([{ maturity: 'reviewed', lifecycle_state: 'human-reviewed', reviewed_by: ME.id, last_reviewed: DAY }])
  })
  it('a word edited beside it waits with the rest', async () => {
    const dir = await staged(SHOWN, { maturity: 'held', audience: 'growers', ...MARKED }, { claim: OTHER }); expect((await apply(dir)).status).toBe(200); expect(entry(dir)).toMatchObject({ maturity: 'held' }); expect(entry(dir)).not.toMatchObject({ audience: 'growers' }); expect(await sets(dir)).toEqual([{ audience: 'growers', ...MARKED }])
  })
  it('where its own field moved on the trunk it is a conflict, as ever: nothing is written', async () => {
    const dir = await staged(SHOWN, { maturity: 'held', ...MARKED }, { claim: OTHER, maturity: 'draft' }); const was = readFileSync(join(dir, CLAIMS), 'utf8'); expect((await apply(dir)).status).toBe(409); expect(readFileSync(join(dir, CLAIMS), 'utf8')).toBe(was)
  })
  it('where another of its fields moved it is a conflict too', async () => {
    const dir = await staged(SHOWN, { high_risk: true, audience: 'growers', ...MARKED }, { claim: OTHER, audience: 'bakers' }); const was = readFileSync(join(dir, CLAIMS), 'utf8'); expect((await apply(dir)).status).toBe(409); expect(readFileSync(join(dir, CLAIMS), 'utf8')).toBe(was)
  })
  it.each([['who', { reviewed_by: X }], ['the day', { last_reviewed: '2026-11-28' }]])('what somebody else answered since (%s) holds up no withdrawal, as it holds up none alone', async (_n, since) => {
    for (const set of [{ maturity: 'held' }, { maturity: 'held', ...MARKED }]) { const dir = await staged(SHOWN, set, { claim: OTHER, ...since }); const r = await apply(dir); expect(r.status, JSON.stringify(r.body)).toBe(200); expect(entry(dir)).toMatchObject({ maturity: 'held', claim: OTHER, ...since, public_use: 'ok-with-caveat' }); instance!.cleanup() }
  })
  it('a change that only takes back is applied whole, as ever', async () => {
    const dir = await staged(SHOWN, { maturity: 'held' }, { claim: OTHER }); expect((await view(dir)).stale).toEqual([]); expect((await view(dir)) as unknown).not.toHaveProperty('takesBack'); const r = await apply(dir); expect(r.status).toBe(200); expect(r.body).not.toHaveProperty('waiting'); expect(await sets(dir)).toEqual([]); expect(entry(dir)).toMatchObject({ maturity: 'held' })
  })
  it('what waits is of the words it was said of: it waits though the note is put back where it stood', async () => {
    const dir = await staged(SHOWN, { maturity: 'held', ...MARKED }, { claim: OTHER }); await apply(dir); trunk(dir, { maturity: 'raw' }); expect((await view(dir)).stale).toEqual([0]); expect((await apply(dir)).status).toBe(409); expect(entry(dir)).toMatchObject({ public_use: 'ok-with-caveat' })
  })
  it('a wider use that the trunk made wider still is narrower now, and Keep mine carries it, as ever', async () => {
    const dir = await staged({ ...RAW, public_use: 'internal-only' }, { public_use: 'ok-with-caveat' }, { claim: OTHER, public_use: 'reviewed-for-guidance', maturity: 'draft', lifecycle_state: 'extracted' }); const k = await keep(dir, 'mine'); expect(k.status, JSON.stringify(k.body)).toBe(200); expect(await sets(dir)).toEqual([{ public_use: 'ok-with-caveat' }])
  })
  it('only what takes back: an answer alone, or a wider use alone, over moved words writes nothing', async () => {
    for (const set of [{ maturity: 'reviewed', lifecycle_state: 'human-reviewed', reviewed_by: ME.id, last_reviewed: DAY }, MARKED]) {
      const dir = await staged(SHOWN, set, { claim: OTHER }); const was = readFileSync(join(dir, CLAIMS), 'utf8'); const r = await apply(dir); expect(r.status).toBe(409); expect(r.body).toMatchObject({ code: 'STALE' }); expect(readFileSync(join(dir, CLAIMS), 'utf8')).toBe(was); instance!.cleanup()
    }
  })
  it('where the group’s rules ask for a proposal, nothing is applied by it', async () => {
    const dir = await staged(SHOWN, { maturity: 'held', ...MARKED }, { claim: OTHER }, ASKED_OF_ALL); const was = readFileSync(join(dir, CLAIMS), 'utf8'); const r = await apply(dir); expect(r.status).toBeGreaterThanOrEqual(400); expect(readFileSync(join(dir, CLAIMS), 'utf8')).toBe(was); expect(await sets(dir)).toEqual([{ maturity: 'held', ...MARKED }])
  })
  it('another edit in the tray waits where it is, and is not written with it', async () => {
    const dir = world(SHOWN); const other = Object.keys(parse(readFileSync(join(dir, CLAIMS), 'utf8')).entries).find(k => k !== SLUG)
    const ops = [{ op: 'update', record: RECORD, set: { maturity: 'held', ...MARKED } }, ...(other ? [{ op: 'update', record: `knowledge:claim-evidence/${other}`, set: { audience: 'growers' } }] : [])]
    expect((await post(dir, '/api/changes/ops', { ops })).status).toBe(200); trunk(dir, { claim: OTHER }); expect((await apply(dir)).status).toBe(200); expect(entry(dir)).toMatchObject({ maturity: 'held' })
    expect(await sets(dir)).toEqual([MARKED, ...(other ? [{ audience: 'growers' }] : [])])
  })
  it('its commit is an ordinary one: who, the rule and the change', async () => {
    const dir = await staged(SHOWN, { maturity: 'held', ...MARKED }, { claim: OTHER }); const { id } = (await view(dir)) as unknown as { id: string }; await apply(dir); const said = git(dir, 'log -1 --format=%B'); expect(said).toContain(`Org-Change: ${id}`); expect(said).toMatch(/Org-Actor: member-b/); expect(said).toMatch(/Org-Rule: /); expect(said).toMatch(/Org-Change: chg_/)
  })
})

describe('what the tray offers', () => {
  const offers = async (dir: string) => ((await view(dir)) as unknown as { takesBack?: number }).takesBack
  it('how many of its ops hold something that can be taken back now', async () => { const dir = await staged(SHOWN, { maturity: 'held', ...MARKED }, { claim: OTHER }); expect(await offers(dir)).toBe(1); await apply(dir); expect(await offers(dir)).toBeUndefined() })
  it('not where nothing moved, nor where nothing is taken back, nor where its own field moved', async () => {
    for (const [set, since] of [[{ maturity: 'held', ...MARKED }, null], [MARKED, { claim: OTHER }], [{ maturity: 'held', ...MARKED }, { claim: OTHER, maturity: 'draft' }]] as const) { const dir = world(SHOWN); await post(dir, '/api/changes/ops', { ops: [{ op: 'update', record: RECORD, set }] }); if (since) trunk(dir, since); expect(await offers(dir), JSON.stringify(set)).toBeUndefined(); instance!.cleanup() }
  })
  it('nor where the rules ask for a proposal of it', async () => { const dir = await staged(SHOWN, { maturity: 'held', ...MARKED }, { claim: OTHER }, ASKED_OF_ALL); expect(await offers(dir)).toBeUndefined() })
  it('nor in a tray that revises a proposal, which Apply does not apply', async () => {
    const dir = await staged(SHOWN, { maturity: 'held', ...MARKED }, { claim: OTHER }); const store = new ChangeStore(dir), c = store.load(ME.id)!; store.save({ ...c, revises: 'p-2026-11-30-001-abcd' }); expect(await offers(dir)).toBeUndefined()
  })
  it('nor to a member that is no person, whose op changes words: what stands beside them may be what they take', async () => {
    const dir = world({ ...TRACED_BY_X, public_use: 'ok-with-caveat' }); const p = join(dir, 'data/members.yaml'); writeFileSync(p, readFileSync(p, 'utf8').replace('kind: person, handles: { git: ["member-b@example.test"] }', 'kind: agent, handles: { git: ["member-b@example.test"] }')); git(dir, 'commit -qam agent')
    expect((await post(dir, '/api/changes/ops', { ops: [{ op: 'update', record: RECORD, set: { audience: 'growers', maturity: 'draft', lifecycle_state: 'raw-lead', reviewed_by: null, ...MARKED } }] })).status).toBe(200); trunk(dir, { claim: OTHER }); const was = readFileSync(join(dir, CLAIMS), 'utf8')
    expect(await offers(dir)).toBeUndefined(); expect((await apply(dir)).status).toBe(409); expect(readFileSync(join(dir, CLAIMS), 'utf8')).toBe(was)
  })
})

describe('what Keep mine says where it refuses', () => {
  const PRESS = /Take theirs keeps what in your change takes the note back, and gives up the rest/
  it.each(BACK)('beside %s: which press keeps the withdrawal', async (_n, back) => { const dir = await staged(from(back), { ...back, ...MARKED }, { claim: OTHER }); const k = await keep(dir, 'mine'); expect(k.status).toBe(409); expect(JSON.stringify(k.body)).toMatch(PRESS); expect(JSON.stringify(k.body)).toMatch(MOVED) })
  it('and where another of its fields moved, which is a conflict: Take theirs keeps it there too', async () => {
    const dir = await staged(SHOWN, { high_risk: true, audience: 'growers', ...MARKED }, { claim: OTHER, audience: 'bakers' }); const k = await keep(dir, 'mine'); expect(k.status).toBe(409); expect(JSON.stringify(k.body)).toMatch(PRESS); await keep(dir, 'theirs'); expect(await sets(dir)).toEqual([{ high_risk: true }])
  })
  it('and not where Take theirs would not keep it', async () => {
    const dir = await staged(SHOWN, { maturity: 'held', ...MARKED }, { claim: OTHER, reviewed_by: X }); const k = await keep(dir, 'mine'); expect(k.status).toBe(409); expect(JSON.stringify(k.body)).not.toMatch(PRESS); await keep(dir, 'theirs'); expect(await sets(dir)).toEqual([])
  })
  it('and not where what Take theirs keeps is an answer: the same words, standing elsewhere', async () => {
    const dir = await staged(SHOWN, { maturity: 'reviewed', lifecycle_state: 'human-reviewed', reviewed_by: ME.id, last_reviewed: DAY, ...MARKED }, { high_risk: true }); const k = await keep(dir, 'mine'); expect(k.status, JSON.stringify(k.body)).toBe(409); expect(JSON.stringify(k.body)).not.toMatch(PRESS); await keep(dir, 'theirs'); expect(await sets(dir)).toEqual([{ maturity: 'reviewed', lifecycle_state: 'human-reviewed', reviewed_by: ME.id, last_reviewed: DAY }])
  })
  it('and not where the change takes nothing back', async () => { const dir = await staged(SHOWN, MARKED, { claim: OTHER }); const k = await keep(dir, 'mine'); expect(k.status).toBe(409); expect(JSON.stringify(k.body)).not.toMatch(PRESS) })
})

describe('an answer says which words it was given on', () => {
  const queue = async (dir: string) => { const app = createApp(dir, (a, ctx) => mountKnowledge(a, { repo: dir, withLock: ctx.withLock, now: () => FIXTURE_NOW })); const v = await (await app.request('/api/knowledge/review')).json() as { groups: { notes: { record: string; version: string }[] }[]; answered: { record: string; version: string }[] }; return [...v.groups.flatMap(g => g.notes), ...v.answered].find(n => n.record === RECORD)!.version }
  const put = (dir: string, read: unknown) => post(dir, '/api/changes/ops', { ops: answer('reviewed').map(op => ({ ...op, read })) })
  it('the words it was read with: staged, and nothing of it is kept in the tray', async () => {
    const dir = world(RAW); const r = await put(dir, await queue(dir)); expect(r.status, JSON.stringify(r.body)).toBe(200); expect(Object.keys((await view(dir)).ops[0]!).sort()).toEqual(['base', 'before', 'op', 'record', 'set'])
  })
  it.each([['a word', { claim: OTHER }], ['where it stands', { high_risk: true }], ['a word that came', { limits: 'new' }]])('%s moved between reading and staging: refused in words, and nothing is staged', async (_n, since) => {
    const dir = world(RAW); const read = await queue(dir); trunk(dir, since); const r = await put(dir, read); expect(r.status, JSON.stringify(r.body)).toBe(422); expect(JSON.stringify(r.body)).toMatch(/changed since you read it/); expect(await sets(dir)).toEqual([])
  })
  it('several answers in one request: those whose note moved are named, and nothing of the request is staged', async () => {
    const dir = world(RAW); const other = Object.keys(parse(readFileSync(join(dir, CLAIMS), 'utf8')).entries).find(k => k !== SLUG); const read = await queue(dir); trunk(dir, { claim: OTHER })
    const r = await post(dir, '/api/changes/ops', { ops: [...(other ? [{ op: 'update', record: `knowledge:claim-evidence/${other}`, set: { audience: 'growers' } }] : []), ...answer('reviewed').map(op => ({ ...op, read }))] }); expect(r.status).toBe(422); expect((r.body as { errors: { record: string }[] }).errors.map(e => e.record)).toEqual([RECORD]); expect(await sets(dir)).toEqual([])
  })
  it('a note that is gone since is refused by its own rule, and nothing is staged', async () => { const dir = world(RAW); const read = await queue(dir); const p = join(dir, CLAIMS), doc = parse(readFileSync(p, 'utf8')); delete doc.entries[SLUG]; writeFileSync(p, stringify(doc)); git(dir, 'commit -qam gone'); const r = await put(dir, read); expect(r.status).toBeGreaterThanOrEqual(400); expect(JSON.stringify(r.body)).not.toMatch(/changed since/); expect(await sets(dir)).toEqual([]) })
  it.each([['a note that is not there', 'knowledge:claim-evidence/nobody', 'x'], ['another record', 'projects:a', 'x']])('%s is refused by its own rule, not by this', async (_n, record, read) => {
    const dir = world(RAW); const r = await post(dir, '/api/changes/ops', { ops: [{ op: 'update', record, set: { maturity: 'draft' }, read }] }); expect(r.status).toBeGreaterThanOrEqual(400); expect(JSON.stringify(r.body)).not.toMatch(/changed since/); expect(await sets(dir)).toEqual([])
  })
  it('one that says nothing of it is staged as ever; one that says what is no text is no op', async () => {
    const dir = world(RAW); expect((await post(dir, '/api/changes/ops', { ops: answer('reviewed') })).status).toBe(200); for (const read of [7, null, {}, '']) expect((await put(dir, read)).status, JSON.stringify(read)).toBe(400)
  })
})
