/** `portal new <name> --starter <kind>` (spec 2026-11-27 §3.6): a starter writes a whole file. Nothing is inherited
 *  at build time; the file shows everything the page will do, and `starter:` stays in it as a fact. */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { PORTALS_DIR, PortalConfigError, PortalExists } from './config.ts'
import { parseWallConfig, STARTERS } from './shape.ts'

/** The starters written so far: all four (slice 1 wrote project, slice 2 the other three). */
export const WRITTEN = ['project', 'group', 'network', 'collection', 'library'] as const
const NAME = /^[a-z0-9][a-z0-9-]*$/
const DID = /^did:(plc:[a-z2-7]{24}|web:[a-z0-9.-]+)$/
/** The account a starter's file stands in for, where it needs one. */
const YOURS = 'did:plc:yourgroupsdid'

/** A starter's file for `name`. The group's, given an account, is drawn from that account alone: one starter, two files. */
function textOf(starter: string, name: string, account?: string): string {
  if (account !== undefined && starter !== 'group') throw new PortalConfigError(`only the group starter is drawn from an account, not ${starter}`)
  if (account !== undefined && !DID.test(account)) throw new PortalConfigError(`an account is a DID (did:plc:… or did:web:…), not ${JSON.stringify(account)}`)
  const text = readFileSync(fileURLToPath(new URL(`../starters/${account === undefined ? starter : 'group-account'}.yaml`, import.meta.url)), 'utf8').replaceAll('{{name}}', name)
  return account === undefined ? text : text.replaceAll(YOURS, account)
}

/** The whole file a starter writes for `name`, checked to read; refuses a name a portal cannot have, a starter there
 *  is none of, and a portal that is already there. Writes nothing (the Hub's New stages it in the change tray). */
export function starterText(repo: string, name: string, starter: string, account?: string): { path: string; text: string } {
  renamed(starter)
  if (!NAME.test(name)) throw new PortalConfigError(`a portal's name must be lowercase letters, digits and hyphens, not ${JSON.stringify(name)}`)
  if (!(STARTERS as readonly string[]).includes(starter)) throw new PortalConfigError(`no starter "${starter}" (${STARTERS.join(', ')})`)
  if (!(WRITTEN as readonly string[]).includes(starter)) throw new PortalConfigError(`the ${starter} starter is not written yet`)
  const path = `${PORTALS_DIR}/${name}.yaml`
  if (existsSync(join(repo, path))) throw new PortalExists(`${path} is already there: a starter never writes over a portal`)
  const text = textOf(starter, name, account)
  parseWallConfig(text, name, path) // a starter that does not read is a bug here, not the group's to find
  return { path, text }
}
// a portal already there (src/config.ts), given here too for the Hub's New
export { PortalExists }

/** The starter called a shelf until line d (15 Dec 2026): typing its old name is refused with the new one. */
const renamed = (starter: string) => { if (starter === 'shelf') throw new PortalConfigError('the shelf starter is called collection now: --starter collection') }

export function newPortal(repo: string, name: string, starter: string, account?: string): string {
  renamed(starter)
  if (!NAME.test(name)) throw new PortalConfigError(`a portal's name must be lowercase letters, digits and hyphens, not ${JSON.stringify(name)}`)
  if (!(STARTERS as readonly string[]).includes(starter)) throw new PortalConfigError(`no starter "${starter}" (${STARTERS.join(', ')})`)
  if (!(WRITTEN as readonly string[]).includes(starter)) throw new PortalConfigError(`the ${starter} starter is not written yet: only project for now`)
  const rel = `${PORTALS_DIR}/${name}.yaml`
  const path = join(repo, rel)
  if (existsSync(path)) throw new PortalConfigError(`${rel} is already there: a starter never writes over a portal`)
  const text = textOf(starter, name, account)
  parseWallConfig(text, name, rel) // a starter that does not read is a bug here, not the group's to find
  mkdirSync(join(repo, PORTALS_DIR), { recursive: true })
  writeFileSync(path, text, { flag: 'wx' })
  return rel
}
