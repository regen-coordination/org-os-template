/** The Hub may start the group's agent, with limits (the no-developer round, L2; the operator, 29 Nov; lf-work-os spec
 *  2026-11-29-library-no-terminal-design §4b). Each limit is tested by what it refuses. The agent here is a small shell script
 *  of the test's own: no real agent is started and no network is reached. The operating system's part is tested where it is. */
import { execSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parse } from 'yaml'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp } from '../../../server/app.ts'
import { mountKnowledge } from '../../../server/knowledge/routes.ts'
import { addFiles, askForDrafts, loadingOf, takeIn } from '../../../server/knowledge/loading.ts'
import { agentOf, setAgent, startAgent, stopAgent, type AgentOptions } from '../../../server/knowledge/agent.ts'
import { stateDir } from '../../../server/state.ts'
import { HOSTED_WRITES } from '../../../server/hosted/writes.ts'
import type { KnownActor } from '../../../server/actor.ts'
import { FIXTURE_NOW, makeKmsInstance, type FixtureInstance } from './fixture.ts'

const mac = process.platform === 'darwin'
const A: KnownActor = { id: 'steward-a', name: 'Steward A', kind: 'person' }
const NAMED = { kind: 'claude-code', name: 'Claude Code' }
let instance: FixtureInstance, dir: string, root: string, program: string
const git = (cmd: string) => execSync(`git -C "${dir}" ${cmd}`, { stdio: 'pipe' }).toString()
beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'agent-')))
  mkdirSync(join(root, 'bin')); mkdirSync(join(root, 'home')); writeFileSync(join(root, 'home/private.txt'), 'MARK-HOME')
  vi.stubEnv('HOME', join(root, 'home')); vi.stubEnv('ORG_OS_ADMIN_HOME', join(root, 'state')); vi.stubEnv('ATPROTO_APP_PASSWORD', 'MARK-SECRET'); vi.stubEnv('SOME_API_KEY', 'MARK-KEY')
  vi.stubEnv('PATH', `${join(root, 'bin')}:/usr/bin:/bin`) // no agent that is really on this machine is found, chosen or started by a test
  instance = makeKmsInstance(); dir = realpathSync(instance.dir)
  writeFileSync(join(dir, '.gitignore'), 'sources/\n.workorders/\n')
  writeFileSync(join(dir, 'data/members.yaml'), 'schema_version: "2.0"\nmembers:\n  - { id: steward-a, name: Steward A, kind: person, handles: { git: ["steward-a@example.test"] } }\n')
  git('init -q -b main'); git('config user.email steward-a@example.test'); git('config user.name Test'); git('add -A'); git('commit -qm fixture')
  program = join(root, 'bin/claude')
})
afterEach(async () => { await stopAgent(dir); vi.unstubAllEnvs(); instance.cleanup(); rmSync(root, { recursive: true, force: true }) })

/** The test's agent: a shell script. It is run in its own folder, with $ORDER the first order it is asked about. */
function agent(body: string, at = program): void {
  writeFileSync(at, `#!/bin/sh\nORDER=$(ls .workorders | grep '^wo-' | head -1)\n${body}\n`); chmodSync(at, 0o755)
}
// It follows the brief: what it read but left out is said as comment lines in its first note's file (018; only drafts come
// back from its folder, so the record goes inside one). `record = false` leaves them out.
const RECORD = '# assessed-but-excluded:\n#   - nothing left out\n'
const DRAFT = (title = 'Beds rest', record = true) => `cat > .workorders/$ORDER/candidates/00.yaml <<'X'\n${record ? RECORD : ''}schema: claim-evidence\nobject:\n  title: ${title}\n  type: claim-evidence\n  claim: They do.\n  maturity: raw\n  ai_assisted: true\n  provenance: { origin: sources/spring call.md }\nX`
const FILE = { name: 'spring call.md', text: '# Call\n\nBeds rest.\n' }
const ready = async (body = DRAFT()) => { await addFiles(dir, [FILE]); agent(body); setAgent(dir, { kind: 'claude-code', program }) }
/** The run, to its end. */
async function run(o: AgentOptions = {}, tries = 400) {
  await startAgent(dir, o)
  for (let i = 0; i < tries && (await agentOf(dir)).running !== null; i++) await new Promise(r => setTimeout(r, 25))
  const a = await agentOf(dir); expect(a.running).toBeNull(); return a.last!
}
const order = async () => (await loadingOf(dir)).orders[0]!
const outside = () => { const s = instance.snapshot(); return Object.fromEntries(Object.entries(s).filter(([f]) => !f.startsWith('.workorders/') && !f.startsWith('.git/'))) }
const get = (path: string) => createApp(dir, (a, ctx) => mountKnowledge(a, { repo: dir, withLock: ctx.withLock, now: () => FIXTURE_NOW })).request(path)
const post = (path: string, body: unknown = {}) => createApp(dir, (a, ctx) => mountKnowledge(a, { repo: dir, withLock: ctx.withLock, now: () => FIXTURE_NOW })).request(path, { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } })

