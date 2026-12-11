import { describe, it, expect } from 'vitest'
import { chipSize, faults, labelHits, rimLayout, RIM_GEOMETRY } from './rimLayout.ts'
import { PEOPLE_ID, rimModel } from './rimModel.ts'
import { PORTAL_RIM_MEMBERS, PORTAL_RIM_PUBLIC } from '../test/fixtures/house/portalRim.ts'

const WIDTHS = [1440, 1024, 900] as const
const views = { members: PORTAL_RIM_MEMBERS, public: PORTAL_RIM_PUBLIC } as const

describe('rimLayout: the half-arch (iteration 4k; its people on rim 1, both rims drawn, 4n)', () => {
  for (const [name, model] of Object.entries(views)) {
    const rim = rimModel(model)
    for (const w of WIDTHS) {
      it(`${name} at ${w}: no chip on a chip, no line of the records across another, no line through a chip, no word on a chip`, () => {
        const l = rimLayout(rim, w)
        expect(l.mode).toBe('arc')
        // the people's lines reach nodes other bridges' records reach too: two bridges tied to the same nodes cross in
        // any order (three such nodes, three crossings) — counted apart, kept to that
        expect(faults(l)).toMatchObject({ overlaps: 0, crossings: 0, hits: 0 })
        expect(faults(l).carried).toBeLessThanOrEqual(3)
        expect(labelHits(l, id => rim.links.find(k => k.id === id)!.edge)).toBe(0)
        // every chip is on the stage
        for (const n of Object.values(l.nodes)) {
          expect(n.x - n.w / 2, n.id).toBeGreaterThanOrEqual(0)
          expect(n.x + n.w / 2, n.id).toBeLessThanOrEqual(w)
        }
      })
    }
  }

  it('the centre is on top, the bridges under it — RC, its people, the fundraising, the container, left to right — rim 2 under them', () => {
    const rim = rimModel(PORTAL_RIM_MEMBERS)
    const l = rimLayout(rim, 1440)
    const at = (id: string) => l.nodes[id]!
    const centre = at(rim.centre.id)
    expect(l.rims[1]).toEqual(['organization/reeds-cooperations', PEOPLE_ID, 'joint', 'organization/reeds-commons'])
    for (const id of l.rims[1]) expect(at(id).y, id).toBeGreaterThan(centre.y)
    // the row bows down in its middle: the people and the fundraising lower than its ends (room for "proposed in")
    expect(at(PEOPLE_ID).y).toBeGreaterThan(at('organization/reeds-cooperations').y)
    expect(at('joint').y).toBeGreaterThan(at('organization/reeds-commons').y)
    for (const id of ['organization/reach-guild', 'organization/grove', 'organization/brook-cooperative']) expect(at(id).x, id).toBeLessThan(centre.x + 1)
    for (const id of ['project/willow', 'project/furrow-commons', 'organization/meadow-lab']) expect(at(id).x, id).toBeGreaterThan(centre.x - 1)
    expect(l.rims[2]).toHaveLength(rim.rim2.length)
    // a quiet link runs below the arc and is not counted at rest; the people's lines are marked theirs
    expect(l.links.filter(k => k.quiet).map(k => k.id)).toEqual(['organization/reach-guild>organization/meadow-lab'])
    expect(l.links.filter(k => k.person).map(k => k.from)).toEqual(expect.arrayContaining([PEOPLE_ID]))
  })

  it('both rims are drawn: rim 1’s arc under the bridges, rim 2’s through what it reaches (the sketch’s two arcs)', () => {
    const rim = rimModel(PORTAL_RIM_MEMBERS)
    const l = rimLayout(rim, 1440)
    expect(l.arcs.map(a => a.rim)).toEqual([1, 2])
    const [one, two] = l.arcs as [typeof l.arcs[0], typeof l.arcs[0]]
    const lowest = (a: typeof one) => Math.max(...a.points.map(p => p[1]))
    // rim 1's arc passes under every bridge; rim 2's is the outer one, under rim 1's
    for (const id of l.rims[1]) expect(lowest(one), id).toBeGreaterThan(l.nodes[id]!.y)
    expect(lowest(two)).toBeGreaterThan(lowest(one))
    expect(Math.min(...two.points.map(p => p[0]))).toBeLessThan(Math.min(...one.points.map(p => p[0])))
  })

  it('the stage is far shorter than 4j’s ~1176 (members, 1440)', () => {
    const l = rimLayout(rimModel(PORTAL_RIM_MEMBERS), 1440)
    expect(l.height).toBeLessThanOrEqual(760)
    expect(rimLayout(rimModel(PORTAL_RIM_PUBLIC), 1440).height).toBeLessThanOrEqual(760)
  })

  it('under 900px there is no placement: the bridges as groups, each with what it reaches; the people’s with all it carries', () => {
    const rim = rimModel(PORTAL_RIM_MEMBERS)
    const l = rimLayout(rim, 390)
    expect(l.mode).toBe('rows')
    expect(l.nodes).toEqual({})
    expect(l.groups.map(g => g.bridge)).toEqual(['organization/reeds-cooperations', PEOPLE_ID, 'joint', 'organization/reeds-commons'])
    const group = (b: string) => l.groups.find(g => g.bridge === b)!
    expect(group('organization/reeds-cooperations').ids).toEqual(['organization/reach-guild', 'organization/grove', 'organization/brook-cooperative'])
    expect(group('joint').ids).toEqual(['project/furrow-commons', 'project/willow'])
    expect(group('organization/reeds-commons').ids).toEqual(['organization/meadow-lab'])
    // the people's: what only they reach (Summerfield), then, as rows, what they carry that another group holds
    expect(group(PEOPLE_ID).ids).toEqual(['organization/summerfield'])
    expect(group(PEOPLE_ID).carried!.sort()).toEqual(['organization/brook-cooperative', 'organization/grove', 'organization/reach-guild', 'project/furrow-commons', 'project/willow'])
    expect(l.rims[2].length).toBe(rim.rim2.length)
  })

  it('a rim with a single bridge or none is laid out too, and the layout is the same every time', () => {
    const rim = rimModel(PORTAL_RIM_MEMBERS)
    const one = { ...rim, rim1: rim.rim1.slice(0, 1), rim2: rim.rim2.filter(n => n.id === 'organization/reach-guild'), links: rim.links.filter(k => k.id.includes('reeds-cooperations') && k.id.includes('refi')) }
    const l = rimLayout(one, 1440)
    expect(faults(l)).toEqual({ overlaps: 0, crossings: 0, hits: 0, carried: 0 })
    const none = rimLayout({ ...rim, rim1: [], rim2: [], links: [] }, 1440)
    expect(Object.keys(none.nodes)).toEqual([rim.centre.id])
    expect(JSON.stringify(rimLayout(rim, 1440))).toBe(JSON.stringify(rimLayout(rim, 1440)))
  })

  it('chips are sized from their words, and stay inside the most a chip is', () => {
    const rim = rimModel(PORTAL_RIM_MEMBERS)
    for (const n of [...rim.rim1, ...rim.rim2]) expect(chipSize(n).w).toBeLessThanOrEqual(168)
    expect(RIM_GEOMETRY.wideFrom).toBe(900)
  })
})
