// Composition, not a pass-through: it adds the Hub's own reader and name check to the engine's wall (ruled 15 Dec).
/** The Hub's build of a wall (line d, step 5): the engine's (@org-os/portals/wall), handed the Hub's two parts the engine
 *  does not have: its guarded reader of a group's own server (accountReader.ts), and the name check from this instance's
 *  people file (titles.ts), made only when a board draws notes. Everything else is the engine's. */
import { buildParts as partsOf, buildWall as wallOf, type WallDeps as EngineDeps, type WallPart } from '@org-os/portals/wall'
import type { IndexReader } from '@org-os/portals/sources/index'
import type { WallConfig } from '@org-os/portals/shape'
import type { WallModel } from '@org-os/portals/model'
import { ACCOUNT_READER } from './accountReader.ts'
import { titleRule } from './titles.ts'

export type { IndexReader, WallPart }
/** What a build of the Hub's is told; the reader and the name check are the Hub's own. It draws no picture: only the
 *  static build (the engine's build.ts) copies a dataset's preview in (line e, phase B). */
export type WallDeps = Omit<EngineDeps, 'reader' | 'names' | 'picture'>

// whatever it is handed, a picture is not passed on: the live draw fetches none
const hub = (repo: string, deps: WallDeps): EngineDeps => { const { picture: _never, ...rest } = deps as EngineDeps; return { ...rest, reader: ACCOUNT_READER, names: () => titleRule(repo) } }

export const buildWall = (repo: string, config: WallConfig, deps: WallDeps): Promise<WallModel> => wallOf(repo, config, hub(repo, deps))
export const buildParts = (repo: string, config: WallConfig, model: WallModel, deps: WallDeps): Promise<WallPart[]> => partsOf(repo, config, model, hub(repo, deps))
