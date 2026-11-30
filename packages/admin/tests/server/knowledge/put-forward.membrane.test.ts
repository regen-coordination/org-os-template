/** Nothing private goes out by putting forward (the window, W2; spec §5). A fresh kms instance made its own git
 *  repository, with markers in what must never be published: a draft's text, a private field on another note, a private
 *  field on the very note put forward, and the member's own words in the proposal. A member puts the internal note
 *  forward through the house's routes, the maintainer approves and ratifies it, and then what a run would publish (the
 *  plan) and the dry read are searched for every marker. The filter is kms's gate; this pins that putting forward adds
 *  no path around it. */
import { execSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { parse, stringify } from 'yaml'
import { afterEach, describe, expect, it } from 'vitest'
import type { Hono } from 'hono'
import { createApp } from '../../../server/app.ts'
import { mountProposals } from '../../../server/proposals/routes.ts'
import { mountKnowledge } from '../../../server/knowledge/routes.ts'
import { dryRead, previewEntry, publishPlan } from '../../../server/knowledge/gate.ts'
import { readKnowledge } from '../../../server/knowledge/read.ts'
import { PUT_FORWARD_SET } from '../../../lib/workspace/put-forward.mjs'
import { makeKmsInstance, type FixtureInstance } from './fixture.ts'

let instance: FixtureInstance | null = null
afterEach(() => { instance?.cleanup(); instance = null })

const MEMBERS = `schema_version: "2.0"
members:
  - { id: steward-a, name: Steward A, kind: person, handles: { git: ["steward-a@example.test"] } }
  - { id: member-b, name: Member Bee, kind: person, handles: { git: ["member-b@example.test"] } }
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
const MARKERS = ['MARK-DRAFT', 'MARK-PRIVATE-OTHER', 'MARK-PRIVATE-SELF', 'MARK-MEMBER', 'Member Bee', 'member-b']
const git = (dir: string, cmd: string) => execSync(`git -C "${dir}" ${cmd}`, { stdio: 'pipe' }).toString()
const json = (method: string, body?: unknown) => ({ method, ...(body !== undefined ? { body: JSON.stringify(body) } : {}), headers: { 'content-type': 'application/json' } })
async function call(app: Hono, path: string, init?: RequestInit): Promise<{ status: number; body: any }> { // eslint-disable-line @typescript-eslint/no-explicit-any
  const res = await app.request(path, init)
  const text = await res.text()
  return { status: res.status, body: text === '' ? null : JSON.parse(text) }
}

describe('putting forward publishes only what the gate lets through', () => {
  it('after the group accepts, the plan and the dry read carry the note and none of the markers', async () => {
    instance = makeKmsInstance()
    const dir = instance.dir
    const ency = join(dir, 'data/kb/encyclopedia-entry.yaml')
    const doc = parse(readFileSync(ency, 'utf8'))
    doc.entries['staff-handbook'].notes = 'MARK-PRIVATE-SELF'
    doc.entries['living-mulch'].notes = 'MARK-PRIVATE-OTHER'
    writeFileSync(ency, stringify(doc))
    const claims = join(dir, 'data/kb/claim-evidence.yaml')
    const cdoc = parse(readFileSync(claims, 'utf8'))
    cdoc.entries['seed-swap-notes'].claim = 'Swaps raise local variety. MARK-DRAFT'
    writeFileSync(claims, stringify(cdoc))
    expect(readFileSync(ency, 'utf8')).toContain('MARK-PRIVATE-OTHER')
    git(dir, 'init -q -b main')
    git(dir, 'config user.email member-b@example.test')
    git(dir, 'config user.name Test')
    writeFileSync(join(dir, 'data/members.yaml'), MEMBERS)
    writeFileSync(join(dir, 'data/governance.yaml'), PUBLISHING)
    git(dir, 'add -A')
    git(dir, 'commit -qm "fixture: the canon, the members and the rules"')

    let at = Math.floor(Date.now() / 1000) * 1000 - 600_000
    const now = () => new Date(at)
    const tick = () => { at += 60_000 }
    const app = createApp(dir, (a, ctx) => {
      mountProposals(a, { repo: dir, withLock: ctx.withLock, startBranch: 'main', now })
      mountKnowledge(a, { repo: dir, now: () => now().toISOString() })
    })
    const before = await publishPlan(dir)

    // The member puts it forward: the tray's op, then the house's Propose, with their own words in the rationale.
    const record = 'knowledge:encyclopedia-entry/staff-handbook'
    expect((await call(app, '/api/changes/ops', json('POST', { ops: [{ op: 'update', record, set: { ...PUT_FORWARD_SET } }] }))).status).toBe(200)
    const proposed = await call(app, '/api/proposals', json('POST', { title: 'Put forward: Staff handbook', rationale: 'MARK-MEMBER: we use it every week.' }))
    expect(proposed.status, JSON.stringify(proposed.body)).toBe(201)
    const id = String(proposed.body.id)
    tick()
    // The maintainer approves and ratifies.
    git(dir, 'config user.email steward-a@example.test')
    expect((await call(app, `/api/proposals/${id}/events`, json('POST', { kind: 'approve' }))).status).toBe(200)
    tick()
    const ratified = await call(app, `/api/proposals/${id}/ratify`, json('POST', {}))
    expect(ratified.status, JSON.stringify(ratified.body)).toBe(200)

    const plan = await publishPlan(dir)
    // One more entry selected (the fixture's manifest already names it, so a run would count it as unchanged, not new).
    expect(plan.counts.joins + plan.counts.unchanged).toBe(before.counts.joins + before.counts.unchanged + 1)
    const rows = (await readKnowledge(dir)).lanes.flatMap(l => l.rows)
    expect(rows.find(r => r.slug === 'staff-handbook')!.lane).toBe('published')
    // What goes out: every published entry's public face and API object, the plan and the dry read.
    const faces = await Promise.all(rows.filter(r => r.lane === 'published').map(r => previewEntry(dir, r.type, r.slug)))
    const out = JSON.stringify(faces) + JSON.stringify(plan) + JSON.stringify(await dryRead(dir))
    expect(out).toContain('How the crew works week to week.')
    for (const m of MARKERS) expect(out, m).not.toContain(m)
  }, 60_000)
})
