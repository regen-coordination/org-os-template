// packages/admin/scripts/installed.mjs — asked before the Hub builds or runs (package.json: prebuild, predev, preportal; line
// d, C6): are its packages and the portals engine's installed? The engine has an install of its own beside the Hub's, so a
// checkout from before that, or one installed by half, is told which command is missing instead of meeting a module error.
// Node's built-ins only: it runs where nothing is installed.
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

/** What is not installed, as a sentence with its command, or null. `packages` is the folder that holds both.
 *  @param {string} packages @returns {string | null} */
export function notInstalled(packages) {
  const there = (/** @type {string[]} */ ...p) => existsSync(join(packages, ...p, 'package.json'))
  const missing = []
  // the Hub's: one installed before the engine was a package of its own has no link to it
  if (!there('admin', 'node_modules', '@org-os', 'portals')) missing.push(["The Hub's packages", 'npm ci --prefix packages/admin'])
  if (!['react', 'react-dom', 'yaml'].every(name => there('portals', 'node_modules', name))) missing.push(["The portals engine's packages", 'npm ci --prefix packages/portals'])
  if (missing.length === 0) return null
  return `${missing.map(([what]) => what).join(' and ').replace(' and The', ' and the')} are not installed. From the top folder, run: ${missing.map(([, command]) => command).join(' && ')}`
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const said = notInstalled(fileURLToPath(new URL('../../', import.meta.url)))
  if (said !== null) { console.error(said); process.exit(1) }
}
