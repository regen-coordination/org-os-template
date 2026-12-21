/** Close and publish (the no-developer round, L3; lf-work-os spec 2026-11-29-library-no-terminal-design §5): what would go
 *  out, note by note; then one step that closes, commits what closing changed and writes the public files into one folder; a
 *  zip of exactly those; and a look at the address they are served at. It never sends: kms runs in its own process with a
 *  short environment, so without the account's password, and nothing here is given one. What was shown is what is written.
 *
 *  Order: a copy of what kms reads (closing-copy.ts); in it ids for what goes out, written by the canon's own writer (kms's own
 *  would re-print the file and lose its comments), closing, and the public files; then what closing wrote, into the library and one
 *  commit of exactly those paths, and the public files. Before that commit a failure leaves the library as it was. */
import { spawn } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { existsSync, lstatSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseDocument } from 'yaml'
import { actorTrailer, commitIdent, isKnown, type Actor, type KnownActor } from '../actor.ts'
import { classOf } from '../../lib/change-classes.mjs'
import { targetsOfPath } from '../../lib/workspace/targets.mjs'
import { HttpError } from '../errors.ts'
import { changedPaths, commitDataPaths, isIgnored, restageDataPaths } from '../git.ts'
import { hatsActedUnder, readRuleContext } from '../governance/effective.ts'
import { networkFetch } from '../net.ts'
import { instanceSlug } from '../resources/util.ts'
import { zip } from '../../lib/zip.mjs'
import { applyToText, canonRel } from './canon-text.ts'
import { bringBack, closingCopy, savedMeanwhile, takeBack, type Change, type ClosingCopy } from './closing-copy.ts'
import { publishPlan, selectionOf } from './gate.ts'
import { kmsModule, kmsSrc } from './kms.ts'
import { libraryNeeds } from './needs.ts'
import { ONLY_A_PERSON_HERE } from './person.ts'
import { readKnowledge } from './read.ts'
import { editTargets, ruleOf } from './write.ts'

export interface Goes { record: string; title: string; kind: string; mark: string | null; standing: 'new' | 'there' }
export interface PublicationView {
  /** What was shown, in one word: sent back with the button, and refused if it is no longer so. */
  seen: string
  address: { value: string | null; problem: string | null }
  folder: string
  leftOut: boolean
  /** Why nothing can be written here at all, in a sentence; null when it can. */
  refused: string | null
  sends: false
  may: { direct: boolean; sentence: string }
  written: { files: number; at: string } | null
  goes: Goes[]
  leaves: { title: string }[]
  stays: { title: string; kind: string; why: string }[]
}
export type ReadAddress = (url: string) => Promise<{ status: number; text(): Promise<string> }>

const MARKED = 'source-linked-unreviewed'
const MAX_ZIP = 200 * 1024 * 1024
const CLOSE_MS = 120_000
const NOTHING = 'Nothing was written.'
/* eslint-disable @typescript-eslint/no-explicit-any -- kms's own shapes, imported as they are (kms.ts says why). */
const obj = (v: unknown): Record<string, any> => (v !== null && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, any> : {})
const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() !== '' ? v.trim() : null)
const inWords = (sentence: string): string => sentence.replace(/^publish\.base_url /, 'The address ').replace(/: set it in kms\.yaml to .*$/, '.').replace(/^The address is required.*$/, 'These files need the address they will be served at.')

/** The address rule is kms's own, the instance's. */
async function addressProblem(repo: string, value: unknown): Promise<string | null> {
  const { siteAddressProblem } = await kmsModule(repo, 'static/site-address.mjs') as { siteAddressProblem: (v: unknown) => string | null }
  const why = siteAddressProblem(value)
  return why === null ? null : inWords(why)
}

