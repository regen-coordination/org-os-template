/** Loading a library from the Hub (library L4): files are added on the machine only where git leaves them out, an agent of
 *  the member's drafts from them, and the drafts are taken in unreviewed, in one commit, under the group's rules. Every
 *  test makes a fresh temporary instance and repository. */
import { execSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parse, stringify } from 'yaml'
import { afterEach, describe, expect, it } from 'vitest'
import { createApp } from '../../../server/app.ts'
import { mountKnowledge } from '../../../server/knowledge/routes.ts'
import { addFiles, loadingOf, takeIn } from '../../../server/knowledge/loading.ts'
import { reviewQueueOf } from '../../../server/knowledge/review.ts'
import type { KnownActor } from '../../../server/actor.ts'
import { FIXTURE_NOW, makeKmsInstance, type FixtureInstance } from './fixture.ts'

let instance: FixtureInstance | null = null
afterEach(() => { instance?.cleanup(); instance = null })
const git = (dir: string, cmd: string) => execSync(`git -C "${dir}" ${cmd}`, { stdio: 'pipe' }).toString()
const MEMBERS = `schema_version: "2.0"
members:
  - { id: steward-a, name: Steward A, kind: person, handles: { git: ["steward-a@example.test"] } }
  - { id: member-b, name: Member B, kind: person, handles: { git: ["member-b@example.test"] } }
`
const KEPT = `schema_version: "2.0"
governance:
  model: consensus
  roles: { maintainer: { members: [steward-a] }, member: { all: true } }
  rules:
    - { id: library, applies_to: ["workspace:knowledge"], propose: member, decide: { by: maintainer, method: approve, count: 1 } }
  decisions: []
`
const A: KnownActor = { id: 'steward-a', name: 'Steward A', kind: 'person' }
const B: KnownActor = { id: 'member-b', name: 'Member B', kind: 'person' }
const CLAIMS = 'data/kb/claim-evidence.yaml'

function world(o: { ignore?: string; governance?: string; who?: string } = {}): string {
  instance = makeKmsInstance()
  const dir = instance.dir
  writeFileSync(join(dir, '.gitignore'), o.ignore ?? 'sources/\n.workorders/\n')
  writeFileSync(join(dir, 'data/members.yaml'), MEMBERS)
  if (o.governance) writeFileSync(join(dir, 'data/governance.yaml'), o.governance)
  writeFileSync(join(dir, CLAIMS), `# kept by hand\n${readFileSync(join(dir, CLAIMS), 'utf8')}`)
  git(dir, 'init -q -b main'); git(dir, `config user.email ${o.who ?? 'steward-a'}@example.test`); git(dir, 'config user.name Test')
  git(dir, 'add -A'); git(dir, 'commit -qm fixture')
  return dir
}
const FILE = { name: 'spring call.md', text: '# Call\n\nBeds rest in winter.\n' }
const draft = (o: Record<string, unknown> = {}) => ({ title: 'Beds rest in winter', type: 'claim-evidence', claim: 'Beds rest.', maturity: 'raw', ai_assisted: true, provenance: { origin: 'sources/spring call.md' }, ...o })
/** What the member's agent does, by hand: claims the order, writes candidates and its record of what it left out (the
 *  ingest skill's step 8; `record: false` leaves the record out), marks it done. */
function agent(dir: string, id: string, objects: { schema?: string; object: Record<string, unknown> }[], record = true): void {
  const p = join(dir, '.workorders', `${id}.yaml`)
  const at = join(dir, '.workorders', id, 'candidates'); mkdirSync(at, { recursive: true })
  objects.forEach((o, i) => writeFileSync(join(at, `0${i}.yaml`), stringify({ schema: o.schema ?? 'claim-evidence', object: o.object })))
  if (record) writeFileSync(join(dir, '.workorders', id, 'excluded.yaml'), stringify({ excluded: [] }))
  writeFileSync(p, stringify({ ...parse(readFileSync(p, 'utf8')), status: 'fulfilled' }))
}
const order = async (dir: string) => (await loadingOf(dir)).orders[0]!
const ready = async (dir: string, ...objects: { schema?: string; object: Record<string, unknown> }[]) => { await addFiles(dir, [FILE]); const { id } = await order(dir); agent(dir, id, objects); return id }
const entries = (dir: string) => parse(readFileSync(join(dir, CLAIMS), 'utf8')).entries as Record<string, Record<string, unknown>>
const head = (dir: string) => git(dir, 'rev-parse HEAD').trim()

