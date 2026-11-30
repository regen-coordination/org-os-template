// @vitest-environment jsdom
// The review sitting (library L3, part C): the notes awaiting a person, by the source they came from, each with its own
// verdict. Nothing is ticked in advance and nothing gives several notes one answer; what was answered goes into the
// member's change as one step, and the group's rules decide from there.
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import Review from './Review.tsx'
import { fetchRoutes } from '../test/fetchRoutes.ts'
import { renderAt } from '../test/render.tsx'
import { baseRoutes, changeView } from '../test/data.ts'
import { ViewAsProvider } from '../viewAs/ViewAs.tsx'
import type { ReviewNote, ReviewQueue } from '../api.ts'

const note = (slug: string, o: Partial<ReviewNote> = {}): ReviewNote => ({
  record: `knowledge:claim-evidence/${slug}`, type: 'claim-evidence', slug, title: `Note ${slug}`, why: 'raw · written with AI help', drafted: true,
  maturity: 'raw', publicUse: 'not-public-yet', version: `v1-${slug}`, fields: [{ field: 'claim', label: 'Claim', value: `What ${slug} says.` }], sourceless: false, ...o,
})
const queue = (o: Partial<ReviewQueue> = {}): ReviewQueue => ({ configured: true, reason: null, count: 3, answered: [], groups: [
  { source: 'sources/spring-call.md', notes: [note('a'), note('b', { drafted: false, why: 'raw' })] }, { source: null, notes: [note('c')] },
], ...o })
const show = (q: ReviewQueue = queue(), over: Record<string, unknown> = {}) => {
  let ops: unknown[] = []
  const v = () => changeView({ ops: ops as never, classes: ops.length ? ['workspace'] : [] })
  const r = fetchRoutes(baseRoutes({ 'GET /api/knowledge/review': q, 'GET /api/changes': () => v(),
    'POST /api/changes/ops': (init: RequestInit | undefined) => { ops = (JSON.parse(String(init?.body)) as { ops: unknown[] }).ops; return v() }, ...over }))
  renderAt(<Review />, '/c/knowledge/review')
  return r
}
const item = async (title: string) => (await screen.findByRole('heading', { level: 3, name: title })).closest('article')!
const answer = async (title: string, verdict: RegExp) => fireEvent.click(within(await item(title)).getByRole('radio', { name: verdict }))
const staged = (calls: { method: string; path: string; body: unknown }[]) => calls.filter(c => c.method === 'POST' && c.path === '/api/changes/ops')

describe('what is read out and not drawn', () => {
  // 29 Nov: each note's hidden legend was placed against the document, outside the part that scrolls, so the page could be
  // scrolled 812 px into nothing. What hides text has to hold it: the two that hold one here.
  it('stays inside the part that scrolls', () => {
    const css = (f: string) => readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'design', 'css', `${f}.css`), 'utf8')
    expect(css('library')).toMatch(/\.wiz-doors \{[^}]*position: relative/)
    expect(css('pages')).toMatch(/\.pf-change \.was \{[^}]*position: relative/)
    expect(css('knowledge')).toMatch(/\.pbrand \.op \.chg \.was \{[^}]*position: relative/)
  })
})

describe('a note with no link others can open', () => {
  const none = /It names no link that others can open, so it would go out as unreviewed and not as traced\./
  it('says so at Traced to its source, which can still be given; and nowhere else', async () => {
    const { calls } = show(queue({ groups: [{ source: null, notes: [note('a', { sourceless: true }), note('b', { sourceless: false })] }] }))
    const a = within(await item('Note a')); expect(a.getAllByText(none)).toHaveLength(1)
    expect(a.getByRole('radio', { name: /^Traced to its source/ }).closest('label')!.textContent).toMatch(none)
    expect(within(await item('Note b')).queryByText(none)).toBeNull()
    await answer('Note a', /^Traced to its source/); fireEvent.click(screen.getByRole('button', { name: 'Put 1 answer in your change' }))
    await waitFor(() => expect(staged(calls)).toHaveLength(1)); expect(JSON.stringify(staged(calls)[0]!.body)).toMatch(/source-linked/)
  })
})

