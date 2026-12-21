// What a library needs is brought when it is opened, not by the person (the no-developer round, L1; lf-work-os spec
// 2026-11-29-library-no-terminal-design §3): the packages its knowledge system imports, copied from the Hub's own. No
// network, no scripts, no tracked file, nothing that is there touched. Every test has its own git settings and folders.
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { REAL_REPO } from '../../fixtures.ts'
import { scaffold } from '../../../launcher/scaffold.ts'
import { startLauncher, type DoctorSummary } from '../../../launcher/serve.ts'
import { createApp } from '../../../server/app.ts'
import { mountKnowledge } from '../../../server/knowledge/routes.ts'
import { kmsReadSrc } from '../../../server/knowledge/kms.ts'
import { readKnowledge } from '../../../server/knowledge/read.ts'
import { bringNeeds, libraryNeeds } from '../../../server/knowledge/needs.ts'

const ME = 'ana@alder.example'
const answers = { name: 'Alder Commons', type: 'LocalNode', description: 'Seed keepers.', language: 'en', license: 'MIT', operatorName: 'Ana Costa', email: ME }
const clean: DoctorSummary = { status: 'ok', blockers: 0, warnings: 0, findings: [] }
let root: string
beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'needs-')))
  writeFileSync(join(root, 'gitconfig'), `[user]\n\tname = Ana\n\temail = ${ME}\n[init]\n\tdefaultBranch = main\n`)
  vi.stubEnv('GIT_CONFIG_GLOBAL', join(root, 'gitconfig')); vi.stubEnv('GIT_CONFIG_NOSYSTEM', '1')
  vi.stubEnv('ORG_OS_ADMIN_HOME', join(root, 'state')); vi.stubEnv('ORG_OS_LAUNCHER_HOME', join(root, 'launcher'))
})
afterEach(() => { vi.unstubAllEnvs(); rmSync(root, { recursive: true, force: true }) })

const git = (dir: string, ...a: string[]) => execFileSync('git', ['-C', dir, ...a], { stdio: 'pipe' }).toString().trim()
async function library(kind = 'plain', name = 'alder'): Promise<string> {
  const dir = join(root, name)
  const r = await scaffold({ ...answers, library: kind, folder: dir } as never, dir, { git: true, author: true }, REAL_REPO)
  expect(r.code, r.log).toBe(0)
  return dir
}

describe('what a library needs', () => {
  it.each(['plain', 'needs-offers', 'places'])('%s: just created, it lacks the packages its knowledge system imports, and no others', async kind => {
    expect(libraryNeeds(await library(kind))).toEqual({ library: true, missing: ['argparse', 'js-yaml'] })
  }, 120_000)

  it('an instance with no library, and one whose packages are the Hub’s own, need nothing', async () => {
    expect(libraryNeeds(await library('none'))).toEqual({ library: false, missing: [] })
    mkdirSync(join(root, 'bare')); writeFileSync(join(root, 'bare/kms.yaml'), 'instance: bare\nadapter: repo-data\ntarget: .\n')
    expect(libraryNeeds(join(root, 'bare'))).toEqual({ library: false, missing: [] })
  }, 120_000)
})

describe('bringing it', () => {
  it('then the library is read, and its own command runs, by its own copy; git sees nothing', async () => {
    const dir = await library()
    const lock = readFileSync(join(dir, 'package-lock.json'), 'utf8')
    expect(await bringNeeds(dir)).toEqual({ brought: ['argparse', 'js-yaml'], missing: [], why: null })
    expect(libraryNeeds(dir).missing).toEqual([])
    expect(git(dir, 'status', '--porcelain')).toBe('')
    expect(readFileSync(join(dir, 'package-lock.json'), 'utf8')).toBe(lock)
    expect(kmsReadSrc(dir)).toBe(join(dir, 'packages/org-os-kms/src'))
    expect((await readKnowledge(dir, { now: '2026-11-29T12:00:00Z' })).configured).toBe(true)
    // Its own CLI, in its own process: nothing of the Hub's is in the way. A new library is private and publishes nothing itself
    // (LIBRARY.md section 2), so its own dry publish answers with that refusal, read here from its own copy.
    const dry = spawnSync(process.execPath, [join(dir, 'packages/org-os-kms/src/cli.mjs'), 'publish', '--dry'], { cwd: dir, encoding: 'utf8', env: { PATH: process.env.PATH ?? '' } })
    expect(dry.stdout, dry.stderr).toContain('"refused": "private-library"')
    // Copies, not links: the Hub can be moved or updated without the library noticing. Nothing half made is left.
    for (const name of ['js-yaml', 'argparse']) expect(lstatSync(join(dir, 'node_modules', name)).isSymbolicLink()).toBe(false)
    expect(readdirSync(join(dir, 'node_modules')).sort()).toEqual(['argparse', 'js-yaml'])
  }, 120_000)

  it('again: nothing to do, and nothing is written', async () => {
    const dir = await library(); await bringNeeds(dir)
    const at = lstatSync(join(dir, 'node_modules/js-yaml/package.json')).mtimeMs
    expect(await bringNeeds(dir)).toEqual({ brought: [], missing: [], why: null })
    expect(lstatSync(join(dir, 'node_modules/js-yaml/package.json')).mtimeMs).toBe(at)
  }, 120_000)

  it('what is there already is never replaced, even when it is another version', async () => {
    const dir = await library()
    mkdirSync(join(dir, 'node_modules/argparse'), { recursive: true }); writeFileSync(join(dir, 'node_modules/argparse/package.json'), '{"name":"argparse","version":"1.0.0"}')
    expect(await bringNeeds(dir)).toMatchObject({ brought: ['js-yaml'], missing: [] })
    expect(readFileSync(join(dir, 'node_modules/argparse/package.json'), 'utf8')).toBe('{"name":"argparse","version":"1.0.0"}')
  }, 120_000)

  it.each([
    ['git keeps node_modules here', (dir: string) => { const f = join(dir, '.gitignore'); writeFileSync(f, readFileSync(f, 'utf8').replace(/^node_modules\/?$/m, '')) }, /git would keep/],
    ['node_modules is a link', (dir: string) => { mkdirSync(join(root, 'elsewhere')); symlinkSync(join(root, 'elsewhere'), join(dir, 'node_modules')) }, /link/],
    ['a folder of that name that is not the package', (dir: string) => { mkdirSync(join(dir, 'node_modules/js-yaml'), { recursive: true }); writeFileSync(join(dir, 'node_modules/js-yaml/mine.txt'), 'mine') }, /js-yaml in node_modules, and the Hub replaces nothing/],
    ['it is not in git', (dir: string) => { rmSync(join(dir, '.git'), { recursive: true }) }, /git/],
  ])('%s: refused in a sentence, and nothing is written', async (_name, spoil, why) => {
    const dir = await library(); spoil(dir)
    const before = existsSync(join(dir, 'node_modules')) ? readdirSync(join(dir, 'node_modules'), { recursive: true }) : null
    const got = await bringNeeds(dir)
    expect(got.brought).toEqual([]); expect(got.missing).toContain('js-yaml'); expect(got.why).toMatch(why)
    expect(got.why).toMatch(/\.$/)
    expect(existsSync(join(dir, 'node_modules')) ? readdirSync(join(dir, 'node_modules'), { recursive: true }) : null).toEqual(before)
    if (existsSync(join(root, 'elsewhere'))) expect(readdirSync(join(root, 'elsewhere'))).toEqual([])
  }, 120_000)
})

