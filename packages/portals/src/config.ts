/** The portal half of admin's server/portal/config.ts (line d, step 2): where a portal's file lives, which names a
 *  portal may have, and the error every reader of a portal file throws. The older portal's reader stays in admin and
 *  builds on this. */
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

export const PORTALS_DIR = 'portals'

// the classes are errors.ts's, which reaches nothing of Node: the same two, for every reader that imports them from here
import { PortalConfigError } from './errors.ts'
export { PortalConfigError, PortalExists } from './errors.ts'

export const PORTAL_NAME = /^[a-z0-9][a-z0-9-]*$/

/** A `portals/` file whose name a portal cannot have: reported, never skipped or taken for another. */
export const badName = (name: string) =>
  new PortalConfigError(`${PORTALS_DIR}/${name}.yaml: a portal's name must be lowercase letters, digits and hyphens, starting with a letter or digit; rename the file`)

/** A portal file's text, found by its name once the name is checked: where both shapes' readers begin. */
export function readPortalText(repo: string, name: string): { rel: string; text: string } {
  const rel = `${PORTALS_DIR}/${name}.yaml`
  const path = join(repo, rel)
  if (!PORTAL_NAME.test(name)) throw existsSync(path) ? badName(name) : new PortalConfigError(`${rel}: no such portal`)
  if (!existsSync(path)) throw new PortalConfigError(`${rel}: no such portal`)
  return { rel, text: readFileSync(path, 'utf8') }
}