/** Every plain file under a folder, by its place in it; none through a link. */
function filesIn(root: string): string[] {
  const out: string[] = []
  const walk = (rel: string): void => {
    for (const name of readdirSync(join(root, rel)).sort()) {
      const at = rel === '' ? name : `${rel}/${name}`
      const s = lstatSync(join(root, at))
      if (s.isDirectory()) walk(at)
      else if (s.isFile()) out.push(at)
    }
  }
  if (existsSync(root) && lstatSync(root).isDirectory()) walk('')
  return out
}

/** The folder of the public files: one name in the library, as kms has it. */
function folderOf(config: Record<string, any>): string | null {
  const dir = str(obj(config.publish).static_dir) ?? 'public'
  return /^[a-z0-9][a-z0-9_-]*$/i.test(dir) && !['data', 'packages', 'node_modules', 'sources', 'scripts', 'docs', 'pages', 'memory', 'knowledge', 'schemas'].includes(dir) ? dir : null
}

export async function publicationOf(repo: string, actor: Actor, opts: { now?: string } = {}): Promise<PublicationView> {
  const { k, config, all, items, rejected } = await selectionOf(repo, opts.now ?? new Date().toISOString())
  const view = await readKnowledge(repo, opts)
  const rows = view.lanes.flatMap(l => l.rows)
  const rowOf = (type: string, slug: string) => rows.find(r => r.type === type && r.slug === slug)
  const folder = folderOf(config)
  const out = join(repo, folder ?? 'public')
  const value = str(obj(config.publish).base_url)
  const selected = new Set(items.map((i: any) => i.ref))

  const goes = items.map((it: any): Goes & { hash: string } => {
    const o = obj(it.object); const type = String(it.schema); const slug = k.slugFromRef(it.ref)
    const there = typeof o.id === 'string' && existsSync(join(out, 'api', type, `${o.id}.json`))
    return {
      record: `knowledge:${type}/${slug}`, title: str(o.title) ?? slug, kind: k.kindLabel(type), mark: o.public_use === MARKED ? 'Unreviewed' : null, standing: there ? 'there' : 'new',
      hash: createHash('sha256').update(JSON.stringify(k.publicView(o, { schema: type }))).digest('hex'),
    }
  }).sort((a: Goes, b: Goes) => a.title.localeCompare(b.title))
  const ids = new Set(items.map((i: any) => obj(i.object).id).filter((v: unknown) => typeof v === 'string'))
  const leaves = filesIn(join(out, 'api')).filter(f => /^[^/]+\/[^/]+\.json$/.test(f) && !ids.has(f.split('/')[1]!.slice(0, -5))).map(f => {
    try { return { title: str(JSON.parse(readFileSync(join(out, 'api', f), 'utf8')).title) ?? f } } catch { return { title: f } }
  })
  const stays = all.filter((it: any) => !selected.has(it.ref)).map((it: any) => {
    const type = String(it.schema); const slug = k.slugFromRef(it.ref); const row = rowOf(type, slug)
    return { title: str(obj(it.object).title) ?? slug, kind: k.kindLabel(type), why: rejected.find(r => r.slug === slug)?.reason ?? row?.why ?? 'not in the selection', peer: row?.peer ?? null }
  }).filter(s => s.peer === null).map(({ peer: _p, ...s }) => s).sort((a, b) => a.title.localeCompare(b.title))

  const rule = ruleOf(repo, actor, ['workspace'], editTargets('claim-evidence', ['workspace']))
  const files = filesIn(out)
  const refused = (await publishPlan(repo, opts)).refused
    ?? (folder === null ? 'The folder for the public files is not one the Hub writes.' : null)
    ?? (goes.length === 0 && leaves.length === 0 ? 'Nothing may go out yet.' : null)
  return {
    seen: createHash('sha256').update(JSON.stringify([value, folder, goes.map((g: any) => [g.record, g.mark, g.hash]), leaves])).digest('hex'),
    address: { value, problem: await addressProblem(repo, value) },
    folder: folder ?? 'public', leftOut: await isIgnored(repo, `${folder ?? 'public'}/`).catch(() => false),
    refused, sends: false, may: isKnown(actor) && actor.kind !== 'person' ? { direct: false, sentence: ONLY_A_PERSON_HERE } : { direct: rule.direct, sentence: rule.sentence },
    written: files.length > 0 ? { files: files.length, at: statSync(join(out, files[0]!)).mtime.toISOString() } : null,
    goes: goes.map(({ hash: _h, ...g }: Goes & { hash: string }) => g), leaves, stays,
  }
}

