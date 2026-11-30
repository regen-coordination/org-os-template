// @vitest-environment jsdom
/** An agent's note a person reviewed is drawn as both, in LD-2026-066's words, on each page that names where a note is: never
 *  "Reviewed" alone (30 Nov, the breaks: the word itself was held, and these three pages' use of it was not). */
import { describe, expect, it } from 'vitest'
import { fireEvent, screen, within } from '@testing-library/react'
import Commons from './Commons.tsx'
import Entry from './Entry.tsx'
import Shelf from './Shelf.tsx'
import { fetchRoutes } from '../test/fetchRoutes.ts'
import { renderAt } from '../test/render.tsx'
import { baseRoutes, changeView } from '../test/data.ts'
import { entryView, knowledgeView, row } from '../test/fixtures/knowledge.ts'

const BOTH = 'Its record says reviewed and drafted with AI'
const note = row('draft', 'Living mulch', { lane: 'reviewed', why: 'not public yet', mark: { shape: 'done', word: BOTH } })
const alone = (where: HTMLElement) => within(where).queryAllByText('Reviewed').map(e => e.textContent)

describe('said as both, and never as reviewed alone', () => {
  it('the head of its own page', async () => {
    fetchRoutes({ ...baseRoutes(), 'GET /api/changes': changeView(), 'GET /api/knowledge/entry/encyclopedia-entry/living-mulch': entryView({ row: note, references: [], checks: [] }) })
    renderAt(<Entry type="encyclopedia-entry" slug="living-mulch" />, '/c/knowledge/encyclopedia-entry/living-mulch')
    await screen.findByRole('heading', { level: 1 }); expect(screen.getAllByText(BOTH).length).toBeGreaterThan(0); expect(alone(document.body)).toEqual([])
  })
  it('the commons’ table', async () => {
    const base = knowledgeView(); const lanes = [{ id: 'reviewed' as const, word: 'Reviewed', movesOn: 'Moves on: someone puts it forward.', count: 1, rows: [note] }]
    fetchRoutes({ ...baseRoutes(), 'GET /api/knowledge': { ...base, lanes } }); renderAt(<Commons />, '/c/knowledge'); await screen.findByRole('heading', { level: 1 })
    fireEvent.click(screen.getByRole('button', { name: 'Table' })); const table = await screen.findByRole('table'); expect(within(table).getAllByText(BOTH).length).toBeGreaterThan(0); expect(alone(table)).toEqual([])
  })
  it.each([['one a person reviewed', note, BOTH], ['one that says so and names nobody: it waits', row('awaiting', 'Living mulch', { maturity: 'reviewed', mark: { shape: 'aged', word: 'Unreviewed' } }), 'Unreviewed'],
    ['a person’s own, reviewed', row('draft', 'Living mulch', { lane: 'reviewed', maturity: 'reviewed', mark: { shape: 'done', word: 'Reviewed' } }), 'reviewed'], ['a raw one', row('awaiting', 'Living mulch'), 'raw'], ['one with no maturity', row('draft', 'Living mulch', { maturity: null, mark: null }), '—']])('the commons’ table, its Maturity: %s', async (_n, r, said) => {
    const base = knowledgeView(); fetchRoutes({ ...baseRoutes(), 'GET /api/knowledge': { ...base, lanes: [{ id: r.lane, word: 'A lane', movesOn: '', count: 1, rows: [r] }] } }); renderAt(<Commons />, '/c/knowledge'); await screen.findByRole('heading', { level: 1 })
    fireEvent.click(screen.getByRole('button', { name: 'Table' })); const table = await screen.findByRole('table'); const at = within(table).getAllByRole('columnheader').findIndex(h => /Maturity/.test(h.textContent ?? '')); const line = within(table).getAllByRole('row')[1]!
    expect(line.querySelectorAll('td,th')[at]!.textContent).toBe(said)
  })
  it('a shelf', async () => {
    const view = { configured: true, reason: null, instance: 'Hollow Oak Collective', reading: { configured: true, problem: null, readAt: '2026-11-28T06:00:00.000Z', days: 0, state: 'fresh', accounts: 3 }, subject: 'mulch',
      yours: [{ id: note.id, type: note.type, slug: note.slug, title: note.title, lane: 'reviewed', mark: note.mark, atUri: null, updated: '2026-11-12', subject: 'mulch', source: null, cites: [], reviewFirst: false }], theirs: [], lines: [], connected: [], file: { text: null, base: null } }
    fetchRoutes(baseRoutes({ 'GET /api/knowledge/across/mulch': view })); renderAt(<Shelf subject="mulch" />, '/c/knowledge/across/mulch')
    const yours = await screen.findByRole('region', { name: 'Yours' }); expect(within(yours).getAllByText(BOTH).length).toBeGreaterThan(0); expect(alone(yours)).toEqual([])
  })
})
