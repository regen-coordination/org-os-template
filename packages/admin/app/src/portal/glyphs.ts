import type { IconName } from '../design/Icon.tsx'
import type { DocumentKind } from './portal.ts'

/** What a portal record is, for its glyph: a project, each kind of document, a call, a proposal, a funding call, an
 *  organisation, a person. */
export type PortalKind = 'project' | DocumentKind | 'call' | 'proposal' | 'funding' | 'fund' | 'organisation' | 'person' | 'tool'

/** Each kind's glyph, from the house's set (design/Icon.tsx), so a row and a node say what they are without the generic
 *  file: a project grows (sprout); a repository branches; a board is the board; notes are written (pen); a dataset is a
 *  database; a site is on the web (globe); a doc is a lined page; a call is on the calendar; a proposal is the house's
 *  proposal; a funding call is a wallet; one of the network's own funds is the safe; an organisation is a network
 *  (roles); a person is people; a tool is made (the hammer). */
export const PORTAL_GLYPH: Readonly<Record<PortalKind, IconName>> = {
  project: 'sprout', repo: 'branch', board: 'board', notes: 'pen', dataset: 'db', site: 'globe', doc: 'doc',
  call: 'calendar', proposal: 'proposal', funding: 'wallet', fund: 'safe', organisation: 'roles', person: 'people', tool: 'hammer',
}

/** What a row's glyph says, in words, for a screen reader (its tile is hidden): only for the kinds whose row does not
 *  say it already (a document's row names its kind). */
export const PORTAL_KIND_WORD: Partial<Readonly<Record<PortalKind, string>>> = { project: 'project', funding: 'funding call', fund: 'fund', call: 'call', tool: 'tool' }

/** A map node's kind (`item.kind`) as a portal kind. */
const NODE_KIND: Record<string, PortalKind> = {
  project: 'project', call: 'call', proposal: 'proposal', opportunity: 'funding', fund: 'fund', organization: 'organisation', person: 'person',
}

/** The glyph a board node of this kind draws; undefined for a kind the portal does not name (the map's own then). */
export const nodeGlyph = (kind: string): IconName | undefined => {
  const k = NODE_KIND[kind]
  return k ? PORTAL_GLYPH[k] : undefined
}
