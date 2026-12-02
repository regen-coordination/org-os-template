/** What a proposal's words take of an agent's note, asked of the function itself where the doors' walk (words-said.test.ts) does
 *  not reach: a member whose kind cannot be read, an edit that names the field with another value, and an edit loaded back to be
 *  revised that says more, or other, than its words take again by themselves (the breaks of round two's newest code, 2 Dec). */
import { describe, expect, it } from 'vitest'
import { asAsked, saysItAll, withoutWhatGoes, wordsTake } from '../../../lib/workspace/words-take.mjs'
import { sayingWhatGoesOf } from '../../../server/knowledge/only-a-person.ts'

const AGENTS = { title: 'T', claim: 'Old words.', ai_assisted: true }
const REVIEWED = { ...AGENTS, maturity: 'reviewed', lifecycle_state: 'human-reviewed', reviewed_by: 'member-b', last_reviewed: '2026-11-29' }
const WORDS = { claim: 'New words.' }, GONE = { reviewed_by: null, last_reviewed: null }

describe('what the words of an agent’s note take', () => {
  it('of a member whose kind cannot be read, the answer whole, as of any member that is no person: nobody said it is a person', () => {
    expect(wordsTake('', REVIEWED, WORDS)).toEqual({ ...GONE, maturity: 'draft', lifecycle_state: 'raw-lead' })
    expect(saysItAll('', REVIEWED, { ...WORDS, ...GONE })).toBe(false)
  })
  it('is not said by an edit that names who reviewed it with another value than its words leave', () => {
    expect(saysItAll('person', REVIEWED, { ...WORDS, reviewed_by: 'member-c', last_reviewed: null })).toBe(false)
    expect(saysItAll('person', REVIEWED, { ...WORDS, ...GONE })).toBe(true)
  })
})

describe('an edit loaded back to be revised', () => {
  it('keeps what it says where, taken off, its words would write more than it said', () => {
    // An agent's new words of a note it raised take the maturity and where the note stands; this edit says only the first.
    expect(withoutWhatGoes('agent', { ...AGENTS, maturity: 'field-informed' }, { ...WORDS, maturity: 'draft' })).toEqual({ ...WORDS, maturity: 'draft' })
  })
  it('keeps what it says where, taken off, its words would write a field it did not name, even one written as nothing', () => {
    // A person's new words take who and the day; this edit says only the day goes. Taken off, the words would say who goes too.
    expect(withoutWhatGoes('person', REVIEWED, { ...WORDS, last_reviewed: null })).toEqual({ ...WORDS, last_reviewed: null })
  })
  it('takes off only what its words take with the same value, and keeps an answer that differs', () => {
    // Who goes by itself; the maturity the edit gives is not the one its words would, so it is kept, and so the edit is.
    expect(withoutWhatGoes('agent', { ...AGENTS, maturity: 'reviewed', reviewed_by: 'member-b' }, { ...WORDS, maturity: 'raw', reviewed_by: null })).toEqual({ ...WORDS, maturity: 'raw' })
  })
})

describe('an edit as kms’s review rules are asked of it', () => {
  it('is asked as it is where it does not say that both who and the day go: one alone is no review going with the words', () => {
    expect(asAsked(REVIEWED, { ...WORDS, reviewed_by: null })).toEqual({ ...WORDS, reviewed_by: null })
    expect(asAsked(REVIEWED, { ...WORDS, last_reviewed: null })).toEqual({ ...WORDS, last_reviewed: null })
    expect(asAsked(REVIEWED, { ...WORDS, reviewed_by: 'member-c', last_reviewed: null })).toEqual({ ...WORDS, reviewed_by: 'member-c', last_reviewed: null })
    expect(asAsked(REVIEWED, { ...WORDS, reviewed_by: null, last_reviewed: '2026-12-02' })).toEqual({ ...WORDS, reviewed_by: null, last_reviewed: '2026-12-02' })
  })
})

describe('an op as its words are said in it', () => {
  const RECORD = 'knowledge:claim-evidence/a-note'
  it('says what its words take over what it set of the same field: the ops say what lands', () => {
    expect(sayingWhatGoesOf('agent', { op: 'update', record: RECORD, set: { ...WORDS, maturity: 'source-linked' } }, REVIEWED))
      .toEqual({ op: 'update', record: RECORD, set: { ...WORDS, ...GONE, maturity: 'draft', lifecycle_state: 'raw-lead' } })
  })
  it('of a delete, is the op as it was, whoever wrote it: a delete sets no words', () => {
    for (const kind of ['person', 'agent', '']) expect(sayingWhatGoesOf(kind, { op: 'delete', record: RECORD }, REVIEWED)).toEqual({ op: 'delete', record: RECORD })
  })
})
