import { PEOPLE_ID, RIM_LABEL, type RimLink, type RimModel, type RimNode } from './rimModel.ts'

// ————————————————————————————— the layout (iteration 4k; the people's node, 4n) —————————————————————————————
// A half-arch: the centre on top, the bridges (rim 1) in a row under it, and rim 2 on an arc under them, in the order
// that leaves every line of the records clear of every other line and of every chip. About a dozen chips, so the order
// is found by trying them (each half of rim 2 is a handful) and keeping the best; there is nothing to route. The
// people's lines reach nodes the records tie to other bridges too, so they cannot always keep clear of those lines
// (two bridges tied to the same three nodes cross, in any order): their crossings are counted apart (`carried`), kept
// as few as the orders and each line's bow allow, and never run through a chip.

type Pt = [number, number]
export interface Size { w: number; h: number }
export interface PlacedNode extends Size { id: string; rim: 0 | 1 | 2; x: number; y: number }
/** A link as drawn: its polyline in the stage's px (centre to centre: the chips sit over their ends), and where its word
 *  sits. `quiet`: drawn only while one of its ends is pointed at, focused or open. */
export interface LaidLink { id: string; from: string; to: string; points: Pt[]; label: Pt; quiet: boolean
  /** A line the people carry (from their node): its word is shown only while it is lit. */
  person?: boolean }
/** An eyebrow on the stage: a rim's name, centred on (x, y). */
export interface RimLabel { key: string; text: string; x: number; y: number }
export interface Layout {
  width: number; height: number
  /** `arc`: chips placed on the stage; `rows` (under 900px): no placement, the same nodes as stacked groups. */
  mode: 'arc' | 'rows'
  nodes: Record<string, PlacedNode>
  /** Each rim's nodes in reading order (left to right along the arc; group by group in rows): the order the arrows follow. */
  rims: { 1: string[]; 2: string[] }
  /** The rows layout's groups: each bridge and what it reaches (a node tied to two bridges is under the first, one only
   *  the people carry under theirs); the people's group also lists, as `carried`, what they carry that is under another. */
  groups: { bridge: string; ids: string[]; carried?: string[] }[]
  links: LaidLink[]
  labels: RimLabel[]
  /** The rims' own faint arcs. */
  arcs: { rim: 1 | 2; points: Pt[] }[]
}

/** The stage's measures, in px. Layout numbers, not a look. */
export const RIM_GEOMETRY = {
  wideFrom: 900, side: 24, top: 12, centre: 168, toRim1: 64, bridgeAt: 0.214, bridgeMost: 320,
  /** With more than two bridges, the row spreads wider: this share of the stage, at most this far from the middle; and
   *  bows down, an arc under the centre, its middle this much lower than its ends (room for a word between two). */
  bridgesAt: 0.3, bridgesMost: 430, bridgesDrop: 72,
  /** Rim 2's arc: its ends sit this far above rim 1, its depth below its ends, how far it grows when chips collide, the widest it gets. */
  lift: 70, depth: 370, grow: 40, most: 620,
} as const

/** A chip's size before the browser measures it (map.css's .hnode in the portal's rim: Geist 13 a name, Mono 11 the
 *  facts; 168px at most, wrapping onto more lines). */
const TEXT = { name: 6.9, mono: 6.6, chrome: 26, most: 168, nameLine: 16.25, factsLine: 14.3, base: 14, label: 7.2, labelH: 18 } as const

export function chipSize(n: RimNode): Size {
  if (n.kind === 'centre') return { w: RIM_GEOMETRY.centre, h: RIM_GEOMETRY.centre }
  const inner = TEXT.most - TEXT.chrome
  const name = n.name.length * TEXT.name
  const facts = n.facts.length * TEXT.mono
  const w = Math.min(TEXT.most, Math.max(name + TEXT.chrome, facts + 16))
  const lines = (x: number) => Math.max(1, Math.ceil(x / inner))
  return { w, h: TEXT.base + lines(name) * TEXT.nameLine + (n.facts ? lines(facts) * TEXT.factsLine : 0) }
}

