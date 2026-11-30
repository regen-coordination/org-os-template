/** Putting a note forward (the window, W2): what it would do and where it stands, read through the knowledge routes.
 *  Every test builds a fresh temporary instance — the kms fixture made its own git repository, with placeholder members
 *  and a rule that a publication needs the maintainer's approval. Proposals are made through the house's own routes. */
import { execSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import type { Hono } from 'hono'
import { createApp } from '../../../server/app.ts'
import { mountProposals } from '../../../server/proposals/routes.ts'
import { PUT_FORWARD_AI } from '../../../lib/workspace/put-forward.mjs'
import { readLedger, updateEntry } from '../../../server/proposals/ledger.ts'
import { mountKnowledge } from '../../../server/knowledge/routes.ts'
import { putForwardOf } from '../../../server/knowledge/put-forward.ts'
import { shelfViewOf } from '../../../server/knowledge/across.ts'
import { PUT_FORWARD_SET } from '../../../lib/workspace/put-forward.mjs'
import { FIXTURE_NOW, makeKmsInstance, type FixtureInstance } from './fixture.ts'

let instance: FixtureInstance | null = null
afterEach(() => { instance?.cleanup(); instance = null })

const MEMBERS = `schema_version: "2.0"
members:
  - { id: steward-a, name: Steward A, kind: person, handles: { git: ["steward-a@example.test"] } }
  - { id: member-b, name: Member B, kind: person, handles: { git: ["member-b@example.test"] } }
`
const PUBLISHING = `schema_version: "2.0"
governance:
  model: consensus
  roles:
    maintainer: { members: [steward-a] }
    member: { all: true }
  rules:
    - { id: publishing, applies_to: [publication], propose: member, decide: { by: maintainer, method: approve, count: 1 } }
  decisions: []
`
const git = (dir: string, cmd: string) => execSync(`git -C "${dir}" ${cmd}`, { stdio: 'pipe' }).toString()
const json = (method: string, body?: unknown) => ({ method, ...(body !== undefined ? { body: JSON.stringify(body) } : {}), headers: { 'content-type': 'application/json' } })
async function call(app: Hono, path: string, init?: RequestInit): Promise<{ status: number; body: any }> { // eslint-disable-line @typescript-eslint/no-explicit-any
  const res = await app.request(path, init)
  const text = await res.text()
  return { status: res.status, body: text === '' ? null : JSON.parse(text) }
}

/** The fixture as a git repository, the member as git's identity; staff-handbook (internal) gets a subject. */
function world(who = 'member-b'): string {
  instance = makeKmsInstance()
  const dir = instance.dir
  const file = join(dir, 'data/kb/encyclopedia-entry.yaml')
  writeFileSync(file, readFileSync(file, 'utf8').replace('  staff-handbook:\n', '  staff-handbook:\n    domain: funding-public-goods\n'))
  writeFileSync(join(dir, 'federation.yaml'), 'identity:\n  name: "Example DAO"\n')
  git(dir, 'init -q -b main')
  git(dir, `config user.email ${who}@example.test`)
  git(dir, 'config user.name Test')
  writeFileSync(join(dir, 'data/members.yaml'), MEMBERS)
  writeFileSync(join(dir, 'data/governance.yaml'), PUBLISHING)
  git(dir, 'add -A')
  git(dir, 'commit -qm "fixture: the canon, the members and the rules"')
  return dir
}
const appOf = (dir: string) => createApp(dir, (a, ctx) => {
  mountProposals(a, { repo: dir, withLock: ctx.withLock, startBranch: 'main', now: () => new Date(FIXTURE_NOW) })
  mountKnowledge(a, { repo: dir, now: () => FIXTURE_NOW })
})
const VIEW = '/api/knowledge/entry/encyclopedia-entry/staff-handbook/put-forward'
const RECORD = 'knowledge:encyclopedia-entry/staff-handbook'

describe('what putting forward would do', () => {
  it('an internal note: offered, the exact change, who decides, under whose name, on which shelf', async () => {
    const dir = world()
    const got = await call(appOf(dir), VIEW)
    expect(got.status).toBe(200)
    expect(got.body).toMatchObject({
      record: RECORD, title: 'Staff handbook', lane: 'internal', offered: true, unavailable: null,
      standing: { state: 'none', proposal: null },
      change: [
        { field: 'public_use', before: 'internal-only', after: 'reviewed-for-explanation' },
        { field: 'maturity', before: 'reviewed', after: 'reviewed' },
      ],
      decides: { direct: false, proposable: true },
      name: 'Example DAO', account: 'did:plc:exampledao', shelf: 'funding-public-goods',
    })
    expect(got.body.decides.sentence).toMatch(/publishing/)
    expect(got.body.goes.dropped).toBe(0)
  })

  it('a kind the library does not publish: unavailable, in words', async () => {
    const dir = world()
    writeFileSync(join(dir, 'kms.yaml'), readFileSync(join(dir, 'kms.yaml'), 'utf8').replace('  types_opt_in: [source-system]', '  types_opt_in: [source-system]\n  types_opt_out: [encyclopedia-entry]'))
    const got = await putForwardOf(dir, 'encyclopedia-entry', 'staff-handbook', { unknown: '' }, { now: FIXTURE_NOW })
    expect(got.unavailable).toBe('Your library does not publish Encyclopedia entry entries.')
  })

  it('a published note, and a peer’s copy, are not offered', async () => {
    const dir = world()
    expect((await putForwardOf(dir, 'encyclopedia-entry', 'living-mulch', { unknown: '' }, { now: FIXTURE_NOW })).offered).toBe(false)
    expect((await putForwardOf(dir, 'resource', 'seed-saving', { unknown: '' }, { now: FIXTURE_NOW })).offered).toBe(false)
  })

  it('reading it writes nothing', async () => {
    const dir = world()
    const before = instance!.snapshot()
    await call(appOf(dir), VIEW)
    expect(instance!.snapshot()).toEqual(before)
  })
})

describe('where it stands', () => {
  it('put forward through the house’s own proposal: awaiting, with its id; withdrawn: offered again; the shelf says the same', async () => {
    const dir = world()
    const app = appOf(dir)
    expect((await call(app, '/api/changes/ops', json('POST', { ops: [{ op: 'update', record: RECORD, set: { ...PUT_FORWARD_SET } }] }))).status).toBe(200)
    const proposed = await call(app, '/api/proposals', json('POST', { title: 'Put forward: Staff handbook' }))
    expect(proposed.status, JSON.stringify(proposed.body)).toBe(201)
    const id = String(proposed.body.id)
    expect(readLedger(dir).entries.find(p => String(p.id) === id)!.classes).toContain('publication')

    const waiting = await call(app, VIEW)
    expect(waiting.body).toMatchObject({ offered: false, standing: { state: 'awaiting', proposal: { id, author: 'member-b' } } })
    const shelf = await shelfViewOf({ repo: dir, indexPath: null, now: () => new Date(FIXTURE_NOW) }, 'funding-public-goods')
    expect(shelf.yours.find(n => n.slug === 'staff-handbook')!.standing).toMatchObject({ state: 'awaiting', proposal: { id } })

    await updateEntry(dir, id, { fields: { state: 'withdrawn', closed: { at: '2026-10-29T13:00:00Z', by: 'member-b', decision: null } },
      event: { kind: 'withdraw' } }, { actor: 'member-b', rule: 'publishing' }, { now: () => new Date(FIXTURE_NOW), startBranch: 'main' })
    const after = await call(app, VIEW)
    expect(after.body).toMatchObject({ offered: true, standing: { state: 'withdrawn' } })
  })
})

describe('a note a person has to review first', () => {
  const DRAFT = 'knowledge:claim-evidence/seed-swap-notes' // the fixture's agent draft: raw, ai_assisted
  const CLAIMS = 'data/kb/claim-evidence.yaml'
  const edit = (dir: string, from: string, to: string, file = CLAIMS) => {
    const was = readFileSync(join(dir, file), 'utf8')
    expect(was).toContain(from)
    writeFileSync(join(dir, file), was.replace(from, to))
    git(dir, `commit -qam "fixture: ${file}"`)
  }
  const of = (dir: string) => putForwardOf(dir, 'claim-evidence', 'seed-swap-notes', { unknown: '' }, { now: FIXTURE_NOW })
  const put = [{ op: 'update', record: DRAFT, set: { ...PUT_FORWARD_SET } }]

  it('an agent’s draft is not offered, and says why; once a person answers for it, it is', async () => {
    const dir = world()
    expect(await of(dir)).toMatchObject({ offered: false, reviewFirst: 'Review it first: an agent drafted this note and no person has reviewed it.' })
    edit(dir, 'ai_assisted: true', 'ai_assisted: false')
    expect(await of(dir)).toMatchObject({ offered: true, reviewFirst: null })
  })

  it('even when its file already says reviewed', async () => {
    const dir = world()
    edit(dir, 'maturity: raw', 'maturity: reviewed')
    expect(await of(dir)).toMatchObject({ offered: false, reviewFirst: 'Review it first: an agent drafted this note and no person has reviewed it.' })
  })

  it('a raw lead is not offered: kms refuses to call one reviewed', async () => {
    const dir = world()
    edit(dir, 'ai_assisted: true', 'lifecycle_state: raw-lead')
    expect(await of(dir)).toMatchObject({ offered: false, reviewFirst: 'Review it first: this note is still a raw lead.' })
  })

  it('a note that was never to be offered says nothing of review', async () => {
    const dir = world()
    expect(await putForwardOf(dir, 'encyclopedia-entry', 'living-mulch', { unknown: '' }, { now: FIXTURE_NOW })).toMatchObject({ offered: false, reviewFirst: null })
  })

  it('the shelf’s own notes carry it', async () => {
    const dir = world()
    edit(dir, '  seed-swap-notes:\n', '  seed-swap-notes:\n    domain: funding-public-goods\n')
    const shelf = await shelfViewOf({ repo: dir, indexPath: null, now: () => new Date(FIXTURE_NOW) }, 'funding-public-goods')
    expect(Object.fromEntries(shelf.yours.map(n => [n.slug, n.reviewFirst]))).toEqual({ 'seed-swap-notes': true, 'staff-handbook': false })
  })

  it('the tray refuses it from anywhere (an old page, the API), and stages nothing; with a person answering for it, it stages', async () => {
    const dir = world()
    const app = appOf(dir)
    const before = instance!.snapshot()[CLAIMS]
    const got = await call(app, '/api/changes/ops', json('POST', { ops: put }))
    expect(got.status).toBeGreaterThanOrEqual(400)
    expect(JSON.stringify(got.body)).toContain(PUT_FORWARD_AI)
    expect((await call(app, '/api/changes')).body.ops).toEqual([])
    expect(instance!.snapshot()[CLAIMS]).toBe(before)
    const ok = await call(app, '/api/changes/ops', json('POST', { ops: [{ ...put[0], set: { ...PUT_FORWARD_SET, ai_assisted: false } }] }))
    expect(ok.status, JSON.stringify(ok.body)).toBe(200)
  })

  it('the tray refuses a raw lead called reviewed-for-explanation, as the page does; once it is no lead, it stages', async () => {
    const dir = world()
    edit(dir, 'ai_assisted: true', 'lifecycle_state: raw-lead')
    const app = appOf(dir)
    const before = instance!.snapshot()[CLAIMS]
    const got = await call(app, '/api/changes/ops', json('POST', { ops: put }))
    expect(got.status).toBe(422)
    expect(JSON.stringify(got.body)).toMatch(/still a raw lead/)
    expect((await call(app, '/api/changes')).body.ops).toEqual([])
    expect(instance!.snapshot()[CLAIMS]).toBe(before)
    const ok = await call(app, '/api/changes/ops', json('POST', { ops: [{ ...put[0], set: { ...PUT_FORWARD_SET, lifecycle_state: 'human-reviewed' } }] }))
    expect(ok.status, JSON.stringify(ok.body)).toBe(200)
  })

  it('a proposal opened while a person answered for it is not applied once an agent has redrafted it', async () => {
    const dir = world()
    edit(dir, 'ai_assisted: true', 'ai_assisted: false')
    let at = Math.floor(Date.now() / 1000) * 1000 - 600_000
    const app = createApp(dir, (a, ctx) => {
      mountProposals(a, { repo: dir, withLock: ctx.withLock, startBranch: 'main', now: () => new Date(at) })
      mountKnowledge(a, { repo: dir, now: () => new Date(at).toISOString() })
    })
    expect((await call(app, '/api/changes/ops', json('POST', { ops: put }))).status).toBe(200)
    const proposed = await call(app, '/api/proposals', json('POST', { title: 'Put forward: Seed swap notes' }))
    expect(proposed.status, JSON.stringify(proposed.body)).toBe(201)
    const id = String(proposed.body.id)
    edit(dir, 'ai_assisted: false', 'ai_assisted: true')
    const redrafted = instance!.snapshot()[CLAIMS]
    at += 60_000
    git(dir, 'config user.email steward-a@example.test')
    // The house's own stale check: the entry moved under the proposal, so it can be neither approved nor ratified.
    expect((await call(app, `/api/proposals/${id}/events`, json('POST', { kind: 'approve' }))).status).toBe(409)
    at += 60_000
    expect((await call(app, `/api/proposals/${id}/ratify`, json('POST', {}))).status).toBeGreaterThanOrEqual(400)
    expect(instance!.snapshot()[CLAIMS]).toBe(redrafted)
  })
})
