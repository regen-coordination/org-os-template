/** The DAO map's layout (spec §8.2), in code so a skin cannot move a node (L4-R2): layered top to bottom by
 *  authority, ordered within a layer to keep edges from crossing, the main Safe big at the centre, linked Systems
 *  to the start side. Pure and deterministic: the same items and links give the same layout, in any order.
 *  Coordinates are each node's top-left corner, left to right; the renderer mirrors them for a right-to-left page. */

export type Layer = 0 | 1 | 2 | 3 | 'linked'
/** A node of the map. `id` is the Resource id (`system:<id>`) or a hat's ref (G-7); `section` is the Resource's
 *  `facts.section`; `facts` are the source Resource's, for visibility. `role` is a hat's: council → decides,
 *  signer and operations → acts. */
export interface MapItem {
  id: string; kind: string; name: string; section?: string; role?: 'decides' | 'acts'; facts?: Record<string, unknown>
  /** The hat word when the viewer is not admitted to the record's `name` (rule 3, E-70): `name` then reads
   *  "<hat> only" and the node draws it as every restricted field is drawn. */
  nameKept?: string
  /** A System whose last read failed: it never wins the main Safe's tie (walk 2026-11-04). */
  failed?: true
  /** A System composed and not deployed (`isComposedRead`): never the main Safe (whole-platform walk I1). */
  composed?: true
  /** The labelled group a grouped map draws the node in (a network's project: its home, or "Independent"). */
  group?: string
}
export interface MapLink { from: string; to: string; label: string
  /** Drawn dashed: a link of the records not yet confirmed (a draft). */
  dashed?: boolean }
export interface Placed { id: string; layer: Layer; x: number; y: number; w: number; big: boolean }
export interface MapLayout {
  nodes: Placed[]; width: number; height: number; mainSafe: string | null; narrow: boolean
  /** The labelled frames of a grouped layout (`layoutGroups`), each round its nodes. */
  frames?: GroupFrame[]
  /** A grouped layout of single columns side by side: its edges run side to side (HouseEdge's `across`). */
  across?: boolean
  /** A routed layout's lanes: how far from a frame's border, inside it and outside it, its lines may run besides a
   *  card's margin (the board's: the middle of a frame's padding; the middle of the gutter between two frames). */
  lanes?: { inside: number[]; outside: number[] }
  /** A routed layout's frame padding: a line had rather not run inside it, along the frame. */
  band?: number
  /** Links (`from>to`) that rest unseen at this width, though the map would draw them at rest (the board's links between
   *  frames, on a map of one column: they would run the board's whole height). */
  hush?: string[]
}
/** A group of a grouped map: its label (a project's home, "People") and its nodes, in order; at most `columns` across
 *  (2 by default). `span` are ids drawn across the whole group, each on a row of its own (a node whose words must be read
 *  whole). `beside` makes the group two columns: each of its ids in the first, and what it lists for that id in the
 *  second, beside it from its row down (a person, and the projects that connect through them); `mirror` swaps the two
 *  columns (what is beside first, then the id). `under` names the label of another group this one is drawn directly
 *  below, in that group's column (a home that is part of another home). */
export interface MapGroup {
  label: string; ids: string[]; columns?: number; span?: string[]; beside?: Record<string, string[]>; mirror?: boolean; under?: string
}
/** A labelled frame of a grouped layout. `tag` is said after its label in its eyebrow ("part of Regen Coordination");
 *  a `bare` frame is laid out but not drawn (a home with nothing on record: its card alone). */
export interface GroupFrame { label: string; x: number; y: number; w: number; h: number; tag?: string; bare?: boolean }

/** The spec's numbers. The node widths equal house.css's `--w-node-min`, `--w-node` and `--w-node-big` (CC-12).
 *  `nodeH` and `bigH` are the heights a node and the big node are laid out at, and drawn at (house.css's `--h-node`
 *  and `--h-node-big`): a name and a line of facts; the big one adds its eyebrow and the display face. */
export const LAYOUT = {
  layerGap: 64, layerGapNarrow: 52, colGap: 16, nodeMin: 148, nodeMax: 200, big: 236, narrowAt: 680, nodeH: 56, bigH: 84,
} as const

