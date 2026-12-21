// Where the library's answers meet a portal: a real clone, the Hub's own sitting and put forward, kms's own publish, and the
// group's own library drawn by the wall from the files they left. Only the answer Reviewed makes a note an agent drafted say
// it was reviewed, and it says both: no answer clears the AI mark (the operator, 29 Nov 2026). In a new library, and in one
// that does not mark what is unreviewed and whose draft carries an earlier day of review. Nothing leaves the machine.
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parse, stringify } from 'yaml'
import { REAL_REPO } from '../fixtures.ts'
import { scaffold } from '../../launcher/scaffold.ts'
import { startServer, type Running } from '../../server/serve.ts'
import { bornDraft } from '../../lib/workspace/loading.mjs'
import { sittingOps } from '../../lib/workspace/review.mjs'
import { parseWallConfig } from '@org-os/portals/shape'
import { buildWall } from '../../server/portal/v2/wall.ts'

const ME = 'walk@rehearsal.example', KIND = 'claim-evidence', TRACED = 'traced-note', READ = 'read-note', DRAFT = 'draft-note', MARKED = 'marked-draft', TWICE = 'twice-answered', LATER = 'later-read'
type Note = { title: string; maturity?: string; public_use?: string; last_reviewed?: string; reviewed_by?: string; ai_assisted?: boolean }
let root: string, repo: string, server: Running | null = null
const offered: Record<string, boolean> = {}

async function call(method: string, path: string, body?: unknown): Promise<{ status: number; body: any }> { // eslint-disable-line @typescript-eslint/no-explicit-any
  const base = `http://localhost:${server!.port}`
  const r = await fetch(base + path, { method, ...(body === undefined ? {} : { headers: { 'content-type': 'application/json', origin: base }, body: JSON.stringify(body) }) })
  const text = await r.text()
  return { status: r.status, body: text === '' ? null : JSON.parse(text) }
}
async function write(ops: unknown[]): Promise<void> {
  const staged = await call('POST', '/api/changes/ops', { ops }); expect(staged.status, JSON.stringify(staged.body)).toBe(200)
  const applied = await call('POST', '/api/changes/apply', {}); expect(applied.status, JSON.stringify(applied.body)).toBe(200)
}
// A library with no plane role publishes nothing itself (LIBRARY.md section 2): these publishes read the clone as a public plane
// on its own (planes.regate: false), as after an export; the real canon, export and plane is L5's first case.
const kmsReq = () => createRequire(join(REAL_REPO, 'packages/org-os-kms/src/map.mjs'))
const asPlane = () => ({ ...kmsReq()('./config.mjs').loadKmsConfig(repo), planes: { role: 'public', canon: 'a-canon', regate: false } })
const publish = () => kmsReq()('./ops.mjs').OPS.publish.run({ dir: repo, config: asPlane(), flags: {}, deps: { env: {}, createClient: () => { throw new Error('no client') } } })
const home = (): Record<string, Note> => parse(readFileSync(join(repo, `data/kb/${KIND}.yaml`), 'utf8')).entries

beforeAll(async () => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'traced-'))); repo = join(root, 'walk-test-library')
  writeFileSync(join(root, 'gitconfig'), `[user]\n\tname = Walk rehearsal\n\temail = ${ME}\n[init]\n\tdefaultBranch = main\n`)
  vi.stubEnv('GIT_CONFIG_GLOBAL', join(root, 'gitconfig')); vi.stubEnv('GIT_CONFIG_NOSYSTEM', '1')
  vi.stubEnv('ORG_OS_ADMIN_HOME', join(root, 'state')); vi.stubEnv('ATPROTO_APP_PASSWORD', '')
  const made = await scaffold({ name: 'Walk Test Library', type: 'Project', description: 'A rehearsal.', language: 'en', license: 'MIT', library: 'plain', address: 'https://walk-test-library.example', folder: repo, operatorName: 'Walk rehearsal', email: ME }, repo, { git: true, author: true }, REAL_REPO)
  expect(made.code, made.log).toBe(0)
  // Six drafts as loading leaves them, and the member's handle, as the claim writes it.
  const draft = (title: string) => bornDraft({ title, type: KIND, claim: `${title}.` }, ['title', 'type', 'claim'])
  writeFileSync(join(repo, `data/kb/${KIND}.yaml`), stringify({ schema_version: '1.0', entries: { [TRACED]: draft('Traced note'), [READ]: draft('Read note'), [DRAFT]: draft('Draft note'), [MARKED]: draft('Marked draft'), [TWICE]: draft('Twice answered'), [LATER]: draft('Later read') } }))
  const members = join(repo, 'data/members.yaml'); writeFileSync(members, `${readFileSync(members, 'utf8').trimEnd()}\n    handles: { git: ["${ME}"] }\n`)
  execFileSync('git', ['-C', repo, 'add', 'data'], { stdio: 'pipe' }); execFileSync('git', ['-C', repo, 'commit', '-qm', 'six drafts'], { stdio: 'pipe' })
  server = await startServer({ repo, port: 0 } as never)
  // The sitting: one traced to its source, one reviewed, two called drafts. Then the first two put forward exactly as the Hub
  // offers it, and the drafts given a public use by hand: one that says nothing of review, one that is the mark.
  const record = (slug: string) => `knowledge:${KIND}/${slug}`
  await write(sittingOps([{ record: record(TRACED), verdict: 'source-linked' }, { record: record(READ), verdict: 'reviewed' }, { record: record(DRAFT), verdict: 'draft' }, { record: record(MARKED), verdict: 'draft' }, { record: record(TWICE), verdict: 'source-linked' }, { record: record(LATER), verdict: 'draft' }], { by: 'operator', day: '2026-11-29' }))
  for (const slug of [TRACED, READ]) {
    const view = await call('GET', `/api/knowledge/entry/${KIND}/${slug}/put-forward`); expect(view.status, JSON.stringify(view.body)).toBe(200)
    offered[slug] = view.body.offered
    if (offered[slug]) await write([{ op: 'update', record: record(slug), set: Object.fromEntries((view.body.change as { field: string; after: unknown }[]).map(c => [c.field, c.after])) }])
  }
  await write([{ op: 'update', record: record(DRAFT), set: { public_use: 'ok-with-caveat' } }, { op: 'update', record: record(MARKED), set: { public_use: 'source-linked-unreviewed' } }])
  const done = await publish()
  expect(done.ok, JSON.stringify(done.report)).toBe(true)
  // The clone names an empty people file of its own (portal.people): this library's is moved under private/, as before.
  const kms = join(repo, 'kms.yaml'); const was = readFileSync(kms, 'utf8'); const now = was.replace(/^portal:\n  people: people\.yaml$/m, 'portal: { people: private/people.yaml }')
  expect(now).not.toBe(was); writeFileSync(kms, now)
  mkdirSync(join(repo, 'private'), { recursive: true }); writeFileSync(join(repo, 'private/people.yaml'), 'people: []\n')
}, 180_000)
afterAll(async () => { await server?.close(); vi.unstubAllEnvs(); if (root) rmSync(root, { recursive: true, force: true }) })