/* ── one step ──────────────────────────────────────────────────────────────────────────────────────────────────── */

/** kms's own command, the instance's copy, in its own process. The environment is named, never passed on: the account's
 *  password is not in it, so whatever kms.yaml says nothing can be sent. */
function runKms(repo: string, dir: string, args: string[], extra: Record<string, string> = {}): Promise<{ code: number; out: string }> {
  return new Promise(resolve => {
    const env: Record<string, string> = { ...extra }
    for (const name of ['PATH', 'HOME', 'LANG', 'TMPDIR']) { const v = process.env[name]; if (v !== undefined) env[name] = v }
    const child = spawn(process.execPath, [join(kmsSrc(repo), 'cli.mjs'), ...args, '--dir', dir], { cwd: dir, env, stdio: ['ignore', 'pipe', 'pipe'], shell: false })
    let out = ''
    const hear = (d: Buffer): void => { out = `${out}${d.toString('utf8')}`.slice(-200_000) }
    child.stdout.on('data', hear); child.stderr.on('data', hear)
    const timer = setTimeout(() => child.kill('SIGKILL'), CLOSE_MS)
    const done = (code: number): void => { clearTimeout(timer); resolve({ code, out }) }
    child.on('error', err => { out += err.message; done(1) })
    child.on('close', code => done(code ?? 1))
  })
}

/** ORG_OS_KMS_CANON for a copy of `repo`: the real path of its canon where `repo` is a public plane that re-gates and finds
 *  its canon from where it is; else nothing (a copy that cannot find one is refused by kms itself, and says so). */
async function canonOf(repo: string): Promise<Record<string, string>> {
  const { findCanon, planeRole } = await kmsModule(repo, 'planes/role.mjs') as { findCanon?: (d: string, c: unknown) => string | null; planeRole: (c: unknown) => string | null }
  const { loadKmsConfig } = await kmsModule(repo, 'config.mjs') as { loadKmsConfig: (d: string) => { planes?: { regate?: unknown } } }
  const config = loadKmsConfig(repo)
  if (planeRole(config) !== 'public' || config.planes?.regate === false || typeof findCanon !== 'function') return {}
  const canon = findCanon(repo, config)
  return canon ? { ORG_OS_KMS_CANON: canon } : {}
}

/** Why kms stopped, in its own words: the errors its report names, else its last line. */
function whyOf(out: string): string {
  try {
    const r = JSON.parse(out) as any
    const list = [...(Array.isArray(r.errors) ? r.errors : []), r.error, r.report?.reason, r.report?.static?.error, ...(Array.isArray(r.report?.errors) ? r.report.errors.map((e: any) => `${e.slug}: ${[].concat(e.errors).join(', ')}`) : [])]
    const said = list.filter((v): v is string => typeof v === 'string' && v !== '')
    if (said.length > 0) return said.join(' ')
  } catch { /* not a report */ }
  return out.trim().split('\n').at(-1)?.slice(0, 300) ?? 'it gave no reason'
}

/** What closing may write that git keeps: the library's own data. Where it writes anything else it is refused, in the copy. */
const CLOSES = ['data']

