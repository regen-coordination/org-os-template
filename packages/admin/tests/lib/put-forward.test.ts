// Putting a note forward (the window, W2): its standing, read from the proposals ledger. Pure.
import { describe, it, expect } from 'vitest'
import { PUT_FORWARD_SET, addsBreach, isPutForward, mayPutForward, reviewBreaches, standingOf } from '../../lib/workspace/put-forward.mjs'
import { checkInvariants } from '../../../toolkit-framework/src/invariants.mjs'

const RECORD = 'knowledge:claim-evidence/why-we-stopped'
let n = 0
const proposal = (o: Record<string, unknown> = {}) => ({
  id: `p-${++n}`, title: 'Put forward: Why we stopped', author: 'member-a', classes: ['workspace', 'publication'], rules: [],
  state: 'open', opened: '2026-11-20T10:00:00Z', rev: 'r', events: [],
  ops: [{ op: 'update', record: RECORD, set: { ...PUT_FORWARD_SET } }], ...o,
})
const note = { lane: 'internal', atUri: null }

describe('the change', () => {
  it('is the Are.na change, and nothing else', () => {
    expect(PUT_FORWARD_SET).toEqual({ public_use: 'reviewed-for-explanation', maturity: 'reviewed' })
    expect(Object.isFrozen(PUT_FORWARD_SET)).toBe(true)
  })
})

describe('isPutForward', () => {
  it('an update on the note that sets public use or maturity, in the publication class', () => {
    expect(isPutForward(proposal(), RECORD)).toBe(true)
    expect(isPutForward(proposal({ ops: [{ op: 'update', record: RECORD, set: { maturity: 'reviewed' } }] }), RECORD)).toBe(true)
  })
  it('not an ordinary edit, not another note, not without the publication class', () => {
    expect(isPutForward(proposal({ ops: [{ op: 'update', record: RECORD, set: { title: 'Better' } }] }), RECORD)).toBe(false)
    expect(isPutForward(proposal({ ops: [{ op: 'update', record: 'knowledge:claim-evidence/other', set: { ...PUT_FORWARD_SET } }] }), RECORD)).toBe(false)
    expect(isPutForward(proposal({ classes: ['workspace'] }), RECORD)).toBe(false)
  })
})

describe('standingOf', () => {
  it('none, when nothing was put forward', () => {
    expect(standingOf([], RECORD, note)).toEqual({ state: 'none', proposal: null })
  })
  it('open: awaiting review, with the proposal', () => {
    const p = proposal()
    expect(standingOf([p], RECORD, note)).toEqual({ state: 'awaiting', proposal: { id: p.id, title: p.title, author: 'member-a', opened: p.opened, closed: null, reason: null } })
  })
  it('ratified: accepted until a run has put it out, then on the shelf', () => {
    const p = proposal({ state: 'ratified', closed: { at: '2026-11-22T10:00:00Z', by: 'steward-a' } })
    expect(standingOf([p], RECORD, { lane: 'published', atUri: null }).state).toBe('accepted')
    expect(standingOf([p], RECORD, { lane: 'internal', atUri: null }).state).toBe('accepted')
    const out = standingOf([p], RECORD, { lane: 'published', atUri: 'at://did:plc:us/org.us.kb.claimEvidence/x' })
    expect(out.state).toBe('on-the-shelf')
    expect(out.proposal!.closed).toBe('2026-11-22T10:00:00Z')
  })
  it('rejected: not accepted, with the last objection’s words, else the last comment’s, else none', () => {
    const events = [
      { id: 'e1', at: '2026-11-21T10:00:00Z', by: 'steward-a', kind: 'comment', text: 'Needs a source.' },
      { id: 'e2', at: '2026-11-21T11:00:00Z', by: 'steward-a', kind: 'object', text: 'Not ours to say yet.' },
      { id: 'e3', at: '2026-11-21T12:00:00Z', by: 'steward-a', kind: 'reject' },
    ]
    expect(standingOf([proposal({ state: 'rejected', events })], RECORD, note)).toMatchObject({ state: 'not-accepted', proposal: { reason: 'Not ours to say yet.' } })
    expect(standingOf([proposal({ state: 'rejected', events: events.filter(e => e.kind !== 'object') })], RECORD, note).proposal!.reason).toBe('Needs a source.')
    expect(standingOf([proposal({ state: 'rejected', events: [] })], RECORD, note).proposal!.reason).toBeNull()
  })
  it('withdrawn and expired', () => {
    expect(standingOf([proposal({ state: 'withdrawn' })], RECORD, note).state).toBe('withdrawn')
    expect(standingOf([proposal({ state: 'expired' })], RECORD, note).state).toBe('expired')
  })
  it('the newest put forward decides; an ordinary edit proposal on the note does not count', () => {
    const old = proposal({ state: 'withdrawn', opened: '2026-11-10T10:00:00Z' })
    const now = proposal({ state: 'open', opened: '2026-11-20T10:00:00Z' })
    const edit = proposal({ state: 'open', opened: '2026-11-25T10:00:00Z', ops: [{ op: 'update', record: RECORD, set: { title: 'x' } }] })
    expect(standingOf([now, old, edit], RECORD, note)).toMatchObject({ state: 'awaiting', proposal: { id: now.id } })
  })
})

