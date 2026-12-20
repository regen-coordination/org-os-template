// The member's window, server side (/api/federation/window): the network index read read-only from a fixture SQLite
// file in a temp dir, and the page's sections worked out from it, the instance's federation file and the link states the
// Federation page already uses. Every test runs in a fresh temp repository; nothing reaches the network, and the index
// file is byte-for-byte the same after every read.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { makeChangeRepo } from '../changes/fixtures.ts'
import { removeFixtureRepo } from '../fixtures.ts'
import { createApp } from '../../server/app.ts'
import { networkIndexPath, readNetworkIndex, NO_INDEX, UNREADABLE_INDEX } from '../../server/network-index/read.ts'
import { mountWindow, type WindowView } from '../../server/federation/window.ts'
import { isLibraryNote, theirNote } from '../../lib/federation/shelf.mjs'

const NOW = new Date('2026-11-26T12:00:00.000Z')
const SELF = 'did:plc:fixtureorgaaaaaaaaaaaaaa'
const HUB = 'did:plc:meshhubbbbbbbbbbbbbbbbbb'
const HIDDEN = 'did:plc:hiddengroveccccccccccccc'
const STRANGER = 'did:plc:strangerdddddddddddddddd'
const KB = 'xyz.regencoordination.kb'

const FED = (did: string | null) => [
  'identity:', '  name: "Fixture Coop"', '  type: "Cooperative"', '  url: https://fixture-coop.example.org',
  ...(did ? [`  did: "${did}"`] : []),
  '  public_description: "Bioregional finance and seed commons."',
  '  short_description: "An internal note about the unit."',
  'peers:',
  `  - { name: "Mesh Hub", url: "https://mesh-hub.example.org", did: "${HUB}", link: memberOf }`,
  '  - { name: "River Coop", url: "https://river-coop.example.org" }',
  `  - { name: "Hidden Grove", url: "https://hidden-grove.example.org", did: "${HIDDEN}", visibility: private }`,
  '  - { name: "Folder Friend", repo: "../folder-friend" }',
  '',
].join('\n')

let repo: string
let dir: string
let indexFile: string
const hash = (f: string) => createHash('sha256').update(readFileSync(f)).digest('hex')

const rec = (did: string, collection: string, rkey: string, value: Record<string, unknown>) =>
  ({ uri: `at://${did}/${collection}/${rkey}`, did, collection, rkey, cid: `bafy-${rkey}`, value: { $type: collection, ...value } })