const WALL = 'portal: 2\nstarter: library\ntheme: linen\ncopy: { title: T, headline: H. }\nboards:\n  - kind: collections\n    source: { library: { own: true, limit: 50 } }\n'
const drawn = async () => Object.fromEntries((await buildWall(repo, parseWallConfig(WALL, 'x'), { fetch: (() => { throw new Error('no fetch') }) as unknown as typeof fetch })).boards.flatMap(b => b.items).map(i => [i.title, [i.meta, i.dated, i.date]]))

const BOTH = 'its record says reviewed and drafted with AI'
describe('a group’s own library on its wall', () => {
  it('only the note answered Reviewed says it was reviewed, and that it was drafted with AI; the others say unreviewed, with no day', async () => {
    expect(offered[READ] && offered[TRACED]).toBe(true)
    expect(await drawn()).toEqual({ 'Read note': [BOTH, undefined, undefined], 'Traced note': ['unreviewed', undefined, undefined], 'Marked draft': ['unreviewed', undefined, undefined] })
  })
  for (const [slug, title, first] of [[TWICE, 'Twice answered', 'traced to its source'], [LATER, 'Later read', 'a draft']] as const) {
    it(`a note the same person first called ${first}, and later read and answered Reviewed, gets there: to the wall`, async () => {
      const rec = `knowledge:${KIND}/${slug}`
      // The plan of the publish before gave the notes their ids: the group commits that before anyone saves again, or the Hub refuses.
      const git = (...a: string[]) => execFileSync('git', ['-C', repo, ...a], { stdio: 'pipe' }).toString()
      if (git('status', '--porcelain', 'data/kb').trim() !== '') { git('add', 'data/kb'); git('commit', '-qm', 'the ids the plan gave') }
      await write(sittingOps([{ record: rec, verdict: 'reviewed' }], { by: 'operator', day: '2026-11-29' }))
      expect(home()[slug]).toMatchObject({ maturity: 'reviewed', ai_assisted: true, reviewed_by: 'operator', last_reviewed: '2026-11-29' })
      const view = await call('GET', `/api/knowledge/entry/${KIND}/${slug}/put-forward`); expect(view.body.offered, JSON.stringify(view.body)).toBe(true)
      await write([{ op: 'update', record: rec, set: Object.fromEntries((view.body.change as { field: string; after: unknown }[]).map(c => [c.field, c.after])) }])
      const done = await publish(); expect(done.ok, JSON.stringify(done.report)).toBe(true)
      expect((await drawn())[title]).toEqual([BOTH, undefined, undefined])
    })
  }
  it('in a library that does not mark what is unreviewed, a draft with a public use and an earlier day of review goes out, and says unreviewed', async () => {
    const kms = join(repo, 'kms.yaml'), text = readFileSync(kms, 'utf8'); expect(text).toMatch(/unreviewed: *marked/)
    writeFileSync(kms, text.replace(/^\s*unreviewed: *marked.*\n/m, ''))
    const file = join(repo, `data/kb/${KIND}.yaml`), doc = parse(readFileSync(file, 'utf8')); doc.entries[DRAFT].last_reviewed = '2026-11-20'; writeFileSync(file, stringify(doc))
    const done = await publish(); expect(done.ok, JSON.stringify(done.report)).toBe(true)
    const api = join(repo, `public/api/${KIND}.json`), copy = JSON.parse(readFileSync(api, 'utf8')), out = copy.items.find((n: Note) => n.title === 'Draft note')
    // It is public, and since 959fdcd9 its copy carries no day of review: kms takes it out of an agent's note that is not a review.
    expect(out).toMatchObject({ maturity: 'draft' }); expect('last_reviewed' in out).toBe(false)
    // The wall's own guard, kept tested: the old day put back into the copy by hand, as a copy published before that cure has it.
    out.last_reviewed = '2026-11-20'; writeFileSync(api, JSON.stringify(copy))
    // the draft is shared with a caveat nobody wrote (LD-2026-081 item 14): its board says so, once, and not its tile
    const d = await drawn(); expect(d['Draft note']).toEqual(['unreviewed', undefined, undefined]); expect(d['Read note']).toEqual([BOTH, undefined, undefined])
  })
})
