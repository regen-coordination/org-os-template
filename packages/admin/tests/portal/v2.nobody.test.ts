import { createHash } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { describe, expect, it } from 'vitest'
import { parseWallConfig } from '@org-os/portals/shape'
import { openIndex } from '@org-os/portals/sources/index'
import { buildWall } from '../../server/portal/v2/wall.ts'
import { mkdtempSync } from './made.ts'

// A group says it does not want to be connected on its own network profile (`connecting: "nobody"`), which a snapshot
// repeats on its account. It is not named, not counted, not pointed at and nothing of its is drawn, as if it were on the
// leave-off list: in a snapshot, and in an index file, with the words it has published and with any it does not know.
const OPEN = 'did:plc:openaaaaaaaaaaaaaaaaaaaa', QUIET = 'did:plc:quietbbbbbbbbbbbbbbbbbb1', M = 'PRIVATE-MARKER'
const PROFILE = 'org.orgosnetwork.profile', NOTE = 'xyz.regencoordination.kb.claimEvidence', LINK = 'org.orgosnetwork.link'
type Rec = { uri: string; did: string; collection: string; value: Record<string, unknown> }
const note = (did: string, title: string, n = 1): Rec => ({ uri: `at://${did}/${NOTE}/${n}`, did, collection: NOTE, value: { title, domain: 'seeds', public_use: 'reviewed-for-explanation', maturity: 'reviewed', createdAt: '2026-11-20T00:00:00.000Z' } })
const profile = (did: string, value: Record<string, unknown>): Rec => ({ uri: `at://${did}/${PROFILE}/self`, did, collection: PROFILE, value })
const link = (from: string, to: string): Rec => ({ uri: `at://${from}/${LINK}/1`, did: from, collection: LINK, value: { subject: to, type: 'memberOf', createdAt: '2026-11-20T00:00:00.000Z' } })

function snapshot(accounts: object[], records: Rec[]) {
  const dir = mkdtempSync(join(tmpdir(), 'portal-nb-')), files: Record<string, string> = {}
  for (const c of new Set(records.map(r => r.collection))) {
    const rel = `records/${c}.json`, text = JSON.stringify({ collection: c, records: records.filter(r => r.collection === c) }); mkdirSync(dirname(join(dir, rel)), { recursive: true }); writeFileSync(join(dir, rel), text); files[rel] = createHash('sha256').update(text).digest('hex')
  }
  const put = (rel: string, b: object) => { const t = JSON.stringify(b); mkdirSync(dirname(join(dir, rel)), { recursive: true }); writeFileSync(join(dir, rel), t); files[rel] = createHash('sha256').update(t).digest('hex') }
  put('certified/groups.json', { groups: [[OPEN, 'Open Group'], [QUIET, `${M} Group`]].map(([did, name]) => ({ did, name, types: [], place: { name: 'Kenya' }, short: { link: `https://certified.app/${did}` } })) })
  put('certified/updates.json', { updates: [OPEN, QUIET].map(did => ({ did, short: { date: '2026-11-20T00:00:00.000Z', link: `https://certified.app/${did}/activity/1` } })) })
  writeFileSync(join(dir, 'snapshot.json'), JSON.stringify({ readAt: new Date().toISOString(), accounts, files })); return dir
}
function sqlite(records: Rec[]) {
  const dir = mkdtempSync(join(tmpdir(), 'portal-nq-')); mkdirSync(join(dir, 'data')); const db = new DatabaseSync(join(dir, 'data', 'index.sqlite'))
  db.exec('CREATE TABLE members (name TEXT, did TEXT, handle TEXT, pds TEXT); CREATE TABLE records (uri TEXT PRIMARY KEY, did TEXT, collection TEXT, rkey TEXT, record_json TEXT)')
  for (const [n, d] of [['Open Group', OPEN], [`${M} Group`, QUIET]]) db.prepare('INSERT INTO members VALUES (?, ?, ?, ?)').run(n!, d!, null, 'https://pds.example')
  for (const r of records) db.prepare('INSERT INTO records VALUES (?, ?, ?, ?, ?)').run(r.uri, r.did, r.collection, 'self', JSON.stringify({ $type: r.collection, ...r.value }))
  db.close(); return dir
}
const people = () => { const r = mkdtempSync(join(tmpdir(), 'portal-nr-')); writeFileSync(join(r, 'kms.yaml'), 'portal: { people: p.yaml }\n'); writeFileSync(join(r, 'p.yaml'), 'people: []\n'); return r }
const BOARDS = ['members', 'knows', 'latest', 'map', 'networks', 'libraries'].map(k => `  - kind: ${k}\n    source: { index: {} }\n`).join('')
const CERT = '  - kind: record\n    source: { certified: { show: updates, limit: 20 } }\n  - kind: globe\n    source: { certified: { show: groups, limit: 20 } }\n'
const wall = (dir: string, boards = BOARDS + CERT, top = '') => buildWall(people(), parseWallConfig(`portal: 2\nstarter: network\ntheme: atlas\ncopy: { title: T, headline: H. }\n${top}boards:\n${boards}`, 'x'), { fetch: (() => { throw new Error('no fetch') }) as unknown as typeof fetch, index: openIndex(dir, { leaveOff: { dids: [], sites: [] } }) })
const account = (did: string, name: string, o: object = {}) => ({ name, did, handle: null, ...o })
const ACCOUNTS = (o: object = {}) => [account(OPEN, 'Open Group'), account(QUIET, `${M} Group`, o)]
const RECORDS = [note(OPEN, 'Open note'), note(QUIET, `${M} note`), link(OPEN, QUIET)]

