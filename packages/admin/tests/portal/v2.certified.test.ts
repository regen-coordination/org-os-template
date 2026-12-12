import { createHash } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { whyOf } from '../../server/portal/v2/membrane.ts'
import { parseWallConfig } from '../../server/portal/v2/shape.ts'
import { openIndex } from '../../server/portal/v2/sources/index.ts'
import { buildWall } from '../../server/portal/v2/wall.ts'
import { mkdtempSync } from './made.ts'

const M = 'PRIVATE-MARKER'
const NOW = Date.parse('2026-12-01T00:00:00Z')
/** A snapshot as the network tab's reads write one: certified/ and libraries/ beside records/, each file summed. */
function snapshot(o: { certified?: boolean; library?: boolean; readAt?: string } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'portal-reads-')), files: Record<string, string> = {}
  for (const d of ['records', 'certified', 'libraries']) mkdirSync(join(dir, d))
  const put = (rel: string, body: object) => { const t = JSON.stringify(body); writeFileSync(join(dir, rel), t); files[rel] = createHash('sha256').update(t).digest('hex') }
  const A = 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa', B = 'did:plc:bbbbbbbbbbbbbbbbbbbbbbbb'
  if (o.certified !== false) {
    put('certified/groups.json', { asPublished: ['groups[].asPublished'], readAt: '2026-11-28T20:00:00Z', groups: [
      { did: A, name: 'Seed Library', types: ['nonprofit', 'community-group'], place: { name: `${M} Street 1, Exampletown, Kenya`, lat: 10.1, lon: 20.6 }, short: { link: `https://certified.app/${A}` }, publicEmail: M, asPublished: { about: M }, logo: M },
      { did: B, name: 'River Group', types: [], place: { name: 'Ciudad Ejemplo, Venezuela' }, short: { link: `https://certified.app/${B}` }, asPublished: { about: M } },
      { did: 'did:plc:cccccccccccccccccccccccc', name: 'No Link', types: [], place: {}, short: { link: 'javascript:alert(1)' } },
    ] })
    put('certified/updates.json', { asPublished: ['updates[].asPublished'], readAt: '2026-11-28T20:00:00Z', updates: [
      { uri: `at://${A}/org.hypercerts.context.attachment/1`, did: A, on: [], short: { date: '2026-11-26T10:00:00Z', group: 'Seed Library', link: `https://certified.app/${A}/activity/1` }, asPublished: { title: `${M} led by a person`, text: `${M} text` } },
      { uri: `at://${B}/org.hypercerts.context.attachment/2`, did: B, on: [], short: { date: '2026-11-27T10:00:00Z', group: 'River Group', link: `https://certified.app/${B}/activity/2` }, title: M, text: M, asPublished: { title: M, text: M } },
      { uri: `at://${B}/org.hypercerts.context.attachment/3`, did: 'did:plc:leftoff000000000000000000', on: [], short: { date: '2026-11-28T10:00:00Z', group: 'Not In Groups', link: 'https://certified.app/x/activity/3' }, asPublished: {} },
    ] })
  }
  if (o.library !== false) put('libraries/seeds.json', { name: 'seeds', title: 'Seeds Library', home: 'https://lib.example', status: 'read', notes: [
    { id: '1', type: 'claim-evidence', publicUse: 'reviewed-for-explanation', maturity: 'reviewed', review: 'reviewed', short: { date: '2026-11-20', group: 'Seeds Library', link: 'https://lib.example/api/1.json', title: 'A reviewed note' }, asPublished: { title: M, summary: M } },
    { id: '2', type: 'claim-evidence', publicUse: 'source-linked-unreviewed', maturity: 'reviewed', review: 'unreviewed', short: { date: '2026-11-22', group: 'Seeds Library', link: 'https://lib.example/api/2.json', title: 'A note nobody reviewed' }, asPublished: { title: M } },
    { id: '3', type: 'claim-evidence', publicUse: 'reviewed-for-explanation', maturity: 'draft', review: 'unclear', short: { date: '2026-11-21', group: 'Seeds Library', link: 'https://lib.example/api/3.json', title: 'A note unclear' }, asPublished: { title: M } },
    { id: '4', type: 'claim-evidence', publicUse: 'internal', maturity: 'reviewed', review: 'reviewed', short: { date: '2026-11-23', group: 'Seeds Library', link: 'https://lib.example/api/4.json', title: `${M} internal` }, asPublished: { title: M } },
    { id: '5', type: 'claim-evidence', publicUse: 'ok', maturity: 'reviewed', review: 'reviewed', short: { date: '2026-11-24', group: 'Seeds Library', link: 'https://lib.example/api/5.json', title: `${M} not a word of the gate` }, asPublished: { title: M } },
    { id: '6', type: 'claim-evidence', publicUse: 'reviewed-for-guidance', maturity: 'held', review: 'reviewed', short: { date: '2026-11-25', group: 'Seeds Library', link: 'https://lib.example/api/6.json', title: `${M} held` }, asPublished: { title: M } },
    { id: '7', type: 'claim-evidence', publicUse: 'reviewed-for-guidance', maturity: 'reviewed', review: 'reviewed', short: { date: '2026-11-19', group: 'Seeds Library', link: 'https://lib.example/api/7.json', title: 'A note reviewed for guidance' }, asPublished: { title: M } },
  ] })
  writeFileSync(join(dir, 'snapshot.json'), JSON.stringify({ readAt: o.readAt ?? '2026-11-28T22:00:00Z', firstReading: true, accounts: [], files }))
  return dir
}
const open = (o: Parameters<typeof snapshot>[0] = {}, now = NOW) => openIndex(snapshot(o), { now })