export async function publish(repo: string, seen: unknown, actor: KnownActor, opts: { now?: string } = {}): Promise<{ files: number; commit: string | null; sent: false }> {
  const no = (why: string, status: 403 | 409 | 503 = 409) => new HttpError(status, `${why} ${NOTHING}`)
  if (libraryNeeds(repo).missing.length > 0) throw no('This library is missing something it needs to work on its own. Put it in place first, on the Load page.')
  const ours = (p: string): boolean => p === 'kms.yaml' || CLOSES.concat('src').some(d => p.startsWith(`${d}/`))
  const dirty = await changedPaths(repo)
  if (dirty.some(ours)) throw no('The library holds changes that are not committed. Commit or undo them first.')
  const v = await publicationOf(repo, actor, opts)
  if (!v.may.direct) throw no(v.may.sentence, 403)
  if (v.refused !== null) throw no(v.refused)
  if (v.address.problem !== null) throw no(v.address.problem)
  if (!v.leftOut) throw no(`git would keep the folder ${v.folder} here. Add the line /${v.folder}/ to .gitignore, and commit that, first.`)
  if (existsSync(join(repo, v.folder)) && !lstatSync(join(repo, v.folder)).isDirectory()) throw no(`${v.folder} is not a folder here.`)
  if (seen !== v.seen) throw no('What would go out has changed since it was shown. Look at it again.')

  // The copy sits in the Hub's own folder, where a plane's planes.canon_dir (relative) reaches no canon: its kms runs are told
  // the canon's real path, found here as the screen found it, so they read the same people file (LIB4 lead E). Only these runs.
  const canonEnv = await canonOf(repo)
  let copy: ClosingCopy
  try { copy = closingCopy(repo, v.folder) } catch (err) {
    throw no(`${err instanceof Error ? err.message : String(err)}, so the library is not closed from here.`)
  }
  try {
    // Whatever was saved while the copy was made is not in what was shown.
    if ((await changedPaths(repo)).some(ours) || (await publicationOf(repo, actor, opts)).seen !== seen || !copy.asTaken()) throw no('The library changed while it was read. Look at it again.')
    // Ids for what goes out, written in place. kms finds them there and mints none.
    const { items } = await selectionOf(repo, opts.now ?? new Date().toISOString())
    for (const it of items as any[]) {
      if (typeof obj(it.object).id === 'string' && obj(it.object).id !== '') continue
      const type = String(it.schema); const slug = String(it.ref).split('#').at(-1)!
      const abs = join(copy.dir, canonRel(type))
      writeFileSync(abs, applyToText(readFileSync(abs, 'utf8'), type, slug, { id: randomUUID() }))
    }
    const closed = await runKms(repo, copy.dir, ['lifecycle', 'close'], canonEnv)
    if (closed.code !== 0) throw no(`Closing stopped: ${whyOf(closed.out)}`, 503)
    // What git was told to leave out (a cache) is not committed, and stays in the copy.
    const changes: Change[] = []
    for (const c of copy.changed()) if (!(await isIgnored(repo, c.path))) changes.push(c)
    const strange = changes.filter(c => !CLOSES.some(d => c.path.startsWith(`${d}/`)))
    if (strange.length > 0) throw no(`Closing here also writes ${strange.slice(0, 3).map(c => c.path).join(', ')}, which the Hub does not commit. Close it from a terminal, or say in kms.yaml that this library has no site (render.site: false).`)
    // Made from the same copy, so what is published is what was shown and closed, whatever is saved meanwhile.
    const wrote = await runKms(repo, copy.dir, ['publish'], canonEnv)
    if (wrote.code !== 0) throw no(`The public files could not be made: ${whyOf(wrote.out)}`, 503)
    const made = copy.changed()
    // What publishing writes beside its folder is not the Hub's to commit, nor to leave behind.
    const beside: Change[] = []
    for (const c of made.filter(x => !x.path.startsWith(`${v.folder}/`))) if (!(await isIgnored(repo, c.path))) beside.push(c)
    const files = made.filter(c => c.path.startsWith(`${v.folder}/`))
    if (beside.length > 0) throw no(`Publishing here also writes ${beside.slice(0, 3).map(c => c.path).join(', ')}, which the Hub does not commit. Publish it from a terminal.`)
    // From here to the commit nothing waits: what is in the library is read, and written, in one step.
    const meanwhile = savedMeanwhile(repo, [...changes, ...files])
    if (meanwhile.length > 0) throw no(`${meanwhile.slice(0, 3).join(', ')} was saved while the library was being closed, and is left as it is. Look at it again.`)
    let commit: string | null = null
    if (changes.length > 0) {
      const classes = [...new Set(changes.map(c => String(classOf({ path: c.path }))))]
      const targets = changes.map(c => targetsOfPath(c.path, () => null) ?? [String(classOf({ path: c.path }))])
      const rule = ruleOf(repo, actor, classes, targets)
      if (!rule.direct || rule.rule === null) throw no(rule.sentence, 403)
      const hat = hatsActedUnder(readRuleContext(repo, actor), classes, targets).join(', ')
      bringBack(repo, changes)
      try {
        commit = await commitDataPaths(repo, changes.map(c => c.path), `knowledge: closed, with ${v.goes.length} ${v.goes.length === 1 ? 'note' : 'notes'} that may be shown`,
          { actor: actorTrailer(actor), rule: rule.rule, change: `library-close:${v.seen.slice(0, 12)}`, ...(hat !== '' ? { hat } : {}) }, { ident: commitIdent(actor) })
      } catch (err) {
        const left = takeBack(repo, changes)
        for (const c of changes) if (!left.includes(c.path)) await restageDataPaths(repo, [c.path]).catch(() => {})
        const why = `It could not be committed: ${err instanceof Error ? err.message : String(err)}.`
        if (left.length === 0) throw no(why, 503)
        throw new HttpError(503, `${why} Everything closing wrote was put back but ${left.slice(0, 3).join(', ')}, which was saved meanwhile and is left as it is.`)
      }
    }
    const late = savedMeanwhile(repo, files)
    if (late.length > 0) throw new HttpError(503, `The library is closed and committed, and the public files were not written: ${late.slice(0, 3).join(', ')} changed meanwhile.`)
    try { bringBack(repo, files) } catch (err) {
      throw new HttpError(503, `The library is closed and committed, and the public files were not all written: ${err instanceof Error ? err.message : String(err)}`)
    }
    const out = join(repo, v.folder)
    // A host that treats a folder as a site's source leaves out what begins with a dot unless this is there.
    writeFileSync(join(out, '.nojekyll'), '')
    return { files: filesIn(out).length, commit, sent: false }
  } finally { copy.gone() }
}

