import { describe, it, expect, vi } from 'vitest'
import { appendFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { WebSocket } from 'ws'
import { createApp } from '../../server/app.ts'
import { startServer } from '../../server/serve.ts'
import { mountFederation } from '../../server/federation/routes.ts'
import { fileLoosens, heldFileErrors } from '../../server/workspace/files.ts'
import { diffFor, fileLevels, mayReadWhole, viewerReader } from '../../server/workspace/reads.ts'
import { checkVisibilityPolicy, filesLoosen } from '../../lib/visibility.mjs'
import { GENERATED_SOURCES } from '../../server/proposals/generated.ts'
import { JobStore } from '../../server/state.ts'
import { validateRepo } from '../../lib/data-validate.mjs'
import { HUB, ID, MAIL, MAINTAINED, cookieFor, house, missing } from './file-reads.fixtures.ts'
import {
  ALL_READ, ANCHOR, DEC, DOC79, JOB, KM, LISTED, LOG, ONE_KEPT, WK, hosted, put, settled, theLead, theSteward, viewer, world, type Hosted,
} from './file-reads.079.fixtures.ts'

// org-os 0.7.9: the files rule reaches DECISIONS.md, .well-known/** and the other files outside data/ every member reads, by
// name only; and .well-known/**, which is generated from data/**, is read whole only by a member the `files` section admits
// to every data/** level. Synthetic values only.

/** What each server's jobs tell it: a job's start, its output and its end, as the executor says them. */
const executors = vi.hoisted(() => [] as { started: (job: unknown) => void; output: (job: unknown, chunk: string) => void; finished: (job: unknown) => void }[])
vi.mock('../../server/operations/executor.ts', async original => {
  const m = await original<typeof import('../../server/operations/executor.ts')>()
  return { ...m, LocalExecutor: class extends m.LocalExecutor {
    constructor(...a: ConstructorParameters<typeof m.LocalExecutor>) { super(...a); executors.push(a[2] as never) }
  } }
})

const file = (path: string) => `/api/files?path=${encodeURIComponent(path)}`
const json = async (r: Response | Promise<Response>) => (await r).json() as Promise<any>
const rowsOf = async (h: Hosted, cookie: string) => Object.fromEntries((await json(h.ask('/api/editors', cookie))).map((r: { pattern: string; readable: boolean }) => [r.pattern, r.readable]))

describe('a Node Lead, where both paths are listed at role:steward', () => {
  it('reads neither, answered as for a path no rule governs, and still reads IDENTITY.md and a page', async () => {
    const h = await hosted(world(LISTED))
    for (const path of ['DECISIONS.md', '.well-known/dao.json', '.well-known/not-there.json']) {
      const res = await h.ask(file(path), h.lead)
      expect([path, res.status, await res.json()]).toEqual([path, 404, missing(path)])
    }
    for (const path of ['IDENTITY.md', 'pages/how-we-decide.md', 'federation.yaml']) expect([path, (await h.ask(file(path), h.lead)).status]).toEqual([path, 200])
    expect(await (await h.ask(file('DECISIONS.md'), h.steward)).text()).toContain(DEC)
    expect(await (await h.ask(file('.well-known/dao.json'), h.steward)).text()).toContain(WK)
  })
  it('is told so by /api/editors', async () => {
    const h = await hosted(world(LISTED))
    const lead = await rowsOf(h, h.lead), steward = await rowsOf(h, h.steward)
    expect([lead['DECISIONS.md'], lead['.well-known/**'], lead['IDENTITY.md'], lead['pages/**']]).toEqual([false, false, true, true])
    expect([steward['DECISIONS.md'], steward['.well-known/**']]).toEqual([true, true])
  })
  it('is given nothing of either file by any GET route the hosted server mounts', async () => {
    const h = await hosted(world(LISTED))
    expect(await sweep(h, h.lead, [DEC, WK, KM, LOG])).toEqual([])
    // The control: the same sweep finds them for a Steward, so it asks the routes that hold them.
    const seen = (await sweep(h, h.steward, [DEC, WK, KM, LOG])).join('\n')
    for (const route of ['/api/governance', `/api/governance/decisions/${ANCHOR}`, '/api/files', '/api/knowledge', `/api/jobs/${JOB}`, '/api/resources']) expect(seen).toContain(route)
  }, 240_000)
})

describe('.well-known/** with nothing listed for it', () => {
  it('is kept from a member one data file is kept from, and DECISIONS.md is not', async () => {
    const h = await hosted(world(ONE_KEPT))
    const res = await h.ask(file('.well-known/dao.json'), h.lead)
    expect([res.status, await res.json()]).toEqual([404, missing('.well-known/dao.json')])
    expect((await rowsOf(h, h.lead))['.well-known/**']).toBe(false)
    expect((await h.ask(file('DECISIONS.md'), h.lead)).status).toBe(200)
    expect((await h.ask(file('.well-known/dao.json'), h.steward)).status).toBe(200)
  })
  it('is given by no GET route to that member', async () => {
    const h = await hosted(world(ONE_KEPT))
    expect(await sweep(h, h.lead, [WK, LOG])).toEqual([])
  }, 240_000)

  const may = (files: unknown, v: { hubRoles: string[] }, path = '.well-known/dao.json') => {
    const repo = world(null)
    put(repo, 'data/visibility.yaml', `visibility: ${JSON.stringify({ files })}\n`)
    return fileLevels(repo, viewer('x', ...v.hubRoles))(path)
  }
  const both = { hubRoles: ['steward', 'node-lead'] }, steward = { hubRoles: ['steward'] }, lead = { hubRoles: ['node-lead'] }
  it('asks for every level of the section: its default and each listed path', () => {
    expect(may({ default: 'role:steward' }, lead)).toBe(false)
    expect(may({ default: 'role:steward', paths: { 'data/tasks.yaml': 'role:node-lead' } }, steward)).toBe(false)
    expect(may({ default: 'role:steward', paths: { 'data/tasks.yaml': 'role:node-lead' } }, lead)).toBe(false)
    expect(may({ default: 'role:steward', paths: { 'data/tasks.yaml': 'role:node-lead' } }, both)).toBe(true)
  })
  it('a level listed for it adds to that, and never opens it', () => {
    expect(may({ default: 'role:steward', paths: { '.well-known/**': 'members' } }, lead)).toBe(false)
    expect(may({ default: 'members', paths: { '.well-known/**': 'role:steward' } }, lead)).toBe(false)
    expect(may({ default: 'members', paths: { '.well-known/**': 'role:steward', '.well-known/dao.json': 'members' } }, lead)).toBe(true)
    expect(may({ default: 'members', paths: { '.well-known/dao.json': 'role:steward' } }, lead, '.well-known/members.json')).toBe(true)
  })
  it('asks, too, for the level each file outside data/ it is made from is listed at; one not listed asks nothing', async () => {
    const named = GENERATED_SOURCES.filter(s => !s.endsWith('/'))
    expect(named).toEqual(['federation.yaml'])
    for (const source of named) {
      const files = { default: 'members', paths: { [source]: 'role:steward' } }
      expect([source, may(files, lead), may(files, steward), may(files, lead, '.well-known/members.json')]).toEqual([source, false, true, false])
      // Not what knowledge.json is made from, so it is read as before.
      expect([source, may(files, lead, '.well-known/knowledge.json')]).toEqual([source, true])
    }
    expect(may({ default: 'members' }, lead)).toBe(true)
    expect(may({ default: 'members', paths: { 'IDENTITY.md': 'role:steward', 'DECISIONS.md': 'role:steward', 'pages/**': 'role:steward' } }, lead)).toBe(true)
    // By the routes: the file, the table and the live build answer alike.
    const h = await hosted(world('  files:\n    default: members\n    paths: { federation.yaml: "role:steward" }\n'))
    for (const path of [file('.well-known/dao.json'), '/api/standards']) expect([path, (await h.ask(path, h.lead)).status, (await h.ask(path, h.steward)).status]).toEqual([path, 404, 200])
    expect([(await rowsOf(h, h.lead))['.well-known/**'], (await rowsOf(h, h.steward))['.well-known/**']]).toEqual([false, true])
  })
  it('knowledge.json, whose sources are known, asks for theirs alone: the canon, and the two data files the standards build makes it from', () => {
    const km = '.well-known/knowledge.json'
    const open = { 'data/kb/**': 'members', 'data/knowledge-manifest.yaml': 'members', 'data/sources.yaml': 'members' }
    expect(may({ default: 'role:steward', paths: open }, lead, km)).toBe(true)
    expect(may({ default: 'role:steward', paths: open }, lead)).toBe(false)
    for (const kept of Object.keys(open)) expect([kept, may({ default: 'members', paths: { [kept]: 'role:steward' } }, lead, km)]).toEqual([kept, false])
    expect(may({ default: 'members', paths: { 'data/finances.yaml': 'role:steward' } }, lead, km)).toBe(true)
    // A level listed for it, or for its folder, narrows it all the same.
    for (const key of [km, '.well-known/**']) expect(may({ default: 'role:steward', paths: { ...open, [key]: 'role:steward' } }, lead, km)).toBe(false)
  })
  describe('the Knowledge page: each fact it takes from knowledge.json at its own level', () => {
    /** Every knowledge read of the Node Lead, a section's paths over `default: role:steward`; null: no section. */
    const page = async (paths: string[] | null, change: (repo: string) => void = () => {}) => {
      const repo = world(paths && `  files:\n    default: role:steward\n    paths:\n${paths.map(l => `      ${l}\n`).join('')}`)
      change(repo)
      const h = await hosted(repo), out: Record<string, any> = {}
      for (const path of ['/api/knowledge', '/api/knowledge/plan', '/api/knowledge/entry/encyclopedia-entry/living-mulch', '/api/knowledge/entry/encyclopedia-entry/living-mulch/preview']) {
        out[path] = JSON.parse(settled(repo, await (await h.ask(path, h.lead)).text()))
      }
      delete out['/api/knowledge'].runs // what a run printed is its own rule, tested below
      return { read: out, file: (await h.ask(file('.well-known/knowledge.json'), h.lead)).status }
    }
    const CANON = 'data/kb/**: members', SOURCES = 'data/sources.yaml: members', MANIFEST = 'data/knowledge-manifest.yaml: members'
    /** Three sources in the file; without it, the canon holds one source-system entry. */
    const facts = (p: { read: Record<string, any> }) => { const k = p.read['/api/knowledge']; return [k.did, k.sentence, k.counts.sources] }
    const DID = `did:plc:${KM.toLowerCase()}`, SAID = `${KM} about`

    it('the canon alone: the page as with no section, less the count of sources; the file is not read whole', async () => {
      const open = await page(null), canon = await page([CANON])
      expect(facts(open)).toEqual([DID, SAID, 3])
      expect(canon.read['/api/knowledge'].counts.sources).toBeNull()
      open.read['/api/knowledge'].counts.sources = null
      expect(canon.read).toEqual(open.read)
      expect([open.file, canon.file]).toEqual([200, 404])
    }, 60_000)
    it('the canon and data/sources.yaml: the page exactly as with no section; the file is not read whole without the third', async () => {
      const open = await page(null), two = await page([CANON, SOURCES]), three = await page([CANON, SOURCES, MANIFEST])
      expect(two.read).toEqual(open.read)
      expect(three.read).toEqual(open.read)
      expect([two.file, three.file]).toEqual([404, 200])
    }, 60_000)
    it('a level listed for the file or its folder closes the did and the description, and what decides a peer by that did', async () => {
      for (const key of ['.well-known/**', '.well-known/knowledge.json']) {
        expect([key, facts(await page([CANON, SOURCES, MANIFEST, `${key}: role:steward`]))]).toEqual([key, [null, null, 3]])
        expect([key, facts(await page([CANON, `${key}: role:steward`]))]).toEqual([key, [null, null, null]])
      }
    }, 60_000)
    it('no file: who may not read data/sources.yaml is given no count, never the canon\'s own', async () => {
      const gone = (repo: string) => rmSync(join(repo, '.well-known/knowledge.json'))
      expect(facts(await page([CANON, SOURCES], gone))).toEqual([null, null, 1])
      expect(facts(await page([CANON], gone))).toEqual([null, null, null])
    }, 60_000)
    it('the did decides an entry\'s origin for who reads the canon', async () => {
      const own = (p: { read: Record<string, any> }) => [
        p.read['/api/knowledge'].lanes.flatMap((l: any) => l.rows).find((r: any) => r.slug === 'seed-saving').peer,
        p.read['/api/knowledge/entry/encyclopedia-entry/living-mulch/preview'].entry.related.find((r: any) => r.slug === 'seed-saving').peer]
      const peer = (repo: string) => put(repo, '.well-known/knowledge.json', JSON.stringify({ did: 'did:plc:hillsidepeer' }))
      expect(own(await page([CANON], peer))).toEqual([null, null])
      expect(own(await page([CANON, '.well-known/**: role:steward'], peer))).not.toContain(null)
    }, 60_000)
    it('a public plane that is the repository: when it was written is told to who reads the canon', async () => {
      const plane = (repo: string) => put(repo, 'kms.yaml', 'instance: Example Commons\nadapter: repo-data\ntarget: "."\npublish: { static_dir: "." }\n')
      const last = async (paths: string[]) => (await page(paths, plane)).read['/api/knowledge'].plane.lastRun
      expect(await last([CANON])).not.toBeNull()
      expect(await last([CANON, '.well-known/**: role:steward'])).toBeNull()
    }, 60_000)
  })
  it('fails closed: a level that cannot be read, a section left empty, a key by hand inside the canon', () => {
    expect(may({ default: 'members', paths: { 'data/tasks.yaml': 'stewards' } }, both)).toBe(false)
    expect(may(null, both)).toBe(false)
    expect(may({ default: 'members', paths: { 'data/kb/claim.yaml': 'role:steward' } }, lead)).toBe(false)
  })
})

describe('each reader, one at a time (READERS.md)', () => {
  it('governance: no row of DECISIONS.md, and an entry answered as one that is not there', async () => {
    const h = await hosted(world(LISTED))
    const where = async (cookie: string) => (await json(h.ask('/api/governance', cookie))).decisions.map((d: { where: string }) => d.where)
    expect(await where(h.lead)).not.toContain('DECISIONS.md')
    expect(await where(h.steward)).toContain('DECISIONS.md')
    const there = await h.ask(`/api/governance/decisions/${ANCHOR}`, h.lead), not = await h.ask('/api/governance/decisions/nope', h.lead)
    expect([there.status, (await there.text()).replaceAll(ANCHOR, 'nope')]).toEqual([404, await not.text()])
  })
  it('sources: a file kept from the asker is not counted', async () => {
    const h = await hosted(world(LISTED))
    const count = async (cookie: string) => (await json(h.ask('/api/sources', cookie)))[0].supplies.find((s: { what: string }) => s.what === 'other governed files').count
    // DECISIONS.md, .well-known/dao.json and .well-known/knowledge.json.
    expect(await count(h.steward) - await count(h.lead)).toBe(3)
  })
  it('the commons: its did and its sentence as when knowledge.json is absent, and its count of sources by data/sources.yaml\'s level', async () => {
    const h = await hosted(world(LISTED))
    const seen = async (cookie: string) => { const k = await json(h.ask('/api/knowledge', cookie)); return [k.configured, k.did, k.sentence, k.counts.sources] }
    expect(await seen(h.steward)).toEqual([true, `did:plc:${KM.toLowerCase()}`, `${KM} about`, 3])
    expect(await seen(h.lead)).toEqual([true, null, null, 3])
  })
  it('the commons: the did of knowledge.json does not decide an entry\'s origin on its preview', async () => {
    const repo = world(LISTED)
    put(repo, '.well-known/knowledge.json', JSON.stringify({ did: 'did:plc:hillsidepeer' }))
    const h = await hosted(repo)
    const own = async (cookie: string) => (await json(h.ask('/api/knowledge', cookie))).lanes.flatMap((l: any) => l.rows).find((r: any) => r.slug === 'seed-saving').peer
    expect(await own(h.steward)).toBeNull()
    expect(await own(h.lead)).not.toBeNull()
    // And on the preview of the entry that cites it.
    const cited = async (cookie: string) => (await json(h.ask('/api/knowledge/entry/encyclopedia-entry/living-mulch/preview', cookie))).entry.related.find((r: any) => r.slug === 'seed-saving').peer
    expect(await cited(h.steward)).toBeNull()
    expect(await cited(h.lead)).not.toBeNull()
  })
  it('the commons whose public plane is the repository: whether knowledge.json is there, and its age', async () => {
    const repo = world(LISTED)
    put(repo, 'kms.yaml', 'instance: Example Commons\nadapter: repo-data\ntarget: "."\npublish: { static_dir: "." }\n')
    const h = await hosted(repo)
    const last = async (cookie: string) => { const k = await json(h.ask('/api/knowledge', cookie)); return [k.plane.lastRun === null, k.files.at(-1).state === 'not written yet'] }
    expect(await last(h.steward)).toEqual([false, false])
    expect(await last(h.lead)).toEqual([true, true])
  })
  it('standards: the live build of the same files is kept as the folder is, before a record is read', async () => {
    const h = await hosted(world(LISTED))
    const res = await h.ask('/api/standards', h.lead)
    expect([res.status, await res.json()]).toEqual([404, { error: 'Not found.' }])
    expect(Object.keys((await json(h.ask('/api/standards', h.steward))).files)).toContain('dao.json')
    // An organization none can be built for: what is missing is not said either.
    const repo = world(LISTED)
    put(repo, 'federation.yaml', 'identity:\n  name: "Example Org"\n  type: "Organization"\n')
    const none = await hosted(repo)
    expect((await none.ask('/api/standards', none.lead)).status).toBe(404)
    expect((await none.ask('/api/standards', none.steward)).status).toBe(409)
    // One file of it kept is the preview kept: it is one answer.
    const one = await hosted(world('  files:\n    default: members\n    paths: { ".well-known/dao.json": "role:steward" }\n'))
    expect((await one.ask('/api/standards', one.lead)).status).toBe(404)
    expect((await one.ask('/api/standards', one.steward)).status).toBe(200)
  })
  it('jobs: what a job printed is given to who reads every file; everyone else sees its row', async () => {
    for (const files of [LISTED, ONE_KEPT]) {
      const h = await hosted(world(files))
      for (const path of [`/api/jobs/${JOB}`, '/api/jobs', '/api/knowledge']) {
        const lead = await (await h.ask(path, h.lead)).text()
        expect(lead).toContain(JOB)
        for (const s of [DEC, WK, LOG]) expect(lead).not.toContain(s)
        expect(await (await h.ask(path, h.steward)).text()).toContain(LOG)
      }
      expect((await json(h.ask(`/api/jobs/${JOB}`, h.lead))).job).toMatchObject({ label: 'Publish', status: 'failed', created: '2026-11-18T09:30:00.000Z', exitCode: 1 })
    }
  })
  it('the WebSocket: a job\'s output is told to who reads every file; everyone else hears it started and ended', async () => {
    const h = await hosted(world(ONE_KEPT))
    const lead = await listen(h, h.lead), steward = await listen(h, h.steward)
    try {
      await new Promise(r => setTimeout(r, 300))
      const job = { ...new JobStore(h.repo).get(JOB)! }
      const run = executors.at(-1)!
      run.started(job); run.output(job, LOG); run.finished(job)
      for (let i = 0; i < 100 && (steward.raw.length < 3 || lead.raw.length < 2); i++) await new Promise(r => setTimeout(r, 25))
      await new Promise(r => setTimeout(r, 200))
      expect(steward.heard.filter(t => t.startsWith('job-'))).toEqual(['job-started', 'job-output', 'job-finished'])
      expect(steward.raw.join()).toContain(LOG)
      expect(lead.heard.filter(t => t.startsWith('job-'))).toEqual(['job-started', 'job-finished'])
      expect(lead.raw.join()).toContain(JOB)
      for (const s of [LOG, WK]) expect(lead.raw.join()).not.toContain(s)
    } finally { lead.ws.close(); steward.ws.close() }
  }, 60_000)
  it('the map: the doctor\'s finding to who reads every file, its count to everyone; a module\'s failing check by its path', async () => {
    const h = await hosted(world(LISTED))
    const card = async (cookie: string, id: string) => (await json(h.ask('/api/resources', cookie))).find((n: { id: string }) => n.id === id)
    const self = async (cookie: string) => (await json(h.ask('/api/resources', cookie))).find((n: any) => n.facts?.self === true)
    expect((await self(h.steward)).attention.text).toContain(WK)
    expect((await self(h.lead)).attention.text).toBe('The doctor found 1 blocker(s) when this instance was opened.')
    expect((await card(h.steward, 'module:publishing')).facts.failing).toEqual(['.well-known/absent.json missing', 'data/absent.yaml missing'])
    expect((await card(h.lead, 'module:publishing')).facts.failing).toEqual(['data/absent.yaml missing'])
    expect((await card(h.lead, 'module:publishing')).attention.text).toBe('check fails: data/absent.yaml missing')
    const one = await hosted(world(ONE_KEPT))
    const found = async (cookie: string) => (await json(one.ask('/api/resources', cookie))).find((n: any) => n.facts?.self === true).attention.text
    expect([await found(one.lead), (await found(one.steward)).includes(WK)]).toEqual(['The doctor found 1 blocker(s) when this instance was opened.', true])
  })
  it('the WebSocket: decisions-changed is not told to a member kept from DECISIONS.md', async () => {
    const repo = world(LISTED)
    const h = await hosted(repo)
    const lead = await listen(h, h.lead), steward = await listen(h, h.steward)
    try {
      await new Promise(r => setTimeout(r, 500))
      appendFileSync(join(repo, 'DECISIONS.md'), '\n')
      for (let i = 0; i < 240 && !steward.heard.includes('decisions-changed'); i++) await new Promise(r => setTimeout(r, 25))
      expect(steward.heard).toContain('decisions-changed')
      await new Promise(r => setTimeout(r, 300))
      expect(lead.heard).not.toContain('decisions-changed')
    } finally { lead.ws.close(); steward.ws.close() }
  }, 60_000)
  it('the join policy: a decision only DECISIONS.md holds is no decision to an asker kept from it', async () => {
    const repo = world(LISTED, `schema_version: "2.0"\ngovernance:\n  model: "steward-council"\n  roles:\n    maintainer: { members: ["${ID.steward}", "${ID.member}"] }\n`)
    const h = await house(repo, { writes: true, hosted: false, doc: DOC79, mount: (a, ctx) => mountFederation(a, { repo, withLock: ctx.withLock, fetch: async () => { throw new Error('no network') } }) })
    const join_ = (cookie: string, decision: string) => h.app.request('http://localhost:4680/api/federation/join',
      { method: 'POST', headers: { host: 'localhost:4680', origin: 'http://localhost:4680', 'content-type': 'application/json', cookie }, body: JSON.stringify({ policy: 'open', decision }) })
    const member = await cookieFor(h, MAIL.member), steward = await cookieFor(h, MAIL.steward)
    const there = await join_(member, 'LD-2026-901'), not = await join_(member, 'LD-2026-902')
    const said = await not.text()
    expect(said).toContain("isn't a decision")
    expect([there.status, (await there.text()).replaceAll('901', '902')]).toEqual([not.status, said])
    expect(await (await join_(steward, 'LD-2026-901')).text()).not.toContain("isn't a decision")
  })
  it('a ledger that cannot be read as YAML is given whole only to who reads every file', () => {
    const repo = world(LISTED)
    put(repo, 'data/proposals.yaml', `proposals: [ { ops: [ { op: file, path: DECISIONS.md, text: "${DEC}" }\n`)
    expect(mayReadWhole(repo, viewerReader(repo, theLead), 'data/proposals.yaml')).toBe(false)
    expect(mayReadWhole(repo, viewerReader(repo, theSteward), 'data/proposals.yaml')).toBe(true)
    put(repo, 'data/visibility.yaml', 'visibility: {}\n')
    expect(mayReadWhole(repo, viewerReader(repo, theLead), 'data/proposals.yaml')).toBe(true)
  })
  it('a proposal\'s diff loses the sections of both paths', () => {
    const repo = world(LISTED)
    const section = (p: string, text: string) => `diff --git a/${p} b/${p}\n--- a/${p}\n+++ b/${p}\n@@ -1 +1 @@\n-x\n+${text}\n`
    const diff = section('DECISIONS.md', DEC) + section('.well-known/dao.json', WK) + section('IDENTITY.md', 'open')
    expect(diffFor(diff, viewerReader(repo, theLead))).toBe(section('IDENTITY.md', 'open'))
    expect(diffFor(diff, viewerReader(repo, theSteward))).toBe(diff)
  })
})

describe('writes', () => {
  it('a write naming a listed path the asker may not read is refused in the words of an ungoverned one', async () => {
    const repo = world('  files:\n    default: members\n    paths: { IDENTITY.md: "role:steward" }\n')
    const op = { op: 'file' as const, path: 'IDENTITY.md', text: '# x\n', base: null }
    expect(await heldFileErrors(repo, [op], viewerReader(repo, theLead))).toEqual([{ record: 'IDENTITY.md', field: 'path', message: 'IDENTITY.md is not a governed file, so it has no editor here. Nothing was staged.' }])
    expect(await heldFileErrors(repo, [op], viewerReader(repo, theSteward))).toEqual([])
  })
})

describe('the person at the machine', () => {
  it('reads both paths, and every reader of them, whatever the section says', async () => {
    const repo = world(LISTED)
    const app = createApp(repo)
    expect(await (await app.request(file('DECISIONS.md'))).text()).toContain(DEC)
    expect(await (await app.request(file('.well-known/dao.json'))).text()).toContain(WK)
    const server = await startServer({ repo, port: 0, fetch: async () => { throw new Error('no network') } })
    try {
      const ask = async (path: string) => (await server.app.request(`http://127.0.0.1:${server.port}${path}`, { headers: { host: `127.0.0.1:${server.port}` } })).text()
      for (const path of ['/api/governance', `/api/governance/decisions/${ANCHOR}`, `/api/jobs/${JOB}`]) expect([path, (await ask(path)).includes(DEC)]).toEqual([path, true])
      for (const path of ['/api/knowledge', '/api/resources', '/api/jobs']) expect([path, (await ask(path)).includes(WK)]).toEqual([path, true])
      expect(await ask('/api/standards')).toContain('dao.json')
      expect((JSON.parse(await ask('/api/editors')) as { readable: boolean }[]).every(r => r.readable)).toBe(true)
    } finally { await server.close() }
  }, 60_000)
})

describe('the check', () => {
  const ctx = { registries: [], roles: [], tree: null }
  const said = (paths: Record<string, string>, more = {}) => checkVisibilityPolicy({ visibility: { files: { default: 'role:steward', paths } } }, { ...ctx, ...more })
  it('accepts, by name, a governed path outside data/ every member reads', () => {
    for (const path of ['DECISIONS.md', '.well-known/**', '.well-known/dao.json', 'IDENTITY.md', 'federation.yaml', 'federation/**', 'federation/outgoing/**', 'pages/**', 'pages/how-we-decide.md']) {
      expect([path, said({ [path]: 'role:steward' })]).toEqual([path, []])
    }
  })
  it('the validator and its schema take the same paths, whole', () => {
    const errors = (paths: string) => {
      const repo = world(null)
      const errorsOf = () => (validateRepo(repo) as { file?: string; level: string }[]).filter(p => p.file === 'data/visibility.yaml' && p.level === 'error').length
      put(repo, 'data/visibility.yaml', `visibility:\n  files:\n    default: role:steward\n    paths: { ${paths} }\n`)
      return errorsOf()
    }
    expect(errors('DECISIONS.md: "role:steward", .well-known/**: "role:steward", IDENTITY.md: members, federation.yaml: members, federation/**: members, pages/**: members, data/tasks.yaml: members')).toBe(0)
    for (const path of ['memory/**', 'README.md']) expect([path, errors(`${path}: members`) > 0]).toEqual([path, true])
  }, 30_000)
  it('refuses a path its deciders read, in a sentence that says why', () => {
    for (const path of ['memory/**', 'memory/2026-11-01.md', 'MEMORY.md', 'HEARTBEAT.md', 'docs/plans/**', 'docs/agent-plans/plan-a.md']) {
      expect([path, said({ [path]: 'role:steward' })]).toEqual([path, [{ level: 'error', path: `visibility.files.paths.${path}`, message: 'this is read by those who decide it, by the workspace rule: a path has one rule, so it is not listed here' }]])
    }
  })
  it('refuses public, a path no rule governs, and a key that would govern nothing', () => {
    expect(said({ 'DECISIONS.md': 'public' })).toHaveLength(1)
    for (const path of ['README.md', '.well-known', 'docs/**', '**', 'pages/*', './pages/x.md', 'pages//x.md', 'pages/../data/x.yaml', 'DECISIONS.md/', 'decisions.md']) {
      expect([path, said({ [path]: 'role:steward' }).map(p => p.level)]).toEqual([path, ['error']])
    }
  })
  it('a deciders\' path listed by hand all the same keeps its own rule', () => {
    const repo = world('  files:\n    default: members\n    paths: { "memory/**": members, "MEMORY.md": "role:node-lead" }\n')
    const may = viewerReader(repo, theLead)
    expect([may('memory/2026-11-01.md'), may('MEMORY.md')]).toEqual([false, false])
  })
  it('warns when the level on DECISIONS.md admits nobody who ratifies, and only then', () => {
    const warned = (level: string, ratifiers: unknown) => said({ 'DECISIONS.md': level }, { ratifiers }).filter(p => p.level === 'warn' && p.path === 'visibility.files.paths.DECISIONS.md' && /ratif/.test(p.message)).length
    const person = (...hubRoles: string[]) => ({ hats: [], hubRoles })
    expect(warned('role:node-lead', [person('steward'), person('network-member')])).toBe(1)
    expect(warned('role:steward', [person('steward'), person('network-member')])).toBe(0)
    expect(warned('members', [person()])).toBe(0)
    // What is not known is not said.
    expect(warned('role:steward', [{ hats: [], hubRoles: null }])).toBe(0)
    expect(warned('role:steward', undefined)).toBe(0)
  })
  it('warns when the levels keep .well-known/** from the Role the default names, or from every Role', () => {
    const warned = (files: unknown) => checkVisibilityPolicy({ visibility: { files } }, ctx).filter(p => p.path === 'visibility.files' && p.level === 'warn').length
    expect(warned({ default: 'role:steward', paths: { 'data/tasks.yaml': 'role:node-lead' } })).toBe(1)
    expect(warned({ default: 'role:steward', paths: { '.well-known/**': 'role:node-lead' } })).toBe(1)
    expect(warned({ default: 'members', paths: { 'data/tasks.yaml': 'role:node-lead', 'data/finances.yaml': 'role:steward' } })).toBe(1)
    for (const fine of [{ default: 'role:steward' }, { default: 'role:steward', paths: { 'data/tasks.yaml': 'members', '.well-known/**': 'members' } }, { default: 'members', paths: { 'data/finances.yaml': 'role:steward' } }]) expect(warned(fine)).toBe(0)
  })
  it('the validator warns where the repository alone says it: deciders by a hat, a level no hat holds', () => {
    const hat = `eip155:10:0x${'0000000a'.padEnd(64, '0')}`
    const repo = world('  files:\n    default: members\n    paths: { DECISIONS.md: "role:steward" }\n', `schema_version: "2.0"\ngovernance:\n  model: "steward-council"\n  roles:\n    council: { hat: "${hat}" }\n  rules:\n    - { id: everything, applies_to: [all], propose: council, decide: { by: council, method: approve, count: 1 } }\n`)
    const warned = (validateRepo(repo) as { file?: string; path: string; level: string }[]).filter(p => p.file === 'data/visibility.yaml' && p.level === 'warn')
    expect(warned.map(p => p.path)).toEqual(['visibility.files.paths.DECISIONS.md'])
  })
  it('the Governance page says it to who may read the policy, from the Roles the house holds', async () => {
    const problems = async (h: Hosted, cookie: string) => (await json(h.ask('/api/governance', cookie))).problems.filter((p: string) => /ratif/.test(p))
    const decided = `${MAINTAINED}  rules:\n    - { id: everything, applies_to: [all], propose: maintainer, decide: { by: maintainer, method: approve, count: 1 } }\n`
    const none = await hosted(world('  files:\n    default: role:steward\n    paths: { DECISIONS.md: "role:node-lead" }\n', decided))
    expect(await problems(none, none.steward)).toHaveLength(1)
    // A Node Lead who reads the governance and not the policy is not told of it.
    const apart = await hosted(world('  files:\n    default: members\n    paths: { DECISIONS.md: "role:node-lead", data/visibility.yaml: "role:steward" }\n', decided))
    expect(await problems(apart, apart.steward)).toHaveLength(1)
    expect(await problems(apart, apart.lead)).toEqual([])
    const fine = await hosted(world(LISTED, decided))
    expect(await problems(fine, fine.steward)).toEqual([])
  })
})

describe('publication: what loosens', () => {
  const doc = (files: unknown) => ({ visibility: files === undefined ? {} : { files } })
  const loosens = (was: unknown, now: unknown) => filesLoosen(doc(was), doc(now))
  const S = 'role:steward', N = 'role:node-lead'
  it('removing or widening a level outside data/ is one; adding or narrowing one is not', () => {
    for (const path of ['DECISIONS.md', 'IDENTITY.md', 'pages/**', '.well-known/**', '.well-known/dao.json']) {
      const at = (level?: string) => ({ default: 'members', paths: level ? { [path]: level } : {} })
      expect([path, loosens(at(S), at()), loosens(at(S), at('members')), loosens(at(S), at(N))]).toEqual([path, true, true, true])
      expect([path, loosens(at(), at(S)), loosens(at('members'), at(S)), loosens(at(S), at(S))]).toEqual([path, false, false, false])
      expect([path, loosens(at(S), undefined)]).toEqual([path, true])
    }
  })
  it('widening a folder is one, whatever path in it is listed beside it', () => {
    for (const folder of ['pages', 'federation', '.well-known', 'data/notes']) {
      for (const name of ['x.yaml', 'x', 'x.md', 'unlisted.yaml', 'unlisted.json']) {
        const at = (level: string) => ({ default: 'members', paths: { [`${folder}/**`]: level, [`${folder}/${name}`]: S } })
        expect([folder, name, loosens(at(S), at('members')), loosens(at('members'), at(S)), loosens(at(S), at(S))]).toEqual([folder, name, true, false, false])
      }
    }
  })
  it('a level that held knowledge.json alone above its sources is one of them', () => {
    const paths = { 'data/kb/**': 'members', 'data/knowledge-manifest.yaml': 'members', 'data/sources.yaml': 'members' }
    expect(loosens({ default: S, paths: { ...paths, '.well-known/**': S } }, { default: S, paths })).toBe(true)
  })
  it('the edit of data/visibility.yaml is then of the publication class', () => {
    const repo = world(LISTED)
    const edit = (files: string) => fileLoosens(repo, { op: 'file', path: 'data/visibility.yaml', text: `visibility:\n  collections:\n    projects: { default: public }\n${files}`, base: null })
    expect(edit(LISTED.replace('      DECISIONS.md: role:steward\n', ''))).toBe(true)
    expect(edit(LISTED)).toBe(false)
    const pages = (level: string) => `  files:\n    default: members\n    paths:\n      pages/**: ${level}\n      pages/x.yaml: role:steward\n`
    put(repo, 'data/visibility.yaml', `visibility:\n  collections:\n    projects: { default: public }\n${pages('role:steward')}`)
    expect(edit(pages('members'))).toBe(true)
    expect(edit(pages('role:steward'))).toBe(false)
  })
})

describe('an instance this release does not change', () => {
  // The answers below were recorded with 0.7.8's code (the snapshot was committed before the change was made).
  const PATHS = ['/api/editors', file('DECISIONS.md'), file('.well-known/dao.json'), file('IDENTITY.md'), file('pages/how-we-decide.md'), file('memory/2026-11-01.md'),
    '/api/governance', `/api/governance/decisions/${ANCHOR}`, '/api/governance/decisions/nope', '/api/sources', '/api/knowledge', '/api/knowledge/plan',
    '/api/knowledge/entry/resource/seed-saving', '/api/knowledge/entry/resource/seed-saving/preview', '/api/standards', '/api/jobs', `/api/jobs/${JOB}`, '/api/resources', '/api/registries', '/api/proposals']
  for (const [name, files] of [['no files section', null], ['a section every member passes, with no new line', ALL_READ]] as const) {
    it(`${name}: every answer of a changed route is 0.7.8's, byte for byte`, async () => {
      const repo = world(files)
      const h = await hosted(repo)
      const answers: Record<string, string> = {}
      for (const [who, cookie] of [['node lead', h.lead], ['steward', h.steward], ['nobody', undefined]] as const) {
        for (const path of PATHS) { const r = await h.ask(path, cookie); answers[`${who} ${path}`] = `${r.status} ${settled(repo, await r.text())}` }
      }
      expect(answers).toMatchSnapshot()
    }, 120_000)
  }
})

describe('a listed path that keeps no file is said, and stops nothing', () => {
  /** Under data/, a name no file can have as it is written. */
  const NEVER = ['data/*.yaml', 'data/*', 'data/', 'data//finances.yaml', 'data/./finances.yaml', 'data/finances', 'data/finances.yaml ', 'data/notes /a.yaml', 'data/notes/*', 'data/no*tes/**', 'data//notes/**', 'data/notes\\a.yaml', 'data/notes/']
  const CAN = ['data/**', 'data/finances.yaml', 'data/later.yaml', 'data/notes/**', 'data/notes/2026/a b.md', 'data/kb/**', 'data/.gitkeep']
  /** Outside it, a name in a governed folder, where the house holds no such file or folder. */
  const ABSENT = ['.well-known/dao', 'pages/A.md', 'pages/How-we-decide.md', 'pages/plans/**', 'federation/outgoing/**']
  const HERE = ['.well-known/dao.json', 'pages/how-we-decide.md', '.well-known/**', 'pages/**', 'federation/**', 'DECISIONS.md', 'IDENTITY.md', 'federation.yaml']
  const section = (paths: string[]) => `  files:\n    default: members\n    paths: ${JSON.stringify(Object.fromEntries(paths.map(p => [p, 'role:steward'])))}\n`
  const at = (path: string) => `visibility.files.paths.${path}`

  it('the check says each, and says nothing of the others', () => {
    const repo = world(section([...NEVER, ...CAN, ...ABSENT, ...HERE]))
    const said = (validateRepo(repo) as { file?: string; path: string; message: string; level: string }[]).filter(p => p.file === 'data/visibility.yaml' && p.path.startsWith('visibility.files.paths.'))
    expect(said.map(p => p.path).sort()).toEqual([...NEVER, ...ABSENT].map(at).sort())
    expect(said.filter(p => p.level !== 'warn')).toEqual([])
    for (const path of ABSENT) expect(said.find(p => p.path === at(path))!.message).toMatch(/^no such (file|folder) here/)
    for (const path of NEVER) expect(said.find(p => p.path === at(path))!.message).toMatch(/^no file can be at this path as it is written/)
  })
  it('the house says them in its log as it starts, and starts', async () => {
    const said = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      const h = await hosted(world(section(['data/finances.yaml ', 'pages/A.md', 'data/finances.yaml'])))
      expect((await h.ask(file('DECISIONS.md'), h.lead)).status).toBe(200)
      const lines = said.mock.calls.map(a => a.join(' ')).filter(l => l.includes('data/visibility.yaml'))
      expect(lines).toEqual([
        expect.stringMatching(/^org-os admin: data\/visibility\.yaml, files\.paths, "data\/finances\.yaml ": no file can be at this path as it is written/),
        expect.stringMatching(/^org-os admin: data\/visibility\.yaml, files\.paths, "pages\/A\.md": no such file here/),
      ])
    } finally { said.mockRestore() }
  })
  it('GET /api/visibility says them to a Steward, and to the person at the machine; to nobody else, and nothing when there are none', async () => {
    const repo = world(section(['data/finances.yaml ', 'pages/A.md']))
    const local = await startServer({ repo, port: 0, fetch: async () => { throw new Error('no network') } })
    const machine = await json(fetch(`http://localhost:${local.port}/api/visibility`))
    await local.close()
    const h = await hosted(repo)
    const steward = await json(h.ask('/api/visibility', h.steward))
    expect(steward.problems).toEqual([expect.stringMatching(/^"data\/finances\.yaml ": no file can be/), expect.stringMatching(/^"pages\/A\.md": no such file here/)])
    expect(machine.problems).toEqual(steward.problems)
    expect(Object.keys(await json(h.ask('/api/visibility', h.lead)))).not.toContain('problems')
    const none = await hosted(world(LISTED))
    expect(Object.keys(await json(none.ask('/api/visibility', none.steward)))).not.toContain('problems')
  })
  describe('a listed path the check refuses keeps no file either', () => {
    /** Each of these is the check's error; the files they were meant for are read as if not listed. */
    const NOT_GOVERNED = ['decisions.md', 'Decisions.md', 'DECISION.md', './DECISIONS.md', 'DECISIONS.md ', 'DECISIONS', '.well-known', '.well-known/', '.well-known/*', 'pages', 'pages/', 'pages/*.md', 'pages//how-we-decide.md', 'identity.md', 'federation.yml', 'Data/finances.yaml', 'data', '/data/finances.yaml', 'README.md']
    const DECIDED = ['memory/**', 'MEMORY.md'], CLIMBS = ['data/../DECISIONS.md']
    const REFUSED = [...NOT_GOVERNED, ...DECIDED, ...CLIMBS]
    const why = (path: string) => (DECIDED.includes(path) ? 'this is read by those who decide it' : CLIMBS.includes(path) ? 'a path that climbs governs nothing' : 'only a governed file is listed here')

    it('the house says each once in its log as it starts, starts, and says each once to a Steward', async () => {
      const said = vi.spyOn(console, 'error').mockImplementation(() => {})
      try {
        const h = await hosted(world(section([...REFUSED, 'pages/A.md'])))
        expect((await h.ask(file('DECISIONS.md'), h.lead)).status).toBe(200)
        const head = 'org-os admin: data/visibility.yaml, files.paths, '
        const lines = said.mock.calls.map(a => a.join(' ')).filter(l => l.startsWith(head)).map(l => l.slice(head.length))
        expect(lines.map(l => l.slice(0, l.indexOf('": ') + 1))).toEqual([...REFUSED, 'pages/A.md'].map(p => JSON.stringify(p)))
        for (const [i, path] of REFUSED.entries()) expect([path, lines[i]]).toEqual([path, expect.stringContaining(`: ${why(path)}`)])
        expect((await json(h.ask('/api/visibility', h.steward))).problems).toEqual(lines)
        expect(Object.keys(await json(h.ask('/api/visibility', h.lead)))).not.toContain('problems')
      } finally { said.mockRestore() }
    })
    it('the check keeps its one error for each, and says it once', () => {
      const said = (validateRepo(world(section([...REFUSED, 'pages/A.md']))) as { file?: string; path: string; message: string; level: string }[])
        .filter(p => p.file === 'data/visibility.yaml' && p.path.startsWith('visibility.files.paths.'))
      expect(said.map(p => `${p.level} ${p.path}`).sort()).toEqual([...REFUSED.map(p => `error ${at(p)}`), `warn ${at('pages/A.md')}`].sort())
      for (const path of REFUSED) expect([path, said.find(p => p.path === at(path))!.message]).toEqual([path, expect.stringContaining(why(path))])
    })
    it('a path inside the canon, which narrows the whole of it, is not said to keep none', async () => {
      const h = await hosted(world(section(['data/kb/resource/x.yaml'])))
      expect(Object.keys(await json(h.ask('/api/visibility', h.steward)))).not.toContain('problems')
    })
  })
})