describe('when it is opened', () => {
  async function launcher() {
    const l = await startLauncher({ port: 0, frameworkDir: REAL_REPO, base: root, assess: async () => clean, startAdmin: async () => ({ url: 'http://localhost:1', stop: async () => {}, exited: new Promise<void>(() => {}) }) })
    const post = (path: string, body: unknown) => fetch(`http://localhost:${l.port}${path}`, { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json', origin: `http://localhost:${l.port}` } })
    return { l, post }
  }
  it('created in the launcher: it has what it needs before its Hub starts', async () => {
    const { l, post } = await launcher()
    try {
      const dir = join(root, 'made')
      const r = await post('/api/launcher/create', { answers: { ...answers, library: 'plain', folder: dir } })
      expect(r.status, await r.clone().text()).toBe(200)
      expect(libraryNeeds(dir)).toEqual({ library: true, missing: [] })
      expect(git(dir, 'status', '--porcelain')).toBe('')
    } finally { await l.close() }
  }, 120_000)
  it('opened in the launcher: the same; and one it cannot bring to is opened all the same', async () => {
    const dir = await library(); const other = await library('plain', 'other')
    mkdirSync(join(root, 'elsewhere')); symlinkSync(join(root, 'elsewhere'), join(other, 'node_modules'))
    const { l, post } = await launcher()
    try {
      expect((await post('/api/launcher/open', { path: dir })).status).toBe(200)
      expect(libraryNeeds(dir).missing).toEqual([])
      expect((await post('/api/launcher/open', { path: other })).status).toBe(200)
      expect(libraryNeeds(other).missing).toEqual(['argparse', 'js-yaml'])
    } finally { await l.close() }
  }, 120_000)
  it('an instance with no library is left as it is', async () => {
    const dir = await library('none')
    const { l, post } = await launcher()
    try { expect((await post('/api/launcher/open', { path: dir })).status).toBe(200) } finally { await l.close() }
    expect(existsSync(join(dir, 'node_modules'))).toBe(false)
  }, 120_000)
})

describe('the Hub says so', () => {
  const app = (dir: string) => createApp(dir, (a, ctx) => mountKnowledge(a, { repo: dir, withLock: ctx.withLock }))
  const post = { method: 'POST', body: '{}', headers: { 'content-type': 'application/json' } }
  it('what is missing, and brings it when a member asks', async () => {
    const dir = await library()
    const members = join(dir, 'data/members.yaml'); writeFileSync(members, `${readFileSync(members, 'utf8').trimEnd()}\n    handles: { git: ["${ME}"] }\n`)
    const a = app(dir)
    expect(await (await a.request('/api/knowledge/needs')).json()).toEqual({ library: true, missing: ['argparse', 'js-yaml'] })
    const r = await a.request('/api/knowledge/needs', post)
    expect(r.status).toBe(200); expect(await r.json()).toEqual({ brought: ['argparse', 'js-yaml'], missing: [], why: null })
    expect(await (await a.request('/api/knowledge/needs')).json()).toEqual({ library: true, missing: [] })
  }, 120_000)
  it('not for someone no member is: nothing is written', async () => {
    const dir = await library()
    const r = await app(dir).request('/api/knowledge/needs', post)
    expect(r.status).toBe(403)
    expect(existsSync(join(dir, 'node_modules'))).toBe(false)
  }, 120_000)
  it('the request a member gives an agent no longer tells it to install anything', async () => {
    const dir = await library()
    const { addFiles, loadingOf } = await import('../../../server/knowledge/loading.ts')
    await addFiles(dir, [{ name: 'call.md', text: '# Call\n\nBeds rest.\n' }])
    const { askForDrafts } = await import('../../../server/knowledge/loading.ts')
    expect((await askForDrafts(dir)).request).not.toMatch(/npm|node_modules/)
  }, 120_000)
})