describe('a group that says nobody', () => {
  it('said on its account, as a snapshot repeats it: not named, drawn, pointed at or counted', async () => {
    const m = await wall(snapshot(ACCOUNTS({ connecting: 'nobody' }), RECORDS), BOARDS + CERT, 'opening: reads\n')
    expect(JSON.stringify(m)).not.toContain(M); expect(JSON.stringify(m)).not.toContain(QUIET)
    expect(JSON.stringify(m)).toContain('Open note')
    const n = (l: string) => m.opening!.find(c => c.label === l)?.n
    expect([n('Certified accounts'), n('Libraries'), n('The network index')]).toEqual([1, 1, 1])
  })
  it('said only on its profile, with no word on the account: the same', async () => {
    const m = await wall(snapshot(ACCOUNTS(), [...RECORDS, profile(QUIET, { name: M, connecting: 'nobody' })]), BOARDS + CERT, 'opening: reads\n')
    expect(JSON.stringify(m)).not.toContain(M); expect(m.opening!.map(c => c.n)).toEqual([1, 1, 1])
  })
  it('in an index file: the same', async () => {
    const m = await wall(sqlite([...RECORDS, profile(QUIET, { connecting: 'nobody' })]), BOARDS)
    expect(JSON.stringify(m)).not.toContain(M); expect(JSON.stringify(m)).toContain('Open note')
  })
  it('a word it does not know is taken as nobody; anyone, and no word at all, are not', async () => {
    for (const word of ['Nobody', 'none', '', 0, null, true, {}, ['nobody']]) expect(JSON.stringify(await wall(snapshot(ACCOUNTS({ connecting: word }), RECORDS))), JSON.stringify(word)).not.toContain(M)
    for (const o of [{ connecting: 'anyone' }, {}]) expect(JSON.stringify(await wall(snapshot(ACCOUNTS(o), RECORDS))), JSON.stringify(o)).toContain(M)
  })
  it('a profile that cannot be read is taken as nobody: what it says is not known', async () => {
    const dir = sqlite(RECORDS), db = new DatabaseSync(join(dir, 'data', 'index.sqlite')); db.prepare('INSERT INTO records VALUES (?, ?, ?, ?, ?)').run(`at://${QUIET}/${PROFILE}/self`, QUIET, PROFILE, 'self', `{ "connecting": ${M}`); db.close()
    const m = JSON.stringify(await wall(dir, BOARDS)); expect(m).not.toContain(M); expect(m).toContain('Open note')
  })
  it('the older word is still heard', async () => {
    expect(JSON.stringify(await wall(snapshot(ACCOUNTS({ connect: false }), RECORDS)))).not.toContain(M)
  })
  it('the build says once, by count and never by name, that the older word is used, and what to write (0.4.3, p7D: THE READER SIDE AT 2ccbddcc)', async () => {
    const heard = async (o: object) => { const said: string[] = []; await buildWall(people(), parseWallConfig(`portal: 2\nstarter: network\ntheme: atlas\ncopy: { title: T, headline: H. }\nboards:\n${BOARDS}`, 'x'), { fetch: (() => { throw new Error('no fetch') }) as unknown as typeof fetch, index: openIndex(snapshot(ACCOUNTS(o), RECORDS), { leaveOff: { dids: [], sites: [] } }), say: (l: string) => { said.push(l) } }); return said.filter(l => l.includes('connect: false')) }
    const older = await heard({ connect: false })
    expect(older).toHaveLength(1)
    expect(older[0]).toContain('1 entry'); expect(older[0]).toContain('connecting: "nobody"'); expect(older[0]).not.toContain(M)
    expect(await heard({ connecting: 'nobody' })).toEqual([])
    expect(await heard({})).toEqual([])
  })
  it('one group saying it takes no other away', async () => {
    const m = await wall(snapshot([account(OPEN, 'Open Group', { connecting: 'anyone' }), account(QUIET, M, { connecting: 'nobody' })], RECORDS)); expect(JSON.stringify(m)).toContain('Open Group')
  })
})
