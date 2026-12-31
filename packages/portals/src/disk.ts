/** The engine's sources that read an org-os folder's own files, for the Node entry (0.2.0, item 2): what wall.ts hands the
 *  wall where the folder is on this machine. A browser never reaches this module. */
import type { DiskSources } from './wallCore.ts'
import { hasDevelopment, readDevelopment } from './sources/development.ts'
import { readPortals } from './sources/portals.ts'
import { ownFacts, readOwnEntries, readOwnLibrary } from './sources/own.ts'
import { readMembers } from './sources/members.ts'
import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs'
import { join, sep } from 'node:path'

/** A file of the folder, by its path there, read only where it stays inside the folder, links followed (0.4.1). */
export function readFile(repo: string, rel: string): Uint8Array | 'outside' | undefined {
  const at = join(repo, rel)
  if (!existsSync(at)) return undefined
  const root = realpathSync(repo), real = realpathSync(at)
  if (!real.startsWith(root + sep)) return 'outside'
  return statSync(real).isFile() ? new Uint8Array(readFileSync(real)) : undefined
}

export const DISK: DiskSources = { hasDevelopment, readDevelopment, readPortals, readOwnLibrary, readOwnEntries, ownFacts, readMembers, readFile }
