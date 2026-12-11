/** A connection stays in the group's files (the window, W3; spec §5). A fresh kms instance made its own git repository;
 *  the steward connects another group's note with a note of their own, through the tray, and applies it. Pass: the commit
 *  touched the connections file only; nothing under data/kb/ changed; and what a run would publish — every published
 *  entry's public face, the publish plan, the dry read — carries neither the note nor the member. */
import { execSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import type { Hono } from 'hono'
import { createApp } from '../../../server/app.ts'
import { dryRead, previewEntry, publishPlan } from '../../../server/knowledge/gate.ts'
import { readKnowledge } from '../../../server/knowledge/read.ts'
import { CONNECTED_PATH, addConnection, readConnections } from '../../../lib/workspace/connected.mjs'
import { makeKmsInstance, type FixtureInstance } from './fixture.ts'

let instance: FixtureInstance | null = null
afterEach(() => { instance?.cleanup(); instance = null })

const MEMBERS = `schema_version: "2.0"
members:
  - { id: steward-a, name: Steward A, kind: person, handles: { git: ["steward-a@example.test"] } }
`
const git = (dir: string, cmd: string) => execSync(`git -C "${dir}" ${cmd}`, { stdio: 'pipe' }).toString()
const json = (method: string, body?: unknown) => ({ method, ...(body !== undefined ? { body: JSON.stringify(body) } : {}), headers: { 'content-type': 'application/json' } })
async function call(app: Hono, path: string, init?: RequestInit): Promise<{ status: number; body: any }> { // eslint-disable-line @typescript-eslint/no-explicit-any
  const res = await app.request(path, init)
  const text = await res.text()
  return { status: res.status, body: text === '' ? null : JSON.parse(text) }
}

describe('a connection stays in the group’s files', () => {
  it('applied through the tray: one file changed, and nothing a run would publish carries it', async () => {
    instance = makeKmsInstance()
    const dir = instance.dir
    git(dir, 'init -q -b main')
    git(dir, 'config user.email steward-a@example.test')
    git(dir, 'config user.name Test')
    writeFileSync(join(dir, 'data/members.yaml'), MEMBERS)
    git(dir, 'add -A')
    git(dir, 'commit -qm "fixture: the canon and a steward"')
    const kbBefore = git(dir, 'rev-parse HEAD:data/kb')

    const app = createApp(dir)
    const subject = 'at://did:plc:riverbendeeeeeeeeeeeeeee/org.riverbend.kb.claimEvidence/3k1'
    const made = addConnection(null, { subject, seen: 'bafy-1', shelf: 'funding-public-goods', note: 'MARK-CONNECT-NOTE', by: 'steward-a', at: '2026-11-28T04:00:00Z' })
    if (!('text' in made)) throw new Error(made.error)
    const staged = await call(app, '/api/changes/ops', json('POST', { ops: [{ op: 'file', path: CONNECTED_PATH, text: made.text, base: null }] }))
    expect(staged.status, JSON.stringify(staged.body)).toBe(200)
    const applied = await call(app, '/api/changes/apply', json('POST', {}))
    expect(applied.status, JSON.stringify(applied.body)).toBe(200)

    expect(git(dir, 'show --name-only --format= HEAD').trim()).toBe(CONNECTED_PATH)
    expect(git(dir, 'rev-parse HEAD:data/kb')).toBe(kbBefore)
    expect(readConnections(git(dir, `show HEAD:${CONNECTED_PATH}`)).entries).toMatchObject([{ subject, note: 'MARK-CONNECT-NOTE', by: 'steward-a' }])

    const rows = (await readKnowledge(dir)).lanes.flatMap(l => l.rows)
    const faces = await Promise.all(rows.filter(r => r.lane === 'published').map(r => previewEntry(dir, r.type, r.slug)))
    const out = JSON.stringify(faces) + JSON.stringify(await publishPlan(dir)) + JSON.stringify(await dryRead(dir))
    for (const m of ['MARK-CONNECT-NOTE', 'steward-a', subject]) expect(out, m).not.toContain(m)
  }, 60_000)
})
