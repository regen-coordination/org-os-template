// `publish.unreviewed: marked` (library L3): in a library that shows an unreviewed note only when marked, the edit that
// makes a person answer for a withheld note is what makes it public, so it is a publication decision — on the entry page,
// in the tray and to validate:governance alike. Without the setting the same edit is what it was: ordinary library work.
// Every test builds a fresh temporary instance and repository.
import { execSync, spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { REVIEW_MATURITIES, reviewDay } from '../../lib/workspace/review-day.mjs'
import { REVIEW_MATURITIES as FRAMEWORK_REVIEWS, reviewDay as frameworkDay } from '../../../toolkit-framework/src/util.mjs'
import { afterEach, describe, expect, it } from 'vitest'
import { isReviewed } from '../../../org-os-kms/src/unreviewed.mjs'
import { PUBLISHABLE_TYPES } from '../../../toolkit-framework/src/publishable.mjs'
import { CORE_KINDS, highRisk, markedOnlyText, personReviewed, releases } from '../../lib/workspace/unreviewed.mjs'
import { createApp } from '../../server/app.ts'
import { prepareEdit } from '../../server/knowledge/write.ts'
import { FIXTURE_NOW, makeKmsInstance, type FixtureInstance } from '../server/knowledge/fixture.ts'

const VALIDATOR = fileURLToPath(new URL('../../../../scripts/validate-governance.mjs', import.meta.url))
let instance: FixtureInstance | null = null
afterEach(() => { instance?.cleanup(); instance = null })
const git = (dir: string, cmd: string) => execSync(`git -C "${dir}" ${cmd}`, { stdio: 'pipe' }).toString()
const MEMBERS = `schema_version: "2.0"
members:
  - { id: steward-a, name: Steward A, kind: person, handles: { git: ["steward-a@example.test"] } }
  - { id: member-b, name: Member B, kind: person, handles: { git: ["member-b@example.test"] } }
`
const PUBLISHING = `schema_version: "2.0"
governance:
  model: consensus
  roles:
    maintainer: { members: [steward-a] }
    member: { all: true }
  rules:
    - { id: publishing, applies_to: [publication], propose: member, decide: { by: maintainer, method: approve, count: 1 } }
  decisions: []
`
const CLAIMS = 'data/kb/claim-evidence.yaml'
const SEED = ['claim-evidence', 'seed-swap-notes'] as const
const VERDICT = { maturity: 'reviewed', ai_assisted: false, reviewed_by: 'member-b' }
const MEMBER = { id: 'member-b', name: 'Member B', kind: 'person' as const }

/** A library with the setting as given, holding an agent's draft whose public use is publishable; git's identity a member. */
function world(setting: string | null, publicUse = 'ok-with-caveat'): string {
  instance = makeKmsInstance()
  const dir = instance.dir
  const edit = (rel: string, from: string, to: string) => {
    const was = readFileSync(join(dir, rel), 'utf8'); expect(was).toContain(from); writeFileSync(join(dir, rel), was.replace(from, to))
  }
  if (setting !== null) edit('kms.yaml', 'publish:\n', `publish:\n  unreviewed: ${setting}\n`)
  edit(CLAIMS, 'public_use: not-public-yet', `public_use: ${publicUse}`)
  git(dir, 'init -q -b main'); git(dir, 'config user.email member-b@example.test'); git(dir, 'config user.name Test')
  writeFileSync(join(dir, 'data/members.yaml'), MEMBERS); writeFileSync(join(dir, 'data/governance.yaml'), PUBLISHING)
  git(dir, 'add -A'); git(dir, 'commit -qm "fixture"')
  return dir
}
const classes = async (dir: string, fields: Record<string, unknown>) => (await prepareEdit(dir, ...SEED, { fields: fields as never }, { now: FIXTURE_NOW }, MEMBER))

describe('reviewed, as the house reads it', () => {
  it('is kms’s own answer, for every maturity, hand and reviewer', () => {
    for (const maturity of ['raw', 'held', 'draft', 'candidate', 'source-linked', 'reviewed', 'field-informed', 'pattern-generating', 'deprecated', 'archived', undefined])
      for (const ai_assisted of [true, false, undefined]) for (const reviewed_by of ['steward-a', ' ', '', undefined, 3]) for (const last_reviewed of ['2026-11-29', '2026-02-31', '2999-01-01', new Date(0), ' ', undefined, 3]) {
        const o = { maturity, ai_assisted, reviewed_by, last_reviewed }
        expect(personReviewed(o), JSON.stringify(o)).toBe(isReviewed(o))
      }
  })
  it('who and when, in the framework’s own words', () => {
    for (const v of ['2026-11-29', '2026-02-31', '2024-02-29', '2023-02-29', '2999-01-01', 'soon', '', ' ', 3, null, undefined, true, {}, [], new Date(0), new Date(NaN), new Date('2999-01-01')]) expect(reviewDay(v), String(v)).toBe(frameworkDay(v))
    expect([...REVIEW_MATURITIES]).toEqual([...FRAMEWORK_REVIEWS])
  })
  it('the core kinds are the framework’s', () => { expect([...CORE_KINDS].sort()).toEqual([...PUBLISHABLE_TYPES].sort()) })
  it('the setting, from kms.yaml’s text: absent is off; anything there, or a file that cannot be read, is on', () => {
    for (const off of [null, '', 'instance: t\n', 'publish: {}\n', 'publish:\n  apply: true\n']) expect(markedOnlyText(off), String(off)).toBe(false)
    for (const on of ['publish: { unreviewed: marked }', 'publish: { unreviewed: yes }', 'publish: { unreviewed: null }', 'publish: [unclosed']) expect(markedOnlyText(on), on).toBe(true)
  })
})

describe('releases: a withheld note made showable', () => {
  it('a note marked high risk is shown only once reviewed: taking the mark of risk away, or reviewing it, lets it out', () => {
    const risky = { maturity: 'source-linked', public_use: 'source-linked-unreviewed', high_risk: true }
    expect(releases('resource', { ...risky, public_use: 'internal-only' }, risky)).toBe(false)
    expect(releases('resource', risky, { ...risky, high_risk: false })).toBe(true)
    expect(releases('resource', risky, { ...risky, ...VERDICT })).toBe(true)
    for (const high_risk of ['yes', 1, 0, {}, 'funding']) expect(releases('resource', { ...risky, public_use: 'internal-only', high_risk }, { ...risky, high_risk }), JSON.stringify(high_risk)).toBe(false)
    for (const high_risk of [false, 'false', null, undefined]) expect(releases('resource', { ...risky, public_use: 'internal-only', high_risk }, { ...risky, high_risk }), JSON.stringify(high_risk)).toBe(true)
  })
  const raw = { maturity: 'raw', ai_assisted: true, public_use: 'ok-with-caveat' }
  const marked = { ...raw, public_use: 'source-linked-unreviewed' }
  it('a person answering for it, or the mark put on it', () => {
    expect(releases('resource', raw, { ...raw, ...VERDICT })).toBe(true)
    expect(releases('resource', raw, marked)).toBe(true)
  })
  it('not a note already shown, marked or reviewed; nor one that is still withheld; nor one no public use lets out', () => {
    expect(releases('resource', marked, { ...marked, ...VERDICT })).toBe(false)
    expect(releases('resource', { ...raw, ...VERDICT }, { ...raw, ...VERDICT, title: 'x' })).toBe(false)
    expect(releases('resource', raw, { ...raw, title: 'x' })).toBe(false)
    expect(releases('resource', { ...raw, public_use: 'internal-only' }, { ...raw, ...VERDICT, public_use: 'internal-only' })).toBe(false)
  })
  it('a pack’s kind is withheld even when marked, so reviewing it releases it', () => {
    expect(releases('need', marked, { ...marked, ...VERDICT })).toBe(true)
    expect(releases('resource', { ...marked, maturity: 'deprecated' }, { ...marked, maturity: 'deprecated', ai_assisted: false })).toBe(true)
  })
})

describe('the house judges it a publication, where the setting is on', () => {
  it('on the entry page', async () => {
    const on = await classes(world('marked'), VERDICT)
    expect(on.classes).toEqual(['workspace', 'publication'])
    expect(on.rule).toMatchObject({ direct: false, proposable: true })
    instance!.cleanup()
    expect((await classes(world(null), VERDICT)).classes).toEqual(['workspace'])
  })

  it('a setting that is not understood counts as on', async () => {
    const dir = world('yes')
    // kms refuses to select anything at all; the judgement is asked of the edit itself.
    const { editClasses } = await import('../../server/knowledge/write.ts')
    expect(editClasses(...SEED, { maturity: 'raw', ai_assisted: true, public_use: 'ok-with-caveat' }, { ...VERDICT, public_use: 'ok-with-caveat' }, dir)).toEqual(['workspace', 'publication'])
  })

  it('in the tray, and Apply refuses it to a member the publication rule does not name', async () => {
    const run = async (dir: string) => {
      const app = createApp(dir)
      const post = async (path: string, body: unknown) => { const r = await app.request(path, { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } }); return { status: r.status, body: await r.json() as Record<string, unknown> } }
      const staged = await post('/api/changes/ops', { ops: [{ op: 'update', record: 'knowledge:claim-evidence/seed-swap-notes', set: VERDICT }] })
      return { staged, applied: await post('/api/changes/apply', {}) }
    }
    const on = world('marked'); const before = readFileSync(join(on, CLAIMS), 'utf8')
    const a = await run(on)
    expect(a.staged.body.classes).toEqual(['workspace', 'publication'])
    expect(a.applied.status).toBe(403)
    expect(readFileSync(join(on, CLAIMS), 'utf8')).toBe(before)
    instance!.cleanup()
    const b = await run(world(null))
    expect(b.staged.body.classes).toEqual(['workspace'])
    expect(b.applied.status, JSON.stringify(b.applied.body)).toBe(200)
  })

  it('to validate:governance, reading a commit made by hand under the workspace’s own rule', () => {
    const findings = (dir: string) => {
      const p = join(dir, CLAIMS)
      writeFileSync(p, readFileSync(p, 'utf8').replace('maturity: raw', 'maturity: reviewed').replace('ai_assisted: true', 'ai_assisted: false'))
      git(dir, 'commit -qam "knowledge: reviewed" --trailer "Org-Actor: member-b" --trailer "Org-Rule: workspace/direct"')
      const r = spawnSync('node', [VALIDATOR, dir, '--strict'], { encoding: 'utf8', env: { ...process.env, CI: '' } })
      return r.stdout.split('\n').filter(l => /^\s*[✗⚠]/.test(l) && !l.includes('data/governance.yaml rules:')).join('\n')
    }
    expect(findings(world('marked'))).toMatch(/publi/)
    instance!.cleanup()
    expect(findings(world(null))).toBe('')
  })
})

describe('high risk, as the house reads it', () => {
  it('is kms’s own answer, for every value', async () => {
    const { isRiskFlagged } = await import('../../../org-os-kms/src/planes/publication-gate.mjs')
    for (const v of [true, false, 'true', 'false', ' False ', 'FALSE', 'yes', 'no', '', ' ', 0, 1, null, undefined, {}, [], ['x'], NaN, 'funding']) expect(highRisk(v), JSON.stringify(v)).toBe(isRiskFlagged(v))
  })
})
