/** The group's agent, started by the Hub with limits (the no-developer round, L2; the operator, 29 Nov; lf-work-os spec
 *  2026-11-29-library-no-terminal-design §4b). A person's click starts it, and nothing else: there is no timer here and no
 *  other caller. It is a program a member chose on this machine, kept outside the repository, so a library someone else made
 *  can name none. It runs in a folder of its own with copies of the files it is asked about, and the operating system refuses
 *  it every write elsewhere and every read of the rest of the library and of the person's home. Only plain draft files are
 *  taken back, and a person takes them in. Where the system has no guard the Hub knows, it is not started.
 *
 *  What is not held: it has to reach its own maker over the network, so what the files say goes there. */
import { spawn, type ChildProcess } from 'node:child_process'
import { accessSync, constants, copyFileSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { delimiter, dirname, isAbsolute, join, sep } from 'node:path'
import { HttpError } from '../errors.ts'
import { stateDir } from '../state.ts'
import { askForDrafts, sourcesOf } from './loading.ts'

export type AgentKind = 'claude-code'
export interface AgentSet { kind: AgentKind; program: string }
/** An agent as a page is told of it: by name. Where it is on this machine stays with the Hub (LD-2026-065). */
export interface AgentNamed { kind: AgentKind; name: string }
export interface AgentView {
  set: AgentNamed | null
  /** The guard that would hold it here; null: none the Hub knows, so it is not started. */
  guard: 'macos' | null
  found: AgentNamed[]
  running: { since: string; files: number } | null
  last: { ok: boolean; sentence: string } | null
}
/** `guard`, `keep`, `timeoutMs` and `graceMs` are for tests. */
export interface AgentOptions { guard?: 'macos' | null; keep?: boolean; timeoutMs?: number; graceMs?: number }

/** The kinds the Hub knows how to call: its name, the program's usual name, and the words it is given. They let it read and write files
 *  and nothing else; that is asked of the agent, and what holds it is the guard below. */
const KINDS: Record<AgentKind, { called: string; name: string; args: (request: string) => string[] }> = {
  'claude-code': { called: 'Claude Code', name: 'claude', args: request => ['-p', request, '--tools', 'Read,Write,Glob,Grep', '--allowedTools', 'Read,Write,Glob,Grep', '--strict-mcp-config', '--permission-mode', 'dontAsk'] },
}
const SANDBOX = '/usr/bin/sandbox-exec'
const ORDERS = '.workorders'
const TIMEOUT_MS = 30 * 60_000
const GRACE_MS = 5000
const MAX_DRAFTS = 200
const MAX_DRAFT_BYTES = 256 * 1024
/** The environment it is given, by name: what a program needs to find itself and its sign-in, and none of the Hub's secrets. */
const ENV = ['PATH', 'HOME', 'USER', 'LOGNAME', 'SHELL', 'LANG', 'LC_ALL', 'TERM']

const guardHere = (): 'macos' | null => (process.platform === 'darwin' && existsSync(SANDBOX) ? 'macos' : null)
const inside = (path: string, dir: string): boolean => path === dir || path.startsWith(dir + sep)
const agentFile = (repo: string): string => join(stateDir(repo), 'agent.json')

/** Why a program can't be the group's agent, or null. Asked when it is set up, and again each time it is started. */
function programProblem(repo: string, given: { kind?: unknown; program?: unknown }): string | null {
  if (typeof given.kind !== 'string' || !Object.hasOwn(KINDS, given.kind)) return 'The Hub does not know how to call that kind of agent.'
  const p = given.program
  if (typeof p !== 'string' || !isAbsolute(p)) return 'Say the program’s whole place on this machine, from the root.'
  let real: string
  try { real = realpathSync(p); if (!statSync(real).isFile()) throw new Error(); accessSync(real, constants.X_OK) } catch { return 'That is not a program that can be run here.' }
  const here = realpathSync(repo)
  if (inside(real, here) || inside(p, repo)) return 'That program is inside this library. What a library holds is never run.'
  return null
}

function readSet(repo: string): AgentSet | null {
  try {
    const v = JSON.parse(readFileSync(agentFile(repo), 'utf8')) as AgentSet
    return typeof v.program === 'string' && Object.hasOwn(KINDS, v.kind) ? { kind: v.kind, program: v.program } : null
  } catch { return null }
}

/** Sets the group's agent on this machine, or takes it away. Nothing is run. */
export function setAgent(repo: string, given: AgentSet | null): void {
  if (given === null) { rmSync(agentFile(repo), { force: true }); return }
  const problem = programProblem(repo, given)
  if (problem !== null) throw new HttpError(422, `${problem} Nothing was set up.`)
  mkdirSync(stateDir(repo), { recursive: true })
  const at = agentFile(repo)
  writeFileSync(`${at}.tmp`, JSON.stringify({ kind: given.kind, program: given.program }))
  renameSync(`${at}.tmp`, at)
}

const namedAs = (s: AgentSet): AgentNamed => ({ kind: s.kind, name: KINDS[s.kind].called })

/** Sets the agent of a kind that is found on this machine, or takes it away (`null`). A page names the kind and nothing else:
 *  a place it sends is never taken. */
export function chooseAgent(repo: string, kind: unknown): void {
  if (kind === null) { setAgent(repo, null); return }
  if (typeof kind !== 'string' || !Object.hasOwn(KINDS, kind)) throw new HttpError(422, 'The Hub does not know how to call that kind of agent. Nothing was set up.')
  const found = foundHere(repo).find(f => f.kind === kind)
  if (!found) throw new HttpError(422, `${KINDS[kind as AgentKind].called} was not found on this machine. Nothing was set up.`)
  setAgent(repo, found)
}

/** The agents on this machine's path, by their place. Looked at, not run. */
function foundHere(repo: string): AgentSet[] {
  const out: AgentSet[] = []
  for (const [kind, k] of Object.entries(KINDS) as [AgentKind, { name: string }][]) {
    for (const dir of (process.env.PATH ?? '').split(delimiter)) {
      const program = join(dir, k.name)
      if (dir !== '' && programProblem(repo, { kind, program }) === null) { out.push({ kind, program }); break }
    }
  }
  return out
}

/* ── the run ───────────────────────────────────────────────────────────────────────────────────────────────────── */

interface Live { child: ChildProcess; since: string; files: number; stopped: 'person' | 'time' | null; ended: Promise<void>; graceMs: number }
const live = new Map<string, Live>()
const starting = new Set<string>()
const last = new Map<string, { ok: boolean; sentence: string }>()

const signal = (child: ChildProcess, sig: NodeJS.Signals): void => {
  try { if (child.pid) process.kill(-child.pid, sig) } catch { /* already gone */ }
}
let backstop = false
/** It ends with the Hub, however the Hub ends while it can still say so. */
function armBackstop(): void {
  if (backstop) return
  backstop = true
  process.on('exit', () => { for (const l of live.values()) signal(l.child, 'SIGKILL') })
}

const str = (path: string): string => `"${path.replace(/(["\\])/g, '\\$1')}"`
const subpath = (path: string): string => `(subpath ${str(path)})`

/** The rules the operating system holds it to. Last match wins: everything is refused, then its own folder is let. */
function rules(repo: string, run: string, program: string): string {
  const home = (() => { try { return realpathSync(homedir()) } catch { return homedir() } })()
  const real = realpathSync(program)
  return [
    '(version 1)', '(allow default)',
    '(deny file-write*)',
    `(allow file-write* ${subpath(run)} (literal "/dev/null") (literal "/dev/tty") (regex #"^/dev/fd/"))`,
    // The rest of the library and of the home, by what they hold. A name can still be looked up, as a program must to find itself.
    `(deny file-read-data ${subpath(home)} ${subpath(realpathSync(repo))})`,
    `(allow file-read-data ${subpath(run)} ${subpath(dirname(real))} ${subpath(dirname(program))})`,
    `(allow file-read-data (literal ${str(home)}) (literal ${str(join(home, '.claude.json'))}) ${subpath(join(home, '.claude'))} ${subpath(join(home, 'Library', 'Keychains'))})`,
    '(deny signal (target others))',
    // What could have something outside do it: another application, the system's own jobs, a local service.
    '(deny appleevent-send)', '(deny lsopen)', '(deny job-creation)',
    '(deny network-outbound (remote unix-socket))', '(allow network-outbound (literal "/private/var/run/mDNSResponder"))',
    `(deny process-exec ${['/usr/bin/osascript', '/usr/bin/open', '/bin/launchctl', '/usr/bin/at', '/usr/bin/crontab', '/usr/bin/ssh', '/usr/bin/sudo'].map(p => `(literal ${str(p)})`).join(' ')})`,
  ].join('\n')
}

const plainFile = (path: string): boolean => { try { return lstatSync(path).isFile() } catch { return false } }
const plainDir = (path: string): boolean => { try { return lstatSync(path).isDirectory() } catch { return false } }

/** Takes the drafts out of the run's folder: plain files ending .yaml, in the place asked for, of a size and a number. */
function collect(repo: string, run: string, orders: string[]): { drafts: number; left: number } {
  let drafts = 0, left = 0
  for (const id of orders) {
    const from = [ORDERS, id, 'candidates'].reduce<string | null>((at, part) => (at !== null && plainDir(join(at, part)) ? join(at, part) : null), run)
    if (from === null) continue
    const to = join(repo, ORDERS, id, 'candidates')
    let here = 0
    for (const name of readdirSync(from).sort()) {
      const file = join(from, name)
      if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,120}\.yaml$/.test(name) || !plainFile(file) || lstatSync(file).size > MAX_DRAFT_BYTES || drafts >= MAX_DRAFTS) { left += 1; continue }
      if (here === 0) { rmSync(to, { recursive: true, force: true }); mkdirSync(to, { recursive: true }) }
      copyFileSync(file, join(to, name), constants.COPYFILE_EXCL)
      here += 1; drafts += 1
    }
    if (here > 0) writeFileSync(join(repo, ORDERS, id, 'done'), '')
  }
  return { drafts, left }
}

