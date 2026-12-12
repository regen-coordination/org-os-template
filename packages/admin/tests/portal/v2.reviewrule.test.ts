import { describe, expect, it } from 'vitest'
import { admit } from '../../server/portal/v2/membrane.ts'

// The review rule (product orchestrator, 29 Nov 2026, 21:31 and 21:33 UTC; LD-2026-065 item 2, LD-2026-066): the AI mark is never cleared. A
// reader calls a note drafted with AI reviewed only where it has a review's maturity AND the day, and then says both; anything
// else drafted with AI is unreviewed. The name is the library's own to check: it is never public. Names are invented.
const BOTH = 'its record says reviewed and drafted with AI', DAY = '2026-11-20'
const REVIEWS = ['reviewed', 'field-informed', 'pattern-generating'], OTHERS = [undefined, 'raw', 'draft', 'source-linked', 'Reviewed', '', 7, ['reviewed']]
const FUTURE = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10), TODAY = new Date().toISOString().slice(0, 10)
const NO_DAY = [undefined, '', 'soon', '2026-13-45', 20261120, null, '2026-02-30', '2025-02-29', '2026-04-31T10:00:00Z', FUTURE, `${FUTURE}T00:00:00Z`]
const account = (o: object) => admit('published to the index', { member: { name: 'Seed Library', did: 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa' }, collection: 'xyz.example.kb.resource', uri: 'at://x', record: { title: 'A note', public_use: 'reviewed-for-explanation', createdAt: '2026-11-01T00:00:00Z', ...o } } as never)
const own = (home: object, pub: object = home) => admit('this group’s own library', { note: { title: 'A note', public_use: 'reviewed-for-explanation', ...pub }, home: { public_use: 'reviewed-for-explanation', ...home }, href: 'https://lib.example/1' } as never)
const plain = (o: object) => admit('published as plain files', { short: { title: 'A note', group: 'Seed Library', link: 'https://lib.example/1', date: null, dateKind: null }, publicUse: 'reviewed-for-explanation', ...o } as never)
const mark = (x: { meta?: string } | null) => (x!.meta ?? '').replace(/^Seed Library( · )?/, '')

describe('a note read from an account', () => {
  it.each(REVIEWS)('drafted with AI, %s, with the day: it says both', maturity => { expect(mark(account({ ai_assisted: true, maturity, last_reviewed: DAY }))).toBe(BOTH) })
  it.each(NO_DAY.map(d => [JSON.stringify(d), d]))('drafted with AI, reviewed, its day being %s: unreviewed', (_n, last_reviewed) => { expect(mark(account({ ai_assisted: true, maturity: 'reviewed', last_reviewed }))).toBe('unreviewed') })
  it.each(OTHERS.map(m => [JSON.stringify(m), m]))('drafted with AI, its maturity being %s, with the day: unreviewed', (_n, maturity) => { expect(mark(account({ ai_assisted: true, maturity, last_reviewed: DAY }))).toBe('unreviewed') })
  it.each([DAY, `${DAY}T10:00:00.000Z`, TODAY, '2024-02-29'])('%s is a day', last_reviewed => { expect(mark(account({ ai_assisted: true, maturity: 'reviewed', last_reviewed }))).toBe(BOTH) })
  it('a name changes nothing, and is on no page', () => { const x = account({ ai_assisted: true, maturity: 'reviewed', reviewed_by: 'Zed Quillon' }); expect(mark(x)).toBe('unreviewed'); expect(JSON.stringify(x)).not.toContain('Quillon'); expect(mark(account({ ai_assisted: true, maturity: 'reviewed', last_reviewed: DAY, reviewed_by: 'Zed Quillon' }))).toBe(BOTH) })
  it('its own word that it is unreviewed stands over both', () => { expect(mark(account({ ai_assisted: true, maturity: 'reviewed', last_reviewed: DAY, public_use: 'source-linked-unreviewed' }))).toBe('unreviewed') })
  // Luiz, 2 Dec 2026 (spec §12, 6): a note nobody reviewed says so, AI or not; a reviewed one nobody's AI drafted says nothing
  it.each([undefined, false])('not drafted with AI (%s): unreviewed unless reviewed, with the day', ai_assisted => { for (const o of [{}, { maturity: 'raw' }, { maturity: 'reviewed' }, { last_reviewed: DAY }]) expect(mark(account({ ai_assisted, ...o })), JSON.stringify(o)).toBe('unreviewed'); expect(mark(account({ ai_assisted, maturity: 'reviewed', last_reviewed: DAY }))).toBe('') })
})

describe('a note of the group’s own library', () => {
  const R = { maturity: 'reviewed', last_reviewed: DAY }
  it.each(REVIEWS)('drafted with AI, %s, with the day, in both records: it says both, and shows no day of review', maturity => { const x = own({ ai_assisted: true, maturity, last_reviewed: DAY })!; expect(x.meta).toBe(BOTH); expect(x.date).toBeUndefined() })
  it.each([['the home record has no day', { ai_assisted: true, maturity: 'reviewed' }, { ai_assisted: true, ...R }], ['the public copy has no day', { ai_assisted: true, ...R }, { ai_assisted: true, maturity: 'reviewed' }], ['the home record is a draft', { ai_assisted: true, maturity: 'draft', last_reviewed: DAY }, { ai_assisted: true, ...R }], ['the public copy is a draft', { ai_assisted: true, ...R }, { ai_assisted: true, maturity: 'draft', last_reviewed: DAY }], ['neither was reviewed', { ai_assisted: true, maturity: 'raw' }, { ai_assisted: true, maturity: 'raw' }]])('drafted with AI and %s: unreviewed', (_n, home, pub) => { expect(own(home, pub)!.meta).toBe('unreviewed') })
  it.each([['the home record', { ai_assisted: true, ...R }, R], ['the public copy', R, { ai_assisted: true, ...R }]])('the AI mark in only %s is enough', (_n, home, pub) => { expect(own(home, pub)!.meta).toBe(BOTH) })
  it('not drafted with AI and reviewed: its day, and no mark', () => { const x = own(R)!; expect(x.meta).toBeUndefined(); expect([x.date, x.dated]).toEqual([DAY, 'reviewed']) })
})

describe('a note the network’s reading took from a library’s files', () => {
  it.each(REVIEWS)('drafted with AI, %s, which the reading calls unclear: it says both', maturity => { expect(mark(plain({ aiAssisted: true, maturity, review: 'unclear' }))).toBe(BOTH) })
  it.each(REVIEWS)('drafted with AI, %s, which the reading calls reviewed: both, never reviewed alone, and no day of review', maturity => { const x = plain({ aiAssisted: true, maturity, review: 'reviewed', short: { title: 'A note', group: 'Seed Library', link: 'https://lib.example/1', date: DAY, dateKind: 'reviewed' } })!; expect(mark(x)).toBe(BOTH); expect(x.dated).toBeUndefined() })
  it.each(['unreviewed', undefined, 'another word', 7])('drafted with AI, which the reading calls %s: unreviewed', review => { expect(mark(plain({ aiAssisted: true, maturity: 'reviewed', review }))).toBe('unreviewed') })
  it.each(['draft', undefined])('drafted with AI, its maturity being %s: unreviewed, whatever the reading calls it', maturity => { for (const review of ['unclear', 'reviewed']) expect(mark(plain({ aiAssisted: true, maturity, review }))).toBe('unreviewed') })
  it.each(['another word', 'Reviewed', 'reviewed ', '', 7, null, ['reviewed'], {}])('a word of review it does not know (%j) is unreviewed, with the AI mark or without, and no day of it is a review’s', review => { for (const aiAssisted of [true, false, undefined]) { const x = plain({ aiAssisted, maturity: 'reviewed', review, short: { title: 'A note', group: 'Seed Library', link: 'https://lib.example/1', date: DAY, dateKind: 'reviewed' } })!; expect(mark(x), String(aiAssisted)).toBe('unreviewed'); expect(x.dated).toBeUndefined() } })
  it('an older reading that calls it unclear and has no AI mark still says both', () => { expect(mark(plain({ review: 'unclear' }))).toBe(BOTH) })
  it('not drafted with AI: unreviewed unless the reading calls it reviewed (spec §12, 6)', () => { expect(mark(plain({ aiAssisted: false, maturity: 'reviewed', review: 'reviewed' }))).toBe(''); for (const review of ['unreviewed', undefined]) expect(mark(plain({ aiAssisted: false, maturity: 'reviewed', review })), String(review)).toBe('unreviewed') })
  it('its own word that it is unreviewed stands over both', () => { expect(mark(plain({ aiAssisted: true, maturity: 'reviewed', review: 'unclear', publicUse: 'source-linked-unreviewed' }))).toBe('unreviewed') })
})
