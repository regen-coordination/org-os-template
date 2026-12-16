/** Begin from (LD-2026-077 point 6): `portal new <name> --from <file>` writes a portal with another's arrangement (its
 *  starter, look, boards in their order and their titles) and none of its content. Every source is pointed at the new
 *  group as a starter points it, every line and item of the other group's is left behind, and the file names the page
 *  it began from when that is given. A board that reads the other group's own space is left out, and said. */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { PORTALS_DIR, PortalConfigError, PortalExists } from './config.ts'
import { parseWallConfig } from './shape.ts'
import { ARRANGEMENT_FILE, arrangementText } from './arrangement.ts'

export { ARRANGEMENT_FILE, arrangementText, carriesArrangement, publishedArrangement, YOUR_DID } from './arrangement.ts'

const NAME = /^[a-z0-9][a-z0-9-]*$/
/** Writes `portals/<name>.yaml` begun from the portal file `fromText` (called `fromName`); never over a portal. */
export function beginFrom(repo: string, name: string, fromText: string, fromName: string, beganFrom?: string): { path: string; left: string[] } {
  if (!NAME.test(name)) throw new PortalConfigError(`a portal's name must be lowercase letters, digits and hyphens, not ${JSON.stringify(name)}`)
  const path = `${PORTALS_DIR}/${name}.yaml`
  if (existsSync(join(repo, path))) throw new PortalExists(`${path} is already there: beginning from another never writes over a portal`)
  const from = parseWallConfig(fromText, NAME.test(fromName) ? fromName : 'from', `${fromName}.yaml`)
  const { text, left } = arrangementText(from, name, beganFrom)
  mkdirSync(join(repo, PORTALS_DIR), { recursive: true })
  writeFileSync(join(repo, path), text, { flag: 'wx' })
  return { path, left }
}

/** The page's arrangement, published beside a public page (Q22): the file beginning from it takes, holding nothing the
 *  page does not show and none of its content; what it began from stays its own. */
const ARRANGEMENT_MAX = 64 * 1024


/** The page an address names, as the folder it is served from: `…/`, without `index.html`, `portal.html` or a fragment. */
export function pageOf(address: string): string {
  let u: URL
  try { u = new URL(address) } catch { throw new PortalConfigError(`begin from an https page's address, not ${JSON.stringify(address)}`) }
  if (u.protocol !== 'https:') throw new PortalConfigError(`begin from an https page's address, not ${JSON.stringify(address)}`)
  u.hash = ''; u.search = ''
  u.pathname = u.pathname.replace(/(?:index|portal)\.html$/, '')
  if (!u.pathname.endsWith('/')) u.pathname += '/'
  return u.href
}

export const arrangementAddress = (address: string): string => `${pageOf(address)}${ARRANGEMENT_FILE}`

/** `portal new <name> --from <page address>`: reads the arrangement beside the page, once, and begins from it; the
 *  new file names the page it began from (or `beganFrom`, when given). */
export async function beginFromPage(repo: string, name: string, address: string, fetchFn: typeof fetch, beganFrom?: string): Promise<{ path: string; left: string[] }> {
  const at = arrangementAddress(address)
  if (!NAME.test(name)) throw new PortalConfigError(`a portal's name must be lowercase letters, digits and hyphens, not ${JSON.stringify(name)}`)
  if (existsSync(join(repo, PORTALS_DIR, `${name}.yaml`))) throw new PortalExists(`${PORTALS_DIR}/${name}.yaml is already there: beginning from another never writes over a portal`)
  const res = await fetchFn(at)
  if (!res.ok) throw new PortalConfigError(`no arrangement at ${at} (${res.status}): the page is not a public portal, or was built before pages carried one`)
  const text = await res.text()
  if (text.length > ARRANGEMENT_MAX) throw new PortalConfigError(`${at} is too large to be an arrangement (${text.length} bytes)`)
  return beginFrom(repo, name, text, 'from', beganFrom ?? pageOf(address))
}
