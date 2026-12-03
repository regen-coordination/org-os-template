// A portal's file is a publication (Luiz, 2 Dec 2026; spec 2026-11-29-portal-screen-design §12, 1): portals/ and kms.yaml (whose
// `portal.people` line names the file every title is checked against) are governed files of class `publication`, edited
// whole in the source editor, as the Hub's screen stages them. An agent may prepare a change; only a person saves it: under
// any model an agent never decides a class that is not the workspace's. Every test builds a throwaway repository under the
// temp directory (makeChangeRepo); placeholders only.
import { describe, it, expect, afterEach } from 'vitest'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Hono } from 'hono'
import { removeFixtureRepo, MEMBERS_YAML } from '../fixtures.ts'
import { makeChangeRepo, git, SOLO } from '../changes/fixtures.ts'
import { createApp } from '../../server/app.ts'
import { editorRowFor, wholeFileRefusal } from '../../lib/workspace/editors.mjs'
import { classOf, governedClassOf } from '../../lib/change-classes.mjs'
import { GOVERNED_FILES } from '../../app/src/editors.ts'
import { blobId } from '../../server/workspace/files.ts'
import { assertWritablePath } from '../../server/git.ts'
import { heldFileErrors } from '../../server/workspace/files.ts'
import { notCommitted } from '../../lib/workspace/editors.mjs'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { mountWalls } from '../../server/portal/v2/hubRoutes.ts'
import { parseWallConfig } from '../../server/portal/v2/shape.ts'
import { existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { mkdtempSync } from './made.ts'

let repo: string
let app: Hono
afterEach(() => { if (repo) removeFixtureRepo(repo); repo = '' })

const PORTAL = 'portal: 2\nstarter: project\ntheme: plain\ncopy: { title: A project, headline: H. }\nboards:\n  - kind: links\n    source: { list: [{ title: One, href: "https://example.org/1" }] }\n'
const CHANGED = PORTAL.replace('headline: H.', 'headline: What it does.')
const json = (body: unknown) => ({ method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } })
const read = (rel: string) => readFileSync(join(repo, rel), 'utf8')
/** The fixture repository with a portal and a kms.yaml committed; `agent`: the member who holds git's email is an agent. */
function setup(o: { agent?: boolean } = {}) {
  repo = makeChangeRepo(SOLO)
  mkdirSync(join(repo, 'portals'))
  writeFileSync(join(repo, 'portals', 'x.yaml'), PORTAL)
  writeFileSync(join(repo, 'kms.yaml'), 'portal: { people: private/people.yaml }\n')
  if (o.agent) writeFileSync(join(repo, 'data', 'members.yaml'), MEMBERS_YAML.replace('    name: "Steward A"\n', '    name: "Steward A"\n    kind: "agent"\n'))
  git(repo, 'add -A'); git(repo, 'commit -qm "fixture: a portal"')
  app = createApp(repo)
}
const stage = (path: string, text: string, base: string) => app.request('/api/changes/ops', json({ ops: [{ op: 'file', path, text, base }] }))