const TREASURY = 'organization/treasury'
const ROW_LAYERS = [0, 1, 2, 3] as const
type RowLayer = (typeof ROW_LAYERS)[number]
const EPSILON = 1e-9

const byName = (a: MapItem, b: MapItem) => a.name.localeCompare(b.name, 'en') || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)

/** §8.2's layer for an item on its own: Snapshot spaces and the hats that decide at the top (0); the roles that act
 *  and the wallets they hold (1); Safes (2); what the treasuries feed, and any kind the map does not know (3); link
 *  Systems in the linked group. Only a hat reads its role; a hat with no role acts. */
export function layerOf(item: MapItem): Layer {
  if (item.kind === 'link') return 'linked'
  if (item.kind === 'safe') return 2
  if (item.kind === 'hat' && item.role === 'decides') return 0
  if (item.kind === 'hat' && item.role === 'acts') return 1
  if (item.kind === 'snapshot-space') return 0
  if (item.kind === 'hat' || item.kind === 'hats-tree' || item.kind === 'wallet') return 1
  return 3
}

/** Each id once, the first listing winning. */
const unique = (items: MapItem[]) => {
  const seen = new Map<string, MapItem>()
  for (const i of items) if (!seen.has(i.id)) seen.set(i.id, i)
  return [...seen.values()]
}

/** Links between two different items that are both on the map. */
const linksAmong = (items: MapItem[], links: MapLink[]) => {
  const known = new Set(items.map(i => i.id))
  return links.filter(k => k.from !== k.to && known.has(k.from) && known.has(k.to))
}

/** The DAO's main Safe: the Safe in `organization/treasury` (if several, the one more edges point at), else the Safe
 *  most edges point at; never a Safe whose read failed while one was read; never a composed Safe (it is a plan, not the
 *  org's treasury: walk I1); a tie goes by name. `null` when the map has no deployed Safe. */
export function mainSafeOf(items: MapItem[], links: MapLink[]): string | null {
  const all = unique(items)
  const safes = all.filter(i => i.kind === 'safe' && !i.composed)
  if (!safes.length) return null
  const known = new Set(all.map(i => i.id))
  const incoming = (id: string) => links.filter(k => k.to === id && k.from !== id && known.has(k.from)).length
  const inTreasury = safes.filter(s => s.section === TREASURY)
  const pool = inTreasury.length ? inTreasury : safes
  const failed = (i: MapItem) => (i.failed ? 1 : 0)
  // a Safe that was read always goes before one whose read failed, whatever points at it (review I-1)
  return [...pool].sort((a, b) => failed(a) - failed(b) || incoming(b.id) - incoming(a.id) || byName(a, b))[0]!.id
}

/** Lays the map out for a canvas `width` wide. */
export function layoutMap(items: MapItem[], links: MapLink[], opts: { width: number }): MapLayout {
  const narrow = opts.width < LAYOUT.narrowAt
  const all = unique(items).sort(byName)
  if (!all.length) return { nodes: [], width: 0, height: 0, mainSafe: null, narrow }
  const edges = linksAmong(all, links)
  const main = mainSafeOf(all, edges)
  const item = new Map(all.map(i => [i.id, i]))

  // Layers: §8.2's, except that a Safe another Safe administers sits with what the treasury feeds.
  const layer = new Map<string, Layer>(all.map(i => {
    const fed = i.kind === 'safe' && i.id !== main && edges.some(k => k.to === i.id && item.get(k.from)!.kind === 'safe')
    return [i.id, fed ? 3 : layerOf(i)]
  }))
  const near = new Map<string, Set<string>>(all.map(i => [i.id, new Set<string>()]))
  for (const k of edges) { near.get(k.from)!.add(k.to); near.get(k.to)!.add(k.from) }

  const order = new Map<RowLayer, MapItem[]>(ROW_LAYERS.map(n => [n, all.filter(i => layer.get(i.id) === n)]))
  const linked = all.filter(i => layer.get(i.id) === 'linked')
  for (const n of [1, 2, 3] as const) sweep(order, n, n - 1, layer, near, edges)
  for (const n of [2, 1, 0] as const) sweep(order, n, n + 1, layer, near, edges)

  const placed = narrow
    ? placeNarrow(order, linked, main, opts.width)
    : placeWide(order, linked, main, opts.width)
  const rank = (p: Placed) => (p.layer === 'linked' ? 4 : p.layer)
  const nodes = placed.nodes.sort((a, b) => rank(a) - rank(b) || a.y - b.y || a.x - b.x)
  const height = Math.max(...nodes.map(p => p.y + (p.big ? LAYOUT.bigH : LAYOUT.nodeH)))
  return { nodes, width: placed.width, height, mainSafe: main, narrow }
}