interface Rect { x: number; y: number; w: number; h: number }
const over = (a: Rect, b: Rect, m = 0) => Math.abs(a.x - b.x) < (a.w + b.w) / 2 + m && Math.abs(a.y - b.y) < (a.h + b.h) / 2 + m
const inBox = (p: Pt, n: Rect, m: number) => Math.abs(p[0] - n.x) < n.w / 2 + m && Math.abs(p[1] - n.y) < n.h / 2 + m

/** A gentle curve between two chips, as a polyline: bowed away from the stage's middle (`flip`: towards it), or (a quiet
 *  link) well below. */
function curve(a: PlacedNode, b: PlacedNode, middle: number, bow: number, below: boolean, flip = false): Pt[] {
  const [dx, dy] = [b.x - a.x, b.y - a.y]
  const len = Math.hypot(dx, dy) || 1
  let [nx, ny] = [-dy / len, dx / len]
  const mx = (a.x + b.x) / 2
  if (below ? ny < 0 : (mx - middle || 1) * nx < 0) [nx, ny] = [-nx, -ny]
  if (flip) [nx, ny] = [-nx, -ny]
  const c: Pt = [mx + nx * bow * len, (a.y + b.y) / 2 + ny * bow * len]
  return Array.from({ length: 17 }, (_, i) => {
    const t = i / 16
    return [(1 - t) ** 2 * a.x + 2 * (1 - t) * t * c[0] + t * t * b.x, (1 - t) ** 2 * a.y + 2 * (1 - t) * t * c[1] + t * t * b.y] as Pt
  })
}
/** The bows a line the people carry may take (the records' lines keep theirs): the first that crosses least wins. */
const PEOPLE_BOWS: readonly [number, boolean][] = [[0.06, false], [0.06, true], [0.16, false], [0.16, true], [0.28, false], [0.28, true]]

function segmentsCross(a: Pt, b: Pt, c: Pt, d: Pt): boolean {
  const o = (p: Pt, q: Pt, r: Pt) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])
  return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0
}
const bounds = (p: Pt[]) => { let [x1, y1, x2, y2] = [Infinity, Infinity, -Infinity, -Infinity]; for (const [x, y] of p) { x1 = Math.min(x1, x); y1 = Math.min(y1, y); x2 = Math.max(x2, x); y2 = Math.max(y2, y) } return [x1, y1, x2, y2] as const }
const crosses = (p: Pt[], q: Pt[]) => {
  const [a, b] = [bounds(p), bounds(q)]
  if (a[2] < b[0] || b[2] < a[0] || a[3] < b[1] || b[3] < a[1]) return false
  return p.some((a, i) => i > 0 && q.some((c, j) => j > 0 && segmentsCross(p[i - 1]!, a, q[j - 1]!, c)))
}
const shares = (a: { from: string; to: string }, b: { from: string; to: string }) => a.from === b.from || a.from === b.to || a.to === b.from || a.to === b.to

/** What is wrong with a drawing: chips on chips, lines of the records across one another, lines through chips; and,
 *  apart, a line the people carry across a line of the records (`carried`). Lines drawn at rest only, unless `quietToo`. */
export function faults(layout: Layout, quietToo = false): { overlaps: number; crossings: number; hits: number; carried: number } {
  const ns = Object.values(layout.nodes)
  const ls = layout.links.filter(l => quietToo || !l.quiet)
  let overlaps = 0, crossings = 0, hits = 0, carried = 0
  for (let i = 0; i < ns.length; i++) for (let j = i + 1; j < ns.length; j++) if (over(ns[i]!, ns[j]!, 8)) overlaps++
  for (let i = 0; i < ls.length; i++) {
    for (let j = i + 1; j < ls.length; j++) {
      const [a, b] = [ls[i]!, ls[j]!]
      if (shares(a, b) || !crosses(a.points, b.points)) continue
      if (a.person || b.person) carried++
      else crossings++
    }
  }
  for (const l of ls) for (const n of ns) if (n.id !== l.from && n.id !== l.to && l.points.some(p => inBox(p, n, 4))) hits++
  return { overlaps, crossings, hits, carried }
}