/** A fixture index with the network repo's schema (index/src/db.mjs), written and closed before any test reads it. */
function writeIndex(file: string, records: ReturnType<typeof rec>[], extra: (db: DatabaseSync) => void = () => {}) {
  const db = new DatabaseSync(file)
  db.exec(`CREATE TABLE members (name TEXT PRIMARY KEY, did TEXT UNIQUE, handle TEXT, source TEXT, pds TEXT);
    CREATE TABLE records (uri TEXT PRIMARY KEY, did TEXT NOT NULL, collection TEXT NOT NULL, rkey TEXT NOT NULL, cid TEXT, record_json TEXT NOT NULL, indexed_at TEXT NOT NULL);
    CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT);`)
  const m = db.prepare('INSERT INTO members (name, did, handle, source, pds) VALUES (?, ?, ?, ?, ?)')
  m.run('Mesh Hub commons', HUB, 'mesh-commons.example.social', 's', 'https://pds.example.com')
  m.run('Fixture Coop', SELF, 'fixture-coop.example.social', 's', 'https://pds.example.com')
  m.run('Hidden Grove', HIDDEN, 'hidden.example.social', 's', 'https://pds.example.com')
  m.run('A stranger', STRANGER, null, 's', null)
  m.run('No account yet', null, null, 's', null)
  db.prepare('INSERT INTO meta (key, value) VALUES (?, ?)').run('rebuilt_at', '2026-11-26T01:25:00.000Z')
  const r = db.prepare('INSERT INTO records (uri, did, collection, rkey, cid, record_json, indexed_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
  for (const x of records) r.run(x.uri, x.did, x.collection, x.rkey, x.cid, JSON.stringify(x.value), '2026-11-26T01:25:00.000Z')
  extra(db)
  db.close()
}

const BASE = [
  rec(HUB, `${KB}.signal`, 'older', { title: 'How a seed library runs', last_reviewed: '2026-09-01' }),
  rec(HUB, `${KB}.claimEvidence`, 'newer', { title: 'Bioregional financing facilities', claim: 'Bioregional finance in three steps.', last_reviewed: '2026-09-20' }),
  rec(HUB, 'org.hypercerts.context.attachment', 'cert', { title: 'Planting finished', createdAt: '2026-11-02T08:00:00.000Z' }),
  rec(HIDDEN, `${KB}.signal`, 'hid', { title: 'A hidden bioregional finance note', createdAt: '2026-11-20T00:00:00.000Z' }),
  rec(STRANGER, `${KB}.resource`, 'far', { title: 'Seed commons across the valley', last_reviewed: '2026-08-01' }),
  rec(SELF, 'app.certified.actor.organization', 'self', { createdAt: '2026-05-31T10:39:58.832Z', urls: [] }),
]

// The keeper’s database needs a list of who asked to be left off (tests/network-index/leave-off.test.ts): an empty one here.
let listDir: string
beforeEach(() => { listDir = mkdtempSync(join(tmpdir(), 'leave-off-')); writeFileSync(join(listDir, 'list.json'), '{"dids":[]}'); vi.stubEnv('ORG_OS_NETWORK_LEAVE_OFF', join(listDir, 'list.json')) })
afterEach(() => { vi.unstubAllEnvs(); rmSync(listDir, { recursive: true, force: true }) })

const get = async (path: string | null) => {
  const app = createApp(repo, a => mountWindow(a, { repo, indexPath: path, now: () => NOW }))
  const res = await app.request('/api/federation/window')
  return { status: res.status, text: await res.clone().text(), body: await res.json() as WindowView }
}
const setup = (did: string | null = SELF) => {
  repo = makeChangeRepo(null)
  writeFileSync(join(repo, 'federation.yaml'), FED(did))
  writeFileSync(join(repo, 'kms.yaml'), `instance: fixture\natproto:\n  did: "${SELF}"\n  pds: "https://pds.example.com"\n  handle: "fixture-coop.example.social"\n`)
  execFileSync('git', ['add', '-A'], { cwd: repo, stdio: 'pipe' })
  execFileSync('git', ['commit', '-qm', 'fixture federation'], { cwd: repo, stdio: 'pipe' })
}
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'network-index-'))
  indexFile = join(dir, 'index.sqlite')
})
afterEach(() => { removeFixtureRepo(repo); rmSync(dir, { recursive: true, force: true }) })

describe('where the index is', () => {
  beforeEach(() => setup())

  it('the admin flag first, else ORG_OS_NETWORK_INDEX; neither set is none', () => {
    expect(networkIndexPath(['--network-index', '/a/index.sqlite'], { ORG_OS_NETWORK_INDEX: '/b/index.sqlite' })).toBe('/a/index.sqlite')
    expect(networkIndexPath([], { ORG_OS_NETWORK_INDEX: '/b/index.sqlite' })).toBe('/b/index.sqlite')
    expect(networkIndexPath(['--network-index', '--port'], { ORG_OS_NETWORK_INDEX: ' ' })).toBeNull()
    expect(networkIndexPath([], {})).toBeNull()
  })
})

describe('readNetworkIndex: read-only, whole, never throws', () => {
  beforeEach(() => setup())

  it('reads the members, when it was rebuilt and every record that parses; the file is unchanged after', () => {
    writeIndex(indexFile, BASE, db => db.prepare('INSERT INTO records VALUES (?, ?, ?, ?, ?, ?, ?)').run(`at://${HUB}/x.y/bad`, HUB, 'x.y', 'bad', null, '{not json', 'now'))
    const before = hash(indexFile)
    const got = readNetworkIndex(indexFile, { now: NOW })
    expect('index' in got).toBe(true)
    if (!('index' in got)) return
    expect(got.index.rebuiltAt).toBe('2026-11-26T01:25:00.000Z')
    expect(got.index.members.map(m => m.name)).toContain('Mesh Hub commons')
    expect(got.index.records).toHaveLength(BASE.length)
    expect(got.index.records.find(r => r.rkey === 'newer')!.value.title).toBe('Bioregional financing facilities')
    expect(hash(indexFile)).toBe(before)
  })

  it('not set, missing, a folder, or not SQLite: a sentence, never a throw', () => {
    expect(readNetworkIndex(null)).toEqual({ problem: NO_INDEX })
    expect(readNetworkIndex(join(dir, 'missing.sqlite'), { now: NOW })).toEqual({ problem: UNREADABLE_INDEX })
    expect(readNetworkIndex(dir, { now: NOW })).toEqual({ problem: UNREADABLE_INDEX })
    writeFileSync(join(dir, 'junk.sqlite'), 'not a database')
    expect(readNetworkIndex(join(dir, 'junk.sqlite'), { now: NOW })).toEqual({ problem: UNREADABLE_INDEX })
  })

  it('gives the SQLite file’s records firstSeen null, and says it read SQLite', () => {
    writeIndex(indexFile, BASE)
    const got = readNetworkIndex(indexFile, { now: NOW })
    if (!('index' in got)) throw new Error('expected an index')
    expect(got.index.source).toBe('sqlite')
    expect(got.index.records.every(r => r.firstSeen === null)).toBe(true)
  })
})

