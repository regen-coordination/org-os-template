// The library's connections file (the window, W3): pointers to other groups' published notes, kept in the group's own
// files and edited as text, so comments and the other entries keep theirs. Pure.
import { describe, it, expect } from 'vitest'
import { CONNECTED_PATH, addConnection, connectionState, markSeen, readConnections, removeConnection } from '../../lib/workspace/connected.mjs'

const A = 'at://did:plc:riverbendeeeeeeeeeeeeeee/org.riverbend.kb.claimEvidence/3k1'
const B = 'at://did:plc:atlasseedfffffffffffffffff/org.atlas.kb.resource/r1'
const c = (o: Record<string, unknown> = {}) => ({ subject: A, seen: 'bafy-1', shelf: 'funding-public-goods', by: 'member-b', at: '2026-11-28T04:00:00Z', ...o })
const ok = (r: { text?: string; error?: string }) => { if (r.error) throw new Error(r.error); return r.text as string }

describe('the file', () => {
  it('lives in the group’s own knowledge folder', () => {
    expect(CONNECTED_PATH).toBe('knowledge/connected.yaml')
  })
  it('no file is no pointers', () => {
    expect(readConnections(null)).toEqual({ entries: [], skipped: 0 })
  })
  it('a broken file, or an entry without an at:// subject or a shelf, is skipped and counted', () => {
    expect(readConnections('not: a list')).toEqual({ entries: [], skipped: 0 })
    expect(readConnections('- [unclosed')).toEqual({ entries: [], skipped: 0 })
    const text = `- { subject: "${A}", seen: bafy-1, shelf: funding-public-goods, by: member-b, at: "2026-11-28T04:00:00Z" }\n- { subject: "https://x", shelf: s }\n- { subject: "${B}" }\n- plain words\n`
    const read = readConnections(text)
    expect(read.entries.map(e => e.subject)).toEqual([A])
    expect(read.skipped).toBe(3)
  })
})

describe('addConnection', () => {
  it('starts a file, then appends; reads back what it wrote', () => {
    const one = ok(addConnection(null, c({ note: 'the cheapest round anyone has run' })))
    const two = ok(addConnection(one, c({ subject: B, seen: null })))
    expect(readConnections(two).entries).toEqual([
      { subject: A, seen: 'bafy-1', shelf: 'funding-public-goods', note: 'the cheapest round anyone has run', by: 'member-b', at: '2026-11-28T04:00:00Z' },
      { subject: B, seen: null, shelf: 'funding-public-goods', by: 'member-b', at: '2026-11-28T04:00:00Z' },
    ])
  })
  it('keeps a comment and the other entries’ text as they were', () => {
    const start = `# pointers, kept by hand too\n- subject: "${B}"   # Atlas's round\n  seen: null\n  shelf: funding-public-goods\n  by: member-a\n  at: "2026-11-20T00:00:00Z"\n`
    const text = ok(addConnection(start, c()))
    expect(text.startsWith(start)).toBe(true)
  })
  it('refuses, in words: not an address, no shelf, a long or two-line note, the same note on the same shelf', () => {
    expect(addConnection(null, c({ subject: 'https://example.org' }))).toEqual({ error: 'A connection points at an at:// address. Nothing was staged.' })
    expect(addConnection(null, c({ shelf: ' ' }))).toEqual({ error: 'A connection names the shelf it is on. Nothing was staged.' })
    expect(addConnection(null, c({ note: 'x'.repeat(281) }))).toEqual({ error: 'The note is one line of at most 280 characters. Nothing was staged.' })
    expect(addConnection(null, c({ note: 'two\nlines' }))).toEqual({ error: 'The note is one line of at most 280 characters. Nothing was staged.' })
    const once = ok(addConnection(null, c()))
    expect(addConnection(once, c())).toEqual({ error: 'Your library already points to this note in this collection. Nothing was staged.' })
    expect('text' in addConnection(once, c({ shelf: 'climate-finance' }))).toBe(true)
  })
})

describe('removeConnection and markSeen', () => {
  const two = () => ok(addConnection(ok(addConnection(null, c())), c({ subject: B })))
  it('removes one pointer, keeping the other', () => {
    expect(readConnections(ok(removeConnection(two(), A, 'funding-public-goods'))).entries.map(e => e.subject)).toEqual([B])
  })
  it('marks one pointer seen at a new version', () => {
    const text = ok(markSeen(two(), A, 'funding-public-goods', 'bafy-2'))
    expect(readConnections(text).entries.find(e => e.subject === A)!.seen).toBe('bafy-2')
  })
  it('a pointer that is not there is said so', () => {
    expect(removeConnection(two(), A, 'climate-finance')).toEqual({ error: 'Your library has no such pointer in this collection. Nothing was staged.' })
  })
})

describe('connectionState', () => {
  const index = (o: Record<string, unknown> = {}) => ({ configured: true, stopped: false, records: new Map([[A, { cid: 'bafy-1' }]]), nobody: new Set<string>(), ...o })
  it('current, changed since, withdrawn, nobody, not read', () => {
    expect(connectionState(c(), index())).toBe('current')
    expect(connectionState(c({ seen: 'bafy-0' }), index())).toBe('changed')
    expect(connectionState(c({ seen: null }), index())).toBe('current')
    expect(connectionState(c({ subject: B }), index())).toBe('withdrawn')
    expect(connectionState(c(), index({ nobody: new Set(['did:plc:riverbendeeeeeeeeeeeeeee']) }))).toBe('nobody')
    expect(connectionState(c({ subject: B }), index({ stopped: true }))).toBe('not-read')
    expect(connectionState(c(), index({ configured: false }))).toBe('not-read')
  })
})
