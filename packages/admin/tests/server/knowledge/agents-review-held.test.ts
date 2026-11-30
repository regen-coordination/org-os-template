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
const SIGNED = /Only a person says that a note an agent drafted was reviewed, by whom, and when/, MARK = /Only a person takes off a note the mark/, MORE = /Only a person moves a note an agent drafted on/
describe('each is refused for what it is, and not by the way', () => {
  it.each([['the day', REVIEWED_OUT, { last_reviewed: DAY }, SIGNED], ['the day it has already', REVIEWED_OUT, { last_reviewed: '2026-11-20', audience: 'growers' }, SIGNED], ['a name', REVIEWED_OUT, { reviewed_by: 'steward-a' }, SIGNED], ['a review’s maturity', RAW_OUT, { maturity: 'field-informed' }, SIGNED],
    ['the mark', RAW_OUT, { ai_assisted: false }, MARK], ['raw raised', RAW_OUT, { maturity: 'draft' }, MORE], ['the risk', { ...RAW_OUT, high_risk: true }, { high_risk: false }, MORE], ['the flag', RAW_OUT, { publish: true }, MORE]])('%s', async (_n, had, set, said) => {
    const dir = by(had as Record<string, unknown>); const r = await stage(dir, set as Record<string, unknown>); expect(r.status, JSON.stringify(r.body)).toBe(422); expect(JSON.stringify(r.body)).toMatch(said as RegExp); expect((await view(dir)).ops).toEqual([])
  })
})

describe('what would be shown is asked of a note of its kind', () => {
  // A deprecated unreviewed note is shown nowhere; "archived" in its place would show it, marked, for a kind that can carry the mark.
  it('an agent does not archive a deprecated note that is marked for public use', async () => {
    const dir = by({ ...RAW_OUT, maturity: 'deprecated', public_use: 'source-linked-unreviewed' }); const r = await stage(dir, { maturity: 'archived' }); expect(r.status, JSON.stringify(r.body)).toBe(422); expect(JSON.stringify(r.body)).toMatch(MORE)
  })
  it('and archives one that is at home', async () => { const dir = by({ ...RAW_OUT, maturity: 'draft' }); const r = await stage(dir, { maturity: 'archived' }); expect(r.status, JSON.stringify(r.body)).toBe(200) })
})

describe('the answer that goes writes only what differs', () => {
  it('where it stands is not said again', async () => {
    const dir = by({ ...RAW_OUT, maturity: 'source-linked', lifecycle_state: 'raw-lead', reviewed_by: X }); expect((await stage(dir, { claim: OTHER })).status).toBe(200); expect((await view(dir)).ops[0]!.set).toEqual({ claim: OTHER, maturity: 'draft', reviewed_by: null })
  })
  it('nor a day that is not there', async () => { const dir = by({ ...RAW_OUT, maturity: 'draft', reviewed_by: X }); await stage(dir, { claim: OTHER }); expect((await view(dir)).ops[0]!.set).toEqual({ claim: OTHER, reviewed_by: null }) })
})

describe('whose words take the answer: every member that is not a person', () => {
  it.each(['bot', 'guild', 'desk'])('%s: staged, seen and written by what makes the commit', async who => {
    const dir = by(REVIEWED_OUT, who); expect((await stage(dir, { claim: OTHER })).status).toBe(200); expect((await view(dir)).ops[0]!.set).toMatchObject({ claim: OTHER, maturity: 'draft', reviewed_by: null, last_reviewed: null })
    await applyOps(dir, [{ op: 'update', record: RECORD, set: { claim: OTHER } }], { message: 'm', trailers: { actor: who, change: 'chg_x' } }); expect(entry(dir)).toMatchObject({ claim: OTHER, maturity: 'draft' }); expect(entry(dir)).not.toHaveProperty('last_reviewed')
  })
  it('and where the roster cannot be read, anybody’s', async () => {
    const dir = by(REVIEWED_OUT); writeFileSync(join(dir, 'data/members.yaml'), 'members: [ { id: bot\n  - broken: [\n'); git(dir, 'commit -qam broken'); await applyOps(dir, [{ op: 'update', record: RECORD, set: { claim: OTHER } }], { message: 'm', trailers: { actor: 'member-b', change: 'chg_x' } }); expect(entry(dir)).toMatchObject({ claim: OTHER, maturity: 'draft' })
  })
  it('a person’s take who and the day, and leave the rest', async () => { const dir = by(REVIEWED_OUT, 'member-b'); await applyOps(dir, [{ op: 'update', record: RECORD, set: { claim: OTHER } }], { message: 'm', trailers: { actor: 'member-b', change: 'chg_x' } }); const { reviewed_by: _w, last_reviewed: _d, ...rest } = REVIEWED_OUT as Record<string, unknown>; const e = entry(dir); expect(e).toMatchObject({ claim: OTHER, ...rest }); expect(e).not.toHaveProperty('reviewed_by'); expect(e).not.toHaveProperty('last_reviewed') })
})
