/** The engine's one seam to the shared AT Proto core (P1, portals 0.1.0), as src/showRule.ts is to the show rule: the
 *  only other file of the engine's source that imports a path leaving its folder. The portals command's reader reads
 *  through it; when the core is published the path becomes its name, here and nowhere else. */
export { guardedRead, hostRefusal, type ReadFetch } from '../../atproto-core/src/reader.mjs'
