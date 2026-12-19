import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { describe, expect, it } from 'vitest'
import { openIndex } from '@org-os/portals/sources/index'
import { mkdtempSync } from './made.ts'

const M = 'PRIVATE-MARKER'
// DIDs of the length the index reads (0.4.2: ties are the index's states, and its rule reads a did:plc of 24 characters)
const A = 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa', B = 'did:plc:bbbbbbbbbbbbbbbbbbbbbbbb', C = 'did:plc:cccccccccccccccccccccccc'
/** An index folder as the network repository keeps one: members.json (the roster) and data/index.sqlite. */
function fixture(riverbend = 'Riverbend Seed Library', kind: 'org.orgosnetwork.profile' | 'app.certified.actor.organization' = 'org.orgosnetwork.profile') {
  const dir = mkdtempSync(join(tmpdir(), 'portal-index-dir-'))
  mkdirSync(join(dir, 'data'))
  writeFileSync(join(dir, 'members.json'), JSON.stringify({ members: [
    { name: 'Valley Commons', did: A, handle: 'valley.example', source: M },
    { name: 'Riverbend Seeds', did: B, handle: 'riverbend.example' },
    { name: 'Quiet Group', did: C, handle: 'quiet.example', connecting: 'nobody' },
    { name: 'No Account Yet', did: null, handle: null },
  ] }))
  const db = new DatabaseSync(join(dir, 'data', 'index.sqlite'))
  db.exec('CREATE TABLE members (name TEXT, did TEXT, handle TEXT, pds TEXT); CREATE TABLE records (uri TEXT PRIMARY KEY, did TEXT, collection TEXT, rkey TEXT, record_json TEXT)')
  for (const [n, d] of [['Valley Commons', A], ['Riverbend Seeds', B], ['Quiet Group', C], ['No Account Yet', null]]) db.prepare('INSERT INTO members VALUES (?, ?, ?, ?)').run(n, d, null, d ? 'https://pds.example' : null)
  const put = db.prepare('INSERT INTO records VALUES (?, ?, ?, ?, ?)')
  let k = 0
  const rec = (did: string, collection: string, record: object) => put.run(`at://${did}/${collection}/${++k}`, did, collection, String(k), JSON.stringify(record))
  rec(B, kind, kind === 'org.orgosnetwork.profile' ? { name: riverbend, description: 'We keep and lend seed.', homepage: 'https://riverbend.example', membranes: [M] } : { displayName: riverbend, name: riverbend })
  rec(A, 'org.orgosnetwork.link', { subject: B, relation: 'hasMember', network: 'Valley Commons', createdAt: '2026-11-22T10:00:00Z' })
  rec(B, 'org.orgosnetwork.link', { subject: A, relation: 'memberOf', network: 'Valley Commons', createdAt: '2026-11-22T10:05:00Z' })
  rec(A, 'org.orgosnetwork.link', { subject: C, relation: 'hasMember', network: 'Valley Commons', createdAt: '2026-11-22T10:06:00Z' })
  rec(B, 'org.orgosnetwork.need', { title: 'Cold storage advice', text: 'Our fridge is full.', status: 'open', createdAt: '2026-11-22T10:10:00Z' })
  rec(B, 'org.orgosnetwork.offer', { title: 'Old offer', status: 'closed', createdAt: '2026-11-20T10:00:00Z' })
  rec(C, 'org.orgosnetwork.need', { title: `${M} from a group that asked not to be connected`, status: 'open', createdAt: '2026-11-23T10:00:00Z' })
  rec(A, 'xyz.example.kb.encyclopediaEntry', { title: 'Pooling grants', domain: 'funding-public-goods', last_reviewed: '2026-10-01', public_use: 'ok-with-caveat', provenance: M })
  rec(B, 'xyz.example.kb.encyclopediaEntry', { title: 'A seed fund', domain: 'funding-public-goods', createdAt: '2026-11-01T00:00:00Z', url: 'https://riverbend.example/fund', public_use: 'ok-with-caveat' })
  rec(B, 'xyz.example.kb.encyclopediaEntry', { title: 'Soil notes', domain: 'soil', createdAt: '2026-11-02T00:00:00Z', public_use: 'source-linked-unreviewed' })
  rec(A, 'xyz.example.kb.encyclopediaEntry', { title: `${M} internal`, domain: 'funding-public-goods', createdAt: '2026-11-03T00:00:00Z', public_use: 'internal' })
  db.close()
  return dir
}
const all = (dir: string, kind: Parameters<ReturnType<typeof openIndex>>[0], spec: Parameters<ReturnType<typeof openIndex>>[1] = { limit: 10 }) => openIndex(dir, { leaveOff: { dids: [], sites: [] } })(kind, spec)