const wordBox = (l: LaidLink, text: string): Rect => ({ x: l.label[0], y: l.label[1], w: text.length * TEXT.label + 12, h: TEXT.labelH })
/** The words (of the lines drawn at rest) sitting on a chip or on one another: none on a good drawing. */
export function labelHits(layout: Layout, text: (id: string) => string): number {
  const ns = Object.values(layout.nodes)
  const boxes = layout.links.filter(l => !l.quiet && text(l.id) !== '').map(l => wordBox(l, text(l.id)))
  let n = 0
  for (const b of boxes) for (const c of ns) if (over(b, c)) n++
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) if (over(boxes[i]!, boxes[j]!)) n++
  return n
}

function* orders<T>(xs: T[]): Generator<T[]> {
  if (xs.length < 2) { yield xs; return }
  for (let i = 0; i < xs.length; i++) for (const rest of orders([...xs.slice(0, i), ...xs.slice(i + 1)])) yield [xs[i]!, ...rest]
}

const lengthOf = (p: Pt[]) => Math.hypot(p.at(-1)![0] - p[0]![0], p.at(-1)![1] - p[0]![1])

function arcLayout(rim: RimModel, width: number, size: (n: RimNode) => Size): Layout {
  const G = RIM_GEOMETRY
  const cx = width / 2
  const cy = G.top + G.centre / 2
  const rim1Y = cy + G.centre / 2 + G.toRim1 + Math.max(0, ...rim.rim1.map(n => size(n).h)) / 2
  const many = rim.rim1.length > 2
  const dx = many ? Math.min(width * G.bridgesAt, G.bridgesMost) : Math.min(width * G.bridgeAt, G.bridgeMost)
  // with more than two bridges, the row bows down in the middle (u: -1 at its left end, 1 at its right)
  const drop = (u: number) => (many ? G.bridgesDrop * (1 - u * u) : 0)
  const rx = Math.min(width / 2 - G.side - Math.max(0, ...rim.rim2.map(n => size(n).w)) / 2, G.most)
  const yc = rim1Y - G.lift
  const sized = (n: RimNode, x: number, y: number): PlacedNode => ({ id: n.id, rim: n.rim, x, y, ...size(n) })
  const fixed: PlacedNode[] = [sized(rim.centre, cx, cy)]
  rim.rim1.forEach((n, i) => {
    const u = rim.rim1.length === 1 ? 0 : -1 + (2 * i) / (rim.rim1.length - 1)
    fixed.push(sized(n, cx + u * dx, rim1Y + drop(u)))
  })
  const byId = new Map(rim.rim2.map(n => [n.id, n]))
  const tied = (n: RimNode) => rim.links.filter(l => !l.quiet && (l.from === n.id || l.to === n.id))
  const ends = (n: RimNode) => tied(n).map(l => (l.from === n.id ? l.to : l.from))
  // the first order tried: by the mean x of the bridges a record ties a node to (else beside the node that brought it in;
  // else, carried by the people only, under the people's node)
  const bridgeX = (n: RimNode): number => {
    const records = tied(n).filter(l => !l.person).map(l => (l.from === n.id ? l.to : l.from))
    const xs = records.filter(id => !byId.has(id)).map(id => fixed.find(f => f.id === id)?.x ?? cx)
    if (xs.length) return xs.reduce((s, x) => s + x, 0) / xs.length
    const partner = records.find(id => byId.has(id))
    if (partner) return bridgeX(byId.get(partner)!) + 1
    return fixed.find(f => f.id === PEOPLE_ID)?.x ?? cx
  }
  // what a node has beside it on rim 2 (a link to another node there): such nodes sit outward, nearer the stage's edge
  const chained = (n: RimNode) => ends(n).filter(id => byId.has(id)).length
  const side = (n: RimNode) => (bridgeX(n) < cx ? -1 : 1)
  const keyed = [...rim.rim2].sort((a, b) => bridgeX(a) - bridgeX(b) || side(a) * (chained(a) - chained(b)))

  // the arc, left end to right end: the nodes of the bridges on the left take its left half, the others its right half,
  // the bottom between them left free (a rim with one bridge takes the whole arc; all on one side of several, that side
  // and a little past the bottom)
  const nLeft = keyed.filter(n => side(n) < 0).length
  const span = (i: number, n: number, from: number, to: number) => (n === 1 ? (from + to) / 2 : from + (i * (to - from)) / (n - 1))
  const oneBridge = rim.rim1.length < 2
  const angle = (i: number) => {
    const n = keyed.length
    if (oneBridge) return span(i, n, 0, Math.PI)
    if (nLeft === n) return span(i, n, 0, Math.PI / 2 + 0.3)
    if (nLeft === 0) return span(i, n, Math.PI / 2 - 0.3, Math.PI)
    return i < nLeft ? span(i, nLeft, 0, Math.PI / 2 - 0.18) : span(i - nLeft, n - nLeft, Math.PI / 2 + 0.18, Math.PI)
  }
  const place = (order: RimNode[], ry: number, bend = false): Layout => {
    const nodes: Record<string, PlacedNode> = Object.fromEntries(fixed.map(n => [n.id, n]))
    order.forEach((n, i) => {
      nodes[n.id] = sized(n, cx - rx * Math.cos(angle(i)), yc + ry * Math.sin(angle(i)))
    })
    const laid = (l: RimLink, bow: number, flip = false): LaidLink => ({
      id: l.id, from: l.from, to: l.to, quiet: l.quiet, label: [0, 0] as Pt, ...(l.person ? { person: true } : {}),
      points: curve(nodes[l.from]!, nodes[l.to]!, cx, bow, l.quiet, flip),
    })
    const drawn = rim.links.filter(l => nodes[l.from] && nodes[l.to])
    const carried = (l: RimLink) => l.person && l.from === PEOPLE_ID
    const links: LaidLink[] = drawn.filter(l => !carried(l)).map(l => laid(l, l.quiet ? 0.4 : 0.06))
    // each line the people carry: (`bend`) the bow that crosses the fewest lines and runs through no chip
    const chips = Object.values(nodes)
    for (const l of drawn.filter(carried)) {
      let best: { k: LaidLink; cost: number } | undefined
      for (const [bow, flip] of bend ? PEOPLE_BOWS : PEOPLE_BOWS.slice(0, 1)) {
        const k = laid(l, bow, flip)
        const through = chips.filter(n => n.id !== k.from && n.id !== k.to && k.points.some(p => inBox(p, n, 4))).length
        const across = links.filter(o => !o.quiet && !shares(o, k) && crosses(o.points, k.points)).length
        const cost = through * 100 + across
        if (!best || cost < best.cost) best = { k, cost }
        if (cost === 0) break
      }
      links.push(best!.k)
    }
    return { width, height: 0, mode: 'arc', nodes, rims: { 1: [], 2: order.map(n => n.id) }, groups: [], links, labels: [], arcs: [] }
  }
  // a drawing with a fault loses to one without; then the one whose people's lines cross the fewest; then the order
  // closest to the first one tried; then the shorter lines
  const score = (l: Layout) => {
    const f = faults(l)
    const moved = l.rims[2].reduce((s, id, i) => s + Math.abs(i - keyed.findIndex(n => n.id === id)), 0)
    return f.overlaps * 1e6 + (f.crossings + f.hits) * 1e4 + f.carried * 2e3 + moved * 400 + l.links.reduce((s, k) => s + (k.quiet ? 0 : lengthOf(k.points)), 0)
  }
  const best = (ry: number) => {
    let top = place(keyed, ry)
    let low = score(top)
    const tryOrder = (o: RimNode[]) => { const l = place(o, ry); const s = score(l); if (s < low - 1e-6) { low = s; top = l; return true } return false }
    // each half in every order (the halves stay as `side` set them), while that is a handful; else swaps
    const left = keyed.slice(0, nLeft)
    const right = keyed.slice(nLeft)
    const count = (n: number): number => (n < 2 ? 1 : n * count(n - 1))
    if (count(left.length) * count(right.length) <= 720) {
      for (const l of orders(left)) for (const r of orders(right)) tryOrder([...l, ...r])
    } else {
      // a longer rim 2: from the first order, swap pairs while a swap helps
      let cur = keyed
      for (let improved = true; improved;) {
        improved = false
        for (let i = 0; i < cur.length; i++) for (let j = i + 1; j < cur.length; j++) {
          const o = [...cur];
          [o[i], o[j]] = [o[j]!, o[i]!]
          if (tryOrder(o)) { cur = o; improved = true }
        }
      }
    }
    // the order found, each line the people carry then given its best bow
    const bent = place(top.rims[2].map(id => byId.get(id)!), ry, true)
    const s = score(bent)
    return s < low ? { layout: bent, score: s } : { layout: top, score: low }
  }
  let ry: number = G.depth
  let chosen = best(ry)
  for (let k = 0; k < 6 && chosen.score >= 1e6; k++) chosen = best((ry += G.grow))
  const layout = chosen.layout
  layout.rims[1] = [...rim.rim1].sort((a, b) => layout.nodes[a.id]!.x - layout.nodes[b.id]!.x).map(n => n.id)
  const lowest = Math.max(...Object.values(layout.nodes).map(n => n.y + n.h / 2))
  layout.height = lowest + 72
  layout.arcs = arcs(rim, { cx, cy, rim1Y, dx, rx, yc, ry, drop: drop(0) })
  layout.labels = eyebrows(layout, cx, rim1Y, lowest)
  edgeLabels(layout, rim.links)
  return layout
}

