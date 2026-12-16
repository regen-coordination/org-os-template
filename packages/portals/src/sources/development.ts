/** The `development` source (spec 2026-11-27 §3.3): a project's standing, read from the instance's project record
 *  `data/development.yaml` (development surface plan §3). Only the public fields leave: the standing and the layer.
 *  Never waits, held_by, dates, next, the standing's note, or anything about the repositories: fields are picked,
 *  never spread. */
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parse } from 'yaml'
import type { Admitted, Standing } from '../model.ts'
import { PortalConfigError } from '../config.ts'
import { admit } from '../membrane.ts'

const FILE = 'data/development.yaml'
/** Whether the folder holds the project record a standing board reads: where it does not, the board is left out. */
export const hasDevelopment = (repo: string): boolean => existsSync(join(repo, FILE))

export function readDevelopment(repo: string, id: string): Admitted<{ word: Standing; layer: string }> {
  const bad = (why: string): never => { throw new PortalConfigError(`${FILE}: ${why}`) }
  const path = join(repo, FILE)
  if (!existsSync(path)) throw new PortalConfigError(`no ${FILE} in this instance: a standing board reads it`)
  let doc: any
  try { doc = parse(readFileSync(path, 'utf8')) } catch (e) { return bad(`not valid YAML (${(e as Error).message.split('\n')[0]})`) }
  const projects: unknown[] = Array.isArray(doc?.projects) ? doc.projects : []
  const p = projects.find((x: any) => x && x.id === id) as Record<string, unknown> | undefined
  if (!p) throw new PortalConfigError(`${FILE} holds no project "${id}"`)
  try { return admit('development record, public fields', p) } catch (e) { return bad(`project "${id}": ${(e as Error).message}`) }
}