describe('a portal\'s file is a publication', () => {
  it('portals/ and kms.yaml are governed, of class publication, and edited whole in the source editor', () => {
    for (const p of ['portals/x.yaml', 'portals/rkc.yaml', 'kms.yaml']) {
      expect(governedClassOf(p), p).toBe('publication')
      expect(classOf({ path: p }), p).toBe('publication')
      expect(editorRowFor(p), p).toEqual({ pattern: p === 'kms.yaml' ? 'kms.yaml' : 'portals/**', class: 'publication', editor: 'source' })
      expect(wholeFileRefusal(editorRowFor(p)!.editor), p).toBeNull()
    }
    expect(governedClassOf('kms.yml')).toBeNull()
    expect(GOVERNED_FILES.filter(f => f.target === 'portals/**' || f.target === 'kms.yaml').map(f => [f.target, f.path])).toEqual([['portals/**', 'source'], ['kms.yaml', 'source']])
  })

  it('the server may write a portal\'s file, and kms.yaml only where the caller names it, and still never the people file they name', () => {
    setup()
    for (const ok of ['portals/x.yaml', 'portals/rkc.yaml']) expect(() => assertWritablePath(repo, ok), ok).not.toThrow()
    // The seam with round two (3 Dec): kms.yaml is off the server's list; a file op of it names it (`also`), nothing else does.
    expect(() => assertWritablePath(repo, 'kms.yaml')).toThrow(/^guardrail: refusing to write kms\.yaml/)
    expect(() => assertWritablePath(repo, 'kms.yaml', { also: ['kms.yaml'] })).not.toThrow()
    for (const bad of ['portals/', 'kms.yml', 'private/people.yaml', 'portals/../private/people.yaml']) expect(() => assertWritablePath(repo, bad), bad).toThrow(/^guardrail: refusing to write /)
  })

  it('a person stages the screen\'s file and saves it: one commit, the file as staged', async () => {
    setup()
    const r = await stage('portals/x.yaml', CHANGED, blobId(PORTAL))
    expect(r.status, await r.clone().text()).toBe(200)
    expect((await r.json()).classes).toEqual(['publication'])
    const a = await app.request('/api/changes/apply', json({}))
    expect(a.status, await a.clone().text()).toBe(200)
    expect(read('portals/x.yaml')).toBe(CHANGED)
  })

  it('an agent prepares the change, and may not save it: it stays staged, the file as it was', async () => {
    setup({ agent: true })
    const r = await stage('portals/x.yaml', CHANGED, blobId(PORTAL))
    expect(r.status, await r.clone().text()).toBe(200)
    const v = await r.json()
    expect(v.classes).toEqual(['publication'])
    expect(v.rule?.direct).toBe(false)
    const a = await app.request('/api/changes/apply', json({}))
    expect(a.status).not.toBe(200)
    expect(read('portals/x.yaml')).toBe(PORTAL)
    expect((await (await app.request('/api/changes')).json()).ops).toHaveLength(1)
  })

  it('a person changes the line of kms.yaml that names the people file and saves it: one commit, the file as staged', async () => {
    setup()
    const KMS = 'portal: { people: private/people.yaml }\n', NEXT = 'portal: { people: private/other.yaml }\n'
    const before = Number(git(repo, 'rev-list --count HEAD').trim())
    const r = await stage('kms.yaml', NEXT, blobId(KMS))
    expect(r.status, await r.clone().text()).toBe(200)
    expect((await r.json()).classes).toEqual(['publication'])
    const a = await app.request('/api/changes/apply', json({}))
    expect(a.status, await a.clone().text()).toBe(200)
    expect(read('kms.yaml')).toBe(NEXT)
    expect(Number(git(repo, 'rev-list --count HEAD').trim())).toBe(before + 1)
    expect(git(repo, 'status --porcelain')).toBe('')
  })

  it('the line of kms.yaml that names the people file is changed the same way: an agent may not save it', async () => {
    setup({ agent: true })
    const KMS = 'portal: { people: private/people.yaml }\n'
    const r = await stage('kms.yaml', 'portal: { people: private/other.yaml }\n', blobId(KMS))
    expect(r.status, await r.clone().text()).toBe(200)
    expect((await r.json()).classes).toEqual(['publication'])
    expect((await app.request('/api/changes/apply', json({}))).status).not.toBe(200)
    expect(read('kms.yaml')).toBe(KMS)
  })
})

/** The Hub as served: the change routes and the walls' routes on one app (server/serve.ts mounts both). `first`: an instance
 *  with no portal yet, so no portals/ folder. */
function served(o: { agent?: boolean; first?: boolean } = {}) {
  if (o.first) {
    repo = makeChangeRepo(SOLO)
    if (o.agent) { writeFileSync(join(repo, 'data', 'members.yaml'), MEMBERS_YAML.replace('    name: "Steward A"\n', '    name: "Steward A"\n    kind: "agent"\n')); git(repo, 'add -A'); git(repo, 'commit -qm "fixture: an agent"') }
  } else setup(o)
  const appDist = mkdtempSync(join(tmpdir(), 'portal-pub-d-'))
  writeFileSync(join(appDist, 'index.html'), '<!doctype html><html lang="en"><head><title>x</title></head><body><div id="root"></div></body></html>')
  // as serve.ts does: through createApp's extend, so the routes come before its /api/* catch-all
  app = createApp(repo, a => mountWalls(a, { repo, appDist, fetch: (() => { throw new Error('nothing is fetched here') }) as unknown as typeof fetch }))
}
/** New portal, as the Hub's page does it (app/src/pages/Portals.tsx): the starter's file, then staged with no base. */
async function newPortal(name: string, starter = 'project') {
  const f = await (await app.request(`/api/walls/new?name=${name}&starter=${starter}`)).json() as { path: string; text: string }
  const r = await app.request('/api/changes/ops', json({ ops: [{ op: 'file', path: f.path, text: f.text, base: null }] }))
  return { f, r }
}