/** The two rims' faint arcs: rim 1's, the half-ellipse that passes under the bridges, and rim 2's, through its chips. */
function arcs(rim: RimModel, g: { cx: number; cy: number; rim1Y: number; dx: number; rx: number; yc: number; ry: number; drop: number }): Layout['arcs'] {
  const half = (cx: number, cy: number, rx: number, ry: number): Pt[] => Array.from({ length: 49 }, (_, i) => { const t = (i * Math.PI) / 48; return [cx - rx * Math.cos(t), cy + ry * Math.sin(t)] as Pt })
  const out: Layout['arcs'] = []
  if (rim.rim1.length) {
    const ry1 = g.rim1Y - g.cy + 96 + g.drop
    out.push({ rim: 1, points: half(g.cx, g.cy, (rim.rim1.length === 1 ? 160 : g.dx) / Math.sqrt(1 - ((g.rim1Y - g.cy) / ry1) ** 2), ry1) })
  }
  if (rim.rim2.length) out.push({ rim: 2, points: half(g.cx, g.yc, g.rx, g.ry) })
  return out
}

/** The rims' names: "Through" inside the arch, where nothing is; "It reaches" under the arc. */
function eyebrows(layout: Layout, cx: number, rim1Y: number, lowest: number): RimLabel[] {
  const ns = Object.values(layout.nodes)
  const rest = layout.links.filter(l => !l.quiet).flatMap(l => l.points)
  const free = (x: number, y: number) => !ns.some(n => over({ x, y, w: 80, h: 16 }, n, 8)) && !rest.some(p => Math.abs(p[0] - x) < 48 && Math.abs(p[1] - y) < 14)
  const out: RimLabel[] = []
  if (layout.rims[1].length) {
    const span = lowest - rim1Y
    const spots = [0.45, 0.35, 0.55, 0.25, 0.65].flatMap(f => [0, 70, -70, 140, -140].map(d => [cx + d, rim1Y + span * f] as Pt))
    const at = spots.find(([x, y]) => free(x, y)) ?? spots[0]!
    out.push({ key: 'rim-1', text: RIM_LABEL[1], x: at[0], y: at[1] })
  }
  if (layout.rims[2].length) out.push({ key: 'rim-2', text: RIM_LABEL[2], x: cx, y: lowest + 40 })
  return out
}

