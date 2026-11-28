/** Right-angle routes for a grouped map (the portal's board, iteration 4m): a line leaves one card at the midpoint of the
 *  side that faces the other card and enters the other at the midpoint of its facing side, and runs between the two in
 *  level and upright runs, round every card, never through one. Its label sits on one of its straight runs, where it
 *  covers no card and no other label. Pure: the same boxes give the same route.
 *
 *  The route is the cheapest path on the grid of the lines that run a margin clear of every card's sides (and through
 *  every card's side midpoints), each bend costing as much as `BEND` px of line. Where the two cards face each other
 *  both ways (one above and beside the other), the cheaper of the two pairs of sides is taken. */
import type { Box, EdgeGeometry } from './HouseEdge.tsx'
import { GROUP, type GroupFrame } from './layers.ts'

export interface Point { x: number; y: number }
/** How far from a frame's border a routed line's lanes run, inside the frame and outside it. */
export interface RouteLanes { inside: readonly number[]; outside: readonly number[] }
/** right, down, left, up */
type Dir = 0 | 1 | 2 | 3
const STEP: Record<Dir, Point> = { 0: { x: 1, y: 0 }, 1: { x: 0, y: 1 }, 2: { x: -1, y: 0 }, 3: { x: 0, y: -1 } }

/** How far a line runs clear of a card's side (half the map's column gap: a line between two cards runs down the middle
 *  of the gap), and what a bend costs, in px of line; how far from a frame's border a line runs beside it (half a
 *  frame's padding, inside or out, and half the gap between two frames), how near a run along a border is on it, and
 *  how much more such a run costs. */
export const ROUTE = { clear: 8, bend: 40, frameMid: [6, 12], onBorder: 5, frameRunCost: 4, padRunCost: 3 } as const
const EPS = 0.5

/** Whether the segment p→q (level or upright) meets the box, its sides included (a run along a card's side is through
 *  it). */
function meets(p: Point, q: Point, b: Box): boolean {
  const [x1, x2] = p.x < q.x ? [p.x, q.x] : [q.x, p.x]
  const [y1, y2] = p.y < q.y ? [p.y, q.y] : [q.y, p.y]
  return x2 > b.x - EPS && x1 < b.x + b.w + EPS && y2 > b.y - EPS && y1 < b.y + b.h + EPS
}

/** Whether a route (its corners, in order) runs through any of the boxes. The first and last points sit on their cards'
 *  sides, so the cards at its two ends are not counted (`ends`). */
export function routeCrosses(points: readonly Point[], boxes: readonly Box[], ends: readonly Box[] = []): boolean {
  const inside = (b: Box) => ends.some(e => e.x === b.x && e.y === b.y && e.w === b.w && e.h === b.h)
  for (let i = 1; i < points.length; i++) {
    const [p, q] = [points[i - 1]!, points[i]!]
    for (const b of boxes) {
      if (inside(b)) {
        // a route may touch its own card only where it leaves or enters it: never run inside it
        const [x1, x2] = p.x < q.x ? [p.x, q.x] : [q.x, p.x]
        const [y1, y2] = p.y < q.y ? [p.y, q.y] : [q.y, p.y]
        if (x2 > b.x + EPS && x1 < b.x + b.w - EPS && y2 > b.y + EPS && y1 < b.y + b.h - EPS) return true
        continue
      }
      if (meets(p, q, b)) return true
    }
  }
  return false
}

/** The two sides' midpoints and their outward directions, for one pair of facing sides. */
type Ends = { from: Point; out: Dir; to: Point; into: Dir }
function facing(a: Box, b: Box): Ends[] {
  const dx = Math.max(b.x - (a.x + a.w), a.x - (b.x + b.w))
  const dy = Math.max(b.y - (a.y + a.h), a.y - (b.y + b.h))
  const level = (): Ends => (b.x >= a.x + a.w
    ? { from: { x: a.x + a.w, y: a.y + a.h / 2 }, out: 0, to: { x: b.x, y: b.y + b.h / 2 }, into: 0 }
    : { from: { x: a.x, y: a.y + a.h / 2 }, out: 2, to: { x: b.x + b.w, y: b.y + b.h / 2 }, into: 2 })
  const upright = (): Ends => (b.y >= a.y + a.h
    ? { from: { x: a.x + a.w / 2, y: a.y + a.h }, out: 1, to: { x: b.x + b.w / 2, y: b.y }, into: 1 }
    : { from: { x: a.x + a.w / 2, y: a.y }, out: 3, to: { x: b.x + b.w / 2, y: b.y + b.h }, into: 3 })
  if (dx >= 0 && dy >= 0) return [level(), upright()]
  if (dx >= 0) return [level()]
  if (dy >= 0) return [upright()]
  // overlapping boxes: the nearer centres' axis
  const [cx, cy] = [b.x + b.w / 2 - (a.x + a.w / 2), b.y + b.h / 2 - (a.y + a.h / 2)]
  return [Math.abs(cx) >= Math.abs(cy) ? level() : upright()]
}

