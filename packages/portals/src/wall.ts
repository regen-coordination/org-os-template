/** The wall, as the Node entry builds it (0.2.0, item 2): the wall core (wallCore.ts), handed the engine's own sources of an
 *  org-os folder (disk.ts) unless the builder hands others. The Hub, the command and every Node caller import this, as
 *  before; a browser imports the core, which reaches nothing of Node. */
import { buildParts as partsOf, buildWall as wallOf, type WallDeps } from './wallCore.ts'
import type { WallConfig } from './shape.ts'
import type { WallModel } from './model.ts'
import { DISK } from './disk.ts'

export * from './wallCore.ts'

export const buildWall = (repo: string, config: WallConfig, deps: WallDeps): Promise<WallModel> => wallOf(repo, config, { disk: DISK, ...deps })
export const buildParts = (repo: string, config: WallConfig, model: WallModel, deps: WallDeps) => partsOf(repo, config, model, { disk: DISK, ...deps })
