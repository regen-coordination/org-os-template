/** The gallery's command (boards library, step 3): `npm run gallery -- --out <an empty folder> [--looks linen,atlas] [--released]`.
 *  `--released` only once the engine's version is out; until then every page says unreleased, with the engine's commit.
 *  Draws every board kind and the six starters from the invented world into the folder, with gallery.json beside them. */
import { buildGallery } from './build.ts'

const args = process.argv.slice(2).filter(a => a !== '--')
const value = (flag: string): string | undefined => { const i = args.indexOf(flag); return i >= 0 ? args[i + 1] : undefined }
const out = value('--out')
if (!out) { console.error('usage: npm run gallery -- --out <an empty folder> [--looks linen,atlas,…]'); process.exit(2) }
const looks = value('--looks')?.split(',').map(s => s.trim()).filter(Boolean)
const { pages } = await buildGallery({ out, ...(looks ? { looks } : {}), ...(args.includes('--released') ? { released: true } : {}) })
console.log(`built the boards library: ${pages} pages in ${out}`)
