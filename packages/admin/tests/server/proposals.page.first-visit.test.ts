/** The first visit to an open proposal after a Hub starts (draft 007): the Hub builds an open proposal's page, a visit never
 *  does. A visit draws what the Hub built of these ops, or answers at once that it is being built, and the page is told when
 *  it is; the Hub's start builds every open one in the background, as ratify builds (the repository's hooks and all); with
 *  writes off nothing is built and no hook runs. A fresh instance each time; git runs in temporary repositories only. */
import { execSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { createApp } from '../../server/app.ts'
import { mountProposals, type ProposalPages } from '../../server/proposals/routes.ts'
import { BEING_BUILT } from '../../server/proposals/view.ts'
import { buildBranch } from '../../server/proposals/branch.ts'
import { startServer, type Running } from '../../server/serve.ts'
import { makeKmsInstance, type FixtureInstance } from './knowledge/fixture.ts'

let instance: FixtureInstance | null = null
const outside: string[] = []
let server: Running | null = null
afterEach(async () => { await server?.close(); server = null; instance?.cleanup(); instance = null; for (const d of outside.splice(0)) rmSync(d, { recursive: true, force: true }) })

const NOW = '2026-12-04T06:00:00Z'
const MEMBERS = `schema_version: "2.0"
members:
  - { id: member-b, name: Member B, kind: person, handles: { git: ["member-b@example.test"] } }
  - { id: steward-a, name: Steward A, kind: person, handles: { git: ["steward-a@example.test"] } }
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
    member: { members: [member-b, steward-a] }
  rules:
    - { id: work, applies_to: [workspace, publication, identity, records, governance], propose: member, decide: { by: maintainer, method: approve, count: 1 } }
  decisions: []
`
const PROJECT = { op: 'update', record: 'projects:garden', set: { stage: 'develop' } }
const git = (dir: string, c: string) => execSync(`git -C "${dir}" ${c}`, { stdio: 'pipe' }).toString()
function world(): string {
  instance = makeKmsInstance(); const dir = instance.dir
  writeFileSync(join(dir, 'data/members.yaml'), MEMBERS); writeFileSync(join(dir, 'data/projects.yaml'), PROJECTS); writeFileSync(join(dir, 'data/governance.yaml'), RULES)
  git(dir, 'init -q -b main'); git(dir, 'config user.name Test'); git(dir, 'config user.email member-b@example.test'); git(dir, 'add -A'); git(dir, 'commit -qm fixture'); return dir
}
const post = async (dir: string, path: string, body: unknown) => { const app = createApp(dir, (a, ctx) => { mountProposals(a, { repo: dir, withLock: ctx.withLock, startBranch: 'main', now: () => new Date(NOW) }) }); const r = await app.request(path, { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } }); return { status: r.status, body: await r.json().catch(() => null) as Record<string, unknown> | null } }
/** A person's proposal, open; then the Hub that made it stops, and its branch is gone (a Hub that starts builds it again). */
async function open(): Promise<{ dir: string; id: string }> {
  const dir = world(); expect((await post(dir, '/api/changes/ops', { ops: [PROJECT] })).status).toBe(200); const made = await post(dir, '/api/proposals', { title: 'Open' }); expect(made.status, JSON.stringify(made.body)).toBe(201)
  return { dir, id: String(made.body!.id) }
}
type Over = Partial<Parameters<typeof mountProposals>[1]>
/** A Hub that has just started: its proposal routes, what it told the pages, and its builds of the pages. */
function hub(dir: string, over: Over = {}) {
  const told: unknown[] = []; let pages: ProposalPages | undefined
  const app = createApp(dir, (a, ctx) => { pages = mountProposals(a, { repo: dir, withLock: ctx.withLock, startBranch: 'main', now: () => new Date(NOW), notify: m => { told.push(m) }, ...over }).pages })
  const visit = async (id: string) => { const r = await app.request(`/api/proposals/${id}`); expect(r.status).toBe(200); return await r.json() as { diff: string | null; note?: string } }
  return { visit, told, pages: pages! }
}
/** A build held until it is let go, counted. */
function held() {
  let go!: () => void; const gate = new Promise<void>(r => { go = r }); const calls: string[] = []
  return { calls, go: () => go(), build: async (r: string, p: Parameters<typeof buildBranch>[1], f: string) => { calls.push(f); await gate; return buildBranch(r, p, f) } }
}
const counted = () => { const calls: string[] = []; return { calls, build: async (r: string, p: Parameters<typeof buildBranch>[1], f: string) => { calls.push(f); return buildBranch(r, p, f) } } }
/** A pre-commit hook that leaves a mark outside the repository each time it runs. */
function hook(dir: string): () => number {
  const out = mkdtempSync(join(tmpdir(), 'first-visit-hook-')); outside.push(out); const mark = join(out, 'ran')
  mkdirSync(join(dir, '.git', 'hooks'), { recursive: true }); const h = join(dir, '.git', 'hooks', 'pre-commit'); writeFileSync(h, `#!/bin/sh\necho x >> "${mark}"\n`); chmodSync(h, 0o755)
  return () => (existsSync(mark) ? readFileSync(mark, 'utf8').split('\n').filter(Boolean).length : 0)
}
const within = <T>(p: Promise<T>, ms: number) => Promise.race([p, new Promise<'waited'>(r => setTimeout(() => r('waited'), ms))])

