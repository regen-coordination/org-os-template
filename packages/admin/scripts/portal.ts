/** `npm run portal -- build [name] [--audience members|public] [--preview] [--repo dir] [--out dir]`: assemble a portal's static
 *  site. `publish` builds, deploys and checks (see server/portal/publish.ts). Prints counts only, never a person or a credential. */
import { existsSync, mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { readLeaveOff, type LeaveOff } from '@org-os/portals/leaveOff'
import { writeSnapshot } from '@org-os/portals/tile/snapshot'
import { parsePortalConfig, type Audience, type PortalConfig } from '../server/portal/config.ts'

const USAGE = 'usage: portal <build|publish> [name] [--audience members|public] [--preview] [--static] [--repo dir] [--config file] [--out dir] [--dry-run] [--index <index folder>] [--leave-off <list.json>] [--funding dataset.json]\n       portal new <name> --starter project [--account did] [--repo dir]\n       portal new <name> --from <portal file | page address> [--began-from <address>] [--repo dir]\n       portal tile <build folder> --out <empty folder> --name <name> [--description text] [--entry portal.html]'

export type NewArgs = { command: 'new'; name: string; starter: string; account?: string; repo: string } | { command: 'new'; name: string; from: string; beganFrom?: string; repo: string }
/** `new <name> --starter <kind> [--repo dir]`: writes a portal file from a starter (server/portal/v2/new.ts).
 *  With `--account <did>` the group starter is written to be drawn from that account alone.
 *  `new <name> --from <portal file> [--began-from <address>]`: begins from another portal's arrangement (the engine's beginFrom.ts). */
export function parseNewArgs(rest: string[]): NewArgs {
  const fail = (why: string): never => { throw new Error(`${why}\n${USAGE}`) }
  let name: string | undefined, starter: string | undefined, account: string | undefined, from: string | undefined, beganFrom: string | undefined, repo = process.env.INIT_CWD ?? process.cwd()
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i]!
    const value = (): string => { const v = rest[++i]; return v === undefined || v.startsWith('--') ? fail(`${a} needs a value`) : v }
    if (a === '--starter') starter = value()
    else if (a === '--account') account = value() // the group starter, drawn from this account alone
    else if (a === '--from') from = value()
    else if (a === '--began-from') beganFrom = value()
    else if (a === '--repo') repo = value()
    else if (a.startsWith('--')) fail(`unknown flag ${a}`)
    else if (name === undefined) name = a
    else fail(`unexpected argument ${JSON.stringify(a)}`)
  }
  if (name === undefined) return fail('new needs a portal name')
  if (starter !== undefined && from !== undefined) return fail('new takes either --starter or --from, not both')
  if (beganFrom !== undefined && from === undefined) return fail('--began-from goes with --from: the portal file it began from')
  if (account !== undefined && starter !== 'group') return fail('--account goes with --starter group: a page drawn from that account')
  if (from !== undefined) return { command: 'new', name, from, ...(beganFrom !== undefined ? { beganFrom } : {}), repo }
  if (starter === undefined) return fail('new needs --starter <project|group|network|shelf|library>')
  return { command: 'new', name, starter, ...(account !== undefined ? { account } : {}), repo }
}

/** Said each time a tile is written (p7D, 16 Dec 2026): where its sealing holds, and where it does not. */
export const CONTAINMENT = 'A tile\'s containment is complete only in Chromium: in Firefox and Safari, what a tile is handed can reach its author.'
export type TileArgs = { command: 'tile'; build: string; out: string; name: string; description?: string; entry: string }
/** `tile <build> --out <folder> --name <name>`: a finished build's tile, written into an empty folder (line e, phase B; the
 *  engine's tile/snapshot.ts). It publishes nothing and writes no record to any account: that is a later act. */