/** Where each link's word sits: on its line, clear of every chip, of the other words and of the rims' names; else where
 *  it hurts least. The lines drawn at rest first. */
function edgeLabels(layout: Layout, links: RimLink[]) {
  const ns = Object.values(layout.nodes)
  // a line the people carry has no word at rest: its place is found for its words when lit (whose it is), after the rest
  const text = new Map(links.map(l => [l.id, l.edge || l.label]))
  const taken: Rect[] = layout.labels.map(l => ({ x: l.x, y: l.y, w: l.text.length * TEXT.label + 12, h: TEXT.labelH }))
  const rest = (k: LaidLink) => !k.quiet && !k.person
  for (const l of [...layout.links.filter(rest), ...layout.links.filter(k => !rest(k))]) {
    let best: { p: Pt; cost: number } | undefined
    // along the line from its middle outward, then (a line too short for its word) just beside it
    const along = Array.from({ length: 15 }, (_, i) => i + 1).sort((a, b) => Math.abs(a - 8) - Math.abs(b - 8))
    const spots = [...along.map(i => l.points[i]!), ...[-1, 1].flatMap(side => along.map(i => { const [a, b] = [l.points[i - 1]!, l.points[i + 1]!]; const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [l.points[i]![0] + (side * (a[1] - b[1]) * 14) / len, l.points[i]![1] + (side * (b[0] - a[0]) * 14) / len] as Pt }))]
    for (const p of spots) {
      l.label = p
      const b = wordBox(l, text.get(l.id) ?? '')
      const cost = ns.filter(n => over(b, n)).length * 100 + taken.filter(o => over(b, o)).length * 100
        + layout.links.filter(k => k !== l && rest(k) && k.points.some(q => inBox(q, b, 0))).length + (p === l.points[8] || along.includes(l.points.indexOf(p)) ? 0 : 0.5)
      if (!best || cost < best.cost) best = { p, cost }
      if (cost === 0) break
    }
    l.label = best!.p
    taken.push(wordBox(l, text.get(l.id) ?? ''))
  }
}

