/** The portals command (P1, portals 0.1.0): a group's page without the Hub. Five verbs:
 *    new <name> --starter <kind> [--account <did>] [--repo <folder>]   writes portals/<name>.yaml; never commits
 *    build <name> --out <empty folder> [--names <file>] [--preview] [--repo <folder>] [--index <folder>] [--leave-off <file>] [--under-path]
 *                                                                     the public view as plain static files; with --under-path,
 *                                                                     for a path under a host (0.4.5): no _headers, robots.txt or portal.html
 *    tile <build folder> --out <empty folder> --name <name> [--description <text>]
 *    publish <name> --dry-run [--repo <folder>]                       says the record a publish would write; writes nothing
 *    record <name> [--apply] [--moved] [--repo <folder>] [--names <file>]the portal's record on its account (0.4.6): shows it, the
 *                                                                     account, the server, and whether it creates or updates;
 *                                                                     --apply signs in (ATPROTO_APP_PASSWORD) and sends it
 *  A build draws only a wall in one of the six looks: the Hub's own skins are drawn by the Hub. A page that draws notes is
 *  built only with a names list (`--names`), which the build checks every title and every page against (names.ts). It
 *  prints counts and file names only, never a person nor what the names list holds. */
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { readPortalText } from './config.ts'
import { drawsReadGroups, OWN_THEME, parseWallConfig, type WallConfig } from './shape.ts'
import { APP_PASSWORD, keepPublication, keptFields, readPublication, RecordFailure, RefusedBeforeWrite, sameAsOurs, sameRecord, signIn, signOut, tidNow, updated, withPublication, writePublication, type Server } from './record.ts'
import { LOOK_THEMES, isLook } from './model.ts'
import { newPortal, starterTextsOf } from './new.ts'
import { starterWordsLeft, starterWordsLine } from './starter.ts'
import { buildInMemory } from './memory.ts'
import { DISK } from './disk.ts'
import { writeThroughGate } from './gateWrite.ts'
import { GateRefusal, notTextLine } from './gate.ts'
import { listFiles, wellKnownElsewhereOf, wellKnownOf } from './site.ts'
import { finderOf, namesCheckedLine, pageCheckOf, readNames, titleRuleOf, type PeopleFile } from './names.ts'
import { accountReader, DID_DOC_MAX_BYTES, didDocUrl, type ReaderDeps } from './reader.ts'
import { openIndex } from './sources/index.ts'
import { readLeaveOff } from './leaveOff.ts'
import { CONTAINMENT, parseTileArgs, writeTile } from './tile/command.ts'
import { KEPT_URI, keptAddress, PUBLICATION, publicationOf, wellKnownPlace } from './discover.ts'
import { profileKindOf } from './sources/account.ts'
import { statesAmount } from './shown.ts'
import { wordsOf } from './words.ts'

export const USAGE = `usage: portals new <name> --starter <group|project|network|collection|library> [--account <did>] [--repo <folder>]
       portals build <name> --out <empty folder> [--names <file>] [--preview] [--repo <folder>] [--index <folder>] [--leave-off <file>] [--under-path]
       portals tile <build folder> --out <empty folder> --name <name> [--description <text>]
       portals publish <name> --dry-run [--repo <folder>] [--names <file>]
       portals record <name> [--apply] [--moved] [--repo <folder>] [--names <file>]`

/** What the command writes to: its two streams, the folder it was run in, and, for tests, how the reader connects. */
/** `env`: where `portals record --apply` reads its app password (0.4.6); the command hands it process.env. */
export interface Io { out: (line: string) => void; err: (line: string) => void; cwd: string; reader?: ReaderDeps; fetch?: typeof fetch; now?: () => string; env?: Record<string, string | undefined> }

/** The package's assets/, which the build is handed by path. */
const ASSETS = fileURLToPath(new URL('../assets/', import.meta.url))
/** The build line for side by side (0.4.0, GATE.md 3c): how many items were left out for being drawn beside another; a
 *  count, never a name; nothing when none. */
