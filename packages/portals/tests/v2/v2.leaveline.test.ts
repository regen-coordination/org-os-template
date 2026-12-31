/** The leave-off line shows wherever a page's file gives an address for it (0.5.0), on a page of the group's own notes
 *  too. Everything here is invented. */
import { describe, expect, it } from 'vitest'
import { LOOK_THEMES } from '../../src/model.ts'
import { built } from './ownLibrary.ts'

const inLook = (theme: string, more: (d: Record<string, any>) => void = () => {}) => (d: Record<string, any>) => {
  for (const k of ['look', 'subjects', 'opening', 'sentence', 'words', 'leave_off']) delete d[k]
  d.theme = theme
  d.boards = [{ kind: 'collections', heading: 'Its notes', source: { library: { own: true, limit: 20 } } }]
  more(d)
}
const page = (theme: string, more?: (d: Record<string, any>) => void) => built({ file: inLook(theme, more) })

describe('the leave-off line', () => {
  it.each(LOOK_THEMES)('%s: a page of the group\'s own notes shows it where the file gives leave_off, and only there', async theme => {
    expect((await page(theme, d => { d.leave_off = 'https://tidepool.example/ask' })).read('index.html')).toContain('<a href="https://tidepool.example/ask">Ask to be left off this page.</a>')
    expect((await page(theme)).read('index.html')).not.toContain('class="wall-leave"')
  })
})
