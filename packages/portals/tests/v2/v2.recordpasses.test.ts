import { describe, expect, it } from 'vitest'
import { recordPasses, shownOn } from '../../src/wallCore.ts'
import type { WallItem } from '../../src/model.ts'

/** The one-answer rule's bookkeeping (0.4.1, item 9, swarm C1 F4): a board records as drawn only what it draws. A collections
 *  board is known to draw only after its subjects and limit trim it; a note it passed and trimmed away is not drawn there,
 *  so another board refusing it later must start no second drawing. Addresses are invented. */
const at = (x: string) => `at://did:plc:example/org.example.seeds.kb.resource/${x}`
const fresh = () => ({ drawn: new Set<string>(), elsewhere: new Set<string>() })

describe('what a board records of the notes its own check passed', () => {
  it('a collections board records as drawn only what its trim kept; what another board refused is still recorded as elsewhere', () => {
    const once = fresh()
    recordPasses(once, [{ at: at('a'), elsewhere: false }, { at: at('b'), elsewhere: false }, { at: at('c'), elsewhere: true }], { shown: new Set([at('a')]) })
    expect([...once.drawn]).toEqual([at('a')])
    expect([...once.elsewhere]).toEqual([at('c')])
  })
  it('a notes board records up to its limit, in order, as before (swarm A1 F1)', () => {
    const once = fresh()
    recordPasses(once, [{ at: at('a'), elsewhere: true }, { at: at('b'), elsewhere: false }, { at: at('c'), elsewhere: false }], { limit: 1 })
    expect([...once.drawn]).toEqual([at('b')])
    expect([...once.elsewhere]).toEqual([at('a')])
  })
  it('a collections board drawn as a table records its table rows as drawn too: what is recorded is what the page draws (swarm J1 2)', () => {
    const ats = new Map<WallItem, string>(), item = (x: string): WallItem => { const i: WallItem = { title: x, href: `https://notes.example.org/${x}` }; ats.set(i, at(x)); return i }
    const [a, b, c] = ['a', 'b', 'c'].map(item) as [WallItem, WallItem, WallItem]
    const once = fresh()
    // two tiles drawn, and the table lists a third the trim left off the tiles
    recordPasses(once, [{ at: at('a'), elsewhere: false }, { at: at('b'), elsewhere: false }, { at: at('c'), elsewhere: false }, { at: at('d'), elsewhere: false }], { shown: shownOn([a, b], [a, b, c], i => ats.get(i)) })
    expect([...once.drawn].sort()).toEqual([at('a'), at('b'), at('c')])
  })
})