describe('a visit never builds', () => {
  it('answers at once, with no diff and the words that it is being built, while the Hub builds it', async () => {
    const { dir, id } = await open(); git(dir, `update-ref -d refs/heads/proposal/${id}`); const b = held(); const h = hub(dir, { build: b.build })
    const v = await within(h.visit(id), 2000); expect(v).not.toBe('waited'); expect(v).toMatchObject({ diff: null, note: BEING_BUILT(id) })
    b.go(); await h.pages.idle(); expect(b.calls).toHaveLength(1)
  })
  it('runs no hook: the Hub\'s build does, as ratify\'s does', async () => {
    const { dir, id } = await open(); git(dir, `update-ref -d refs/heads/proposal/${id}`); const ran = hook(dir), b = held(); const h = hub(dir, { build: b.build })
    expect(await h.visit(id)).toMatchObject({ diff: null }); expect(ran()).toBe(0)
    b.go(); await h.pages.idle(); expect(ran()).toBe(1)
  })
  it('when the build ends the page is told, and the next visit draws it, building nothing', async () => {
    const { dir, id } = await open(); git(dir, `update-ref -d refs/heads/proposal/${id}`); const b = counted(); const h = hub(dir, { build: b.build })
    await h.visit(id); await h.pages.idle(); expect(h.told).toContainEqual({ type: 'registry-changed', registry: 'proposals' })
    const v = await h.visit(id); expect(v.diff).toMatch(/^\+.*develop/m); expect(v.diff).toBe(git(dir, `diff main...proposal/${id}`)); expect(b.calls).toHaveLength(1)
  })
  it('a build that fails is the note, and is not tried again at the same place', async () => {
    const { dir, id } = await open(); let n = 0; const h = hub(dir, { build: async () => { n++; throw new Error('the hook says no') } })
    await h.visit(id); await h.pages.idle(); const once = n; expect(once).toBeGreaterThan(0); const v = await h.visit(id); expect(v.diff).toBeNull(); expect(v.note).toContain('the hook says no'); await h.visit(id); await h.pages.idle(); expect(n).toBe(once)
  })
})

describe('the Hub builds the open proposals\' pages when it starts', () => {
  it('warmed: the first visit draws, and builds nothing', async () => {
    const { dir, id } = await open(); const b = counted(); const h = hub(dir, { build: b.build }); h.pages.warm(); await h.pages.idle(); expect(b.calls).toHaveLength(1)
    const v = await h.visit(id); expect(v.diff).toMatch(/^\+.*develop/m); expect(b.calls).toHaveLength(1)
  })
  it('with writes off: the pass builds nothing and runs no hook', async () => {
    const { dir, id } = await open(); const ran = hook(dir), b = counted(); const h = hub(dir, { build: b.build, readOnly: true }); h.pages.warm(); await h.pages.idle()
    await h.visit(id); await h.pages.idle(); expect(b.calls).toEqual([]); expect(ran()).toBe(0)
  })
  it('a Hub that starts builds them, with nobody visiting', async () => {
    const { dir, id } = await open(); git(dir, `update-ref -d refs/heads/proposal/${id}`); const appDist = join(dir, '.dist'); mkdirSync(appDist); writeFileSync(join(appDist, 'index.html'), '<!doctype html>')
    server = await startServer({ repo: dir, port: 0, appDist })
    for (let i = 0; i < 100 && !git(dir, 'for-each-ref refs/heads/proposal').trim(); i++) await new Promise(r => setTimeout(r, 100))
    expect(git(dir, `rev-parse --verify -q refs/heads/proposal/${id}`).trim()).toHaveLength(40)
  })
  it('with writes off, a Hub that starts builds none', async () => {
    const { dir, id } = await open(); git(dir, `update-ref -d refs/heads/proposal/${id}`); const ran = hook(dir); const appDist = join(dir, '.dist'); mkdirSync(appDist); writeFileSync(join(appDist, 'index.html'), '<!doctype html>')
    server = await startServer({ repo: dir, port: 0, appDist, instanceWrites: 'off' }); await new Promise(r => setTimeout(r, 1500))
    expect(git(dir, 'for-each-ref refs/heads/proposal').trim()).toBe(''); expect(ran()).toBe(0)
  })
})
