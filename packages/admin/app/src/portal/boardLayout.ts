/** The board's frames on the canvas (iteration 4m; spaced, a canvas with things placed on it, in 4n), by the map's width.
 *  Pure: the same board and width give the same layout; HouseMap draws it (`layoutAt`) and routes its lines round the
 *  cards (map/route.ts), in the gutters between the frames.
 *
 *  - Every card of a width is one width (`cardWidth`), and every frame is as wide and as tall as what it holds: a frame
 *    of cards two to a row, or one; a frame with a frame nested in it, that frame and its padding. Frames sit a gutter
 *    apart (`BOARD_SPACE`), never stretched to fill a cell or to match a neighbour.
 *  - Wide (a map of 952px and more; from a 1168px page the plate leaves the page's column, up to 1360: iteration 4o) and
 *    two (696–951): placed by relation, not in rows. Down the left the host's frame with the core's nested in it, then
 *    the people with clear space above them. Beside it, a wide gutter apart (`gutterAt`), a column of one-card frames:
 *    the homes the host has a link with, the first with its card level with the host's (its line straight across). In
 *    wide a second column holds the proposed container atop it, its own card last so the home it has a link with, just
 *    under it, is a short straight line away; in two these follow the host's homes in the one column. Every other home
 *    goes near the frame it has the most links with: under it in its column, its card as level as the column lets with
 *    the card it is tied to (an organisation under another, by the project they share; one beside the person it is reached through — in
 *    two, under the people).
 *  - One (under 696): one column, in that order: the host ⊃ the core, the people, the container, the other homes.
 *
 *  Inside a frame of two to a row its own card comes first (the host's, in wide and two, last in its row), across the
 *  frame when its name does not fit a cell; two cards a resting line joins are set one under the other, so the line
 *  between them has room for its word; the rest fill the shorter column, and when the cards are odd the last single one
 *  goes across, so no slot is left empty. The people's frame keeps its order, two to a row: each person, then what
 *  they bring, lead or take part in with no home. */
import { GROUP, LAYOUT, type GroupFrame, type MapLayout, type Placed } from '../map/layers.ts'
import { linkKey, type Board, type BoardFrame } from './board.ts'

/** The map widths the board changes its columns at. */
export const BOARD_WIDTH = { two: 696, wide: 952 } as const
export type BoardMode = 'one' | 'two' | 'wide'
export const modeAt = (width: number): BoardMode => (width >= BOARD_WIDTH.wide ? 'wide' : width >= BOARD_WIDTH.two ? 'two' : 'one')

/** The room on the board, by mode: the least gutter between two frames (wide and two take more when the canvas has it,
 *  `gutterAt`), the gap between two cards of a frame side by side (`across`) and one under the other (`down`: room for a
 *  line's word, its 17px and a little), a frame's padding round its cards (its eyebrow takes `GROUP.head` more on top). */
export const BOARD_SPACE = {
  wide: { gutter: 56, across: 28, down: 28, pad: 20 },
  two: { gutter: 48, across: 28, down: 28, pad: 16 },
  one: { gutter: 28, across: 16, down: 24, pad: 12 },
} as const
type Space = (typeof BOARD_SPACE)[BoardMode]
/** A card's width on a board with room for it (iteration 4n's at 1440): a wider canvas widens the gutters, not the cards. */
export const BOARD_CARD = 184
/** A frame of more cards than this goes in a band across the board, under its columns (iteration 4p). */
export const BAND_MIN = 6
/** The widest gutter (iteration 4o: about 96, so a line between two frames has room for its word); a wider canvas leaves
 *  the rest either side. */
export const BOARD_GUTTER_MAX = 112

const { nodeH, nodeMax } = LAYOUT
const { head } = GROUP

interface Out { nodes: Placed[]; frames: GroupFrame[] }
/** A frame, or a column of frames, measured and ready to be set at a place. */
interface Block { w: number; h: number; draw(x: number, y: number, out: Out): void }

/** Whether two cards are joined by a line drawn at rest (either way). */
type Linked = (a: string, b: string) => boolean
/** What a frame's cells are read with: the resting lines, and whether a card's name is too long for a cell `w` wide. */
interface Cx { linked: Linked; long(id: string, w: number): boolean }
interface Cell { id: string; col: number; row: number; span: boolean }

