import { describe, expect, it } from 'vitest'
import { PORTAL_BOARD_MEMBERS } from '../test/fixtures/house/portalNetwork.ts'
import { DEFAULT_CONFIRM, DEFAULT_VIEWS, BOARD_TOGGLES, centreOrganisation, portalSettings } from './settings.ts'
import type { PortalModel } from './portal.ts'

// The board fixture holds the organisation of the portal's own name (Regen Knowledge Commons, part of Regen Coordination).
const bare = (): PortalModel => { const m = { ...PORTAL_BOARD_MEMBERS }; delete m.portal; return m }

describe('portalSettings', () => {
  it('defaults: the centre is the org of the portal’s own name', () => {
    const s = portalSettings(bare())
    expect(s.centre?.id).toBe('organization/regen-knowledge-commons')
    expect(s.short).toBe('Regen Knowledge Commons')
    expect(s.confirm).toBe(DEFAULT_CONFIRM)
    expect(s.views).toEqual(['board', 'network', 'funding', 'docs', 'participate'])
    expect(s.views).toEqual([...DEFAULT_VIEWS])
    expect(s.toggles).toEqual([...BOARD_TOGGLES])
    expect(s.matching).toEqual([])
    expect(s.docsFirst).toEqual(['organization/regen-knowledge-commons', 'organization/regen-coordination'])
    expect(centreOrganisation(bare())?.id).toBe('organization/regen-knowledge-commons')
  })

  it('a settings block wins', () => {
    const m: PortalModel = { ...bare(), portal: { name: 'x', centre: 'organization/rede-dao', short: 'OC', views: ['docs'] } }
    const s = portalSettings(m)
    expect(s.centre?.id).toBe('organization/rede-dao')
    expect(s.short).toBe('OC')
    expect(s.views).toEqual(['docs'])
    expect(s.docsFirst).toEqual(['organization/rede-dao'])
  })
})