/** A small binary heap of [cost, state]. */
class Heap {
  private a: [number, number][] = []
  get size() { return this.a.length }
  push(v: [number, number]) {
    const a = this.a
    a.push(v)
    let i = a.length - 1
    while (i > 0) {
      const p = (i - 1) >> 1
      if (a[p]![0] <= a[i]![0]) break
      ;[a[p], a[i]] = [a[i]!, a[p]!]
      i = p
    }
  }
  pop(): [number, number] {
    const a = this.a
    const top = a[0]!
    const last = a.pop()!
    if (a.length) {
      a[0] = last
      let i = 0
      for (;;) {
        const [l, r] = [2 * i + 1, 2 * i + 2]
        let m = i
        if (l < a.length && a[l]![0] < a[m]![0]) m = l
        if (r < a.length && a[r]![0] < a[m]![0]) m = r
        if (m === i) break
        ;[a[m], a[i]] = [a[i]!, a[m]!]
        i = m
      }
    }
    return top
  }
}

/** The routing grid of one set of cards: the lines a margin clear of each card's sides and through its side midpoints,
 *  and which of the grid's unit runs are free of every card. Built once per layout; every route on it reads it. */
export class RouteGrid {
  readonly xs: number[]
  readonly ys: number[]
  /** free[run]: the level run from (i, j) to (i + 1, j), then the upright run from (i, j) to (i, j + 1) */
  private readonly freeX: Uint8Array
  private readonly freeY: Uint8Array
  /** what a run costs per px: more along a frame's border */
  private readonly costX: Float32Array
  private readonly costY: Float32Array
  /** `boxes` are what no line runs through (the cards, the frames' eyebrows); `frames` the frames a line may cross but
   *  had rather not run along; `lanes` how far from a frame's border its lanes run, inside it and outside it (else
   *  `ROUTE.frameMid`, both); `band` a frame's padding, inside which a line had rather not run along the frame (it runs
   *  in the gutter between frames instead); `bounds` what no lane leaves (the canvas the map is drawn on). */
  constructor(readonly boxes: readonly Box[], frames: readonly Box[] = [], margin: number = ROUTE.clear, lanes?: RouteLanes, band = 0, bounds?: Box) {
    const xs = new Set<number>()
    const ys = new Set<number>()
    for (const b of boxes) {
      for (const x of [b.x - margin, b.x, b.x + b.w / 2, b.x + b.w, b.x + b.w + margin]) xs.add(x)
      for (const y of [b.y - margin, b.y, b.y + b.h / 2, b.y + b.h, b.y + b.h + margin]) ys.add(y)
    }
    const inside = lanes?.inside ?? ROUTE.frameMid
    const outside = lanes?.outside ?? ROUTE.frameMid
    for (const f of frames) {
      for (const d of inside) {
        for (const x of [f.x + d, f.x + f.w - d]) xs.add(x)
        ys.add(f.y + f.h - d)
      }
      // a frame nested in another has no lanes outside it but the default's (outside it is its parent's padding)
      if (lanes && frames.some(g => g !== f && g.x <= f.x && g.y <= f.y && g.x + g.w >= f.x + f.w && g.y + g.h >= f.y + f.h)) continue
      for (const d of outside) {
        for (const x of [f.x - d, f.x + f.w + d]) xs.add(x)
        for (const y of [f.y - d, f.y + f.h + d]) ys.add(y)
      }
    }
    const minX = Math.min(...boxes.map(b => b.x)), maxX = Math.max(...boxes.map(b => b.x + b.w))
    const minY = Math.min(...boxes.map(b => b.y)), maxY = Math.max(...boxes.map(b => b.y + b.h))
    xs.add(minX - 2 * margin); xs.add(maxX + 2 * margin); ys.add(minY - 2 * margin); ys.add(maxY + 2 * margin)
    const inX = (x: number) => !bounds || (x >= bounds.x && x <= bounds.x + bounds.w)
    const inY = (y: number) => !bounds || (y >= bounds.y && y <= bounds.y + bounds.h)
    this.xs = [...xs].filter(inX).sort((p, q) => p - q)
    this.ys = [...ys].filter(inY).sort((p, q) => p - q)
    const [nx, ny] = [this.xs.length, this.ys.length]
    this.freeX = new Uint8Array(nx * ny)
    this.freeY = new Uint8Array(nx * ny)
    this.costX = new Float32Array(nx * ny).fill(1)
    this.costY = new Float32Array(nx * ny).fill(1)
    // a run along a frame's border, near enough to read as on it
    const alongX = (y: number, x1: number, x2: number) => frames.some(f => (Math.abs(y - f.y) < ROUTE.onBorder || Math.abs(y - f.y - f.h) < ROUTE.onBorder) && x2 > f.x && x1 < f.x + f.w)
    const alongY = (x: number, y1: number, y2: number) => frames.some(f => (Math.abs(x - f.x) < ROUTE.onBorder || Math.abs(x - f.x - f.w) < ROUTE.onBorder) && y2 > f.y && y1 < f.y + f.h)
    // a run inside a frame's padding, along its side or its foot; or as near its side outside it (a narrower frame's lane
    // there would pull a trunk off the gutter's middle)
    const inBandY = (x: number, y1: number, y2: number) => band > 0 && frames.some(f => ((x > f.x - band && x < f.x + band) || (x < f.x + f.w + band && x > f.x + f.w - band)) && Math.abs(x - f.x) > EPS && Math.abs(x - f.x - f.w) > EPS && y2 > f.y && y1 < f.y + f.h)
    const inBandX = (y: number, x1: number, x2: number) => band > 0 && frames.some(f => ((y < f.y + f.h && y > f.y + f.h - band) || (y > f.y && y < f.y + GROUP.head + band)) && x2 > f.x && x1 < f.x + f.w)
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        const p = { x: this.xs[i]!, y: this.ys[j]! }
        if (i + 1 < nx) {
          this.freeX[j * nx + i] = boxes.some(b => meets(p, { x: this.xs[i + 1]!, y: p.y }, b)) ? 0 : 1
          if (alongX(p.y, p.x, this.xs[i + 1]!)) this.costX[j * nx + i] = ROUTE.frameRunCost
          else if (inBandX(p.y, p.x, this.xs[i + 1]!)) this.costX[j * nx + i] = ROUTE.padRunCost
        }
        if (j + 1 < ny) {
          this.freeY[j * nx + i] = boxes.some(b => meets(p, { x: p.x, y: this.ys[j + 1]! }, b)) ? 0 : 1
          if (alongY(p.x, p.y, this.ys[j + 1]!)) this.costY[j * nx + i] = ROUTE.frameRunCost
          else if (inBandY(p.x, p.y, this.ys[j + 1]!)) this.costY[j * nx + i] = ROUTE.padRunCost
        }
      }
    }
  }

  /** What the unit run from (i, j) in `d` costs per px. */
  private weight(i: number, j: number, d: Dir): number {
    const nx = this.xs.length
    if (d === 0) return this.costX[j * nx + i]!
    if (d === 2) return this.costX[j * nx + i - 1]!
    if (d === 1) return this.costY[j * nx + i]!
    return this.costY[(j - 1) * nx + i]!
  }

  private free(i: number, j: number, d: Dir): boolean {
    const nx = this.xs.length
    if (d === 0) return i + 1 < nx && this.freeX[j * nx + i] === 1
    if (d === 2) return i > 0 && this.freeX[j * nx + i - 1] === 1
    if (d === 1) return j + 1 < this.ys.length && this.freeY[j * nx + i] === 1
    return j > 0 && this.freeY[(j - 1) * nx + i] === 1
  }

  /** The cheapest route from `e.from` (leaving in `e.out`) to `e.to` (entering in `e.into`), as its corners; null when
   *  none is free. The first run is the stub out of the first card to its margin line, the last the stub into the second. */
  private search(e: Ends, margin: number): { points: Point[]; cost: number } | null {
    const { xs, ys } = this
    const nx = xs.length
    const at = (v: number, list: number[]) => list.findIndex(x => Math.abs(x - v) < 1e-6)
    const start = { x: e.from.x + STEP[e.out].x * margin, y: e.from.y + STEP[e.out].y * margin }
    const goal = { x: e.to.x - STEP[e.into].x * margin, y: e.to.y - STEP[e.into].y * margin }
    const [si, sj, gi, gj] = [at(start.x, xs), at(start.y, ys), at(goal.x, xs), at(goal.y, ys)]
    if (si < 0 || sj < 0 || gi < 0 || gj < 0) return null
    // the stubs themselves must be clear of every other card
    const others = this.boxes
    const stubClear = (p: Point, q: Point, own: Point) => others.every(b => {
      const owns = own.x >= b.x - EPS && own.x <= b.x + b.w + EPS && own.y >= b.y - EPS && own.y <= b.y + b.h + EPS
      return owns || !meets(p, q, b)
    })
    if (!stubClear(e.from, start, e.from) || !stubClear(goal, e.to, e.to)) return null
    const state = (i: number, j: number, d: Dir) => ((j * nx + i) << 2) | d
    const best = new Map<number, number>()
    const prev = new Map<number, number>()
    const heap = new Heap()
    const s0 = state(si, sj, e.out)
    best.set(s0, 0)
    heap.push([0, s0])
    let found = -1
    let foundCost = Infinity
    while (heap.size) {
      const [c, s] = heap.pop()
      if (c > (best.get(s) ?? Infinity)) continue
      if (c >= foundCost) break
      const d = (s & 3) as Dir
      const cell = s >> 2
      const [i, j] = [cell % nx, Math.floor(cell / nx)]
      if (i === gi && j === gj) {
        const total = c + (d === e.into ? 0 : ROUTE.bend)
        if (total < foundCost) { foundCost = total; found = s }
        continue
      }
      for (const nd of [0, 1, 2, 3] as Dir[]) {
        if ((nd + 2) % 4 === d) continue // never straight back
        if (!this.free(i, j, nd)) continue
        const [ni, nj] = [i + STEP[nd].x, j + STEP[nd].y]
        const len = (Math.abs(xs[ni]! - xs[i]!) + Math.abs(ys[nj]! - ys[j]!)) * this.weight(i, j, nd)
        const nc = c + len + (nd === d ? 0 : ROUTE.bend)
        const ns = state(ni, nj, nd)
        if (nc < (best.get(ns) ?? Infinity)) { best.set(ns, nc); prev.set(ns, s); heap.push([nc, ns]) }
      }
    }
    if (found < 0) return null
    const cells: Point[] = []
    for (let s: number | undefined = found; s !== undefined; s = prev.get(s)) {
      const cell = s >> 2
      cells.push({ x: xs[cell % nx]!, y: ys[Math.floor(cell / nx)]! })
    }
    cells.reverse()
    return { points: corners([e.from, ...cells, e.to]), cost: foundCost }
  }

  /** The route between two cards (`a`, `b`, among the grid's boxes): its corners, from `a` to `b`. Falls back to the
   *  straight line between the facing sides' midpoints when no free route exists. */
  route(a: Box, b: Box, margin: number = ROUTE.clear): Point[] {
    const options = facing(a, b)
    let best: { points: Point[]; cost: number } | null = null
    for (const e of options) {
      const r = this.search(e, margin)
      if (r && (!best || r.cost < best.cost)) best = r
    }
    if (best) return best.points
    const e = options[0]!
    return [e.from, e.to]
  }
}

