import { describe, expect, it } from 'vitest'
import { parseWallConfig } from '@org-os/portals/shape'
import { wouldHoldBack } from '@org-os/portals/browser'
import { writtenSourcesOf } from '../../src/wallCore.ts'

/** 0.4.0, GATE.md part 5: what a build would hold back, asked without building, for the website: the boards held back
 *  without a names list, the boards a preview leaves out with no index, a page that cannot be published without
 *  leave_off. The website keeps no copy of which sources need what. Every account and name is invented. */
const DID = `did:plc:${'holdback'.padEnd(24, 'a')}`
const wall = (boards: string, top = '') => parseWallConfig(`portal: 2\nstarter: group\nabout: "${DID}"\ntheme: linen\n${top}copy: { title: Example, headline: H. }\nboards:\n${boards}`, 'holdback')
const NOTES = `  - kind: notes\n    heading: Its notes\n    source: { account: { did: "${DID}", limit: 5 } }\n`
const LIST = '  - kind: offer\n    heading: Its offer\n    source: { list: [{ title: Bring a bucket }] }\n'
const LATEST = '  - kind: latest\n    heading: The latest\n    source: { index: { limit: 5 } }\n'

describe('wouldHoldBack: the gate\'s answer, asked before building', () => {
  it('a board of words people wrote, with no names list: held back, said by its heading and its source; a list of the group\'s own is not', () => {
    expect(wouldHoldBack(wall(NOTES + LIST), { names: false, index: false, preview: false })).toEqual([
      { board: 'Its notes', source: 'account', why: 'it draws words people wrote, and the build was given no names list: the page is refused until it has one (an empty list is a list)' },
    ])
    expect(wouldHoldBack(wall(NOTES + LIST), { names: true, index: false, preview: false })).toEqual([])
  })
  it('a board that reads the index, with none: a preview leaves it out; a public build is refused', () => {
    expect(wouldHoldBack(wall(LATEST), { names: true, index: false, preview: true })).toEqual([
      { board: 'The latest', source: 'index', why: 'a preview leaves it out: it reads the network\'s index, and none was given' },
    ])
    expect(wouldHoldBack(wall(LATEST), { names: true, index: false, preview: false }).filter(h => h.board !== '')).toEqual([
      { board: 'The latest', source: 'index', why: 'it reads the network\'s index, and none was given: the page is refused until it has one' },
    ])
    expect(wouldHoldBack(wall(LATEST), { names: true, index: true, preview: false }).filter(h => h.board !== '')).toEqual([])
  })
  it('a page that draws groups that did not ask to be on it, with no leave_off, cannot be published', () => {
    const held = wouldHoldBack(wall(LATEST), { names: true, index: true, preview: false })
    expect(held).toEqual([{ board: '', source: 'index', why: 'the page draws groups that did not ask to be on it, and has no leave_off: it cannot be published' }])
    expect(wouldHoldBack(wall(LATEST, 'leave_off: https://example.org/leave-off\n'), { names: true, index: true, preview: false })).toEqual([])
  })
  it('a board drawn only in a preview is none of a public build\'s', () => {
    const only = wall(`  - kind: notes\n    heading: Its notes\n    preview: true\n    source: { account: { did: "${DID}", limit: 5 } }\n`)
    expect(wouldHoldBack(only, { names: false, index: false, preview: false })).toEqual([])
    expect(wouldHoldBack(only, { names: false, index: false, preview: true })).toHaveLength(1)
  })
})

describe('the refusal and the answer are one', () => {
  it('the sources the core refuses a build for without a names list are the sources wouldHoldBack holds back for it', () => {
    const SOURCES = [NOTES, LIST, LATEST, '  - kind: build\n    heading: Its code\n    source: { repository: example/kiln }\n', `  - kind: notes\n    heading: Only seen\n    preview: true\n    source: { account: { did: "${DID}", limit: 5 } }\n`]
    for (const preview of [false, true]) for (const top of ['', 'opening: reads\n']) {
      const w = wall(SOURCES.join(''), top)
      const held = new Set(wouldHoldBack(w, { names: false, index: true, preview }).filter(h => /no names list/.test(h.why)).map(h => h.source))
      expect(held, `${preview} ${top}`).toEqual(new Set(writtenSourcesOf(w, { preview })))
    }
  })
})