/** About how many letters of a card's name one line of a card `w` wide holds (house.css: the sans at --fs-ui after its
 *  glyph and padding; on a narrow map, map.css, --fs-tiny with no glyph). */
export const nameRoom = (w: number, narrow: boolean): number => Math.floor((w - (narrow ? 16 : 46)) / (narrow ? 6.4 : 7))

/** The width of every card on a board `width` wide: in wide, what leaves two cards to a row in the host's frame (the
 *  core's nested in it) and two columns of one-card frames beside it, the least gutters between; in two, one such column;
 *  at most `BOARD_CARD`. Undefined in one: there the cards take their frame's width. */
export function cardWidth(width: number): number | undefined {
  const mode = modeAt(width)
  if (mode === 'one') return undefined
  const { gutter, across, pad } = BOARD_SPACE[mode]
  const rc = mode === 'wide' ? 2 : 1
  return Math.min(BOARD_CARD, nodeMax, Math.floor((width - across - (4 + 2 * rc) * pad - rc * gutter) / (2 + rc)))
}

/** The gutter between two frames on a board `width` wide: what the canvas leaves once the cards and their padding are
 *  set, shared between the gutters, at least the mode's and at most `BOARD_GUTTER_MAX`. */
export function gutterAt(width: number): number {
  const mode = modeAt(width)
  const { gutter, across, pad } = BOARD_SPACE[mode]
  if (mode === 'one') return gutter
  const rc = mode === 'wide' ? 2 : 1
  const cards = (2 + rc) * cardWidth(width)! + across + (4 + 2 * rc) * pad
  return Math.max(gutter, Math.min(BOARD_GUTTER_MAX, Math.floor((width - cards) / rc)))
}

/** The order a frame's cards are set in from the column `start`, `cols` to a row: as given, but a card a resting line
 *  joins to another is followed by it (beside it, two to a row; under it, one), and a card that would start such a pair
 *  in a row's last slot lets a card with no such line go first. */
function pairUp(ids: readonly string[], cols: number, start: number, linked: Linked): string[] {
  const left = [...ids]
  const out: string[] = []
  const partners = (x: string) => left.filter(y => y !== x && linked(x, y))
  const take = (x: string) => { left.splice(left.indexOf(x), 1); out.push(x) }
  while (left.length) {
    let x = left[0]!
    const col = (start + out.length) % cols
    if (cols > 1 && col === cols - 1 && partners(x).length) x = left.find(y => partners(y).length === 0) ?? x
    take(x)
    for (const p of partners(x)) {
      if (cols > 1 && (start + out.length) % cols === 0) break
      take(p)
    }
  }
  return out
}

/** A frame's cells, row by row: its cards `cols` to a row (`pairUp`, two joined cards side by side), its own card first;
 *  with an odd count two to a row, its own card across the frame (or, with none, its last card), so no slot is left
 *  empty; its own card across, too, when its name does not fit a cell (and then, if the others are odd, the last). */
function rowCells(f: BoardFrame, cols: number, cell: number, cx: Cx, linked: Linked): Cell[] {
  const ids = f.ids
  const hasHead = f.head !== undefined && ids[0] === f.head
  if (cols === 1) {
    const first = hasHead ? [f.head!] : []
    return [...first, ...pairUp(ids.slice(first.length), 1, 0, linked)].map((id, row) => ({ id, col: 0, row, span: false }))
  }
  const spanHead = hasHead && (ids.length % 2 === 1 || cx.long(f.head!, cell))
  const others = hasHead ? ids.slice(1) : ids
  const spanLast = (spanHead || !hasHead) && others.length % 2 === 1
  const seq = [...(hasHead ? [f.head!] : []), ...pairUp(others, cols, hasHead && !spanHead ? 1 : 0, linked)]
  const cells: Cell[] = []
  let at = 0
  seq.forEach((id, i) => {
    const across = (spanHead && i === 0) || (spanLast && i === seq.length - 1)
    if (across) {
      if (at % cols !== 0) at += cols - (at % cols)
      cells.push({ id, col: 0, row: at / cols, span: true })
      at += cols
      return
    }
    cells.push({ id, col: at % cols, row: Math.floor(at / cols), span: false })
    at++
  })
  return cells
}