export function parseTileArgs(rest: string[]): TileArgs {
  const fail = (why: string): never => { throw new Error(`${why}\n${USAGE}`) }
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
  if (build === undefined) return fail('tile needs a build folder: a build is made with portal build')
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

export function parsePortalArgs(argv: string[]): { command: 'build' | 'publish'; name?: string; audience: Audience; preview: boolean; static: boolean; repo: string; config?: string; out?: string; dryRun: boolean; index?: string; funding?: string; leaveOff?: string } {
  const fail = (why: string): never => { throw new Error(`${why}\n${USAGE}`) }
  const [command, ...rest] = argv
  if (command !== 'build' && command !== 'publish') return fail(`unknown command ${JSON.stringify(command ?? '')}`)
  const r: ReturnType<typeof parsePortalArgs> = { command, audience: 'members', preview: false, static: false, repo: process.env.INIT_CWD ?? process.cwd(), dryRun: false }
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i]!
    const value = (): string => { const v = rest[++i]; return v === undefined || v.startsWith('--') ? fail(`${a} needs a value`) : v }
    if (a === '--audience') { const v = value(); if (v !== 'members' && v !== 'public') fail(`unknown audience ${JSON.stringify(v)}`); r.audience = v as Audience }
    else if (a === '--preview') r.preview = true
    else if (a === '--static') r.static = true // plain static files: no Function beside the site
    else if (a === '--repo') r.repo = value()
    else if (a === '--config') r.config = value()
    else if (a === '--out') r.out = value()
    else if (a === '--dry-run') r.dryRun = true
    else if (a === '--funding') r.funding = value() // co-fund's built dataset.json, for a wall's funding boards
    else if (a === '--leave-off') r.leaveOff = value() // the keeper's list of groups that asked not to be shown
    else if (a === '--index') r.index = value() // the network's index folder (or its sqlite file), for a wall's index boards
    else if (a.startsWith('--')) fail(`unknown flag ${a}`)
    else if (r.name === undefined) r.name = a
    else fail(`unexpected argument ${JSON.stringify(a)}`)
  }
  // a preview is only ever looked at: never published, never members'
  if (r.preview && (r.command !== 'build' || r.audience !== 'public')) fail('--preview is a build of the public view only')
  if (r.static && (r.command !== 'build' || r.audience !== 'public')) fail('--static is a build of the public view only')
  // a publish names what it publishes: never "the first portal" by accident
  if (r.command === 'publish' && r.name === undefined && r.config === undefined) fail('publish needs a portal name or --config <file>')
  return r
}

/** The keeper's leave-off list, when a file of one is named. What it holds is never repeated. */
function leaveOffFrom(file: string | undefined): { leaveOff?: LeaveOff } {
  if (file === undefined) return {}
  return { leaveOff: readLeaveOff(resolve(file)) }
}

/** The config `--config` names, read strictly (named by the name given, else the file's); none without the flag. */
export function configFor(args: { config?: string | undefined; name?: string | undefined }): PortalConfig | undefined {
  if (!args.config) return undefined
  const file = resolve(args.config)
  return parsePortalConfig(readFileSync(file, 'utf8'), args.name ?? basename(file).replace(/\.ya?ml$/, ''), args.config)
}

async function publish(args: ReturnType<typeof parsePortalArgs>): Promise<void> {
  // a wall (portal: 2) publishes to GitHub Pages; only its dry run is built (slice 3's first part)
  if (args.name && !args.config) {
    const { readPortalFile } = await import('../server/portal/config.ts')
    if (readPortalFile(resolve(args.repo), args.name).shape === 2) return publishWall(args)
  }
  const { publishPortal, wranglerDeploy } = await import('../server/portal/publish.ts')
  const { execFile } = await import('node:child_process')
  const run = (cmd: string, argv: string[], opts: { cwd: string }) =>
    new Promise<{ stdout: string }>((res, rej) => execFile(cmd, argv, { cwd: opts.cwd, maxBuffer: 16 * 1024 * 1024 }, (err, stdout) => (err ? rej(err) : res({ stdout: String(stdout) }))))
  const out = args.out ? resolve(args.out) : mkdtempSync(join(tmpdir(), 'org-os-portal-'))
  const appDist = fileURLToPath(new URL('../app/dist', import.meta.url))
  const config = configFor(args)
  const r = await publishPortal(
    { repo: resolve(args.repo), ...(config ? { config } : args.name ? { name: args.name } : {}), audience: args.audience, dryRun: args.dryRun, appDist, out },
    { deploy: wranglerDeploy(run), fetch, env: process.env, log: l => console.log(l) },
  )
  if (!r.ok) process.exit(1)
}

