// @vitest-environment jsdom
// Put forward, on the entry page (the window, W2): asking the group to publish one of its own notes. The panel says what
// it asks, who decides, what would go out and under whose name; Put forward… stages the change it shows in the tray and
// opens the house's Propose. Then the note says where it stands.
import { describe, expect, it } from 'vitest'
import { fireEvent, screen, within } from '@testing-library/react'
import Entry from './Entry.tsx'
import ProposePanel from '../changes/ProposePanel.tsx'
import { standingWords } from '../elements/knowledge/forwardWords.ts'
import { fetchRoutes } from '../test/fetchRoutes.ts'
import { renderAt } from '../test/render.tsx'
import { baseRoutes, changeView } from '../test/data.ts'
import { entryView } from '../test/fixtures/knowledge.ts'
import { ViewAsProvider } from '../viewAs/ViewAs.tsx'
import type { PutForwardView, ForwardStanding as Standing } from '../api.ts'

const RECORD = 'knowledge:encyclopedia-entry/living-mulch'
const SET = { public_use: 'reviewed-for-explanation', maturity: 'reviewed' }
const NONE: Standing = { state: 'none', proposal: null }
const view = (over: Partial<PutForwardView> = {}): PutForwardView => ({
  record: RECORD, title: 'Living mulch', lane: 'internal', standing: NONE, offered: true, reviewFirst: null, unavailable: null,
  change: [{ field: 'public_use', before: 'internal-only', after: SET.public_use }, { field: 'maturity', before: 'field-informed', after: SET.maturity }],
  decides: { direct: false, proposable: true, sentence: 'Steward A decides publication (publishing). Propose it instead.' },
  face: [{ field: 'title', label: 'Title', value: 'Living mulch' }, { field: 'ai_assisted', label: 'AI assisted', value: 'yes' }, { field: 'provenance', label: 'Provenance', value: 'origin: A book' }],
  goes: { dropped: 2 }, name: 'Example DAO', account: 'did:plc:exampledao', shelf: 'funding-public-goods', ...over,
})
const PF = 'GET /api/knowledge/entry/encyclopedia-entry/living-mulch/put-forward'

/** The tray as the server holds it: a stage adds the ops; GET answers what is held. */
function tray(held: unknown[] = []) {
  let ops = [...held]
  const v = () => changeView({ ops: ops as never, classes: ops.length ? ['workspace', 'publication'] : [],
    rule: { direct: false, proposable: true, source: 's', sentence: 'Propose it instead.' } as never })
  return {
    'GET /api/changes': () => v(),
    'POST /api/changes/ops': (init: RequestInit | undefined) => {
      for (const o of (JSON.parse(String(init?.body)) as { ops: unknown[] }).ops) ops.push({ ...(o as object), base: 'b'.repeat(64), before: {} })
      return v()
    },
  }
}
const routes = (pf: PutForwardView, t = tray()) => ({
  ...baseRoutes(),
  'GET /api/knowledge/entry/encyclopedia-entry/living-mulch': entryView(),
  [PF]: pf,
  ...t,
})
const at = () => renderAt(<><Entry type="encyclopedia-entry" slug="living-mulch" /><ProposePanel /></>, '/c/knowledge/encyclopedia-entry/living-mulch')
const section = () => screen.findByRole('region', { name: 'Put forward' })

describe('the standing, in words (pure)', () => {
  const p = { id: 'p-7', title: 't', author: 'member-b', opened: '2026-11-20T10:00:00Z', closed: '2026-11-22T10:00:00Z', reason: null }
  it('says each state plainly; "you" when it was you', () => {
    expect(standingWords({ state: 'awaiting', proposal: p }, 'member-b')).toBe('Awaiting review — put forward by you on 20 Nov 2026, proposal p-7')
    expect(standingWords({ state: 'awaiting', proposal: p }, 'steward-a')).toBe('Awaiting review — put forward by member-b on 20 Nov 2026, proposal p-7')
    expect(standingWords({ state: 'accepted', proposal: p }, null)).toBe('Accepted — in the collection at the next publishing run')
    expect(standingWords({ state: 'on-the-shelf', proposal: p }, null)).toBe('In the collection — other groups see it once the index reads it')
    expect(standingWords({ state: 'not-accepted', proposal: { ...p, reason: 'Needs a source.' } }, null)).toBe('Not accepted: Needs a source.')
    expect(standingWords({ state: 'not-accepted', proposal: p }, null)).toBe('Not accepted')
    expect(standingWords({ state: 'withdrawn', proposal: p }, null)).toBe('Withdrawn')
    expect(standingWords({ state: 'expired', proposal: p }, null)).toBe('Expired without a decision')
    expect(standingWords(NONE, null)).toBeNull()
  })
})

