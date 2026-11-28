import type { PortalRef } from './portal.ts'

/** The anchors a portal record is found at, and a reference drawn as a link to it. A project's own row (`project-<slug>`)
 *  sits in the rim radial's panel that holds it; an organisation's anchor (`org-<slug>`) is its node on the rim. */

const slugOf = (id: string) => id.slice(id.indexOf('/') + 1)
/** The anchor of a project's record and of an organisation's node. */
export const projectAnchor = (slug: string) => `project-${slug}`
export const orgAnchor = (id: string) => `org-${slugOf(id)}`
export const callAnchor = (id: string) => `call-${slugOf(id)}`
const anchorOf = (id: string) => (id.startsWith('project/') ? projectAnchor(slugOf(id)) : orgAnchor(id))

/** A reference: a link to its record or node when it is shown and drawn on this page, else its name as text. */
export function RefName({ to, anchors }: { to: PortalRef; anchors: Set<string> }) {
  return to.linked && anchors.has(to.id) ? <a href={`#${anchorOf(to.id)}`}>{to.name}</a> : <>{to.name}</>
}