describe('New portal works in the Hub', () => {
  it('a person makes a group\'s first portal: the starter staged, saved in one commit, and it reads', async () => {
    served({ first: true })
    const before = Number(git(repo, 'rev-list --count HEAD').trim())
    const { f, r } = await newPortal('garden')
    expect(f.path).toBe('portals/garden.yaml')
    expect(r.status, await r.clone().text()).toBe(200)
    expect((await r.json()).classes).toEqual(['publication'])
    const a = await app.request('/api/changes/apply', json({}))
    expect(a.status, await a.clone().text()).toBe(200)
    expect(read('portals/garden.yaml')).toBe(f.text)
    expect(Number(git(repo, 'rev-list --count HEAD').trim())).toBe(before + 1)
    expect(parseWallConfig(read('portals/garden.yaml'), 'garden').starter).toBe('project')
    expect((await (await app.request('/api/walls')).json()).portals.map((p: { name: string }) => p.name)).toEqual(['garden'])
  })

  it('beside a portal there already: a second one, and the first untouched', async () => {
    served()
    const { r } = await newPortal('second', 'network')
    expect(r.status, await r.clone().text()).toBe(200)
    expect((await app.request('/api/changes/apply', json({}))).status).toBe(200)
    expect(read('portals/x.yaml')).toBe(PORTAL)
    expect(parseWallConfig(read('portals/second.yaml'), 'second').starter).toBe('network')
  })

  it('an agent stages a new portal, and it is not made: no file, the change still staged', async () => {
    served({ agent: true, first: true })
    const { r } = await newPortal('garden')
    expect(r.status, await r.clone().text()).toBe(200)
    expect((await app.request('/api/changes/apply', json({}))).status).not.toBe(200)
    expect(existsSync(join(repo, 'portals', 'garden.yaml'))).toBe(false)
    expect((await (await app.request('/api/changes')).json()).ops).toHaveLength(1)
  })
})

/** The rough edge of 3 Dec (ruling of the product orchestrator, 22:11 UTC): a portal file on disk that git does not hold yet
 *  was refused in the words of a file no rule governs. To the one who reads every file (the person at the machine) the words
 *  now say it is not committed yet; to anyone else, and for an ignored file or any other path, the old words stay, which say
 *  nothing of whether a file exists (files.ts heldFileErrors). The CLI does not commit: that is a rule change, not made here. */
describe('a portal file git does not hold yet says so, to the one who reads every file', () => {
  const NOT = (p: string) => `${p} is not a governed file, so it has no editor here. Nothing was staged.`
  const ALL = Object.assign(() => true, { all: true as const })
  const op = (path: string) => ({ op: 'file' as const, path, text: CHANGED, base: blobId(PORTAL) })
  const said = async (path: string, may: ((p: string) => boolean) & { all?: true }) => (await heldFileErrors(repo, [op(path)], may)).map(e => e.message)

  it('the screen\'s Save, at the machine: the file is not committed yet, and committing it makes it changeable here', async () => {
    setup(); writeFileSync(join(repo, 'portals', 'fresh.yaml'), PORTAL)
    const r = await stage('portals/fresh.yaml', CHANGED, blobId(PORTAL))
    expect(r.status).toBe(422)
    const m = (await r.json()).errors.map((e: { message: string }) => e.message)
    expect(m).toEqual([`${notCommitted('portals/fresh.yaml')} Nothing was staged.`])
    expect(m[0]).toMatch(/^portals\/fresh\.yaml is not committed yet: commit it/)
  })

  it('to a reader who does not read every file, for a file git ignores, and for any other path: the words that say nothing', async () => {
    setup()
    writeFileSync(join(repo, 'portals', 'fresh.yaml'), PORTAL)
    writeFileSync(join(repo, '.gitignore'), 'portals/hidden.yaml\n'); writeFileSync(join(repo, 'portals', 'hidden.yaml'), PORTAL)
    writeFileSync(join(repo, 'data', 'loose.yaml'), 'x: 1\n')
    expect(await said('portals/fresh.yaml', ALL)).toEqual([`${notCommitted('portals/fresh.yaml')} Nothing was staged.`])
    expect(await said('portals/fresh.yaml', () => true)).toEqual([NOT('portals/fresh.yaml')])
    expect(await said('portals/hidden.yaml', ALL)).toEqual([NOT('portals/hidden.yaml')])
    expect(await said('data/loose.yaml', ALL)).toEqual([NOT('data/loose.yaml')])
    expect(await said('portals/gone.yaml', ALL)).toEqual([])
  })

  it('portal new on the command line says the same, and commits nothing', () => {
    repo = makeChangeRepo(SOLO)
    const head = git(repo, 'rev-parse HEAD')
    const r = spawnSync('npx', ['tsx', fileURLToPath(new URL('../../scripts/portal.ts', import.meta.url)), 'new', 'garden', '--starter', 'project', '--repo', repo],
      { encoding: 'utf8', cwd: fileURLToPath(new URL('../..', import.meta.url)) })
    expect(r.status, r.stderr).toBe(0)
    expect(r.stdout).toContain('wrote portals/garden.yaml')
    expect(r.stdout).toContain(notCommitted('portals/garden.yaml'))
    expect(git(repo, 'rev-parse HEAD')).toBe(head)
    expect(git(repo, 'status --porcelain')).toContain('?? portals/')
  })
})
