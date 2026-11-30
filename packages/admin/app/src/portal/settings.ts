/** The portal's settings as the page reads them (from `portals/<name>.yaml`, see server/portal/config.ts), and the
 *  defaults that hold when a model carries none. Types only from portal.ts: portal.ts imports this module. */
import type { PortalModel, PortalOrganisation } from './portal.ts'

export const PORTAL_VIEWS = ['board', 'network', 'funding', 'docs', 'participate', 'projects', 'tooling', 'organisations'] as const
/** A published knowledge commons as the way in for its peers (Commons.tsx). A view of its own for now: a config that
 *  names it names nothing else, needs no centre, and its build needs no network-map pack. Never a default. */
export const COMMONS_VIEW = 'commons'
export type PortalViewId = typeof PORTAL_VIEWS[number] | typeof COMMONS_VIEW
/** The views a portal draws when its config sets none: the original five. */
export const DEFAULT_VIEWS: readonly PortalViewId[] = ['board', 'network', 'funding', 'docs', 'participate']
export const PORTAL_SKINS = ['house', 'rc', 'bare'] as const
export type PortalSkin = typeof PORTAL_SKINS[number]
export const BOARD_TOGGLES = ['docs', 'calls', 'funds'] as const
export type BoardToggle = typeof BOARD_TOGGLES[number]

export interface PortalSettings {
  /** Absent only for a commons-only portal (`views: [commons]`). */
  name: string; centre?: string; short?: string; confirm?: string; views: PortalViewId[]
  skin?: PortalSkin; people?: 'named' | 'none'; gate?: { organizations?: 'consent' }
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
    views: p?.views ? [...p.views] : [...DEFAULT_VIEWS],
    toggles: p?.board?.toggles ? [...p.board.toggles] : [...BOARD_TOGGLES],
    matching: [...(p?.funding?.matching ?? [])],
    docsFirst: p?.docs?.first ? [...p.docs.first] : [centre?.id, centre?.partOf?.id].filter((x): x is string => !!x),
  }
}

/** Whether the rc skin's board plate is the page's Network section: an rc portal whose views have the board but no rim
 *  radial (which would hold the id `network`), and at least one project to draw. The plate's id and the top's Network
 *  link both follow this, so the anchor is one element and always has a link. */
export const networkPlate = (model: PortalModel): boolean => {
  const views = portalSettings(model).views
  return model.skin === 'rc' && views.includes('board') && !views.includes('network') && (model.projects?.length ?? 0) > 0
}
