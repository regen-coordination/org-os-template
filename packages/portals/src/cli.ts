/** The portals command (P1, portals 0.1.0): a group's page without the Hub. Four verbs:
 *    new <name> --starter <kind> [--account <did>] [--repo <folder>]   writes portals/<name>.yaml; never commits
 *    build <name> --out <empty folder> [--names <file>] [--preview] [--repo <folder>] [--index <folder>] [--leave-off <file>]
 *                                                                     the public view as plain static files
 *    tile <build folder> --out <empty folder> --name <name> [--description <text>]
 *    publish <name> --dry-run [--repo <folder>]                       says the record a publish would write; writes nothing
 *  A build draws only a wall in one of the six looks: the Hub's own skins are drawn by the Hub. A page that draws notes is
 *  built only with a names list (`--names`), which the build checks every title and every page against (names.ts). It
 *  prints counts and file names only, never a person nor what the names list holds. */
import { existsSync, mkdirSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { readPortalText } from './config.ts'
import { parseWallConfig, type WallConfig } from './shape.ts'
import { LOOK_THEMES, isLook } from './model.ts'
import { newPortal } from './new.ts'
import { buildSite } from './build.ts'
import { engineWriter, listFiles, wellKnownElsewhereOf, wellKnownOf } from './site.ts'
import { namesCountOf, pagePlacesOf, pageProblemsOf, placesSaid, readNames, titleRuleOf, type PeopleFile } from './names.ts'
import { accountReader, type ReaderDeps } from './reader.ts'
import { openIndex } from './sources/index.ts'
import { readLeaveOff } from './leaveOff.ts'
import { CONTAINMENT, parseTileArgs, writeTile } from './tile/command.ts'
import { keptAddress, PUBLICATION, publicationOf, wellKnownPlace } from './discover.ts'
import { wordsOf } from './words.ts'

export const USAGE = `usage: portals new <name> --starter <group|project|network|collection|library> [--account <did>] [--repo <folder>]
       portals build <name> --out <empty folder> [--names <file>] [--preview] [--repo <folder>] [--index <folder>] [--leave-off <file>]
       portals tile <build folder> --out <empty folder> --name <name> [--description <text>]
       portals publish <name> --dry-run [--repo <folder>]`

/** What the command writes to: its two streams, the folder it was run in, and, for tests, how the reader connects. */
export interface Io { out: (line: string) => void; err: (line: string) => void; cwd: string; reader?: ReaderDeps; fetch?: typeof fetch; now?: () => string }

class Refused extends Error {}
const refuse = (why: string): never => { throw new Refused(why) }

/** Flags and the one name a verb takes, read strictly: an unknown flag or a second name is refused. */
function flags(rest: string[], takes: Record<string, 'value' | 'switch'>): { name?: string; v: Record<string, string>; on: Set<string> } {
  const v: Record<string, string> = {}, on = new Set<string>()
  let name: string | undefined
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i]!
    if (a.startsWith('--')) {
      const kind = takes[a.slice(2)]
      if (kind === undefined) refuse(`unknown flag ${a}`)
      if (kind === 'switch') { on.add(a.slice(2)); continue }
      const next = rest[++i]
      if (next === undefined || next.startsWith('--')) refuse(`${a} needs a value`)
      v[a.slice(2)] = next!
    } else if (name === undefined) name = a
    else refuse(`unexpected argument ${JSON.stringify(a)}`)
  }
  return { ...(name !== undefined ? { name } : {}), v, on }
}

const wallOf = (repo: string, name: string) => { const { rel, text } = readPortalText(repo, name); return parseWallConfig(text, name, rel) }