/** Under 900px: no placement. Each bridge and what it reaches, one group each; a node tied to two bridges is under the
 *  first a record ties it to, one tied only to another node of rim 2 under that node's, one only the people carry under
 *  the people's — whose group lists, as `carried`, the rest of what they carry. */
function rowsLayout(rim: RimModel, width: number): Layout {
  const group = new Map<string, string>()
  const bridges = rim.rim1.map(n => n.id)
  const records = rim.links.filter(l => !l.quiet && !l.person)
  for (let again = true; again;) {
    again = false
    for (const n of rim.rim2) {
      if (group.has(n.id)) continue
      const ends = records.filter(l => l.from === n.id || l.to === n.id).map(l => (l.from === n.id ? l.to : l.from))
      const at = ends.find(id => bridges.includes(id)) ?? ends.map(id => group.get(id)).find(x => x !== undefined)
      if (at !== undefined) { group.set(n.id, at); again = true }
    }
  }
  const carried = rim.links.filter(l => l.from === PEOPLE_ID && l.by).map(l => l.to)
  for (const id of carried) if (!group.has(id)) group.set(id, PEOPLE_ID)
  const groups = bridges.map(b => {
    const ids = rim.rim2.filter(n => (group.get(n.id) ?? bridges[0]) === b).map(n => n.id)
    const also = b === PEOPLE_ID ? carried.filter(id => !ids.includes(id)) : []
    return { bridge: b, ids, ...(also.length ? { carried: also } : {}) }
  })
  if (!groups.length && rim.rim2.length) groups.push({ bridge: '', ids: rim.rim2.map(n => n.id) })
  return { width, height: 0, mode: 'rows', nodes: {}, rims: { 1: bridges, 2: groups.flatMap(x => x.ids) }, groups, links: [], labels: [], arcs: [] }
}

/** The radial for a stage `width` wide; `measured` the chips' own sizes once drawn. */
export function rimLayout(rim: RimModel, width: number, measured?: Record<string, Size>): Layout {
  if (width < RIM_GEOMETRY.wideFrom) return rowsLayout(rim, width)
  return arcLayout(rim, width, n => measured?.[n.id] ?? chipSize(n))
}