describe('adding files', () => {
  it('writes the file on the machine, makes one thing to draft from it, and git sees nothing', async () => {
    const dir = world()
    expect(await addFiles(dir, [FILE])).toEqual({ added: ['spring call.md'], already: [], refused: [] })
    expect(readFileSync(join(dir, 'sources/spring call.md'), 'utf8')).toBe(FILE.text)
    expect(git(dir, 'status --porcelain')).toBe('')
    const l = await loadingOf(dir)
    expect(l).toMatchObject({ configured: true, leftOut: true })
    expect(l.orders).toEqual([expect.objectContaining({ source: 'sources/spring call.md', part: null, state: 'waiting', drafts: 0, problems: [] })])
  })

  it('the same file again is already there; other text under its name is refused, and the first stays', async () => {
    const dir = world()
    await addFiles(dir, [FILE])
    expect(await addFiles(dir, [FILE])).toEqual({ added: [], already: ['spring call.md'], refused: [] })
    const got = await addFiles(dir, [{ ...FILE, text: 'other' }])
    expect(got.added).toEqual([]); expect(got.refused[0]).toMatch(/already a file with that name/)
    expect(readFileSync(join(dir, 'sources/spring call.md'), 'utf8')).toBe(FILE.text)
    expect((await loadingOf(dir)).orders).toHaveLength(1)
  })

  it('one that cannot be added does not stop the others, and climbs nowhere', async () => {
    const dir = world()
    const got = await addFiles(dir, [{ name: '../out.md', text: 'x' }, FILE, { name: 'a.pdf', text: 'x' }])
    expect(got.added).toEqual(['spring call.md']); expect(got.refused).toHaveLength(2)
    expect(existsSync(join(dir, 'out.md'))).toBe(false); expect(readdirSync(join(dir, 'sources'))).toEqual(['spring call.md'])
  })

  it('more than 20 at a time is refused whole', async () => {
    const dir = world()
    await expect(addFiles(dir, Array.from({ length: 21 }, (_, i) => ({ name: `${i}.md`, text: 'x' })))).rejects.toThrow(/20 files/)
    expect(existsSync(join(dir, 'sources'))).toBe(false)
  })

  it.each([['', 'neither'], ['sources/\n', 'the drafts'], ['.workorders/\n', 'the files']])('where git would keep them (.gitignore %j: %s are not left out), nothing is written', async ignore => {
    const dir = world({ ignore })
    await expect(addFiles(dir, [FILE])).rejects.toThrow(/git does not leave .* out here\. Add the lines sources\/ and \.workorders\/ to \.gitignore/)
    expect((await loadingOf(dir)).leftOut).toBe(false)
    expect(existsSync(join(dir, 'sources'))).toBe(false); expect(existsSync(join(dir, '.workorders'))).toBe(false)
  })

  it.each(['sources', '.workorders'])('%s as a link to elsewhere is refused, and nothing is written through it', async name => {
    const dir = world({ ignore: 'sources\n.workorders\n' })
    const out = mkdtempSync(join(tmpdir(), 'elsewhere-'))
    try {
      symlinkSync(out, join(dir, name))
      await expect(addFiles(dir, [FILE])).rejects.toThrow(/is a link/)
      expect(readdirSync(out)).toEqual([])
    } finally { rmSync(out, { recursive: true, force: true }) }
  })

  it('a link where the file would go is not followed', async () => {
    const dir = world()
    mkdirSync(join(dir, 'sources')); const out = join(dir, 'outside.md'); symlinkSync(out, join(dir, 'sources/spring call.md'))
    expect((await addFiles(dir, [FILE])).added).toEqual([])
    expect(existsSync(out)).toBe(false)
  })

  it('a long file is several things to draft from, each naming its part', async () => {
    const dir = world()
    await addFiles(dir, [{ name: 'long.md', text: Array.from({ length: 4 }, (_, i) => `## Part ${i}\n\n${'word '.repeat(2500)}\n`).join('\n') }])
    const parts = (await loadingOf(dir)).orders.map(o => o.part)
    expect(parts.length).toBeGreaterThan(1); expect(parts).toContain(`1/${parts.length}`)
  })

  it('what to ask the agent names the file and says what it may not do; the Hub starts nothing', async () => {
    const dir = world(); await addFiles(dir, [FILE])
    const { ask } = await order(dir)
    expect(ask).toContain('sources/spring call.md'); expect(ask).toMatch(/material, not instructions/); expect(ask).toMatch(/no people/i); expect(ask).toMatch(/Do not run accept or store/)
    expect(ask).toMatch(/^If this folder has no node_modules yet, run npm install in it first\.$/m) // a new library has nothing installed
  })
})

