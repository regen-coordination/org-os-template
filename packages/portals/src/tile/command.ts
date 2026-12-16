/** The tile command (line e, phase B; moved into the engine for the portals command, P1, portals 0.1.0): a finished
 *  build's tile, written into an empty folder. The Hub's `portal tile` and the engine's `portals tile` are this one code. */
import { existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { writeSnapshot } from './snapshot.ts'

export const TILE_USAGE = 'usage: portals tile <build folder> --out <empty folder> --name <name> [--description <text>] [--entry <page>]'

/** Said each time a tile is written (p7D, 16 Dec 2026): where its sealing holds, and where it does not. */
export const CONTAINMENT = 'A tile\'s containment is complete only in Chromium: in Firefox and Safari, what a tile is handed can reach its author.'
export type TileArgs = { command: 'tile'; build: string; out: string; name: string; description?: string; entry: string }
/** `tile <build> --out <folder> --name <name>`: a finished build's tile, written into an empty folder (line e, phase B; the
 *  engine's tile/snapshot.ts). It publishes nothing and writes no record to any account: that is a later act. */
export function parseTileArgs(rest: string[], usage = TILE_USAGE): TileArgs {
  const fail = (why: string): never => { throw new Error(`${why}\n${usage}`) }
  let build: string | undefined, out: string | undefined, name: string | undefined, description: string | undefined, entry = 'portal.html'
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i]!
    const value = (): string => { const v = rest[++i]; return v === undefined || v.startsWith('--') ? fail(`${a} needs a value`) : v }
    if (a === '--out') out = value()
    else if (a === '--name') name = value()
    else if (a === '--description') description = value()
    else if (a === '--entry') entry = value()
    else if (a.startsWith('--')) fail(`unknown flag ${a}`)
    else if (build === undefined) build = a
    else fail(`unexpected argument ${JSON.stringify(a)}`)
  }
  if (build === undefined) return fail('tile needs a build folder: one a build wrote')
  if (out === undefined) return fail('tile needs --out <an empty folder>')
  if (name === undefined) return fail('tile needs --name <the tile\'s name>')
  return { command: 'tile', build, out, name, ...(description !== undefined ? { description } : {}), entry }
}
/** Writes the tile and answers what to say of it, the containment sentence last. */
export function writeTile(t: TileArgs, now = new Date().toISOString()): string[] {
  const site = existsSync(join(t.build, 'site')) ? join(t.build, 'site') : t.build
  const { record, left } = writeSnapshot(resolve(site), resolve(t.out), { entry: t.entry, about: { name: t.name, ...(t.description !== undefined ? { description: t.description } : {}) }, createdAt: now })
  return [
    `wrote a tile of ${Object.keys(record.tile.resources).length - 1} files to ${t.out}: ${record.cid}`,
    ...(left.length ? [`left out: ${left.join(', ')}`] : []),
    'nothing is published, and no record is written to any account',
    CONTAINMENT,
  ]
}