describe('the index source', () => {
  it('members: each in the roster\'s order, in its own words when it published a profile; never one that asked not to be connected', () => {
    const items = all(fixture(), 'members')
    expect(items.map(i => i.title)).toEqual(['Valley Commons', 'Riverbend Seed Library', 'No Account Yet'])
    expect(items[1]).toMatchObject({ text: 'We keep and lend seed.', href: 'https://riverbend.example' })
    expect(items[0]!.text).toBe('publishing · nothing in its own words yet')
    expect(items[2]!.text).toBe('no account yet')
  })
  it('a member\'s name from its own profile is drawn without the characters that turn or hide what is around them, joiners kept, either kind of profile (0.4.3, p7D: the same item as the page\'s own)', () => {
    for (const kind of ['org.orgosnetwork.profile', 'app.certified.actor.organization'] as const) {
      const items = all(fixture('River\u200cbend \u202eSeed Library\u2066', kind), 'members')
      expect(items[1]!.title).toBe('River\u200cbend Seed Library')
    }
  })
  it('a member\'s name of nothing seen (joiners, marks) is treated as no name: the roster\'s name is drawn, as for a profile with none', () => {
    for (const kind of ['org.orgosnetwork.profile', 'app.certified.actor.organization'] as const) {
      const items = all(fixture('\u200d\u200c \u202e', kind), 'members')
      expect(items[1]!.title).toBe('Riverbend Seeds')
    }
  })
  it('an entry saying only connect: false, the older word, is still left off, and the reader counts it (0.4.3, p7D: THE READER SIDE AT 2ccbddcc)', () => {
    const dir = fixture(), f = join(dir, 'members.json'), roster = JSON.parse(readFileSync(f, 'utf8')) as { members: Record<string, unknown>[] }
    roster.members[2] = { name: 'Quiet Group', did: C, handle: 'quiet.example', connect: false }
    writeFileSync(f, JSON.stringify(roster))
    expect(all(dir, 'members').map(i => i.title)).not.toContain('Quiet Group')
    expect(openIndex(dir, { leaveOff: { dids: [], sites: [] } }).olderWord).toBe(1)
    expect(openIndex(fixture(), { leaveOff: { dids: [], sites: [] } }).olderWord).toBeUndefined()
  })
  it('the map: a link both sides published is solid, one side faint; none to a group that asked not to be connected', () => {
    const items = all(fixture(), 'map')
    const edges = items.filter(i => i.caption === 'edge')
    expect(edges).toEqual([{ title: 'Valley Commons', text: 'Riverbend Seeds', caption: 'edge', meta: 'both published' }])
    expect(items.filter(i => i.caption === 'node').map(i => i.title)).toEqual(['Valley Commons', 'Riverbend Seeds', 'No Account Yet'])
  })
  it('asks: open needs and offers only', () => {
    expect(all(fixture(), 'asks').map(i => i.text)).toEqual(['Cold storage advice'])
  })
  it('what they know: topics by how many notes, from public records only', () => {
    expect(all(fixture(), 'knows')).toEqual([
      { title: 'funding public goods', text: '2 notes', meta: 'Riverbend Seeds, Valley Commons' },
      { title: 'soil', text: '1 note', meta: 'Riverbend Seeds' },
    ])
  })
  it('notes on a subject, newest first; libraries on that shelf with their counts', () => {
    const dir = fixture()
    expect(all(dir, 'notes', { limit: 10, subject: 'funding-public-goods' }).map(i => i.text)).toEqual(['A seed fund', 'Pooling grants'])
    expect(all(dir, 'libraries', { limit: 10, subject: 'funding-public-goods' })).toEqual([
      { title: 'Riverbend Seeds', text: '1 note in this collection' }, { title: 'Valley Commons', text: '1 note in this collection' },
    ])
  })
  it('networks of one member', () => {
    expect(all(fixture(), 'networks', { limit: 10, member: B })).toEqual([{ title: 'Valley Commons', text: 'member of' }])
  })
  it('no marker reaches any board', () => {
    const dir = fixture()
    for (const kind of ['members', 'map', 'asks', 'knows', 'notes', 'libraries', 'networks', 'latest', 'cites'] as const) {
      expect(JSON.stringify(all(dir, kind, { limit: 50, member: C }))).not.toContain(M)
      expect(JSON.stringify(all(dir, kind, { limit: 50 }))).not.toContain(M)
    }
  })
  it('a folder that is not an index stops the build', () => {
    expect(() => openIndex(mkdtempSync(join(tmpdir(), 'not-index-')))).toThrow('no index')
  })
})
