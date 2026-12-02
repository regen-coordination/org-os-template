/** What people approve says what it does: where a proposal's words take the review of an agent's note, its ops say so, at every door
 *  that writes them (Propose, Revise, Replay), so what is landed is what was approved, and the governance check finds it so (found by
 *  walking, 30 Nov). By the doors themselves, with the real check; a fresh instance each time. */
import { execSync, spawnSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parse, stringify } from 'yaml'
import { afterEach, describe, expect, it } from 'vitest'
import { createApp } from '../../../server/app.ts'
import { ChangeStore } from '../../../server/changes/store.ts'
import { mountProposals } from '../../../server/proposals/routes.ts'
import { revOf } from '../../../lib/proposals.mjs'
import { personReviewed } from '../../../lib/workspace/unreviewed.mjs'
import { makeKmsInstance, type FixtureInstance } from './fixture.ts'

let instance: FixtureInstance | null = null
afterEach(() => { instance?.cleanup(); instance = null })
const CLAIMS = 'data/kb/claim-evidence.yaml', SLUG = 'seed-swap-notes', RECORD = `knowledge:claim-evidence/${SLUG}`
const REVIEWED = { maturity: 'reviewed', lifecycle_state: 'human-reviewed', reviewed_by: 'member-b', last_reviewed: '2026-11-29' }, DRAFT = { maturity: 'draft', lifecycle_state: 'draft', reviewed_by: undefined, last_reviewed: undefined }
const GONE = { reviewed_by: null, last_reviewed: null }, WORDS = { claim: 'New words.' }
const VALIDATOR = fileURLToPath(new URL('../../../../../scripts/validate-governance.mjs', import.meta.url))
const MEMBERS = `schema_version: "2.0"
members:
  - { id: member-b, name: Member B, kind: person, handles: { git: ["member-b@example.test"] } }
  - { id: member-c, name: Member C, kind: person, handles: { git: ["member-c@example.test"] } }
  - { id: bot, name: Bot, kind: agent, handles: { git: ["bot@example.test"] } }
  - { id: guild, name: Guild, kind: organization, handles: { git: ["guild@example.test"] } }
`
const RULES = `schema_version: "2.0"
governance:
  model: consensus
  roles:
    maintainer: { members: [member-b, member-c] }
    member: { members: [member-b, member-c, bot, guild] }
  rules:
    - { id: work, applies_to: [workspace], propose: member, decide: { by: maintainer, method: approve, count: 1 } }
    - { id: rest, applies_to: [all], propose: member, decide: { by: maintainer, method: approve, count: 1 } }
  decisions: []
`
const git = (dir: string, c: string) => execSync(`git -C "${dir}" ${c}`, { stdio: 'pipe' }).toString()
const as = (dir: string, who: string) => git(dir, `config user.email ${who}@example.test`)
const write = (dir: string, o: Record<string, unknown>, slug = SLUG) => { const p = join(dir, CLAIMS), doc = parse(readFileSync(p, 'utf8')); doc.entries[slug] = JSON.parse(JSON.stringify({ ...doc.entries[slug], ...o })); writeFileSync(p, stringify(doc).replace(/last_reviewed: (\d{4}-\d{2}-\d{2})$/gm, 'last_reviewed: "$1"')) }
const trunk = (dir: string, o: Record<string, unknown>) => { write(dir, o); git(dir, 'commit -qam trunk') }
function world(o: Record<string, unknown>, who = 'member-b'): string {
  instance = makeKmsInstance(); const dir = instance.dir; write(dir, { public_use: 'internal-only', ai_assisted: true, ...REVIEWED, ...o }); writeFileSync(join(dir, 'data/members.yaml'), MEMBERS); writeFileSync(join(dir, 'data/governance.yaml'), RULES)
  git(dir, 'init -q -b main'); git(dir, 'config user.name Test'); as(dir, who); git(dir, 'add -A'); git(dir, 'commit -qm fixture'); return dir
}
const note = (dir: string): Record<string, unknown> => parse(readFileSync(join(dir, CLAIMS), 'utf8')).entries[SLUG]
const post = async (dir: string, path: string, body: unknown = {}) => { const app = createApp(dir, (a, ctx) => { mountProposals(a, { repo: dir, withLock: ctx.withLock, startBranch: 'main', now: () => new Date() }) }); const r = await app.request(path, { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } }); return { status: r.status, body: await r.json().catch(() => null) as Record<string, unknown> | null } }
const fine = async (p: ReturnType<typeof post>) => { const r = await p; expect(r.status, JSON.stringify(r.body)).toBeLessThan(300); return r.body! }
const stage = (dir: string, set: Record<string, unknown>) => fine(post(dir, '/api/changes/ops', { ops: [{ op: 'update', record: RECORD, set }] }))
const ledger = (dir: string, id: string): { rev: string; ops: { set: Record<string, unknown> }[]; events: { kind: string; rev?: string }[] } => parse(readFileSync(join(dir, 'data/proposals.yaml'), 'utf8')).proposals.find((p: { id: string }) => p.id === id)
const propose = async (dir: string, set: Record<string, unknown>) => { await stage(dir, set); return String((await fine(post(dir, '/api/proposals', { title: 'New words' }))).id) }
const act = (dir: string, id: string, what: string, body: unknown = {}) => post(dir, `/api/proposals/${id}/${what}`, body)
/** Approved and landed by another person; the governance check, as a group's CI runs it, says nothing of it. */
const check = (dir: string) => { const v = spawnSync('node', [VALIDATOR, dir, '--strict'], { encoding: 'utf8' }); const said = (v.stdout + v.stderr).split('\n').filter(l => l.includes('✗') && !/ "(trunk|another)" /.test(l)); return said.join('\n') }
const lands = async (dir: string, id: string) => { as(dir, 'member-c'); await fine(act(dir, id, 'events', { kind: 'approve' })); await fine(act(dir, id, 'ratify')); expect(check(dir)).toBe('') }
/** What the words of each take: a person's who and the day; of a member that is no person, the answer whole. */
const AUTHORS: [string, string, Record<string, unknown>][] = [['a person', 'member-b', GONE], ['an agent', 'bot', { ...GONE, maturity: 'draft', lifecycle_state: 'raw-lead' }], ['an organization', 'guild', { ...GONE, maturity: 'draft', lifecycle_state: 'raw-lead' }]]
const was = (dir: string, taken: Record<string, unknown>) => { const e = note(dir); expect(e.claim).toBe('New words.'); expect(e).not.toHaveProperty('reviewed_by'); expect(e).not.toHaveProperty('last_reviewed'); expect(e.maturity).toBe(taken.maturity ?? 'reviewed') }

