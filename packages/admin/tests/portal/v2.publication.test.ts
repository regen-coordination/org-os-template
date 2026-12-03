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

  it('the server may write a portal\'s file and kms.yaml, and still never the people file they name', () => {
    setup()
    for (const ok of ['portals/x.yaml', 'portals/rkc.yaml', 'kms.yaml']) expect(() => assertWritablePath(repo, ok), ok).not.toThrow()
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
