/** A review is of the words that were read (the orchestrator, 29 Nov 21:31 and 23:31): an edit in the Hub that changes the words of
 *  an agent's note a person reviewed takes who and when with it, unless the edit is itself a review, said in the same save. The
 *  same by both doors: the entry page's own writer and the tray. What a member that is no person may say, and what its words
 *  take, is agents-review.test.ts's. */
import { execSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { parse, stringify } from 'yaml'
import { afterEach, describe, expect, it } from 'vitest'
import { createApp } from '../../../server/app.ts'
import { mountProposals } from '../../../server/proposals/routes.ts'
import type { KnownActor } from '../../../server/actor.ts'
import { applyEdit, prepareEdit } from '../../../server/knowledge/write.ts'
import { takesReview, TAKES_REVIEW } from '../../../lib/workspace/review-kept.mjs'
import { FIXTURE_NOW, makeKmsInstance, type FixtureInstance } from './fixture.ts'

let instance: FixtureInstance | null = null
afterEach(() => { instance?.cleanup(); instance = null })
const CLAIMS = 'data/kb/claim-evidence.yaml', SLUG = 'seed-swap-notes', RECORD = `knowledge:claim-evidence/${SLUG}`
const WHO = { reviewed_by: 'member-b', last_reviewed: '2026-11-29' }
const PERSON: KnownActor = { id: 'member-b', name: 'Member B', kind: 'person' }
const MEMBERS = `schema_version: "2.0"
members:
  - { id: member-b, name: Member B, kind: person, handles: { git: ["member-b@example.test"] } }
  - { id: bot, name: Bot, kind: agent, handles: { git: ["bot@example.test"] } }
`
function world(o: Record<string, unknown> = {}, email = 'member-b@example.test'): string {
  instance = makeKmsInstance(); const dir = instance.dir; const p = join(dir, CLAIMS)
  const doc = parse(readFileSync(p, 'utf8')); Object.assign(doc.entries[SLUG], { maturity: 'reviewed', lifecycle_state: 'human-reviewed', public_use: 'internal-only', ...WHO, ...o }); writeFileSync(p, stringify(doc).replace(/last_reviewed: (\d{4}-\d{2}-\d{2})$/gm, 'last_reviewed: "$1"')) // a day as the Hub writes it
  writeFileSync(join(dir, 'data/members.yaml'), MEMBERS)
  const git = (c: string) => execSync(`git -C "${dir}" ${c}`, { stdio: 'pipe' })
  git('init -q -b main'); git(`config user.email ${email}`); git('config user.name Test'); git('add -A'); git('commit -qm fixture'); return dir
}
const entry = (dir: string): Record<string, unknown> => parse(readFileSync(join(dir, CLAIMS), 'utf8')).entries[SLUG]
const post = async (dir: string, path: string, body: unknown) => { const r = await createApp(dir).request(path, { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } }); return { status: r.status, body: await r.json().catch(() => null) as Record<string, unknown> | null } }
const tray = async (dir: string, set: Record<string, unknown>) => {
  const staged = await post(dir, '/api/changes/ops', { ops: [{ op: 'update', record: RECORD, set }] })
  return staged.status !== 200 ? staged : post(dir, '/api/changes/apply', {})
}
const page = async (dir: string, fields: Record<string, unknown>, actor: KnownActor = PERSON) => {
  const { base } = await prepareEdit(dir, 'claim-evidence', SLUG, { fields: fields as never }, { now: FIXTURE_NOW }, actor)
  return applyEdit(dir, 'claim-evidence', SLUG, { fields: fields as never, base }, actor)
}
const doors: [string, (dir: string, set: Record<string, unknown>) => Promise<unknown>][] = [['the tray', async (d, s) => { const r = await tray(d, s); expect(r.status, JSON.stringify(r.body)).toBe(200) }], ['the entry page', page]]

