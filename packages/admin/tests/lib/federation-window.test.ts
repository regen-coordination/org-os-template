// The member's window (the Network page): the pure readings of the network index's records. Words from the org's own
// profile, the records that touch them, the newest records from linked accounts, needs and offers that meet the org's
// own, and the network profile drafted from its federation file. Deterministic: same records in, same order out.
import { describe, it, expect } from 'vitest'
import {
  termsOf, recordKind, recordTitle, recordDate, touching, lately, meeting, draftProfile, profileWords, WINDOW_LIMITS,
} from '../../lib/federation/window.mjs'
import { PROFILE_NSID } from '../../lib/federation/links.mjs'

const COMMONS = 'did:plc:commons00000000000000000'
const COOP = 'did:plc:coop0000000000000000000a'
const SELF = 'did:plc:self0000000000000000000a'
const KB = 'xyz.regencoordination.kb'

let n = 0
const rec = (did: string, collection: string, value: Record<string, unknown>, rkey = `r${++n}`) =>
  ({ uri: `at://${did}/${collection}/${rkey}`, did, collection, rkey, cid: `bafy${rkey}`, value: { $type: collection, ...value } })

describe('profile words', () => {
  it('splits, lowercases, drops accents, short and common words, folds a plural, keeps the first spelling once', () => {
    const t = termsOf(['Bioregional finance, and Cooperative systems.', 'Systems of the Penedès; finance'])
    expect(t.map(x => x.word)).toEqual(['bioregional', 'finance', 'cooperative', 'systems', 'penedes'])
    expect(t.find(x => x.word === 'systems')!.stem).toBe('system')
  })

  it('reads the public description, the tagline and the listed topics; the internal description only without a public one', () => {
    expect(profileWords({ public_description: 'Bioregional finance', short_description: 'internal unit words', tagline: 'Commons care', topics: ['seed banks', 7] }))
      .toEqual(['Bioregional finance', 'Commons care', 'seed banks'])
    expect(profileWords({ short_description: 'Cooperative housing' })).toEqual(['Cooperative housing'])
    expect(profileWords({})).toEqual([])
  })
})

describe('a record, as the page names it', () => {
  it('its kind from its collection: the known ones in words, the rest de-camelled', () => {
    expect(recordKind(`${KB}.claimEvidence`)).toBe('claim with evidence')
    expect(recordKind(`${KB}.encyclopediaEntry`)).toBe('encyclopedia entry')
    expect(recordKind('app.certified.actor.organization')).toBe('Certified profile')
    expect(recordKind('org.hypercerts.context.attachment')).toBe('Certified update')
    expect(recordKind('org.orgosnetwork.need')).toBe('need')
  })

  it('its title: title, else name, else the claim or text cut at a word, else null', () => {
    expect(recordTitle({ title: 'A', name: 'B' })).toBe('A')
    expect(recordTitle({ name: 'B' })).toBe('B')
    expect(recordTitle({ claim: 'word '.repeat(60) })!.length).toBeLessThanOrEqual(141)
    expect(recordTitle({ claim: 'word '.repeat(60) })!.endsWith('…')).toBe(true)
    expect(recordTitle({ urls: [] })).toBeNull()
  })

  it('its date: createdAt, else last_reviewed; nothing else', () => {
    expect(recordDate({ createdAt: '2026-05-31T10:39:58.832Z', last_reviewed: '2026-09-20' })).toEqual({ at: '2026-05-31T10:39:58.832Z', by: 'created' })
    expect(recordDate({ last_reviewed: '2026-09-20' })).toEqual({ at: '2026-09-20', by: 'reviewed' })
    for (const maturity of ['reviewed', 'field-informed', 'pattern-generating']) expect(recordDate({ last_reviewed: '2026-09-20', ai_assisted: true, maturity, public_use: 'ok-with-caveat' })).toEqual({ at: '2026-09-20', by: 'reviewed-ai' })
    for (const not of [{ maturity: 'source-linked' }, { maturity: 'draft' }, {}, { maturity: 'reviewed', public_use: 'source-linked-unreviewed' }, { maturity: 'reviewed', last_reviewed: '2999-01-01' }, { maturity: 'reviewed', last_reviewed: '2026-02-31' }]) expect(recordDate({ last_reviewed: '2026-09-20', ai_assisted: true, ...not }), JSON.stringify(not)).toBeNull()
    expect(recordDate({ last_reviewed: '2026-09-20', ai_assisted: 'true' })).toEqual({ at: '2026-09-20', by: 'reviewed' })
    expect(recordDate({ createdAt: '2026-11-02T08:00:00.000Z', last_reviewed: '2026-09-20', ai_assisted: true })).toMatchObject({ by: 'created' })
    expect(recordDate({ last_reviewed: 'soon' })).toBeNull()
    expect(recordDate({})).toBeNull()
  })
})