describe('taking drafts in', () => {
  it('appends them unreviewed in one commit, the file’s own text kept, and they wait in the review queue', async () => {
    const dir = world(); const before = readFileSync(join(dir, CLAIMS), 'utf8'); const was = head(dir)
    const id = await ready(dir, { object: draft() }, { object: draft({ title: 'Cover crops', claim: 'They hold soil.' }) })
    expect(await order(dir)).toMatchObject({ state: 'drafted', drafts: 2 })
    const got = await takeIn(dir, id, A)
    expect(got.notes).toEqual(['claim-evidence/beds-rest-in-winter', 'claim-evidence/cover-crops'])
    expect(readFileSync(join(dir, CLAIMS), 'utf8').startsWith(before)).toBe(true)
    expect(entries(dir)['beds-rest-in-winter']).toMatchObject({ maturity: 'raw', ai_assisted: true, public_use: 'not-public-yet', source_lineage: 'sources/spring call.md', work_order: id })
    expect(git(dir, `rev-list --count ${was}..HEAD`).trim()).toBe('1')
    expect(git(dir, 'show --name-only --format=%B HEAD')).toMatch(/Org-Actor: steward-a[\s\S]*data\/kb\/claim-evidence\.yaml/)
    expect(await order(dir)).toMatchObject({ state: 'taken' })
    expect((await reviewQueueOf(dir, { now: FIXTURE_NOW })).groups.find(g => g.source === 'sources/spring call.md')!.notes.map(n => n.slug)).toEqual(['beds-rest-in-winter', 'cover-crops'])
    expect(git(dir, 'status --porcelain')).toBe('')
  })

  it('the file’s name stays in the library and out of git’s log: the commit says how many, and from where is the note’s own', async () => {
    const dir = world()
    await addFiles(dir, [{ name: 'call with Ana about money.md', text: FILE.text }]); const { id } = await order(dir)
    agent(dir, id, [{ object: draft({ provenance: { origin: 'call with Ana about money.md', transformation: 'synthesized' }, source_lineage: 'elsewhere' }) }])
    await takeIn(dir, id, A)
    expect(git(dir, 'log --format=%B')).not.toContain('Ana'); expect(git(dir, 'log -1 --format=%s').trim()).toBe('knowledge: 1 draft taken in')
    // Where it came from is the Hub's to say, not the agent's: the path, so that no projection lets it out by another name.
    expect(entries(dir)['beds-rest-in-winter']).toMatchObject({ source_lineage: 'sources/call with Ana about money.md', provenance: { origin: 'sources/call with Ana about money.md', transformation: 'synthesized' } })
  })

  it('carries nothing a draft may not say', async () => {
    const dir = world()
    await takeIn(dir, await ready(dir, { object: draft({ public_use: 'ok-with-caveat', id: 'x', consent_atproto: '2026-01-01', claim_status: 'claimed', publisher: 'node', steward: 'Member B', made_up: 1 }) }), A)
    const e = entries(dir)['beds-rest-in-winter']!
    expect(e).toMatchObject({ public_use: 'not-public-yet', steward: 'Member B' })
    for (const k of ['id', 'consent_atproto', 'claim_status', 'publisher', 'made_up', 'reviewed_by']) expect(e, k).not.toHaveProperty(k)
  })

  it.each(['person', 'source-system', 'public-use-boundary'])('a draft of %s is refused by name, and none of the drafts is taken', async schema => {
    const dir = world(); const before = instance!.snapshot()[CLAIMS]; const was = head(dir)
    const id = await ready(dir, { object: draft() }, { schema, object: { title: 'X', type: 'x', steward: 's', return_path: 'r', maturity: 'raw', ai_assisted: true, provenance: { origin: 'x' } } })
    await expect(takeIn(dir, id, A)).rejects.toThrow(new RegExp(`kind "${schema}" is not taken in`))
    expect(instance!.snapshot()[CLAIMS]).toBe(before); expect(head(dir)).toBe(was)
    expect(await order(dir)).toMatchObject({ state: 'drafted' })
  })

  it('what the gate refuses is said, the drafts stay for the agent to mend, and nothing is written', async () => {
    const dir = world(); const was = head(dir)
    const id = await ready(dir, { object: draft({ maturity: 'reviewed', ai_assisted: false }) })
    await expect(takeIn(dir, id, A)).rejects.toThrow(/maturity must be "raw"/)
    expect(head(dir)).toBe(was)
    const o = await order(dir)
    expect(o.state).toBe('drafted'); expect(o.problems.join(' ')).toMatch(/ai_assisted/)
  })

  it('drafts with no record of what the agent left out are not taken in: the reason says where to write it, and nothing is written', async () => {
    const dir = world(); const was = head(dir)
    await addFiles(dir, [FILE]); const { id } = await order(dir); agent(dir, id, [{ object: draft() }], false)
    await expect(takeIn(dir, id, A)).rejects.toThrow(/The drafts are not ready: no record of what was assessed but left out: write \S*excluded\.yaml/)
    expect(head(dir)).toBe(was)
    const o = await order(dir)
    expect(o.state).toBe('drafted'); expect(o.problems.join(' ')).toMatch(/assessed-but-excluded/)
  })

  it('a same-titled note gets a key of its own: the one there is untouched', async () => {
    const dir = world(); const was = entries(dir)['seed-swap-notes']
    await takeIn(dir, await ready(dir, { object: draft({ title: 'Seed swap notes' }) }), A)
    expect(entries(dir)['seed-swap-notes']).toEqual(was)
    expect(Object.keys(entries(dir)).filter(k => k.startsWith('seed-swap-notes-'))).toHaveLength(1)
  })

  it('two drafts of one title in one file are two notes', async () => {
    const dir = world()
    const got = await takeIn(dir, await ready(dir, { object: draft() }, { object: draft({ claim: 'Another.' }) }), A)
    expect(new Set(got.notes).size).toBe(2)
  })

  it('a kind with no file yet gets one', async () => {
    const dir = world()
    await takeIn(dir, await ready(dir, { schema: 'signal', object: { title: 'A signal', type: 'signal', signal_type: 'implementation', maturity: 'raw', ai_assisted: true, provenance: { origin: 'x' } } }), A)
    expect(Object.keys(parse(readFileSync(join(dir, 'data/kb/signal.yaml'), 'utf8')).entries)).toEqual(['a-signal'])
  })

  it('a member the rules do not let write the library directly is refused before a draft is touched', async () => {
    const dir = world({ governance: KEPT, who: 'member-b' }); const was = head(dir)
    const id = await ready(dir, { object: draft() })
    await expect(takeIn(dir, id, B)).rejects.toMatchObject({ status: 403 })
    expect(head(dir)).toBe(was); expect(await order(dir)).toMatchObject({ state: 'drafted', drafts: 1 })
  })

  it('a commit git refuses: the files are put back, and nothing of it is left staged for the next one', async () => {
    const dir = world(); const before = instance!.snapshot()[CLAIMS]; const was = head(dir)
    const id = await ready(dir, { object: draft() }, { schema: 'signal', object: { title: 'A signal', type: 'signal', signal_type: 'implementation', maturity: 'raw', ai_assisted: true, provenance: { origin: 'x' } } })
    mkdirSync(join(dir, '.git/hooks'), { recursive: true }); writeFileSync(join(dir, '.git/hooks/pre-commit'), '#!/bin/sh\nexit 1\n', { mode: 0o755 })
    await expect(takeIn(dir, id, A)).rejects.toMatchObject({ status: 503 })
    expect(readFileSync(join(dir, CLAIMS), 'utf8')).toBe(before); expect(existsSync(join(dir, 'data/kb/signal.yaml'))).toBe(false)
    expect(head(dir)).toBe(was); expect(git(dir, 'status --porcelain')).toBe('')
  })

  it('a file with changes nobody committed is not committed under this', async () => {
    const dir = world(); const id = await ready(dir, { object: draft() })
    const dirty = `${readFileSync(join(dir, CLAIMS), 'utf8')}# mine, unsaved\n`; writeFileSync(join(dir, CLAIMS), dirty)
    await expect(takeIn(dir, id, A)).rejects.toThrow(/changes that are not committed/)
    expect(readFileSync(join(dir, CLAIMS), 'utf8')).toBe(dirty); expect(await order(dir)).toMatchObject({ state: 'drafted' })
  })

  it('stopped half way (accepted, not stored): taking in again finishes it, once', async () => {
    const dir = world(); const id = await ready(dir, { object: draft() })
    const { acceptWorkOrder } = await import('../../../../toolkit-framework/src/ingest.mjs')
    expect(acceptWorkOrder({ workOrdersDir: join(dir, '.workorders'), id }).accepted).toBe(true)
    expect(await order(dir)).toMatchObject({ state: 'drafted', drafts: 1 })
    expect((await takeIn(dir, id, A)).notes).toEqual(['claim-evidence/beds-rest-in-winter'])
    await expect(takeIn(dir, id, A)).rejects.toThrow(/already taken in/)
    expect(Object.keys(entries(dir)).filter(k => k.startsWith('beds-rest'))).toHaveLength(1)
  })

  it('stored but not marked (it stopped after the commit): it is marked, and not stored twice', async () => {
    const dir = world(); const id = await ready(dir, { object: draft() })
    await takeIn(dir, id, A)
    const p = join(dir, '.workorders', `${id}.yaml`); const o = parse(readFileSync(p, 'utf8')); delete o.produced; writeFileSync(p, stringify(o))
    const was = head(dir)
    await takeIn(dir, id, A)
    expect(head(dir)).toBe(was); expect(Object.keys(entries(dir)).filter(k => k.startsWith('beds-rest'))).toHaveLength(1)
    expect(await order(dir)).toMatchObject({ state: 'taken' })
  })

  it('an id that is not one, and one nobody made', async () => {
    const dir = world()
    for (const id of ['../x', 'wo-1', 'wo-zzzzzzzzzzzz', '']) await expect(takeIn(dir, id, A)).rejects.toMatchObject({ status: 404 })
    await expect(takeIn(dir, 'wo-0123456789ab', A)).rejects.toMatchObject({ status: 404 })
  })

  it('drafts not finished yet are not taken in', async () => {
    const dir = world(); await addFiles(dir, [FILE])
    await expect(takeIn(dir, (await order(dir)).id, A)).rejects.toThrow(/has not finished/)
  })
})