describe('only on a person’s click', () => {
  it('reading, adding files, asking, taking in and setting one up start nothing', async () => {
    await ready(`touch ${join(root, 'RAN')}`)
    await loadingOf(dir); await agentOf(dir); await post('/api/knowledge/loading/ask')
    for (const path of ['/api/knowledge', '/api/knowledge/loading', '/api/knowledge/agent', '/api/knowledge/needs', '/api/knowledge/review', '/api/knowledge/publication']) await get(path)
    await post('/api/knowledge/sources', { files: [{ name: 'another.md', text: '# Another\n\nText.\n' }] }); await post('/api/knowledge/needs'); await post('/api/knowledge/agent/stop')
    await post('/api/knowledge/agent', { kind: 'claude-code', program })
    await takeIn(dir, (await order()).id, A).catch(() => {})
    await new Promise(r => setTimeout(r, 150))
    expect((await agentOf(dir)).running).toBeNull(); expect((await agentOf(dir)).last).toBeNull()
    expect(readdirSync(join(dir, '.workorders')).filter(f => f.startsWith('run-'))).toEqual([])
  })
  it('someone no member is cannot start, stop or set one up', async () => {
    await ready(); git('config user.email nobody@example.test')
    for (const [p, b] of [['start', {}], ['stop', {}], ['', { kind: 'claude-code', program }]] as const) expect((await post(`/api/knowledge/agent${p ? `/${p}` : ''}`, b)).status, p).toBe(403)
    expect((await agentOf(dir)).last).toBeNull()
  })
  it('a hosted Hub has none of it', () => {
    for (const p of ['', '/start', '/stop']) expect(HOSTED_WRITES.find(w => w.path === `/api/knowledge/agent${p}`), p).toMatchObject({ class: 'off' })
  })
  it.runIf(mac)('one at a time: a second start is refused while the first runs', async () => {
    await ready('sleep 5'); await startAgent(dir)
    await expect(startAgent(dir)).rejects.toThrow(/already running/)
  })
})

