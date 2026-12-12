import { describe, expect, it } from 'vitest'
import { admit, cardOf, markOf } from '../../server/portal/v2/membrane.ts'

/** Luiz, 2 Dec 2026 (spec 2026-11-29-portal-screen-design §12, 6): a note nobody reviewed says so, whether or not an AI drafted it.
 *  A reviewed note drafted with AI still says both; a reviewed note nobody's AI drafted says nothing. Every name is invented. */
const BOTH = 'its record says reviewed and drafted with AI', DAY = '2026-11-20', KB = 'xyz.example.kb.encyclopediaEntry'
const member = { name: 'Valley Commons', did: 'did:plc:bbbbbbbbbbbbbbbbbbbbbbbb' }
const rec = (record: Record<string, unknown>) => ({ member, collection: KB, uri: `at://x/${KB}/1`, record: { title: 'Local nodes', public_use: 'reviewed-for-explanation', ...record } })
const reviewed = { maturity: 'reviewed', last_reviewed: DAY }

describe('a note nobody reviewed says so, AI or not', () => {
  it('the mark itself', () => {
    for (const use of [undefined, 'ok-with-caveat', 'reviewed-for-explanation', 'reviewed-for-guidance']) {
      expect(markOf(use, false, false), String(use)).toBe('unreviewed')
      expect(markOf(use, true, false), String(use)).toBe('unreviewed')
      expect(markOf(use, true, true), String(use)).toBe(BOTH)
      expect(markOf(use, false, true), String(use)).toBeUndefined()
    }
    for (const [ai, review] of [[false, false], [false, true], [true, false], [true, true]] as const) expect(markOf('source-linked-unreviewed', ai, review)).toBe('unreviewed')
  })

  it('read from the network index: a note with no review a reader can see', () => {
    for (const r of [{}, { maturity: 'draft', last_reviewed: DAY }, { maturity: 'reviewed' }, { last_reviewed: DAY }, { ai_assisted: false }]) {
      expect((admit('published to the index', rec(r)) as { meta?: string }).meta, JSON.stringify(r)).toBe('Valley Commons · unreviewed')
      expect(cardOf(admit('a note of a collection', rec(r))!)?.review, JSON.stringify(r)).toBe('unreviewed')
    }
    expect((admit('published to the index', rec(reviewed)) as { meta?: string }).meta).toBe('Valley Commons')
    expect((admit('published to the index', rec({ ...reviewed, ai_assisted: true })) as { meta?: string }).meta).toBe(`Valley Commons · ${BOTH}`)
    expect(cardOf(admit('a note of a collection', rec(reviewed))!)).toMatchObject({ review: 'its record says reviewed', reviewed: DAY })
  })

  it('read from a library’s own files: the reading’s word, and nothing said is no review', () => {
    const plain = (o: object) => (admit('published as plain files', { publicUse: 'reviewed-for-explanation', short: { title: 'T', link: 'https://l.example/1', group: 'L' }, ...o }) as { meta?: string }).meta
    for (const o of [{}, { review: 'unreviewed' }, { aiAssisted: false }, { maturity: 'reviewed' }, { review: 'reviewed' }]) expect(plain(o), JSON.stringify(o)).toBe('L · unreviewed')
    expect(plain({ review: 'reviewed', maturity: 'reviewed' })).toBe('L')
    expect(plain({ review: 'reviewed', maturity: 'reviewed', aiAssisted: true })).toBe(`L · ${BOTH}`)
  })

  it('a group’s own library: both records are asked, as for the AI mark', () => {
    const n = (o: object) => ({ id: 'n1', title: 'A note', public_use: 'reviewed-for-explanation', ai_assisted: false, ...o })
    const own = (note: object, home: object) => (admit('this group’s own library', { note: n(note), home: n(home) }) as { meta?: string; date?: string })
    for (const [note, home] of [[{}, {}], [{ maturity: 'draft', last_reviewed: DAY }, { maturity: 'draft', last_reviewed: DAY }], [reviewed, {}], [{}, reviewed]]) {
      expect(own(note, home).meta, JSON.stringify([note, home])).toBe('unreviewed')
      expect(own(note, home).date, JSON.stringify([note, home])).toBeUndefined()
    }
    expect(own(reviewed, reviewed)).toMatchObject({ date: DAY })
    expect(own(reviewed, reviewed).meta).toBeUndefined()
  })
})
