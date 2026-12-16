/** The one script a wall may load (LD-2026-054 item 14): the globe's. A page names it as `assets/wall-globe.js`, and only
 *  when a globe board has a point to draw. It fetches nothing: it draws what the page already holds. */
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

export { GLOBE_PATH, loadsGlobe } from './siteCore.ts'

export const GLOBE_SCRIPT = fileURLToPath(new URL('../assets/wall-globe.js', import.meta.url))
export const globeScript = (): string => readFileSync(GLOBE_SCRIPT, 'utf8')