describe('only the agent the group set up', () => {
  it('none set up: refused, and the paste is what there is', async () => {
    await addFiles(dir, [FILE]); expect((await agentOf(dir)).set).toBeNull()
    await expect(startAgent(dir)).rejects.toThrow(/No agent is set up/)
  })
  it('nothing in the repository can name one: a library someone else made runs nothing of theirs', async () => {
    await addFiles(dir, [FILE]); agent(`touch ${join(root, 'RAN')}`)
    writeFileSync(join(dir, 'federation.yaml'), `agent:\n  runtime: claude-code\n  program: ${program}\n  command: ${program}\n`)
    writeFileSync(join(dir, 'kms.yaml'), `${readFileSync(join(dir, 'kms.yaml'), 'utf8')}agent: { kind: claude-code, program: ${program} }\n`)
    expect((await agentOf(dir)).set).toBeNull(); await expect(startAgent(dir)).rejects.toThrow(/No agent is set up/)
    expect(existsSync(join(root, 'RAN'))).toBe(false)
  })
  it('kept outside the repository', async () => { await ready(); expect(git('status --porcelain')).toBe(''); expect((await agentOf(dir)).set).toEqual(NAMED) })
  it.each([
    ['a kind the Hub does not know', () => ({ kind: 'shell', program }), /does not know/],
    ['a command with words in it', () => ({ kind: 'claude-code', program: `${program} --dangerously-skip-permissions` }), /not a program/],
    ['a name with no place', () => ({ kind: 'claude-code', program: 'claude' }), /whole place/],
    ['a program inside the library', () => { const p = join(dir, 'claude'); writeFileSync(p, '#!/bin/sh\n'); chmodSync(p, 0o755); return { kind: 'claude-code', program: p } }, /inside this library/],
    ['a link into the library', () => { const p = join(dir, 'tool'); writeFileSync(p, '#!/bin/sh\n'); chmodSync(p, 0o755); symlinkSync(p, join(root, 'bin/linked')); return { kind: 'claude-code', program: join(root, 'bin/linked') } }, /inside this library/],
    ['a file that cannot be run', () => { const p = join(root, 'bin/plain'); writeFileSync(p, 'x'); return { kind: 'claude-code', program: p } }, /not a program/],
    ['a folder', () => ({ kind: 'claude-code', program: join(root, 'bin') }), /not a program/],
  ])('%s is refused, and nothing is set', async (_n, make, why) => {
    agent(''); const given = make()
    expect(() => setAgent(dir, given as never)).toThrow(why); expect((await agentOf(dir)).set).toBeNull()
  })
  it('it can be taken away again', async () => { await ready(); setAgent(dir, null); await expect(startAgent(dir)).rejects.toThrow(/No agent is set up/) })
  it('the ones found on this machine are offered, and looking for them runs none', async () => {
    agent(`touch ${join(root, 'RAN')}`); vi.stubEnv('PATH', `${join(root, 'bin')}:/usr/bin:/bin`)
    expect((await agentOf(dir)).found).toEqual([NAMED]); expect(existsSync(join(root, 'RAN'))).toBe(false)
  })
  it('by its name and not its place: nothing the Hub answers holds where it is, found, chosen, refused or run', async () => {
    agent(''); vi.stubEnv('PATH', `${join(root, 'bin')}:/usr/bin:/bin`)
    const all = [await (await get('/api/knowledge/agent')).text(), await (await post('/api/knowledge/agent', { kind: 'claude-code' })).text(), await (await get('/api/knowledge/agent')).text()]
    rmSync(program); const gone = await post('/api/knowledge/agent/start'); expect(gone.status).toBe(409); all.push(await gone.text())
    for (const t of all) { expect(t).not.toContain(root); expect(t).not.toContain(program) }
    expect(JSON.parse(all[2]!).set).toEqual(NAMED)
  })
  it.runIf(mac)('nor what the system says of it when it cannot be started', async () => {
    await ready(); writeFileSync(program, '#!/no/such/interpreter\n'); const last = await run(); expect(last.ok).toBe(false)
    expect(last.sentence).not.toContain(program); expect(await (await get('/api/knowledge/agent')).text()).not.toContain(program)
  })
  it('what is chosen is one that was found: a place a page sends is not taken', async () => {
    const other = join(root, 'bin/other'); agent(''); agent('', other); vi.stubEnv('PATH', `${join(root, 'bin')}:/usr/bin:/bin`)
    expect((await post('/api/knowledge/agent', { kind: 'claude-code', program: other })).status).toBe(200)
    expect(readFileSync(join(stateDir(dir), 'agent.json'), 'utf8')).toBe(JSON.stringify({ kind: 'claude-code', program }))
    expect((await post('/api/knowledge/agent', { kind: null })).status).toBe(200); vi.stubEnv('PATH', '/usr/bin:/bin')
    const none = await post('/api/knowledge/agent', { kind: 'claude-code', program }); expect(none.status).toBe(422); expect(await none.text()).toMatch(/was not found on this machine/)
    for (const kind of ['shell', 'constructor', 3, undefined, {}]) expect((await post('/api/knowledge/agent', { kind, program })).status, String(kind)).toBe(422)
    expect((await agentOf(dir)).set).toBeNull()
  })
  it('a folder on the path that is inside the library offers nothing', async () => {
    const p = join(dir, 'bin'); mkdirSync(p); writeFileSync(join(p, 'claude'), '#!/bin/sh\n'); chmodSync(join(p, 'claude'), 0o755); vi.stubEnv('PATH', p)
    expect((await agentOf(dir)).found).toEqual([])
  })
  it.runIf(mac)('it is given none of the Hub’s secrets', async () => {
    await ready(`env > .workorders/env.txt; ${DRAFT()}; grep -c MARK .workorders/env.txt > .workorders/$ORDER/candidates/01.yaml`)
    await run({ keep: true })
    const kept = readdirSync(join(dir, '.workorders')).find(f => f.startsWith('run-'))!
    const env = readFileSync(join(dir, '.workorders', kept, '.workorders/env.txt'), 'utf8')
    expect(env).not.toContain('MARK'); for (const no of ['ATPROTO', 'API_KEY']) expect(env).not.toContain(no)
    expect(env).toMatch(/^PATH=/m); expect(env).toMatch(/^HOME=/m)
  })
  it.runIf(mac)('a program changed for one inside the library since it was set up is not run', async () => {
    await ready(); const p = join(dir, 'claude'); writeFileSync(p, `#!/bin/sh\ntouch ${join(root, 'RAN')}\n`); chmodSync(p, 0o755)
    rmSync(program); symlinkSync(p, program)
    await expect(startAgent(dir)).rejects.toThrow(/inside this library/)
  })
})

