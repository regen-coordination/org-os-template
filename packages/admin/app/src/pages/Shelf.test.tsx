// @vitest-environment jsdom
// A shelf (W1, layout A): one subject, the group's own notes beside other groups', with the lines under each note.
// "Cites" is solid; "both read this page" is a shared source, never a citation.
import { describe, expect, it } from 'vitest'
import { screen, within } from '@testing-library/react'
import Shelf from './Shelf.tsx'
import { lineWords } from '../elements/knowledge/ShelfLines.tsx'
import { fetchRoutes } from '../test/fetchRoutes.ts'
import { renderAt } from '../test/render.tsx'
import { baseRoutes } from '../test/data.ts'
import type { Reading, ShelfView } from '../api.ts'

const READING: Reading = { configured: true, problem: null, readAt: '2026-11-28T06:00:00.000Z', days: 0, state: 'fresh', accounts: 3 }
const own = (slug: string, o: Record<string, unknown> = {}) => ({
  id: `claim-evidence/${slug}`, type: 'claim-evidence', slug, title: slug, lane: 'published' as const, mark: null, atUri: null,
  updated: '2026-11-12', subject: 'funding-public-goods', source: null, cites: [], reviewFirst: false, ...o,
})
const theirs = (rkey: string, title: string, o: Record<string, unknown> = {}) => ({
  uri: `at://did:plc:river/org.river.kb.claimEvidence/${rkey}`, did: 'did:plc:river', library: 'Riverbend Commons', kind: 'claim evidence',
  title, date: { at: '2026-11-03', by: 'reviewed' as const }, source: null, cites: [], page: null, subject: 'funding-public-goods', cid: null, ...o,
})
const CITED = theirs('a', 'Recurring funding over one-off grants', { page: 'https://riverbend.example.org/notes/recurring' })
const SHARED = theirs('b', 'Running a matching round on a shoestring')
const view = (over: Partial<ShelfView> = {}): ShelfView => ({
  configured: true, reason: null, instance: 'Hollow Oak Collective', reading: READING, subject: 'funding-public-goods',
  yours: [
    own('why-we-stopped', { title: 'Why we stopped applying to one-off grants', atUri: 'at://did:plc:us/org.us.kb.claimEvidence/x' }),
    own('matching-pools', { title: 'Matching pools for small groups', lane: 'draft', source: 'https://example.org/round-two-report' }),
  ],
  theirs: [{ library: 'Riverbend Commons', notes: [CITED, SHARED] }],
  lines: [
    { from: 'claim-evidence/why-we-stopped', to: CITED.uri, kind: 'cites' },
    { from: 'claim-evidence/matching-pools', to: SHARED.uri, kind: 'same-source', source: 'https://example.org/round-two-report' },
  ],
  connected: [], file: { text: null, base: null },
  ...over,
})
const show = (v: ShelfView, subject = v.subject) => {
  fetchRoutes(baseRoutes({ [`GET /api/knowledge/across/${encodeURIComponent(subject)}`]: v }))
  return renderAt(<Shelf subject={subject} />, `/c/knowledge/across/${encodeURIComponent(subject)}`)
}
const region = (name: string) => screen.findByRole('region', { name })

describe('the line words (pure)', () => {
  const nameOf = (id: string) => (id.startsWith('at://') ? 'Riverbend Commons’s “R”' : 'your “Y”')
  it('cites, cited by, and a shared source — said as not a citation', () => {
    expect(lineWords({ from: 'y', to: 'at://t', kind: 'cites' }, 'y', nameOf)).toEqual({ glyph: '→', text: 'cites Riverbend Commons’s “R”', same: false })
    expect(lineWords({ from: 'at://t', to: 'y', kind: 'cites' }, 'y', nameOf)).toEqual({ glyph: '←', text: 'cited by Riverbend Commons’s “R”', same: false })
    expect(lineWords({ from: 'y', to: 'at://t', kind: 'same-source', source: 'https://example.org/r' }, 'at://t', nameOf))
      .toEqual({ glyph: '≈', text: 'both read https://example.org/r with your “Y” — a shared source, not a citation', same: true })
  })
})

