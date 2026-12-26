import { describe, it, expect } from 'vitest'
import { appendFileSync } from 'node:fs'
import { join } from 'node:path'
import { WebSocket } from 'ws'
import { createApp } from '../../server/app.ts'
import { startServer } from '../../server/serve.ts'
import { mountFederation } from '../../server/federation/routes.ts'
import { fileLoosens, heldFileErrors } from '../../server/workspace/files.ts'
import { diffFor, fileLevels, viewerReader } from '../../server/workspace/reads.ts'
import { checkVisibilityPolicy, filesLoosen } from '../../lib/visibility.mjs'
import { validateRepo } from '../../lib/data-validate.mjs'
import { HUB, ID, MAIL, MAINTAINED, cookieFor, house, missing } from './file-reads.fixtures.ts'
import {
  ALL_READ, ANCHOR, DEC, DOC79, JOB, LISTED, ONE_KEPT, WK, hosted, put, settled, theLead, theSteward, viewer, world, type Hosted,
} from './file-reads.079.fixtures.ts'

// org-os 0.7.9: the files rule reaches DECISIONS.md, .well-known/** and the other files outside data/ every member reads, by
// name only; and .well-known/**, which is generated from data/**, is read whole only by a member the `files` section admits
// to every data/** level. Synthetic values only.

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
    expect(await sweep(h, h.lead, [DEC, WK])).toEqual([])
    // The control: the same sweep finds both for a Steward, so it asks the routes that hold them.
    const seen = (await sweep(h, h.steward, [DEC, WK])).join('\n')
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
    expect(await sweep(h, h.lead, [WK])).toEqual([])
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
  it('the commons: its did, its sentence and its count of sources, as when knowledge.json is absent', async () => {
    const h = await hosted(world(LISTED))
    const seen = async (cookie: string) => { const k = await json(h.ask('/api/knowledge', cookie)); return [k.configured, k.did, k.sentence, k.counts.sources] }
    expect(await seen(h.steward)).toEqual([true, `did:plc:${WK.toLowerCase()}`, `${WK} about`, 3])
    expect(await seen(h.lead)).toEqual([true, null, null, 1])
  })
  it('the commons: the did of knowledge.json does not decide an entry\'s origin on its preview', async () => {
    const repo = world(LISTED)
    put(repo, '.well-known/knowledge.json', JSON.stringify({ did: 'did:plc:hillsidepeer' }))
    const h = await hosted(repo)
    const own = async (cookie: string) => (await json(h.ask('/api/knowledge', cookie))).lanes.flatMap((l: any) => l.rows).find((r: any) => r.slug === 'seed-saving').peer
    expect(await own(h.steward)).toBeNull()
    expect(await own(h.lead)).not.toBeNull()
    const cite = async (cookie: string) => (await json(h.ask('/api/knowledge/entry/resource/seed-saving/preview', cookie)))
    expect(JSON.stringify(await cite(h.steward))).not.toBe(JSON.stringify(await cite(h.lead)))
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
    // One file of it kept is the preview kept: it is one answer.
    const one = await hosted(world('  files:\n    default: members\n    paths: { ".well-known/dao.json": "role:steward" }\n'))
    expect((await one.ask('/api/standards', one.lead)).status).toBe(404)
    expect((await one.ask('/api/standards', one.steward)).status).toBe(200)
  })
  it('jobs: a log, or a sentence, that names a kept file is not given; the job still is', async () => {
    const h = await hosted(world(LISTED))
    for (const path of [`/api/jobs/${JOB}`, '/api/jobs', '/api/knowledge']) {
      const lead = await (await h.ask(path, h.lead)).text()
      expect(lead).toContain(JOB)
      for (const s of [DEC, WK]) expect(lead).not.toContain(s)
      expect(await (await h.ask(path, h.steward)).text()).toContain(WK)
    }
  })
  it('the map: the doctor\'s finding and a module\'s failing check, when they name a kept file', async () => {
    const h = await hosted(world(LISTED))
    const card = async (cookie: string, id: string) => (await json(h.ask('/api/resources', cookie))).find((n: { id: string }) => n.id === id)
    const self = async (cookie: string) => (await json(h.ask('/api/resources', cookie))).find((n: any) => n.facts?.self === true)
    expect((await self(h.steward)).attention.text).toContain(WK)
    expect((await self(h.lead)).attention.text).toBe('The doctor found 1 blocker(s) when this instance was opened.')
    expect((await card(h.steward, 'module:publishing')).facts.failing).toEqual(['.well-known/absent.json missing', 'data/absent.yaml missing'])
    expect((await card(h.lead, 'module:publishing')).facts.failing).toEqual(['data/absent.yaml missing'])
    expect((await card(h.lead, 'module:publishing')).attention.text).toBe('check fails: data/absent.yaml missing')
  })
  it('the WebSocket: decisions-changed is not told to a member kept from DECISIONS.md', async () => {
    const repo = world(LISTED)
    const h = await hosted(repo)
    const listen = async (cookie: string) => {
      const heard: string[] = []
      const ws = new WebSocket(`ws://127.0.0.1:${h.port}/api/events`, { headers: { host: new URL(HUB).host, origin: HUB, cookie } })
      ws.on('message', d => heard.push((JSON.parse(String(d)) as { type: string }).type))
      await new Promise((resolve, reject) => { ws.on('open', resolve); ws.on('error', reject) })
      return { ws, heard }
    }
    const lead = await listen(h.lead), steward = await listen(h.steward)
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
  it('the validator warns where the repository alone says it: deciders by a hat, a level no hat holds', () => {
    const hat = `eip155:10:0x${'0000000a'.padEnd(64, '0')}`
    const repo = world('  files:\n    default: members\n    paths: { DECISIONS.md: "role:steward" }\n', `schema_version: "2.0"\ngovernance:\n  model: "steward-council"\n  roles:\n    council: { hat: "${hat}" }\n  rules:\n    - { id: everything, applies_to: [all], propose: council, decide: { by: council, method: approve, count: 1 } }\n`)
    const warned = (validateRepo(repo) as { file?: string; path: string; level: string }[]).filter(p => p.file === 'data/visibility.yaml' && p.level === 'warn')
    expect(warned.map(p => p.path)).toEqual(['visibility.files.paths.DECISIONS.md'])
  })
  it('the Governance page says it to who may read the policy, from the Roles the house holds', async () => {
    const problems = async (h: Hosted, cookie: string) => (await json(h.ask('/api/governance', cookie))).problems.filter((p: string) => /ratif/.test(p))
    const none = await hosted(world('  files:\n    default: role:steward\n    paths: { DECISIONS.md: "role:node-lead" }\n'))
    expect(await problems(none, none.steward)).toHaveLength(1)
    expect(await problems(none, none.lead)).toEqual([])
    const fine = await hosted(world(LISTED))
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
  it('the edit of data/visibility.yaml is then of the publication class', () => {
    const repo = world(LISTED)
    const edit = (files: string) => fileLoosens(repo, { op: 'file', path: 'data/visibility.yaml', text: `visibility:\n  collections:\n    projects: { default: public }\n${files}`, base: null })
    expect(edit(LISTED.replace('      DECISIONS.md: role:steward\n', ''))).toBe(true)
    expect(edit(LISTED)).toBe(false)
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