describe('what was answered before', () => {
  const before = () => queue({ answered: [note('t', { maturity: 'source-linked', title: 'Traced before' }), note('d', { maturity: 'draft', title: 'A draft before' })] })
  it('is apart from what waits, with the answer it has, and is not counted as waiting', async () => {
    show(before())
    const apart = await screen.findByRole('region', { name: 'Answered before, not reviewed' })
    expect(within(apart).getAllByRole('article')).toHaveLength(2)
    expect(within(await item('Traced before')).getByText(/Answered: Traced to its source/)).toBeTruthy()
    expect(within(await item('A draft before')).getByText(/Answered: A draft/)).toBeTruthy()
    expect(screen.getByText('3 notes wait for a person')).toBeTruthy()
  })
  it('can be answered again, one note at a time, and nothing is ticked', async () => {
    const { calls } = show(before())
    for (const r of within(await item('Traced before')).getAllByRole('radio')) expect((r as HTMLInputElement).checked).toBe(false)
    await answer('Traced before', /^Reviewed/)
    fireEvent.click(await screen.findByRole('button', { name: 'Put 1 answer in your change' }))
    await waitFor(() => expect(staged(calls)).toHaveLength(1))
    expect(staged(calls)[0]!.body).toMatchObject({ ops: [{ record: 'knowledge:claim-evidence/t', set: { maturity: 'reviewed', reviewed_by: 'steward-a' } }] })
    expect(JSON.stringify(staged(calls)[0]!.body)).not.toMatch(/ai_assisted/)
  })
  it('where nothing waits any more, it is still there', async () => {
    show({ ...before(), count: 0, groups: [] })
    expect(await screen.findByText('Nothing is waiting for a person.')).toBeTruthy(); expect(await item('Traced before')).toBeTruthy()
    await answer('Traced before', /^Reviewed/); expect(screen.getByRole('button', { name: 'Put 1 answer in your change' })).toBeTruthy()
  })
  it('nothing answered before: no empty section', async () => { show(); await item('Note a'); expect(screen.queryByRole('region', { name: /Answered before/ })).toBeNull() })
})

