/** The library's connections file (the window, W3) is the library's: a governed workspace file, staged whole by the
 *  tray's file op and judged at the library's targets, so the group's rule for the library decides it. Throwaway repos. */
import { afterEach, describe, expect, it } from 'vitest'
import { classOf, governedClassOf } from '../../lib/change-classes.mjs'
import { editorFor } from '../../lib/workspace/editors.mjs'
import { targetsOfPath } from '../../lib/workspace/targets.mjs'
import { CONNECTED_PATH, addConnection } from '../../lib/workspace/connected.mjs'
import { createApp } from '../../server/app.ts'
import { assertWritablePath } from '../../server/git.ts'
import { removeFixtureRepo } from '../fixtures.ts'
import { makeChangeRepo } from '../changes/fixtures.ts'

let repo: string | null = null
afterEach(() => { if (repo) removeFixtureRepo(repo); repo = null })

describe('the connections file is the library’s', () => {
  it('a workspace file, edited whole as text, judged where the canon is', () => {
    expect(CONNECTED_PATH).toBe('knowledge/connected.yaml')
    expect(governedClassOf(CONNECTED_PATH)).toBe('workspace')
    expect(classOf({ path: CONNECTED_PATH })).toBe('workspace')
    expect(editorFor(CONNECTED_PATH)).toBe('source')
    expect(targetsOfPath(CONNECTED_PATH, () => null)).toEqual(['workspace:knowledge', 'workspace'])
    // Only that file: the rest of knowledge/ stays ungoverned, and unwritten by the server, as before.
    expect(editorFor('knowledge/notes.md')).toBeNull()
    expect(() => assertWritablePath('/repo', CONNECTED_PATH)).not.toThrow()
    expect(() => assertWritablePath('/repo', 'knowledge/notes.md')).toThrow(/not a file the server writes/)
    expect(() => assertWritablePath('/repo', 'knowledge/connected.yaml.bak')).toThrow(/not a file the server writes/)
  })

  it('the tray stages a pointer as a file op on it', async () => {
    repo = makeChangeRepo()
    const app = createApp(repo)
    const made = addConnection(null, { subject: 'at://did:plc:riverbendeeeeeeeeeeeeeee/org.riverbend.kb.claimEvidence/3k1', seen: 'bafy-1', shelf: 'funding-public-goods', by: 'steward-a', at: '2026-11-28T04:00:00Z' })
    if (!('text' in made)) throw new Error(made.error)
    const res = await app.request('/api/changes/ops', { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ops: [{ op: 'file', path: CONNECTED_PATH, text: made.text, base: null }] }) })
    const body = await res.json() as { ops: { op: string; path: string }[]; classes: string[] }
    expect(res.status, JSON.stringify(body)).toBe(200)
    expect(body.ops.map(o => [o.op, o.path])).toEqual([['file', CONNECTED_PATH]])
    expect(body.classes).toEqual(['workspace'])
  })
})