export const apartLine = (n: number): string | undefined => n === 0 ? undefined
  : n === 1 ? '1 item left out for being drawn beside another: the two together would name somebody on the names list'
  : `${n} items left out for being drawn beside another: each pair together would name somebody on the names list`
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
  const f = flags(rest, { out: 'value', names: 'value', preview: 'switch', repo: 'value', index: 'value', 'leave-off': 'value', 'under-path': 'switch' })
  if (f.name === undefined) refuse('build needs a portal name: the file portals/<name>.yaml')
  if (f.v.out === undefined) refuse('build needs --out <an empty folder>')
  const repo = resolve(io.cwd, f.v.repo ?? '.'), out = resolve(io.cwd, f.v.out!)
  if (existsSync(out) && readdirSync(out).length > 0) refuse(`the out folder is not empty: ${f.v.out}`)
  const wall = wallOf(repo, f.name!)
  if (!isLook(wall.theme) && wall.theme !== OWN_THEME) refuse(`${wall.file} wears the ${wall.theme} theme, which is the Hub's own: build it in the Hub, or give it one of ${LOOK_THEMES.join(', ')}`)
  if (wall.audience === 'members') refuse(`${wall.file} is a members portal: this command builds the public view only`)
  // the group's own list, when it gives one: every title is checked against it, and every page before it is written
  const people: PeopleFile | undefined = f.v.names !== undefined ? readNames(resolve(io.cwd, f.v.names)) : undefined
  // which file and which kind of place, and how many; never the name (0.3.1, item B). Every file of the build is read so
  // before any is written, and a refused build writes nothing (0.4.0, the gate)
  const check = (text: string, file = 'portal.html'): void => { if (people) pageCheckOf(people)(text, file) }
  const leaveOff = f.v['leave-off'] !== undefined ? readLeaveOff(resolve(io.cwd, f.v['leave-off'])) : undefined
  const indexAt = f.v.index !== undefined ? resolve(io.cwd, f.v.index) : undefined
  const preview = f.on.has('preview'), underPath = f.on.has('under-path')
  // a build for a path under a host (0.4.5, item b) has no domain's root, where the publication's file is kept
  if (underPath && wellKnownOf(wall, preview) !== undefined) refuse(`--under-path: ${wall.file} keeps its publication at ${keptAddress(wall.publish!.url)}, a domain's root, and its file is served from that root's /.well-known/, which a build for a path under a host does not write. Build it without --under-path, or give publish.url the address with the path it will be served at`)
  const { files: set, warnings, shipped, apart } = await buildInMemory({ repo, disk: DISK, wall, preview, ...(underPath ? { underPath } : {}), leaveUnindexed: true, today: (io.now?.() ?? new Date().toISOString()).slice(0, 10), fetch: io.fetch ?? fetch, reader: accountReader(io.reader ?? {}), check, asset: async p => new Uint8Array(readFileSync(join(ASSETS, p))), ...(people ? { names: () => titleRuleOf(people), finder: finderOf(people) } : {}), ...(indexAt !== undefined ? { openIndex: (o: Parameters<typeof openIndex>[1]) => openIndex(indexAt, { ...o, now: Date.parse(io.now?.() ?? new Date().toISOString()) }) } : {}), ...(leaveOff ? { leaveOff } : {}) })
  let read: { notText: number }
  try { read = await writeThroughGate(out, set, { check, shipped, sha256: async b => createHash('sha256').update(b).digest('hex') }) } catch (e) { throw e instanceof GateRefusal ? new Error(e.message) : e }
  for (const w of warnings) io.err(`note: ${w}`)
  const files = listFiles(out)
  io.out(`built ${preview ? 'a preview of ' : ''}${wall.file}: ${files.length} files in ${f.v.out}${preview ? ' (a preview: not to be indexed)' : ''}`)
  if (underPath) io.out('built for a path under a host: no _headers, robots.txt or portal.html; the page is index.html, and the host\'s own headers and robots.txt apply (a tile of it is made with --entry index.html)')
  const beside = apartLine(apart)
  if (beside) io.out(beside)
  const unread = notTextLine(read.notText)
  if (unread) io.out(unread)
  // where the file still holds its starter's words: places only (0.4.1, E)
  // a standing board with no data/development.yaml is left out of the page (wallCore), so its words are not counted
  const undrawn = new Set(wall.boards.flatMap((b, i) => 'development' in b.source && !DISK.hasDevelopment(repo) ? [i] : []))
  const left = wall.starter ? starterWordsLine(wall.file, starterWordsLeft(readPortalText(repo, f.name!).text, starterTextsOf(wall.starter), undrawn)) : undefined
  if (left) io.out(left)
  const elsewhere = wellKnownElsewhereOf(wall, preview)
  if (elsewhere) io.out(wordsOf(wall.lang).wellKnownElsewhere(elsewhere.at, elsewhere.holds))
  // how many names and handles the titles and pages were checked against: a count, never what the list holds
  // what is really looked for: a name of one word is not (nameRules.ts), so the line says how many were and how many were left out
  if (people) io.out(namesCheckedLine(people, 'titles and pages'))
}