describe.each(AUTHORS)('%s’s words of a reviewed agent’s note', (_n, who, taken) => {
  it('proposed: the ops say what goes, and what lands is what was approved', async () => { const dir = world({}, who); const id = await propose(dir, WORDS); expect(ledger(dir, id).ops[0]!.set).toEqual({ ...WORDS, ...taken }); await lands(dir, id); was(dir, taken) }, 60_000)
  it.each(['mine', 'theirs'])('reviewed on the trunk since, and replayed (%s): the ops say it, under a new rev, and what lands is what was approved', async choose => {
    const dir = world(DRAFT, who); const id = await propose(dir, WORDS); const before = ledger(dir, id); expect(before.ops[0]!.set).toEqual(WORDS); trunk(dir, REVIEWED); await fine(act(dir, id, 'replay', { choose }))
    const now = ledger(dir, id); expect(now.ops[0]!.set).toEqual({ ...WORDS, ...taken }); expect(now.rev).not.toBe(before.rev); expect(now.events.at(-1)).toMatchObject({ kind: 'revise', rev: now.rev }); await lands(dir, id); was(dir, taken)
  }, 60_000)
  it('an approval given before that replay does not stand: what it was given on is not what would land', async () => {
    const dir = world(DRAFT, who); const id = await propose(dir, WORDS); as(dir, 'member-c'); await fine(act(dir, id, 'events', { kind: 'approve' })); as(dir, who); trunk(dir, REVIEWED); await fine(act(dir, id, 'replay', { choose: 'mine' })); as(dir, 'member-c')
    const r = await act(dir, id, 'ratify'); expect(r.status, JSON.stringify(r.body)).toBe(409); expect(note(dir)).toMatchObject(REVIEWED); await lands(dir, id); was(dir, taken)
  }, 60_000)
  it('revised, after a review on the trunk: the same', async () => {
    const dir = world(DRAFT, who); const id = await propose(dir, WORDS); trunk(dir, REVIEWED); await fine(act(dir, id, 'load')); await fine(post(dir, '/api/changes/ops/0/rebase', { keep: 'mine' })); const c = new ChangeStore(dir).load(who)!
    await fine(act(dir, id, 'revise', { ops: c.ops.map(o => { const { before: _b, ...op } = o as { before?: unknown }; return op }) })); expect(ledger(dir, id).ops[0]!.set).toEqual({ ...WORDS, ...taken }); await lands(dir, id); was(dir, taken)
  }, 60_000)
  it('loaded back to be revised, and its words put back: nothing is left that takes the review', async () => {
    const dir = world({}, who); const claim = note(dir).claim; const id = await propose(dir, { ...WORDS, review_needs: 'x' }); await fine(act(dir, id, 'load')); await stage(dir, { claim }); expect(new ChangeStore(dir).load(who)!.ops.map(o => (o as { set: unknown }).set)).toEqual([{ review_needs: 'x' }])
  }, 60_000)
  it('one opened before this was asked is not landed as it is; revised, it says it, and lands when it is approved as it then is', async () => {
    const dir = world({}, who); const id = await propose(dir, WORDS); const p = join(dir, 'data/proposals.yaml'), doc = parse(readFileSync(p, 'utf8').concat('# kept\n')), e = doc.proposals.find((x: { id: string }) => x.id === id); e.ops[0].set = { ...WORDS }; e.rev = revOf(e.ops); for (const ev of e.events) if (ev.rev) ev.rev = e.rev; writeFileSync(p, stringify(doc)); git(dir, 'commit --allow-empty -qam before')
    as(dir, 'member-c'); await fine(act(dir, id, 'events', { kind: 'approve' })); const r = await act(dir, id, 'ratify'); expect(r.status, JSON.stringify(r.body)).toBe(409); expect(JSON.stringify(r.body)).toMatch(/does not say that the review goes.*Revise/); expect(note(dir)).toMatchObject(REVIEWED)
    as(dir, who); await fine(act(dir, id, 'load')); await fine(act(dir, id, 'revise', { ops: new ChangeStore(dir).load(who)!.ops.map(o => { const { before: _b, ...op } = o as { before?: unknown }; return op }) })); expect(ledger(dir, id).ops[0]!.set).toEqual({ ...WORDS, ...taken }); as(dir, 'member-c'); expect((await act(dir, id, 'ratify')).status).toBe(409); await fine(act(dir, id, 'events', { kind: 'approve' })); await fine(act(dir, id, 'ratify')); was(dir, taken)
  }, 60_000)
})