/** A frame's cells two to a row with its joined cards one under the other (so the line between has room for its word):
 *  its own card first (`headEnd`: at the row's end), across when its name does not fit a cell; then each joined pair, then
 *  each single card, in the shorter column; when the count is odd, the last single card across the bottom. Null when
 *  nothing is joined, or that would leave a slot empty (the caller then sets the frame row by row). */
function stackedCells(f: BoardFrame, cell: number, cx: Cx, headEnd: boolean): Cell[] | null {
  const ids = f.ids
  const hasHead = f.head !== undefined && ids[0] === f.head
  const others = hasHead ? ids.slice(1) : [...ids]
  const pairs: string[][] = []
  const singles: string[] = []
  const used = new Set<string>()
  for (const x of others) {
    if (used.has(x)) continue
    const y = others.find(o => o !== x && !used.has(o) && cx.linked(x, o))
    used.add(x)
    if (y) { used.add(y); pairs.push([x, y]) } else singles.push(x)
  }
  if (!pairs.length) return null
  const cells: Cell[] = []
  const h = [0, 0]
  if (hasHead) {
    if (cx.long(f.head!, cell)) { cells.push({ id: f.head!, col: 0, row: 0, span: true }); h[0] = h[1] = 1 } else {
      const c = headEnd ? 1 : 0
      cells.push({ id: f.head!, col: c, row: 0, span: false })
      h[c] = 1
    }
  }
  // an odd count leaves the last single card across the bottom
  const odd = (h[0]! + h[1]! + 2 * pairs.length + singles.length) % 2 === 1
  const last = odd ? singles.pop() : undefined
  if (odd && last === undefined) return null
  const put = (unit: string[]) => {
    const c = h[1]! < h[0]! ? 1 : 0
    unit.forEach((id, i) => cells.push({ id, col: c, row: h[c]! + i, span: false }))
    h[c] = h[c]! + unit.length
  }
  const base = h[0] === h[1] ? h[0]! : -1
  pairs.forEach(put)
  singles.forEach(s => put([s]))
  // all of it in one column (a lone pair under a card across): each card across, one under another
  if (h[0] !== h[1] && base >= 0 && Math.min(h[0]!, h[1]!) === base) {
    const lone = cells.filter(c => c.row >= base && !c.span).sort((a, b) => a.row - b.row)
    for (const c of lone) { c.col = 0; c.span = true }
    if (last !== undefined) cells.push({ id: last, col: 0, row: Math.max(h[0]!, h[1]!), span: true })
    return cells
  }
  if (h[0] !== h[1]) return null
  if (last !== undefined) cells.push({ id: last, col: 0, row: h[0]!, span: true })
  return cells
}

/** The eyebrow a frame keeps at a width: its label and its tag, the tag cut to its first words ("part of", "proposed")
 *  or left out when the frame is too narrow to say it. */
function tagAt(f: BoardFrame, w: number): string | undefined {
  if (!f.tag) return undefined
  const room = (text: string) => (f.label.length + 3 + text.length) * GROUP.eyebrowCh + 2 * GROUP.labelInset <= w
  const words = f.tag.split(' ')
  for (const n of [words.length, 2, 1]) {
    const cut = words.slice(0, n).join(' ')
    if (room(cut)) return cut
  }
  return undefined
}

/** How a frame is set: its cards `cols` to a row, each `cw` wide (in one, what the frame's width `w` leaves; else the
 *  frame is as wide as its cards), its own card at its row's end (`headEnd`), its cards indented `indent` more (the
 *  host's, in line with the core's nested under them), joined cards one under the other (`stack`). */
interface FrameSet { cols: number; cw?: number; w?: number; headEnd?: boolean; indent?: number; stack: boolean }

const isPersonish = (id: string) => id.startsWith('person-') || id.startsWith('people/')

