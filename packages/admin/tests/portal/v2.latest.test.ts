import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { describe, expect, it } from 'vitest'
import { whyOf } from '../../server/portal/v2/membrane.ts'
import { readLatest } from '../../server/portal/v2/sources/index.ts'
import { mkdtempSync } from './made.ts'

/** An index file with the network index's two tables (org-os-network index/src/db.mjs), made in a temp dir. */
function indexWith(records: { did: string; collection: string; rkey: string; record: object }[]) {
  const path = join(mkdtempSync(join(tmpdir(), 'portal-index-')), 'index.sqlite')
  const db = new DatabaseSync(path)
  db.exec('CREATE TABLE members (name TEXT, did TEXT, handle TEXT, pds TEXT); CREATE TABLE records (uri TEXT PRIMARY KEY, did TEXT, collection TEXT, rkey TEXT, record_json TEXT)')
  db.prepare('INSERT INTO members VALUES (?, ?, ?, ?)').run('ReFi DAO', 'did:plc:aaa', 'commons.example', 'https://pds.example')
  db.prepare('INSERT INTO members VALUES (?, ?, ?, ?)').run('Valley Commons', 'did:plc:bbb', 'valley.example', 'https://pds.example')
  const put = db.prepare('INSERT INTO records VALUES (?, ?, ?, ?, ?)')
  for (const r of records) put.run(`at://${r.did}/${r.collection}/${r.rkey}`, r.did, r.collection, r.rkey, JSON.stringify(r.record))
  db.close()
  return path
}
const ENTRY = 'xyz.regencoordination.kb.encyclopediaEntry'

describe('published lately', () => {
  it('reads the newest notes first, each with its publisher and its own link', () => {
    const path = indexWith([
      { did: 'did:plc:aaa', collection: ENTRY, rkey: '1', record: { public_use: 'reviewed-for-explanation', title: 'Bioregional finance', last_reviewed: '2026-10-02', domain: 'funding', url: 'https://knowledge.example/finance' } },
      { did: 'did:plc:bbb', collection: 'xyz.regencoordination.kb.claimEvidence', rkey: '2', record: { public_use: 'reviewed-for-explanation', title: 'A seed swap', createdAt: '2026-11-20T10:00:00Z' } },
      { did: 'did:plc:aaa', collection: ENTRY, rkey: '3', record: { public_use: 'reviewed-for-explanation', title: 'No date' } },
      { did: 'did:plc:aaa', collection: 'org.orgosnetwork.profile', rkey: 'self', record: { name: 'ReFi DAO', createdAt: '2026-11-25T00:00:00Z' } },
      { did: 'did:plc:zzz', collection: ENTRY, rkey: '4', record: { public_use: 'reviewed-for-explanation', title: 'Not a member', createdAt: '2026-11-26T00:00:00Z' } },
    ])
    const items = readLatest(path, { limit: 10 }, { dids: [], sites: [] })
    expect(items).toEqual([
      { title: 'claim', text: 'A seed swap', meta: 'Valley Commons · unreviewed', date: '2026-11-20' },
      { title: 'entry', text: 'Bioregional finance', meta: 'ReFi DAO · unreviewed', date: '2026-10-02', href: 'https://knowledge.example/finance' }, // a day and no maturity a review gives: unreviewed (spec §12, 6)
    ])
    expect(items.map(whyOf)).toEqual(['published to the index', 'published to the index'])
  })
  it('keeps to the limit, and to the subject when one is named', () => {
    const recs = Array.from({ length: 5 }, (_, i) => ({ did: 'did:plc:aaa', collection: ENTRY, rkey: String(i), record: { public_use: 'reviewed-for-explanation', title: `Note ${i}`, createdAt: `2026-11-0${i + 1}T00:00:00Z`, domain: i % 2 ? 'funding' : 'soil' } }))
    const path = indexWith(recs)
    expect(readLatest(path, { limit: 2 }, { dids: [], sites: [] }).map(i => i.text)).toEqual(['Note 4', 'Note 3'])
    expect(readLatest(path, { limit: 10, subject: 'funding' }, { dids: [], sites: [] }).map(i => i.text)).toEqual(['Note 3', 'Note 1'])
  })
  it('opens the index read-only, and says so when there is none', () => {
    expect(() => readLatest('/nowhere/index.sqlite', { limit: 3 }, { dids: [], sites: [] })).toThrow('no index at /nowhere/index.sqlite')
  })
})
