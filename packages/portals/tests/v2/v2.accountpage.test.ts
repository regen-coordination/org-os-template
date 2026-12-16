import { describe, expect, it } from 'vitest'
import { drawBoard, drawWall } from '@org-os/portals/page/draw'
import { variantsOf, type Admitted, type BoardModel, type WallItem, type WallModel } from '@org-os/portals/model'
import { admit } from '@org-os/portals/membrane'
import { WORDS } from '../../src/words.ts'

/** Line e, phase B, section 4 (16 Dec 2026): a dataset's picture and a Datasets board that stopped, as the page draws
 *  them. The picture is a file of the build, drawn with no alt (its title is beside it); a card of any other board has
 *  none, whatever it holds. Every address and name here is invented. */
const PIC = `previews/${'c'.repeat(64)}.png`
// the items as a board has them: admitted, the one way a page's items are made
const dataset = (metadata: string, published: string, preview?: string) => admit('a dataset on the account', { dataset: { metadata, published }, ...(preview ? { preview } : {}) }, WORDS.en) as Admitted<WallItem>
const board = (o: Partial<BoardModel> = {}): BoardModel => ({ kind: 'cards', heading: 'Datasets', variant: variantsOf('cards', 'linen')[0]!, items: [
  dataset('https://data.example.org/seeds.json', '2026-11-20T00:00:00Z', PIC),
  dataset('https://data.example.org/soil.json', '2026-03-15T00:00:00Z'),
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
    expect(drawBoard({ title: 'Riverbend', part: { at: 'board-1', title: 'Datasets', board: b }, back: 'portal.html#board-1' })).toContain(WORDS.en.newestOfRead(1000))
    expect(drawWall(page(board()))).not.toContain('The newest of')
  })
})
