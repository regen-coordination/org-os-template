/** The `members` source (spec §11.2): what a portal shows only to its group's members, from the instance's own private
 *  folder, `private/portal/<name>.yaml`: a list of titles with a text, a date and a link. Only a members' build opens it,
 *  and only a board with `layer: member` may name it. What a file holds is never repeated in an error. */
import { lstatSync, readFileSync, realpathSync } from 'node:fs'
import { join } from 'node:path'
import { parse } from 'yaml'
import type { Admitted, WallItem } from '../../../../app/src/portal/wall/wall.model.ts'
import { PortalConfigError } from '../../config.ts'
import { admit } from '../membrane.ts'

export type MembersReader = (name: string) => Admitted<WallItem>[]

export function readMembers(repo: string, name: string): Admitted<WallItem>[] {
  if (!/^[a-z0-9][a-z0-9-]*$/.test(name)) throw new PortalConfigError('a members\' file is named in lowercase letters, digits and hyphens')
  const rel = `private/portal/${name}.yaml`, file = join(repo, rel)
  try { lstatSync(file) } catch { return [] }
  if (realpathSync(file) !== join(realpathSync(repo), 'private', 'portal', `${name}.yaml`) || !lstatSync(file).isFile()) throw new PortalConfigError(`${rel} is not a file of this instance: a link to somewhere else is not read`)
  let list: unknown
  try { list = parse(readFileSync(file, 'utf8')) } catch { throw new PortalConfigError(`${rel} is not valid YAML`) }
  if (list === null) return []
  if (!Array.isArray(list)) throw new PortalConfigError(`${rel} must be a list of items, each with a title`)
  return list.map((raw, i) => {
    if (raw === null || typeof raw !== 'object' || Array.isArray(raw) || typeof (raw as any).title !== 'string') throw new PortalConfigError(`${rel}: item ${i + 1} needs a title`)
    return admit('for members only', raw)
  }).filter((x): x is Admitted<WallItem> => x !== null)
}