describe('touching: records whose words meet the profile words', () => {
  const records = [
    rec(COMMONS, `${KB}.signal`, { title: 'Regenerative finance on Celo', last_reviewed: '2026-09-20' }, 'a'),
    rec(COMMONS, `${KB}.claimEvidence`, { title: 'Bioregional financing facilities', claim: 'Three bioregional objectives and regenerative finance.', last_reviewed: '2026-09-19' }, 'b'),
    rec(COMMONS, `${KB}.resource`, { title: 'Regenerative everything', last_reviewed: '2026-09-21' }, 'c'),
    rec(COMMONS, `${KB}.resource`, { title: 'Unrelated garden tools', last_reviewed: '2026-09-22' }, 'd'),
    rec(COMMONS, `${KB}.resource`, { title: 'Regenerative tools', domain: 'bioregional-practice', last_reviewed: '2026-09-18' }, 'e'),
    rec(SELF, `${KB}.resource`, { title: 'Our own bioregional finance note', last_reviewed: '2026-09-30' }, 'f'),
    rec(COOP, 'org.orgosnetwork.link', { subject: SELF, relation: 'peerOf', createdAt: '2026-11-01T00:00:00.000Z' }, 'g'),
  ]
  const terms = termsOf(['Regenerative bioregional finance'])

  it('scores rare words above common ones, the title above the body; ties by date, then uri', () => {
    const got = touching(records, terms, { exclude: [SELF] })
    expect(got.map(t => t.record.rkey)).toEqual(['b', 'a', 'e', 'c'])
    expect(got[0]!.why).toEqual(['bioregional', 'finance', 'regenerative'])
  })

  it("leaves out the org's own records, network bookkeeping, and records that meet no word", () => {
    const got = touching(records, terms, { exclude: [SELF] }).map(t => t.record.rkey)
    expect(got).not.toContain('f')
    expect(got).not.toContain('g')
    expect(got).not.toContain('d')
  })

  it('gives the same order for the same records in any order, and stops at the limit', () => {
    const a = touching(records, terms, { exclude: [SELF] }).map(t => t.record.uri)
    const b = touching([...records].reverse(), terms, { exclude: [SELF] }).map(t => t.record.uri)
    expect(b).toEqual(a)
    expect(touching(records, terms, { exclude: [SELF], limit: 2 })).toHaveLength(2)
    expect(WINDOW_LIMITS.touches).toBe(5)
  })

  it('no profile words, no records: nothing', () => {
    expect(touching(records, [], {})).toEqual([])
    expect(touching([], terms, {})).toEqual([])
  })
})

describe('lately: the newest records from linked accounts', () => {
  const records = [
    rec(COMMONS, `${KB}.signal`, { title: 'Old', last_reviewed: '2026-09-01' }, 'old'),
    rec(COMMONS, `${KB}.signal`, { title: 'Tie B', last_reviewed: '2026-09-20' }, 'tie-b'),
    rec(COMMONS, `${KB}.signal`, { title: 'Tie A', last_reviewed: '2026-09-20' }, 'tie-a'),
    rec(COOP, 'org.hypercerts.context.attachment', { title: 'Planting done', createdAt: '2026-11-02T08:00:00.000Z' }, 'cert'),
    rec(COOP, 'org.orgosnetwork.profile', { name: 'Coop', createdAt: '2026-11-03T08:00:00.000Z' }, 'self'),
    rec(COMMONS, `${KB}.signal`, { title: 'Undated' }, 'undated'),
    rec(SELF, `${KB}.signal`, { title: 'Ours', createdAt: '2026-11-05T00:00:00.000Z' }, 'ours'),
  ]

  it('by the date each record gives itself, newest first; ties by uri; undated last; profiles and links left out', () => {
    expect(lately(records, [COMMONS, COOP]).map(r => r.rkey)).toEqual(['cert', 'tie-a', 'tie-b', 'old', 'undated'])
  })

  it('only the linked accounts, and at most the limit', () => {
    expect(lately(records, [COOP]).map(r => r.rkey)).toEqual(['cert'])
    expect(lately(records, [])).toEqual([])
    expect(lately(records, [COMMONS], { limit: 2 }).map(r => r.rkey)).toEqual(['tie-a', 'tie-b'])
  })
})

