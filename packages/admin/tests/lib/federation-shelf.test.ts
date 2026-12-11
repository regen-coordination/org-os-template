// The window's shelf (W1 Read): subjects across libraries, one subject's shelf with the lines between notes, honest
// dates, the reading's age, and "published lately". Pure: the same notes in give the same answer out.
import { describe, it, expect } from 'vitest'
import {
  SNAPSHOT_LIMITS, isLibraryNote, subjectOf, sourceOf, citesOf, honestDate, readingAge, theirNote, subjectsOf, shelfOf,
  latelyAcross,
} from '../../lib/federation/shelf.mjs'

const RIVER = 'did:plc:riverbend0000000000000000'
const ATLAS = 'did:plc:atlasseed0000000000000000'
const CE = 'org.riverbend.kb.claimEvidence'
const AE = 'org.atlas.kb.resource'
const NOW = new Date('2026-11-28T02:00:00Z')

const rec = (did: string, collection: string, rkey: string, value: Record<string, unknown>, firstSeen: string | null = null) =>
  ({ uri: `at://${did}/${collection}/${rkey}`, did, collection, rkey, cid: `bafy-${rkey}`, firstSeen, value: { $type: collection, maturity: 'reviewed', public_use: 'reviewed-for-explanation', ...value } })

const own = (slug: string, extra: Partial<Record<string, unknown>> = {}) => ({
  id: `claim-evidence/${slug}`, type: 'claim-evidence', slug, title: slug.replace(/-/g, ' '), lane: 'published', mark: null,
  atUri: null, updated: '2026-11-12', subject: 'funding-public-goods', source: null, cites: [], reviewFirst: false, ...extra,
})

describe('the limits', () => {
  it('warn past 2 days, stop past 14 (SNAPSHOT.md §4)', () => {
    expect(SNAPSHOT_LIMITS).toEqual({ warnDays: 2, stopDays: 14 })
  })
})

describe('isLibraryNote', () => {
  it('a note kms publishes carries maturity and public use; profiles, links and Certified records do not', () => {
    expect(isLibraryNote({ maturity: 'reviewed', public_use: 'reviewed-for-explanation', title: 'x' })).toBe(true)
    expect(isLibraryNote({ $type: 'org.orgosnetwork.profile', name: 'x' })).toBe(false)
    expect(isLibraryNote({ maturity: 'reviewed' })).toBe(false)
    expect(isLibraryNote({ maturity: '', public_use: 'x' })).toBe(false)
  })
})

describe('subjectOf', () => {
  it('the domain as spelled, trimmed; nothing for a missing or non-string one', () => {
    expect(subjectOf({ domain: ' funding-public-goods ' })).toBe('funding-public-goods')
    expect(subjectOf({ domain: 'Climate Finance/EU' })).toBe('Climate Finance/EU')
    expect(subjectOf({ domain: 42 })).toBeNull()
    expect(subjectOf({ domain: '  ' })).toBeNull()
    expect(subjectOf({})).toBeNull()
  })
})

describe('sourceOf', () => {
  it('provenance.origin first, normalised: https, the host lower-cased, no fragment, no trailing slash', () => {
    expect(sourceOf({ provenance: { origin: 'http://Example.org/report/#p2' } })).toBe('https://example.org/report')
    expect(sourceOf({ provenance: { origin: 'https://example.org/report' }, source_lineage: 'other' })).toBe('https://example.org/report')
  })
  it('else source_lineage, trimmed; a path keeps its case', () => {
    expect(sourceOf({ source_lineage: ' repos/X/extract.md ' })).toBe('repos/X/extract.md')
    expect(sourceOf({ provenance: { origin: '' }, source_lineage: 'repos/x/extract.md' })).toBe('repos/x/extract.md')
  })
  it('nothing when neither is a string', () => {
    expect(sourceOf({ provenance: 'x' })).toBeNull()
    expect(sourceOf({})).toBeNull()
  })
})

describe('citesOf', () => {
  it('every at:// address in related_resources and related_concepts, strings or objects’ uri, once each, in order', () => {
    const a = `at://${RIVER}/${CE}/a`
    const b = `at://${ATLAS}/${AE}/b`
    expect(citesOf({ related_resources: [a, 'plain words', { uri: b }], related_concepts: [a, 7] })).toEqual([a, b])
    expect(citesOf({ related_resources: 'not a list' })).toEqual([])
  })
})

describe('honestDate', () => {
  it('createdAt, else the review day, else the day the index first read it', () => {
    expect(honestDate({ createdAt: '2026-11-03T10:00:00.000Z', last_reviewed: '2026-09-20' }, null)).toEqual({ at: '2026-11-03T10:00:00.000Z', by: 'created' })
    expect(honestDate({ last_reviewed: '2026-09-20' }, '2026-11-21T06:00:00Z')).toEqual({ at: '2026-09-20', by: 'reviewed' })
    expect(honestDate({}, '2026-11-21T06:00:00Z')).toEqual({ at: '2026-11-21T06:00:00Z', by: 'first-read' })
    expect(honestDate({}, 'not a date')).toBeNull()
    expect(honestDate({}, null)).toBeNull()
  })
})