/** One pass of the barycentre heuristic over layer `n`, against layer `ref`: each node goes by the mean position of
 *  its neighbours in `ref` (a node with none keeps its own), ties by name. Then a node tied only to others in its
 *  own layer moves beside them (`settle`). */
function sweep(order: Map<RowLayer, MapItem[]>, n: RowLayer, ref: number, layer: Map<string, Layer>, near: Map<string, Set<string>>,
  edges: MapLink[]) {
  const row = order.get(n)!
  if (!row.length) return
  const pos = (id: string) => {
    const l = layer.get(id)
    if (typeof l !== 'number') return null
    const r = order.get(l)!
    return (r.findIndex(i => i.id === id) + 0.5) / r.length
  }
  const key = new Map(row.map(i => {
    const at = [...near.get(i.id)!].filter(o => layer.get(o) === ref).map(o => pos(o)!)
    return [i.id, at.length ? at.reduce((s, p) => s + p, 0) / at.length : pos(i.id)!]
  }))
  row.sort((a, b) => {
    const d = key.get(a.id)! - key.get(b.id)!
    return Math.abs(d) > EPSILON ? d : byName(a, b)
  })
  settle(row, layer, near, edges)
}

/** A node whose only neighbours are in its own layer sits beside them: before the one it points at, after the one
 *  that points at it, and between two or more (after the lower median). The barycentre cannot place these. */
function settle(row: MapItem[], layer: Map<string, Layer>, near: Map<string, Set<string>>, edges: MapLink[]) {
  const n = layer.get(row[0]!.id)
  const lone = row.filter(i => {
    const others = [...near.get(i.id)!].filter(o => typeof layer.get(o) === 'number')
    return others.length > 0 && others.every(o => layer.get(o) === n)
  }).sort(byName)
  for (const node of lone) {
    row.splice(row.indexOf(node), 1)
    const at = row.map((i, idx) => (near.get(node.id)!.has(i.id) ? idx : -1)).filter(idx => idx >= 0)
    let slot: number
    if (at.length === 1) {
      const points = edges.some(k => k.from === node.id && k.to === row[at[0]!]!.id)
      slot = points ? at[0]! : at[0]! + 1
    } else slot = at[Math.floor((at.length - 1) / 2)]! + 1
    row.splice(slot, 0, node)
  }
}

/** A layer's row with the main Safe at its centre: the others split, the first half before it. */
function aroundMain(row: MapItem[], main: string | null) {
  const m = row.find(i => i.id === main)
  if (!m) return null
  const others = row.filter(i => i !== m)
  const half = Math.floor(others.length / 2)
  return { main: m, before: others.slice(0, half), after: others.slice(half) }
}

/** Wide: each layer one centred row, the main Safe at the canvas's centre; the widest node width (`nodeMin`–`nodeMax`)
 *  that fits; the linked group a column at the start side of layers 2–3. A map that cannot fit overflows to the end
 *  (and to the start only as far as it must). */