describe('meeting: needs and offers that meet the org’s own', () => {
  const need = (did: string, v: Record<string, unknown>, k: string) => rec(did, 'org.orgosnetwork.need', { createdAt: '2026-11-22T10:00:00.000Z', ...v }, k)
  const offer = (did: string, v: Record<string, unknown>, k: string) => rec(did, 'org.orgosnetwork.offer', { createdAt: '2026-11-22T10:00:00.000Z', ...v }, k)
  const records = [
    need(SELF, { title: 'Facilitators for a bioregional funding round', text: 'Spring 2027.', category: 'events-and-gathering' }, 'n1'),
    offer(SELF, { title: 'A cooperative space for gatherings', text: 'In Barcelona.', category: 'land-and-place' }, 'o1'),
    offer(COMMONS, { title: 'Round design and facilitation', text: 'From four bioregional rounds.', category: 'knowledge-and-research' }, 'o2'),
    need(COOP, { title: 'A host for our spring gathering', text: 'Somewhere with a space.', category: 'land-and-place' }, 'n2'),
    need(COOP, { title: 'Seed storage advice', text: 'Cold rooms.', category: 'tools-and-tech' }, 'n3'),
    offer(COOP, { title: 'Bioregional facilitation', text: 'Met already.', status: 'closed' }, 'o3'),
  ]

  it('pairs your need with their offer and your offer with their need, by category or shared words; closed ones never', () => {
    const got = meeting(records, SELF)
    expect(got.map(m => `${m.side}:${m.mine.rkey}>${m.theirs.rkey}`)).toEqual(['offer:o1>n2', 'need:n1>o2'])
    expect(got[0]!.why).toContain('same area')
    expect(got[1]!.why).toEqual(expect.arrayContaining(['bioregional']))
  })

  it('nothing of your own, or no DID: no pairs, even when others publish needs and offers', () => {
    expect(meeting(records.filter(r => r.did !== SELF), SELF)).toEqual([])
    expect(meeting(records, null)).toEqual([])
  })
})

describe('draftProfile: the network profile from the federation file', () => {
  const NOW = '2026-11-26T12:00:00.000Z'

  it('name, public description, a public homepage, the networks, the Certified profile by reference, createdAt', () => {
    const r = draftProfile({
      identity: { name: 'Fixture Coop', public_description: 'Bioregional finance.', short_description: 'internal', url: 'https://fixture.example.org' },
      networks: [{ hub: COMMONS, name: 'Mesh' }],
      certified: { uri: `at://${SELF}/app.certified.actor.organization/self`, cid: 'bafycert' },
      now: NOW,
    })
    expect(r).toEqual({
      $type: PROFILE_NSID, name: 'Fixture Coop', description: 'Bioregional finance.', homepage: 'https://fixture.example.org',
      networks: [{ hub: COMMONS, name: 'Mesh' }], certifiedProfile: { uri: `at://${SELF}/app.certified.actor.organization/self`, cid: 'bafycert' },
      createdAt: NOW,
    })
  })

  it('leaves out what it has no public value for; never the internal description when a public one exists; a local url is no homepage', () => {
    const r = draftProfile({ identity: { slug: 'fixture-coop', url: 'http://localhost:4680' }, networks: [], certified: null, now: NOW })
    expect(r).toEqual({ $type: PROFILE_NSID, name: 'fixture-coop', networks: [], createdAt: NOW })
  })
})