describe('readingAge', () => {
  it('whole days since the reading, and whether to warn or stop', () => {
    expect(readingAge('2026-11-27T06:00:00Z', NOW)).toEqual({ days: 0, state: 'fresh' })
    expect(readingAge('2026-11-26T01:00:00Z', NOW)).toEqual({ days: 2, state: 'fresh' })
    expect(readingAge('2026-11-23T01:25:50.057Z', NOW)).toEqual({ days: 5, state: 'warn' })
    expect(readingAge('2026-11-14T01:00:00Z', NOW)).toEqual({ days: 14, state: 'warn' })
    expect(readingAge('2026-11-10T00:00:00Z', NOW)).toEqual({ days: 18, state: 'stopped' })
  })
  it('unknown when there is no reading time, or it does not read', () => {
    expect(readingAge(null, NOW)).toEqual({ days: null, state: 'unknown' })
    expect(readingAge('yesterday', NOW)).toEqual({ days: null, state: 'unknown' })
  })
})

describe('theirNote', () => {
  it('the record as a shelf shows it: library, kind, title, honest date, source, cites, and a page only when it names an https one', () => {
    const r = rec(RIVER, CE, 'a', { title: 'Recurring funding over one-off grants', last_reviewed: '2026-11-03', provenance: { origin: 'https://example.org/r' }, commons_page: 'https://knowledge.example.org/r' })
    expect(theirNote(r, 'Riverbend Commons')).toEqual({
      uri: r.uri, did: RIVER, library: 'Riverbend Commons', kind: 'claim evidence', title: 'Recurring funding over one-off grants',
      date: { at: '2026-11-03', by: 'reviewed' }, source: 'https://example.org/r', cites: [], page: 'https://knowledge.example.org/r', subject: null, cid: 'bafy-a',
    })
    expect(theirNote(rec(RIVER, CE, 'b', { title: 't', commons_page: 'javascript:alert(1)' }), 'R').page).toBeNull()
  })
})

describe('subjectsOf', () => {
  const theirs = [
    theirNote(rec(RIVER, CE, 'a', { title: 'a', domain: 'carbon-markets' }), 'Riverbend Commons'),
    theirNote(rec(RIVER, CE, 'b', { title: 'b', domain: 'carbon-markets' }), 'Riverbend Commons'),
    theirNote(rec(ATLAS, AE, 'c', { title: 'c', domain: 'carbon-markets' }), 'Atlas Seed Cooperative'),
    theirNote(rec(ATLAS, AE, 'd', { title: 'd', domain: 'funding-public-goods' }), 'Atlas Seed Cooperative'),
    theirNote(rec(ATLAS, AE, 'e', { title: 'e' }), 'Atlas Seed Cooperative'),
  ]
  it('a subject the group holds comes before one only others hold, whatever the totals; libraries by count', () => {
    expect(subjectsOf([own('one')], theirs)).toEqual([
      { subject: 'funding-public-goods', own: 1, libraries: [{ name: 'Atlas Seed Cooperative', count: 1 }], total: 2 },
      { subject: 'carbon-markets', own: 0, libraries: [{ name: 'Riverbend Commons', count: 2 }, { name: 'Atlas Seed Cooperative', count: 1 }], total: 3 },
    ])
  })
  it('a note with no subject is on no shelf', () => {
    expect(subjectsOf([own('none', { subject: null })], []).length).toBe(0)
  })
})