function placeWide(order: Map<RowLayer, MapItem[]>, linked: MapItem[], main: string | null, width: number) {
  const { colGap: g, big, nodeMin, nodeMax, nodeH, bigH, layerGap } = LAYOUT
  const rows = ROW_LAYERS.filter(n => order.get(n)!.length)
  const extents = (w: number) => {
    const ext = new Map(rows.map(n => {
      const split = aroundMain(order.get(n)!, main)
      if (split) return [n, { left: big / 2 + split.before.length * (w + g), right: big / 2 + split.after.length * (w + g) }]
      const half = (order.get(n)!.length * (w + g) - g) / 2
      return [n, { left: half, right: half }]
    }))
    const lower = rows.filter(n => n >= 2).map(n => ext.get(n)!.left)
    const linkLeft = linked.length ? (lower.length ? Math.max(...lower) + g + w : w) : 0
    const left = Math.max(0, linkLeft, ...[...ext.values()].map(e => e.left))
    const right = Math.max(0, ...[...ext.values()].map(e => e.right))
    return { ext, linkLeft, left, right }
  }
  let w = nodeMax
  while (w > nodeMin) {
    const e = extents(w)
    if (e.left <= width / 2 && e.right <= width / 2) break
    w -= 1
  }
  const { linkLeft, left, right } = extents(w)
  const c = Math.max(width / 2, left)
  const nodes: Placed[] = []
  let top = 0
  let linkTop: number | null = null
  for (const n of rows) {
    const row = order.get(n)!
    const split = aroundMain(row, main)
    const rowH = split ? bigH : nodeH
    if (n >= 2 && linkTop === null) linkTop = top
    const at = (i: MapItem, x: number, isBig = false) =>
      nodes.push({ id: i.id, layer: n, x, y: top + (rowH - (isBig ? bigH : nodeH)) / 2, w: isBig ? big : w, big: isBig })
    if (split) {
      at(split.main, c - big / 2, true)
      split.before.forEach((i, k) => at(i, c - big / 2 - (split.before.length - k) * (w + g)))
      split.after.forEach((i, k) => at(i, c + big / 2 + g + k * (w + g)))
    } else {
      const x0 = c - (row.length * (w + g) - g) / 2
      row.forEach((i, k) => at(i, x0 + k * (w + g)))
    }
    top += rowH + layerGap
  }
  const start = linkTop ?? (rows.length ? top : 0)
  const lx = c - Math.max(width / 2, linkLeft)
  linked.forEach((i, k) => nodes.push({ id: i.id, layer: 'linked', x: lx, y: start + k * (nodeH + g), w, big: false }))
  return { nodes, width: Math.max(width, c + right) }
}

/** Narrow: each layer on a three-column grid (one node in the middle column, two in the outer ones), wrapping onto
 *  more grid rows; the main Safe in the middle column of layer 2's first; the linked group a two-column row under
 *  the last layer. */
function placeNarrow(order: Map<RowLayer, MapItem[]>, linked: MapItem[], main: string | null, width: number) {
  const { colGap: g, nodeMax, nodeH, bigH, layerGapNarrow } = LAYOUT
  const w = Math.max(1, Math.min(nodeMax, Math.floor((width - 2 * g) / 3)))
  const grid = 3 * w + 2 * g
  const x0 = Math.max(0, (width - grid) / 2)
  const COLS: Record<number, number[]> = { 1: [1], 2: [0, 2], 3: [0, 1, 2] }
  const nodes: Placed[] = []
  let top = 0
  const gridRow = (n: Layer, cells: Array<[MapItem, number]>, cw: number, step: number) => {
    const isBig = cells.some(([i]) => i.id === main)
    const rowH = isBig ? bigH : nodeH
    for (const [i, col] of cells) {
      const b = i.id === main
      nodes.push({ id: i.id, layer: n, x: x0 + col * step, y: top + (rowH - (b ? bigH : nodeH)) / 2, w: cw, big: b })
    }
    return rowH
  }
  const chunks = (row: MapItem[]) => Array.from({ length: Math.ceil(row.length / 3) }, (_, k) => row.slice(k * 3, k * 3 + 3))
  let any = false
  for (const n of ROW_LAYERS) {
    const row = order.get(n)!
    if (!row.length) continue
    if (any) top += layerGapNarrow
    any = true
    const split = aroundMain(row, main)
    const lines: Array<Array<[MapItem, number]>> = []
    if (split) {
      const before = split.before.at(-1)
      const after = split.after[0]
      lines.push([...(before ? [[before, 0] as [MapItem, number]] : []), [split.main, 1], ...(after ? [[after, 2] as [MapItem, number]] : [])])
      const rest = [...split.before.slice(0, -1), ...split.after.slice(1)]
      for (const c of chunks(rest)) lines.push(c.map((i, k) => [i, COLS[c.length]![k]!]))
    } else for (const c of chunks(row)) lines.push(c.map((i, k) => [i, COLS[c.length]![k]!]))
    lines.forEach((cells, k) => { if (k) top += g; top += gridRow(n, cells, w, w + g) })
  }
  if (linked.length) {
    if (any) top += layerGapNarrow
    const w2 = Math.max(1, Math.floor((grid - g) / 2))
    for (let k = 0; k < linked.length; k += 2) {
      if (k) top += g
      top += gridRow('linked', linked.slice(k, k + 2).map((i, c) => [i, c]), w2, w2 + g)
    }
  }
  return { nodes, width: Math.max(width, x0 + grid) }
}