/** A page's socket, open as `cookie`: the messages it hears, by type and as they came. */
async function listen(h: Hosted, cookie: string) {
  const heard: string[] = [], raw: string[] = []
  const ws = new WebSocket(`ws://127.0.0.1:${h.port}/api/events`, { headers: { host: new URL(HUB).host, origin: HUB, cookie } })
  ws.on('message', d => { raw.push(String(d)); heard.push((JSON.parse(String(d)) as { type: string }).type) })
  await new Promise((resolve, reject) => { ws.on('open', resolve); ws.on('error', reject) })
  return { ws, heard, raw }
}

/** Every GET route asked as `cookie`, with names, ids and queries that reach the two paths: `<url> → <sentinel>` found. */
async function sweep(h: Hosted, cookie: string, sentinels: string[]): Promise<string[]> {
  const queries = ['', '?path=DECISIONS.md', '?path=.well-known/dao.json', '?path=.well-known/knowledge.json', `?q=${DEC}`, `?q=${WK}`, '?from=1', '?target=page:how-we-decide']
  const fills: Record<string, string>[] = [
    { name: 'members', registry: 'members', id: JOB, anchor: ANCHOR, type: 'resource', slug: 'seed-saving', board: 'systems' },
    { name: 'governance', registry: 'governance', id: 'module:publishing', anchor: ANCHOR, type: 'encyclopedia-entry', slug: 'living-mulch', board: 'organization' },
  ]
  const urls = new Set(h.routes.flatMap(p => fills.flatMap(f => queries.map(q => p.replace(/:([A-Za-z]+)(\{[^}]*\})?/g, (_, k: string) => encodeURIComponent(f[k] ?? 'x')) + q))))
  const seen: string[] = []
  const limited: string[] = []
  for (const url of urls) {
    const text = await Promise.race([
      h.ask(url, cookie).then(async r => { if (r.status === 429) limited.push(url); return r.text() }).catch(() => ''),
      new Promise<string>(resolve => setTimeout(() => resolve(''), 2000)),
    ])
    // The asker's own question back (a refused path, a search's words) is not the file.
    for (const s of sentinels) if (text.toLowerCase().includes(s.toLowerCase()) && !url.includes(`q=${s}`)) seen.push(`${url} → ${s}`)
  }
  expect(limited).toEqual([])
  return seen
}
