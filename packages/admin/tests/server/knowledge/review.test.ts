/** The review queue (library L3, part C): the notes awaiting a person, by the source they came from. Read-only. */
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { reviewQueueOf } from '../../../server/knowledge/review.ts'
import { readKnowledge } from '../../../server/knowledge/read.ts'
import { createApp } from '../../../server/app.ts'
import { mountKnowledge } from '../../../server/knowledge/routes.ts'
import { FIXTURE_NOW, asGitRepo, makeBareRepo, makeKmsInstance, type FixtureInstance } from './fixture.ts'

let instance: FixtureInstance | null = null
afterEach(() => { instance?.cleanup(); instance = null })
const CLAIMS = 'data/kb/claim-evidence.yaml'
function world(setting = false): string {
  instance = makeKmsInstance()
  const p = join(instance.dir, CLAIMS)
  writeFileSync(p, readFileSync(p, 'utf8').trimEnd() + `
  from-call:
    title: From the call
    type: claim-evidence
    maturity: raw
    ai_assisted: true
    public_use: not-public-yet
    claim: Rows rest in winter.
    provenance: { origin: "sources/spring-call.md", transformation: summarized }
    source_lineage: sources/spring-call.md
    notes: "PRIVATE: who said it"
  second-from-call:
    title: Also from the call
    type: claim-evidence
    maturity: raw
    ai_assisted: true
    public_use: not-public-yet
    claim: Beds rotate yearly.
    source_lineage: sources/spring-call.md
  human-draft:
    title: A human draft
    type: claim-evidence
    maturity: draft
    public_use: ok-with-caveat
    claim: Mulch holds water.
`)
  if (setting) { const k = join(instance.dir, 'kms.yaml'); writeFileSync(k, readFileSync(k, 'utf8').replace('publish:\n', 'publish:\n  unreviewed: marked\n')) }
  return instance.dir
}