/** A grouped layout's numbers: the frame's padding round its nodes and the line its label takes above them (the linked
 *  group's frame, HouseMap's FRAME), the one gap between frames (across and down), a group's
 *  columns by default, and the least width a node keeps on a wide canvas before a row holds one frame fewer; and the
 *  frame's eyebrow (house.css: Mono 10, spaced .08em, inset --sp-8): about how wide each of its letters is, and its inset. */
export const GROUP = { pad: 12, head: 20, frameGap: 24, columns: 2, nodeLeast: 176, eyebrowCh: 6.8, labelInset: 12 } as const

/** A group's columns: with `beside`, two when anything is beside and one when nothing is (its ids are a column, never
 *  laid two across); else `columns` (no more than it has ids). */
export const columnsOf = (gr: MapGroup) => (gr.beside
  ? (Object.values(gr.beside).some(v => v.length) ? 2 : 1)
  : Math.max(1, Math.min(gr.columns ?? GROUP.columns, gr.ids.length)))

/** Lays a map out in labelled groups, for a canvas `width` wide: each group a frame holding its nodes on a grid at most
 *  `columns` across (a `span` id on a row of its own, `beside` ids in the second column by theirs), in the order given;
 *  the frames left to right in that order (a group `under` another drawn directly below it, centred in its column),
 *  wrapping onto rows that fit the width, a frame gap apart (across and down), each row
 *  centred. Wide, every node takes the widest width (`nodeMin`–`nodeMax`) at which as many
 *  one-column frames fit across as keep it at least `GROUP.nodeLeast`. Narrow, every frame takes the whole width, one
 *  under another. An id in two groups is drawn in the first. Pure: the same groups give the same layout. */