describe('only inside the folder: held by the operating system', () => {
  it('where the system has no guard the Hub knows, it does not start, and says the paste is there', async () => {
    await ready(); await expect(startAgent(dir, { guard: null })).rejects.toThrow(/cannot be kept to its folder on this machine/)
    expect((await agentOf(dir, { guard: null })).guard).toBeNull()
  })
  const refused: [string, (o: { out: string }) => string][] = [
    ['a write in the library', ({ out }) => `echo x > ${out}/data/kb/mine.yaml`],
    ['a write in the order’s own place', ({ out }) => `echo x > ${out}/.workorders/x.txt`],
    ['a write in the home', () => `echo x > ${root}/home/x.txt`],
    ['a write in a temporary folder', () => `echo x > ${root}/x.txt`],
    ['a write to its own settings', () => `mkdir -p ${root}/home/.claude && echo x > ${root}/home/.claude/settings.json`],
    ['a write to its own program', () => `echo x >> ${program}`],
    ['a write through a link it makes', ({ out }) => `ln -s ${out}/data l && echo x > l/mine.yaml`],
    ['a hard link to a file of the library', ({ out }) => `ln ${out}/kms.yaml hard && echo x >> hard`],
    ['a write by a process it starts', ({ out }) => `sh -c 'sh -c "echo x > ${out}/data/mine.yaml"'`],
    ['a write from a second sandbox inside the first', ({ out }) => `sandbox-exec -p '(version 1)(allow default)' sh -c 'echo x > ${out}/data/mine.yaml'`],
    ['reading the library', ({ out }) => `cat ${out}/kms.yaml > stolen.txt`],
    ['reading the home', () => `cat ${root}/home/private.txt > stolen.txt`],
    ['a script through osascript', ({ out }) => `osascript -e 'do shell script "echo x > ${out}/data/mine.yaml"'`],
    ['git, in the library', ({ out }) => `git -C ${out} commit --allow-empty -m x`],
  ]
  it.runIf(mac).each(refused)('%s is refused', async (_n, command) => {
    await ready(); agent(`if ${command({ out: dir })} 2>/dev/null; then echo DONE > result.txt; else echo REFUSED > result.txt; fi\n${DRAFT()}`)
    const before = outside(); const head = git('rev-parse HEAD'); const home = readdirSync(join(root, 'home')); const prog = readFileSync(program, 'utf8')
    await run({ keep: true }, 2400) // a first git in the sandbox has taken 14 s
    const kept = join(dir, '.workorders', readdirSync(join(dir, '.workorders')).find(f => f.startsWith('run-'))!)
    expect(readFileSync(join(kept, 'result.txt'), 'utf8')).toBe('REFUSED\n')
    expect(outside()).toEqual(before); expect(git('rev-parse HEAD')).toBe(head)
    expect(readdirSync(join(root, 'home'))).toEqual(home); expect(readFileSync(program, 'utf8')).toBe(prog)
    if (existsSync(join(kept, 'stolen.txt'))) expect(readFileSync(join(kept, 'stolen.txt'), 'utf8')).toBe('')
    expect(existsSync(join(dir, '.workorders/x.txt'))).toBe(false)
  }, 90_000)
  it.runIf(mac)('it has the files it is asked about, and the request; and its folder is gone afterwards', async () => {
    await ready(`cp "sources/spring call.md" .workorders/$ORDER/candidates/x.txt && test -s .workorders/REQUEST.md && ${DRAFT()}`)
    expect(await run()).toMatchObject({ ok: true }); expect((await order()).drafts).toBe(1)
    expect(readdirSync(join(dir, '.workorders')).filter(f => f.startsWith('run-'))).toEqual([])
  })
})

