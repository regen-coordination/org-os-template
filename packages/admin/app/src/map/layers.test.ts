import { describe, it, expect } from 'vitest'
import house from '../design/skins/house.css?raw'
import { blockAfter, declarations } from '../design/skins/read.ts'
import {
  CROSSED, CYCLE, MAIN_SAFE, MAP_COUNCIL, MAP_GARDEN, MAP_GITCOIN, MAP_ITEMS, MAP_KARMA, MAP_STARTER, MAP_LINKS, MAP_NETWORK,
  MAP_OPERATIONS, MAP_SIGNER, MAP_TREASURY, MAP_VOTES, MAP_WALLET, ONE_SAFE, SAFE_UNDER_SAFE, TIES, UNLINKED,
} from '../test/fixtures/house/map.ts'
import { edgeGeometry } from './HouseEdge.tsx'
import { GROUP, LAYOUT, columnsOf, crossesFrame, layerOf, samplePath, layoutGroups, layoutMap, mainSafeOf, type MapLayout, type MapLink, type Placed } from './layers.ts'

const byId = (l: MapLayout) => new Map(l.nodes.map(n => [n.id, n]))
const centre = (n: Placed) => n.x + n.w / 2
const height = (n: Placed) => (n.big ? LAYOUT.bigH : LAYOUT.nodeH)

/** Pairs of edges between adjacent layers that cross: their ends are in opposite orders in the two layers. */
function crossings(l: MapLayout, links: MapLink[]): Array<[string, string]> {
  const at = byId(l)
  const spans = links.flatMap(k => {
    const [a, b] = [at.get(k.from), at.get(k.to)]
    if (!a || !b || typeof a.layer !== 'number' || typeof b.layer !== 'number' || Math.abs(a.layer - b.layer) !== 1) return []
    const [up, down] = a.layer < b.layer ? [a, b] : [b, a]
    return [{ name: `${k.from}>${k.to}`, top: up.layer as number, ux: centre(up), dx: centre(down) }]
  })
  const out: Array<[string, string]> = []
  spans.forEach((s, i) => spans.slice(i + 1).forEach(t => {
    if (s.top === t.top && (s.ux - t.ux) * (s.dx - t.dx) < 0) out.push([s.name, t.name])
  }))
  return out
}

/** Two placed nodes whose boxes overlap. */
function overlaps(l: MapLayout): Array<[string, string]> {
  const out: Array<[string, string]> = []
  l.nodes.forEach((a, i) => l.nodes.slice(i + 1).forEach(b => {
    const apart = a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + height(a) <= b.y || b.y + height(b) <= a.y
    if (!apart) out.push([a.id, b.id])
  }))
  return out
}

describe('layerOf (§8.2)', () => {
  it('puts each kind in its layer; a hat goes by its role; a link System is linked', () => {
    expect(layerOf({ id: 's', kind: 'snapshot-space', name: 's' })).toBe(0)
    expect(layerOf({ id: 'h', kind: 'hat', name: 'h', role: 'decides' })).toBe(0)
    expect(layerOf({ id: 'h', kind: 'hat', name: 'h', role: 'acts' })).toBe(1)
    expect(layerOf({ id: 'w', kind: 'wallet', name: 'w' })).toBe(1)
    expect(layerOf({ id: 's', kind: 'safe', name: 's' })).toBe(2)
    expect(layerOf({ id: 'g', kind: 'gardens-community', name: 'g' })).toBe(3)
    expect(layerOf({ id: 'p', kind: 'gardens-pool', name: 'p' })).toBe(3)
    expect(layerOf({ id: 'l', kind: 'link', name: 'l' })).toBe('linked')
    expect(layerOf({ id: 'l', kind: 'link', name: 'l', role: 'decides' })).toBe('linked')
  })

  it('reads a role only on a hat: a pool, a Snapshot space or a wallet given one stays in its kind’s layer (B7 review M-1)', () => {
    expect(layerOf({ id: 'p', kind: 'gardens-pool', name: 'p', role: 'acts' })).toBe(3)
    expect(layerOf({ id: 's', kind: 'snapshot-space', name: 's', role: 'acts' })).toBe(0)
    expect(layerOf({ id: 'w', kind: 'wallet', name: 'w', role: 'decides' })).toBe(1)
    expect(layerOf({ id: 'h', kind: 'hat', name: 'h', role: 'decides' })).toBe(0)
  })

  it('a hat with no role acts; a kind it does not know is fed (layer 3)', () => {
    expect(layerOf({ id: 'h', kind: 'hat', name: 'h' })).toBe(1)
    expect(layerOf({ id: 't', kind: 'hats-tree', name: 't' })).toBe(1)
    expect(layerOf({ id: 'x', kind: 'something-new', name: 'x' })).toBe(3)
  })
})