/** The own card at its row's end (`headEnd`): it swaps with the card beside it; one to a row, it goes last. */
function endHead(cells: Cell[], f: BoardFrame, set: FrameSet): Cell[] {
  if (!set.headEnd || f.head === undefined) return cells
  // one to a row: its own card last, under the others
  if (set.cols === 1) {
    const own = cells.find(c => c.id === f.head)
    if (!own) return cells
    const last = Math.max(...cells.map(c => c.row))
    return cells.map(c => (c === own ? { ...c, row: last } : c.row > own.row ? { ...c, row: c.row - 1 } : c))
  }
  if (set.cols !== 2) return cells
  const own = cells.find(c => c.id === f.head)
  const beside = own && !own.span ? cells.find(c => c.row === own.row && c.id !== own.id) : undefined
  if (!own || !beside) return cells
  return cells.map(c => (c === own ? { ...c, col: beside.col } : c === beside ? { ...c, col: own.col } : c))
}

/** A frame and the frames nested in it after its cards, across it. */
function frameBlock(f: BoardFrame, set: FrameSet, sp: Space, cx: Cx, kids: Block[] = []): Block {
  const { pad, across, down } = sp
  const indent = set.indent ?? 0
  const cw = set.cw ?? ((set.w ?? 0) - 2 * pad - 2 * indent - (set.cols - 1) * across) / set.cols
  const inner = set.cols * cw + (set.cols - 1) * across + 2 * indent
  const w = set.w ?? Math.max(inner, ...kids.map(k => k.w)) + 2 * pad
  // a person's line rests too, but never sets two cards one under the other
  const joined: Linked = (a, b) => cx.linked(a, b) && !isPersonish(a) && !isPersonish(b)
  const cells = (set.cols === 2 && set.stack ? stackedCells(f, cw, { ...cx, linked: joined }, set.headEnd === true) : null)
    ?? endHead(rowCells(f, set.cols, cw, cx, set.stack ? joined : () => false), f, set)
  const rows = cells.length ? Math.max(...cells.map(c => c.row)) + 1 : 0
  const own = rows ? rows * nodeH + (rows - 1) * down : 0
  const nested = kids.reduce((s, k) => s + k.h, 0) + Math.max(0, kids.length - 1) * down
  // a bare frame (a home with nothing on record) is its card alone: it takes no more room than its card
  const top = f.bare ? 0 : head + pad
  const h = f.bare ? own : head + pad + own + (rows && kids.length ? down : 0) + nested + pad
  const tag = tagAt(f, w)
  return {
    w, h,
    draw(x, y, out) {
      out.frames.push({ label: f.label, x, y, w, h, ...(tag ? { tag } : {}), ...(f.bare ? { bare: true } : {}) })
      const x0 = x + pad + indent
      for (const c of cells) {
        out.nodes.push({ id: c.id, layer: 3, x: x0 + c.col * (cw + across), y: y + top + c.row * (nodeH + down), w: c.span ? set.cols * cw + (set.cols - 1) * across : cw, big: false })
      }
      let ky = y + head + pad + own + (rows ? down : 0)
      for (const k of kids) { k.draw(x + pad, ky, out); ky += k.h + down }
    },
  }
}

/** Blocks one under another, a gutter apart. */
function stack(blocks: Block[], gutter: number): Block {
  return {
    w: Math.max(0, ...blocks.map(b => b.w)), h: blocks.reduce((s, b) => s + b.h, 0) + Math.max(0, blocks.length - 1) * gutter,
    draw(x, y, out) { let at = y; for (const b of blocks) { b.draw(x, at, out); at += b.h + gutter } },
  }
}

/** The board laid out for a canvas `width` wide; `shown` (when given) the cards drawn, the others left out; `names` (when
 *  given) the names the cards draw, so a frame's own card too long for a cell goes across it. */
