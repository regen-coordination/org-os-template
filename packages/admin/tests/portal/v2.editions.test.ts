import { createHash } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { admit, cardOf } from '../../server/portal/v2/membrane.ts'
import { openIndex } from '../../server/portal/v2/sources/index.ts'
import { mkdtempSync } from './made.ts'

/** The types have two editions (AT 4a, R1 and A8): a page reads a note of either, and draws the same of both. Every name is invented. */
const A = 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa', KB = 'example.invented.kb', member = { name: 'Seed Library', did: A }
const ONE = { title: 'Seed in shade', public_use: 'reviewed-for-explanation', maturity: 'reviewed', last_reviewed: '2026-03-09', domain: 'seed-keeping', url: 'https://example.org/shade', provenance: { origin: 'https://book.example/1' } }
const TWO = { title: 'Seed in shade', publicUse: 'reviewed-for-explanation', maturity: 'reviewed', lastReviewed: '2026-03-09T00:00:00.000Z', subjects: ['seed-keeping'], url: 'https://example.org/shade', provenance: { origin: 'https://book.example/1' } }
const raw = (record: object, type = 'resource') => ({ member, collection: `${KB}.${type}`, uri: 'at://x', record: record as Record<string, unknown> })
const WHYS = ['published to the index', 'on the account', 'a note of a collection'] as const
const drawn = (record: object) => WHYS.map(why => { const i = admit(why, raw(record)); return i && { i: { ...i }, card: cardOf(i) } })

describe('a note in either edition of the types', () => {
  it('is drawn the same: its title, its subject, its review and its day, its address and its card', () => {
    const one = drawn(ONE), two = drawn(TWO)
    expect(two).toEqual(one)
    expect(one[0]!.i).toEqual({ title: 'resource', text: 'Seed in shade', meta: 'Seed Library', date: '2026-03-09', href: 'https://example.org/shade' })
    expect(one[2]!.i).toMatchObject({ title: 'Seed in shade', shelf: 'seed keeping', date: '2026-03-09', noteKind: 'site', href: 'https://example.org/shade' })
    expect(one[2]!.card).toMatchObject({ subject: 'seed keeping', reviewed: '2026-03-09', from: { host: 'book.example', href: 'https://book.example/1' } })
  })
  it('its AI mark, its missing review and its caveat are said the same', () => {
    expect(drawn({ ...TWO, aiAssisted: true })).toEqual(drawn({ ...ONE, ai_assisted: true }))
    expect(drawn({ ...TWO, aiAssisted: true })[0]!.i.meta).toBe('Seed Library · its record says reviewed and drafted with AI')
    const { lastReviewed: _d, ...undated } = TWO, { last_reviewed: _e, ...plain } = ONE
    expect(drawn({ ...undated, createdAt: '2026-05-01T10:00:00.000Z' })).toEqual(drawn({ ...plain, createdAt: '2026-05-01T10:00:00.000Z' }))
    expect(drawn({ ...undated })[0]!.i.meta).toBe('Seed Library · unreviewed')
    const c = { caveat: 'Figures from one farm.' }
    expect(drawn({ ...TWO, publicUse: 'ok-with-caveat', ...c })).toEqual(drawn({ ...ONE, public_use: 'ok-with-caveat', ...c }))
  })
  it('the rules hold in the second: held, not for the public, or to ask before, it is not drawn', () => {
    for (const o of [{ maturity: 'held' }, { publicUse: 'internal-only' }, { publicUse: undefined }, { publicUse: 'ok-with-caveat', caveat: 'Ask us before you share it.' }]) expect(drawn({ ...TWO, ...o }), JSON.stringify(o)).toEqual([null, null, null])
  })
  it('a record that says both editions is not drawn, the two agreeing or not', () => {
    for (const u of ['reviewed-for-explanation', 'ok-with-caveat']) expect(drawn({ ...TWO, public_use: u })).toEqual([null, null, null])
  })
  it('the old spelling of the AI mark in a new record is not lost, and an old day of review there counts for nothing', () => {
    expect(drawn({ ...TWO, ai_assisted: true })[0]!.i.meta).toBe('Seed Library · its record says reviewed and drafted with AI')
    const { lastReviewed: _d, ...undated } = TWO
    expect(drawn({ ...undated, last_reviewed: '2026-03-09' })[0]!.i.meta).toBe('Seed Library · unreviewed')
  })
})

describe('an index that holds both', () => {
  const index = (values: object[]) => {
    const dir = mkdtempSync(join(tmpdir(), 'portal-ed-')), text = JSON.stringify({ collection: `${KB}.claimEvidence`, records: values.map((value, i) => ({ uri: `at://${A}/${KB}.claimEvidence/${i}`, did: A, value })) })
    mkdirSync(join(dir, 'records')); writeFileSync(join(dir, 'records', 'n.json'), text)
    writeFileSync(join(dir, 'snapshot.json'), JSON.stringify({ readAt: new Date().toISOString(), accounts: [{ name: 'Seed Library', did: A }], files: { 'records/n.json': createHash('sha256').update(text).digest('hex') } }))
    return openIndex(dir)
  }
  it('counts a subject once, finds both notes by it, and puts them in the order of their days', () => {
    const r = index([ONE, { ...TWO, title: 'Newer', lastReviewed: '2026-04-02T00:00:00.000Z' }, { ...TWO, title: 'Both', public_use: 'reviewed-for-explanation' }])
    expect(r('knows', { limit: 5 }).map(i => [i.title, i.text])).toEqual([['seed keeping', '2 notes']])
    expect(r('notes', { limit: 5, subject: 'seed-keeping' }).map(i => i.text)).toEqual(['Newer', 'Seed in shade'])
    expect(r('collections', { limit: 5 }).map(i => i.shelf)).toEqual(['seed keeping', 'seed keeping'])
  })
})
