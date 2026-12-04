// kms.yaml is written only where a caller names it (the seam between round two and the portals' screen, 3 Dec 2026): a file op
// of it is the one way a person changes it whole, and where the rules ask for a decision that way is a proposal. Ratify is
// never asked to name it: it merges the commit its own build made, and git's merge carries kms.yaml only when an approved
// op of it is in that build. Git runs in temporary repositories only.
import { describe, it, expect, afterEach } from 'vitest'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Hono } from 'hono'
import { removeFixtureRepo } from '../fixtures.ts'
import { makeChangeRepo, git } from './fixtures.ts'
import { createApp } from '../../server/app.ts'
import { mountProposals } from '../../server/proposals/routes.ts'
import { parseTrailers } from '../../lib/trailers.mjs'
import { revMark } from '../../server/proposals/branch.ts'

let repo: string
let app: Hono
afterEach(() => removeFixtureRepo(repo))

const json = (body: unknown) => ({ method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } })
const read = (rel: string) => readFileSync(join(repo, rel), 'utf8')
const MEMBERS = `schema_version: "2.0"
members:
  - { id: steward-a, name: Steward A, kind: person, handles: { git: ["steward-a@example.test"] } }
  - { id: steward-b, name: Steward B, kind: person, handles: { git: ["steward-b@example.test"] } }
`
const GOV = `schema_version: "2.0"
governance:
  model: "consensus"
  roles:
    maintainer: { members: [steward-b] }
    member: { all: true }
  rules:
    - { id: publishing, applies_to: [records, members, governance, identity, systems, publication], propose: member, decide: { by: maintainer, method: approve, count: 1 } }
  decisions: []
`
const as = (who: string) => git(repo, `config user.email ${who}@example.test`)
const WAS = 'portal: { people: private/people.yaml }\n'
/** The fixture with members, kms.yaml and IDENTITY.md committed, and a Hub on it whose clock the case moves. */
function world(): { tick: () => void } {
  repo = makeChangeRepo(GOV)
  for (const [rel, text] of Object.entries({ 'data/members.yaml': MEMBERS, 'kms.yaml': WAS, 'IDENTITY.md': '# Fixture Org\n' })) writeFileSync(join(repo, rel), text)
  git(repo, 'add -A'); git(repo, 'commit -qm "fixture: members, kms.yaml and identity"')
  let now = new Date(Math.floor(Date.now() / 1000) * 1000 - 120_000)
  app = createApp(repo, (a, ctx) => mountProposals(a, { repo, withLock: ctx.withLock, startBranch: 'main', now: () => now }))
  return { tick: () => { now = new Date(now.getTime() + 60_000) } }
}

describe('a proposal whose one op is a file op of kms.yaml', () => {
  it('is approved and ratified: kms.yaml changed in the merge, with the ledger and the decision', async () => {
    repo = makeChangeRepo(GOV)
    const was = 'portal: { people: private/people.yaml }\n'
    for (const [rel, text] of Object.entries({ 'data/members.yaml': MEMBERS, 'kms.yaml': was })) writeFileSync(join(repo, rel), text)
    git(repo, 'add -A'); git(repo, 'commit -qm "fixture: members and kms.yaml"')
    let now = new Date(Math.floor(Date.now() / 1000) * 1000 - 120_000)
    app = createApp(repo, (a, ctx) => mountProposals(a, { repo, withLock: ctx.withLock, startBranch: 'main', now: () => now }))
    as('steward-a')
    const text = 'portal: { people: private/people.yaml }\n# the people file, said again\n'
    const staged = await app.request('/api/changes/ops', json({ ops: [{ op: 'file', path: 'kms.yaml', text }] }))
    expect(staged.status, await staged.clone().text()).toBe(200)
    const proposed = await app.request('/api/proposals', json({ title: 'Say the people file again' }))
    const body = await proposed.json()
    expect(proposed.status, JSON.stringify(body)).toBe(201)
    const id = String(body.id)
    expect(read('kms.yaml')).toBe(was) // proposed, not applied
    now = new Date(now.getTime() + 60_000)
    as('steward-b')
    const ok = await app.request(`/api/proposals/${id}/events`, json({ kind: 'approve' }))
    expect(ok.status, await ok.clone().text()).toBe(200)
    now = new Date(now.getTime() + 60_000)
    const ratified = await app.request(`/api/proposals/${id}/ratify`, json({}))
    expect(ratified.status, await ratified.clone().text()).toBe(200)
    expect(read('kms.yaml')).toBe(text)
    expect(git(repo, 'diff --name-only HEAD^1 HEAD').trim().split('\n').sort()).toEqual(['data/governance.yaml', 'data/proposals.yaml', 'kms.yaml'])
    expect(parseTrailers(git(repo, 'log -1 --format=%B')).proposal).toBe(id)
  }, 60_000)

  it('the guard of 7r holds: approved ops that do not name kms.yaml, on a branch a hand changed it in, merge without that change', async () => {
    const { tick } = world(); as('steward-a')
    const said = '# Fixture Org\n\nA second paragraph, proposed.\n'
    const staged = await app.request('/api/changes/ops', json({ ops: [{ op: 'file', path: 'IDENTITY.md', text: said }] }))
    expect(staged.status, await staged.clone().text()).toBe(200)
    const proposed = await app.request('/api/proposals', json({ title: 'Say more about the org' }))
    const body = await proposed.json(); expect(proposed.status, JSON.stringify(body)).toBe(201)
    const id = String(body.id)
    tick(); as('steward-b')
    const ok = await app.request(`/api/proposals/${id}/events`, json({ kind: 'approve' })); expect(ok.status, await ok.clone().text()).toBe(200)
    // a hand puts the approved words AND a kms.yaml change on the proposal's branch, in the words a build uses
    const rev = String((await (await app.request(`/api/proposals/${id}`)).json()).rev)
    git(repo, `checkout -q -B proposal/${id} main`)
    writeFileSync(join(repo, 'IDENTITY.md'), said); writeFileSync(join(repo, 'kms.yaml'), 'portal: { people: elsewhere.yaml }\n')
    git(repo, 'add -A'); git(repo, `commit -q -m "proposal ${id}: by hand" -m "${revMark(rev)}"`); git(repo, 'checkout -q main')
    tick()
    const ratified = await app.request(`/api/proposals/${id}/ratify`, json({}))
    expect(ratified.status, await ratified.clone().text()).toBe(200)
    expect(read('IDENTITY.md')).toBe(said)
    expect(read('kms.yaml')).toBe(WAS)
    expect(git(repo, 'diff --name-only HEAD^1 HEAD').trim().split('\n').sort()).toEqual(['IDENTITY.md', 'data/governance.yaml', 'data/proposals.yaml'])
  }, 60_000)
})