export function layoutGroups(groups: MapGroup[], opts: { width: number }): MapLayout {
  const width = opts.width
  const narrow = width < LAYOUT.narrowAt
  const { colGap: g, nodeMin, nodeMax, nodeH } = LAYOUT
  const { pad, head, frameGap: gap } = GROUP
  const kept = keptGroups(groups)
  if (!kept.length) return { nodes: [], width: 0, height: 0, mainSafe: null, narrow, frames: [] }
  const across = kept.every(gr => columnsOf(gr) === 1 || gr.beside !== undefined || (gr.span?.length ?? 0) > 0)
  const fit = (cols: number, nw: number) => cols * nw + (cols - 1) * g + 2 * pad
  // wide: as many one-column frames across as keep a node at least nodeLeast wide, and the node width they leave
  const k = Math.max(1, Math.floor((width + gap) / (GROUP.nodeLeast + 2 * pad + gap)))
  const wide = Math.max(nodeMin, Math.min(nodeMax, Math.floor((width - (k - 1) * gap) / k) - 2 * pad))
  const make = (wide: number) => kept.map(gr => {
    let cols = columnsOf(gr)
    let nw = narrow ? Math.max(1, Math.floor((width - 2 * pad - (cols - 1) * g) / cols)) : wide
    while (cols > 1 && fit(cols, nw) > width && !gr.beside) cols--
    if (fit(cols, nw) > width) nw = Math.max(1, Math.floor((width - 2 * pad - (cols - 1) * g) / cols))
    const span = new Set(gr.span ?? [])
    const cells: { id: string; col: number; row: number; across: boolean }[] = []
    let row = 0, col = 0
    for (const id of gr.ids) {
      if (gr.beside) {
        const by = gr.beside[id] ?? []
        const [own, side] = gr.mirror && cols > 1 ? [1, 0] : [0, 1]
        cells.push({ id, col: own, row, across: false })
        by.forEach((b, j) => cells.push({ id: b, col: side, row: row + j, across: false }))
        row += Math.max(1, by.length)
        continue
      }
      if (span.has(id) && cols > 1) {
        if (col > 0) { row++; col = 0 }
        cells.push({ id, col: 0, row, across: true })
        row++
        continue
      }
      cells.push({ id, col, row, across: false })
      if (++col === cols) { row++; col = 0 }
    }
    const rows = col > 0 ? row + 1 : row
    return { gr, cols, nw, cells, w: fit(cols, nw), h: head + 2 * pad + rows * nodeH + (rows - 1) * g }
  })
  // the columns: each group with the groups drawn under it (`under`), one below another, as wide as the widest
  let boxes = make(wide)
  let units = stacked(boxes)
  // the columns do not fit across at that width: narrower nodes, down to the least, until they do (else they wrap onto rows)
  const across1 = (us: typeof units) => us.reduce((s, u) => s + u.w, 0) + (us.length - 1) * gap <= width
  if (!narrow && units.length > 1 && !across1(units)) {
    for (let nw = wide - 2; nw >= nodeMin; nw -= 2) {
      const next = make(nw)
      const us = stacked(next)
      if (across1(us)) { boxes = next; units = us; break }
    }
  }
  const shelves: (typeof units)[] = []
  let used = 0
  for (const u of units) {
    const row = shelves.at(-1)
    if (row && !narrow && used + gap + u.w <= width) { row.push(u); used += gap + u.w } else { shelves.push([u]); used = u.w }
  }
  const total = Math.max(width, ...units.map(u => u.w))
  const nodes: Placed[] = []
  const frames: GroupFrame[] = []
  let top = 0
  for (const row of shelves) {
    const sum = row.reduce((s, u) => s + u.w, 0)
    const between = Math.min(row.length - 1, 1) * gap // the one gap, across as down; the row is centred
    let x = Math.max(0, (total - sum - between * (row.length - 1)) / 2)
    for (const u of row) {
      let y = top
      for (const b of u.boxes) {
        const bx = x + (u.w - b.w) / 2 // centred in its column
        frames.push({ label: b.gr.label, x: bx, y, w: b.w, h: b.h })
        for (const c of b.cells) {
          nodes.push({
            id: c.id, layer: 3, x: bx + pad + c.col * (b.nw + g), y: y + head + pad + c.row * (nodeH + g),
            w: c.across ? b.cols * b.nw + (b.cols - 1) * g : b.nw, big: false,
          })
        }
        y += b.h + gap
      }
      x += u.w + between
    }
    top += Math.max(...row.map(u => u.h)) + gap
  }
  return { nodes, width: total, height: top - gap, mainSafe: null, narrow, frames, across }
}

/** The columns of a grouped layout, in the order of their top groups: each group not drawn under another (`under`
 *  naming no group, or itself), with every group whose `under` leads up to it below it, in the order given; as wide as
 *  its widest, as tall as its groups and the gaps between. A loop of `under` is cut at the earliest group in it. */
function stacked<B extends { gr: MapGroup; w: number; h: number }>(boxes: B[]): { boxes: B[]; w: number; h: number }[] {
  const byLabel = new Map<string, B>()
  for (const b of boxes) if (!byLabel.has(b.gr.label)) byLabel.set(b.gr.label, b)
  const index = new Map(boxes.map((b, i) => [b, i]))
  const parentOf = (b: B) => (b.gr.under !== undefined && b.gr.under !== b.gr.label ? byLabel.get(b.gr.under) : undefined)
  const rootOf = (b: B): B => {
    const chain: B[] = [b]
    for (let p = parentOf(b); p; p = parentOf(p)) {
      const at = chain.indexOf(p)
      if (at >= 0) return chain.slice(at).reduce((m, x) => (index.get(x)! < index.get(m)! ? x : m))
      chain.push(p)
    }
    return chain.at(-1)!
  }
  const roots = boxes.map(rootOf)
  const units: { boxes: B[]; w: number; h: number }[] = []
  boxes.forEach((b, i) => {
    if (roots[i] !== b) return
    const members = [b, ...boxes.filter((x, j) => j !== i && roots[j] === b)]
    units.push({
      boxes: members, w: Math.max(...members.map(x => x.w)),
      h: members.reduce((s, x) => s + x.h, 0) + (members.length - 1) * GROUP.frameGap,
    })
  })
  return units
}