/* ── the address, the zip, and the look at the address ─────────────────────────────────────────────────────────── */

/** Sets the address in kms.yaml, in place, in one commit. Where the public files are served is a publication's decision. */
export async function setAddress(repo: string, address: unknown, actor: KnownActor): Promise<{ address: string }> {
  const problem = await addressProblem(repo, address)
  if (problem !== null || typeof address !== 'string' || /\s/.test(address)) throw new HttpError(422, `${problem ?? 'The address cannot hold spaces.'} ${NOTHING}`)
  const rule = ruleOf(repo, actor, ['publication'], [['publication']])
  if (!rule.direct || rule.rule === null) throw new HttpError(403, `${rule.sentence} ${NOTHING}`)
  const abs = join(repo, 'kms.yaml')
  if (!existsSync(abs) || !lstatSync(abs).isFile()) throw new HttpError(409, `kms.yaml is not a plain file in this library, so the address is not written there. ${NOTHING}`)
  const was = readFileSync(abs, 'utf8')
  if ((await changedPaths(repo)).includes('kms.yaml')) throw new HttpError(409, `kms.yaml holds changes that are not committed. Commit or undo them first. ${NOTHING}`)
  const doc = parseDocument(was)
  if (doc.errors.length > 0) throw new HttpError(409, `kms.yaml cannot be read: ${doc.errors[0]!.message}. ${NOTHING}`)
  doc.setIn(['publish', 'base_url'], address)
  const hat = hatsActedUnder(readRuleContext(repo, actor), ['publication'], [['publication']]).join(', ')
  const next = doc.toString({ lineWidth: 0 })
  if (!lstatSync(abs).isFile() || readFileSync(abs, 'utf8') !== was) throw new HttpError(409, `kms.yaml was saved meanwhile. ${NOTHING}`)
  writeFileSync(abs, next)
  try {
    await commitDataPaths(repo, ['kms.yaml'], 'knowledge: the address its public files will be served at',
      { actor: actorTrailer(actor), rule: rule.rule, change: 'library-address', ...(hat !== '' ? { hat } : {}) }, { ident: commitIdent(actor), also: ['kms.yaml'] })
  } catch (err) {
    const why = `It could not be committed: ${err instanceof Error ? err.message : String(err)}.`
    if (!lstatSync(abs).isFile() || readFileSync(abs, 'utf8') !== next) throw new HttpError(503, `${why} kms.yaml was saved meanwhile and is left as it is.`)
    writeFileSync(abs, was)
    await restageDataPaths(repo, ['kms.yaml'], { also: ['kms.yaml'] }).catch(() => {})
    throw new HttpError(503, `${why} ${NOTHING}`)
  }
  return { address }
}

