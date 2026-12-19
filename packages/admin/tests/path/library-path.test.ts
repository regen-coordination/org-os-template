// The library path, end to end in the server: open, claim, load, review, put forward, close, the public files. The walk of
// 29 Nov met three stops no slice's own tests could see, because each slice was right alone; this holds them together.
// The launcher's own create, the Hub's own routes, a real clone; its own git configuration; nothing leaves the machine.
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parse, stringify } from 'yaml'
import { REAL_REPO } from '../fixtures.ts'
import { startLauncher } from '../../launcher/serve.ts'
import { startServer, type Running } from '../../server/serve.ts'
import { sittingOps } from '../../lib/workspace/review.mjs'
import { AS_REVIEWED } from '../../lib/workspace/put-forward.mjs'

let root: string, repo: string, server: Running | null = null
const ME = 'walk@rehearsal.example'
const git = (...a: string[]) => execFileSync('git', ['-C', repo, ...a], { stdio: 'pipe' }).toString().trim()
async function call(method: string, path: string, body?: unknown): Promise<{ status: number; body: any }> { // eslint-disable-line @typescript-eslint/no-explicit-any
  const base = `http://localhost:${server!.port}`
  const r = await fetch(base + path, { method, ...(body === undefined ? {} : { headers: { 'content-type': 'application/json', origin: base }, body: JSON.stringify(body) }) })
  const text = await r.text()
  return { status: r.status, body: text === '' ? null : JSON.parse(text) }
}
const restart = async () => { await server?.close(); server = await startServer({ repo, port: 0 } as never) }
const entry = (kind: string, slug: string) => parse(readFileSync(join(repo, `data/kb/${kind}.yaml`), 'utf8')).entries[slug] as Record<string, unknown>

beforeAll(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'library-path-'))); repo = join(root, 'walk-test-library')
  writeFileSync(join(root, 'gitconfig'), `[user]\n\tname = Walk rehearsal\n\temail = ${ME}\n[init]\n\tdefaultBranch = main\n`)
  vi.stubEnv('GIT_CONFIG_GLOBAL', join(root, 'gitconfig')); vi.stubEnv('GIT_CONFIG_NOSYSTEM', '1')
  vi.stubEnv('ORG_OS_ADMIN_HOME', join(root, 'state')); vi.stubEnv('ORG_OS_LAUNCHER_HOME', join(root, 'launcher')); vi.stubEnv('ATPROTO_APP_PASSWORD', 'never-used')
})
afterAll(async () => { await server?.close(); vi.unstubAllEnvs(); rmSync(root, { recursive: true, force: true }) })