/** Each id once (the first group wins, an id before what is beside it), and no empty group. */
function keptGroups(groups: MapGroup[]): MapGroup[] {
  const seen = new Set<string>()
  const fresh = (id: string) => {
    if (seen.has(id)) return false
    seen.add(id)
    return true
  }
  return groups.map(gr => {
    const ids: string[] = []
    const beside: Record<string, string[]> = {}
    for (const id of gr.ids) {
      if (!fresh(id)) continue
      ids.push(id)
      if (gr.beside?.[id]) beside[id] = gr.beside[id]!.filter(fresh)
    }
    return { ...gr, ids, ...(gr.beside ? { beside } : {}) }
  }).filter(gr => gr.ids.length)
}

/** Whether a link's drawn path (HouseEdge's `d`: a line or one cubic, sampled) runs through what it has nothing to do
 *  with: a frame that holds neither of its ends, or another node. On a grouped board HouseMap draws such a link only while
 *  one of its ends is pointed at, focused or tapped (`revealCrossing`), so at rest no line runs through another home or
 *  behind a card. */
export function crossesFrame(d: string, a: Placed, b: Placed, frames: readonly GroupFrame[], nodes: readonly Placed[] = []): boolean {
  const pts = samplePath(d)
  const centre = (p: Placed) => ({ x: p.x + p.w / 2, y: p.y + LAYOUT.nodeH / 2 })
  const holds = (f: GroupFrame, c: { x: number; y: number }) => c.x >= f.x && c.x <= f.x + f.w && c.y >= f.y && c.y <= f.y + f.h
  const boxes = [
    ...frames.filter(f => !holds(f, centre(a)) && !holds(f, centre(b))).map(f => ({ x: f.x + 1, y: f.y + 1, w: f.w - 2, h: f.h - 2 })),
    ...nodes.filter(n => n.id !== a.id && n.id !== b.id).map(n => ({ x: n.x + 1, y: n.y + 1, w: n.w - 2, h: LAYOUT.nodeH - 2 })),
  ]
  return pts.slice(1).some((q, i) => boxes.some(r => segmentMeetsBox(pts[i]!, q, r)))
}

/** The points along a path of HouseEdge's form — `M x y L x y`, a right-angle route `M x y L x y L x y …`, or
 *  `M x y C x y x y x y` — a cubic in 16 steps. */
export function samplePath(d: string): { x: number; y: number }[] {
  const n = (d.match(/-?[\d.]+(?:e-?\d+)?/g) ?? []).map(Number)
  if (!d.includes('C')) return n.length >= 4 && n.length % 2 === 0 ? Array.from({ length: n.length / 2 }, (_, k) => ({ x: n[2 * k]!, y: n[2 * k + 1]! })) : []
  if (n.length !== 8) return []
  const [x0, y0, x1, y1, x2, y2, x3, y3] = n as [number, number, number, number, number, number, number, number]
  return Array.from({ length: 17 }, (_, k) => {
    const t = k / 16, u = 1 - t
    return { x: u * u * u * x0 + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t * x3, y: u * u * u * y0 + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t * y3 }
  })
}

/** Liang–Barsky: whether the segment p→q meets the box. */
function segmentMeetsBox(p: { x: number; y: number }, q: { x: number; y: number }, r: { x: number; y: number; w: number; h: number }): boolean {
  const dx = q.x - p.x, dy = q.y - p.y
  let t0 = 0, t1 = 1
  for (const [num, den] of [[p.x - r.x, -dx], [r.x + r.w - p.x, dx], [p.y - r.y, -dy], [r.y + r.h - p.y, dy]] as const) {
    if (den === 0) { if (num < 0) return false; continue }
    const t = num / den
    if (den < 0) { if (t > t1) return false; if (t > t0) t0 = t } else { if (t < t0) return false; if (t < t1) t1 = t }
  }
  return t0 <= t1
}
