// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { renderToString } from 'react-dom/server'
import { PortalPage } from './PortalPage.tsx'
import { docGroups } from './Docs.tsx'
import { jointRows, portalSections, type PortalModel } from './portal.ts'
import {
  BOARD_PROJECTS, PORTAL_BOARD_MEMBERS, PORTAL_BOARD_PUBLIC, PORTAL_NETWORK_MEMBERS, PORTAL_NETWORK_PUBLIC, RKC_SETTINGS,
} from '../test/fixtures/house/portalNetwork.ts'
import { PORTAL_RIM_MEMBERS, PORTAL_RIM_PUBLIC } from '../test/fixtures/house/portalRim.ts'
import { FIXED_NOW } from '../test/fixtures/parts.ts'

/** The page reads the portal's settings (portals/<name>.yaml), not the RKC's constants: the RKC's settings draw today's
 *  page, another centre's draw its own words. The rim fixture draws both the radial (its people's node and panels) and
 *  the board (its confirm line), so the copy is checked there. */
const html = (model: PortalModel) => renderToString(<PortalPage model={model} now={FIXED_NOW} />)
const withSettings = (model: PortalModel, over: Partial<NonNullable<PortalModel['portal']>>): PortalModel =>
  ({ ...model, portal: { ...RKC_SETTINGS, ...over } })

describe('the page reads its settings', () => {
  it('the RKC settings render today’s copy', () => {
    // every network model is the RKC portal's: the public ones carry the settings through `confirmedOnly`
    for (const m of [PORTAL_NETWORK_MEMBERS, PORTAL_NETWORK_PUBLIC, PORTAL_BOARD_MEMBERS, PORTAL_BOARD_PUBLIC, PORTAL_RIM_MEMBERS, PORTAL_RIM_PUBLIC]) expect(m.portal).toBe(RKC_SETTINGS)
    const out = html(PORTAL_RIM_MEMBERS)
    expect(out).toContain('People of the RKC')
    expect(out).toContain('tell Luiz in the RKC chat')
    expect(out).toContain('Who carries the RKC’s other ties')
    expect(out).toContain('Inside the RKC')
  })

  it('another centre’s settings say its own name', () => {
    const out = html(withSettings(PORTAL_RIM_MEMBERS, { name: 'oc', short: 'OC', confirm: 'Ask the OC stewards.' }))
    expect(out).toContain('People of the OC')
    expect(out).toContain('Ask the OC stewards.')
    expect(out).toContain('Who carries the OC’s other ties')
    expect(out).toContain('Inside the OC')
    expect(out).toContain('inside the OC')
    for (const s of ['People of the RKC', 'inside the RKC', 'Inside the RKC', 'tell Luiz']) expect(out, s).not.toContain(s)
    expect(out).not.toMatch(/RKC/) // nothing of the RKC's is left in its words (ids are lower case: `rkc-people`)
  })

  it('views decide which sections are drawn and in what order', () => {
    const docsFirst = withSettings(PORTAL_NETWORK_MEMBERS, { views: ['docs', 'network'] })
    const s = portalSections(docsFirst, FIXED_NOW)
    expect(s.map(x => x.id)).toEqual(['docs', 'network'])
    expect(s.map(x => x.no)).toEqual(['01', '02'])
    expect(html(docsFirst)).not.toContain('portal-plate')
    const boardToo = withSettings(PORTAL_NETWORK_MEMBERS, { views: ['board', 'network'] })
    expect(portalSections(boardToo, FIXED_NOW).map(x => x.id)).toEqual(['network'])
    expect(html(boardToo)).toContain('portal-plate')
  })

  it('a board group the toggles leave out is not in the still list either', () => {
    const plate = (out: string) => { const at = out.indexOf('portal-plate-board'); return out.slice(at, out.indexOf('</section>', at)) }
    const every = plate(html(PORTAL_RIM_MEMBERS))
    const docsOnly = plate(html(withSettings(PORTAL_RIM_MEMBERS, { board: { toggles: ['docs'] } })))
    // the calls and funds of the other homes, and the funding calls no proposal is for
    const gone = ['Community spotlight', 'The Gardens pool', 'The council Safe', 'Nodes for science and safety', '>Funding calls<']
    for (const s of gone) expect(every, s).toContain(s)
    for (const s of gone) expect(docsOnly, s).not.toContain(s)
    expect(docsOnly).toContain('>Docs &amp; artifacts<')
    expect(plate(html(withSettings(PORTAL_RIM_MEMBERS, { board: { toggles: [] } })))).not.toContain('Docs &amp; artifacts')
    // all three, named or not, is the board as it was
    expect(plate(html(withSettings(PORTAL_RIM_MEMBERS, { board: { toggles: ['funds', 'calls', 'docs'] } })))).toBe(every)
  })

  it('matching names the joint-fundraising projects', () => {
    const joint = PORTAL_BOARD_MEMBERS.jointFundraising
    const kinds = (rows: ReturnType<typeof jointRows>) => rows.map(r => (r.kind === 'project' ? r.project.slug : r.kind))
    expect(kinds(jointRows(joint, BOARD_PROJECTS, []))).toEqual(['container'])
    expect(kinds(jointRows(joint, BOARD_PROJECTS, ['weave']))).toEqual(['container', 'weave'])
    expect(kinds(jointRows(joint, BOARD_PROJECTS, RKC_SETTINGS.funding!.matching!))).toEqual(['container', 'funding-commons', 'weave'])
  })

  it('docs first', () => {
    const m = PORTAL_RIM_MEMBERS
    const docs = (first: string[]) => docGroups(m.documents!, m.projects, m.organisations, first).find(g => g.kind === 'doc')!.documents.map(d => d.id)
    // the RKC's (its toolkit master doc, of a project it lists) then Regen Coordination's, as today
    expect(docs(RKC_SETTINGS.docs!.first!)).toEqual(['document/master-doc', 'document/rc-initiatives-index', 'document/rc-ecosystem-map', 'document/reading-list'])
    // Regen Coordination first: its documents come before the RKC's within a kind
    expect(docs(['organization/regen-coordination'])).toEqual(['document/rc-initiatives-index', 'document/rc-ecosystem-map', 'document/master-doc', 'document/reading-list'])
  })
})