/** One zip of exactly the public files. */
export async function publicZip(repo: string): Promise<{ name: string; data: Buffer }> {
  const { config } = await selectionOf(repo, new Date().toISOString())
  const folder = folderOf(config)
  const files = folder === null ? [] : filesIn(join(repo, folder))
  if (folder === null || files.length === 0) throw new HttpError(404, 'No public files are written yet.')
  if (files.reduce((n, f) => n + statSync(join(repo, folder, f)).size, 0) > MAX_ZIP) throw new HttpError(409, 'The public files are too large for one download. They are in the folder.')
  return { name: `${instanceSlug(repo)}-public.zip`, data: zip(files.map(name => ({ name, data: readFileSync(join(repo, folder, name)) }))) }
}

const SAMPLE = 5
/** Reads the files back from the address and says what is not as written. It asks that address and no other, follows nothing,
 *  and writes nothing. */
export async function checkAddress(repo: string, read: ReadAddress = plainRead): Promise<{ ok: boolean; lines: string[] }> {
  const { config } = await selectionOf(repo, new Date().toISOString())
  const base = str(obj(config.publish).base_url)
  const folder = folderOf(config)
  const problem = await addressProblem(repo, base)
  if (problem !== null || folder === null) return { ok: false, lines: [problem ?? 'The folder for the public files is not one the Hub writes.'] }
  const files = filesIn(join(repo, folder)).filter(f => f.endsWith('.json'))
  if (files.length === 0) return { ok: false, lines: ['No public files are written yet.'] }
  const lists = files.filter(f => f === '.well-known/knowledge.json' || /^api\/[^/]+\.json$/.test(f))
  const ask = [...lists, ...files.filter(f => /^api\/[^/]+\/[^/]+\.json$/.test(f)).slice(0, SAMPLE)]
  const lines: string[] = []
  for (const f of ask) {
    try {
      const r = await read(`${base!.replace(/\/$/, '')}/${f}`)
      if (r.status >= 300 && r.status < 400) lines.push(`${f}: the address sends readers elsewhere, and whoever reads a library follows nothing.`)
      else if (r.status !== 200) lines.push(`${f} is not there (${r.status}).`)
      else if (await r.text() !== readFileSync(join(repo, folder, f), 'utf8')) lines.push(`${f} is not what was written.`)
    } catch (err) {
      lines.push(`The address did not answer: ${err instanceof Error ? err.message : String(err)}`)
      break
    }
  }
  return lines.length > 0 ? { ok: false, lines: [...new Set(lines)] }
    : { ok: true, lines: [`The files at ${base} are the same as the ones written here (${ask.length} of ${filesIn(join(repo, folder)).length} looked at).`] }
}

const plainRead: ReadAddress = async url => {
  const r = await networkFetch(url, { method: 'GET', headers: { accept: 'application/json' }, redirect: 'manual', signal: AbortSignal.timeout(15_000) })
  return { status: r.status, text: async () => (r.text ? r.text() : JSON.stringify(await r.json())) }
}