/** Where a frame's eyebrow is drawn (map.css .hmap-linked-k: inset --sp-8, about `GROUP.eyebrowCh` a letter): no line
 *  runs through it, and no label covers it. */
export const eyebrowBox = (f: GroupFrame): Box => ({
  x: f.x + GROUP.labelInset, y: f.y + 4, h: 14,
  w: Math.min(f.w - 2 * GROUP.labelInset, (f.label.length + (f.tag ? f.tag.length + 3 : 0)) * GROUP.eyebrowCh),
})

/** The routing grid of a grouped layout as drawn: round its cards and the eyebrows of its drawn frames, preferring not
 *  to run along their borders; its lines `mids` from a frame's border (else `ROUTE.frameMid`). */
export function gridOf(cards: readonly Box[], frames: readonly GroupFrame[], lanes?: RouteLanes, band = 0, bounds?: Box): RouteGrid {
  const drawn = frames.filter(f => !f.bare)
  return new RouteGrid([...cards, ...drawn.map(eyebrowBox)], drawn, ROUTE.clear, lanes, band, bounds)
}

/** The corners of a path: points where it turns (and its ends), with repeats and straight-through points dropped. */
export function corners(points: readonly Point[]): Point[] {
  const out: Point[] = []
  for (const p of points) {
    const last = out.at(-1)
    if (last && Math.abs(last.x - p.x) < 1e-6 && Math.abs(last.y - p.y) < 1e-6) continue
    if (out.length >= 2) {
      const a = out[out.length - 2]!
      const b = out[out.length - 1]!
      const straight = (Math.abs(a.x - b.x) < 1e-6 && Math.abs(b.x - p.x) < 1e-6) || (Math.abs(a.y - b.y) < 1e-6 && Math.abs(b.y - p.y) < 1e-6)
      if (straight) out.pop()
    }
    out.push(p)
  }
  return out
}

