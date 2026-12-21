// Only the answer Reviewed makes a note say reviewed (the operator, 29 Nov). A note answered "Traced to its source" and put
// forward goes out marked unreviewed, and the library's own record keeps that answer; one answered "A draft" that has a
// public use never goes out without the mark. A note answered "Reviewed" beside them does say reviewed. A real clone, the
// Hub's routes; nothing leaves the machine.
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parse, stringify } from 'yaml'
import { REAL_REPO } from '../fixtures.ts'
import { scaffold } from '../../launcher/scaffold.ts'
import { startServer, type Running } from '../../server/serve.ts'
import { bornDraft } from '../../lib/workspace/loading.mjs'
import { sittingOps } from '../../lib/workspace/review.mjs'

const ME = 'walk@rehearsal.example', KIND = 'claim-evidence', TRACED = 'traced-note', READ = 'read-note', DRAFT = 'draft-note', MARKED = 'marked-draft', LINKED = 'linked-note'
type Note = { title: string; maturity?: string; public_use?: string; last_reviewed?: string; reviewed_by?: string }
let root: string, repo: string, server: Running | null = null, published: Note[] = [], answered: Record<string, Note> = {}, plan: any = null // eslint-disable-line @typescript-eslint/no-explicit-any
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
const home = (): Record<string, Note> => parse(readFileSync(join(repo, `data/kb/${KIND}.yaml`), 'utf8')).entries
const inPublic = (title: string): Note | undefined => published.find(n => n.title === title)

beforeAll(async () => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'traced-'))); repo = join(root, 'walk-test-library')
  writeFileSync(join(root, 'gitconfig'), `[user]\n\tname = Walk rehearsal\n\temail = ${ME}\n[init]\n\tdefaultBranch = main\n`)
  vi.stubEnv('GIT_CONFIG_GLOBAL', join(root, 'gitconfig')); vi.stubEnv('GIT_CONFIG_NOSYSTEM', '1')
  vi.stubEnv('ORG_OS_ADMIN_HOME', join(root, 'state')); vi.stubEnv('ATPROTO_APP_PASSWORD', '')
  const made = await scaffold({ name: 'Walk Test Library', type: 'Project', description: 'A rehearsal.', language: 'en', license: 'MIT', library: 'plain', address: 'https://walk-test-library.example', folder: repo, operatorName: 'Walk rehearsal', email: ME }, repo, { git: true, author: true }, REAL_REPO)
  expect(made.code, made.log).toBe(0)
  // Five drafts as loading leaves them, and the member's handle, as the claim writes it.
  const draft = (title: string) => bornDraft({ title, type: KIND, claim: `${title}.` }, ['title', 'type', 'claim'])
  writeFileSync(join(repo, `data/kb/${KIND}.yaml`), stringify({ schema_version: '1.0', entries: { [TRACED]: draft('Traced note'), [READ]: draft('Read note'), [DRAFT]: draft('Draft note'), [MARKED]: draft('Marked draft'), [LINKED]: { ...draft('Linked note'), source_lineage: 'https://example.org/report' } } }))
  const members = join(repo, 'data/members.yaml'); writeFileSync(members, `${readFileSync(members, 'utf8').trimEnd()}\n    handles: { git: ["${ME}"] }\n`)
  execFileSync('git', ['-C', repo, 'add', 'data'], { stdio: 'pipe' }); execFileSync('git', ['-C', repo, 'commit', '-qm', 'four drafts'], { stdio: 'pipe' })
  server = await startServer({ repo, port: 0 } as never)
  // The sitting: one traced to its source, one reviewed, two called drafts. Then the first two put forward exactly as the Hub
  // offers it, and the drafts given a public use by hand: one that says nothing of review, one that is the mark.
  const record = (slug: string) => `knowledge:${KIND}/${slug}`
  await write(sittingOps([{ record: record(TRACED), verdict: 'source-linked' }, { record: record(READ), verdict: 'reviewed' }, { record: record(DRAFT), verdict: 'draft' }, { record: record(MARKED), verdict: 'draft' }, { record: record(LINKED), verdict: 'source-linked' }], { by: 'operator', day: '2026-11-29' }))
  answered = home()
  for (const slug of [TRACED, READ, LINKED]) {
    const view = await call('GET', `/api/knowledge/entry/${KIND}/${slug}/put-forward`); expect(view.status, JSON.stringify(view.body)).toBe(200)
    offered[slug] = view.body.offered
    if (offered[slug]) await write([{ op: 'update', record: record(slug), set: Object.fromEntries((view.body.change as { field: string; after: unknown }[]).map(c => [c.field, c.after])) }])
  }
  await write([{ op: 'update', record: record(DRAFT), set: { public_use: 'ok-with-caveat' } }, { op: 'update', record: record(MARKED), set: { public_use: 'source-linked-unreviewed' } }])
  const kmsReq = createRequire(join(REAL_REPO, 'packages/org-os-kms/src/map.mjs')); const { OPS } = kmsReq('./ops.mjs')
  // A library with no plane role publishes nothing itself (LIBRARY.md section 2): these publishes read the clone as a public plane
  // on its own (planes.regate: false), as after an export; the real canon, export and plane is L5's first case.
  const asPlane = () => ({ ...kmsReq('./config.mjs').loadKmsConfig(repo), planes: { role: 'public', canon: 'a-canon', regate: false } })
  const done = await OPS.publish.run({ dir: repo, config: asPlane(), flags: {}, deps: { env: {}, createClient: () => { throw new Error('no client') } } })
  expect(done.ok, JSON.stringify(done.report)).toBe(true)
  // And the same library with an account: what would be sent, planned and not sent.
  const k = join(repo, 'kms.yaml'); const own = readFileSync(k, 'utf8')
  writeFileSync(k, stringify({ ...parse(own), atproto: { did: 'did:plc:example', handle: 'library.example', pds: 'https://pds.example', nsid_authority: 'example.library.kb' } }))
  plan = await OPS.publish.run({ dir: repo, config: asPlane(), flags: { dry: true }, deps: { env: { ATPROTO_APP_PASSWORD: 'x' }, createClient: () => { throw new Error('no client') } } })
  writeFileSync(k, own)
  const file = join(repo, `public/api/${KIND}.json`); published = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')).items : []
}, 180_000)
afterAll(async () => { await server?.close(); vi.unstubAllEnvs(); if (root) rmSync(root, { recursive: true, force: true }) })