/** What `new` asks before it writes, and the build line it prints after (0.1.1, ruled 16 Dec): the line, run as printed in
 *  the same folder, writes a page, or says in one sentence what the folder or the account still lacks. A starter that reads
 *  an org-os instance is not written without one. */
const INSTANCE: Record<string, string> = {
  project: 'a project page reads an org-os instance (its data/development.yaml): give --repo <its folder>',
  group: 'a group page without --account reads an org-os instance: give --repo <its folder>, or --account <the group\'s DID> to draw it from the group\'s own account',
}
/** A word for a POSIX shell: as written where it holds nothing a shell reads, else in single quotes, a quote in it written
 *  '\\'' (0.4.2 item 4: a --repo folder with a space, a quote or a dollar sign is the same folder when the line is run). */
const shellWord = (s: string): string => (/^[A-Za-z0-9_./:@%+=,-]+$/.test(s) ? s : `'${s.replace(/'/g, `'\\''`)}'`)
export function buildLine(name: string, starter: string, o: { account?: string; repo?: string }): { line: string; then: string[] } {
  const parts = ['portals build', name, '--out site', '--names names.txt', ...(o.repo !== undefined ? [`--repo ${shellWord(o.repo)}`] : [])]
  const then: string[] = []
  // a collection's preview leaves out the boards that read the network's index when it has none (Catalunya 13); a network is its index
  if (starter === 'network') parts.push('--index <the index folder>')
  if (starter === 'collection') then.push('Its boards that read the network\'s index are drawn with --index <the index folder>, which a public build needs.')
  if (starter === 'network') parts.push('--leave-off <the leave-off list>')
  // a collection draws other groups' notes from the index as a network does, so it is published under the same ask (p7D, 16 Dec 2026)
  // a group page of an instance reads the network's index too, so it is published under the same ask (p89, ruled 17 Dec 2026)
  if (starter === 'collection' || starter === 'network' || (starter === 'group' && o.account === undefined)) then.push('Before it is published, give leave_off in the file the address of a page where a group can ask not to be shown.')
  if (starter === 'group' && o.account !== undefined) then.push('A public build needs a name on the account: the organisation\'s profile record, which org-os publishes, or else a display name on its ordinary profile; until then, --preview builds the page.')
  if (starter === 'project') then.push('Name the project\'s public repository in the file\'s repository board before you build.')
  // every starter's first build is a preview, marked on its page; the public build is asked for by leaving --preview out (0.3.1, item G)
  parts.push('--preview')
  then.unshift('This builds a preview, marked on its page and never published; the public build is the same line without --preview.')
  return { line: parts.join(' '), then: ['names.txt holds one name or @handle a line that nothing the build writes may show, and stays on this machine; an empty file checks against none.', ...then] }
}

function newCommand(rest: string[], io: Io): void {
  const f = flags(rest, { starter: 'value', account: 'value', repo: 'value' })
  if (f.name === undefined) refuse('new needs a portal name')
  if (f.v.starter === undefined) refuse('new needs --starter <group|project|network|collection|library>')
  const needs = f.v.starter === 'group' && f.v.account !== undefined ? undefined : INSTANCE[f.v.starter!]
  if (needs && f.v.repo === undefined) refuse(needs)
  const repo = resolve(io.cwd, f.v.repo ?? '.')
  const path = newPortal(repo, f.name!, f.v.starter!, f.v.account)
  // the path from where the command ran: with --repo, inside that folder (0.4.2 item 4: the file was said by its path in the folder only)
  io.out(`wrote ${f.v.repo !== undefined ? join(f.v.repo, path) : path}: nothing is committed`)
  io.out('Its words a page shows (the copy, each board\'s heading and lead, its lines and written items) are the starter\'s own, for the group to write over: a build says where they are still.')
  const { line, then } = buildLine(f.name!, f.v.starter!, { ...(f.v.account !== undefined ? { account: f.v.account } : {}), ...(f.v.repo !== undefined ? { repo: f.v.repo } : {}) })
  io.out('build it with:')
  io.out(`  ${line}`)
  for (const t of then) io.out(t)
}

/** A tile of a finished build: its out folder is made when it is not there, as a build's is; one already there must be empty. */
async function tile(rest: string[], io: Io): Promise<void> {
  const t = parseTileArgs(rest, USAGE), out = resolve(io.cwd, t.out)
  for (const l of await writeTile({ ...t, build: resolve(io.cwd, t.build), out, ...(t.names !== undefined ? { names: resolve(io.cwd, t.names) } : {}) }, io.now?.())) io.out(l.replace(out, t.out))
}

async function publish(rest: string[], io: Io): Promise<void> {
  const f = flags(rest, { 'dry-run': 'switch', repo: 'value', names: 'value' })
  if (f.name === undefined) refuse('publish needs a portal name')
  const notYet = 'this version does not publish: a publish writes a record to the group\'s own account, after it signs in. Run with --dry-run to see the record; portals record <name> --apply writes it (0.4.6)'
  // a publish reads the file only to say whose to host a page with an address alone is: a file it cannot read gets the refusal it always got
  let wall: WallConfig
  try { wall = wallOf(resolve(io.cwd, f.v.repo ?? '.'), f.name!) } catch (e) { if (!f.on.has('dry-run')) refuse(notYet); throw e }
  const alone = wall.audience === 'public' && wall.publish !== undefined && wall.publish.target === undefined ? keptAddress(wall.publish.url) : undefined
  if (alone !== undefined && !f.on.has('dry-run')) throw new Error(wordsOf(wall.lang).addressOnlyNotPublished(alone))
  if (!f.on.has('dry-run')) refuse(notYet)
  if (alone !== undefined) io.out(wordsOf(wall.lang).addressOnly(alone))
  if (publicationOf(wall) === null) refuse(wall.audience !== 'public' ? `${wall.file} is a members portal: it is not published` : `${wall.file} names no address to publish at: add publish: { url: https://… }`)
  // which profile names the page's own account, as its build reads it: a page named from an ordinary profile is listed only
  // where the file says listed: true (0.4.3, Q21 x Explore); one named by neither is refused, as its public build is
  const W = wordsOf(wall.lang), own = wall.about?.startsWith('did:') ? wall.about : undefined
  // the display name passes what its build would pass: the amount rule, and the names list where one is given (p7D's lead 2)
  const people: PeopleFile | undefined = f.v.names !== undefined ? readNames(resolve(io.cwd, f.v.names)) : undefined
  const rule = people ? titleRuleOf(people) : undefined
  const kind = own ? await profileKindOf(own, { fetch: io.fetch ?? fetch, reader: accountReader(io.reader ?? {}), words: W, nameOk: t => !statesAmount(t) && (!rule || rule(t)) }) : 'organisation'
  if (kind === 'none') throw new Error(`account ${own}: ${W.noAccountName}`)
  if (kind === 'held') throw new Error(`account ${own}: ${W.ordinaryNameHeld}`)
  if (kind === 'ordinary' && !people) throw new Error(W.ordinaryNeedsNames)
  const record = publicationOf(wall, kind === 'ordinary' ? 'ordinary' : undefined)!
  io.out(`the ${PUBLICATION} record a publish would write to the group's account (nothing is written):`)
  io.out(JSON.stringify(record, null, 2))
  io.out(W.listing(kind === 'ordinary', record.preferences.showInDiscover))
  if (wall.audience === 'public' && wall.publish !== undefined) { const place = wellKnownPlace(wall.publish.url); if (!place.root) io.out(wordsOf(wall.lang).wellKnownElsewhere(place.at, wall.publication)) }
}

/** A handle as an account's name: a domain name, which its own https file ties to a DID. */
const HANDLE = /^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]([a-z0-9-]{0,61}[a-z0-9])?$/