async function build(rest: string[], io: Io): Promise<void> {
  const f = flags(rest, { out: 'value', names: 'value', preview: 'switch', repo: 'value', index: 'value', 'leave-off': 'value' })
  if (f.name === undefined) refuse('build needs a portal name: the file portals/<name>.yaml')
  if (f.v.out === undefined) refuse('build needs --out <an empty folder>')
  const repo = resolve(io.cwd, f.v.repo ?? '.'), out = resolve(io.cwd, f.v.out!)
  if (existsSync(out) && readdirSync(out).length > 0) refuse(`the out folder is not empty: ${f.v.out}`)
  const wall = wallOf(repo, f.name!)
  if (!isLook(wall.theme)) refuse(`${wall.file} wears the ${wall.theme} theme, which is the Hub's own: build it in the Hub, or give it one of ${LOOK_THEMES.join(', ')}`)
  if (wall.audience === 'members') refuse(`${wall.file} is a members portal: this command builds the public view only`)
  // the group's own list, when it gives one: every title is checked against it, and every page before it is written
  const people: PeopleFile | undefined = f.v.names !== undefined ? readNames(resolve(io.cwd, f.v.names)) : undefined
  // which file and which kind of place, and how many; never the name (0.3.1, item B)
  const check = (html: string, file = 'portal.html') => {
    if (!people || pageProblemsOf(people, html).length === 0) return
    const where = placesSaid(pagePlacesOf(people, html))
    refuse(`a page would name somebody on the names list: site/${file}, ${where}. The build stops there, and a board's own page found after the page was written leaves it in the out folder: empty that folder before you build again. Change the words or the link that hold the name`)
  }
  const leaveOff = f.v['leave-off'] !== undefined ? readLeaveOff(resolve(io.cwd, f.v['leave-off'])) : undefined
  const index = f.v.index !== undefined ? openIndex(resolve(io.cwd, f.v.index), leaveOff ? { leaveOff } : {}) : undefined
  const preview = f.on.has('preview')
  const wellKnown = wellKnownOf(wall, preview)
  const writer = engineWriter({ out, audience: 'public', preview, static: true, check, ...(wellKnown !== undefined ? { wellKnown } : {}) })
  const { warnings } = await buildSite({ repo, wall, audience: 'public', preview, leaveUnindexed: true, out, writer, fetch: io.fetch ?? fetch, reader: accountReader(io.reader ?? {}), static: true, ...(people ? { names: () => titleRuleOf(people) } : {}), ...(index ? { index } : {}) })
  for (const w of warnings) io.err(`note: ${w}`)
  const files = listFiles(out)
  io.out(`built ${preview ? 'a preview of ' : ''}${wall.file}: ${files.length} files in ${f.v.out}${preview ? ' (a preview: not to be indexed)' : ''}`)
  const elsewhere = wellKnownElsewhereOf(wall, preview)
  if (elsewhere) io.out(wordsOf(wall.lang).wellKnownElsewhere(elsewhere.at, elsewhere.holds))
  // how many names and handles the titles and pages were checked against: a count, never what the list holds
  // what is really looked for: a name of one word is not (nameRules.ts), so the line says how many were and how many were left out
  if (people) {
    const { looked, never, left } = namesCountOf(people)
    const words = never > 0 ? ` and ${never} ${never === 1 ? 'word' : 'words'} that must never show,` : ''
    io.out(`titles and pages checked against ${looked} ${looked === 1 ? 'name' : 'names'}${words} from --names${left > 0 ? `; ${left} left out, as a name of one word is not looked for` : ''}`)
  }
}

/** What `new` asks before it writes, and the build line it prints after (0.1.1, ruled 16 Dec): the line, run as printed in
 *  the same folder, writes a page, or says in one sentence what the folder or the account still lacks. A starter that reads
 *  an org-os instance is not written without one. */
const INSTANCE: Record<string, string> = {
  project: 'a project page reads an org-os instance (its data/development.yaml): give --repo <its folder>',
  group: 'a group page without --account reads an org-os instance: give --repo <its folder>, or --account <the group\'s DID> to draw it from the group\'s own account',
}
export function buildLine(name: string, starter: string, o: { account?: string; repo?: string }): { line: string; then: string[] } {
  const parts = ['portals build', name, '--out site', '--names names.txt', ...(o.repo !== undefined ? [`--repo ${o.repo}`] : [])]
  const then: string[] = []
  // a collection's preview leaves out the boards that read the network's index when it has none (Catalunya 13); a network is its index
  if (starter === 'network') parts.push('--index <the index folder>')
  if (starter === 'collection') then.push('Its boards that read the network\'s index are drawn with --index <the index folder>, which a public build needs.')
  if (starter === 'network') parts.push('--leave-off <the leave-off list>')
  // a collection draws other groups' notes from the index as a network does, so it is published under the same ask (p7D, 16 Dec 2026)
  if (starter === 'collection' || starter === 'network') then.push('Before it is published, give leave_off in the file the address of a page where a group can ask not to be shown.')
  if (starter === 'group' && o.account !== undefined) then.push('A public build needs the organisation\'s profile record on the account, which org-os publishes; until then, --preview builds the page.')
  if (starter === 'project') then.push('Name the project\'s public repository in the file\'s repository board before you build.')
  // every starter's first build is a preview, marked on its page; the public build is asked for by leaving --preview out (0.3.1, item G)
  parts.push('--preview')
  then.unshift('This builds a preview, marked on its page and never published; the public build is the same line without --preview.')
  return { line: parts.join(' '), then: ['names.txt holds one name or @handle a line that no title may show, and stays on this machine; an empty file checks against none.', ...then] }
}