describe('layoutMap', () => {
  it('the Example-DAO-shaped fixture layers as §8.2 says', () => {
    const l = layoutMap(MAP_ITEMS, MAP_LINKS, { width: 1200 })
    const at = byId(l)
    const layer = (id: string) => at.get(id)!.layer
    expect([MAP_VOTES, MAP_COUNCIL].map(i => layer(i.id))).toEqual([0, 0])
    expect([MAP_OPERATIONS, MAP_SIGNER, MAP_WALLET].map(i => layer(i.id))).toEqual([1, 1, 1])
    expect(layer(MAP_TREASURY.id)).toBe(2)
    expect([MAP_GARDEN, MAP_NETWORK, MAP_STARTER].map(i => layer(i.id))).toEqual([3, 3, 3])
    expect([MAP_KARMA, MAP_GITCOIN].map(i => layer(i.id))).toEqual(['linked', 'linked'])

    const treasury = at.get(MAP_TREASURY.id)!
    expect(l.mainSafe).toBe(MAP_TREASURY.id)
    expect(treasury).toMatchObject({ big: true, w: LAYOUT.big })
    expect(centre(treasury)).toBe(l.width / 2)
    expect(l.nodes.filter(n => n.big).map(n => n.id)).toEqual([MAP_TREASURY.id])
    expect(l.narrow).toBe(false)
    expect(l.width).toBe(1200)

    // top to bottom by authority; the gaps are the layer gap; the linked group to the start side of layers 2–3
    const top = (n: 0 | 1 | 2 | 3) => Math.min(...l.nodes.filter(p => p.layer === n).map(p => p.y))
    expect(top(1) - top(0)).toBe(LAYOUT.nodeH + LAYOUT.layerGap)
    expect(top(2) - top(1)).toBe(LAYOUT.nodeH + LAYOUT.layerGap)
    expect(top(3) - top(2)).toBe(LAYOUT.bigH + LAYOUT.layerGap)
    const linked = l.nodes.filter(n => n.layer === 'linked')
    const lower = l.nodes.filter(n => n.layer === 2 || n.layer === 3)
    for (const n of linked) {
      expect(n.y).toBeGreaterThanOrEqual(top(2))
      expect(n.x + n.w).toBeLessThanOrEqual(Math.min(...lower.map(p => p.x)) - LAYOUT.colGap)
    }
    expect(new Set(linked.map(n => n.x)).size).toBe(1)
    for (const n of l.nodes.filter(p => !p.big)) expect(n.w).toBeGreaterThanOrEqual(LAYOUT.nodeMin), expect(n.w).toBeLessThanOrEqual(LAYOUT.nodeMax)
    expect(overlaps(l)).toEqual([])
    expect(Math.min(...l.nodes.map(n => n.x))).toBeGreaterThanOrEqual(0)
    expect(Math.max(...l.nodes.map(n => n.x + n.w))).toBeLessThanOrEqual(l.width)
    expect(Math.max(...l.nodes.map(n => n.y + height(n)))).toBe(l.height)
  })

  it('a node tied to others in its own layer only sits beside them: a source before, between two', () => {
    const l = layoutMap(MAP_ITEMS, MAP_LINKS, { width: 1200 })
    const row = (n: number) => l.nodes.filter(p => p.layer === n).sort((a, b) => a.x - b.x).map(p => p.id)
    expect(row(0)).toEqual([MAP_VOTES.id, MAP_COUNCIL.id])
    expect(row(1)).toEqual([MAP_OPERATIONS.id, MAP_WALLET.id, MAP_SIGNER.id])
    expect(row(3)).toEqual([MAP_STARTER.id, MAP_GARDEN.id, MAP_NETWORK.id])
  })

  it('fits a narrower map by narrowing its nodes, never below the floor', () => {
    const l = layoutMap(MAP_ITEMS, MAP_LINKS, { width: 1040 })
    expect(l.width).toBe(1040)
    expect(overlaps(l)).toEqual([])
    expect(centre(byId(l).get(MAP_TREASURY.id)!)).toBe(520)
    const w = l.nodes.find(n => !n.big)!.w
    expect(w).toBeLessThan(LAYOUT.nodeMax)
    expect(w).toBeGreaterThanOrEqual(LAYOUT.nodeMin)
    expect(Math.max(...l.nodes.map(n => n.x + n.w))).toBeLessThanOrEqual(1040)
  })

  it('no two edges between adjacent layers cross in the fixture', () => {
    expect(crossings(layoutMap(MAP_ITEMS, MAP_LINKS, { width: 1200 }), MAP_LINKS)).toEqual([])
    expect(crossings(layoutMap(MAP_ITEMS, MAP_LINKS, { width: 390 }), MAP_LINKS)).toEqual([])
    // two councils that each appoint the other's signer: name order would cross them
    const l = layoutMap(CROSSED.items, CROSSED.links, { width: 1200 })
    expect(crossings(l, CROSSED.links)).toEqual([])
    expect(l.nodes.filter(n => n.layer === 1).sort((a, b) => a.x - b.x).map(n => n.id)).toEqual(['system:signer-b', 'system:signer-a'])
  })

  it('ties break by name', () => {
    const l = layoutMap(TIES.items, TIES.links, { width: 1200 })
    expect(l.nodes.filter(n => n.layer === 3).sort((a, b) => a.x - b.x).map(n => n.id)).toEqual(['system:pool-a', 'system:pool-b', 'system:pool-c'])
    // Systems with no links at all: each in its layer, once, the layer in name order
    const u = layoutMap(UNLINKED, [], { width: 1200 })
    expect(u.nodes.map(n => [n.id, n.layer])).toEqual([
      ['system:space', 0], ['system:ops', 1], ['system:vault', 2], ['system:fund', 3], ['system:forum', 'linked'],
    ])
    expect(u.mainSafe).toBe('system:vault')
    expect(overlaps(u)).toEqual([])
  })

  it('an empty map', () => {
    expect(layoutMap([], [], { width: 1200 })).toEqual({ nodes: [], width: 0, height: 0, mainSafe: null, narrow: false })
    expect(layoutMap([], [], { width: 390 })).toEqual({ nodes: [], width: 0, height: 0, mainSafe: null, narrow: true })
    expect(mainSafeOf([], [])).toBeNull()
    expect(mainSafeOf(UNLINKED.filter(i => i.kind !== 'safe'), [])).toBeNull()
  })

  it('one Safe is the main Safe', () => {
    const l = layoutMap(ONE_SAFE, [], { width: 1200 })
    expect(l.mainSafe).toBe('system:only')
    expect(l.nodes).toEqual([{ id: 'system:only', layer: 2, x: 600 - LAYOUT.big / 2, y: 0, w: LAYOUT.big, big: true }])
    expect(l.height).toBe(LAYOUT.bigH)
  })

  it('the main Safe is the one in organization/treasury, else most incoming links, the tie breaks by name', () => {
    expect(mainSafeOf(MAP_ITEMS, MAP_LINKS)).toBe(MAP_TREASURY.id)
    expect(mainSafeOf([...MAIN_SAFE.inTreasury.items], [...MAIN_SAFE.inTreasury.links])).toBe('system:treasury-safe')
    expect(mainSafeOf([...MAIN_SAFE.mostLinks.items], [...MAIN_SAFE.mostLinks.links])).toBe('system:safe-b')
    expect(mainSafeOf([...MAIN_SAFE.tied.items], [...MAIN_SAFE.tied.links])).toBe('system:safe-a')
    // two Safes in organization/treasury: the one more edges point at
    const both = [...MAIN_SAFE.inTreasury.items].map(i => (i.kind === 'safe' ? { ...i, section: 'organization/treasury' } : i))
    expect(mainSafeOf(both, [...MAIN_SAFE.inTreasury.links])).toBe('system:side-safe')
    // a Safe whose read failed never wins the tie (walk 2026-11-04, L4c-fix 1): the name would give it safe-a
    const failedA = [...MAIN_SAFE.tied.items].map(i => (i.id === 'system:safe-a' ? { ...i, failed: true as const } : i))
    expect(mainSafeOf(failedA, [...MAIN_SAFE.tied.links])).toBe('system:safe-b')
    // the tie, laid out: the main Safe centred and big, the other beside it in layer 2
    const l = layoutMap([...MAIN_SAFE.tied.items], [...MAIN_SAFE.tied.links], { width: 1200 })
    const at = byId(l)
    expect(at.get('system:safe-a')).toMatchObject({ layer: 2, big: true, w: LAYOUT.big })
    expect(centre(at.get('system:safe-a')!)).toBe(600)
    expect(at.get('system:safe-b')).toMatchObject({ layer: 2, big: false })
    expect(overlaps(l)).toEqual([])
  })

  it('a Safe another Safe administers goes to layer 3; the main Safe stays in layer 2', () => {
    const l = layoutMap(SAFE_UNDER_SAFE.items, SAFE_UNDER_SAFE.links, { width: 1200 })
    const at = byId(l)
    expect(l.mainSafe).toBe('system:main')
    expect([at.get('system:main')!.layer, at.get('system:fed')!.layer, at.get('system:beside')!.layer]).toEqual([2, 3, 2])
  })

  it('a cycle terminates and places every node once', () => {
    for (const width of [1200, 390]) {
      const l = layoutMap(CYCLE.items, CYCLE.links, { width })
      expect(l.nodes.map(n => n.id).sort()).toEqual(CYCLE.items.map(i => i.id).sort())
      expect(l.mainSafe).toBe('system:safe-x') // two incoming links (Safe Y, the cycle's Safe) against one each
      const at = byId(l)
      expect(at.get('system:safe-x')!.layer).toBe(2)
      expect(at.get('system:safe-y')!.layer).toBe(3) // Safe X administers it
      expect(at.get('system:cycle-safe')!.layer).toBe(2)
      expect(overlaps(l)).toEqual([])
    }
  })

  it('places an item once when listed twice, and ignores links to nodes that are not on the map', () => {
    const l = layoutMap([...ONE_SAFE, ...ONE_SAFE], [{ from: 'system:only', to: 'system:gone', label: 'admin' }, { from: 'system:only', to: 'system:only', label: 'self' }], { width: 1200 })
    expect(l.nodes.map(n => n.id)).toEqual(['system:only'])
    expect(mainSafeOf(ONE_SAFE, [{ from: 'system:gone', to: 'system:only', label: 'signs' }])).toBe('system:only')
  })

  it('narrow at 390 is three columns, the linked group two', () => {
    const l = layoutMap(MAP_ITEMS, MAP_LINKS, { width: 390 })
    expect(l.narrow).toBe(true)
    expect(l.width).toBe(390)
    const layered = l.nodes.filter(n => n.layer !== 'linked')
    const linked = l.nodes.filter(n => n.layer === 'linked')
    expect(new Set(layered.map(n => n.x)).size).toBe(3)
    expect(new Set(linked.map(n => n.x)).size).toBe(2)
    expect(new Set(linked.map(n => n.y)).size).toBe(1)
    expect(Math.min(...linked.map(n => n.y))).toBeGreaterThan(Math.max(...layered.map(n => n.y)))
    // every layer node is one column wide, the main Safe too (it keeps its big face), in the middle column
    expect(new Set(layered.map(n => n.w)).size).toBe(1)
    const treasury = byId(l).get(MAP_TREASURY.id)!
    expect(treasury.big).toBe(true)
    expect(centre(treasury)).toBe(195)
    const gaps = [0, 1, 2, 3].map(n => Math.min(...layered.filter(p => p.layer === n).map(p => p.y)))
    expect(gaps[1]! - gaps[0]!).toBe(LAYOUT.nodeH + LAYOUT.layerGapNarrow)
    expect(overlaps(l)).toEqual([])
    expect(Math.min(...l.nodes.map(n => n.x))).toBeGreaterThanOrEqual(0)
    expect(Math.max(...l.nodes.map(n => n.x + n.w))).toBeLessThanOrEqual(390)
    // a wide map stays wide at the threshold
    expect(layoutMap(MAP_ITEMS, MAP_LINKS, { width: LAYOUT.narrowAt }).narrow).toBe(false)
    expect(layoutMap(MAP_ITEMS, MAP_LINKS, { width: LAYOUT.narrowAt - 1 }).narrow).toBe(true)
  })

  it('a narrow layer with more than three nodes wraps onto more rows of the grid', () => {
    const items = [...TIES.items, { id: 'system:pool-d', kind: 'gardens-pool', name: 'Pool D' }]
    const l = layoutMap(items, TIES.links, { width: 390 })
    const fed = l.nodes.filter(n => n.layer === 3)
    expect(new Set(fed.map(n => n.y)).size).toBe(2)
    expect(overlaps(l)).toEqual([])
  })

  it('the same input gives a deep-equal layout, in any order', () => {
    for (const width of [1200, 390]) {
      const once = layoutMap(MAP_ITEMS, MAP_LINKS, { width })
      expect(layoutMap(MAP_ITEMS, MAP_LINKS, { width })).toEqual(once)
      expect(layoutMap([...MAP_ITEMS].reverse(), [...MAP_LINKS].reverse(), { width })).toEqual(once)
    }
  })
})