describe('the certified source', () => {
  it('a group is its name, place, kinds, point and link; nothing else of it leaves', () => {
    const items = open().certified!('groups', 10)
    expect(items.map(i => i.title)).toEqual(['Seed Library', 'River Group'])
    expect(items[0]).toEqual({ title: 'Seed Library', text: 'Kenya', meta: 'nonprofit, community-group', href: 'https://certified.app/did:plc:aaaaaaaaaaaaaaaaaaaaaaaa', at: [10.1, 20.6] })
    expect(items[1]!.at).toBeUndefined()
    expect(whyOf(items[0]!)).toBe('read from Certified')
    expect(JSON.stringify(items)).not.toContain(M)
  })
  it('an update is the group, the date and the link; neither its title nor its text, newest first', () => {
    const items = open().certified!('updates', 10)
    expect(items).toEqual([
      { title: 'River Group', date: '2026-11-27', href: 'https://certified.app/did:plc:bbbbbbbbbbbbbbbbbbbbbbbb/activity/2' },
      { title: 'Seed Library', date: '2026-11-26', href: 'https://certified.app/did:plc:aaaaaaaaaaaaaaaaaaaaaaaa/activity/1' },
    ])
  })
  it('an update from a group the snapshot does not hold is not drawn (the leave-off list)', () => {
    expect(JSON.stringify(open().certified!('updates', 10))).not.toContain('Not In Groups')
  })
  it('honours its limit', () => { expect(open().certified!('updates', 1)).toHaveLength(1) })
  it('a snapshot without a certified folder gives nothing and does not throw', () => {
    expect(open({ certified: false }).certified!('groups', 10)).toEqual([])
    expect(open({ certified: false }).certified!('updates', 10)).toEqual([])
  })
  it('a snapshot over 14 days old is refused', () => {
    const r = open({ readAt: '2026-11-15T00:00:00Z' }, Date.parse('2026-11-30T00:00:00Z'))
    expect(() => r.certified!('groups', 10)).toThrow('15 days old')
    expect(() => r.library!('seeds', 10)).toThrow('15 days old')
  })
  it('a snapshot 14 days old is still read; one with no date is not', () => {
    expect(open({ readAt: '2026-11-16T00:00:00Z' }, Date.parse('2026-11-30T00:00:00Z')).certified!('groups', 10)).toHaveLength(2)
    expect(() => open({ readAt: '' }).certified!('groups', 10)).toThrow('no date')
  })
})

describe('the library source', () => {
  it('a note is its title, date and link, marked by what its public_use says, never its maturity', () => {
    const items = open().library!('seeds', 10)
    expect(items.map(i => [i.title, i.meta])).toEqual([
      ['A note nobody reviewed', 'Seeds Library · unreviewed'], ['A note unclear', 'Seeds Library · its record says reviewed and drafted with AI'],
      ['A reviewed note', 'Seeds Library'], ['A note reviewed for guidance', 'Seeds Library'],
    ])
    expect(items[0]!.href).toBe('https://lib.example/api/2.json')
    expect(whyOf(items[0]!)).toBe('published as plain files')
  })
  it('a note whose public_use is not one of the framework\'s four words, or is held, is dropped', () => {
    expect(JSON.stringify(open().library!('seeds', 10))).not.toContain(M)
  })
  it('a library the snapshot does not hold gives nothing', () => { expect(open().library!('other', 10)).toEqual([]) })
  it('a name that reaches outside the folder is refused', () => { expect(() => open().library!('../records/x', 10)).toThrow() })
})

describe('in a portal file', () => {
  const instance = () => { const r = mkdtempSync(join(tmpdir(), 'portal-r-')); mkdirSync(join(r, 'private')); writeFileSync(join(r, 'kms.yaml'), 'portal: { people: private/people.yaml }\n'); writeFileSync(join(r, 'private', 'people.yaml'), 'people: []\n'); return r }
  const file = (b: string) => `portal: 2\nstarter: network\ntheme: plain\ncopy: { title: T, headline: H. }\nboards:\n${b}\n`
  const build = (b: string, index: ReturnType<typeof open>) => buildWall(instance(), parseWallConfig(file(b), 'x'), { fetch: (() => { throw new Error('no fetch') }) as unknown as typeof fetch, index })
  it('names the two sources', async () => {
    const w = await build('  - kind: record\n    source: { certified: { show: updates, limit: 5 } }\n  - kind: collections\n    source: { library: { name: seeds, limit: 5 } }', open())
    expect(w.boards.map(b => b.kind)).toEqual(['record', 'collections'])
  })
  it('a board whose snapshot has no such reading is left out, the rest builds', async () => {
    const w = await build('  - kind: record\n    source: { certified: { show: updates } }\n  - kind: collections\n    source: { library: { name: seeds } }', open({ certified: false }))
    expect(w.boards.map(b => b.kind)).toEqual(['collections'])
  })
  it('a key the source does not have stops the file', () => {
    expect(() => parseWallConfig(file('  - kind: record\n    source: { certified: { show: emails } }'), 'x')).toThrow('must be one of groups, updates')
    expect(() => parseWallConfig(file('  - kind: collections\n    source: { library: { name: ../x } }'), 'x')).toThrow()
  })
})