function newCommand(rest: string[], io: Io): void {
  const f = flags(rest, { starter: 'value', account: 'value', repo: 'value' })
  if (f.name === undefined) refuse('new needs a portal name')
  if (f.v.starter === undefined) refuse('new needs --starter <group|project|network|collection|library>')
  const needs = f.v.starter === 'group' && f.v.account !== undefined ? undefined : INSTANCE[f.v.starter!]
  if (needs && f.v.repo === undefined) refuse(needs)
  const repo = resolve(io.cwd, f.v.repo ?? '.')
  const path = newPortal(repo, f.name!, f.v.starter!, f.v.account)
  io.out(`wrote ${path}: nothing is committed`)
  const { line, then } = buildLine(f.name!, f.v.starter!, { ...(f.v.account !== undefined ? { account: f.v.account } : {}), ...(f.v.repo !== undefined ? { repo: f.v.repo } : {}) })
  io.out('build it with:')
  io.out(`  ${line}`)
  for (const t of then) io.out(t)
}

/** A tile of a finished build: its out folder is made when it is not there, as a build's is; one already there must be empty. */
function tile(rest: string[], io: Io): void {
  const t = parseTileArgs(rest, USAGE), out = resolve(io.cwd, t.out)
  if (!existsSync(out)) mkdirSync(out, { recursive: true })
  for (const l of writeTile({ ...t, build: resolve(io.cwd, t.build), out }, io.now?.())) io.out(l.replace(out, t.out))
}

function publish(rest: string[], io: Io): void {
  const f = flags(rest, { 'dry-run': 'switch', repo: 'value' })
  if (f.name === undefined) refuse('publish needs a portal name')
  const notYet = 'this version does not publish: a publish writes a record to the group\'s own account, after it signs in. Run with --dry-run to see the record'
  // a publish reads the file only to say whose to host a page with an address alone is: a file it cannot read gets the refusal it always got
  let wall: WallConfig
  try { wall = wallOf(resolve(io.cwd, f.v.repo ?? '.'), f.name!) } catch (e) { if (!f.on.has('dry-run')) refuse(notYet); throw e }
  const alone = wall.audience === 'public' && wall.publish !== undefined && wall.publish.target === undefined ? keptAddress(wall.publish.url) : undefined
  if (alone !== undefined && !f.on.has('dry-run')) throw new Error(wordsOf(wall.lang).addressOnlyNotPublished(alone))
  if (!f.on.has('dry-run')) refuse(notYet)
  if (alone !== undefined) io.out(wordsOf(wall.lang).addressOnly(alone))
  const record = publicationOf(wall)
  if (record === null) refuse(wall.audience !== 'public' ? `${wall.file} is a members portal: it is not published` : `${wall.file} names no address to publish at: add publish: { url: https://… }`)
  io.out(`the ${PUBLICATION} record a publish would write to the group's account (nothing is written):`)
  io.out(JSON.stringify(record, null, 2))
  if (wall.audience === 'public' && wall.publish !== undefined) { const place = wellKnownPlace(wall.publish.url); if (!place.root) io.out(wordsOf(wall.lang).wellKnownElsewhere(place.at, wall.publication)) }
}

/** Runs one command line and answers its exit code: 0 done, 1 refused, 2 not understood. */
export async function run(argv: string[], io: Io): Promise<number> {
  const [verb, ...rest] = argv
  try {
    if (verb === 'build') await build(rest, io)
    else if (verb === 'new') newCommand(rest, io)
    else if (verb === 'tile') tile(rest, io)
    else if (verb === 'publish') publish(rest, io)
    else if (verb === undefined || verb === '--help' || verb === 'help') { io.out(USAGE); return verb === undefined ? 2 : 0 }
    else { io.err(`no command "${verb}"\n${USAGE}`); return 2 }
    return 0
  } catch (e) {
    const said = (e as Error).message
    io.err(e instanceof Refused ? `${said}\n${USAGE}` : said)
    return 1
  }
}

export { CONTAINMENT }