describe('readNetworkIndex: a snapshot directory (SNAPSHOT.md §3, the window’s reading of it)', () => {
  const RIVER = 'did:plc:riverbendeeeeeeeeeeeeeee'
  const CE = 'org.riverbend.kb.claimEvidence'
  // snapshot.json lists the sum of every other file written, as the network tab writes it (portals 0.4.4: the Hub reads
  // only listed files, each checked against its sum); one that is not an object is written as given.
  const writeSnapshot = (given: Record<string, string>) => {
    const files = { ...given }
    const meta = (() => { try { return JSON.parse(files['snapshot.json'] ?? '') } catch { return null } })()
    if (meta && typeof meta === 'object' && !Array.isArray(meta) && meta.files === undefined)
      files['snapshot.json'] = JSON.stringify({ ...meta, files: Object.fromEntries(Object.entries(given).filter(([n]) => n !== 'snapshot.json').map(([n, t]) => [n, createHash('sha256').update(t).digest('hex')])) })
    for (const [name, text] of Object.entries(files)) {
      const path = join(dir, name)
      mkdirSync(join(path, '..'), { recursive: true })
      writeFileSync(path, text)
    }
  }
  const SNAPSHOT = JSON.stringify({ readAt: '2026-11-28T06:00:00.000Z', accounts: [{ name: 'Riverbend Commons', did: RIVER, handle: null }] })
  const RECORD = { uri: `at://${RIVER}/${CE}/3k1`, did: RIVER, cid: 'bafy-3k1', firstSeen: '2026-11-21T06:00:00.000Z', value: { $type: CE, title: 'Recurring funding over one-off grants' } }

  it('reads the accounts, the reading time, and each record with its firstSeen; collection and rkey from the uri', () => {
    writeSnapshot({ 'snapshot.json': SNAPSHOT, [`records/${CE}.json`]: JSON.stringify({ records: [RECORD] }) })
    const got = readNetworkIndex(dir, { now: new Date('2026-11-28T12:00:00.000Z') })
    if (!('index' in got)) throw new Error('expected an index')
    expect(got.index).toMatchObject({ source: 'snapshot', rebuiltAt: '2026-11-28T06:00:00.000Z', members: [{ name: 'Riverbend Commons', did: RIVER, handle: null }] })
    expect(got.index.records).toEqual([{ uri: RECORD.uri, did: RIVER, collection: CE, rkey: '3k1', cid: 'bafy-3k1', firstSeen: '2026-11-21T06:00:00.000Z', value: RECORD.value }])
  })

  it('a library’s record comes out in the file’s names, whichever edition of the types it was published in; one that says both is skipped', () => {
    const note = (rkey: string, value: Record<string, unknown>) => ({ ...rec(RIVER, 'example.invented.kb.claimEvidence', rkey, value), firstSeen: null })
    const one = note('a', { title: 'Seed in shade', claim: 'It keeps.', public_use: 'reviewed-for-explanation', maturity: 'reviewed', last_reviewed: '2026-09-20', domain: 'seeds', provenance: { origin: 'https://example.org/a' } })
    const two = note('b', { title: 'Seed in shade', claim: 'It keeps.', publicUse: 'reviewed-for-explanation', maturity: 'reviewed', lastReviewed: '2026-09-20T00:00:00.000Z', subjects: ['seeds'], provenance: { origin: 'https://example.org/a' } })
    const both = note('c', { title: 'Both', publicUse: 'reviewed-for-explanation', public_use: 'reviewed-for-explanation', maturity: 'reviewed' })
    writeSnapshot({ 'snapshot.json': SNAPSHOT, 'records/kb.json': JSON.stringify({ records: [one, two, both] }) })
    const read = (path: string) => { const got = readNetworkIndex(path, { now: new Date('2026-11-28T12:00:00.000Z') }); if (!('index' in got)) throw new Error(got.problem); return got.index.records.filter(r => r.collection.startsWith('example.invented.')) }
    writeIndex(indexFile, [one, two, both])
    for (const records of [read(dir), read(indexFile)]) {
      expect(records.map(r => r.rkey)).toEqual(['a', 'b'])
      expect(records.every(r => isLibraryNote(r.value))).toBe(true)
      const [a, b] = records.map(r => { const { uri: _u, cid: _c, ...shown } = theirNote(r, 'Riverbend Commons'); return shown })
      expect(a).toMatchObject({ title: 'Seed in shade', subject: 'seeds', date: { at: '2026-09-20', by: 'reviewed' }, source: 'https://example.org/a' })
      expect(b).toEqual(a)
    }
  })
  it('skips a records file that does not parse and a record without a uri, and reads the rest', () => {
    writeSnapshot({
      'snapshot.json': SNAPSHOT,
      'records/broken.json': '{not json',
      [`records/${CE}.json`]: JSON.stringify({ records: [RECORD, { did: RIVER, value: { title: 'no uri' } }, { uri: `at://${RIVER}/${CE}/3k2`, did: RIVER, value: 'not an object' }] }),
    })
    const got = readNetworkIndex(dir, { now: new Date('2026-11-28T12:00:00.000Z') })
    if (!('index' in got)) throw new Error('expected an index')
    expect(got.index.records.map(r => r.rkey)).toEqual(['3k1'])
  })

  it('a directory with no snapshot.json, or one that does not parse, is unreadable', () => {
    expect(readNetworkIndex(dir, { now: new Date('2026-11-28T12:00:00.000Z') })).toEqual({ problem: UNREADABLE_INDEX })
    writeSnapshot({ 'snapshot.json': '[]' })
    expect(readNetworkIndex(dir, { now: new Date('2026-11-28T12:00:00.000Z') })).toEqual({ problem: UNREADABLE_INDEX })
  })
})

