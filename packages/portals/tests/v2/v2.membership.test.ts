import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { describe, expect, it } from 'vitest'
import { openIndex } from '../../src/sources/index.ts'
import { ownWordsOf } from '../../src/membrane.ts'
import { WORDS } from '../../src/words.ts'
import { mkdtempSync } from './made.ts'

/** One membership rule, the index's (0.4.2 item 1, ruled by p7D 18 Dec 2026 on the index contract §3): a reader takes ties
 *  from the state the index wrote (links/state.json), never works them out again from link records. Only 'mutual' is drawn
 *  as said by both; 'claimed' as one side's saying; 'unknown' and 'withdrawn' not as ties. The keeper's SQLite route gets
 *  the same states from the same function the index writes them with. Every account and name here is invented. */
const did = (s: string) => `did:plc:${s.padEnd(24, 'a')}`
const A = did('memberalder'), B = did('memberbirch'), C = did('membercedar'), D = did('memberdogwood'), E = did('memberelm')
const NAMES: [string, string][] = [[A, 'Alder Commons'], [B, 'Birch Library'], [C, 'Cedar Group'], [D, 'Dogwood Circle'], [E, 'Elm Hall']]
const LINK = 'org.orgosnetwork.link'
type Rel = 'memberOf' | 'hasMember' | 'peerOf'
let n = 0
const link = (from: string, subject: string, relation: Rel, network?: unknown, createdAt: string | null = '2026-12-01T00:00:00Z') =>
  ({ uri: `at://${from}/${LINK}/${++n}`, did: from, value: { subject, relation, ...(network !== undefined ? { network } : {}), ...(createdAt ? { createdAt } : {}) } })
const back = (r: Rel): Rel => (r === 'memberOf' ? 'hasMember' : r === 'hasMember' ? 'memberOf' : 'peerOf')
/** One line of links/state.json as the index writes it: told from the first DID in sort order. */
const state = (x: string, y: string, relation: Rel, st: 'mutual' | 'claimed' | 'unknown' | 'withdrawn', by: string[], network: string | null = null) => {
  const [a, b, rel] = x < y ? [x, y, relation] : [y, x, back(relation)]
  return { a, b, relation: rel, network, state: st, by, withdrawnBy: st === 'withdrawn' ? by : [], since: null, uris: {}, reason: null }
}
function snapshot(o: { links?: object[]; states?: object[] | null } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'membership-')), files: Record<string, string> = {}
  const put = (rel: string, body: object) => { const t = JSON.stringify(body); mkdirSync(join(dir, rel, '..'), { recursive: true }); writeFileSync(join(dir, rel), t); files[rel] = createHash('sha256').update(t).digest('hex') }
  put('records/links.json', { collection: LINK, records: o.links ?? [] })
  if (o.states !== null) put('links/state.json', { readAt: new Date().toISOString(), links: o.states ?? [] })
  writeFileSync(join(dir, 'snapshot.json'), JSON.stringify({ readAt: new Date().toISOString(), accounts: NAMES.map(([d, name]) => ({ name, did: d })), files }))
  return dir
}
const edges = (dir: string, o: Parameters<typeof openIndex>[1] = {}) => openIndex(dir, o)('map', { limit: 50 }).filter(i => i.caption === 'edge').map(i => [i.title, i.text, i.meta])
const networks = (dir: string, member: string) => openIndex(dir)('networks', { limit: 10, member }).map(i => [i.title, i.text])
const W = WORDS.en