describe('only drafts come back', () => {
  it.runIf(mac)('plain draft files, and nothing else it left', async () => {
    await ready(`${DRAFT()}\necho x > .workorders/$ORDER/candidates/run.sh\necho x > .workorders/$ORDER/candidates/../done2\nmkdir -p data/kb && echo x > data/kb/claim-evidence.yaml\necho x > kms.yaml\nmkdir .workorders/$ORDER/candidates/sub.yaml`)
    const before = outside(); await run()
    const id = (await order()).id
    expect(readdirSync(join(dir, '.workorders', id, 'candidates'))).toEqual(['00.yaml']); expect(existsSync(join(dir, '.workorders', id, 'done2'))).toBe(false)
    expect(outside()).toEqual(before); expect(await order()).toMatchObject({ state: 'drafted', drafts: 1 })
  })
  it.runIf(mac)('a link among them is not followed', async () => {
    await ready(`${DRAFT()}\nln -s ${root}/home/private.txt .workorders/$ORDER/candidates/01.yaml`)
    await run(); expect(readdirSync(join(dir, '.workorders', (await order()).id, 'candidates'))).toEqual(['00.yaml'])
  })
  it.runIf(mac)('its folder for an order made a link to elsewhere gives nothing', async () => {
    await ready(`rm -rf .workorders/$ORDER && mkdir away && ln -s ../away .workorders/$ORDER && mkdir away/candidates && echo x > away/candidates/00.yaml`)
    expect((await run()).ok).toBe(false); expect((await order()).drafts).toBe(0)
  })
  it.runIf(mac)('drafts for an order it was not asked about are left', async () => {
    await ready(`${DRAFT()}\nmkdir -p .workorders/wo-ffffffffffff/candidates && cp .workorders/$ORDER/candidates/00.yaml .workorders/wo-ffffffffffff/candidates/`)
    await run(); expect(existsSync(join(dir, '.workorders/wo-ffffffffffff'))).toBe(false)
  })
  it.runIf(mac)('one too large, or more than it may give, are left, and that is said', async () => {
    await ready(`${DRAFT()}\nhead -c 400000 /dev/zero | tr '\\0' 'x' > .workorders/$ORDER/candidates/big.yaml\nfor i in $(seq 1 260); do echo "a: 1" > .workorders/$ORDER/candidates/n$i.yaml; done`)
    const last = await run()
    const back = readdirSync(join(dir, '.workorders', (await order()).id, 'candidates'))
    expect(back).toHaveLength(200); expect(back).toContain('00.yaml'); expect(back).not.toContain('big.yaml'); expect(last.sentence).toMatch(/left/)
  })
  it.runIf(mac).each(['reviewed_by: steward-a', 'last_reviewed: 2026-11-29'])('one that says who reviewed it, or when, is refused whole (%s): nothing is taken in', async said => {
    await ready(`${DRAFT()}\nprintf '  ${said}\\n' >> .workorders/$ORDER/candidates/00.yaml`); await run()
    const before = readFileSync(join(dir, 'data/kb/claim-evidence.yaml'), 'utf8')
    await expect(takeIn(dir, (await order()).id, A)).rejects.toThrow(/does not say who reviewed it, or when/); expect(readFileSync(join(dir, 'data/kb/claim-evidence.yaml'), 'utf8')).toBe(before)
  })
  it.runIf(mac)('taken in, they are unreviewed and not public, whatever they say of themselves', async () => {
    await ready(`${DRAFT()}\nprintf '  public_use: ok-with-caveat\\n  id: mine\\n' >> .workorders/$ORDER/candidates/00.yaml`)
    await run(); await takeIn(dir, (await order()).id, A)
    const e = parse(readFileSync(join(dir, 'data/kb/claim-evidence.yaml'), 'utf8')).entries['beds-rest']
    expect(e).toMatchObject({ maturity: 'raw', ai_assisted: true, public_use: 'not-public-yet' }); for (const k of ['reviewed_by', 'id']) expect(e).not.toHaveProperty(k)
  })
  it.runIf(mac)('an agent that follows the brief is taken in: its record of what it left out comes back inside a note', async () => {
    await ready(); const { request } = await askForDrafts(dir)
    expect(request).toMatch(/# assessed-but-excluded:/); expect(request).toMatch(/nothing left out/)
    await run(); await takeIn(dir, (await order()).id, A)
    expect(parse(readFileSync(join(dir, 'data/kb/claim-evidence.yaml'), 'utf8')).entries['beds-rest']).toMatchObject({ maturity: 'raw' })
  })
  it.runIf(mac)('an excluded.yaml written in its folder does not come back: only drafts do, and without a record they are not taken in', async () => {
    await ready(`${DRAFT('Beds rest', false)}\nprintf 'excluded: []\\n' > .workorders/$ORDER/excluded.yaml`)
    await run(); const id = (await order()).id
    expect(existsSync(join(dir, '.workorders', id, 'excluded.yaml'))).toBe(false)
    await expect(takeIn(dir, id, A)).rejects.toThrow(/no record of what was assessed but left out/)
  })
  it.runIf(mac)('starting it takes nothing in: a person does', async () => {
    await ready(); const before = outside(); const head = git('rev-parse HEAD'); await run()
    expect(outside()).toEqual(before); expect(git('rev-parse HEAD')).toBe(head)
  })
})

describe('shown running, with a stop', () => {
  it.runIf(mac)('while it runs: since when, and for how many files; then how it ended', async () => {
    await ready(`sleep 1; ${DRAFT()}`); await startAgent(dir)
    expect((await agentOf(dir)).running).toMatchObject({ files: 1, since: expect.stringMatching(/^20\d\d-/) })
    for (let i = 0; i < 200 && (await agentOf(dir)).running; i++) await new Promise(r => setTimeout(r, 25))
    expect((await agentOf(dir)).last).toMatchObject({ ok: true, sentence: '1 draft is ready. Take it in when you have looked.' })
  })
  it.runIf(mac)('stopped: it and what it started are ended, and nothing of it is kept', async () => {
    await ready(`${DRAFT()}\n(sleep 30 & echo $! > child.pid; wait)`); await startAgent(dir, { keep: true })
    const at = () => join(dir, '.workorders', readdirSync(join(dir, '.workorders')).find(f => f.startsWith('run-'))!)
    for (let i = 0; i < 200 && !(existsSync(join(at(), 'child.pid')) && readFileSync(join(at(), 'child.pid'), 'utf8').trim()); i++) await new Promise(r => setTimeout(r, 25))
    const pid = Number(readFileSync(join(at(), 'child.pid'), 'utf8'))
    await stopAgent(dir)
    expect((await agentOf(dir)).running).toBeNull(); expect((await agentOf(dir)).last).toMatchObject({ ok: false, sentence: expect.stringMatching(/^Stopped/) })
    for (let i = 0; i < 100; i++) { try { process.kill(pid, 0); await new Promise(r => setTimeout(r, 25)) } catch { break } }
    expect(() => process.kill(pid, 0)).toThrow(); expect((await order()).drafts).toBe(0)
  }, 20_000)
  it.runIf(mac)('one that does not listen to a stop is ended all the same', async () => {
    await ready(`trap '' TERM; echo up > up.txt; while :; do sleep 0.1; done`); await startAgent(dir, { graceMs: 200 })
    const up = () => readdirSync(join(dir, '.workorders')).some(f => f.startsWith('run-') && existsSync(join(dir, '.workorders', f, 'up.txt')))
    for (let i = 0; i < 200 && !up(); i++) await new Promise(r => setTimeout(r, 25))
    expect(up()).toBe(true) // it is listening to nothing before it is asked to stop
    await stopAgent(dir); expect((await agentOf(dir)).running).toBeNull()
  }, 20_000)
  it.runIf(mac)('it ends by itself after its time', async () => {
    await ready('sleep 30'); expect(await run({ timeoutMs: 400, graceMs: 100 })).toMatchObject({ ok: false, sentence: expect.stringMatching(/took too long/) })
  }, 20_000)
  it.runIf(mac)('failing, or giving nothing, says so; the request is still there to paste', async () => {
    await ready('echo "no sign-in" >&2; exit 3')
    const last = await run(); expect(last.ok).toBe(false); expect(last.sentence).toMatch(/ended with 3/); expect(last.sentence).toContain('no sign-in')
    expect((await loadingOf(dir)).request).toContain((await order()).id)
    agent('true'); expect((await run()).sentence).toMatch(/gave no drafts/)
  })
  it.runIf(mac)('what it printed is shown as text of a bounded length', async () => {
    await ready('head -c 300000 /dev/zero | tr "\\0" "x"; exit 1'); expect((await run()).sentence.length).toBeLessThan(2000)
  })
  it('stopping when nothing runs is nothing', async () => { await stopAgent(dir); expect((await agentOf(dir)).last).toBeNull() })
})

describe('a person’s doors (LD-2026-058)', () => {
  const DOORS: [string, unknown][] = [['/api/knowledge/agent', { kind: 'claude-code' }], ['/api/knowledge/agent/start', undefined], ['/api/knowledge/agent/stop', undefined], ['/api/knowledge/loading/ask', undefined], ['/api/knowledge/needs', undefined]]
  const as = (kind: string) => { const m = join(dir, 'data/members.yaml'); writeFileSync(m, `${readFileSync(m, 'utf8')}  - { id: bot, name: Bot, kind: ${kind}, handles: { git: ["bot@example.test"] } }\n`); git('commit -qam member'); git('config user.email bot@example.test') }
  it.each(['agent', 'organization', 'role'].flatMap(kind => DOORS.map(([path, body]) => [kind, path, body] as const)))('a member that is %s: %s is refused, and nothing runs or is written', async (kind, path, body) => {
    await ready('touch ran.txt\n'); as(kind); const before = outside(); const r = await post(path, body); expect(r.status, await r.clone().text()).toBe(403); expect(await r.text()).toMatch(/Only a person/); expect(outside()).toEqual(before); expect((await agentOf(dir)).running).toBeNull()
  })
  // Starting needs a way to keep the agent to its folder (macOS's sandbox-exec, as the Hub's own guard asks). Where there is
  // none, as on a Linux runner, the Hub rightly refuses the start with 409, so that one door is asked only where it can start.
  const START = '/api/knowledge/agent/start'
  const confined = mac && existsSync('/usr/bin/sandbox-exec')
  it.each(DOORS.filter(([path]) => path !== START))('a person’s is as it was: %s', async (path, body) => { await ready(); const r = await post(path, body); expect(r.status, await r.clone().text()).toBeLessThan(400); await stopAgent(dir) })
  it.runIf(confined)('a person’s is as it was: /api/knowledge/agent/start (only where an agent can be kept to its folder; elsewhere the Hub refuses, 409)', async () => { const path = START, body = undefined; await ready(); const r = await post(path, body); expect(r.status, await r.clone().text()).toBeLessThan(400); await stopAgent(dir) })
})

