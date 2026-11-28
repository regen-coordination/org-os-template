/** `portal new <name> --starter <kind>` (spec 2026-11-27 §3.6): a starter writes a whole file. Nothing is inherited
 *  at build time; the file shows everything the page will do, and `starter:` stays in it as a fact. */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { PORTALS_DIR, PortalConfigError } from '../config.ts'
import { parseWallConfig, STARTERS } from './shape.ts'

/** The starters written so far: all four (slice 1 wrote project, slice 2 the other three). */
export const WRITTEN = ['project', 'group', 'network', 'shelf'] as const
const NAME = /^[a-z0-9][a-z0-9-]*$/

export function newPortal(repo: string, name: string, starter: string): string {
  if (!NAME.test(name)) throw new PortalConfigError(`a portal's name must be lowercase letters, digits and hyphens, not ${JSON.stringify(name)}`)
  if (!(STARTERS as readonly string[]).includes(starter)) throw new PortalConfigError(`no starter "${starter}" (${STARTERS.join(', ')})`)
  if (!(WRITTEN as readonly string[]).includes(starter)) throw new PortalConfigError(`the ${starter} starter is not written yet: only project for now`)
  const rel = `${PORTALS_DIR}/${name}.yaml`
  const path = join(repo, rel)
  if (existsSync(path)) throw new PortalConfigError(`${rel} is already there: a starter never writes over a portal`)
  const text = readFileSync(fileURLToPath(new URL(`./starters/${starter}.yaml`, import.meta.url)), 'utf8').replaceAll('{{name}}', name)
  parseWallConfig(text, name, rel) // a starter that does not read is a bug here, not the group's to find
  mkdirSync(join(repo, PORTALS_DIR), { recursive: true })
  writeFileSync(path, text, { flag: 'wx' })
  return rel
}
