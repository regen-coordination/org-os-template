// A lane is where a note is; "Reviewed" alone is never said of one its record says was drafted with AI (LD-2026-066).
import { describe, expect, it } from 'vitest'
import { laneWord } from './marks.ts'

describe('the word of a lane, on one note', () => {
  const both = { shape: 'done', word: 'Its record says reviewed and drafted with AI' }
  it('says both where its mark does', () => { expect(laneWord('reviewed', both)).toBe(both.word) })
  it('else the lane’s own', () => {
    expect(laneWord('reviewed', { shape: 'done', word: 'Reviewed' })).toBe('Reviewed'); expect(laneWord('reviewed', null)).toBe('Reviewed')
    expect(laneWord('awaiting', both)).not.toBe(both.word); expect(laneWord('published', both)).not.toBe(both.word)
  })
})
