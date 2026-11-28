/** The portal's settings as the page reads them (from `portals/<name>.yaml`, see server/portal/config.ts), and the
 *  defaults that hold when a model carries none. Types only from portal.ts: portal.ts imports this module. */
import type { PortalModel, PortalOrganisation } from './portal.ts'

export const PORTAL_VIEWS = ['board', 'network', 'funding', 'docs', 'participate'] as const
export type PortalViewId = typeof PORTAL_VIEWS[number]
export const BOARD_TOGGLES = ['docs', 'calls', 'funds'] as const
export type BoardToggle = typeof BOARD_TOGGLES[number]

export interface PortalSettings {
  name: string; centre: string; short?: string; confirm?: string; views: PortalViewId[]
  board?: { toggles?: BoardToggle[] }; funding?: { matching?: string[] }; docs?: { first?: string[] }
}

export const DEFAULT_CONFIRM = 'Dashed = not yet confirmed. If it’s yours, tell the people who keep this portal whether it’s right.'

export interface ResolvedSettings {
  centre: PortalOrganisation | undefined; short: string; confirm: string; views: PortalViewId[]
  toggles: BoardToggle[]; matching: string[]; docsFirst: string[]
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

/** The organisation at the centre: the one the settings name, else the organisation of the portal's own name. The rims
 *  and the board read it alike. */
export const centreOrganisation = (model: PortalModel): PortalOrganisation | undefined => {
  const orgs = model.organisations ?? []
  const id = model.portal?.centre
  return (id === undefined ? undefined : orgs.find(o => o.id === id)) ?? orgs.find(o => same(o.name, model.org.name))
}

export function portalSettings(model: PortalModel): ResolvedSettings {
  const p = model.portal
  const centre = centreOrganisation(model)
  return {
    centre,
    short: p?.short ?? centre?.name ?? model.org.name,
    confirm: p?.confirm ?? DEFAULT_CONFIRM,
    views: p?.views ? [...p.views] : [...PORTAL_VIEWS],
    toggles: p?.board?.toggles ? [...p.board.toggles] : [...BOARD_TOGGLES],
    matching: [...(p?.funding?.matching ?? [])],
    docsFirst: p?.docs?.first ? [...p.docs.first] : [centre?.id, centre?.partOf?.id].filter((x): x is string => !!x),
  }
}
