/** What a closed proposal's page draws. A ratified one: what its merge brought to the trunk (the commit ratify built from the
 *  approved ops), never what a branch of its name holds since. A fresh instance each time; git runs in temporary
 *  repositories only. */
import { execSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { parse, stringify } from 'yaml'
import { afterEach, describe, expect, it } from 'vitest'
import { createApp } from '../../server/app.ts'
import { mountProposals } from '../../server/proposals/routes.ts'
import { makeKmsInstance, type FixtureInstance } from './knowledge/fixture.ts'

let instance: FixtureInstance | null = null
afterEach(() => { instance?.cleanup(); instance = null })
const CLAIMS = 'data/kb/claim-evidence.yaml', SLUG = 'seed-swap-notes', RECORD = `knowledge:claim-evidence/${SLUG}`
const NOW = '2026-11-30T12:00:00Z'
const MEMBERS = `schema_version: "2.0"
members:
  - { id: member-b, name: Member B, kind: person, handles: { git: ["member-b@example.test"] } }
  - { id: steward-a, name: Steward A, kind: person, handles: { git: ["steward-a@example.test"] } }
  - { id: bot, name: Bot, kind: agent, handles: { git: ["bot@example.test"] } }
`
const PROJECTS = `schema_version: "2.0"
projects:
  - { id: garden, name: Garden, title: Garden, stage: idea }
  - { id: pond, name: Pond, title: Pond, stage: idea }
`
const RULES = `schema_version: "2.0"
governance:
  model: consensus
  roles:
    maintainer: { members: [steward-a] }
    member: { members: [member-b, steward-a, bot] }
  rules:
    - { id: work, applies_to: [workspace, publication, identity, records, governance], propose: member, decide: { by: maintainer, method: approve, count: 1 } }
  decisions: []
`
const git = (dir: string, c: string) => execSync(`git -C "${dir}" ${c}`, { stdio: 'pipe' }).toString()
const as = (dir: string, who: string) => git(dir, `config user.email ${who}@example.test`)
function world(): string {
  instance = makeKmsInstance(); const dir = instance.dir
  const p = join(dir, CLAIMS), doc = parse(readFileSync(p, 'utf8')); Object.assign(doc.entries[SLUG], { ai_assisted: true, maturity: 'raw', lifecycle_state: 'raw-lead', public_use: 'internal-only' }); writeFileSync(p, stringify(doc))
  writeFileSync(join(dir, 'data/members.yaml'), MEMBERS); writeFileSync(join(dir, 'data/projects.yaml'), PROJECTS); writeFileSync(join(dir, 'data/governance.yaml'), RULES)
  git(dir, 'init -q -b main'); git(dir, 'config user.name Test'); as(dir, 'member-b'); git(dir, 'add -A'); git(dir, 'commit -qm fixture'); return dir
}
const post = async (dir: string, path: string, body: unknown) => { const app = createApp(dir, (a, ctx) => { mountProposals(a, { repo: dir, withLock: ctx.withLock, startBranch: 'main', now: () => new Date(NOW) }) }); const r = await app.request(path, { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } }); return { status: r.status, body: await r.json().catch(() => null) as Record<string, unknown> | null } }
const yamlOf = (dir: string, f: string) => parse(readFileSync(join(dir, f), 'utf8'))
const entryOf = (dir: string, id: string): Record<string, unknown> => yamlOf(dir, 'data/proposals.yaml').proposals.find((q: { id: string }) => q.id === id)
const edit = (f: string, how: (doc: never) => void) => (dir: string) => { const p = join(dir, f), doc = parse(readFileSync(p, 'utf8')); how(doc as never); writeFileSync(p, stringify(doc)) }
const onProject = (set: object) => edit('data/projects.yaml', (d: { projects: object[] }) => { Object.assign(d.projects[0]!, set) })
type Over = Partial<Parameters<typeof mountProposals>[1]>
const hub = (dir: string, over: Over = {}) => { const app = createApp(dir, (a, ctx) => { mountProposals(a, { repo: dir, withLock: ctx.withLock, startBranch: 'main', now: () => new Date(NOW), ...over }) }); return async (id: string) => { const r = await app.request(`/api/proposals/${id}`); expect(r.status, await r.clone().text()).toBe(200); return await r.json() as { diff: string | null; note?: string; branchState: string } } }
const PROJECT = { op: 'update', record: 'projects:garden', set: { stage: 'develop' } }
/** A person's proposal, approved by the maintainer, then ratified: and what its merge brought (its second parent). */
async function ratified(op: object) {
  const dir = world(); const st = await post(dir, '/api/changes/ops', { ops: [op] }); expect(st.status, JSON.stringify(st.body)).toBe(200); const made = await post(dir, '/api/proposals', { title: 'Ratified' }); expect(made.status, JSON.stringify(made.body)).toBe(201)
  const id = String(made.body!.id ?? (made.body!.proposal as { id: string }).id); as(dir, 'steward-a'); const ok = await post(dir, `/api/proposals/${id}/events`, { kind: 'approve' }); expect(ok.status, JSON.stringify(ok.body)).toBe(200)
  const r = await post(dir, `/api/proposals/${id}/ratify`, {}); expect(r.status, JSON.stringify(r.body)).toBe(200); expect(entryOf(dir, id).state).toBe('ratified')
  return { dir, id, landed: git(dir, 'diff HEAD^2^ HEAD^2') }
}
/** The branch of that name, moved since by a hand to a commit on the trunk that says something else. */
function movedSince(dir: string, id: string, change: (dir: string) => void): void {
  git(dir, `checkout -q -B proposal/${id} main`); change(dir); git(dir, 'add -A'); git(dir, `commit -q -m "proposal ${id}: by hand, after"`); git(dir, 'checkout -q main')
}