describe('put forward, on the entry page', () => {
  it('says what it asks, who decides, what would go out, under whose name, on which shelf', async () => {
    fetchRoutes(routes(view()))
    at()
    const s = await section()
    expect(within(s).getByText(/Putting forward is asking, not publishing\./)).toBeTruthy()
    expect(within(s).getByText('Reviewed for explanation')).toBeTruthy()
    expect(within(s).getByText(/Steward A decides publication/)).toBeTruthy()
    expect(within(s).getByText(/2 references would be left out/)).toBeTruthy()
    expect(within(s).getByText(/Under whose name: Example DAO\. Your name stays in the proposal, inside the group\./)).toBeTruthy()
    expect(within(s).getByText(/In the collection funding-public-goods/)).toBeTruthy()
  })

  it('says the change in words, and only what it changes (the look of 29 Nov: “maturity reviewed → reviewed”)', async () => {
    const changes = async (over: Partial<PutForwardView>) => { fetchRoutes(routes(view(over))); const { unmount } = at(); const s = await section(); const t = within(s).queryAllByRole('listitem').map(li => li.textContent!.replace(/\s+/g, ' ').trim()); const all = s.textContent!; unmount(); return { t, all } }
    const was = (b: unknown, m: unknown) => ({ change: [{ field: 'public_use', before: b, after: SET.public_use }, { field: 'maturity', before: m, after: SET.maturity }] })
    const reviewed = await changes(was('not-public-yet', 'reviewed'))
    expect(reviewed.t).toEqual(['Public usewas Not public yetReviewed for explanation'])
    expect((await changes(was(null, 'field-informed'))).t).toEqual(['Public usewas not setReviewed for explanation', 'Maturitywas Field informedReviewed'])
    expect((await changes(was(SET.public_use, SET.maturity))).t).toEqual([])
    const direct = await changes({ ...was('not-public-yet', 'reviewed'), decides: { direct: true, proposable: false, sentence: 'Applies directly, in one commit, under workspace/direct,solo/direct.' } })
    expect(direct.all).toContain('Who decides: you may. Your group’s rules let you apply it yourself.')
    for (const raw of ['public_use', 'not-public-yet', 'reviewed-for-explanation', 'workspace/direct', 'solo/direct']) expect(direct.all, raw).not.toContain(raw)
  })

  it('shows the public face, field by field, before anything is pressed', async () => {
    const { calls } = fetchRoutes(routes(view())); at()
    const list = within(await section()).getByLabelText('What would go out')
    const text = list.textContent!.replace(/\s+/g, ' ')
    for (const t of ['Title', 'Living mulch', 'AI assisted', 'yes', 'Provenance', 'origin: A book']) expect(text).toContain(t)
    expect(calls.filter(c => c.method === 'POST')).toEqual([])
  })

  it('Put forward… stages the change it shows, whatever it is, and nothing else', async () => {
    const { calls } = fetchRoutes(routes(view({ change: [{ field: 'public_use', before: 'not-public-yet', after: 'source-linked-unreviewed' }] })))
    at()
    fireEvent.click(within(await section()).getByRole('button', { name: 'Put forward…' }))
    expect(await screen.findByRole('complementary', { name: 'Propose' })).toBeTruthy()
    expect(calls.filter(c => c.method === 'POST' && c.path === '/api/changes/ops').map(c => c.body)).toEqual([{ ops: [{ op: 'update', record: RECORD, set: { public_use: 'source-linked-unreviewed' } }] }])
  })

  it('Put forward… stages exactly the fields shown and opens the house’s Propose, titled for the note', async () => {
    const { calls } = fetchRoutes(routes(view()))
    at()
    fireEvent.click(within(await section()).getByRole('button', { name: 'Put forward…' }))
    expect(await screen.findByRole('complementary', { name: 'Propose' })).toBeTruthy()
    const staged = calls.filter(c => c.method === 'POST' && c.path === '/api/changes/ops')
    expect(staged.map(c => c.body)).toEqual([{ ops: [{ op: 'update', record: RECORD, set: SET }] }])
    expect((screen.getByRole('textbox', { name: 'Title' }) as HTMLInputElement).value).toBe('Put forward: Living mulch')
    expect(calls.some(c => c.path.endsWith('/apply') || c.path === '/api/proposals')).toBe(false)
  })

  it('the tray holds other edits: says so, and offers nothing', async () => {
    fetchRoutes(routes(view(), tray([{ op: 'update', record: 'knowledge:claim-evidence/x', set: { title: 'y' } }])))
    at()
    const s = await section()
    expect(await within(s).findByText(/Your change holds other edits\./)).toBeTruthy()
    expect(within(s).queryByRole('button', { name: 'Put forward…' })).toBeNull()
  })

  it('unavailable: the reason, and no button', async () => {
    fetchRoutes(routes(view({ unavailable: 'Your library does not publish Encyclopedia entry entries.' })))
    at()
    const s = await section()
    expect(within(s).getByText('Your library does not publish Encyclopedia entry entries.')).toBeTruthy()
    expect(within(s).queryByRole('button', { name: 'Put forward…' })).toBeNull()
  })

  it('no account yet: it would go to the group’s own pages only', async () => {
    fetchRoutes(routes(view({ account: null, shelf: null })))
    at()
    const s = await section()
    expect(within(s).getByText(/Example DAO has no account on the network yet/)).toBeTruthy()
    expect(within(s).queryByText(/In the collection/)).toBeNull()
  })

  it('awaiting: the standing and its proposal, no button', async () => {
    fetchRoutes(routes(view({ offered: false, standing: { state: 'awaiting', proposal: { id: 'p-7', title: 't', author: 'steward-a', opened: '2026-11-20T10:00:00Z', closed: null, reason: null } } })))
    at()
    const s = await section()
    expect(within(s).getByText('Awaiting review — put forward by you on 20 Nov 2026, proposal p-7')).toBeTruthy()
    expect(within(s).getByRole('link', { name: 'Open the proposal' }).getAttribute('href')).toBe('/governance/proposals/p-7')
    expect(within(s).queryByRole('button', { name: 'Put forward…' })).toBeNull()
  })

  it('a note a person has to review first: the section says so, and there is nothing to press', async () => {
    const { calls } = fetchRoutes(routes(view({ offered: false, lane: 'awaiting', reviewFirst: 'Review it first: an agent drafted this note and no person has reviewed it.' })))
    at()
    const s = await section()
    expect(within(s).getByText('Review it first: an agent drafted this note and no person has reviewed it.')).toBeTruthy()
    expect(within(s).queryByRole('button')).toBeNull()
    expect(calls.filter(c => c.method === 'POST')).toEqual([])
  })

  it('a published note with nothing put forward: no section', async () => {
    fetchRoutes(routes(view({ offered: false, lane: 'published' })))
    at()
    await screen.findByRole('region', { name: 'References' })
    expect(screen.queryByRole('region', { name: 'Put forward' })).toBeNull()
  })

  it('previewing as Public: no section at all', async () => {
    fetchRoutes(routes(view()))
    renderAt(<ViewAsProvider initial={{ as: 'public' }}><Entry type="encyclopedia-entry" slug="living-mulch" /></ViewAsProvider>, '/c/knowledge/encyclopedia-entry/living-mulch')
    await screen.findByRole('heading', { level: 1 })
    expect(screen.queryByRole('region', { name: 'Put forward' })).toBeNull()
  })
})
