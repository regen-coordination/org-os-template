/** The first portal and the AI mark (LD-2026-065; order of 30 Nov 2026, 07:11 UTC). Of a record an agent drafted, the public view's own
 *  lock asks what the review rule asks: a review's maturity, a real day that has come, and who. And the public list of what was published
 *  carries each note's mark: one its library publishes as unreviewed says so there, and an agent's note is never dated by its review. */
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Hono } from 'hono'
import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { parse, stringify } from 'yaml'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { WritingLedger } from '../../app/src/portal/Ledger.tsx'
import type { PortalModel } from '../../app/src/portal/portal.ts'
import { buildPortalModel } from '../../server/portal/build.ts'
import { mountPortal } from '../../server/portal/routes.ts'
import { withRequest } from '../../server/request.ts'
import { PORTAL_NOW, makePortalInstance, makeRcInstance, makeVendor, type PortalInstance } from './fixture.ts'

const WHO = 'steward-who-is-never-said', BOTH = 'its record says reviewed and drafted with AI'
let vendor: { dir: string; cleanup: () => void }, instance: PortalInstance | null = null
beforeAll(() => { vendor = makeVendor() }); afterAll(() => vendor.cleanup()); afterEach(() => { instance?.cleanup(); instance = null })
const at = (kind: 'own' | 'rc') => { instance?.cleanup(); return (instance = kind === 'own' ? makePortalInstance(vendor.dir) : makeRcInstance(vendor.dir)).dir }
const build = async (dir: string, view: 'public' | 'members' = 'public') => (await buildPortalModel(dir, { view, now: PORTAL_NOW }))!
/** Every entry of a kind, changed; as YAML 1.1, which kms reads, its days kept as text. */
const set = (dir: string, kind: string, change: object) => { const f = join(dir, 'data', 'kb', `${kind}.yaml`), doc = parse(readFileSync(f, 'utf8')); for (const e of Object.values(doc.entries as Record<string, object>)) Object.assign(e, change); writeFileSync(f, stringify(doc, { version: '1.1' }).replace(/^(\s+\w+: )(\d{4}-\d{2}-\d{2})$/gm, "$1'$2'")) }
const json = (m: PortalModel) => JSON.stringify(m)
const KINDS: ['own' | 'rc', string][] = [...(['project', 'call', 'idea', 'opportunity', 'document', 'proposal', 'fund'] as const).map(k => ['own', k] as ['own', string]), ['rc', 'tool'], ['rc', 'organization'], ['own', 'relationship-record'], ['rc', 'project']]
/** What stands of a kind in a model, however the model keeps it. */
const of = (m: PortalModel, kind: string): unknown[] => { const x = m as unknown as Record<string, unknown[] | undefined>; return kind === 'relationship-record' ? [...(m.projects ?? []).flatMap(p => p.connections), ...(m.orgLinks ?? [])] : x[({ project: 'projects', call: 'calls', idea: 'ideas', opportunity: 'funding', document: 'documents', proposal: 'proposals', fund: 'funds', tool: 'tools', organization: 'organisations' } as Record<string, string>)[kind]!]?.filter(t => kind !== 'tool' || (t as { builtHere?: boolean }).builtHere !== true) ?? [] }
const NOT: [string, object][] = [['nobody named', {}], ['nobody, by an empty name', { reviewed_by: '' }], ['nobody, by spaces', { reviewed_by: '  ' }], ['a name that is no text', { reviewed_by: 7 }], ['a day that has not come', { reviewed_by: WHO, last_reviewed: '2999-01-01' }], ['a day there is not', { reviewed_by: WHO, last_reviewed: '2026-02-30' }], ['a time of day', { reviewed_by: WHO, last_reviewed: '2026-11-05T10:00:00Z' }], ['a word for a day', { reviewed_by: WHO, last_reviewed: 'yesterday' }], ['no day', { reviewed_by: WHO, last_reviewed: '' }]]

