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

/** The page reads the portal's settings (portals/<name>.yaml), not the RHC's constants: the RHC's settings draw today's
 *  page, another centre's draw its own words. The rim fixture draws both the radial (its people's node and panels) and
 *  the board (its confirm line), so the copy is checked there. */
const html = (model: PortalModel) => renderToString(<PortalPage model={model} now={FIXED_NOW} />)
const withSettings = (model: PortalModel, over: Partial<NonNullable<PortalModel['portal']>>): PortalModel =>
  ({ ...model, portal: { ...RKC_SETTINGS, ...over } })

describe('the page reads its settings', () => {
  it('the RHC settings render today’s copy', () => {
    // every network model is the RHC portal's: the public ones carry the settings through `confirmedOnly`
    for (const m of [PORTAL_NETWORK_MEMBERS, PORTAL_NETWORK_PUBLIC, PORTAL_BOARD_MEMBERS, PORTAL_BOARD_PUBLIC, PORTAL_RIM_MEMBERS, PORTAL_RIM_PUBLIC]) expect(m.portal).toBe(RKC_SETTINGS)
    const out = html(PORTAL_RIM_MEMBERS)
    expect(out).toContain('People of the RHC')
    expect(out).toContain('tell whoever keeps this page in the RHC chat')
    expect(out).toContain('Who carries the RHC’s other ties')
    expect(out).toContain('Inside the RHC')
  })

  it('another centre’s settings say its own name', () => {
    const out = html(withSettings(PORTAL_RIM_MEMBERS, { name: 'oc', short: 'OC', confirm: 'Ask the OC stewards.' }))
    expect(out).toContain('People of the OC')
    expect(out).toContain('Ask the OC stewards.')
    expect(out).toContain('Who carries the OC’s other ties')
    expect(out).toContain('Inside the OC')
    expect(out).toContain('inside the OC')
    for (const s of ['People of the RHC', 'inside the RHC', 'Inside the RHC', 'tell whoever keeps']) expect(out, s).not.toContain(s)
    expect(out).not.toMatch(/RHC/) // nothing of the RHC's is left in its words (ids are lower case: `rkc-people`)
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
    const gone = ['Open evening', 'The tool pool', 'The workshop chest', 'Rooms for tools and repair', '>Funding calls<']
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
    expect(kinds(jointRows(joint, BOARD_PROJECTS, ['willow']))).toEqual(['container', 'willow'])
    expect(kinds(jointRows(joint, BOARD_PROJECTS, RKC_SETTINGS.funding!.matching!))).toEqual(['container', 'furrow-commons', 'willow'])
  })

  it('docs first', () => {
    const m = PORTAL_RIM_MEMBERS
    const docs = (first: string[]) => docGroups(m.documents!, m.projects, m.organisations, first).find(g => g.kind === 'doc')!.documents.map(d => d.id)
    // the RHC's (its toolkit master doc, of a project it lists) then Reeds Cooperations's, as today
    expect(docs(RKC_SETTINGS.docs!.first!)).toEqual(['document/field-book', 'document/rc-shared-work-index', 'document/rc-ecosystem-map', 'document/reading-list'])
    // Reeds Cooperations first: its documents come before the RHC's within a kind
    expect(docs(['organization/reeds-cooperations'])).toEqual(['document/rc-shared-work-index', 'document/rc-ecosystem-map', 'document/field-book', 'document/reading-list'])
  })
})
