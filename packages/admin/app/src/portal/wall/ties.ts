/** Where each group stands in the drawing of ties, and where its name goes: worked out when the page is built, with no chance
 *  in it, so a page built twice is the same page. In a frame of 1000 by 540. */
export interface Tie { a: string; b: string; both: boolean }
export interface Spot { x: number; y: number; label: { x: number; y: number; anchor: 'start' | 'middle' | 'end' } }
const W = 1000, H = 540, X = 110, Y = 50, R = 9
interface Box { x0: number; y0: number; x1: number; y1: number }
const overlap = (a: Box, b: Box) => Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0))
const tenth = (v: number) => Math.round(v * 10) / 10

export function layTies(names: readonly string[], ties: readonly Tie[]): Map<string, Spot> {
  const P = stand(names, ties)
  return new Map(nameThem(names, ties, P).map((label, i) => [names[i]!, { ...P[i]!, label }]))
}

/** A small force layout (groups push apart, ties pull together), then stretched to the frame. */
function stand(names: readonly string[], ties: readonly Tie[]): { x: number; y: number }[] {
  const at = new Map(names.map((n, i) => [n, i]))
  const P = names.map((_n, i) => { const a = (i / names.length) * Math.PI * 2; return { x: W / 2 + Math.cos(a) * 240, y: H / 2 + Math.sin(a) * 150, vx: 0, vy: 0 } })
  const push = (p: typeof P[number], x: number, y: number) => { p.vx += x; p.vy += y }
  for (let step = 0; step < 600; step++) {
    const cool = 1 - step / 600, move = (v: number) => Math.max(-30, Math.min(30, v * cool))
    for (const [i, p] of P.entries()) for (const q of P.slice(i + 1)) {
      const dx = q.x - p.x, dy = q.y - p.y, far = Math.max(dx * dx + dy * dy, 60), d = Math.sqrt(far), f = 26000 / far
      push(p, -dx / d * f, -dy / d * f); push(q, dx / d * f, dy / d * f)
    }
    for (const t of ties) {
      const p = P[at.get(t.a)!]!, q = P[at.get(t.b)!]!, dx = q.x - p.x, dy = q.y - p.y, d = Math.hypot(dx, dy) || 1, f = (d - 210) * 0.05
      push(p, dx / d * f, dy / d * f); push(q, -dx / d * f, -dy / d * f)
    }
    for (const p of P) { push(p, (W / 2 - p.x) * 0.01, (H / 2 - p.y) * 0.02); p.x += move(p.vx); p.y += move(p.vy); p.vx *= 0.5; p.vy *= 0.5 }
  }
  // a side that is nearly a line is put in the middle rather than stretched over the frame
  const fit = (v: number[], lo: number, hi: number) => { const a = Math.min(...v), b = Math.max(...v); return v.map(x => tenth(b - a < 20 ? (lo + hi) / 2 : lo + (x - a) / (b - a) * (hi - lo))) }
  const xs = fit(P.map(p => p.x), X, W - X), ys = fit(P.map(p => p.y), Y, H - Y)
  return xs.map((x, i) => ({ x, y: ys[i]! }))
}

/** Beside, over or under its group, wherever it lies on the least: never on another name or a mark where there is room. */
function nameThem(names: readonly string[], ties: readonly Tie[], P: { x: number; y: number }[]): Spot['label'][] {
  const index = new Map(names.map((n, i) => [n, i])), wide = (n: string) => n.length * 9.2
  const boxOf = (n: string, l: Spot['label']): Box => { const w = wide(n), x0 = l.anchor === 'start' ? l.x : l.anchor === 'end' ? l.x - w : l.x - w / 2; return { x0: x0 - 3, x1: x0 + w + 3, y0: l.y - 15, y1: l.y + 6 } }
  const places = ({ x, y }: { x: number; y: number }): Spot['label'][] => [
    { x: x + R + 8, y: y + 5, anchor: 'start' }, { x: x - R - 8, y: y + 5, anchor: 'end' }, { x, y: y + R + 22, anchor: 'middle' }, { x, y: y - R - 12, anchor: 'middle' },
    { x: x + R, y: y + R + 18, anchor: 'start' }, { x: x - R, y: y + R + 18, anchor: 'end' }, { x: x + R, y: y - R - 10, anchor: 'start' }, { x: x - R, y: y - R - 10, anchor: 'end' },
    { x: x + R + 14, y: y - R - 4, anchor: 'start' }, { x: x - R - 14, y: y - R - 4, anchor: 'end' }, { x: x + R + 14, y: y + R + 12, anchor: 'start' }, { x: x - R - 14, y: y + R + 12, anchor: 'end' },
    { x: x + 34, y: y - R - 14, anchor: 'middle' }, { x: x - 34, y: y - R - 14, anchor: 'middle' }, { x: x + 34, y: y + R + 24, anchor: 'middle' }, { x: x - 34, y: y + R + 24, anchor: 'middle' },
  ].map(l => ({ ...l, x: tenth(l.x), y: tenth(l.y) }) as Spot['label'])
  const marks = P.map(p => ({ x0: p.x - R, x1: p.x + R, y0: p.y - R, y1: p.y + R }))
  const along = ties.map(t => { const p = P[index.get(t.a)!]!, q = P[index.get(t.b)!]!; return Array.from({ length: 101 }, (_x, k) => ({ x: p.x + (q.x - p.x) * k / 100, y: p.y + (q.y - p.y) * k / 100 })) })
  const chosen: (Spot['label'] | undefined)[] = names.map(() => undefined)
  const cost = (i: number, l: Spot['label']) => {
    const b = boxOf(names[i]!, l), outside = wide(names[i]!) * 20 - overlap(b, { x0: 0, x1: W, y0: 0, y1: H }) * (wide(names[i]!) * 20) / ((b.x1 - b.x0) * (b.y1 - b.y0))
    return outside * 100 + marks.reduce((s, m) => s + overlap(b, m) * 50, 0)
      + chosen.reduce((s, o, j) => s + (o && j !== i ? overlap(b, boxOf(names[j]!, o)) * 50 : 0), 0)
      + along.reduce((s, pts) => { const on = pts.filter(o => o.x > b.x0 && o.x < b.x1 && o.y > b.y0 && o.y < b.y1).length; return s + (on ? 120 + on * 4 : 0) }, 0)
  }
  for (let round = 0; round < 4; round++) for (const [i, p] of P.entries()) {
    chosen[i] = places(p).map(l => [cost(i, l), l] as const).reduce((a, b) => (b[0] < a[0] - 1e-6 ? b : a))[1]
  }
  return chosen as Spot['label'][]
}
