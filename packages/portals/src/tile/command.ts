/** The tile command (line e, phase B; moved into the engine for the portals command, P1, portals 0.1.0): a finished
 *  build's tile, written into an empty folder. The Hub's `portal tile` and the engine's `portals tile` are this one code. */
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { packTile } from './snapshot.ts'
import { gateSet, notTextLine } from '../gate.ts'
import { namesCheckedLine, pageCheckOf, readNames, type PeopleFile } from '../names.ts'
import { PortalConfigError } from '../errors.ts'

/** What a tile with no names list is told. */
export const NO_NAMES = 'a tile is checked against a names list before it is packed: give --names <file>; an empty file is a list, and says nobody is on it'

export const TILE_USAGE = 'usage: portals tile <build folder> --out <empty folder> --name <name> [--description <text>] [--entry <page>] [--names <file>]'

/** Said each time a tile is written (p7D, 16 Dec 2026): where its sealing holds, and where it does not. */
export const CONTAINMENT = 'A tile\'s containment is complete only in Chromium: in Firefox and Safari, what a tile is handed can reach its author.'
export type TileArgs = { command: 'tile'; build: string; out: string; name: string; description?: string; entry: string; names?: string }
/** `tile <build> --out <folder> --name <name>`: a finished build's tile, written into an empty folder (line e, phase B; the
 *  engine's tile/snapshot.ts). It publishes nothing and writes no record to any account: that is a later act. */
export function parseTileArgs(rest: string[], usage = TILE_USAGE): TileArgs {
  const fail = (why: string): never => { throw new Error(`${why}\n${usage}`) }
  let build: string | undefined, out: string | undefined, name: string | undefined, description: string | undefined, names: string | undefined, entry = 'portal.html'
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i]!
    const value = (): string => { const v = rest[++i]; return v === undefined || v.startsWith('--') ? fail(`${a} needs a value`) : v }
    if (a === '--out') out = value()
    else if (a === '--name') name = value()
    else if (a === '--description') description = value()
    else if (a === '--entry') entry = value()
    else if (a === '--names') names = value()
    else if (a.startsWith('--')) fail(`unknown flag ${a}`)
    else if (build === undefined) build = a
    else fail(`unexpected argument ${JSON.stringify(a)}`)
  }
  if (build === undefined) return fail('tile needs a build folder: one a build wrote')
  if (out === undefined) return fail('tile needs --out <an empty folder>')
  if (name === undefined) return fail('tile needs --name <the tile\'s name>')
  return { command: 'tile', build, out, name, ...(description !== undefined ? { description } : {}), entry, ...(names !== undefined ? { names } : {}) }
}
/** Writes the tile and answers what to say of it, the containment sentence last. With `names`, every file the tile packs and
 *  its own record are read against the list first, and a refusal writes nothing (0.4.0, the gate); the lines say how many it
 *  did not read, not being text (0.4.1). */
export async function writeTile(t: TileArgs, now = new Date().toISOString(), o: { people?: PeopleFile } = {}): Promise<string[]> {
  // the list: one handed in (the Hub's people file), else --names, and always one: what a tile packs leaves the machine, and a
  // built folder does not say which of its pages drew words people wrote, so with neither it is refused before anything is
  // read (p7D, 17 Dec 2026, THE TILE, RULED: B)
  if (o.people === undefined && t.names === undefined) throw new PortalConfigError(NO_NAMES)
  const people = o.people ?? readNames(t.names!)
  const gate = { check: pageCheckOf(people, f => (f === 'record.json' ? 'the tile\'s record.json' : `site/${f}`)), sha256: async (b: Uint8Array) => createHash('sha256').update(b).digest('hex') }
  const site = existsSync(join(t.build, 'site')) ? join(t.build, 'site') : t.build
  const about = { entry: t.entry, about: { name: t.name, ...(t.description !== undefined ? { description: t.description } : {}) }, createdAt: now }
  // the build read once: the gate reads those bytes and the record, and exactly those are written (0.4.1, A2 1)
  const { record, left, notText } = await packTile(resolve(site), resolve(t.out), about, set => gateSet(set, gate))
  const unread = notTextLine(notText)
  return [
    `wrote a tile of ${Object.keys(record.tile.resources).length - 1} files to ${t.out}: ${record.cid}`,
    ...(left.length ? [`left out: ${left.join(', ')}`] : []),
    ...(unread ? [unread] : []),
    ...(o.people === undefined ? [namesCheckedLine(people, 'pages')] : []),
    'nothing is published, and no record is written to any account',
    CONTAINMENT,
  ]
}
