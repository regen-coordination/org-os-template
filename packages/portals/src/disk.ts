/** The engine's sources that read an org-os folder's own files, for the Node entry (0.2.0, item 2): what wall.ts hands the
 *  wall where the folder is on this machine. A browser never reaches this module. */
import type { DiskSources } from './wallCore.ts'
import { hasDevelopment, readDevelopment } from './sources/development.ts'
import { readPortals } from './sources/portals.ts'
import { ownFacts, readOwnLibrary } from './sources/own.ts'
import { readMembers } from './sources/members.ts'

export const DISK: DiskSources = { hasDevelopment, readDevelopment, readPortals, readOwnLibrary, ownFacts, readMembers }
