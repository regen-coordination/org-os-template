/** What an open proposal's page draws is what is proposed: the commit a build of this process made from the ops in the ledger,
 *  and nothing of a branch that was there. A fresh instance each time; git runs in temporary repositories only. */
import { execSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { parse, stringify } from 'yaml'
import { afterEach, describe, expect, it } from 'vitest'
import { createApp } from '../../server/app.ts'
import { mountProposals } from '../../server/proposals/routes.ts'
import { READ_ONLY_NO_DIFF } from '../../server/proposals/view.ts'
import { buildBranch, revMark } from '../../server/proposals/branch.ts'
import { makeKmsInstance, type FixtureInstance } from './knowledge/fixture.ts'
import { untilBuilt } from './page-built.ts'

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
const NOTE = { op: 'update', record: RECORD, set: { audience: 'growers' } }, PROJECT = { op: 'update', record: 'projects:garden', set: { stage: 'develop' } }
const yamlOf = (dir: string, f: string) => parse(readFileSync(join(dir, f), 'utf8'))
const entryOf = (dir: string, id: string): Record<string, unknown> => yamlOf(dir, 'data/proposals.yaml').proposals.find((q: { id: string }) => q.id === id)
/** A person's proposal, open. */
async function open(op: object) {
  const dir = world(); const st = await post(dir, '/api/changes/ops', { ops: [op] }); expect(st.status, JSON.stringify(st.body)).toBe(200); const made = await post(dir, '/api/proposals', { title: 'Open' }); expect(made.status, JSON.stringify(made.body)).toBe(201)
  return { dir, id: String(made.body!.id ?? (made.body!.proposal as { id: string }).id) }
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
/** One Hub: what it knows of a proposal's build lives as long as it does. */
type Over = Partial<Parameters<typeof mountProposals>[1]>
const hub = (dir: string, over: Over = {}) => { const app = createApp(dir, (a, ctx) => { mountProposals(a, { repo: dir, withLock: ctx.withLock, startBranch: 'main', now: () => new Date(NOW), ...over }) }); return async (id: string) => { const r = await untilBuilt(() => app.request(`/api/proposals/${id}`)); expect(r.status).toBe(200); return await r.json() as { diff: string | null; note?: string; branchState: string } } }
const tipOf = (dir: string, id: string) => git(dir, `rev-parse refs/heads/proposal/${id}`).trim()
/** Builds, counted. */
const counted = () => { const calls: string[] = []; return { calls, build: async (r: string, p: Parameters<typeof buildBranch>[1], f: string) => { calls.push(f); return buildBranch(r, p, f) } } }

describe('a branch made by hand is not what the page draws', () => {
  it.each([['other words', NOTE, { claim: 'Other words.', audience: 'growers' }, 'growers', 'Other words'], ['another value', NOTE, { audience: 'bakers' }, 'growers', 'bakers'], ['a review', NOTE, { audience: 'growers', maturity: 'reviewed' }, 'growers', 'reviewed']])('of a note: %s', async (_n, op, set, shown, not) => {
    const { dir, id } = await open(op); byHand(dir, id, onNote(set)); const v = await hub(dir)(id); expect(v.diff).toMatch(new RegExp(`^\\+.*${shown}`, 'm')); expect(v.diff).not.toMatch(new RegExp(`^\\+.*${not}`, 'm'))
  })
  it('of a record that is no note', async () => { const { dir, id } = await open(PROJECT); byHand(dir, id, onProject({ stage: 'done' })); const v = await hub(dir)(id); expect(v.diff).toContain('develop'); expect(v.diff).not.toMatch(/^\+.*done/m) })
  it('where the hand’s branch proposes LESS than the ops', async () => { const { dir, id } = await open({ op: 'update', record: 'projects:garden', set: { stage: 'develop', title: 'Renamed' } }); byHand(dir, id, onProject({ stage: 'develop' })); expect((await hub(dir)(id)).diff).toContain('Renamed') })
  it('another file', async () => { const { dir, id } = await open(PROJECT); byHand(dir, id, d => { onProject({ stage: 'develop' })(d); writeFileSync(join(d, 'other.txt'), 'not proposed\n') }); expect((await hub(dir)(id)).diff).not.toContain('other.txt') })
  it('on a commit that is not the trunk’s', async () => {
    const { dir, id } = await open(PROJECT); git(dir, 'checkout -q -B aside main'); onProject({ stage: 'done', title: 'Aside' })(dir); git(dir, 'commit -qam aside'); const rev = String(entryOf(dir, id).rev); onProject({ stage: 'develop' })(dir); git(dir, `commit -qam "proposal ${id}" -m "${revMark(rev)}"`); git(dir, `branch -f proposal/${id} aside`); git(dir, 'checkout -q main')
    const v = await hub(dir)(id); expect(v.diff).not.toContain('Aside'); expect(v.diff).toMatch(/^-.*idea/m); expect(v.diff).toMatch(/^\+.*develop/m)
  })
  it('put there after the page was drawn', async () => { const { dir, id } = await open(PROJECT); const page = hub(dir); const was = await page(id); byHand(dir, id, onProject({ stage: 'done' })); expect((await page(id)).diff).toBe(was.diff) })
  it('put there between the build and the drawing', async () => { const { dir, id } = await open(PROJECT); git(dir, `update-ref -d refs/heads/proposal/${id}`); const page = hub(dir, { build: async (r, p, f) => { const b = await buildBranch(r, p, f); byHand(dir, id, onProject({ stage: 'done' })); return b } }); const v = await page(id); expect(v.diff).toContain('develop'); expect(v.diff).not.toMatch(/^\+.*done/m) })
  it('an older commit of the trunk under it, where the ops do not apply: drawn on the trunk’s tip', async () => {
    const dir = world(); const first = git(dir, 'rev-parse HEAD').trim(); onProject({ stage: 'plan' })(dir); git(dir, 'commit -qam later'); expect((await post(dir, '/api/changes/ops', { ops: [PROJECT] })).status).toBe(200); const id = String((await post(dir, '/api/proposals', { title: 'Open' })).body!.id)
    const rev = String(entryOf(dir, id).rev); git(dir, `checkout -q -B proposal/${id} ${first}`); onProject({ stage: 'done' })(dir); git(dir, `commit -qam "by hand" -m "${revMark(rev)}"`); git(dir, 'checkout -q main')
    const v = await hub(dir)(id); expect(v.diff).toMatch(/^-.*plan/m); expect(v.diff).toMatch(/^\+.*develop/m)
  })
  it('the same tree, joined to what the trunk did since: only what is proposed is drawn', async () => {
    const { dir, id } = await open(PROJECT); const was = git(dir, `diff main...proposal/${id}`), tip = tipOf(dir, id), from = git(dir, `rev-parse ${tip}^`).trim(); onNote({ limits: 'x' })(dir); git(dir, 'commit -qam since')
    git(dir, `update-ref refs/heads/proposal/${id} ${git(dir, `commit-tree ${tip}^{tree} -p ${from} -p main -m "proposal ${id}" -m "${revMark(String(entryOf(dir, id).rev))}"`).trim()}`); expect((await hub(dir)(id)).diff).toBe(was)
  })
  it('two visits at once: built once', async () => { const { dir, id } = await open(PROJECT); const b = counted(), page = hub(dir, { build: b.build }); const [x, y] = await Promise.all([page(id), page(id)]); expect(x).toEqual(y); expect(b.calls).toHaveLength(1) })
  it('put there after the page was drawn, where the page’s own build stands', async () => {
    const { dir, id } = await open(PROJECT); const tip = tipOf(dir, id), page = hub(dir); const was = await page(id); const rev = String(entryOf(dir, id).rev); git(dir, `checkout -q -B aside ${tip}^`); onProject({ stage: 'done' })(dir); git(dir, `commit -qam "by hand" -m "${revMark(rev)}"`); git(dir, 'checkout -q main'); git(dir, `branch -f proposal/${id} aside`); expect((await page(id)).diff).toBe(was.diff)
  })
  it('on a commit that is not the trunk’s, which changed another record', async () => {
    const { dir, id } = await open(PROJECT); git(dir, 'checkout -q -B aside main'); onNote({ limits: 'Aside' })(dir); git(dir, 'commit -qam aside'); onProject({ stage: 'develop' })(dir); git(dir, `commit -qam "by hand" -m "${revMark(String(entryOf(dir, id).rev))}"`); git(dir, 'checkout -q main'); git(dir, `branch -f proposal/${id} aside`)
    const v = await hub(dir)(id); expect(v.diff).not.toContain('Aside'); expect(v.diff).toContain('develop')
  })
  it('saying the new rev, where the page built the old one', async () => {
    const { dir, id } = await open(PROJECT); const from = git(dir, `rev-parse ${tipOf(dir, id)}^`).trim(), page = hub(dir); await page(id); const r = await post(dir, `/api/proposals/${id}/revise`, { ops: [{ ...(entryOf(dir, id).ops as object[])[0], set: { stage: 'done' } }] }); expect(r.status, JSON.stringify(r.body)).toBe(200)
    const rev = String(entryOf(dir, id).rev); git(dir, `checkout -q -B aside ${from}`); onProject({ stage: 'develop' })(dir); git(dir, `commit -qam "by hand" -m "${revMark(rev)}"`); git(dir, 'checkout -q main'); git(dir, `branch -f proposal/${id} aside`); const v = await page(id); expect(v.diff).toMatch(/^\+.*done/m); expect(v.diff).not.toContain('develop')
  })
})

describe('and what was right before is as it was', () => {
  it('the Hub’s own branch: the diff git gives, the branch not moved, built once for as long as the Hub runs', async () => {
    const { dir, id } = await open(PROJECT); const tip = tipOf(dir, id), b = counted(), page = hub(dir, { build: b.build }); const v = await page(id); expect(v.diff).toBe(git(dir, `diff main...proposal/${id}`)); expect(await page(id)).toEqual(v); expect(b.calls).toHaveLength(1); expect(tipOf(dir, id)).toBe(tip); expect(git(dir, 'status --porcelain')).toBe('')
  })
  it('the trunk moved elsewhere: drawn from where it was built, not built again', async () => {
    const { dir, id } = await open(PROJECT); const b = counted(), page = hub(dir, { build: b.build }); const was = await page(id); onNote({ limits: 'x' })(dir); git(dir, 'commit -qam outside'); expect((await page(id)).diff).toBe(was.diff); expect(b.calls).toHaveLength(1)
    expect((await hub(dir)(id)).diff).toBe(was.diff) // and by a Hub that starts now
  })
  it('the record changed on the trunk: the stale proposal’s page still draws what is proposed', async () => {
    const { dir, id } = await open(PROJECT); const was = git(dir, `diff main...proposal/${id}`); onProject({ stage: 'done' })(dir); git(dir, 'commit -qam outside'); const tip = tipOf(dir, id); const v = await hub(dir)(id); expect(v.diff).toBe(was); expect(tipOf(dir, id)).toBe(tip)
  })
  it('no branch: built on the trunk’s tip, and drawn', async () => { const { dir, id } = await open(PROJECT); git(dir, `update-ref -d refs/heads/proposal/${id}`); const v = await hub(dir)(id); expect(v.diff).toContain('develop'); expect(v.branchState).toBe('built') })
  it('revised: drawn anew', async () => { const { dir, id } = await open(PROJECT); const page = hub(dir); await page(id); const r = await post(dir, `/api/proposals/${id}/revise`, { ops: [{ ...(entryOf(dir, id).ops as object[])[0], set: { stage: 'done' } }] }); expect(r.status, JSON.stringify(r.body)).toBe(200); const v = await page(id); expect(v.diff).toMatch(/^\+.*done/m); expect(v.diff).not.toContain('develop') })
  it('a build that fails says why, and is not tried again at the same place', async () => {
    const { dir, id } = await open(PROJECT); let n = 0; const page = hub(dir, { build: async () => { n++; throw new Error('the hook says no') } }); const v = await page(id); expect(v.diff).toBeNull(); expect(v.note).toContain('the hook says no'); const once = n; expect((await page(id)).note).toBe(v.note); expect(n).toBe(once)
  })
  it('a commit git no longer keeps is built again', async () => {
    const { dir, id } = await open(PROJECT); let gone = ''; const page = hub(dir, { build: async (r, p, f) => { const b = await buildBranch(r, p, f); return gone ? b : { ...b, made: (gone = '0123456789012345678901234567890123456789') } } }); await page(id).catch(() => null); expect((await page(id)).diff).toContain('develop')
  })
  it('replayed: drawn from where it stands now', async () => {
    const { dir, id } = await open(PROJECT); const page = hub(dir); await page(id); edit('data/projects.yaml', (d: { projects: object[] }) => { Object.assign(d.projects[1]!, { title: 'Pond, renamed' }) })(dir); git(dir, 'commit -qam outside'); const r = await post(dir, `/api/proposals/${id}/replay`, {}); expect(r.status, JSON.stringify(r.body)).toBe(200)
    const v = await page(id); expect(v.diff).toContain('renamed'); expect(v.diff).toBe(git(dir, `diff main...proposal/${id}`))
  })
  it('a branch of another rev: built on the trunk’s tip', async () => {
    const { dir, id } = await open(PROJECT); const from = git(dir, `rev-parse ${tipOf(dir, id)}^`).trim(); git(dir, `checkout -q -B aside ${from}`); onProject({ stage: 'done' })(dir); git(dir, `commit -qam "by hand" -m "${revMark('0123456789ab')}"`); git(dir, 'checkout -q main'); git(dir, `branch -f proposal/${id} aside`); onNote({ limits: 'x' })(dir); git(dir, 'commit -qam outside')
    expect((await hub(dir)(id)).diff).toContain('develop'); expect(git(dir, `rev-parse proposal/${id}^`)).toBe(git(dir, 'rev-parse main'))
  })
  it('a branch taken away after the page was drawn is built again', async () => { const { dir, id } = await open(PROJECT); onNote({ limits: 'x' })(dir); git(dir, 'commit -qam outside'); git(dir, `update-ref -d refs/heads/proposal/${id}`); const page = hub(dir); const was = await page(id); git(dir, `update-ref -d refs/heads/proposal/${id}`); const v = await page(id); expect(v.diff).toBe(was.diff); expect(v.branchState).toBe('built') })
  it('with writes off: the branch as it stands, and nothing is built', async () => {
    const { dir, id } = await open(PROJECT); const tip = tipOf(dir, id), b = counted(), page = hub(dir, { readOnly: true, build: b.build }); expect((await page(id)).diff).toBe(git(dir, `diff main...proposal/${id}`)); expect(b.calls).toEqual([]); expect(tipOf(dir, id)).toBe(tip)
  })
  it('with writes off: a branch of another rev, or none, gives no diff, and nothing is built', async () => {
    const { dir, id } = await open(PROJECT); const tip = tipOf(dir, id), b = counted(), page = hub(dir, { readOnly: true, build: b.build }); git(dir, `update-ref refs/heads/proposal/${id} main`); expect(await page(id)).toMatchObject({ diff: null, note: READ_ONLY_NO_DIFF(id) }); git(dir, `update-ref -d refs/heads/proposal/${id}`); expect(await page(id)).toMatchObject({ diff: null, note: READ_ONLY_NO_DIFF(id) }); expect(b.calls).toEqual([]); expect(tip).toHaveLength(40)
  })
  it('closed, in a Hub that does not write: drawn as it is kept', async () => { const { dir, id } = await open(PROJECT); await post(dir, `/api/proposals/${id}/events`, { kind: 'withdraw' }); const v = await hub(dir, { readOnly: true })(id); expect(v.diff).toContain('develop'); expect(v.note).toBeUndefined() })
  it('closed while the page waited: built by nobody', async () => {
    const { dir, id } = await open(PROJECT); const b = counted(); const page = hub(dir, { build: b.build, withLock: async fn => { await post(dir, `/api/proposals/${id}/events`, { kind: 'withdraw' }); return fn() } }); expect((await page(id)).diff).toContain('develop'); expect(entryOf(dir, id).state).toBe('withdrawn'); expect(b.calls).toEqual([])
  })
  it('a proposal with no op says it changes no file, and nothing is built', async () => { const { dir, id } = await open(PROJECT); edit('data/proposals.yaml', (l: { proposals: object[] }) => { Object.assign(l.proposals[0]!, { ops: [] }) })(dir); git(dir, 'commit -qam none'); const b = counted(); expect(await hub(dir, { build: b.build })(id)).toMatchObject({ diff: null, note: `There is no diff to show: proposal ${id} changes no file.` }); expect(b.calls).toEqual([]) })
  it('closed: its branch as it is kept, built by nobody', async () => {
    const { dir, id } = await open(PROJECT); const w = await post(dir, `/api/proposals/${id}/events`, { kind: 'withdraw' }); expect(w.status, JSON.stringify(w.body)).toBeLessThan(300); const b = counted(); await hub(dir, { build: b.build })(id); expect(b.calls).toEqual([])
  })
})
