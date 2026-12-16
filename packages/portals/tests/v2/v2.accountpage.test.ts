import { describe, expect, it } from 'vitest'
import { drawBoard, drawWall } from '@org-os/portals/page/draw'
import { variantsOf, type BoardModel, type WallModel } from '@org-os/portals/model'
import { WORDS } from '../../src/words.ts'

/** Line e, phase B, section 4 (16 Dec 2026): a dataset's picture and a Datasets board that stopped, as the page draws
 *  them. The picture is a file of the build, drawn with no alt (its title is beside it); a card of any other board has
 *  none, whatever it holds. Every address and name here is invented. */
const PIC = `previews/${'c'.repeat(64)}.png`
const board = (o: Partial<BoardModel> = {}): BoardModel => ({ kind: 'cards', heading: 'Datasets', variant: variantsOf('cards', 'linen')[0]!, items: [
  { title: 'data.example.org/seeds.json', href: 'https://data.example.org/seeds.json', date: '2026-11-20', caption: WORDS.en.toMetadata, preview: PIC },
  { title: 'data.example.org/soil.json', href: 'https://data.example.org/soil.json', date: '2026-03-15' },
], ...o })
const page = (b: BoardModel): WallModel => ({ name: 'riverbend', theme: 'linen', copy: { title: 'Riverbend', headline: 'H.' }, boards: [b] })

describe('a Datasets board as the page draws it', () => {
  it('a card with a picture draws it from the build, with an empty alt; a card without draws none', () => {
    const html = drawWall(page(board()))
    expect(html).toContain(`src="${PIC}"`)
    expect(html.match(/<img[^>]*>/g)).toEqual([expect.stringMatching(/^<img(?=[^>]*\balt="")(?=[^>]*\bsrc="previews\/c{64}\.png")[^>]*>$/)])
  })

  it('the board that stopped says so once, on the page and on the board\'s own page', () => {
    const b = board({ partial: WORDS.en.newestOfRead(1000) })
    expect(drawWall(page(b)).split(WORDS.en.newestOfRead(1000)).length - 1).toBe(1)
    expect(drawBoard({ title: 'Riverbend', part: { file: 'board-1.html', at: 'board-1', title: 'Datasets', board: b }, back: 'portal.html#board-1' })).toContain(WORDS.en.newestOfRead(1000))
    expect(drawWall(page(board()))).not.toContain('The newest of')
  })
})
