// The person who opens an instance can claim their handle with no terminal (the walk of 29 Nov, stop 1). The claim's own
// rule is not loosened: git has to have seen the address author a commit here, and now it has. Every test has its own git
// configuration and its own temporary folders; nothing of the machine's is read or written.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { REAL_REPO } from '../fixtures.ts'
import { scaffold } from '../../launcher/scaffold.ts'
import { startLauncher, type DoctorSummary } from '../../launcher/serve.ts'
import { claimCandidates, claimRefusal, readClaimState } from '../../lib/claim.mjs'

const clean: DoctorSummary = { status: 'ok', blockers: 0, warnings: 0, findings: [] }
const answers = { name: 'Alder Commons', type: 'LocalNode', description: 'Seed keepers.', language: 'en', license: 'MIT', operatorName: 'Ana Costa', email: 'ana@alder.example' }
let root: string
const config = (email: string | null) => writeFileSync(join(root, 'gitconfig'), `${email === null ? '' : `[user]\n\tname = Ana\n\temail = ${email}\n`}[init]\n\tdefaultBranch = main\n`)
const git = (dir: string, ...a: string[]) => execFileSync('git', ['-C', dir, ...a], { stdio: 'pipe' }).toString().trim()
const local = (dir: string, key: string) => { try { return git(dir, 'config', '--local', key) } catch { return null } }

beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'creator-')))
  vi.stubEnv('GIT_CONFIG_GLOBAL', join(root, 'gitconfig')); vi.stubEnv('GIT_CONFIG_NOSYSTEM', '1')
  for (const k of ['GIT_AUTHOR_NAME', 'GIT_AUTHOR_EMAIL', 'GIT_COMMITTER_NAME', 'GIT_COMMITTER_EMAIL', 'EMAIL']) vi.stubEnv(k, undefined as never)
})
afterEach(() => { vi.unstubAllEnvs(); rmSync(root, { recursive: true, force: true }) })

describe('creating', () => {
  const make = async (dir = join(root, 'alder')) => { const r = await scaffold({ ...answers, folder: dir }, dir, { git: true, author: true }, REAL_REPO); expect(r.code, r.log).toBe(0); return dir }

  it('the first commit is authored by who opened it, and committed by the framework; they can claim', async () => {
    config('ana@alder.example')
    const dir = await make()
    expect(git(dir, 'log', '--format=%an|%ae|%ce')).toBe('Ana Costa|ana@alder.example|clone-framework@org-os')
    expect(local(dir, 'user.email')).toBeNull() // git already has it
    const state = await readClaimState(dir)
    expect(claimRefusal(state)).toBeNull()
    expect(claimCandidates(state).candidates).toEqual([{ id: 'operator', name: 'Ana Costa' }])
  }, 120_000)

  it('an address that differs only in its case is the same address', async () => {
    config('Ana@Alder.example')
    expect(claimRefusal(await readClaimState(await make()))).toBeNull()
  }, 120_000)

  it('a machine where git has no address: the new repository has the one just given, and no other place does', async () => {
    config(null)
    const before = readFileSync(join(root, 'gitconfig'), 'utf8')
    const dir = await make()
    expect([local(dir, 'user.name'), local(dir, 'user.email')]).toEqual(['Ana Costa', 'ana@alder.example'])
    expect(readFileSync(join(root, 'gitconfig'), 'utf8')).toBe(before)
    expect(claimRefusal(await readClaimState(dir))).toBeNull()
  }, 120_000)

  it('a name git could read as something else is carried as text', async () => {
    config(null)
    const dir = join(root, 'odd')
    const r = await scaffold({ ...answers, operatorName: '--exec=x "Ana" $(id)', folder: dir }, dir, { git: true, author: true }, REAL_REPO)
    expect(r.code, r.log).toBe(0)
    expect(git(dir, 'log', '--format=%an')).toBe('--exec=x "Ana" $(id)')
  }, 120_000)

  it('the command run by hand, and a create that does not ask, author the first commit as they always did', async () => {
    config('ana@alder.example')
    const dir = join(root, 'plain')
    expect((await scaffold({ ...answers, folder: dir }, dir, { git: true }, REAL_REPO)).code).toBe(0)
    expect(git(dir, 'log', '--format=%an|%ae')).toBe('clone-framework|clone-framework@org-os')
    expect(claimRefusal(await readClaimState(dir))).toMatch(/has never seen/) // the claim's rule is as it was
  }, 120_000)
})

describe('the create route', () => {
  it('refuses an address that is not git’s on this machine, before anything is made', async () => {
    config('bea@alder.example')
    const launcher = await startLauncher({ port: 0, frameworkDir: REAL_REPO, base: root, startAdmin: async () => { throw new Error('not reached') }, assess: async () => clean })
    try {
      const folder = join(root, 'alder')
      const r = await launcher.app.request(`http://127.0.0.1:${launcher.port}/api/launcher/create`, { method: 'POST', body: JSON.stringify({ answers: { ...answers, folder } }),
        headers: { 'content-type': 'application/json', host: `localhost:${launcher.port}`, origin: `http://localhost:${launcher.port}` } })
      expect(r.status).toBe(409)
      expect((await r.json() as { error: string }).error).toMatch(/^Git on this machine commits as bea@alder\.example, not ana@alder\.example/)
      expect(existsSync(folder)).toBe(false)
    } finally { await launcher.close() }
  })
})