describe('LAYOUT', () => {
  it("holds the spec's numbers, its node widths and heights the house's tokens (CC-12)", () => {
    expect(LAYOUT).toMatchObject({ layerGap: 64, layerGapNarrow: 52, colGap: 16, nodeMin: 148, nodeMax: 200, big: 236, narrowAt: 680 })
    const t = declarations(blockAfter(house, ':root[data-skin="house"] {'))
    expect([t['w-node-min'], t['w-node'], t['w-node-big']]).toEqual([`${LAYOUT.nodeMin}px`, `${LAYOUT.nodeMax}px`, `${LAYOUT.big}px`])
    // B7-4: the heights a row is laid out at are the heights the map draws its nodes at
    expect([t['h-node'], t['h-node-big']]).toEqual([`${LAYOUT.nodeH}px`, `${LAYOUT.bigH}px`])
  })
})

describe('layoutGroups (a network map, grouped)', () => {
  const groups = [
    { label: 'Reach Guild', ids: ['a', 'b', 'c'] }, { label: 'Reeds Cooperations', ids: ['d'] },
    { label: 'Meadow Lab', ids: ['e', 'a'] }, { label: 'Empty', ids: [] }, { label: 'Independent', ids: ['f', 'g'] },
  ]
  for (const width of [1000, 340]) {
    it(`each node once, inside its labelled frame, none overlapping, every frame within the width (${width})`, () => {
      const l = layoutGroups(groups, { width })
      expect(l.nodes.map(n => n.id)).toEqual(['a', 'b', 'c', 'd', 'e', 'f', 'g'])
      expect(l.frames!.map(f => f.label)).toEqual(['Reach Guild', 'Reeds Cooperations', 'Meadow Lab', 'Independent'])
      expect(overlaps(l)).toEqual([])
      const at = byId(l)
      groups.filter(g => g.ids.length).forEach(g => {
        const f = l.frames!.find(x => x.label === g.label)!
        for (const id of g.ids.filter(id => g.label !== 'Meadow Lab' || id !== 'a')) {
          const n = at.get(id)!
          expect(n.x >= f.x + GROUP.pad && n.x + n.w <= f.x + f.w - GROUP.pad && n.y >= f.y + GROUP.head + GROUP.pad && n.y + LAYOUT.nodeH <= f.y + f.h, id).toBe(true)
        }
        expect(f.x >= 0 && f.x + f.w <= width, g.label).toBe(true)
      })
      l.frames!.forEach((f, i) => l.frames!.slice(i + 1).forEach(o => {
        expect(f.x + f.w <= o.x || o.x + o.w <= f.x || f.y + f.h <= o.y || o.y + o.h <= f.y, `${f.label}/${o.label}`).toBe(true)
      }))
      expect(l.narrow).toBe(width < LAYOUT.narrowAt)
    })
  }

  it('a group goes at most `columns` across, and is the same for the same groups', () => {
    const l = layoutGroups([{ label: 'People', ids: ['p1', 'p2', 'p3'], columns: 1 }], { width: 1000 })
    expect(new Set(l.nodes.map(n => n.x)).size).toBe(1)
    // single columns side by side run their edges side to side; a grid of two does not
    expect(l.across).toBe(true)
    expect(layoutGroups(groups, { width: 1000 }).across).toBe(false)
    // narrow: every frame takes the whole width, one under another
    const n = layoutGroups([{ label: 'People', ids: ['p1'], columns: 1 }, { label: 'Projects', ids: ['x', 'y'], columns: 1 }], { width: 358 })
    expect(n.frames!.map(f => [f.x, f.w])).toEqual([[0, 358], [0, 358]])
    expect(n.frames![1]!.y).toBe(n.frames![0]!.h + GROUP.frameGap)
    expect(layoutGroups(groups, { width: 1000 })).toEqual(layoutGroups(groups, { width: 1000 }))
    expect(layoutGroups([], { width: 1000 }).nodes).toEqual([])
  })
})