describe('mayPutForward', () => {
  const none = { state: 'none' as const, proposal: null }
  it('any lane but published, the group’s own, nothing open or accepted', () => {
    expect(mayPutForward({ lane: 'internal', peer: null, reviewFirst: false }, none)).toBe(true)
    expect(mayPutForward({ lane: 'draft', peer: null, reviewFirst: false }, none)).toBe(true)
    expect(mayPutForward({ lane: 'awaiting', peer: null, reviewFirst: false }, none)).toBe(true)
    expect(mayPutForward({ lane: 'published', peer: null, reviewFirst: false }, none)).toBe(false)
    expect(mayPutForward({ lane: 'internal', peer: 'Hillside', reviewFirst: false }, none)).toBe(false)
    expect(mayPutForward({ lane: 'internal', peer: null, reviewFirst: false }, { state: 'awaiting', proposal: null })).toBe(false)
    expect(mayPutForward({ lane: 'internal', peer: null, reviewFirst: false }, { state: 'accepted', proposal: null })).toBe(false)
    expect(mayPutForward({ lane: 'internal', peer: null, reviewFirst: false }, { state: 'withdrawn', proposal: null })).toBe(true)
    expect(mayPutForward({ lane: 'internal', peer: null, reviewFirst: false }, { state: 'not-accepted', proposal: null })).toBe(true)
  })
  it('not a note a person has to review first', () => {
    for (const lane of ['internal', 'draft', 'awaiting']) expect(mayPutForward({ lane, peer: null, reviewFirst: true }, none)).toBe(false)
    expect(mayPutForward({ lane: 'awaiting', peer: null, reviewFirst: true }, { state: 'withdrawn', proposal: null })).toBe(false)
  })
})

describe('kms’s review rules, as the house reads them', () => {
  it('are kms’s own answer, for every mix of maturity, hand, public use and state', () => {
    for (const maturity of ['raw', 'draft', 'reviewed', 'held', undefined]) for (const ai_assisted of [true, false, undefined, 'true'])
      for (const public_use of ['not-public-yet', 'ok-with-caveat', 'reviewed-for-explanation', 'reviewed-for-guidance', undefined]) for (const lifecycle_state of ['raw-lead', 'extracted', 'human-reviewed', undefined]) {
        const o = { type: 'claim-evidence', maturity, ai_assisted, public_use, lifecycle_state }
        expect(reviewBreaches(o).length === 0, JSON.stringify(o)).toBe(checkInvariants(o).ok)
      }
  })
})

describe('addsBreach: what an edit would add against them', () => {
  const draft = { ai_assisted: true, maturity: 'raw' }
  it('an agent’s draft marked reviewed, either half', () => {
    expect(addsBreach(draft, { ...PUT_FORWARD_SET })).toMatch(/agent drafted/)
    expect(addsBreach(draft, { maturity: 'reviewed' })).toMatch(/agent drafted/)
    expect(addsBreach({ maturity: 'reviewed' }, { ai_assisted: true })).toMatch(/agent drafted/)
  })
  it('a raw note or a raw lead called reviewed-for-anything (the walk of 29 Nov: the route let three through)', () => {
    expect(addsBreach({ maturity: 'reviewed', ai_assisted: false, lifecycle_state: 'raw-lead' }, { ...PUT_FORWARD_SET })).toMatch(/raw lead/)
    expect(addsBreach({ maturity: 'raw' }, { public_use: 'reviewed-for-guidance' })).toMatch(/raw/)
    expect(addsBreach({ maturity: 'reviewed', public_use: 'reviewed-for-explanation' }, { lifecycle_state: 'raw-lead' })).toMatch(/raw lead/)
  })
  it('not when the same change puts it right, nor a note in none', () => {
    expect(addsBreach(draft, { ...PUT_FORWARD_SET, ai_assisted: false })).toBeNull()
    expect(addsBreach({ maturity: 'raw', lifecycle_state: 'raw-lead' }, { ...PUT_FORWARD_SET, lifecycle_state: 'human-reviewed' })).toBeNull()
    expect(addsBreach({ maturity: 'raw' }, { ...PUT_FORWARD_SET })).toBeNull()
  })
  it('a note already in breach can be edited, and put right, but not given another', () => {
    const bad = { ai_assisted: true, maturity: 'reviewed' }
    for (const set of [{ title: 'Better' }, { maturity: 'draft' }, { ai_assisted: false }]) expect(addsBreach(bad, set), JSON.stringify(set)).toBeNull()
    expect(addsBreach({ ...bad, lifecycle_state: 'raw-lead' }, { public_use: 'reviewed-for-guidance' })).toMatch(/raw lead/)
  })
})
