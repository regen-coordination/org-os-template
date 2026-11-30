/** The sitting's second answer, saved. Somebody who answered "Traced to its source" or "A draft" on an agent's note comes back,
 *  reads it and answers Reviewed: their name does not change, and it is still the change that says who and when. By every door a
 *  change is saved through: the tray's Apply, Propose, and the entry page's own writer. A fresh instance each time. */
import { execSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { parse, stringify } from 'yaml'
import { afterEach, describe, expect, it } from 'vitest'
import { createApp } from '../../../server/app.ts'
import { mountProposals } from '../../../server/proposals/routes.ts'
import { mountKnowledge } from '../../../server/knowledge/routes.ts'
import { applyEdit, prepareEdit } from '../../../server/knowledge/write.ts'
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
const before: [string, Record<string, unknown>][] = [
  ['Traced to its source', { maturity: 'source-linked', lifecycle_state: 'source-linked', reviewed_by: ME.id }],
  ['A draft', { maturity: 'draft', lifecycle_state: 'extracted', reviewed_by: ME.id }],
  ['Reviewed, then A draft, the same day', { maturity: 'draft', lifecycle_state: 'extracted', reviewed_by: ME.id, last_reviewed: DAY }],
  ['nothing (so the others do not pass on nothing)', { maturity: 'raw', lifecycle_state: 'raw-lead' }],
]

describe.each(before)('answered before: %s; now Reviewed, by the same person', (_n, o) => {
  it('in the sitting, saved from the tray', async () => {
    const dir = world(o); const staged = await post(dir, '/api/changes/ops', { ops: answer('reviewed') }); expect(staged.status, JSON.stringify(staged.body)).toBe(200)
    const saved = await post(dir, '/api/changes/apply', {}); expect(saved.status, JSON.stringify(saved.body)).toBe(200)
    expect(entry(dir)).toMatchObject({ maturity: 'reviewed', ai_assisted: true, reviewed_by: ME.id, last_reviewed: DAY, lifecycle_state: 'human-reviewed' })
  })
  it('on the entry page’s own writer', async () => {
    const dir = world(o); const fields = { maturity: 'reviewed', lifecycle_state: 'human-reviewed', reviewed_by: ME.id, last_reviewed: DAY }
    const { base } = await prepareEdit(dir, 'claim-evidence', SLUG, { fields }, { now: FIXTURE_NOW }, ME); await applyEdit(dir, 'claim-evidence', SLUG, { fields, base }, ME)
    expect(entry(dir)).toMatchObject({ maturity: 'reviewed', ai_assisted: true, reviewed_by: ME.id, last_reviewed: DAY })
  })
  it('in two steps in the tray: one field, then the answer', async () => {
    const dir = world(o); expect((await post(dir, '/api/changes/ops', { ops: [{ op: 'update', record: RECORD, set: { audience: 'growers' } }] })).status).toBe(200)
    expect((await post(dir, '/api/changes/ops', { ops: answer('reviewed') })).status).toBe(200)
    const saved = await post(dir, '/api/changes/apply', {}); expect(saved.status, JSON.stringify(saved.body)).toBe(200)
    expect(entry(dir)).toMatchObject({ maturity: 'reviewed', reviewed_by: ME.id, last_reviewed: DAY, audience: 'growers' })
  })
})

describe('by another person, and proposed', () => {
  it('another person’s answer is saved, as it was', async () => {
    const dir = world(before[0]![1]); expect((await post(dir, '/api/changes/ops', { ops: answer('reviewed', 'steward-a') })).status).toBe(200)
    expect((await post(dir, '/api/changes/apply', {})).status).toBe(200); expect(entry(dir)).toMatchObject({ maturity: 'reviewed', reviewed_by: 'steward-a' })
  })
  it('where the group’s rules ask for a proposal, it is proposed', async () => {
    const dir = world(before[0]![1], ASKED); const staged = await post(dir, '/api/changes/ops', { ops: answer('reviewed') }); expect(staged.status, JSON.stringify(staged.body)).toBe(200)
    const got = await post(dir, '/api/proposals', { title: 'Reviewed: seed swap notes' }); expect(JSON.stringify(got.body)).not.toMatch(/An agent drafted this note/); expect(got.status, JSON.stringify(got.body)).toBeLessThan(300)
  })
})

describe('where the note moved on the trunk since', () => {
  it('"Keep mine" keeps who says so and the day too', async () => {
    const dir = world(before[0]![1]); expect((await post(dir, '/api/changes/ops', { ops: answer('reviewed') })).status).toBe(200)
    const p = join(dir, CLAIMS); writeFileSync(p, readFileSync(p, 'utf8').replace('maturity: source-linked', 'maturity: candidate')); git(dir, 'commit -qam outside')
    const kept = await post(dir, '/api/changes/ops/0/rebase', { keep: 'mine' }); expect(kept.status, JSON.stringify(kept.body)).toBe(200)
    const saved = await post(dir, '/api/changes/apply', {}); expect(saved.status, JSON.stringify(saved.body)).toBe(200)
    expect(entry(dir)).toMatchObject({ maturity: 'reviewed', reviewed_by: ME.id, last_reviewed: DAY })
  })
})

describe('and no more is let by than that', () => {
  it.each([['only the maturity', { maturity: 'reviewed' }], ['no name', { maturity: 'reviewed', last_reviewed: DAY }], ['no day', { maturity: 'reviewed', reviewed_by: ME.id }]])('old stamps already there, and the change gives %s: refused when staged, nothing in the tray', async (_n, set) => {
    const dir = world({ maturity: 'draft', lifecycle_state: 'extracted', reviewed_by: 'steward-a', last_reviewed: '2026-11-01' })
    expect((await post(dir, '/api/changes/ops', { ops: [{ op: 'update', record: RECORD, set }] })).status).toBe(422)
  })
  it('a value that does not change is still no edit: the file gains nothing by it', async () => {
    const dir = world(before[2]![1]); const was = git(dir, 'show HEAD:' + CLAIMS).split('\n')
    expect((await post(dir, '/api/changes/ops', { ops: answer('reviewed') })).status).toBe(200); expect((await post(dir, '/api/changes/apply', {})).status).toBe(200)
    const now = readFileSync(join(dir, CLAIMS), 'utf8').split('\n'); expect(now.filter(l => !was.includes(l)).map(l => l.trim().split(':')[0]).sort()).toEqual(['lifecycle_state', 'maturity'])
  })
  it('nor does an edit of another field bring the name and the day into the tray', async () => {
    const dir = world(before[2]![1]); const r = await post(dir, '/api/changes/ops', { ops: [{ op: 'update', record: RECORD, set: { audience: 'growers', reviewed_by: ME.id } }] })
    expect(JSON.stringify(r.body)).not.toMatch(/"set":\{[^}]*reviewed_by/)
  })
})
