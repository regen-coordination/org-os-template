/** The `portals` source (spec 2026-11-27 §3.3): other portals of this instance, by name. Each is itself a published
 *  portal, so its title, headline and address may be shown. Local first; by record in slice 4 (§6). */
import type { Admitted, WallItem } from '../model.ts'
import { PORTALS_DIR, PortalConfigError, readPortalText } from '../config.ts'
import { isWallFile, parseWallConfig } from '../shape.ts'
import { admit } from '../membrane.ts'

export function readPortals(repo: string, names: string[], self: string): Admitted<WallItem>[] {
  const seen = new Set<string>()
  return names.map(name => {
    const file = `${PORTALS_DIR}/${name}.yaml`
    if (name === self) throw new PortalConfigError(`${PORTALS_DIR}/${self}.yaml names itself in a portals source`)
    if (seen.has(name)) throw new PortalConfigError(`${PORTALS_DIR}/${self}.yaml names ${name} twice in a portals source`)
    seen.add(name)
    const { rel, text } = readPortalText(repo, name)
    if (!isWallFile(text)) throw new PortalConfigError(`${file} is not a portal: 2 file; a portals source shows walls only`)
    const w = parseWallConfig(text, name, rel)
    let out: Admitted<WallItem> | null
    try { out = admit('a published portal', { name, audience: w.audience, title: w.copy.title, headline: w.copy.headline, ...(w.publish ? { url: w.publish.url } : {}) }) } catch (e) { throw new PortalConfigError((e as Error).message) }
    // a portal of this instance not yet published sits beside this one: a link built from its checked name
    if (out && !w.publish) (out as WallItem).href = `../${name}/`
    return out!
  })
}
