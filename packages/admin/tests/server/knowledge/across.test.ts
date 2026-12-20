/** The window's read routes (W1): across groups, one subject's shelf, and an entry's shelf. Against a temp kms instance
 *  and a temp network index: the group's own notes, ReFi-DAO-like commons notes, the group's own published record, a
 *  private peer's note and a profile. Read-only: nothing on disk changes. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Hono } from 'hono'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { parse, stringify } from 'yaml'
import { acrossOf, entryShelfOf, shelfViewOf, type AcrossDeps } from '../../../server/knowledge/across.ts'
import { mountKnowledge } from '../../../server/knowledge/routes.ts'
import { NO_INDEX } from '../../../server/network-index/read.ts'
import { withRequest } from '../../../server/request.ts'
import { makeKmsInstance, type FixtureInstance } from './fixture.ts'

const COMMONS = 'did:plc:commonscommonscommonsaaa'
const SELF = 'did:plc:exampledao'
const HIDDEN = 'did:plc:hiddengroveccccccccccccc'
const QUIET = 'did:plc:quietcovegggggggggggggg'
const KB = 'xyz.regencoordination.kb'
const SOURCE = 'https://example.org/report'
const NOW = new Date('2026-11-28T02:00:00.000Z')

let instance: FixtureInstance
let dir: string
let indexFile: string
const hash = (f: string) => createHash('sha256').update(readFileSync(f)).digest('hex')

const rec = (did: string, collection: string, rkey: string, value: Record<string, unknown>) =>
  ({ uri: `at://${did}/${collection}/${rkey}`, did, collection, rkey, value: { $type: collection, ...value } })
const note = (did: string, rkey: string, value: Record<string, unknown>) =>
  rec(did, `${KB}.claimEvidence`, rkey, { maturity: 'reviewed', public_use: 'reviewed-for-explanation', last_reviewed: '2026-09-20', ...value })

const SHARED = note(COMMONS, 'shared', { title: 'Matching pools for small groups', domain: 'funding-public-goods', provenance: { origin: `${SOURCE}/` } })
const PLAIN = note(COMMONS, 'plain', { title: 'Retro funding in practice', domain: 'funding-public-goods' })
const CARBON = note(COMMONS, 'carbon', { title: 'Carbon credits, read closely', domain: 'carbon-markets', last_reviewed: '2026-09-21' })
const OWN_PUBLISHED = note(SELF, 'own', { title: 'Our own published note', domain: 'funding-public-goods' })
const HIDDEN_NOTE = note(HIDDEN, 'hid', { title: 'A private peer’s note', domain: 'funding-public-goods' })
const PROFILE = rec(COMMONS, 'org.orgosnetwork.profile', 'self', { name: 'ReFi DAO', domain: 'funding-public-goods' })

function writeIndex(rebuiltAt: string, extra: ReturnType<typeof rec>[] = []) {
  const db = new DatabaseSync(indexFile)
  db.exec(`CREATE TABLE members (name TEXT PRIMARY KEY, did TEXT UNIQUE, handle TEXT, source TEXT, pds TEXT);
    CREATE TABLE records (uri TEXT PRIMARY KEY, did TEXT NOT NULL, collection TEXT NOT NULL, rkey TEXT NOT NULL, cid TEXT, record_json TEXT NOT NULL, indexed_at TEXT NOT NULL);
    CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT);`)
  const m = db.prepare('INSERT INTO members (name, did, handle, source, pds) VALUES (?, ?, ?, ?, ?)')
  m.run('ReFi DAO', COMMONS, 'commons.example.social', 's', null)
  m.run('Example DAO', SELF, null, 's', null)
  m.run('Hidden Grove', HIDDEN, null, 's', null)
  m.run('Quiet Cove', QUIET, null, 's', null)
  db.prepare('INSERT INTO meta (key, value) VALUES (?, ?)').run('rebuilt_at', rebuiltAt)
  const r = db.prepare('INSERT INTO records (uri, did, collection, rkey, cid, record_json, indexed_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
  for (const x of [SHARED, PLAIN, CARBON, OWN_PUBLISHED, HIDDEN_NOTE, PROFILE, ...extra]) r.run(x.uri, x.did, x.collection, x.rkey, `bafy-${x.rkey}`, JSON.stringify(x.value), rebuiltAt)
  db.close()
}

beforeEach(() => {
  instance = makeKmsInstance()
  const file = join(instance.dir, 'data/kb/encyclopedia-entry.yaml')
  const doc = parse(readFileSync(file, 'utf8'))
  doc.entries['living-mulch'].domain = 'funding-public-goods'
  doc.entries['living-mulch'].provenance = { origin: SOURCE }
  doc.entries['staff-handbook'].domain = 'funding-public-goods'
  writeFileSync(file, stringify(doc))
  writeFileSync(join(instance.dir, 'federation.yaml'), [
    'identity:', '  name: "Example DAO"', `  did: "${SELF}"`, 'peers:',
    `  - { name: "Hidden Grove", url: "https://hidden.example.org", did: "${HIDDEN}", visibility: private }`, '',
  ].join('\n'))
  dir = mkdtempSync(join(tmpdir(), 'window-index-'))
  indexFile = join(dir, 'index.sqlite')
  // The keeper’s database needs a list of who asked to be left off (tests/network-index/leave-off.test.ts): an empty one here.
  const list = join(dir, 'leave-off.json'); writeFileSync(list, '{"dids":[]}'); vi.stubEnv('ORG_OS_NETWORK_LEAVE_OFF', list)
})
afterEach(() => { vi.unstubAllEnvs(); instance.cleanup(); rmSync(dir, { recursive: true, force: true }) })

const deps = (indexPath: string | null = indexFile): AcrossDeps => ({ repo: instance.dir, indexPath, now: () => NOW })

describe('a shelf', () => {
  it('yours beside theirs; never the group’s own published record, a private peer’s, or a profile', async () => {
    writeIndex('2026-11-27T06:00:00.000Z')
    const shelf = await shelfViewOf(deps(), 'funding-public-goods')
    expect(shelf.subject).toBe('funding-public-goods')
    expect(shelf.yours.map(n => n.slug).sort()).toEqual(['living-mulch', 'staff-handbook'])
    expect(shelf.theirs.map(t => t.library)).toEqual(['ReFi DAO'])
    expect(shelf.theirs[0]!.notes.map(n => n.title).sort()).toEqual(['Matching pools for small groups', 'Retro funding in practice'])
    expect(shelf.lines).toEqual([{ from: 'encyclopedia-entry/living-mulch', to: SHARED.uri, kind: 'same-source', source: SOURCE }])
    expect(shelf.reading).toMatchObject({ configured: true, state: 'fresh', days: 0, accounts: 4, readAt: '2026-11-27T06:00:00.000Z' })
  })

  it('a subject nobody holds is an empty shelf, not an error', async () => {
    writeIndex('2026-11-27T06:00:00.000Z')
    const shelf = await shelfViewOf(deps(), 'no-such-subject')
    expect(shelf).toMatchObject({ yours: [], theirs: [], lines: [] })
  })

  it('an index 3 days old warns; 20 days old shows no other group’s note, nor a line to one', async () => {
    writeIndex('2026-11-25T01:00:00.000Z')
    expect((await shelfViewOf(deps(), 'funding-public-goods')).reading).toMatchObject({ state: 'warn', days: 3 })
    rmSync(indexFile)
    writeIndex('2026-11-08T01:00:00.000Z')
    const stale = await shelfViewOf(deps(), 'funding-public-goods')
    expect(stale.reading).toMatchObject({ state: 'stopped', days: 20 })
    expect(stale.theirs).toEqual([])
    expect(stale.lines).toEqual([])
    expect(stale.yours.length).toBe(2)
  })

  it('no index set: says so, and still lists yours', async () => {
    const shelf = await shelfViewOf(deps(null), 'funding-public-goods')
    expect(shelf.reading).toMatchObject({ configured: false, problem: NO_INDEX })
    expect(shelf.yours.length).toBe(2)
    expect(shelf.theirs).toEqual([])
  })
})

describe('across groups', () => {
  it('the subjects (the group’s first) and published lately, which has no order to give today', async () => {
    writeIndex('2026-11-27T06:00:00.000Z')
    const view = await acrossOf(deps())
    expect(view.configured).toBe(true)
    expect(view.instance).toBe('Example DAO Commons')
    expect(view.subjects.map(s => s.subject)).toEqual(['funding-public-goods', 'carbon-markets'])
    expect(view.subjects[0]).toMatchObject({ own: 2, libraries: [{ name: 'ReFi DAO', count: 2 }] })
    // Reviewed on 20 and 21 Sep, none dated, none first read (a SQLite index has no firstSeen): no order to give.
    expect(view.lately).toEqual({ ordered: false, items: [] })
  })

  it('stopped: the subjects keep the group’s counts, without other libraries, and lately is empty', async () => {
    writeIndex('2026-11-08T01:00:00.000Z')
    const view = await acrossOf(deps())
    expect(view.subjects).toEqual([{ subject: 'funding-public-goods', own: 2, libraries: [], total: 2 }])
    expect(view.lately.items).toEqual([])
  })
})

describe('an entry’s shelf', () => {
  it('their notes with a line to this entry first, then the rest on its subject', async () => {
    writeIndex('2026-11-27T06:00:00.000Z')
    const got = await entryShelfOf(deps(), 'encyclopedia-entry', 'living-mulch')
    expect(got.subject).toBe('funding-public-goods')
    expect(got.theirs.map(n => n.title)).toEqual(['Matching pools for small groups', 'Retro funding in practice'])
    expect(got.lines).toEqual([{ from: 'encyclopedia-entry/living-mulch', to: SHARED.uri, kind: 'same-source', source: SOURCE }])
  })

  it('an entry with no subject is on no shelf', async () => {
    writeIndex('2026-11-27T06:00:00.000Z')
    const got = await entryShelfOf(deps(), 'encyclopedia-entry', 'rotational-grazing')
    expect(got).toMatchObject({ subject: null, theirs: [], lines: [] })
  })
})

describe('the routes', () => {
  const app = (indexPath: string | null) => {
    const a = new Hono()
    a.onError((err, c) => c.json({ error: err.message }, ((err as { status?: number }).status ?? 500) as 500))
    a.use('/api/*', withRequest({ repo: instance.dir, hosted: false, membership: null }))
    mountKnowledge(a, { repo: instance.dir, indexPath, now: () => NOW.toISOString() })
    return a
  }

  it('answer the three views, and nothing on disk changes', async () => {
    writeIndex('2026-11-27T06:00:00.000Z')
    const before = instance.snapshot()
    const indexBefore = hash(indexFile)
    const a = app(indexFile)
    const across = await a.request('/api/knowledge/across')
    expect(across.status).toBe(200)
    const shelf = await a.request(`/api/knowledge/across/${encodeURIComponent('funding-public-goods')}`)
    expect(((await shelf.json()) as { yours: unknown[] }).yours).toHaveLength(2)
    const entry = await a.request('/api/knowledge/across/entry/encyclopedia-entry/living-mulch')
    expect(((await entry.json()) as { subject: string }).subject).toBe('funding-public-goods')
    const odd = await a.request(`/api/knowledge/across/${encodeURIComponent('Climate Finance/EU')}`)
    expect(((await odd.json()) as { subject: string }).subject).toBe('Climate Finance/EU')
    expect(instance.snapshot()).toEqual(before)
    expect(hash(indexFile)).toBe(indexBefore)
  })
})

describe('connections (the window, W3): the group’s pointers, read from its own files', () => {
  const QUIET_NOTE = note(QUIET, 'quiet', { title: 'A quiet cove’s note', domain: 'funding-public-goods' })
  const QUIET_PROFILE = rec(QUIET, 'org.orgosnetwork.profile', 'self', { name: 'Quiet Cove', connecting: 'nobody' })
  const GONE = `at://${COMMONS}/${KB}.claimEvidence/gone`
  const pointer = (subject: string, seen: string | null, shelf = 'funding-public-goods', note?: string) =>
    `- subject: "${subject}"\n  seen: ${seen ?? 'null'}\n  shelf: ${shelf}\n${note ? `  note: "${note}"\n` : ''}  by: member-b\n  at: "2026-11-27T10:00:00Z"\n`
  const writePointers = (text: string) => { mkdirSync(join(instance.dir, 'knowledge'), { recursive: true }); writeFileSync(join(instance.dir, 'knowledge/connected.yaml'), text) }

  it('each pointer on the subject with its state; a withdrawn one by address only; theirs drawn only when current or changed', async () => {
    writeIndex('2026-11-27T06:00:00.000Z', [QUIET_NOTE, QUIET_PROFILE])
    writePointers(pointer(PLAIN.uri, 'bafy-plain', 'funding-public-goods', 'the plain one')
      + pointer(SHARED.uri, 'bafy-old') + pointer(GONE, 'bafy-gone', 'funding-public-goods', 'gone note') + pointer(QUIET_NOTE.uri, 'bafy-quiet') + pointer(CARBON.uri, 'bafy-carbon', 'carbon-markets'))
    const shelf = await shelfViewOf(deps(), 'funding-public-goods')
    expect(shelf.connected.map(c => [c.subject, c.state])).toEqual([
      [PLAIN.uri, 'current'], [SHARED.uri, 'changed'], [GONE, 'withdrawn'], [QUIET_NOTE.uri, 'nobody'],
    ])
    expect(shelf.connected[0]).toMatchObject({ note: 'the plain one', by: 'member-b', library: 'ReFi DAO', theirs: { title: 'Retro funding in practice', cid: 'bafy-plain' } })
    expect(shelf.connected[1]!.theirs!.cid).toBe('bafy-shared')
    expect(shelf.connected[2]).toMatchObject({ state: 'withdrawn', library: '', note: null, theirs: null }) // it may have asked to be left off: whose it is, is not said
    expect(JSON.stringify(shelf.connected[2])).not.toContain('gone note')
    expect(shelf.connected[3]).toMatchObject({ library: 'Quiet Cove', theirs: null })
    expect(shelf.file.text).toContain(PLAIN.uri)
    expect(shelf.file.base).toMatch(/^[0-9a-f]{40}$/)
  })

  it('their notes say whether they may be connected, and whether yours already points to them', async () => {
    writeIndex('2026-11-27T06:00:00.000Z', [QUIET_NOTE, QUIET_PROFILE])
    writePointers(pointer(PLAIN.uri, 'bafy-plain'))
    const shelf = await shelfViewOf(deps(), 'funding-public-goods')
    const all = shelf.theirs.flatMap(g => g.notes)
    expect(all.find(n => n.uri === QUIET_NOTE.uri)).toMatchObject({ connectable: false, why: 'Quiet Cove asks not to be connected.', connected: false })
    expect(all.find(n => n.uri === PLAIN.uri)).toMatchObject({ connectable: true, connected: true })
    expect(all.find(n => n.uri === SHARED.uri)).toMatchObject({ connectable: true, connected: false })
  })

  it('no file: no pointers, and a null base to stage the first one against', async () => {
    writeIndex('2026-11-27T06:00:00.000Z')
    const shelf = await shelfViewOf(deps(), 'funding-public-goods')
    expect(shelf.connected).toEqual([])
    expect(shelf.file).toEqual({ text: null, base: null })
  })

  it('the index too old: pointers by address only, not read, never withdrawn', async () => {
    writeIndex('2026-11-08T01:00:00.000Z')
    writePointers(pointer(GONE, 'bafy-gone', 'funding-public-goods', 'unread note'))
    const shelf = await shelfViewOf(deps(), 'funding-public-goods')
    expect(shelf.connected.map(c => [c.state, c.library, c.note])).toEqual([['not-read', '', null]])
    expect(JSON.stringify(shelf.connected)).not.toContain('unread note')
  })

  it('an entry’s shelf carries the file and the same flags, so Connect works from the entry page', async () => {
    writeIndex('2026-11-27T06:00:00.000Z')
    writePointers(pointer(SHARED.uri, 'bafy-shared'))
    const got = await entryShelfOf(deps(), 'encyclopedia-entry', 'living-mulch')
    expect(got.file.text).toContain(SHARED.uri)
    expect(got.theirs.find(n => n.uri === SHARED.uri)).toMatchObject({ connected: true, connectable: true })
  })
})

describe('read from a snapshot directory (the network tab’s cross-check, 28 Nov 04:03)', () => {
  const RIVER = 'did:plc:riverbendeeeeeeeeeeeeeee'
  const CE = 'org.riverbend.kb.claimEvidence'
  const snap = (accounts: unknown[], records: unknown[]) => {
    mkdirSync(join(dir, 'snap/records'), { recursive: true })
    // snapshot.json lists the records file's sum, as the network tab writes it (portals 0.4.4: the Hub reads only listed files)
    const text = JSON.stringify({ records })
    writeFileSync(join(dir, `snap/records/${CE}.json`), text)
    writeFileSync(join(dir, 'snap/snapshot.json'), JSON.stringify({ readAt: '2026-11-27T06:00:00.000Z', accounts, files: { [`records/${CE}.json`]: createHash('sha256').update(text).digest('hex') } }))
    return join(dir, 'snap')
  }
  const r = (rkey: string, firstSeen: string | null, title: string) => ({ uri: `at://${RIVER}/${CE}/${rkey}`, did: RIVER, cid: `bafy-${rkey}`, firstSeen,
    value: { $type: CE, title, maturity: 'reviewed', public_use: 'reviewed-for-explanation', last_reviewed: '2026-09-20', domain: 'funding-public-goods' } })

  it('published lately orders by when the index first read each note, newest first', async () => {
    const path = snap([{ name: 'Riverbend Commons', did: RIVER, handle: null }],
      [r('a', '2026-11-20T06:00:00.000Z', 'Older'), r('b', '2026-11-26T06:00:00.000Z', 'Newest'), r('c', '2026-11-23T06:00:00.000Z', 'Middle')])
    const view = await acrossOf(deps(path))
    expect(view.lately.ordered).toBe(true)
    expect(view.lately.items.map(i => [i.title, i.date])).toEqual([
      ['Newest', { at: '2026-09-20', by: 'reviewed' }], ['Middle', { at: '2026-09-20', by: 'reviewed' }], ['Older', { at: '2026-09-20', by: 'reviewed' }],
    ])
  })

  it('an organisation that says connecting: nobody is not counted among the accounts the index reads, and is still not connectable', async () => {
    const path = snap([{ name: 'Riverbend Commons', did: RIVER, handle: null }, { name: 'Quiet Cove', did: QUIET, handle: null, connecting: 'nobody' }],
      [r('a', '2026-11-20T06:00:00.000Z', 'A river note')])
    const view = await acrossOf(deps(path))
    expect(view.reading.accounts).toBe(1)
    expect(JSON.stringify(view)).not.toContain('Quiet Cove')
  })
})