describe('shelfOf', () => {
  const cited = rec(RIVER, CE, 'cited', { title: 'Recurring funding over one-off grants', domain: 'funding-public-goods', last_reviewed: '2026-11-03' })
  const shared = rec(ATLAS, AE, 'shared', { title: 'Running a matching round on a shoestring', domain: 'funding-public-goods', provenance: { origin: 'https://example.org/round-two-report' } }, '2026-11-21T06:00:00Z')
  const citesOurs = rec(ATLAS, AE, 'citesours', { title: 'Community bonds', domain: 'funding-public-goods', related_resources: ['at://did:plc:us/org.us.kb.claimEvidence/x'] }, '2026-11-15T06:00:00Z')
  const offShelf = rec(ATLAS, AE, 'off', { title: 'Elsewhere', domain: 'carbon-markets' })
  const theirs = [cited, shared, citesOurs, offShelf].map(r => theirNote(r, r.did === RIVER ? 'Riverbend Commons' : 'Atlas Seed Cooperative'))
  const yours = [
    own('why-we-stopped', { cites: [cited.uri], atUri: 'at://did:plc:us/org.us.kb.claimEvidence/x' }),
    own('matching-pools', { source: 'https://example.org/round-two-report', lane: 'draft' }),
    own('also-the-report', { source: 'https://example.org/round-two-report', lane: 'internal' }),
    own('elsewhere', { subject: 'carbon-markets' }),
  ]

  it('yours and theirs on the subject only; libraries by count, notes newest first', () => {
    const s = shelfOf('funding-public-goods', yours, theirs)
    expect(s.yours.map(n => n.slug)).toEqual(['why-we-stopped', 'matching-pools', 'also-the-report'])
    expect(s.theirs.map(t => [t.library, t.notes.map(n => n.title)])).toEqual([
      ['Atlas Seed Cooperative', ['Running a matching round on a shoestring', 'Community bonds']],
      ['Riverbend Commons', ['Recurring funding over one-off grants']],
    ])
  })

  it('cites from your note to theirs and from theirs to your published one; same source from your note, never between two of yours', () => {
    const s = shelfOf('funding-public-goods', yours, theirs)
    expect(s.lines).toEqual(expect.arrayContaining([
      { from: 'claim-evidence/why-we-stopped', to: cited.uri, kind: 'cites' },
      { from: citesOurs.uri, to: 'claim-evidence/why-we-stopped', kind: 'cites' },
      { from: 'claim-evidence/matching-pools', to: shared.uri, kind: 'same-source', source: 'https://example.org/round-two-report' },
      { from: 'claim-evidence/also-the-report', to: shared.uri, kind: 'same-source', source: 'https://example.org/round-two-report' },
    ]))
    expect(s.lines).toHaveLength(4)
  })

  it('no line between two notes of one library: a shelf shows where one library meets another (SHELVES.md)', () => {
    const one = rec(RIVER, CE, 'one', { title: 'one', domain: 'funding-public-goods', provenance: { origin: 'https://example.org/same' }, related_resources: [`at://${RIVER}/${CE}/two`] })
    const two = rec(RIVER, CE, 'two', { title: 'two', domain: 'funding-public-goods', provenance: { origin: 'https://example.org/same' } })
    const other = rec(ATLAS, AE, 'three', { title: 'three', domain: 'funding-public-goods', provenance: { origin: 'https://example.org/same' }, related_resources: [`at://${RIVER}/${CE}/two`] })
    const notes = [one, two, other].map(r => theirNote(r, r.did === RIVER ? 'Riverbend Commons' : 'Atlas Seed Cooperative'))
    const s = shelfOf('funding-public-goods', [], notes)
    const didOf = (uri: string) => uri.split('/')[2]
    expect(s.lines).toContainEqual({ from: other.uri, to: two.uri, kind: 'cites' })
    expect(s.lines.filter(l => l.kind === 'same-source')).toHaveLength(2)
    expect(s.lines.every(l => didOf(l.from) !== didOf(l.to))).toBe(true)
    expect(s.lines).toHaveLength(3)
  })

  it('a subject nobody holds is an empty shelf', () => {
    expect(shelfOf('no-such-subject', yours, theirs)).toEqual({ yours: [], theirs: [], lines: [] })
  })
})

describe('latelyAcross', () => {
  const libraryOf = (did: string) => (did === RIVER ? 'Riverbend Commons' : 'Atlas Seed Cooperative')
  it('no real order — every note reviewed the same day, none first read — says so and lists none', () => {
    const same = ['a', 'b', 'c'].map(k => rec(RIVER, CE, k, { title: k, last_reviewed: '2026-09-20' }))
    expect(latelyAcross(same, libraryOf)).toEqual({ ordered: false, items: [] })
  })
  it('createdAt, else firstSeen, newest first, at most the limit; a note with neither is left out', () => {
    const records = [
      rec(RIVER, CE, 'old', { title: 'old', last_reviewed: '2026-10-15' }),
      rec(ATLAS, AE, 'seen', { title: 'seen', last_reviewed: '2026-09-20' }, '2026-11-21T06:00:00Z'),
      rec(RIVER, CE, 'made', { title: 'made', createdAt: '2026-11-25T00:00:00Z' }),
      rec(ATLAS, AE, 'early', { title: 'early' }, '2026-11-20T06:00:00Z'),
    ]
    const got = latelyAcross(records, libraryOf, 2)
    expect(got.ordered).toBe(true)
    expect(got.items.map(i => i.title)).toEqual(['made', 'seen'])
    expect(got.items[1]!.library).toBe('Atlas Seed Cooperative')
    expect(latelyAcross(records, libraryOf, 5).items.map(i => i.title)).toEqual(['made', 'seen', 'early'])
  })

  it('a review day is not a publication day: notes reviewed on different days, none dated or first read, have no order', () => {
    // Today's commons: 57 notes reviewed 15 Oct, 205 on 19 Sep, 1,344 on 20 Sep, none with createdAt or firstSeen.
    const reviewed = [rec(RIVER, CE, 'a', { title: 'a', last_reviewed: '2026-10-15' }), rec(RIVER, CE, 'b', { title: 'b', last_reviewed: '2026-09-19' })]
    expect(latelyAcross(reviewed, libraryOf)).toEqual({ ordered: false, items: [] })
  })
})