describe('GET /api/federation/window', () => {
  it('with no index: says so once, hides what needs it, still shows who it speaks as, its links and the draft', async () => {
    setup()
    const { status, body } = await get(null)
    expect(status).toBe(200)
    expect(body.index).toEqual({ configured: false, problem: NO_INDEX })
    expect(body.touches.items).toEqual([])
    expect(body.feed).toEqual([])
    expect(body.matches).toEqual([])
    expect(body.self.did).toBe(SELF)
    expect(body.self.handle).toBe('fixture-coop.example.social')
    expect(body.links.rows.map(r => r.name)).toEqual(['Mesh Hub', 'River Coop'])
    expect(body.draft.record.$type).toBe('org.orgosnetwork.profile')
  })

  it('who it speaks as: the DID, the handle, the Certified profile and whether a network profile is published, from the index', async () => {
    setup()
    writeIndex(indexFile, BASE)
    const { body } = await get(indexFile)
    expect(body.self).toMatchObject({ did: SELF, handle: 'fixture-coop.example.social', certified: true, profile: 'not-published', kmsDiffers: false })
    expect(body.index).toEqual({ configured: true, rebuiltAt: '2026-11-26T01:25:00.000Z', records: BASE.length })
  })

  it('no DID: says it has no account, and the draft says why it cannot be published', async () => {
    setup(null)
    writeIndex(indexFile, BASE)
    const { body } = await get(indexFile)
    expect(body.self.did).toBeNull()
    expect(body.self.profile).toBe('unknown')
    expect(body.draft.why).toEqual(['no-did', 'type-unpublished'])
    expect(body.draft.record).not.toHaveProperty('certifiedProfile')
  })

  it('your links: one row per public peer with its state; private and address-less peers counted, never named', async () => {
    setup()
    writeIndex(indexFile, BASE)
    const { body, text } = await get(indexFile)
    expect(body.links.rows).toEqual([
      expect.objectContaining({ name: 'Mesh Hub', did: HUB }),
      expect.objectContaining({ name: 'River Coop', did: null }),
    ])
    for (const r of body.links.rows) expect(typeof r.state).toBe('string')
    expect(body.links.private).toBe(2)
    expect(text).not.toContain('Hidden Grove')
    expect(text).not.toContain(HIDDEN)
    expect(text).not.toContain('Folder Friend')
  })

  it("from your links, lately: the linked accounts' records by their own dates; never a private peer's, nor a stranger's", async () => {
    setup()
    writeIndex(indexFile, BASE)
    const { body } = await get(indexFile)
    expect(body.feed.map(i => i.uri)).toEqual([`at://${HUB}/org.hypercerts.context.attachment/cert`, `at://${HUB}/${KB}.claimEvidence/newer`, `at://${HUB}/${KB}.signal/older`])
    expect(body.feed[0]).toMatchObject({ kind: 'Certified update', title: 'Planting finished', publisher: 'Mesh Hub', date: { at: '2026-11-02T08:00:00.000Z', by: 'created' } })
  })

  it("what touches your work: records meeting the public description's words; the org's own and a private peer's left out", async () => {
    setup()
    writeIndex(indexFile, BASE)
    const { body } = await get(indexFile)
    expect(body.touches.words).toEqual(['bioregional', 'finance', 'seed', 'commons'])
    // Two rare words in a title beat one rare word in the title and one in the body; a common word alone comes last.
    expect(body.touches.items.map(i => i.uri)).toEqual([`at://${STRANGER}/${KB}.resource/far`, `at://${HUB}/${KB}.claimEvidence/newer`, `at://${HUB}/${KB}.signal/older`])
    expect(body.touches.items[1]!.why).toEqual(['bioregional', 'finance'])
    expect(body.touches.items.find(i => i.uri.includes(STRANGER))!.publisher).toBe('A stranger')
  })

  it('needs and offers: none in the index, none shown; yours against theirs when they exist', async () => {
    setup()
    writeIndex(indexFile, BASE)
    expect((await get(indexFile)).body.matches).toEqual([])
    rmSync(indexFile)
    writeIndex(indexFile, [...BASE,
      rec(SELF, 'org.orgosnetwork.need', 'n1', { title: 'Seed storage on a small budget', text: 'Cold rooms.', category: 'tools-and-tech', createdAt: '2026-11-22T10:00:00.000Z' }),
      rec(HUB, 'org.orgosnetwork.offer', 'o1', { title: 'Seed storage advice', text: 'We built one.', category: 'knowledge-and-research', createdAt: '2026-11-22T11:00:00.000Z' }),
    ])
    const { body } = await get(indexFile)
    expect(body.matches).toHaveLength(1)
    expect(body.matches[0]).toMatchObject({ side: 'need', mine: { title: 'Seed storage on a small budget', publisher: 'Fixture Coop' }, theirs: { title: 'Seed storage advice', publisher: 'Mesh Hub' } })
    expect(body.matches[0]!.why).toEqual(['seed', 'storage'])
  })

  it('ready to publish: the profile drafted from federation.yaml, the Certified profile by reference; never published from here', async () => {
    setup()
    writeIndex(indexFile, BASE)
    const before = hash(indexFile)
    const { body, text } = await get(indexFile)
    expect(body.draft.record).toEqual({
      $type: 'org.orgosnetwork.profile', name: 'Fixture Coop', description: 'Bioregional finance and seed commons.',
      homepage: 'https://fixture-coop.example.org', networks: [],
      certifiedProfile: { uri: `at://${SELF}/app.certified.actor.organization/self`, cid: 'bafy-self' }, createdAt: NOW.toISOString(),
    })
    expect(body.draft.why).toEqual(['type-unpublished'])
    expect(text).not.toContain('An internal note about the unit.')
    expect(hash(indexFile)).toBe(before)
  })

  it('an index set but unreadable: the sentence, and the sections that need it hidden', async () => {
    setup()
    const { body } = await get(join(dir, 'missing.sqlite'))
    expect(body.index).toEqual({ configured: false, problem: UNREADABLE_INDEX })
    expect(body.feed).toEqual([])
  })
})