describe('layoutGroups as one board (a column per home, from the core out; the people with what is beside them)', () => {
  const ids = (p: string, n: number) => Array.from({ length: n }, (_, i) => `${p}${i + 1}`)
  const board = [
    { label: 'Reeds Hearthold Commons', ids: ids('k', 7), columns: 1 }, { label: 'Its calls', ids: ids('s', 1), columns: 1 },
    { label: 'Reeds Cooperations', ids: ids('c', 2), columns: 1 }, { label: 'Reach Guild', ids: ids('r', 3), columns: 1 },
    { label: 'Meadow Lab', ids: ids('m', 1), columns: 1 }, { label: 'Brook Cooperative', ids: ids('b', 1), columns: 1 },
    { label: 'People', ids: ids('p', 4), beside: { p1: ['i1'], p3: ['i2', 'i3', 'i4'] } },
    { label: 'Joint fundraising', ids: ids('j', 5), columns: 2, span: ['j1'] },
  ]
  const all = board.flatMap(g => [...g.ids, ...Object.values(g.beside ?? {}).flat()])
  const frame = (l: MapLayout, label: string) => l.frames!.find(f => f.label === label)!

  for (const width of [976, 1400, 700, 334, 326]) {
    it(`each node once inside its frame, nothing overlapping, within the width (${width})`, () => {
      const l = layoutGroups(board, { width })
      expect(l.nodes.map(n => n.id).sort()).toEqual([...all].sort())
      expect(overlaps(l)).toEqual([])
      const at = byId(l)
      for (const g of board) {
        const f = frame(l, g.label)
        for (const id of [...g.ids, ...Object.values(g.beside ?? {}).flat()]) {
          const n = at.get(id)!
          expect(n.x >= f.x + GROUP.pad && n.x + n.w <= f.x + f.w - GROUP.pad && n.y >= f.y + GROUP.head + GROUP.pad && n.y + LAYOUT.nodeH <= f.y + f.h, `${width} ${id}`).toBe(true)
        }
        expect(f.x >= 0 && f.x + f.w <= width, `${width} ${g.label}`).toBe(true)
      }
      l.frames!.forEach((f, i) => l.frames!.slice(i + 1).forEach(o => {
        expect(f.x + f.w <= o.x || o.x + o.w <= f.x || f.y + f.h <= o.y || o.y + o.h <= f.y, `${width} ${f.label}/${o.label}`).toBe(true)
      }))
      expect(l.across).toBe(true)
      // the frames in the order given: reading along each row, then down
      const read = [...l.frames!].sort((a, b) => a.y - b.y || a.x - b.x).map(f => f.label)
      expect(read).toEqual(board.map(g => g.label))
    })
  }

  it('every home alike: one column, one node width; wide, as many across as keep a node at least GROUP.nodeLeast', () => {
    for (const width of [976, 1400]) {
      const l = layoutGroups(board, { width })
      const homes = board.filter(g => g.columns === 1)
      const widths = new Set(homes.flatMap(g => g.ids.map(id => byId(l).get(id)!.w)))
      expect(widths.size, `${width}`).toBe(1)
      expect([...widths][0]!).toBeGreaterThanOrEqual(GROUP.nodeLeast)
      for (const g of homes) expect(new Set(g.ids.map(id => byId(l).get(id)!.x)).size).toBe(1)
      // the core's column first, at the top
      expect(frame(l, 'Reeds Hearthold Commons').y).toBe(0)
      expect(frame(l, 'Reeds Hearthold Commons').x).toBeLessThan(frame(l, 'Its calls').x)
    }
    // on a phone: every frame at the whole width, one under another
    const n = layoutGroups(board, { width: 334 })
    for (const f of n.frames!) expect([f.x, f.w], f.label).toEqual([0, 334])
    expect(layoutGroups(board, { width: 976 })).toEqual(layoutGroups(board, { width: 976 }))
  })

  it('beside: each person in the first column, what is beside them in the second from their row down; the next person after it', () => {
    for (const width of [976, 334]) {
      const at = byId(layoutGroups(board, { width }))
      const [p1, p2, p3, p4] = ['p1', 'p2', 'p3', 'p4'].map(id => at.get(id)!)
      const row = LAYOUT.nodeH + LAYOUT.colGap
      expect(at.get('i1')!.y).toBe(p1!.y)
      expect(at.get('i1')!.x).toBeGreaterThan(p1!.x + p1!.w)
      expect(p2!.y).toBe(p1!.y + row)
      expect([at.get('i2')!.y, at.get('i3')!.y, at.get('i4')!.y]).toEqual([p3!.y, p3!.y + row, p3!.y + 2 * row])
      expect(p4!.y).toBe(p3!.y + 3 * row)
      expect(new Set([p1, p2, p3, p4].map(p => p!.x)).size).toBe(1)
    }
    // an id beside someone that an earlier group already drew is drawn there, once
    const l = layoutGroups([{ label: 'A', ids: ['i1'], columns: 1 }, { label: 'People', ids: ['p1'], beside: { p1: ['i1', 'i2'] } }], { width: 976 })
    expect(l.nodes.map(n => n.id)).toEqual(['i1', 'p1', 'i2'])
  })
})