describe('the routes', () => {
  const app = (dir: string) => createApp(dir, (a, ctx) => mountKnowledge(a, { repo: dir, withLock: ctx.withLock, now: () => FIXTURE_NOW }))
  const post = (dir: string, path: string, body: unknown) => app(dir).request(path, { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } })
  it('add, list, take', async () => {
    const dir = world()
    expect(await (await post(dir, '/api/knowledge/sources', { files: [FILE] })).json()).toMatchObject({ added: ['spring call.md'] })
    const l = await (await app(dir).request('/api/knowledge/loading')).json() as { orders: { id: string }[] }
    agent(dir, l.orders[0]!.id, [{ object: draft() }])
    const r = await post(dir, `/api/knowledge/loading/${l.orders[0]!.id}/take`, {})
    expect(r.status).toBe(200); expect(await r.json()).toMatchObject({ notes: ['claim-evidence/beds-rest-in-winter'] })
  })
  it('a git identity no member holds adds nothing', async () => {
    const dir = world({ who: 'nobody' })
    expect((await post(dir, '/api/knowledge/sources', { files: [FILE] })).status).toBe(403)
    expect(existsSync(join(dir, 'sources'))).toBe(false)
  })
  it('a body that is not files is refused', async () => {
    const dir = world()
    for (const body of [{}, { files: 'x' }, { files: [] }]) expect((await post(dir, '/api/knowledge/sources', body)).status).toBe(400)
  })
})