describe('the rule, alone', () => {
  const ai = { ai_assisted: true, maturity: 'reviewed', claim: 'a', ...WHO }
  it('the words of a reviewed agent’s note', () => {
    for (const set of [{ claim: 'b' }, { title: 'x' }, { evidence: 'new' }, { claim: null }, { source_lineage: 'https://example.org' }, { tags: ['a'] }, { claim: 'b', public_use: 'ok-with-caveat' }]) expect(takesReview(ai, set), JSON.stringify(set)).toBe(true)
    for (const maturity of ['field-informed', 'pattern-generating', 'deprecated', 'archived']) expect(takesReview({ ...ai, maturity }, { claim: 'b' }), maturity).toBe(true)
  })
  it('not what says where it stands, nor a value it already has, nor what no reader reads', () => {
    for (const set of [{ maturity: 'deprecated' }, { public_use: 'ok-with-caveat' }, { lifecycle_state: 'mature' }, { high_risk: true }, { review_needs: 'x' }, { notes: 'x' }, { id: 'x' }, { work_order: 'x' }, { claim: 'a' }, {}]) expect(takesReview(ai, set), JSON.stringify(set)).toBe(false)
  })
  it('not a note without the mark, nor one with no review to take', () => {
    for (const o of [{ ...ai, ai_assisted: false }, { ...ai, ai_assisted: undefined }, { ...ai, reviewed_by: undefined }, { ...ai, last_reviewed: undefined }, { ...ai, maturity: 'source-linked' }, { ...ai, maturity: 'raw' }]) expect(takesReview(o, { claim: 'b' }), JSON.stringify(o)).toBe(false)
  })
  it('unless the edit is itself a review: who AND the day, and a review’s maturity', () => {
    expect(takesReview(ai, { claim: 'b', ...WHO })).toBe(false); expect(takesReview(ai, { claim: 'b', maturity: 'field-informed', ...WHO })).toBe(false)
    for (const set of [{ reviewed_by: 'x' }, { last_reviewed: '2026-11-29' }, { ...WHO, last_reviewed: '2999-01-01' }, { ...WHO, reviewed_by: ' ' }, { ...WHO, maturity: 'draft' }]) expect(takesReview(ai, { claim: 'b', ...set }), JSON.stringify(set)).toBe(true)
  })
})

describe.each(doors)('by %s', (_n, edit) => {
  it('changed words take who and the day, the mark and the maturity stay, and it waits for a person again', async () => {
    const dir = world(); await edit(dir, { claim: 'Swaps raise variety, some years.' })
    const e = entry(dir); expect(e).toMatchObject({ claim: 'Swaps raise variety, some years.', ai_assisted: true, maturity: 'reviewed' })
    expect(e).not.toHaveProperty('reviewed_by'); expect(e).not.toHaveProperty('last_reviewed')
  })
  it('where it stands can change and the review stays', async () => { const dir = world(); await edit(dir, { audience: 'growers', review_needs: 'x' }).catch(() => {}); const d2 = world(); await edit(d2, { review_needs: 'look again' }); expect(entry(d2)).toMatchObject(WHO) })
  it('an edit that is itself a review keeps it, with the new name and day', async () => {
    const dir = world(); await edit(dir, { claim: 'Swaps raise variety, some years.', reviewed_by: 'steward-a', last_reviewed: '2026-11-28' })
    expect(entry(dir)).toMatchObject({ claim: 'Swaps raise variety, some years.', reviewed_by: 'steward-a', last_reviewed: '2026-11-28' })
  })
  it('the same person, who reviews the new words: their name is the same and it is still said', async () => {
    const dir = world({ last_reviewed: '2026-11-01' }); await edit(dir, { claim: 'Swaps raise variety, some years.', ...WHO })
    expect(entry(dir)).toMatchObject({ claim: 'Swaps raise variety, some years.', ...WHO })
  })
  it('the same person, the same day, read again and said again: it is a review of the new words', async () => {
    const dir = world(); await edit(dir, { claim: 'Swaps raise variety, some years.', ...WHO }); expect(entry(dir)).toMatchObject({ claim: 'Swaps raise variety, some years.', ...WHO })
  })
  it('who answered Traced can review it after: the name does not change, and it is still said', async () => {
    const dir = world({ maturity: 'source-linked', last_reviewed: undefined }); await edit(dir, { maturity: 'reviewed', ...WHO })
    expect(entry(dir)).toMatchObject({ maturity: 'reviewed', ...WHO })
  })
  it('a person’s own note, reviewed, is as it was', async () => {
    const dir = world({ ai_assisted: false }); await edit(dir, { claim: 'Swaps raise variety, some years.' }); expect(entry(dir)).toMatchObject(WHO)
  })
  it('and one whose review went can be edited again, and reviewed', async () => {
    const dir = world(); await edit(dir, { claim: 'One.' }); await edit(dir, { claim: 'Two.' }); expect(entry(dir)).toMatchObject({ claim: 'Two.' })
    await edit(dir, { ...WHO, maturity: 'reviewed' }); expect(entry(dir)).toMatchObject({ claim: 'Two.', ...WHO })
  })
})

