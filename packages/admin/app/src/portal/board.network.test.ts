import { describe, it, expect } from 'vitest'
import { LOOSE_GROUP_MIN, boardOf, linkKey } from './board.ts'
import { BAND_MIN, BOARD_CARD, boardLayout } from './boardLayout.ts'
import type { PortalModel, PortalOrgLink, PortalOrganisation, PortalProject } from './portal.ts'
import { PORTAL_RC_PREVIEW } from '../test/fixtures/house/portalRc.ts'
import { FIXED_NOW } from '../test/fixtures/parts.ts'

/** A network's map (iteration 4p, the sourced network maps): the centre `x`, a member network `net` with a project and
 *  eight local nodes (one of them with a node of its own), a member with nothing of its own (`m`), and six organisations
 *  with nothing of their own that meet the centre in different ways: three funders (one in the past), two partners and a
 *  platform the centre uses. Names are invented. */
const org = (id: string, over: Partial<PortalOrganisation> = {}): PortalOrganisation => ({
  id: `organization/${id}`, name: id.toUpperCase(), line: `${id}'s line.`, projects: [], consented: false, ...over,
})
const part = () => ({ id: 'organization/net', name: 'NET', linked: true })
const NODES = ['n1', 'n2', 'n3', 'n4', 'n5', 'n6', 'n7', 'n8']
const PN: PortalProject = {
  ...PORTAL_RC_PREVIEW.projects![1]!, id: 'project/pn', slug: 'pn', name: 'Net programme', home: { id: 'organization/net', name: 'NET', linked: true },
}
const link = (from: string, kind: PortalOrgLink['kind'], to: string, past = false): PortalOrgLink =>
  ({ from: `organization/${from}`, to: `organization/${to}`, kind, confirmed: false, ...(past ? { past: true as const } : {}) })
const NETWORK: PortalModel = {
  ...PORTAL_RC_PREVIEW,
  projects: [...PORTAL_RC_PREVIEW.projects!, PN],
  organisations: [
    ...PORTAL_RC_PREVIEW.organisations!,
    org('net', { projects: ['project/pn'], type: 'network' }),
    ...NODES.map(n => org(n, { partOf: part(), type: 'local node' })),
    org('nn', { partOf: { id: 'organization/n1', name: 'N1', linked: true }, type: 'local node' }),
    org('m', { type: 'network' }),
    ...['f1', 'f2', 'f3', 'w1', 'w2', 't1'].map(id => org(id, { type: 'organisation' })),
  ],
  orgLinks: [
    ...PORTAL_RC_PREVIEW.orgLinks!,
    link('net', 'member_of', 'x'), link('m', 'member_of', 'x'),
    link('f1', 'funds', 'x', true), link('f2', 'funds', 'x'), link('f3', 'funds', 'net'),
    link('w1', 'collaborates_with', 'x'), link('w2', 'collaborates_with', 'net'), link('x', 'uses', 't1'),
  ],
}
const board = boardOf(NETWORK, FIXED_NOW)!
const frame = (label: string) => board.frames.find(f => f.label === label)
const label = (from: string, to: string) => board.links.find(k => k.from === `organization/${from}` && k.to === `organization/${to}`)?.label

describe('a network\'s board (iteration 4p)', () => {
  it('draws a network\'s nodes, and a node\'s nodes, as cards in the network\'s frame, with no "part of" line', () => {
    const net = frame('NET')!
    expect(net.head).toBe('organization/net')
    for (const n of [...NODES, 'nn']) expect(net.ids).toContain(`organization/${n}`)
    for (const n of [...NODES, 'nn']) expect(frame(n.toUpperCase())).toBeUndefined()
    expect(board.links.some(k => k.from === 'organization/n1' || k.from === 'organization/nn')).toBe(false)
    const card = board.items.find(d => d.item.id === 'organization/n2')!
    expect(card.facts).toBe('local node')
  })

  it(`groups the organisations with nothing of their own by how they meet the network, from ${LOOSE_GROUP_MIN} of them`, () => {
    expect(frame('Funders')!.ids).toEqual(['organization/f1', 'organization/f2', 'organization/f3'])
    expect(frame('Works with')!.ids).toEqual(['organization/w1', 'organization/w2'])
    expect(frame('Platforms')!.ids).toEqual(['organization/t1'])
    expect(frame('Funders')!.head).toBeUndefined()
  })

  it('keeps a member of the centre in a frame of its own, its line drawn at rest', () => {
    expect(frame('M')?.head).toBe('organization/m')
    expect(board.quiet.has('organization/m>organization/x')).toBe(false)
  })

  it('says an ended link in the past tense, and rests a grouped card\'s lines until it is pointed at', () => {
    expect(label('f1', 'x')).toBe('funded')
    expect(label('f2', 'x')).toBe('funds')
    expect(board.quiet.has(linkKey({ from: 'organization/f2', to: 'organization/x', label: '' }))).toBe(true)
  })

  it('leaves a board with few loose organisations as it was: one frame each', () => {
    const few = boardOf({ ...NETWORK, organisations: NETWORK.organisations!.filter(o => !['organization/f3', 'organization/w2', 'organization/t1'].includes(o.id)) }, FIXED_NOW)!
    expect(few.frames.find(f => f.label === 'Funders')).toBeUndefined()
    expect(few.frames.find(f => f.label === 'F1')?.head).toBe('organization/f1')
  })

  it(`lays a frame of more than ${BAND_MIN} cards across the board, under the columns`, () => {
    const layout = boardLayout(board, 1360)
    const frames = layout.frames ?? []
    const net = frames.find(f => f.label === 'NET')!
    expect(net.w).toBeGreaterThan(2 * BOARD_CARD)
    const others = frames.filter(f => f.label !== 'NET' && f.label !== 'Funders' && f.label !== 'Works with' && f.label !== 'Platforms')
    for (const f of others) expect(net.y).toBeGreaterThanOrEqual(f.y + f.h)
  })
})
