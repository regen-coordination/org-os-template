import { describe, it, expect } from 'vitest'
import { RouteGrid, corners, eyebrowBox, gridOf, labelSpot, routeCrosses, routeGeometry } from './route.ts'
import { samplePath } from './layers.ts'

const card = (x: number, y: number, w = 100, h = 56) => ({ x, y, w, h })

describe('right-angle routes round the cards (iteration 4m)', () => {
  it('two cards side by side: a straight line between the midpoints of their facing sides', () => {
    const [a, b] = [card(0, 0), card(116, 0)]
    expect(new RouteGrid([a, b]).route(a, b)).toEqual([{ x: 100, y: 28 }, { x: 116, y: 28 }])
  })

  it('a card in the way: the route leaves at a facing midpoint, runs round it in right angles, and enters at the other’s', () => {
    const [a, wall, b] = [card(0, 0), card(0, 72), card(0, 144)]
    const pts = new RouteGrid([a, wall, b]).route(a, b)
    expect(pts[0]).toEqual({ x: 50, y: 56 })
    expect(pts.at(-1)).toEqual({ x: 50, y: 144 })
    for (let i = 1; i < pts.length; i++) expect(pts[i]!.x === pts[i - 1]!.x || pts[i]!.y === pts[i - 1]!.y).toBe(true)
    expect(routeCrosses(pts, [a, wall, b], [a, b])).toBe(false)
    // the straight line would have
    expect(routeCrosses([pts[0]!, pts.at(-1)!], [a, wall, b], [a, b])).toBe(true)
  })

  it('one card above and beside another: the cheaper of the two pairs of facing sides', () => {
    const [a, b] = [card(0, 0), card(300, 200)]
    const pts = new RouteGrid([a, b]).route(a, b)
    expect(pts.length).toBeGreaterThanOrEqual(3)
    expect([{ x: 100, y: 28 }, { x: 50, y: 56 }]).toContainEqual(pts[0])
  })

  it('a frame’s eyebrow is in the way too; a run along a frame’s border costs more than one beside it', () => {
    const frame = { label: 'People', x: 0, y: 0, w: 400, h: 300 }
    const eyebrow = eyebrowBox(frame)
    expect(eyebrow).toMatchObject({ x: 12, y: 4, h: 14 })
    const [a, b] = [card(12, 32), card(288, 232)]
    const pts = gridOf([a, b], [frame]).route(a, b)
    expect(routeCrosses(pts, [a, b, eyebrow], [a, b])).toBe(false)
    // a bare frame is not drawn: nothing of it is in the way
    expect(gridOf([a, b], [{ ...frame, bare: true }]).boxes).toHaveLength(2)
  })

  it('its geometry: a path of level and upright runs, its length, its longest run’s midpoint; samplePath reads it back', () => {
    const g = routeGeometry([{ x: 0, y: 0 }, { x: 0, y: 10 }, { x: 40, y: 10 }])
    expect(g).toMatchObject({ d: 'M0 0 L0 10 L40 10', length: 50, x: 20, y: 10, dx: 1, dy: 0 })
    expect(samplePath(g.d)).toEqual([{ x: 0, y: 0 }, { x: 0, y: 10 }, { x: 40, y: 10 }])
    expect(corners([{ x: 0, y: 0 }, { x: 0, y: 5 }, { x: 0, y: 10 }, { x: 0, y: 10 }, { x: 40, y: 10 }])).toEqual([{ x: 0, y: 0 }, { x: 0, y: 10 }, { x: 40, y: 10 }])
  })

  it('a label sits on a straight run where it covers no card and no label placed before it; none when no run has room', () => {
    const route = [{ x: 0, y: 100 }, { x: 200, y: 100 }]
    const size = { w: 40, h: 17 }
    expect(labelSpot(route, size, [])).toEqual({ x: 100, y: 100 })
    const spot = labelSpot(route, size, [card(80, 90, 40, 20)])!
    expect(Math.abs(spot.x - 100)).toBeGreaterThanOrEqual(40)
    expect(labelSpot([{ x: 0, y: 0 }, { x: 16, y: 0 }], size, [])).toBeNull()
  })

  it('a label on a route of several runs (4n): on the last run first, from its middle; else on an earlier one, from its end back', () => {
    const size = { w: 40, h: 17 }
    // the last run long enough: its middle
    expect(labelSpot([{ x: 0, y: 0 }, { x: 0, y: 300 }, { x: 100, y: 300 }], size, [])).toEqual({ x: 50, y: 300 })
    // the last run too short for it: on the trunk, as near its end as it fits (where the line turns off to its card)
    const spot = labelSpot([{ x: 0, y: 0 }, { x: 0, y: 300 }, { x: 30, y: 300 }], size, [])!
    expect(spot.x).toBe(0)
    expect(spot.y).toBeGreaterThan(270)
    // a 24px gap between two cards holds a word one under the other (17px and a little)
    expect(labelSpot([{ x: 0, y: 0 }, { x: 0, y: 24 }], size, [])).toEqual({ x: 0, y: 12 })
  })

  it('lanes (4n): a routed layout’s own distances from a frame’s border, inside and out; a nested frame has none outside it', () => {
    const outer = { label: 'Host', x: 0, y: 0, w: 300, h: 400 }
    const inner = { label: 'Core', x: 20, y: 100, w: 260, h: 280 }
    const grid = gridOf([card(40, 140)], [outer, inner], { inside: [10], outside: [26] })
    expect(grid.xs).toEqual(expect.arrayContaining([-26, 10, 290, 326, 30]))
    expect(grid.xs).not.toContain(20 + 260 + 26)
  })

  it('a run inside a frame’s padding, along it, costs more than one mid-gutter; no lane leaves the bounds', () => {
    const left = { label: 'Left', x: 0, y: 0, w: 200, h: 400 }
    const right = { label: 'Right', x: 252, y: 0, w: 200, h: 400 }
    const [a, b] = [card(20, 40, 160), card(272, 320, 160)]
    const lanes = { inside: [10], outside: [26] }
    const pts = gridOf([a, b], [left, right], lanes, 20).route(a, b)
    // down the gutter's middle (x 226), not the frame's padding
    expect(pts.some((p, i) => i > 0 && p.x === 226 && pts[i - 1]!.x === 226)).toBe(true)
    const bounded = gridOf([a, b], [left, right], lanes, 20, { x: -4, y: -4, w: 460, h: 408 })
    expect(Math.min(...bounded.xs)).toBeGreaterThanOrEqual(-4)
    expect(Math.max(...bounded.xs)).toBeLessThanOrEqual(456)
  })
})