// The rule "cannot be marked reviewed" is asked of an edit without who and the day only where they go with the words: it lets nothing be
// marked by that door.
describe('saying that the review goes marks no note reviewed', () => {
  const REFUSED = /cannot be marked reviewed/
  it.each([['a note nobody reviewed, called reviewed beside it', DRAFT, { ...WORDS, ...GONE, maturity: 'reviewed', lifecycle_state: 'human-reviewed' }], ['the same with no word changed', DRAFT, { ...GONE, maturity: 'reviewed' }], ['who and the day cleared and no word changed', {}, GONE],
    ['the mark put on a person’s own with it', { ai_assisted: false }, { ...WORDS, ...GONE, ai_assisted: true }]])('%s: refused when it is staged, and nothing is in the tray', async (_n, o, set) => {
    const dir = world(o); const r = await post(dir, '/api/changes/ops', { ops: [{ op: 'update', record: RECORD, set }] }); const held = new ChangeStore(dir).load('member-b')?.ops ?? []
    expect(JSON.stringify(r.body)).toMatch(REFUSED); expect(held).toEqual([])
    expect(r.status, JSON.stringify(r.body)).toBe(422)
  }, 60_000)
  it('and where it goes with the words, what is landed is a note no one is named for: it waits for a person', async () => {
    const dir = world({}); const id = await propose(dir, { ...WORDS, maturity: 'field-informed' }); await lands(dir, id); const e = note(dir); expect(e).toMatchObject({ ...WORDS, maturity: 'field-informed' }); expect(e).not.toHaveProperty('reviewed_by'); expect(e).not.toHaveProperty('last_reviewed'); expect(personReviewed(e)).toBe(false)
  }, 60_000)
})