describe('a shelf', () => {
  it('the subject as the head, yours and other groups’ side by side with their counts', async () => {
    show(view())
    expect(await screen.findByText(/read by the index on 28 Nov/)).toBeTruthy()
    expect(screen.getByRole('heading', { level: 1, name: 'funding-public-goods' })).toBeTruthy()
    const yours = await region('Yours')
    expect(within(yours).getByText('Why we stopped applying to one-off grants')).toBeTruthy()
    const others = await region('Other groups')
    expect(within(others).getAllByText('Riverbend Commons').length).toBeGreaterThan(0)
    expect(screen.getByRole('group', { name: 'Library' })).toBeTruthy()
  })

  it('a published note out on atproto is "In the collection", since its date; a draft keeps its lane word', async () => {
    show(view())
    const yours = await region('Yours')
    expect(within(yours).getByText('In the collection')).toBeTruthy()
    expect(within(yours).getByText('since 12 Nov')).toBeTruthy()
    expect(within(yours).getByText('Draft')).toBeTruthy()
  })

  it('each line under the right note, with its glyph and its words', async () => {
    show(view())
    const yours = await region('Yours')
    const stopped = within(yours).getByText('Why we stopped applying to one-off grants').closest('li')!
    expect(within(stopped).getByText('cites Riverbend Commons’s “Recurring funding over one-off grants”')).toBeTruthy()
    const others = await region('Other groups')
    const cited = within(others).getByText('Recurring funding over one-off grants').closest('li')!
    expect(within(cited).getByText('cited by your “Why we stopped applying to one-off grants”')).toBeTruthy()
    const shared = within(others).getByText('Running a matching round on a shoestring').closest('li')!
    expect(within(shared).getByText(/both read https:\/\/example.org\/round-two-report with your “Matching pools for small groups” — a shared source, not a citation/)).toBeTruthy()
  })

  it('their note opens on their own site when it names a page; otherwise no link, "no page named", its address on hover', async () => {
    show(view())
    const others = await region('Other groups')
    const cited = within(others).getByText('Recurring funding over one-off grants').closest('li')!
    expect(within(cited).getByRole('link', { name: /Open on their site/ }).getAttribute('href')).toBe('https://riverbend.example.org/notes/recurring')
    const shared = within(others).getByText('Running a matching round on a shoestring').closest('li')!
    expect(within(shared).queryByRole('link')).toBeNull()
    expect(within(shared).getByTitle(SHARED.uri).textContent).toBe('no page named')
    expect(within(shared).queryByText(SHARED.uri)).toBeNull()
  })

  it('stopped: yours, and why other groups’ notes are not shown', async () => {
    show(view({ reading: { ...READING, days: 20, state: 'stopped' }, theirs: [], lines: [] }))
    expect(await region('Yours')).toBeTruthy()
    expect(screen.getByText(/too long to show other groups’ notes as current/)).toBeTruthy()
    expect(screen.queryByRole('region', { name: 'Other groups' })).toBeNull()
  })

  it('put forward (W2): an awaiting note says so; an internal one offers Put forward on its entry page; a published one does not', async () => {
    const awaiting = { state: 'awaiting' as const, proposal: { id: 'p-7', title: 't', author: 'steward-a', opened: '2026-11-20T10:00:00Z', closed: null, reason: null } }
    const none = { state: 'none' as const, proposal: null }
    show(view({ yours: [
      own('waiting-note', { title: 'A waiting note', lane: 'internal', standing: awaiting }),
      own('quiet-note', { title: 'A quiet note', lane: 'internal', standing: none }),
      own('drafted-note', { title: 'A drafted note', lane: 'awaiting', standing: none, reviewFirst: true }),
      own('out-note', { title: 'An out note', lane: 'published', atUri: 'at://did:plc:us/org.us.kb.claimEvidence/o', standing: none }),
    ], lines: [] }))
    const yours = await region('Yours')
    const waiting = within(yours).getByText('A waiting note').closest('li')!
    expect(within(waiting).getByText('Awaiting review')).toBeTruthy()
    expect(within(waiting).queryByRole('link', { name: 'Put forward' })).toBeNull()
    const quiet = within(yours).getByText('A quiet note').closest('li')!
    expect(within(quiet).getByRole('link', { name: 'Put forward' }).getAttribute('href')).toBe('/c/knowledge/claim-evidence/quiet-note#put-forward')
    const drafted = within(yours).getByText('A drafted note').closest('li')!
    expect(within(drafted).queryByRole('link', { name: 'Put forward' })).toBeNull()
    const out = within(yours).getByText('An out note').closest('li')!
    expect(within(out).queryByRole('link', { name: 'Put forward' })).toBeNull()
  })

  it('empty sides say so', async () => {
    show(view({ yours: [], theirs: [], lines: [] }))
    expect(await screen.findByText('Your library has no notes on funding-public-goods.')).toBeTruthy()
    expect(screen.getByText('No other group the index reads has published on funding-public-goods.')).toBeTruthy()
  })

  it('a subject with spaces and a slash is asked for and named as spelled', async () => {
    show(view({ subject: 'Climate Finance/EU', yours: [], theirs: [], lines: [] }), 'Climate Finance/EU')
    expect(await screen.findByRole('heading', { level: 1, name: 'Climate Finance/EU' })).toBeTruthy()
  })
})