describe('one membership rule: ties are the index\'s states', () => {
  it('the engine\'s link-state is the index\'s own file, byte for byte (portals index/src/link-state.mjs)', () => {
    const text = readFileSync(new URL('../../src/sources/link-state.js', import.meta.url))
    expect(createHash('sha256').update(text).digest('hex')).toBe('f6c71a384fc98bd789fa8ec0f0420ce3f9709f7514fdfc3fa7108ab877e4a37d')
  })
  it('a tie the state says one side claims is drawn as one side\'s, whatever the link records say', () => {
    const dir = snapshot({ links: [link(A, B, 'peerOf'), link(B, A, 'peerOf')], states: [state(A, B, 'peerOf', 'claimed', [A])] })
    expect(edges(dir)).toEqual([['Alder Commons', 'Birch Library', W.edge.one]])
  })
  it('a snapshot without links/state.json draws no tie, though it holds link records both ways', () => {
    expect(edges(snapshot({ links: [link(A, B, 'peerOf'), link(B, A, 'peerOf')], states: null }))).toEqual([])
  })
  it('mutual is drawn as both; unknown and withdrawn are not ties', () => {
    const dir = snapshot({
      links: [link(A, B, 'peerOf'), link(B, A, 'peerOf'), link(C, A, 'peerOf'), link(D, B, 'peerOf')],
      states: [state(A, B, 'peerOf', 'mutual', [A, B]), state(A, C, 'peerOf', 'unknown', [C]), state(B, D, 'peerOf', 'withdrawn', [D])],
    })
    expect(edges(dir)).toEqual([['Alder Commons', 'Birch Library', W.edge.both]])
  })
  it('two sides each claiming a different link are two ties, each one side\'s', () => {
    const dir = snapshot({ states: [state(A, B, 'memberOf', 'claimed', [A]), state(B, A, 'peerOf', 'claimed', [B])] })
    expect(edges(dir)).toEqual([['Alder Commons', 'Birch Library', W.edge.one], ['Birch Library', 'Alder Commons', W.edge.one]])
  })
  it('a group on the leave-off list takes its ties with it', () => {
    const dir = snapshot({ states: [state(A, B, 'peerOf', 'mutual', [A, B]), state(A, C, 'peerOf', 'mutual', [A, C])] })
    expect(edges(dir, { leaveOff: { dids: [B], sites: [] } })).toEqual([['Alder Commons', 'Cedar Group', W.edge.both]])
  })
  it('a networks board: member of where mutual; the group\'s own saying where it claims it; nothing where only the network says it, or unknown, or withdrawn', () => {
    const dir = snapshot({
      links: [link(B, A, 'memberOf', 'Alder Network'), link(A, B, 'hasMember', 'Alder Network'), link(C, A, 'memberOf', 'Alder Network'), link(A, D, 'hasMember', 'Alder Network'), link(E, A, 'memberOf', 'Alder Network')],
      states: [state(B, A, 'memberOf', 'mutual', [A, B], 'Alder Network'), state(C, A, 'memberOf', 'claimed', [C], 'Alder Network'), state(D, A, 'memberOf', 'claimed', [A], 'Alder Network'), state(E, A, 'memberOf', 'unknown', [E], 'Alder Network')],
    })
    expect(networks(dir, B)).toEqual([['Alder Network', W.memberOf]])
    expect(networks(dir, C)).toEqual([['Alder Network', W.memberOfOwnWord]])
    expect(W.memberOfOwnWord).toBe('says it is a member (the network does not say so)')
    expect(networks(dir, D)).toEqual([])
    expect(networks(dir, E)).toEqual([])
  })
  it('the network\'s name is marked as written by the side whose own record names it', () => {
    const dir = snapshot({
      links: [link(B, A, 'memberOf'), link(A, B, 'hasMember', 'Alder Network'), link(C, A, 'memberOf', 'Cedar\'s word'), link(A, C, 'hasMember')],
      states: [state(B, A, 'memberOf', 'mutual', [A, B], 'Alder Network'), state(C, A, 'memberOf', 'mutual', [A, C], 'Cedar\'s word')],
    })
    const [b] = openIndex(dir)('networks', { limit: 10, member: B }), [c] = openIndex(dir)('networks', { limit: 10, member: C })
    expect(ownWordsOf(b!)).toEqual({ by: A, words: ['Alder Network'] })
    expect(ownWordsOf(c!)).toEqual({ by: C, words: ['Cedar\'s word'] })
  })
  it('the keeper\'s SQLite route: the same states, from the same function; an account never read makes a tie unknown; a record the lexicon refuses is no tie', () => {
    const dir = mkdtempSync(join(tmpdir(), 'membership-db-')); mkdirSync(join(dir, 'data'))
    writeFileSync(join(dir, 'members.json'), JSON.stringify({ members: NAMES.map(([d, name]) => ({ name, did: d })) }))
    const db = new DatabaseSync(join(dir, 'data', 'index.sqlite'))
    db.exec('CREATE TABLE members (name TEXT, did TEXT, handle TEXT, pds TEXT); CREATE TABLE records (uri TEXT PRIMARY KEY, did TEXT, collection TEXT, rkey TEXT, record_json TEXT)')
    for (const [d, name] of NAMES) db.prepare('INSERT INTO members VALUES (?, ?, ?, ?)').run(name, d, null, d === D ? null : 'https://pds.example')
    const put = db.prepare('INSERT INTO records VALUES (?, ?, ?, ?, ?)')
    for (const r of [link(A, B, 'peerOf'), link(B, A, 'peerOf'), link(B, D, 'peerOf'), link(A, C, 'peerOf', undefined, null), link(C, A, 'peerOf', undefined, null), link(E, A, 'memberOf', 'Alder Network')]) put.run(r.uri, r.did, LINK, String(n), JSON.stringify(r.value))
    db.close()
    expect(edges(dir, { leaveOff: { dids: [], sites: [] } })).toEqual([['Alder Commons', 'Birch Library', W.edge.both], ['Elm Hall', 'Alder Commons', W.edge.one]])
    expect(openIndex(dir, { leaveOff: { dids: [], sites: [] } })('networks', { limit: 10, member: E }).map(i => [i.title, i.text])).toEqual([['Alder Network', W.memberOfOwnWord]])
  })
})