describe('and no more is said than goes', () => {
  it.each([['words and a review of them', {}, { ...WORDS, reviewed_by: 'member-c', last_reviewed: '2026-11-30' }], ['a person’s own note', { ai_assisted: false }, WORDS], ['a note nobody reviewed', DRAFT, WORDS], ['no word', {}, { review_needs: 'x' }]])('%s: the ops are as they were proposed, and it lands', async (_n, o, set) => { const dir = world(o); const id = await propose(dir, set); expect(ledger(dir, id).ops[0]!.set).toEqual(set); await lands(dir, id) }, 60_000)
  it('a replay that changes nothing of what it says keeps the rev, and the approvals', async () => {
    const dir = world({}); const id = await propose(dir, WORDS); const rev = ledger(dir, id).rev; as(dir, 'member-c'); await fine(act(dir, id, 'events', { kind: 'approve' })); const p = join(dir, CLAIMS), doc = parse(readFileSync(p, 'utf8')); doc.entries['another-note'] = { ...doc.entries[SLUG], title: 'Another' }; writeFileSync(p, stringify(doc).replace(/last_reviewed: (\d{4}-\d{2}-\d{2})$/gm, 'last_reviewed: "$1"')); git(dir, 'commit -qam another')
    as(dir, 'member-b'); await fine(act(dir, id, 'replay')); expect(ledger(dir, id).rev).toBe(rev); as(dir, 'member-c'); await fine(act(dir, id, 'ratify')); expect(check(dir)).toBe('')
  }, 60_000)
})

// What ratify asks of a proposal opened before its ops said what its words take, by whom it was opened (the breaks of 2 Dec).
describe('one opened before, as ratify asks it', () => {
  const opened = (dir: string, id: string, set: Record<string, unknown>) => { const p = join(dir, 'data/proposals.yaml'), doc = parse(readFileSync(p, 'utf8')), e = doc.proposals.find((x: { id: string }) => x.id === id); e.ops[0].set = set; e.rev = revOf(e.ops); for (const ev of e.events) if (ev.rev) ev.rev = e.rev; writeFileSync(p, stringify(doc)); git(dir, 'commit --allow-empty -qam before') }
  const NOT_SAID = /does not say that the review goes/
  it('an agent’s that says only who and the day go says less than its words take, and is not landed: the refusal names the note', async () => {
    const dir = world({}, 'bot'); const id = await propose(dir, WORDS); opened(dir, id, { ...WORDS, ...GONE }); as(dir, 'member-c'); await fine(act(dir, id, 'events', { kind: 'approve' }))
    const r = await act(dir, id, 'ratify'); expect(r.status, JSON.stringify(r.body)).toBe(409); expect(JSON.stringify(r.body)).toContain(`the words of ${RECORD} take its review`); expect(note(dir)).toMatchObject(REVIEWED)
  }, 60_000)
  it('an agent’s that says the note was reviewed is refused by Only a person, which no revision opens, and is not told to Revise', async () => {
    const dir = world({}, 'bot'); const id = await propose(dir, WORDS); opened(dir, id, { ...WORDS, ...GONE, maturity: 'field-informed' }); as(dir, 'member-c'); await fine(act(dir, id, 'events', { kind: 'approve' }))
    const r = await act(dir, id, 'ratify'); expect(r.status, JSON.stringify(r.body)).toBeGreaterThanOrEqual(400); expect(JSON.stringify(r.body)).not.toMatch(NOT_SAID); expect(note(dir)).toMatchObject(REVIEWED)
  }, 60_000)
})