describe('layoutGroups: a node drawn across its group (span)', () => {
  it('takes a row of its own, the group’s whole inner width, the others on the grid around it', () => {
    for (const width of [976, 334]) {
      const l = layoutGroups([
        { label: 'People', ids: ['p1'], columns: 1 },
        { label: 'Joint fundraising', ids: ['a', 'b', 'container', 'c', 'd'], columns: 3, span: ['container'] },
      ], { width })
      const at = byId(l)
      const f = l.frames!.find(x => x.label === 'Joint fundraising')!
      const c = at.get('container')!
      expect(c.w, `${width}`).toBe(f.w - 2 * GROUP.pad)
      expect(c.y).toBeGreaterThan(at.get('a')!.y)
      expect(at.get('c')!.y).toBeGreaterThan(c.y)
      expect(overlaps(l)).toEqual([])
    }
  })
})

describe('layoutGroups: a beside group with nothing beside, and links that would cross a frame', () => {
  it('a beside group with nothing beside is one column, never two', () => {
    expect(columnsOf({ label: 'People', ids: ['p1', 'p2', 'p3'], beside: {} })).toBe(1)
    expect(columnsOf({ label: 'People', ids: ['p1', 'p2'], beside: { p1: [] } })).toBe(1)
    expect(columnsOf({ label: 'People', ids: ['p1', 'p2'], beside: { p1: ['i1'] } })).toBe(2)
    expect(columnsOf({ label: 'A', ids: ['a', 'b', 'c'] })).toBe(2)
    const l = layoutGroups([{ label: 'People', ids: ['p1', 'p2', 'p3'], beside: {} }], { width: 976 })
    expect(new Set(l.nodes.map(n => n.x)).size).toBe(1)
    expect(l.frames![0]!.w).toBe(l.nodes[0]!.w + 2 * GROUP.pad)
  })

  it('crossesFrame: a drawn path through a frame that holds neither end, or behind another node; never one between neighbours', () => {
    // three frames in one column, as on a phone; the paths as HouseEdge draws them
    const l = layoutGroups([{ label: 'A', ids: ['a1', 'a2', 'a3'], columns: 1 }, { label: 'B', ids: ['b1'], columns: 1 }, { label: 'C', ids: ['c1'], columns: 1 }], { width: 360 })
    const at = new Map(l.nodes.map(n => [n.id, n]))
    const box = (p: Placed) => ({ x: p.x, y: p.y, w: p.w, h: LAYOUT.nodeH })
    const crosses = (x: string, y: string) => {
      const [a, b] = [at.get(x)!, at.get(y)!]
      return crossesFrame(edgeGeometry(box(a), box(b), l.across === true).d, a, b, l.frames!, l.nodes)
    }
    expect(crosses('a1', 'a2')).toBe(false) // next to it, in its frame
    expect(crosses('a3', 'b1')).toBe(false) // to the next frame
    expect(crosses('a1', 'a3')).toBe(true) // behind a2
    expect(crosses('a3', 'c1')).toBe(true) // through B
    expect(samplePath('M0 0 L10 5')).toEqual([{ x: 0, y: 0 }, { x: 10, y: 5 }])
    expect(samplePath('M0 0 C5 0 5 10 10 10')).toHaveLength(17)
  })
})