describe('a ratified proposal’s page', () => {
  it('draws what its merge brought', async () => {
    const { dir, id, landed } = await ratified(PROJECT); expect(landed).toMatch(/^\+.*develop/m)
    expect((await hub(dir)(id)).diff).toBe(landed)
  })
  it('draws what its merge brought after a hand moved the branch of its name', async () => {
    const { dir, id, landed } = await ratified(PROJECT); movedSince(dir, id, onProject({ stage: 'done', title: 'Not approved' }))
    const v = await hub(dir)(id); expect(v.diff).toBe(landed); expect(v.diff).not.toMatch(/Not approved/)
  })
  it('draws what its merge brought where the branch of its name is gone', async () => {
    const { dir, id, landed } = await ratified(PROJECT); git(dir, `update-ref -d refs/heads/proposal/${id}`)
    expect((await hub(dir)(id)).diff).toBe(landed)
  })
  it('the same in a Hub that does not write', async () => {
    const { dir, id, landed } = await ratified(PROJECT); movedSince(dir, id, onProject({ stage: 'done', title: 'Not approved' }))
    expect((await hub(dir, { readOnly: true })(id)).diff).toBe(landed)
  })
})

/** A person's proposal, open, then withdrawn by its author: closed with nothing landed. */
async function withdrawn(op: object) {
  const dir = world(); const st = await post(dir, '/api/changes/ops', { ops: [op] }); expect(st.status, JSON.stringify(st.body)).toBe(200); const made = await post(dir, '/api/proposals', { title: 'Withdrawn' }); expect(made.status, JSON.stringify(made.body)).toBe(201)
  const id = String(made.body!.id ?? (made.body!.proposal as { id: string }).id); const w = await post(dir, `/api/proposals/${id}/events`, { kind: 'withdraw' }); expect(w.status, JSON.stringify(w.body)).toBeLessThan(300); expect(entryOf(dir, id).state).toBe('withdrawn')
  return { dir, id }
}

describe('a proposal closed with nothing landed', () => {
  it('draws its branch as kept, where the branch holds what it proposed', async () => {
    const { dir, id } = await withdrawn(PROJECT); const v = await hub(dir)(id); expect(v.diff).toMatch(/^\+.*develop/m); expect(v.note).toBeUndefined()
  })
  it('draws no diff, and says why, where a hand moved the branch since', async () => {
    const { dir, id } = await withdrawn(PROJECT); movedSince(dir, id, onProject({ stage: 'done', title: 'Not proposed' }))
    const v = await hub(dir)(id); expect(v.diff).toBeNull(); expect(v.note).toMatch(new RegExp(`proposal ${id} is withdrawn, and its branch proposal/${id} no longer holds what it proposed`))
  })
  it('the same in a Hub that does not write', async () => {
    const { dir, id } = await withdrawn(PROJECT); movedSince(dir, id, onProject({ stage: 'done', title: 'Not proposed' }))
    const v = await hub(dir, { readOnly: true })(id); expect(v.diff).toBeNull(); expect(v.note).toMatch(/no longer holds what it proposed/)
  })
})
