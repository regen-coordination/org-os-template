/** Explore (LD-2026-077, as amended 10 Dec 2026): how a public portal lets readers find it, with no record type of ours.
 *  - The portal is a standard.site publication (`site.standard.publication`, read at source 10 Dec): its address, its
 *    title and its line, and `preferences.showInDiscover`, which is the "list me" (true unless the file says
 *    `listed: false`). This module only makes the record; writing it to the group's own account, after the group signs
 *    in, is the publishing step's, and never happens in a test.
 *  - The built page names portals as its maker, its starter, and the page it began from, as lines in its head. Page
 *    metadata, not a record: trusted as far as `/.well-known/site.standard.publication` ties the page to its account.
 *    When the publication carries a derived-from field (asked upstream), the record says it and these stay a fallback.
 *  The theme's colours (`basicTheme`) and the account's avatar (`icon`) are left out for now. */
import type { WallConfig } from './shape.ts'
import { VERSION } from './version.ts'

export const PUBLICATION = 'site.standard.publication'
/** A publication's address on an account: at://<did>/site.standard.publication/<record key>. */
export const PUBLICATION_URI = /^at:\/\/did:(?:plc:[a-z2-7]{24}|web:[a-z0-9.-]+)\/site\.standard\.publication\/[A-Za-z0-9._:~-]{1,512}$/

/** A publication's address as a portal's own file keeps it: its key is a TID, as the type says (read at source, 12 Dec 2026). */
export const KEPT_URI = /^at:\/\/(did:(?:plc:[a-z2-7]{24}|web:[a-z0-9.-]+))\/site\.standard\.publication\/[2-7a-j][2-7a-z]{12}$/

export interface Publication {
  $type: typeof PUBLICATION
  url: string
  name: string
  description?: string
  preferences: { showInDiscover: boolean }
}

/** A page's address in its one kept form (p7D, 16 Dec 2026): the host as URL gives it (lowercase), no default port, and
 *  the path with no trailing slash (standard.site, "Avoid trailing slashes"). The record's url and the well-known place
 *  are both made from it, never from the string as typed; the portal file's rule has already refused a query, a
 *  fragment, a login, a dot or empty segment and a file name. */
export function keptAddress(url: string): string {
  const u = new URL(url)
  return `${u.origin}${u.pathname.replace(/\/+$/, '')}`
}

/** Where standard.site verifies the publication at an address: at its domain's root, with the publication's path appended
 *  when it has one (read at source, 16 Dec 2026). `root` says the page is its domain's root, so the file can be in the
 *  page's own folder; otherwise it is served from the domain's root, outside it. */
export function wellKnownPlace(url: string): { root: boolean; at: string } {
  const u = new URL(keptAddress(url)), path = u.pathname.replace(/^\/+/, '')
  return { root: path === '', at: `${u.origin}/.well-known/${PUBLICATION}${path === '' ? '' : `/${path}`}` }
}

/** The publication a portal is, or null when it has none: a members' portal, or one with no address to publish at. */
/** `named`: 'ordinary' where the page is named from its account's ordinary profile (0.4.3, Q21 x Explore, ruled 19 Dec 2026):
 *  then it is listed only where the file says `listed: true`, never by default. */
export function publicationOf(w: WallConfig, named?: 'ordinary'): Publication | null {
  if (w.audience !== 'public' || !w.publish) return null
  return { $type: PUBLICATION, url: keptAddress(w.publish.url), name: w.copy.title, description: w.copy.headline, preferences: { showInDiscover: named === 'ordinary' ? w.listed === true : w.listed !== false } }
}

const esc = (v: string): string => v.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/** The lines a public portal's page carries in its head, in this order: the maker with its version (0.4.5, item e). */
export function discoverTags(w: WallConfig): string[] {
  const tags = [`<meta name="generator" content="portals ${VERSION}" />`, `<meta name="portals:starter" content="${esc(w.starter)}" />`]
  if (w.beganFrom) tags.push(`<meta name="portals:began-from" content="${esc(w.beganFrom)}" />`)
  return tags
}

/** A page with the lines written into its head, once. */
export function wearDiscover(html: string, w: WallConfig): string {
  if (/<meta name="generator" content="portals[ "]/.test(html)) return html
  return html.replace('</head>', () => `${discoverTags(w).join('\n    ')}\n  </head>`)
}

/** What `/.well-known/site.standard.publication` holds: the record's address, which only the publishing step knows. */
export function wellKnownPublication(uri: string): string {
  if (!PUBLICATION_URI.test(uri)) throw new Error(`${JSON.stringify(uri)} is not a standard.site publication's address (at://<did>/site.standard.publication/<key>)`)
  return uri
}