/** The portal's record on its account (0.4.6; p7D's ruling of 23 Dec 2026, (a)-(j)). With no flag it shows what --apply
 *  would do and sends nothing; --apply signs in with the app password from the environment and writes it. The file is
 *  refused on itself first, the record's text through the names list next, the password asked for next: nothing is
 *  contacted before all three pass. Then the account is read (its DID document, its profile) and the kept record, if any. */
async function recordCommand(rest: string[], io: Io): Promise<void> {
  const f = flags(rest, { apply: 'switch', moved: 'switch', repo: 'value', names: 'value' })
  if (f.name === undefined) refuse('record needs a portal name: the file portals/<name>.yaml')
  const apply = f.on.has('apply'), moved = f.on.has('moved'), repo = resolve(io.cwd, f.v.repo ?? '.')
  const { rel, text } = readPortalText(repo, f.name!)
  const wall = parseWallConfig(text, f.name!, rel), W = wordsOf(wall.lang)
  // (b) on the file alone
  if (wall.audience !== 'public') refuse(`${wall.file} is a members portal: it has no record, and nothing of it is published`)
  if (wall.publish === undefined) refuse(`${wall.file} names no address to publish at: add publish: { url: https://… }, the address the record gives`)
  if (drawsReadGroups(wall) && !wall.leaveOff) refuse(`${wall.file} is built as a preview only: it draws groups that did not ask to be on it, and has no leave_off. A preview has no record: give leave_off in the file first`)
  const about = wall.about
  if (about === undefined) refuse(`${wall.file} names no account to write to: give the group's account in about:, by its DID or its handle`)
  if (!about!.startsWith('did:') && !HANDLE.test(about!)) refuse(`${wall.file}: about ${JSON.stringify(about)} is neither a DID nor a handle, so there is no account to write to`)
  // the record's text through the names list, as the well-known file goes through it at a build
  const people: PeopleFile | undefined = f.v.names !== undefined ? readNames(resolve(io.cwd, f.v.names)) : undefined
  if (people) pageCheckOf(people, () => `the ${PUBLICATION} record`)(JSON.stringify(publicationOf(wall)), 'record')
  // (c) the password, from the environment only, before anything is contacted
  const password = io.env?.[APP_PASSWORD]
  if (apply && !password) throw new Error(W.notSignedIn(APP_PASSWORD))

  // the account: its DID (a handle's own https file names it), and its server, from its DID document
  const reader = accountReader(io.reader ?? {}), guard = { fetch: io.fetch ?? fetch, ...(io.reader?.lookup ? { lookup: io.reader.lookup } : {}) }
  let did = about!
  if (!did.startsWith('did:')) {
    const got = reader.bytes ? await reader.bytes(`https://${about}/.well-known/atproto-did`, guard, { maxBytes: 2048 }) : { problem: 'no reader of bytes' }
    const named = 'bytes' in got ? new TextDecoder().decode(got.bytes).trim() : ''
    if (!/^did:(plc:[a-z2-7]{24}|web:[a-z0-9.-]+)$/.test(named)) throw new Error(`${wall.file}: the handle ${about} names no DID at https://${about}/.well-known/atproto-did${'problem' in got ? ` (${got.problem})` : ''}: give the account's DID in about: instead`)
    did = named
  }
  const at = await reader.resolveDid(did, guard)
  if ('problem' in at) throw new Error(`account ${did}: ${at.problem}`)
  // a handle counts only where the DID it names names it back (alsoKnownAs), the protocol's own two-way check (p7C's
  // read, H): refused before any sign-in, so the password never goes to a server a handle's file alone chose
  if (did !== about) {
    const doc = await reader.json(didDocUrl(did)!, guard, { maxBytes: DID_DOC_MAX_BYTES })
    const aka = 'json' in doc && typeof doc.json === 'object' && doc.json !== null && Array.isArray((doc.json as { alsoKnownAs?: unknown }).alsoKnownAs) ? (doc.json as { alsoKnownAs: unknown[] }).alsoKnownAs : []
    if (!aka.some(a => typeof a === 'string' && a.toLowerCase() === `at://${about!.toLowerCase()}`)) throw new Error(`${wall.file}: the handle ${about} names ${did}, but that DID's document does not name ${about} back: give the account's DID in about: instead`)
  }
  // which profile names the page, as its build and the publish dry run read it (0.4.3)
  const rule = people ? titleRuleOf(people) : undefined
  const kind = await profileKindOf(did, { fetch: io.fetch ?? fetch, reader: accountReader(io.reader ?? {}), words: W, nameOk: t => !statesAmount(t) && (!rule || rule(t)) })
  if (kind === 'none') throw new Error(`account ${did}: ${W.noAccountName}`)
  if (kind === 'held') throw new Error(`account ${did}: ${W.ordinaryNameHeld}`)
  if (kind === 'ordinary' && !people) throw new Error(`portals record of a page named from its account's ordinary profile needs --names <file>, as its public build does: the display name is checked against it`)
  const record = publicationOf(wall, kind === 'ordinary' ? 'ordinary' : undefined)!
  // (d) a kept address is this account's, and the record there is read first
  const kept = wall.publication !== undefined ? KEPT_URI.exec(wall.publication) : null
  if (kept && kept[1] !== did) throw new Error(`${wall.file} keeps its record at ${wall.publication}, on ${kept[1]}, another account than ${did}: nothing is written. Take publication: out of the file to write a new record on ${did}`)
  const server: Server = { base: at.pds, fetch: io.fetch ?? fetch }
  const rkey = kept ? wall.publication!.slice(wall.publication!.lastIndexOf('/') + 1) : undefined
  try {
    const current = rkey !== undefined ? await readPublication(server, did, rkey) : null
    // a record at the kept address that is not a publication is not ours to write over (p7D's F1)
    const type = current !== null && typeof current.value === 'object' && current.value !== null ? (current.value as { $type?: unknown }).$type : undefined
    if (current !== null && type !== PUBLICATION) throw new RecordFailure(`the record at ${wall.publication} is ${typeof type === 'string' ? `a ${type}` : 'of no type'}, not a ${PUBLICATION}: nothing is written. Take publication: out of the file to write a new record`)
    // an update keeps every field the engine does not make, and is judged on the engine's own (p7D's F1)
    const plan = rkey === undefined ? 'create' as const : current === null ? 'again' as const : sameAsOurs(current.value, record) ? 'unchanged' as const : 'update' as const
    const sent: Record<string, unknown> = current !== null ? updated(current.value, record) : { ...record }
    const kept = current !== null ? keptFields(current.value) : []
    // the record there may be for another address, such as the group's blog (p7D's F3): the engine cannot know which was
    // meant, so an update that would move it is refused without --moved
    const ours = keptAddress(wall.publish!.url)
    const readUrl = current !== null ? (current.value as { url?: unknown }).url : undefined
    const other = current === null ? ours : (() => { try { return typeof readUrl === 'string' && /^https:\/\//i.test(readUrl.trim()) ? keptAddress(readUrl.trim()) : null } catch { return null } })()
    const elsewhere = other !== ours, otherSaid = other ?? 'an address that is not a web address'
    io.out(`account: ${did}${about !== did ? ` (${about})` : ''}`)
    io.out(`server: ${at.pds}, as the account's DID document names it`)
    io.out(W.recordPlan(plan, wall.publication))
    io.out(`the ${PUBLICATION} record ${apply ? 'for' : 'portals record --apply would write to'} the group's account${apply ? '' : ' (nothing is written)'}:`)
    io.out(JSON.stringify(sent, null, 2))
    io.out(W.listing(kind === 'ordinary', record.preferences.showInDiscover))
    if (kept.length > 0) io.out(`kept as the record holds them, which this engine does not make: ${kept.join(', ')}`)
    if (elsewhere && !apply) io.out(W.recordElsewhere(wall.publication!, otherSaid, ours))
    const place = wellKnownPlace(wall.publish!.url)
    if (!apply) {
      io.out(`nothing is written: portals record ${f.name} --apply signs in with the app password in ${APP_PASSWORD} and writes it`)
      if (!place.root) io.out(W.wellKnownElsewhere(place.at, wall.publication))
      return
    }
    if (plan === 'unchanged') return
    if (elsewhere && !moved) throw new RecordFailure(`${W.recordElsewhere(wall.publication!, otherSaid, ours)}: nothing is written`)
    const key = rkey ?? tidNow(io.now ? Date.parse(io.now()) : undefined)
    const uri = `at://${did}/${PUBLICATION}/${key}`
    // before anything is written: the file is checked to take the address at its end (it is written only after the record
    // is made, below), so that a record is never made that the file could not keep
    const next = plan === 'create' ? withPublication(text, uri) : undefined
    if (next !== undefined) { let back: WallConfig | undefined; try { back = parseWallConfig(next, f.name!, rel) } catch { /* said below */ } if (back?.publication !== uri) throw new Error(`${wall.file} cannot keep the record's address at its end (publication: on a line of its own), so nothing is written: write the file as a block of keys, one a line`) }
    const session = await signIn(server, about!, password!)
    // once signed in, the session is closed after the read-back or a failure (p7D's F2); a failure to close is one line
    let keptInFile = false
    try {
      if (session.did !== did) throw new RefusedBeforeWrite(`signed in as ${session.did}, another account than ${did}, which the file names: nothing was written`)
      const wrote = await writePublication(server, did, key, sent, plan === 'create' ? { create: true } : { create: false, ...(current?.cid ? { swap: current.cid } : {}) })
      if (wrote !== uri) throw new RecordFailure(`the server wrote the record at ${wrote}, not at ${uri}: it is not kept in the file; see what the account holds before running this again`)
      if (next !== undefined) {
        let wroteFile: 'kept' | 'changed'
        try { wroteFile = keepPublication(join(repo, rel), text, next) } catch { throw new RecordFailure(`created the record at ${uri}, but ${rel} could not be written: add publication: "${uri}" to it yourself, so that the next run updates this record`) }
        if (wroteFile === 'changed') throw new RecordFailure(`created the record at ${uri}, but ${rel} changed since it was read, so it is left as it is: add publication: "${uri}" to its end yourself, so that the next run updates this record`)
        keptInFile = true
      }
      // (e) read back, and compared with the whole record sent
      const back = await readPublication(server, did, key)
      if (back === null || !sameRecord(back.value, sent)) throw new RecordFailure(`read back: the server at ${new URL(at.pds).host} does not hold the record as it was sent${back === null ? ' (it answers none at that address)' : ''}, so the write is not proven. Run portals record ${f.name} to see what it holds`)
    } catch (e) {
      // a create that failed after sign-in may still have been made (an answer lost): say the address tried, and what to do
      // if it is there (p7C's W2; 0.4.9). Not a refusal that came before any write, nor once the file keeps the address
      if (plan === 'create' && !keptInFile && !(e instanceof RefusedBeforeWrite) && !(e instanceof Error && e.message.includes(uri))) throw new RecordFailure(`${e instanceof Error ? e.message : String(e)}. The record was being created at ${uri}: look at the account for it before running this again, so that it is not made twice; if it is there, add publication: "${uri}" to ${rel}, so that the next run updates it`)
      throw e
    } finally {
      const notClosed = await signOut(server)
      if (notClosed) io.err(notClosed)
    }
    io.out(W.recordDone(plan, uri, rel))
    if (elsewhere) io.out(W.recordMovedFrom(otherSaid, ours))
    io.out('read back: the server holds the record as it was sent')
    // (g) where the proof file must answer; the group's site is not fetched
    io.out(place.root ? W.recordProof(place.at, uri) : W.wellKnownElsewhere(place.at, uri))
  } catch (e) {
    throw e instanceof RecordFailure ? new Error(e.message) : e
  }
}

/** Runs one command line and answers its exit code: 0 done, 1 refused, 2 not understood. */
export async function run(argv: string[], io: Io): Promise<number> {
  const [verb, ...rest] = argv
  try {
    if (verb === 'build') await build(rest, io)
    else if (verb === 'new') newCommand(rest, io)
    else if (verb === 'tile') await tile(rest, io)
    else if (verb === 'publish') await publish(rest, io)
    else if (verb === 'record') await recordCommand(rest, io)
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