/** A wall's publish: the dry run only. It builds the wall, stages what would leave for GitHub Pages and writes the
 *  manifest; it pushes nothing and creates no repository. A real publish is a later step and the operator's word. */
async function publishWall(args: ReturnType<typeof parsePortalArgs>): Promise<void> {
  if (!args.dryRun) { console.error('a wall publishes to GitHub Pages, and only its dry run is built: run with --dry-run (nothing leaves)'); process.exit(1) }
  const { dryRunWall } = await import('../server/portal/v2/publishWall.ts')
  const { openIndex } = await import('@org-os/portals/sources/index')
  const { openFunding } = await import('@org-os/portals/sources/funding')
  const out = args.out ? resolve(args.out) : mkdtempSync(join(tmpdir(), 'org-os-wall-dry-'))
  const appDist = fileURLToPath(new URL('../app/dist', import.meta.url))
  const m = await dryRunWall({ repo: resolve(args.repo), name: args.name!, appDist, out, fetch, ...(args.index ? { index: openIndex(resolve(args.index), leaveOffFrom(args.leaveOff)) } : {}), ...(args.funding ? { funding: openFunding(resolve(args.funding)) } : {}) })
  console.log(`dry run: ${m.total.files} files, ${m.total.bytes} bytes would leave for ${m.repo} (${m.branch}) → ${m.url}`)
  console.log(`manifest: ${join(out, 'dry', 'manifest.md')}`)
  console.log(m.note)
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2)
  if (argv[0] === 'tile') { for (const l of writeTile(parseTileArgs(argv.slice(1)))) console.log(l); return }
  if (argv[0] === 'new') {
    const n = parseNewArgs(argv.slice(1))
    const { newPortal } = await import('@org-os/portals/new')
    const { notCommitted } = await import('../lib/workspace/editors.mjs')
    if ('from' in n) {
      const { beginFrom, beginFromPage } = await import('@org-os/portals/beginFrom')
      // a page's address reads the arrangement it carries (Q22); anything else is a portal file on this machine
      const r = /^[a-z][a-z0-9+.-]*:\/\//i.test(n.from)
        ? await beginFromPage(resolve(n.repo), n.name, n.from, fetch, n.beganFrom)
        : beginFrom(resolve(n.repo), n.name, readFileSync(resolve(n.from), 'utf8'), basename(n.from).replace(/\.ya?ml$/, ''), n.beganFrom)
      console.log(`wrote ${r.path}: another portal's arrangement, none of its content; every board points at your group`)
      for (const l of r.left) console.log(`  ${l}`)
      console.log(notCommitted(r.path))
      return
    }
    const rel = newPortal(resolve(n.repo), n.name, n.starter, n.account)
    console.log(`wrote ${rel}: every board in it is yours to change`)
    console.log(notCommitted(rel)) // it commits nothing: a CLI that commits is a rule change, not made here
    return
  }
  const args = parsePortalArgs(argv)
  if (args.command === 'publish') return publish(args)
  const { buildPortalSite } = await import('../server/portal/site.ts')
  const out = args.out ? resolve(args.out) : mkdtempSync(join(tmpdir(), 'org-os-portal-'))
  const appDist = fileURLToPath(new URL('../app/dist', import.meta.url))
  const config = configFor(args)
  const index = args.index ? resolve(args.index) : undefined
  const { openIndex } = await import('@org-os/portals/sources/index')
  const { openFunding } = await import('@org-os/portals/sources/funding')
  const r = await buildPortalSite({ repo: resolve(args.repo), ...(config ? { config } : args.name ? { name: args.name } : {}), audience: args.audience, preview: args.preview, ...(args.static ? { static: true } : {}), appDist, out, ...(index ? { index: openIndex(index, leaveOffFrom(args.leaveOff)) } : {}), ...(args.funding ? { funding: openFunding(resolve(args.funding)) } : {}) })
  console.log(`built the ${args.preview ? 'public preview' : args.audience} site: ${r.out}`)
  console.log(`${r.files.length} files`)
  console.log(`cleaned: ${r.stats.blankedSources} sources blanked, ${r.stats.droppedSources} sources dropped, ${r.stats.droppedGroup.length} entries dropped`)
  for (const w of r.warnings) console.log(`warning: ${w}`)
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(err => { console.error(err instanceof Error ? err.message : String(err)); process.exit(1) })
}