// One walk, in order: each step stands on the one before it.
describe('the library path', () => {
  it('opens a library, and whoever opened it claims their handle with no terminal', async () => {
    const launcher = await startLauncher({ port: 0, frameworkDir: REAL_REPO, base: root, startAdmin: async () => ({ url: 'http://localhost:4999', stop: async () => {}, exited: new Promise<void>(() => {}) }), assess: async () => ({ status: 'ok', blockers: 0, warnings: 0, findings: [] }) })
    try {
      const at = `http://localhost:${launcher.port}`
      const r = await launcher.app.request(`http://127.0.0.1:${launcher.port}/api/launcher/create`, { method: 'POST', headers: { 'content-type': 'application/json', host: `localhost:${launcher.port}`, origin: at },
        body: JSON.stringify({ answers: { name: 'Walk Test Library', type: 'Project', description: 'A rehearsal.', language: 'en', license: 'MIT', library: 'plain', folder: repo, operatorName: 'Walk rehearsal', email: ME } }) })
      expect(r.status, await r.clone().text()).toBe(200)
    } finally { await launcher.close() }
    await restart()
    const status = await call('GET', '/api/bootstrap/claim')
    expect(status.body).toMatchObject({ available: true, candidates: [{ id: 'operator', name: 'Walk rehearsal' }] })
    const plan = await call('POST', '/api/bootstrap/claim/plan', { member: 'operator' })
    expect((await call('POST', '/api/bootstrap/claim/confirm', { nonce: plan.body.nonce })).status).toBe(200)
    expect((await call('GET', '/api/actor')).body).toMatchObject({ id: 'operator' })
  }, 180_000)

  it('has what it needs from the moment it is made: nobody installs anything, and git sees nothing', async () => {
    expect((await call('GET', '/api/knowledge/needs')).body).toEqual({ library: true, missing: [] })
    expect(lstatSync(join(repo, 'node_modules', 'js-yaml')).isSymbolicLink()).toBe(false)
    expect(git('status', '--porcelain')).toBe('')
    await restart()
    const k = await call('GET', '/api/knowledge')
    expect(k.body.configured, k.body.reason ?? '').toBe(true)
  }, 60_000)

  it('takes drafts in, unreviewed, from a file that stays out of git', async () => {
    expect((await call('POST', '/api/knowledge/sources', { files: [{ name: 'spring call.md', text: '# Call\n\nBeds rest.\n' }] })).body).toMatchObject({ added: ['spring call.md'] })
    const { body } = await call('GET', '/api/knowledge/loading')
    const id = body.orders[0].id as string
    const asked = await call('POST', '/api/knowledge/loading/ask', {}) // one button; the agent only writes files
    expect(asked.body.orders).toEqual([id])
    const at = join(repo, '.workorders', id, 'candidates'); mkdirSync(at, { recursive: true })
    for (const [i, title] of ['Read and held', 'Only a draft', 'Nobody read it'].entries()) {
      writeFileSync(join(at, `0${i}.yaml`), stringify({ schema: 'claim-evidence', object: { title, type: 'claim-evidence', claim: `${title}.`, maturity: 'raw', ai_assisted: true, provenance: { origin: 'sources/spring call.md' } } }))
    }
    writeFileSync(join(repo, '.workorders', id, 'excluded.yaml'), stringify({ excluded: [] })) // the agent's record of what it left out (skill step 8)
    writeFileSync(join(repo, '.workorders', id, 'done'), '')
    const took = await call('POST', `/api/knowledge/loading/${id}/take`, {})
    expect(took.status, JSON.stringify(took.body)).toBe(200)
    expect(took.body.notes).toEqual(['claim-evidence/read-and-held', 'claim-evidence/only-a-draft', 'claim-evidence/nobody-read-it'])
    expect(git('status', '--porcelain', '--', 'sources', '.workorders', 'data')).toBe('')
  }, 60_000)

  it('is reviewed in a sitting, and the review makes nothing public', async () => {
    const q = await call('GET', '/api/knowledge/review')
    const notes = (q.body.groups as { notes: { record: string }[] }[]).flatMap(g => g.notes)
    const ops = sittingOps(notes.map(n => ({ record: n.record, verdict: n.record.endsWith('/read-and-held') ? 'reviewed' : n.record.endsWith('/only-a-draft') ? 'draft' : null })), { by: 'operator', day: '2026-11-29' })
    expect((await call('POST', '/api/changes/ops', { ops })).status).toBe(200)
    expect((await call('POST', '/api/changes/apply', {})).status).toBe(200)
    expect(entry('claim-evidence', 'read-and-held')).toMatchObject({ maturity: 'reviewed', reviewed_by: 'operator', ai_assisted: true, public_use: 'not-public-yet' })
  }, 60_000)

  it('offers put forward on what was reviewed, and on nothing else', async () => {
    const offered = async (slug: string) => (await call('GET', `/api/knowledge/entry/claim-evidence/${slug}/put-forward`)).body as { offered: boolean; reviewFirst: string | null }
    expect(await offered('read-and-held')).toMatchObject({ offered: true, reviewFirst: null })
    expect((await offered('only-a-draft')).offered).toBe(false)
    expect((await offered('nobody-read-it')).offered).toBe(false)
    for (const slug of ['only-a-draft', 'nobody-read-it']) {
      expect((await call('POST', '/api/changes/ops', { ops: [{ op: 'update', record: `knowledge:claim-evidence/${slug}`, set: { ...AS_REVIEWED } }] })).status, slug).toBe(422)
    }
    expect((await call('POST', '/api/changes/ops', { ops: [{ op: 'update', record: 'knowledge:claim-evidence/read-and-held', set: { ...AS_REVIEWED } }] })).status).toBe(200)
    const applied = await call('POST', '/api/changes/apply', {})
    expect(applied.status, JSON.stringify(applied.body)).toBe(200)
  }, 60_000)

  it('closes and sends nothing; then its public files hold the reviewed note and neither of the others', async () => {
    const reached: string[] = []
    const kmsReq = createRequire(join(REAL_REPO, 'packages/org-os-kms/src/map.mjs')) // node's own loader, as the Hub's: the test runner's refuses a path outside its root
    const { runLifecycle } = kmsReq('./executor.mjs')
    const { OPS } = kmsReq('./ops.mjs')
    const deps = { createClient: () => { reached.push('client'); throw new Error('no client') } }
    // A library with no plane role publishes nothing itself (LIBRARY.md section 2): these publishes read the clone as a public plane
    // on its own (planes.regate: false), as after an export; the real canon, export and plane is L5's first case.
    const asPlane = () => ({ ...kmsReq('./config.mjs').loadKmsConfig(repo), planes: { role: 'public', canon: 'a-canon', regate: false } })
    const closed = await runLifecycle('close', { dir: repo, deps })
    expect(closed.errors).toEqual([]); expect(existsSync(join(repo, 'public'))).toBe(false)
    const k = join(repo, 'kms.yaml'); const kms = parse(readFileSync(k, 'utf8')); writeFileSync(k, stringify({ ...kms, publish: { ...kms.publish, base_url: 'http://127.0.0.1:1' } }))
    expect((await OPS.publish.run({ dir: repo, config: asPlane(), flags: {}, deps })).ok).toBe(false) // a loopback address: refused, nothing written
    expect(existsSync(join(repo, 'public'))).toBe(false)
    writeFileSync(k, stringify({ ...kms, publish: { ...kms.publish, base_url: 'https://walk-test-library.example' } }))
    expect((await OPS.publish.run({ dir: repo, config: asPlane(), flags: {}, deps })).ok).toBe(true)
    const files = readdirSync(join(repo, 'public'), { recursive: true, withFileTypes: true }).filter(f => f.isFile()).map(f => readFileSync(join(f.parentPath, f.name), 'utf8')).join('\n')
    expect(files).toContain('Read and held')
    for (const no of ['Only a draft', 'Nobody read it', ME, 'reviewed_by', 'work_order']) expect(files, no).not.toContain(no)
    expect(reached).toEqual([])
  }, 60_000)
})