export function boardLayout(board: Pick<Board, 'frames' | 'links' | 'quiet'> & Partial<Pick<Board, 'rest'>>, width: number, shown?: ReadonlySet<string>, names?: ReadonlyMap<string, string>): MapLayout {
  const frames = board.frames.map(f => (shown ? { ...f, ids: f.ids.filter(id => shown.has(id)) } : f)).filter(f => f.ids.length > 0)
  const resting = new Set(board.links.map(linkKey).filter(k => !board.quiet.has(k)))
  const narrow = width < LAYOUT.narrowAt
  const cx: Cx = {
    linked: (a, b) => resting.has(`${a}>${b}`) || resting.has(`${b}>${a}`),
    long: (id, w) => (names?.get(id)?.length ?? 0) > nameRoom(w, narrow),
  }
  const mode = modeAt(width)
  const sp = BOARD_SPACE[mode]
  const { gutter, pad } = sp
  const cw = cardWidth(width)
  const at = (place: BoardFrame['place']) => frames.filter(f => f.place === place)
  const host = at('host')[0]
  const core = at('core')[0]
  const container = at('container')[0]
  const nestedCore = core !== undefined && host !== undefined && core.inside === host.label
  // a frame holding many cards (a network's nodes, its funders) goes in a band under the columns, across the board, as
  // many cards to a row as it has room for (iteration 4p, the sourced network maps); in one column it is like any other
  const big = (f: BoardFrame) => mode !== 'one' && f.ids.length > BAND_MIN
  const homes = [...at('home'), ...at('extra')].filter(f => !big(f))
  const bands = [...at('home'), ...at('extra')].filter(big)
  // whether a home has a link (any, resting or not) with a frame's own card
  const tiedTo = (f: BoardFrame | undefined) => (h: BoardFrame) => f?.head !== undefined && h.head !== undefined
    && board.links.some(k => (k.from === f.head && k.to === h.head) || (k.to === f.head && k.from === h.head))
  // with no host, the core is what the columns line up with
  const toHost = tiedTo(host ?? core)
  const toContainer = tiedTo(container)

  const out: Out = { nodes: [], frames: [] }
  let height: number
  let total: number
  if (mode === 'one') {
    const two: FrameSet = { cols: 2, w: width, stack: true }
    const coreBlock = core ? frameBlock(core, { cols: 2, w: nestedCore ? width - 2 * pad : width, stack: true }, sp, cx) : null
    const all = stack([
      ...(host ? [frameBlock(host, two, sp, cx, nestedCore && coreBlock ? [coreBlock] : [])] : []),
      ...(coreBlock && !nestedCore ? [coreBlock] : []),
      ...[...at('people'), ...at('also')].map(f => frameBlock(f, { cols: 2, w: width, stack: false }, sp, cx)),
      ...(container ? [frameBlock(container, two, sp, cx)] : []),
      ...[...homes, ...bands].map(f => frameBlock(f, two, sp, cx)),
    ], gutter)
    all.draw(0, 0, out)
    height = all.h
    total = width
  } else {
    const w = cw!
    // the gutter: as wide as the canvas leaves (the rest either side), at least the mode's
    const g = gutterAt(width)
    const rc = mode === 'wide' ? 2 : 1
    const one = (f: BoardFrame, last = false) => frameBlock(f, { cols: 1, cw: w, stack: true, headEnd: last }, sp, cx)
    const coreBlock = core ? frameBlock(core, { cols: 2, cw: w, stack: true }, sp, cx) : null
    const lefts: [BoardFrame | undefined, Block][] = [
      ...(host ? [[host, frameBlock(host, { cols: 2, cw: w, headEnd: true, indent: nestedCore ? pad : 0, stack: true }, sp, cx, nestedCore && coreBlock ? [coreBlock] : [])] as [BoardFrame, Block]] : []),
      ...(core && coreBlock && !nestedCore ? [[core, coreBlock] as [BoardFrame, Block]] : []),
    ]
    const peoples: [BoardFrame, Block][] = [...at('people'), ...at('also')].map(f => [f, frameBlock(f, { cols: 2, cw: w, stack: false }, sp, cx)])
    const leftW = Math.max(0, ...[...lefts, ...peoples].map(([, b]) => b.w))
    const colW = w + 2 * pad
    total = leftW + (leftW ? g : 0) + rc * colW + (rc - 1) * g
    const x0 = Math.max(0, (width - total) / 2)
    // where each frame went (the left column, or a column on the right) and the cards drawn so far
    const where = new Map<BoardFrame, number>()
    const cardY = (id: string | undefined) => out.nodes.find(n => n.id === id)?.y
    /** Where a card sits in a block drawn at the top. */
    const rel = (b: Block, id: string | undefined) => { const o: Out = { nodes: [], frames: [] }; b.draw(0, 0, o); return o.nodes.find(n => n.id === id)?.y ?? 0 }
    let left = 0
    const putLeft = (f: BoardFrame | undefined, b: Block, apart: number) => { if (left) left += apart; b.draw(x0, left, out); left += b.h; if (f) where.set(f, -1) }
    // the host (the core nested in it), then the people with clear space above them
    for (const [f, b] of lefts) putLeft(f, b, g)
    for (const [i, [f, b]] of peoples.entries()) putLeft(f, b, i === 0 ? g : sp.gutter)
    const cols = Array.from({ length: rc }, (_, i) => ({ x: x0 + (leftW ? leftW + g : 0) + i * (colW + g), bottom: -1 }))
    /** A frame in a column on the right, its card `id` as level as the column lets with the card `to` it is tied to. */
    const put = (c: number, f: BoardFrame, id?: string, to?: string, last = false) => {
      const b = one(f, last)
      const want = Math.max(0, (cardY(to) ?? 0) - rel(b, id))
      const col = cols[c]!
      const y = col.bottom < 0 ? want : Math.max(want, col.bottom + sp.gutter)
      b.draw(col.x, y, out)
      col.bottom = y + b.h
      where.set(f, c)
    }
    // the homes the host has a link with beside it, the first level with its card; the container atop the outer column
    // (in two, after them), the homes it has a link with under it
    const placed = new Set<BoardFrame>()
    for (const f of homes) if (toHost(f)) { put(0, f, f.head, (host ?? core)?.head); placed.add(f) }
    // the container's own card last in its frame when a home it has a link with goes under it: their line is short
    if (container) put(rc - 1, container, container.head, (host ?? core)?.head, homes.some(f => !toHost(f) && toContainer(f)))
    for (const f of homes) if (!placed.has(f) && toContainer(f)) { put(container ? where.get(container)! : 0, f, f.head, container?.head); placed.add(f) }
    // the rest near the frame they have the most links with: under it on the right, level with their card
    const ids = new Map(frames.map(f => [f, new Set(f.ids)]))
    for (const f of homes) {
      if (placed.has(f)) continue
      const mine = ids.get(f)!
      let best: { frame: BoardFrame; n: number; a: string; b: string } | undefined
      for (const [o] of where) {
        const theirs = ids.get(o)
        if (!theirs) continue
        const ties = board.links.filter(k => (mine.has(k.from) && theirs.has(k.to)) || (mine.has(k.to) && theirs.has(k.from)))
        if (ties.length > (best?.n ?? 0)) {
          const k = ties[0]!
          best = { frame: o, n: ties.length, a: mine.has(k.from) ? k.from : k.to, b: mine.has(k.from) ? k.to : k.from }
        }
      }
      const c = best ? where.get(best.frame)! : -1
      if (c >= 0) put(c, f, best!.a, best!.b)
      else if (best && rc === 1) putLeft(f, one(f), sp.gutter) // in two, under the people they are reached through
      else if (best) put(0, f, best.a, best.b) // in wide, beside them
      else put(cols.reduce((m, col, i) => (col.bottom < cols[m]!.bottom ? i : m), 0), f)
    }
    height = Math.max(left, ...cols.map(c => c.bottom))
    total = Math.max(total, ...out.frames.map(f => f.x + f.w - x0))
    // the bands, one under another, under everything else, each as many cards to a row as the board's width holds
    const per = Math.max(2, Math.floor((total - 2 * pad + sp.across) / (w + sp.across)))
    for (const f of bands) {
      const b = frameBlock(f, { cols: per, cw: w, stack: false }, sp, cx)
      height += g
      b.draw(x0, height, out)
      height += b.h
    }
  }
  // in one column, an organisation's link between two frames rests unseen: it would run the board's whole height
  const hush = mode === 'one' ? [...(board.rest ?? [])].filter(k => { const [a, b] = k.split('>'); return a!.startsWith('organization/') && b!.startsWith('organization/') }) : []
  // the routes run down the middle of a gutter and of a frame's padding
  return { nodes: out.nodes, frames: out.frames, width: Math.max(width, total), height, mainSafe: null, narrow, across: false, lanes: { inside: [pad / 2], outside: [(mode === 'one' ? gutter : gutterAt(width)) / 2] }, band: pad, ...(hush.length ? { hush } : {}) }
}
