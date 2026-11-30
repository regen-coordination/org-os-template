// A review verdict (library L3, part C): what one member's answer about one note sets. One verdict, one note. Pure.
import { describe, expect, it } from 'vitest'
import { VERDICTS, answered, sittingOps, verdictSet } from '../../lib/workspace/review.mjs'
import { bornDraft } from '../../lib/workspace/loading.mjs'
import { checkInvariants } from '../../../toolkit-framework/src/invariants.mjs'

const AT = { by: 'member-b', day: '2026-11-28' }
const draft = { maturity: 'raw', ai_assisted: true, public_use: 'not-public-yet' }

describe('a verdict', () => {
  it('four of them, the last staging nothing', () => {
    expect(VERDICTS.map(v => v.id)).toEqual(['reviewed', 'source-linked', 'draft', 'not-ready'])
    expect(verdictSet('not-ready', AT)).toBeNull()
  })
  it('no answer clears the AI mark, Reviewed included: a note an agent drafted and a person checked says both', () => {
    for (const v of ['reviewed', 'source-linked', 'draft']) expect(verdictSet(v, AT), v).not.toHaveProperty('ai_assisted')
    for (const ai_assisted of [true, false, undefined]) for (const v of ['reviewed', 'source-linked']) expect({ ...draft, ai_assisted, ...verdictSet(v, AT) }.ai_assisted).toBe(ai_assisted)
  })
  it.each(['reviewed', 'source-linked', 'draft'])('%s: the maturity, and who answered; never its public use', id => {
    const set = verdictSet(id, AT)!
    expect(set).toMatchObject({ maturity: id, reviewed_by: 'member-b' })
    expect(set).not.toHaveProperty('public_use')
    expect(checkInvariants({ ...draft, ...set }).ok).toBe(true)
  })
  it('the day it was reviewed is only Reviewed’s: the field is public, and others read it as "reviewed on"', () => {
    expect(verdictSet('reviewed', AT)).toMatchObject({ last_reviewed: '2026-11-28' })
    for (const v of ['source-linked', 'draft']) expect(verdictSet(v, AT), v).not.toHaveProperty('last_reviewed')
  })
  // The walk of 29 Nov, stop 3: a draft is taken in as a raw lead, and a review that leaves it one closes put forward for good.
  it('says where the note now is: reviewed, traced to its source; a draft stays a raw lead', () => {
    expect(verdictSet('reviewed', AT)).toMatchObject({ lifecycle_state: 'human-reviewed' })
    expect(verdictSet('source-linked', AT)).toMatchObject({ lifecycle_state: 'source-linked' })
    expect(verdictSet('draft', AT)).not.toHaveProperty('lifecycle_state')
  })
  it('a draft taken in from loading, once reviewed, or traced and marked, breaks no rule when it is put forward; called a draft, it still does', () => {
    const PUT = { public_use: 'reviewed-for-explanation', maturity: 'reviewed' }
    const born = bornDraft({ title: 'T', claim: 'c' }, ['title', 'claim'])
    expect(checkInvariants({ ...born, ...PUT }).ok).toBe(false)
    expect(checkInvariants({ ...born, ...verdictSet('reviewed', AT), ...PUT }).violations).toEqual([])
    expect(checkInvariants({ ...born, ...verdictSet('source-linked', AT), public_use: 'source-linked-unreviewed' }).violations).toEqual([])
    expect(checkInvariants({ ...born, ...verdictSet('draft', AT), ...PUT }).ok).toBe(false)
  })
  it('refuses a verdict that is not one, and one nobody gives', () => {
    expect(() => verdictSet('constructor', AT)).toThrow(/not a verdict/)
    expect(() => verdictSet('reviewed', { by: ' ', day: AT.day })).toThrow(/a named person/)
  })
})

describe('a sitting’s change', () => {
  it('one op per note given a verdict, in the order read; a note left alone is not in it', () => {
    const ops = sittingOps([
      { record: 'knowledge:claim-evidence/a', verdict: 'reviewed' },
      { record: 'knowledge:resource/b', verdict: null },
      { record: 'knowledge:resource/c', verdict: 'not-ready' },
      { record: 'knowledge:resource/d', verdict: 'draft' },
    ], AT)
    expect(ops.map(o => [o.op, o.record, o.set.maturity])).toEqual([
      ['update', 'knowledge:claim-evidence/a', 'reviewed'], ['update', 'knowledge:resource/d', 'draft'],
    ])
  })
})

describe('a note somebody already answered, and nobody reviewed', () => {
  const ai = { ai_assisted: true, reviewed_by: 'member-b' }
  it('traced, or called a draft, by a named person', () => { for (const maturity of ['source-linked', 'draft']) expect(answered({ ...ai, maturity }), maturity).toBe(true) })
  it('not one an agent wrote and nobody answered, one drafted again, one withdrawn, one reviewed, or one with no name to the answer', () => {
    for (const o of [{ ai_assisted: true, maturity: 'source-linked' }, { ...ai, maturity: 'raw' }, { ...ai, maturity: 'held' }, { ...ai, maturity: 'reviewed' }, { ...ai, maturity: 'source-linked', reviewed_by: ' ' }, { ...ai, maturity: 'source-linked', reviewed_by: 3 }, {}])
      expect(answered(o), JSON.stringify(o)).toBe(false)
  })
})