describe('what an agent drafted and nobody reviewed is not in the public view', () => {
  for (const [from, kind] of KINDS) {
    it(`${kind} (${from}): the fixture shows some, so that the next say something`, async () => { expect(of(await build(at(from)), kind).length).toBeGreaterThan(0) })
    it.each(NOT)(`${kind} (${from}), the mark and %s: none of them`, async (_n, o) => { const d = at(from); set(d, kind, { ai_assisted: true, ...o }); expect(of(await build(d), kind)).toEqual([]) })
    it(`${kind} (${from}), the mark, who and the day: as without the mark, and who is not said`, async () => { const plain = json(await build(at(from))), d = at(from); set(d, kind, { ai_assisted: true, reviewed_by: WHO }); const m = json(await build(d)); expect(m).toBe(plain); expect(m).not.toContain(WHO) })
    it(`${kind} (${from}), no mark and nobody named: as it was`, async () => { const plain = json(await build(at(from))), d = at(from); set(d, kind, { ai_assisted: false }); expect(json(await build(d))).toBe(plain) })
  }
  it.each([['own', 'project'], ['rc', 'tool'], ['rc', 'organization']] as const)('%s, %s: a day written without quotes, which YAML reads as a date, is the day it was without the mark', async (from, kind) => {
    const made = async (o: object) => { const d = at(from), f = join(d, 'data', 'kb', `${kind}.yaml`); set(d, kind, o); writeFileSync(f, readFileSync(f, 'utf8').replace(/(last_reviewed: )['"]?(\d{4}-\d{2}-\d{2})['"]?/g, '$1$2')); expect(readFileSync(f, 'utf8')).toMatch(/last_reviewed: 2026/); return of(await build(d), kind) }
    const plain = await made({}); expect(await made({ ai_assisted: true, reviewed_by: WHO })).toEqual(plain); if (kind === 'organization') { expect(plain).toHaveLength(1); expect(await made({ ai_assisted: true })).toEqual([]) }
  })
  it('a tool in the members’ preview is there, and not confirmed', async () => { const d = at('rc'); set(d, 'tool', { ai_assisted: true }); const t = of(await build(d, 'members'), 'tool') as { confirmed: boolean }[]; expect(t.length).toBeGreaterThan(0); expect(t.some(x => x.confirmed && !('builtHere' in x && (x as { builtHere?: boolean }).builtHere))).toBe(false) })
})
describe('what was published, in the public model', () => {
  const plane = (dir: string) => { for (const f of readdirSync(dir, { recursive: true }) as string[]) if (f.endsWith('encyclopedia-entry.json') && !f.startsWith('packages')) return join(dir, f); throw new Error('no plane') }
  const note = async (o: object, view: 'public' | 'members' = 'public', dir = at('own')) => { const f = plane(dir), doc = JSON.parse(readFileSync(f, 'utf8')) as { items: object[] }; doc.items.push({ id: 'id-x', title: 'THE NOTE', public_use: 'ok-with-caveat', ...o }); writeFileSync(f, JSON.stringify(doc)); const w = (await build(dir, view)).writing.filter(x => x.title === 'THE NOTE'); expect(w).toHaveLength(1); return w[0]! as { date: string; mark?: string } }
  const DAY = '2026-11-02', MADE = '2026-10-01', REV = { maturity: 'reviewed', last_reviewed: DAY }
  it.each(['reviewed', 'field-informed', 'pattern-generating'])('drafted with AI, %s, with the day: it says both, and is not dated by its review', async maturity => { const w = await note({ ai_assisted: true, maturity, last_reviewed: DAY }); expect(w.mark).toBe(BOTH); expect(w.date).not.toBe(DAY) })
  it.each([['no day', { maturity: 'reviewed' }], ['a day to come', { maturity: 'reviewed', last_reviewed: '2999-01-01' }], ['no such day', { maturity: 'reviewed', last_reviewed: '2026-02-30' }], ['another maturity', { maturity: 'draft', last_reviewed: DAY }], ['source-linked', { maturity: 'source-linked', last_reviewed: DAY }], ['none', { last_reviewed: DAY }]])('drafted with AI, %s: unreviewed', async (_n, o) => { const w = await note({ ai_assisted: true, ...o }); expect(w.mark).toBe('unreviewed'); expect(w.date).not.toBe(DAY) })
  it.each([false, true])('one its library publishes as unreviewed says so, whatever else it says (AI: %s)', async ai_assisted => { const w = await note({ public_use: 'source-linked-unreviewed', ai_assisted, ...REV }); expect(w.mark).toBe('unreviewed'); expect(w.date).not.toBe(DAY) })
  it('an agent’s note is dated by the day it was made, where it says one', async () => { expect((await note({ ai_assisted: true, created: MADE, updated: DAY, ...REV })).date).toBe(MADE); expect((await note({ ai_assisted: true, updated: DAY, ...REV })).date).toBe('') })
  it('a note no agent drafted is as it was: its day, and no mark', async () => { const w = await note({ ...REV }); expect(w.date).toBe(DAY); expect('mark' in w).toBe(false); expect((await note({ ...REV, updated: MADE })).date).toBe(MADE) })
  it('the members’ model says the same', async () => { expect((await note({ ai_assisted: true, ...REV }, 'members')).mark).toBe(BOTH) })
  it('so does what the Hub answers to anyone', async () => { const d = at('own'); await note({ ai_assisted: true, maturity: 'draft' }, 'public', d); const app = new Hono(); app.use('*', withRequest({ repo: d, hosted: false } as never)); mountPortal(app, { repo: d } as never); const t = await (await app.request('/api/portal')).text(); expect(t).toContain('THE NOTE'); expect(JSON.parse(t).writing.find((x: { title: string }) => x.title === 'THE NOTE').mark).toBe('unreviewed') })
  it('and where the list is drawn, beside its title; no day, no day drawn', () => { const h = renderToString(createElement(WritingLedger, { writing: [{ title: 'A', date: '', href: 'a', mark: BOTH }, { title: 'B', date: DAY, href: 'b' }] as never })); expect(h.replace(/<[^>]+>/g, ' ')).toContain(BOTH); expect(h.match(/<time/g)).toHaveLength(1) })
})