describe('new words and a review of them, where another field of the change is in conflict', () => {
  it.each(['mine', 'theirs'])('Keep mine and Take theirs of that field (%s) keep the review of the new words, the same name and day', async keep => {
    const dir = world(); const git = (c: string) => execSync(`git -C "${dir}" ${c}`, { stdio: 'pipe' })
    expect((await post(dir, '/api/changes/ops', { ops: [{ op: 'update', record: RECORD, set: { claim: 'New words.', review_needs: 'mine', ...WHO } }] })).status).toBe(200)
    const p = join(dir, CLAIMS), doc = parse(readFileSync(p, 'utf8')); doc.entries[SLUG].review_needs = 'theirs'; writeFileSync(p, stringify(doc)); git('commit -qam outside')
    const r = await post(dir, '/api/changes/ops/0/rebase', { keep }); expect(r.status, JSON.stringify(r.body)).toBe(200); expect((await post(dir, '/api/changes/apply', {})).status).toBe(200)
    expect(entry(dir)).toMatchObject({ claim: 'New words.', ...WHO, review_needs: keep })
  })
})

describe('proposed', () => {
  const RULES = `schema_version: "2.0"
governance:
  model: consensus
  roles:
    maintainer: { members: [member-b] }
    member: { members: [member-b, bot] }
  rules:
    - { id: work, applies_to: [workspace], propose: member, decide: { by: maintainer, method: approve, count: 1 } }
  decisions: []
`
  const git = (dir: string, c: string) => execSync(`git -C "${dir}" ${c}`, { stdio: 'pipe' }).toString()
  const ask = (dir: string) => { writeFileSync(join(dir, 'data/governance.yaml'), RULES); git(dir, 'add -A'); git(dir, 'commit -qm rules') }
  const propose = async (dir: string, path: string, body: unknown) => { const app = createApp(dir, (a, ctx) => mountProposals(a, { repo: dir, withLock: ctx.withLock, startBranch: 'main', now: () => new Date(FIXTURE_NOW) })); const r = await app.request(path, { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } }); return { status: r.status, body: await r.json() as Record<string, unknown> } }
  it.each([['only the words', {}, false], ['the words and a review of them', WHO, true]])('a person proposes %s: the branch that would be decided on holds it so', async (_n, also, kept) => {
    const dir = world(); ask(dir); expect((await post(dir, '/api/changes/ops', { ops: [{ op: 'update', record: RECORD, set: { claim: 'New words.', ...also } }] })).status).toBe(200)
    const made = await propose(dir, '/api/proposals', { title: 'New words' }); expect(made.status, JSON.stringify(made.body)).toBe(201)
    const ref = git(dir, 'for-each-ref --format="%(refname:short)" refs/heads/proposal').trim(); const e = parse(git(dir, `show ${ref}:${CLAIMS}`)).entries[SLUG]
    expect(e).toMatchObject({ claim: 'New words.', ai_assisted: true, maturity: 'reviewed' }); expect('reviewed_by' in e).toBe(kept); expect('last_reviewed' in e).toBe(kept)
  })
})

describe('what is prepared is what would be saved', () => {
  it.each([['only the words', {}, false], ['the words and a review of them', WHO, true]])('%s', async (_n, also, kept) => { const dir = world(); const p = await prepareEdit(dir, 'claim-evidence', SLUG, { fields: { claim: 'New words.', ...also } as never }, { now: FIXTURE_NOW }, PERSON); const e = parse(p.text).entries[SLUG]; expect(e).toMatchObject({ claim: 'New words.', maturity: 'reviewed' }); expect('reviewed_by' in e).toBe(kept); expect('last_reviewed' in e).toBe(kept) })
})

describe('the words of it', () => {
  it('one sentence, said before saving', () => { expect(TAKES_REVIEW).toBe('A person reviewed this note as it was. Saving other words takes that review away, and the note waits for a person again.') })
})