describe('the queue', () => {
  it('holds the notes awaiting a person, together by the source they came from', async () => {
    const q = await reviewQueueOf(world(), { now: FIXTURE_NOW })
    expect(q.groups.map(g => [g.source, g.notes.map(n => n.slug)])).toEqual([
      ['sources/spring-call.md', ['from-call', 'second-from-call']], [null, ['seed-swap-notes']],
    ])
    expect(q.count).toBe(3)
    const note = q.groups[0]!.notes[0]!
    expect(note).toMatchObject({ record: 'knowledge:claim-evidence/from-call', title: 'From the call', drafted: true, publicUse: 'not-public-yet' })
    expect(note.fields).toContainEqual({ field: 'claim', label: expect.any(String), value: 'Rows rest in winter.' })
  })

  it('in a library with the setting, a person’s unreviewed note is awaiting too, not Internal', async () => {
    const dir = world(true)
    const q = await reviewQueueOf(dir, { now: FIXTURE_NOW })
    expect(q.groups.flatMap(g => g.notes.map(n => n.slug)).sort()).toEqual(['from-call', 'human-draft', 'second-from-call', 'seed-swap-notes'])
    const row = (await readKnowledge(dir, { now: FIXTURE_NOW })).lanes.flatMap(l => l.rows).find(r => r.slug === 'human-draft')!
    expect(row).toMatchObject({ lane: 'awaiting', why: 'not reviewed: it may be shown only as source-linked-unreviewed' })
  })

  it('in a library with the setting, each note says whether it names a source others can open; without it, nothing is said', async () => {
    const at = (dir: string, v: string) => { const p = join(dir, CLAIMS); writeFileSync(p, readFileSync(p, 'utf8').replace('claim: Rows rest in winter.', `claim: Rows rest in winter.\n    evidence: ${v}`)); return dir }
    const said = async (dir: string) => Object.fromEntries((await reviewQueueOf(dir, { now: FIXTURE_NOW })).groups.flatMap(g => g.notes).map(n => [n.slug, n.sourceless]))
    expect(await said(at(world(true), 'https://example.org/report'))).toMatchObject({ 'from-call': false, 'second-from-call': true })
    expect(new Set(Object.values(await said(world(false))))).toEqual(new Set([false]))
  })

  it('one already answered is not asked again, and not lost: it is apart, with its answer, and not counted', async () => {
    const dir = world(); const p = join(dir, CLAIMS)
    const text = readFileSync(p, 'utf8'); const at = text.indexOf('  from-call:'); const then = text.indexOf('  second-from-call:')
    writeFileSync(p, text.slice(0, at) + text.slice(at, then).replace('maturity: raw', 'maturity: source-linked\n    reviewed_by: member-b\n    lifecycle_state: source-linked') + text.slice(then))
    const q = await reviewQueueOf(dir, { now: FIXTURE_NOW })
    expect(q.groups.flatMap(g => g.notes.map(n => n.slug)).sort()).toEqual(['second-from-call', 'seed-swap-notes']); expect(q.count).toBe(2)
    expect(q.answered.map(n => [n.slug, n.maturity, n.drafted])).toEqual([['from-call', 'source-linked', true]])
    const row = (await readKnowledge(dir, { now: FIXTURE_NOW })).lanes.flatMap(l => l.rows).find(r => r.slug === 'from-call')!
    expect(row.lane).toBe('draft') // a person's turn has been taken; it waits to be put forward, not to be reviewed again
  })

  it('a peer’s copy is not this library’s to review', async () => {
    const dir = world()
    const p = join(dir, 'data/kb/resource.yaml'); writeFileSync(p, readFileSync(p, 'utf8').replace('maturity: source-linked', 'maturity: raw'))
    expect((await reviewQueueOf(dir, { now: FIXTURE_NOW })).groups.flatMap(g => g.notes.map(n => n.slug))).not.toContain('seed-saving')
  })

  it('the library’s own card is not a note to review, nor a person’s turn; another source’s card still is', async () => {
    const dir = world()
    const card = (slug: string) => `  ${slug}:\n    title: ${slug}\n    type: repo\n    maturity: raw\n    ai_assisted: true\n    notes: made by init\n`
    const p = join(dir, 'data/kb/source-system.yaml'); writeFileSync(p, readFileSync(p, 'utf8').trimEnd() + '\n' + card('example-dao') + card('another-source'))
    const k = join(dir, 'kms.yaml'); writeFileSync(k, `${readFileSync(k, 'utf8')}self_ref: data/kb/source-system.yaml#example-dao\n`)
    const slugs = (await reviewQueueOf(dir, { now: FIXTURE_NOW })).groups.flatMap(g => g.notes.map(n => n.slug))
    expect(slugs).toContain('another-source'); expect(slugs).not.toContain('example-dao')
    const rows = (await readKnowledge(dir, { now: FIXTURE_NOW })).lanes.flatMap(l => l.rows)
    expect(rows.find(r => r.slug === 'example-dao')).toMatchObject({ lane: 'draft', why: 'your library’s own card: its details are not filled in yet' })
  })

  it('no library: says so, empty', async () => {
    instance = makeBareRepo()
    expect(await reviewQueueOf(instance.dir, { now: FIXTURE_NOW })).toMatchObject({ configured: false, count: 0, groups: [] })
  })

  it('each note carries a version that moves with any of its fields, and with no other note', async () => {
    const dir = world()
    const versions = async () => Object.fromEntries((await reviewQueueOf(dir, { now: FIXTURE_NOW })).groups.flatMap(g => g.notes).map(n => [n.slug, n.version]))
    const before = await versions()
    const p = join(dir, CLAIMS); writeFileSync(p, readFileSync(p, 'utf8').replace('Rows rest in winter.', 'Rows rest all year.'))
    const after = await versions()
    expect(after['from-call']).not.toBe(before['from-call'])
    expect({ ...after, 'from-call': 0 }).toEqual({ ...before, 'from-call': 0 })
  })

  it('its route reads, and writes nothing', async () => {
    const dir = world(); asGitRepo(instance!)
    const before = instance!.snapshot()
    const app = createApp(dir, a => mountKnowledge(a, { repo: dir, now: () => FIXTURE_NOW }))
    const r = await app.request('/api/knowledge/review')
    expect(r.status).toBe(200)
    expect((await r.json() as { count: number }).count).toBe(3)
    expect(instance!.snapshot()).toEqual(before)
  })
})
