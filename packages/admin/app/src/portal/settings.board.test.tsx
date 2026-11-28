// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import { PortalPage } from './PortalPage.tsx'
import type { PortalModel } from './portal.ts'
import { RKC_SETTINGS } from '../test/fixtures/house/portalNetwork.ts'
import { PORTAL_RIM_MEMBERS } from '../test/fixtures/house/portalRim.ts'
import { flowEnv } from '../test/flowEnv.ts'
import { FIXED_NOW } from '../test/fixtures/parts.ts'

/** The board's toggles are drawn once the plate is live (in the browser, not on the server), so they are read here, in
 *  a DOM, and not in settings.page.test.tsx. */
beforeEach(() => {
  flowEnv()
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }))
})
afterEach(() => { vi.unstubAllGlobals(); delete document.documentElement.dataset.theme })

const toggles = async (model: PortalModel) => {
  render(<PortalPage model={model} now={FIXED_NOW} />)
  const plate = screen.getByRole('region', { name: 'How these projects connect' })
  const group = await waitFor(() => within(plate).getByRole('group', { name: 'Show:' }))
  return [...group.querySelectorAll('button')].map(b => b.textContent)
}

describe('the board’s toggles', () => {
  it('the RKC settings keep all three', async () => {
    expect(await toggles(PORTAL_RIM_MEMBERS)).toEqual(['Docs & artifacts', 'Funding calls', 'Calls & funds'])
  })

  it('toggles decide which board toggles exist', async () => {
    expect(await toggles({ ...PORTAL_RIM_MEMBERS, portal: { ...RKC_SETTINGS, board: { toggles: ['docs'] } } })).toEqual(['Docs & artifacts'])
  })

  it('in the board’s order, whatever the settings’ order', async () => {
    expect(await toggles({ ...PORTAL_RIM_MEMBERS, portal: { ...RKC_SETTINGS, board: { toggles: ['funds', 'docs'] } } })).toEqual(['Docs & artifacts', 'Calls & funds'])
  })
})
