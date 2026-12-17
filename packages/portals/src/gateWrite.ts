/** The gate's writing on disk (portals 0.4.0, GATE.md part 4): a set the gate passed is written into a fresh folder
 *  beside `<out>/site` and renamed into place in one move; a refused set writes nothing, and `<out>` is as it was, made or
 *  not. An `<out>/site` already there is refused, never replaced (ruled 16 Dec 2026). The only writer of a built page. */
import { existsSync, mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { gateSet, type GateOptions, type GateRead } from './gate.ts'

export async function writeThroughGate(out: string, files: ReadonlyMap<string, Uint8Array>, o: GateOptions): Promise<GateRead> {
  const site = join(out, 'site')
  if (existsSync(site)) throw new Error(`${site} is already there: a build is written into a folder of its own, so give --out a new one, or empty it first`)
  const read = await gateSet(files, o)
  const made = !existsSync(out)
  mkdirSync(out, { recursive: true })
  const temp = mkdtempSync(join(out, '.site-'))
  try {
    for (const [path, bytes] of files) { const at = join(temp, path); mkdirSync(dirname(at), { recursive: true }); writeFileSync(at, bytes) }
    renameSync(temp, site)
    return read
  } catch (e) {
    // nothing of a set that could not be written is left: its folder, and <out> where this made it
    rmSync(temp, { recursive: true, force: true })
    if (made) rmSync(out, { recursive: true, force: true })
    throw e
  }
}