/** Starts it on everything that waits. Resolves once it runs; `agentOf` says how it goes and how it ended. */
export async function startAgent(repo: string, o: AgentOptions = {}): Promise<void> {
  const guard = o.guard === undefined ? guardHere() : o.guard
  const set = readSet(repo)
  if (set === null) throw new HttpError(409, 'No agent is set up here. Copy the request and give it to yours.')
  const problem = programProblem(repo, set)
  if (problem !== null) throw new HttpError(409, `${problem} Nothing was started.`)
  if (guard === null) throw new HttpError(409, 'An agent cannot be kept to its folder on this machine, so the Hub does not start one. Copy the request and give it to yours.')
  if (live.has(repo) || starting.has(repo)) throw new HttpError(409, 'Your agent is already running here.')
  starting.add(repo)
  try {
    const { request, orders } = await askForDrafts(repo)
    const sources = await sourcesOf(repo, orders)
    armBackstop()
    const home = join(realpathSync(repo), ORDERS)
    for (const old of readdirSync(home).filter(f => f.startsWith('run-'))) rmSync(join(home, old), { recursive: true, force: true })
    const run = join(home, `run-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`)
    mkdirSync(join(run, 'sources'), { recursive: true }); mkdirSync(join(run, 'tmp'))
    for (const rel of sources) copyFileSync(join(repo, rel), join(run, rel), constants.COPYFILE_EXCL)
    for (const id of orders) mkdirSync(join(run, ORDERS, id, 'candidates'), { recursive: true })
    writeFileSync(join(run, ORDERS, 'REQUEST.md'), request)

    const env: Record<string, string> = { TMPDIR: join(run, 'tmp') }
    for (const name of ENV) { const v = process.env[name]; if (v !== undefined) env[name] = v }
    const child = spawn(SANDBOX, ['-p', rules(repo, run, set.program), set.program, ...KINDS[set.kind].args(request)], { cwd: run, env, shell: false, detached: true, stdio: ['ignore', 'pipe', 'pipe'] })
    let said = ''
    const hear = (d: Buffer): void => { said = `${said}${d.toString('utf8')}`.slice(-4000) }
    child.stdout!.on('data', hear); child.stderr!.on('data', hear)
    const graceMs = o.graceMs ?? GRACE_MS
    const l: Live = { child, since: new Date().toISOString(), files: sources.length, stopped: null, graceMs, ended: Promise.resolve() }
    const timer = setTimeout(() => { l.stopped ??= 'time'; end(l) }, o.timeoutMs ?? TIMEOUT_MS)
    timer.unref?.()
    l.ended = new Promise<void>(resolve => {
      let closed = false
      const finish = (code: number | null, failure: string | null): void => {
        if (closed) return
        closed = true
        clearTimeout(timer)
        signal(child, 'SIGKILL') // whatever it started and left behind
        let end: { ok: boolean; sentence: string }
        // Its place on this machine is not said, as the system says it when a program can't be started.
        const heard = said.trim().replaceAll(set.program, KINDS[set.kind].called)
        const tail = heard === '' ? '' : ` It said: ${heard.slice(-1200)}`
        try {
          if (l.stopped === 'person') end = { ok: false, sentence: 'Stopped. Nothing of it was kept.' }
          else if (l.stopped === 'time') end = { ok: false, sentence: 'It took too long and was stopped. Nothing of it was kept.' }
          else if (failure !== null) end = { ok: false, sentence: `It could not be started: ${failure}.` }
          else if (code !== 0) end = { ok: false, sentence: `It ended with ${code ?? 'no answer'}, and nothing of it was kept.${tail}` }
          else {
            const { drafts, left } = collect(repo, run, orders)
            const over = left > 0 ? ` ${left} other ${left === 1 ? 'thing it left was' : 'things it left were'} not a draft, or too large or too many, and stayed behind.` : ''
            end = drafts === 0 ? { ok: false, sentence: `It ended and gave no drafts.${over}${tail}` }
              : { ok: true, sentence: `${drafts} ${drafts === 1 ? 'draft is' : 'drafts are'} ready. Take ${drafts === 1 ? 'it' : 'them'} in when you have looked.${over}` }
          }
        } catch (err) { end = { ok: false, sentence: `Its drafts could not be read: ${err instanceof Error ? err.message : String(err)}.` } }
        if (o.keep !== true) rmSync(run, { recursive: true, force: true })
        last.set(repo, end)
        live.delete(repo)
        resolve()
      }
      child.on('error', err => finish(null, err.message))
      // 'exit', not 'close': something it started may hold the pipes open long after.
      child.on('exit', code => { setTimeout(() => finish(code, null), 20) })
    })
    live.set(repo, l)
  } finally { starting.delete(repo) }
}

function end(l: Live): void {
  signal(l.child, 'SIGTERM')
  const kill = setTimeout(() => signal(l.child, 'SIGKILL'), l.graceMs)
  kill.unref?.()
  void l.ended.then(() => clearTimeout(kill))
}

/** Ends it and what it started. Nothing of it is kept. */
export async function stopAgent(repo: string): Promise<void> {
  const l = live.get(repo)
  if (!l) return
  l.stopped ??= 'person'
  end(l)
  await l.ended
}

export async function agentOf(repo: string, o: AgentOptions = {}): Promise<AgentView> {
  const l = live.get(repo)
  const set = readSet(repo)
  return {
    set: set ? namedAs(set) : null, guard: o.guard === undefined ? guardHere() : o.guard, found: foundHere(repo).map(namedAs),
    running: l ? { since: l.since, files: l.files } : null, last: last.get(repo) ?? null,
  }
}