/** A route as HouseEdge draws it: its path (`M … L …`), its length, and its longest run's midpoint and direction. */
export function routeGeometry(points: readonly Point[]): EdgeGeometry {
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${round(p.x)} ${round(p.y)}`).join(' ')
  let length = 0
  let long = { len: -1, x: points[0]?.x ?? 0, y: points[0]?.y ?? 0, dx: 1, dy: 0 }
  for (let i = 1; i < points.length; i++) {
    const [p, q] = [points[i - 1]!, points[i]!]
    const len = Math.hypot(q.x - p.x, q.y - p.y)
    length += len
    if (len > long.len) long = { len, x: (p.x + q.x) / 2, y: (p.y + q.y) / 2, dx: len ? (q.x - p.x) / len : 1, dy: len ? (q.y - p.y) / len : 0 }
  }
  return { d, length, x: long.x, y: long.y, dx: long.dx, dy: long.dy }
}
const round = (v: number) => Math.round(v * 100) / 100

const overlaps = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h

/** Where a label of `size` sits on a route: on one of its straight runs, wholly on the run, covering no box of `avoid`
 *  (the cards, the labels already placed) and clear of the run's ends; null when no run has room (the label is then not
 *  drawn, and the relation stays in both cards' descriptions). The runs are tried from the last (the one into the card
 *  the line is for) back: on the last, from its middle outward; on an earlier one, from its end back — so on a trunk
 *  several lines share, each line's word sits just before it turns off to its own card. */
export function labelSpot(points: readonly Point[], size: { w: number; h: number }, avoid: readonly Box[]): Point | null {
  const runs = points.slice(1).map((q, i) => ({ p: points[i]!, q })).map(r => ({ ...r, len: Math.hypot(r.q.x - r.p.x, r.q.y - r.p.y) })).reverse()
  for (const [i, { p, q, len }] of runs.entries()) {
    const level = Math.abs(q.y - p.y) < 1e-6
    const along = level ? size.w : size.h
    if (len < along + 6) continue
    const room = (len - along) / 2 - 3
    const steps = Math.floor(room / 4)
    // the offsets from the run's middle, in turn
    const ts = i === 0
      ? Array.from({ length: steps + 1 }, (_, k) => (k ? [k, -k] : [0])).flat()
      : Array.from({ length: 2 * steps + 1 }, (_, k) => steps - k)
    for (const k of ts) {
      const t = 0.5 + (k * 4) / len
      const c = { x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t }
      const box = { x: c.x - size.w / 2, y: c.y - size.h / 2, w: size.w, h: size.h }
      if (!avoid.some(b => overlaps(box, b))) return c
    }
  }
  return null
}