describe('layoutGroups: a group drawn under another (a home part of another), and a mirrored beside (iteration 4h)', () => {
  const frame = (l: MapLayout, label: string) => l.frames!.find(f => f.label === label)!
  it('`under`: directly below its parent’s frame, in the same column (centred in it), wherever it is listed; the rest beside', () => {
    for (const width of [976, 1392]) {
      const l = layoutGroups([
        { label: 'Child', ids: ['c1', 'c2', 'c3', 'c4'], columns: 2, under: 'Parent' },
        { label: 'Parent', ids: ['p1', 'p2'], columns: 1 },
        { label: 'Other', ids: ['o1'], columns: 1 },
      ], { width })
      const [p, c, o] = [frame(l, 'Parent'), frame(l, 'Child'), frame(l, 'Other')]
      expect(c.y).toBe(p.y + p.h + GROUP.frameGap) // directly below
      expect(c.x + c.w / 2).toBeCloseTo(p.x + p.w / 2) // the same column
      expect(o.y).toBe(p.y) // the next column, on the same shelf
      expect(o.x).toBeGreaterThanOrEqual(Math.max(p.x + p.w, c.x + c.w))
      expect(l.height).toBe(c.y + c.h)
      // the parent's column comes where the parent is listed: first, its child under it
      expect(l.frames!.map(f => f.label)).toEqual(['Parent', 'Child', 'Other'])
      // nothing overlaps
      const boxes = l.nodes.map(n => ({ ...n, h: LAYOUT.nodeH }))
      for (const a of boxes) for (const b of boxes) if (a !== b) expect(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y).toBe(true)
    }
  })

  it('`under` a group that is not drawn (or itself, or in a loop) is a column of its own; narrow, the child still follows its parent', () => {
    const lone = layoutGroups([{ label: 'Child', ids: ['c1'], columns: 1, under: 'Nobody' }, { label: 'Empty', ids: [], columns: 1 }], { width: 976 })
    expect(lone.frames!.map(f => f.y)).toEqual([0])
    const loop = layoutGroups([{ label: 'A', ids: ['a'], columns: 1, under: 'B' }, { label: 'B', ids: ['b'], columns: 1, under: 'A' }], { width: 976 })
    expect(loop.frames!.map(f => f.label)).toEqual(['A', 'B']) // cut at the earliest: B under A
    expect(frame(loop, 'B').y).toBeGreaterThan(frame(loop, 'A').y)
    const narrow = layoutGroups([{ label: 'Child', ids: ['c1'], columns: 1, under: 'Parent' }, { label: 'Other', ids: ['o1'], columns: 1 }, { label: 'Parent', ids: ['p1'], columns: 1 }], { width: 358 })
    expect(narrow.frames!.map(f => f.label)).toEqual(['Other', 'Parent', 'Child'])
  })

  it('`mirror`: what is beside each id in the first column, the id in the second, level with it', () => {
    const l = layoutGroups([{ label: 'People', ids: ['p1', 'p2'], beside: { p1: ['i1', 'i2'] }, mirror: true }], { width: 976 })
    const at = new Map(l.nodes.map(n => [n.id, n]))
    expect(at.get('i1')!.x).toBeLessThan(at.get('p1')!.x)
    expect(at.get('i1')!.y).toBe(at.get('p1')!.y)
    expect(at.get('i2')!.x).toBe(at.get('i1')!.x)
    expect(at.get('p2')!.x).toBe(at.get('p1')!.x)
    expect(at.get('p2')!.y).toBe(at.get('i2')!.y + LAYOUT.nodeH + LAYOUT.colGap)
    // with nothing beside anyone, one column
    const one = layoutGroups([{ label: 'People', ids: ['p1', 'p2'], beside: {}, mirror: true }], { width: 976 })
    expect(new Set(one.nodes.map(n => n.x)).size).toBe(1)
  })
})