describe('the sitting', () => {
  it('draws every note under its source, with what it says and who wrote it', async () => {
    show()
    const call = await screen.findByRole('region', { name: 'sources/spring-call.md' })
    expect(within(call).getAllByRole('article')).toHaveLength(2)
    expect(within(await item('Note a')).getByText('What a says.')).toBeTruthy()
    expect(within(await item('Note a')).getByText(/An agent drafted it/)).toBeTruthy()
    expect(within(await item('Note b')).queryByText(/An agent drafted it/)).toBeNull()
    expect(screen.getByRole('region', { name: 'No source named' })).toBeTruthy()
    expect(within(await item('Note a')).getByRole('link', { name: 'Open the entry' }).getAttribute('href')).toBe('/c/knowledge/claim-evidence/a')
  })

  it('nothing is ticked, each note has its own four answers, and nothing answers for several', async () => {
    show()
    await item('Note a')
    const radios = screen.getAllByRole('radio') as HTMLInputElement[]
    expect(radios).toHaveLength(12)
    expect(radios.filter(r => r.checked)).toEqual([])
    expect(new Set(radios.map(r => r.name)).size).toBe(3)
    expect(screen.queryByRole('checkbox')).toBeNull()
    expect(screen.getAllByRole('button').map(b => b.textContent).filter(t => /all|every/i.test(t ?? ''))).toEqual([])
    expect(screen.getByRole('button', { name: 'Put 0 answers in your change' }).getAttribute('aria-disabled') ?? String((screen.getByRole('button', { name: 'Put 0 answers in your change' }) as HTMLButtonElement).disabled)).toBe('true')
  })

  it('one step stages one op per note answered, as the member, dated; “not ready” and an unanswered note stage nothing', async () => {
    const { calls } = show()
    await answer('Note a', /^Reviewed/)
    await answer('Note b', /^Not ready/)
    fireEvent.click(screen.getByRole('button', { name: 'Put 1 answer in your change' }))
    expect(await screen.findByText(/1 answer is in your change/)).toBeTruthy()
    expect(staged(calls)).toHaveLength(1)
    // What it was read as goes with it: the Hub refuses it where the note moved between this and the staging.
    expect((staged(calls)[0]!.body as { ops: unknown[] }).ops).toEqual([{ op: 'update', record: 'knowledge:claim-evidence/a', read: 'v1-a',
      set: { maturity: 'reviewed', reviewed_by: 'steward-a', lifecycle_state: 'human-reviewed', last_reviewed: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) } }])
    expect(screen.getByRole('link', { name: 'Open your change' }).getAttribute('href')).toBe('/changes')
    expect(calls.filter(c => c.path === '/api/changes/apply')).toEqual([])
  })

  it('an answer can be changed before it is put in; the last one counts', async () => {
    const { calls } = show()
    await answer('Note a', /^Reviewed/); await answer('Note a', /^A draft/)
    fireEvent.click(screen.getByRole('button', { name: 'Put 1 answer in your change' }))
    await waitFor(() => expect(staged(calls)).toHaveLength(1))
    expect((staged(calls)[0]!.body as { ops: { set: { maturity: string } }[] }).ops[0]!.set.maturity).toBe('draft')
  })

  it('a note that changed since it was read is not answered: it says so, shows the new text, and the others stand', async () => {
    let q = queue()
    const { calls } = show(q, { 'GET /api/knowledge/review': () => q })
    await answer('Note a', /^Reviewed/); await answer('Note b', /^A draft/)
    q = queue({ groups: [{ source: 'sources/spring-call.md', notes: [note('a', { version: 'v2-a', fields: [{ field: 'claim', label: 'Claim', value: 'Rewritten since.' }] }), note('b', { drafted: false, why: 'raw' })] }, { source: null, notes: [note('c')] }] })
    fireEvent.click(screen.getByRole('button', { name: 'Put 2 answers in your change' }))
    expect(await screen.findByText(/Note a changed since you read it, so your answer on it was not put in: read it again\./)).toBeTruthy()
    expect((staged(calls)[0]!.body as { ops: { record: string }[] }).ops.map(o => o.record)).toEqual(['knowledge:claim-evidence/b'])
    expect(within(await item('Note a')).getByText('Rewritten since.')).toBeTruthy()
    expect((within(await item('Note a')).getByRole('radio', { name: /^Reviewed/ }) as HTMLInputElement).checked).toBe(false)
  })

  it('a note redrawn with new text while the page was open loses the answer given to the old text', async () => {
    let q = queue()
    const { calls } = show(q, { 'GET /api/knowledge/review': () => q })
    await answer('Note a', /^Reviewed/)
    q = queue({ groups: [{ source: 'sources/spring-call.md', notes: [note('a', { version: 'v2-a', fields: [{ field: 'claim', label: 'Claim', value: 'Rewritten since.' }] })] }] })
    fireEvent(window, new Event('visibilitychange')); fireEvent(document, new Event('visibilitychange'))
    expect(await screen.findByText('Rewritten since.')).toBeTruthy()
    expect((within(await item('Note a')).getByRole('radio', { name: /^Reviewed/ }) as HTMLInputElement).checked).toBe(false)
    expect(screen.getByRole('button', { name: 'Put 0 answers in your change' })).toBeTruthy()
    expect(staged(calls)).toEqual([])
  })

  it('a note no longer waiting is not answered either, and nothing left means nothing staged', async () => {
    let q = queue()
    const { calls } = show(q, { 'GET /api/knowledge/review': () => q })
    await answer('Note a', /^Reviewed/)
    q = queue({ count: 1, groups: [{ source: null, notes: [note('c')] }] })
    fireEvent.click(screen.getByRole('button', { name: 'Put 1 answer in your change' }))
    expect(await screen.findByText(/Note a changed since you read it/)).toBeTruthy()
    expect(staged(calls)).toEqual([])
  })

  it('a refusal is said, and the answers are kept', async () => {
    show(queue(), { 'POST /api/changes/ops': () => new Response(JSON.stringify({ error: 'Nothing was staged: it moved.' }), { status: 422, headers: { 'content-type': 'application/json' } }) })
    await answer('Note a', /^Reviewed/)
    fireEvent.click(screen.getByRole('button', { name: 'Put 1 answer in your change' }))
    expect(await screen.findByText(/it moved/)).toBeTruthy()
    expect((within(await item('Note a')).getByRole('radio', { name: /^Reviewed/ }) as HTMLInputElement).checked).toBe(true)
  })

  it('nothing waiting, and no library: one sentence each', async () => {
    show(queue({ count: 0, groups: [] }))
    expect(await screen.findByText('Nothing is waiting for a person.')).toBeTruthy()
  })

  it('previewing as Public draws no note at all', async () => {
    fetchRoutes(baseRoutes({ 'GET /api/knowledge/review': queue() }))
    renderAt(<ViewAsProvider initial={{ as: 'public' }}><Review /></ViewAsProvider>, '/c/knowledge/review')
    expect(await screen.findByText('What waits for review is the group’s own.')).toBeTruthy()
    expect(screen.queryByText('What a says.')).toBeNull()
  })

  it('who cannot write reads the notes, and answers none', async () => {
    show(queue(), { 'GET /api/actor': { unknown: 'someone@example.test' } })
    await item('Note a')
    await waitFor(() => expect(screen.queryAllByRole('radio')).toEqual([]))
    expect(screen.queryByRole('button', { name: /in your change/ })).toBeNull()
  })
})
