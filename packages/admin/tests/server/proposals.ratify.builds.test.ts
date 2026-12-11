/** What ratify lands is what was approved: it merges the commit its own build made from the proposal's ops in the ledger, and
 *  trusts nothing of a branch that was there. By the routes, and by the function where a moment between two of its lines is
 *  asked. A fresh instance each time; git runs in temporary repositories only. */
import { execSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { parse, stringify } from 'yaml'
import { afterEach, describe, expect, it } from 'vitest'
import { createApp } from '../../server/app.ts'
import { HOUSE_IDENT } from '../../lib/trailers.mjs'
import { mountProposals } from '../../server/proposals/routes.ts'
import { ratify, type RatifyDeps } from '../../server/proposals/ratify.ts'
import { buildBranch, revMark } from '../../server/proposals/branch.ts'
import { makeKmsInstance, type FixtureInstance } from './knowledge/fixture.ts'

let instance: FixtureInstance | null = null
afterEach(() => { instance?.cleanup(); instance = null })
const CLAIMS = 'data/kb/claim-evidence.yaml', SLUG = 'seed-swap-notes', RECORD = `knowledge:claim-evidence/${SLUG}`
const NOW = '2026-11-30T12:00:00Z', STEWARD = { id: 'steward-a', name: 'Steward A', kind: 'person' } as const
const MEMBERS = `schema_version: "2.0"
members:
  - { id: member-b, name: Member B, kind: person, handles: { git: ["member-b@example.test"] } }
  - { id: steward-a, name: Steward A, kind: person, handles: { git: ["steward-a@example.test"] } }
  - { id: bot, name: Bot, kind: agent, handles: { git: ["bot@example.test"] } }
`
const PROJECTS = `schema_version: "2.0"
projects:
  - { id: garden, name: Garden, title: Garden, stage: idea }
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
const NOTE = { op: 'update', record: RECORD, set: { audience: 'growers' } }, PROJECT = { op: 'update', record: 'projects:garden', set: { stage: 'develop' } }
const yamlOf = (dir: string, f: string) => parse(readFileSync(join(dir, f), 'utf8'))
const note = (dir: string): Record<string, unknown> => yamlOf(dir, CLAIMS).entries[SLUG]
const project = (dir: string): Record<string, unknown> => yamlOf(dir, 'data/projects.yaml').projects[0]
const entryOf = (dir: string, id: string): Record<string, unknown> => yamlOf(dir, 'data/proposals.yaml').proposals.find((q: { id: string }) => q.id === id)
/** A person's proposal, approved. */
async function approved(op: object) {
  const dir = world(); const st = await post(dir, '/api/changes/ops', { ops: [op] }); expect(st.status, JSON.stringify(st.body)).toBe(200); const made = await post(dir, '/api/proposals', { title: 'Approved' }); expect(made.status, JSON.stringify(made.body)).toBe(201)
  const id = String(made.body!.id ?? (made.body!.proposal as { id: string }).id); as(dir, 'steward-a'); const ok = await post(dir, `/api/proposals/${id}/events`, { kind: 'approve' }); expect(ok.status, JSON.stringify(ok.body)).toBe(200); return { dir, id }
}
/** The proposal's branch, made by hand on the trunk's tip, in the words a build uses. */
function byHand(dir: string, id: string, change: (dir: string) => void, o: { message?: string; author?: string } = {}): string {
  const e = entryOf(dir, id); git(dir, `checkout -q -B proposal/${id} main`); change(dir); git(dir, 'add -A')
  git(dir, `${o.author ? `-c user.name="${o.author.split(' <')[0]}" -c user.email="${o.author.split('<')[1]!.slice(0, -1)}" ` : ''}commit -q --allow-empty -m "${o.message ?? `proposal ${id}: by hand`}" -m "${revMark(String(e.rev))}" -m "Org-Actor: member-b"`)
  const tip = git(dir, 'rev-parse HEAD').trim(); git(dir, 'checkout -q main'); return tip
}
const edit = (f: string, how: (doc: never) => void) => (dir: string) => { const p = join(dir, f), doc = parse(readFileSync(p, 'utf8')); how(doc as never); writeFileSync(p, stringify(doc)) }
const onNote = (set: object) => edit(CLAIMS, (d: { entries: Record<string, object> }) => { Object.assign(d.entries[SLUG]!, set) })
const onProject = (set: object) => edit('data/projects.yaml', (d: { projects: object[] }) => { Object.assign(d.projects[0]!, set) })
const decide = (dir: string, id: string) => post(dir, `/api/proposals/${id}/ratify`, {})
/** What the merge brought: its second parent. */
const brought = (dir: string) => git(dir, 'rev-parse HEAD^2').trim()

describe('a branch made by hand on the trunk’s tip is not what lands', () => {
  it.each([['other words than were approved', { claim: 'Other words.', audience: 'growers' }], ['a review on an agent’s note', { audience: 'growers', maturity: 'reviewed', lifecycle_state: 'human-reviewed', reviewed_by: 'member-b', last_reviewed: '2026-11-29' }], ['nothing of what was approved', { audience: 'nobody' }], ['a wider public use', { audience: 'growers', public_use: 'reviewed-for-explanation' }]])('of a note: %s', async (_n, set) => {
    const { dir, id } = await approved(NOTE); const was = note(dir); byHand(dir, id, onNote(set)); const r = await decide(dir, id); expect(r.status, JSON.stringify(r.body)).toBe(200); expect(note(dir)).toEqual({ ...was, audience: 'growers' })
  })
  it.each([['another value', { stage: 'done' }], ['another field', { stage: 'develop', lead: 'member-b' }], ['another name', { stage: 'develop', title: 'Not the garden' }]])('of a record that is no note: %s', async (_n, set) => {
    const { dir, id } = await approved(PROJECT); const was = project(dir); byHand(dir, id, onProject(set)); const r = await decide(dir, id); expect(r.status, JSON.stringify(r.body)).toBe(200); expect(project(dir)).toEqual({ ...was, stage: 'develop' })
  })
  it('another entry of the same file', async () => {
    const { dir, id } = await approved(NOTE); const other = Object.keys(yamlOf(dir, CLAIMS).entries).find(k => k !== SLUG); const was = yamlOf(dir, CLAIMS); byHand(dir, id, edit(CLAIMS, (d: { entries: Record<string, object> }) => { Object.assign(d.entries[SLUG]!, { audience: 'growers' }); if (other) Object.assign(d.entries[other]!, { claim: 'Not proposed.' }); else Object.assign(d.entries, { 'not-proposed': { title: 'Not proposed' } }) }))
    expect((await decide(dir, id)).status).toBe(200); was.entries[SLUG].audience = 'growers'; expect(yamlOf(dir, CLAIMS)).toEqual(was)
  })
  it('the rules of the group', async () => {
    const { dir, id } = await approved(PROJECT); byHand(dir, id, d => { onProject({ stage: 'develop' })(d); edit('data/governance.yaml', (g: { governance: { roles: { maintainer: { members: string[] } } } }) => { g.governance.roles.maintainer.members.push('bot') })(d) })
    const r = await decide(dir, id); expect(r.status, JSON.stringify(r.body)).toBe(200); expect(yamlOf(dir, 'data/governance.yaml').governance.roles.maintainer.members).toEqual(['steward-a']); expect(yamlOf(dir, 'data/governance.yaml').governance.decisions).toHaveLength(1)
  })
  it('the ledger: another title', async () => {
    const { dir, id } = await approved(PROJECT); byHand(dir, id, d => { onProject({ stage: 'develop' })(d); const p = join(d, 'data/proposals.yaml'), was = readFileSync(p, 'utf8'); expect(was).toMatch(/title: "?Approved/); writeFileSync(p, was.replace(/title: "?Approved"?/, 'title: Another title')) })
    const r = await decide(dir, id); expect(r.status, JSON.stringify(r.body)).toBe(200); expect(entryOf(dir, id)).toMatchObject({ title: 'Approved', state: 'ratified' }); expect(readFileSync(join(dir, 'data/governance.yaml'), 'utf8')).not.toMatch(/Another title/)
  })
  it('the ledger: an approval nobody gave', async () => {
    const { dir, id } = await approved(PROJECT); byHand(dir, id, d => { onProject({ stage: 'develop' })(d); const p = join(d, 'data/proposals.yaml'), was = readFileSync(p, 'utf8'); const by = was.replace(/by: "?steward-a"?/, 'by: bot'); expect(by).not.toBe(was); writeFileSync(p, by) })
    const r = await decide(dir, id); expect(r.status, JSON.stringify(r.body)).toBe(200); expect((entryOf(dir, id).events as { by: string }[]).map(e => e.by)).not.toContain('bot')
  })
  it('the same tree, in another’s commit: what is merged is the commit the build made', async () => {
    const { dir, id } = await approved(PROJECT); const built = git(dir, `rev-parse refs/heads/proposal/${id}^{tree}`).trim(); git(dir, `checkout -q -B from-build refs/heads/proposal/${id}`); git(dir, 'checkout -q main'); void built
    const hand = byHand(dir, id, d => { const src = git(d, 'show from-build:data/projects.yaml'); writeFileSync(join(d, 'data/projects.yaml'), src) }, { message: 'proposal: not the build’s words' }); git(dir, 'branch -q -D from-build')
    const r = await decide(dir, id); expect(r.status, JSON.stringify(r.body)).toBe(200); expect(brought(dir)).not.toBe(hand); expect(git(dir, 'log -1 --format=%B HEAD^2')).not.toMatch(/not the build/); expect(project(dir).stage).toBe('develop')
  })
  it('a second parent: no history comes in that nobody proposed', async () => {
    const { dir, id } = await approved(PROJECT); const tip = byHand(dir, id, onProject({ stage: 'develop' })); git(dir, 'checkout -q --orphan elsewhere'); git(dir, 'commit -q --allow-empty -m "history from elsewhere"'); const other = git(dir, 'rev-parse HEAD').trim(); git(dir, 'checkout -q main')
    const merged = git(dir, `commit-tree ${tip}^{tree} -p main -p ${other} -m "proposal ${id}" -m "${revMark(String(entryOf(dir, id).rev))}"`).trim(); git(dir, `update-ref refs/heads/proposal/${id} ${merged}`)
    const r = await decide(dir, id); expect(r.status, JSON.stringify(r.body)).toBe(200); expect(git(dir, 'log --format=%s HEAD')).not.toMatch(/history from elsewhere/); expect(project(dir).stage).toBe('develop')
  })
})

describe('by the function, where a moment between two of its lines is asked', () => {
  const run = (dir: string, id: string, deps: RatifyDeps = {}) => ratify(dir, STEWARD as never, id, { now: () => new Date(NOW), startBranch: 'main', ...deps })
  it('the ref moved after the build: what is merged is what was built', async () => {
    const { dir, id } = await approved(PROJECT); let moved = ''
    await run(dir, id, { build: async (r, p, f) => { const b = await buildBranch(r, p, f); moved = byHand(dir, id, onProject({ stage: 'done' })); return b } }); expect(project(dir).stage).toBe('develop'); expect(brought(dir)).not.toBe(moved)
  })
  it('hosted: a branch in the Hub’s own name is not taken for the Hub’s', async () => {
    const { dir, id } = await approved(PROJECT); const hand = byHand(dir, id, onProject({ stage: 'done' }), { author: `${HOUSE_IDENT.name} <${HOUSE_IDENT.email}>` }); git(dir, `config user.email ${HOUSE_IDENT.email}`)
    await run(dir, id, { hosted: true }); expect(project(dir).stage).toBe('develop'); expect(brought(dir)).not.toBe(hand)
    expect(git(dir, 'log -1 --format=%an,%cn HEAD^2').trim()).toBe(`${HOUSE_IDENT.name},${HOUSE_IDENT.name}`) // the Hub's commit, whoever ratifies
  })
  it('a build that is refused leaves the branch and the trunk as they were', async () => {
    const { dir, id } = await approved(PROJECT); onProject({ stage: 'done' })(dir); git(dir, 'commit -qam outside'); const tip = byHand(dir, id, onProject({ title: 'By hand' })); const head = git(dir, 'rev-parse main').trim()
    await expect(run(dir, id)).rejects.toMatchObject({ status: 409 }); expect(git(dir, `rev-parse refs/heads/proposal/${id}`).trim()).toBe(tip); expect(git(dir, 'rev-parse main').trim()).toBe(head); expect(git(dir, 'status --porcelain')).toBe('')
  })
  it('a build that answers no commit is refused', async () => {
    const { dir, id } = await approved(PROJECT); const head = git(dir, 'rev-parse main').trim(); await expect(run(dir, id, { build: async () => { throw new Error('no build') } })).rejects.toMatchObject({ status: 409 }); expect(git(dir, 'rev-parse main').trim()).toBe(head)
  })
})

describe('and what was right before is as it was', () => {
  it.each([['a note', NOTE], ['a record that is no note', PROJECT]])('%s, with the branch the Hub built: it lands, once, and the branch is the commit that was merged', async (_n, op) => {
    const { dir, id } = await approved(op); const r = await decide(dir, id); expect(r.status, JSON.stringify(r.body)).toBe(200); expect(entryOf(dir, id).state).toBe('ratified'); expect(git(dir, `rev-parse refs/heads/proposal/${id}`).trim()).toBe(brought(dir)); expect(git(dir, 'rev-parse HEAD^1^1').trim().length).toBe(40); expect(git(dir, 'status --porcelain')).toBe('')
    expect((await decide(dir, id)).status).toBeGreaterThanOrEqual(400)
  })
  it('with no branch at all', async () => { const { dir, id } = await approved(PROJECT); git(dir, `update-ref -d refs/heads/proposal/${id}`); expect((await decide(dir, id)).status).toBe(200); expect(project(dir).stage).toBe('develop') })
  it('with a branch on an older tip', async () => { const { dir, id } = await approved(PROJECT); onNote({ limits: 'x' })(dir); git(dir, 'commit -qam outside'); const r = await decide(dir, id); expect(r.status, JSON.stringify(r.body)).toBe(200); expect(project(dir).stage).toBe('develop'); expect(note(dir).limits).toBe('x') })
})