describe('a note put forward, in the public files', () => {
  it('answered "Reviewed": it is there, and says reviewed and when (so the others are not passing on nothing)', () => {
    expect(offered[READ]).toBe(true)
    expect(inPublic('Read note')).toMatchObject({ maturity: 'reviewed', public_use: 'reviewed-for-explanation', ai_assisted: true })
    expect(inPublic('Read note')!.last_reviewed).toBe('2026-11-29')
  })
  it('answered "Traced to its source", with a link others can open: it is there, says so, and is marked unreviewed', () => {
    expect(offered[LINKED]).toBe(true)
    expect(inPublic('Linked note')).toMatchObject({ maturity: 'source-linked', public_use: 'source-linked-unreviewed', ai_assisted: true, source_lineage: 'https://example.org/report' })
    expect(inPublic('Linked note')).not.toHaveProperty('last_reviewed')
  })
  it('answered "Traced to its source", with nothing others can open: it is there, marked unreviewed, and does not say traced', () => {
    expect(offered[TRACED]).toBe(true)
    expect(inPublic('Traced note')).toMatchObject({ maturity: 'draft', public_use: 'source-linked-unreviewed', ai_assisted: true })
  })
  it('nor does it carry a day it was reviewed: other groups’ Hubs draw that day as "reviewed 29 Nov 2026"', () => {
    expect(inPublic('Traced note')).not.toHaveProperty('last_reviewed')
  })
  it('and the library’s own record keeps the answer: only its public use changed (and the id a run gives it)', () => {
    const { public_use, id, ...now } = home()[TRACED] as Note & { id?: string }
    const { public_use: was, ...before } = answered[TRACED]!
    expect([was, public_use]).toEqual(['not-public-yet', 'source-linked-unreviewed'])
    expect(id).toBeTruthy()
    expect(now).toEqual(before)
    expect(now).toMatchObject({ maturity: 'source-linked', reviewed_by: 'operator' })
  })
})

describe('a note answered "A draft" that has a public use', () => {
  it('without the mark it does not go out, though its record names who answered', () => {
    expect(home()[DRAFT]).toMatchObject({ maturity: 'draft', reviewed_by: 'operator', public_use: 'ok-with-caveat' })
    expect(inPublic('Draft note')).toBeUndefined()
  })
  it('with the mark it goes out marked, and no day it was reviewed', () => {
    expect(inPublic('Marked draft')).toMatchObject({ maturity: 'draft', public_use: 'source-linked-unreviewed', ai_assisted: true })
    expect(inPublic('Marked draft')).not.toHaveProperty('last_reviewed')
  })
})

describe('a library with an account, reviewed in the Hub', () => {
  it('its plan is made: the review’s day is a text, as kms’s records have it, and every note that may go out is in it', () => {
    expect(plan.report.errors ?? []).toEqual([])
    expect(plan.ok).toBe(true)
    expect(plan.report.atproto).toMatchObject({ status: 'planned', created: published.length })
    expect(published).toHaveLength(4)
  })
})
