// @vitest-environment jsdom
// The group's agent on the Load page (the no-developer round, L2; the operator's limits of 29 Nov): started by a click and by
// nothing else, shown running with a stop, and what cannot be held said before the click. Without one, nothing is offered.
import { describe, expect, it } from 'vitest'
import { fireEvent, screen, waitFor } from '@testing-library/react'
import { Agent } from './Agent.tsx'
import { fetchRoutes } from '../../test/fetchRoutes.ts'
import { renderAt } from '../../test/render.tsx'
import { baseRoutes } from '../../test/data.ts'

const P = '/api/knowledge/agent'
const SET = { kind: 'claude-code', name: 'Claude Code' }
const view = (o: Record<string, unknown> = {}) => ({ set: SET, guard: 'macos', found: [], running: null, last: null, ...o })
const refuse = (status: number, error: string) => () => new Response(JSON.stringify({ error }), { status, headers: { 'content-type': 'application/json' } })
const show = (v: unknown, over: Record<string, unknown> = {}, p: { may?: boolean; waiting?: number } = {}) => {
  const r = fetchRoutes(baseRoutes({ [`GET ${P}`]: typeof v === 'function' ? v : () => v, ...over }))
  renderAt(<Agent may={p.may ?? true} waiting={p.waiting ?? 2} />, '/c/knowledge/load'); return r
}
const posts = (calls: { method: string; path: string }[]) => calls.filter(c => c.method === 'POST').map(c => c.path)

describe('starting it', () => {
  it('says what cannot be held before the click, and the click alone starts it', async () => {
    let v = view(); const { calls } = show(() => v, { [`POST ${P}/start`]: () => { v = view({ running: { since: '2026-11-29T14:00:00Z', files: 2 } }); return v } })
    const button = await screen.findByRole('button', { name: 'Start your agent on 2 files' })
    expect(screen.getByText(/What the files say goes to the company that runs it/)).toBeTruthy()
    expect(screen.getByText(/can write only drafts/)).toBeTruthy()
    expect(posts(calls)).toEqual([])
    fireEvent.click(button)
    expect(await screen.findByText(/Your agent is drafting from 2 files/)).toBeTruthy(); expect(posts(calls)).toEqual([`${P}/start`])
  })
  it('a refusal is said', async () => {
    show(view(), { [`POST ${P}/start`]: refuse(409, 'An agent is already running here.') })
    fireEvent.click(await screen.findByRole('button', { name: /Start your agent/ })); expect(await screen.findByText('An agent is already running here.')).toBeTruthy()
  })
  it('nothing waiting: nothing to start', async () => { show(view(), {}, { waiting: 0 }); await screen.findByText(/Your agent: Claude Code\./); expect(screen.queryByRole('button', { name: /Start/ })).toBeNull() })
  it('who may not write is offered nothing', async () => { const { calls } = show(view(), {}, { may: false }); await waitFor(() => expect(calls.length).toBeGreaterThan(0)); expect(screen.queryByRole('button')).toBeNull() })
})

describe('while it runs', () => {
  const running = view({ running: { since: '2026-11-29T14:00:00Z', files: 1 } })
  it('it is said, with a stop, and no second start', async () => {
    let v = running; const { calls } = show(() => v, { [`POST ${P}/stop`]: () => { v = view({ last: { ok: false, sentence: 'Stopped. Nothing of it was kept.' } }); return v } })
    expect(await screen.findByText(/Your agent is drafting from 1 file/)).toBeTruthy(); expect(screen.queryByRole('button', { name: /Start/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Stop it' }))
    expect(await screen.findByText('Stopped. Nothing of it was kept.')).toBeTruthy(); expect(posts(calls)).toEqual([`${P}/stop`])
  })
  it('started, it is said to who cannot see it, once, through the page’s one region', async () => { let v = view(); show(() => v, { [`POST ${P}/start`]: () => { v = running; return v } }); fireEvent.click(await screen.findByRole('button', { name: /Start your agent/ })); await waitFor(() => expect(screen.getByTestId('live').textContent).toBe('Your agent is drafting.')) })
})

describe('setting one up', () => {
  it('those found on this machine are offered by name; nobody types a command', async () => {
    let v = view({ set: null, found: [SET] }); const { calls } = show(() => v, { [`POST ${P}`]: () => { v = view(); return v } })
    fireEvent.click(await screen.findByRole('button', { name: 'Use Claude Code' }))
    expect(await screen.findByRole('button', { name: /Start your agent/ })).toBeTruthy()
    expect(calls.filter(c => c.method === 'POST').map(c => c.body)).toEqual([{ kind: 'claude-code' }]); expect(screen.queryByRole('textbox')).toBeNull()
  })
  it('none found: one line, and the paste stays', async () => { show(view({ set: null })); expect(await screen.findByText(/No agent was found on this machine/)).toBeTruthy(); expect(screen.queryByRole('button')).toBeNull() })
  it('it can be taken away', async () => {
    let v = view(); const { calls } = show(() => v, { [`POST ${P}`]: () => { v = view({ set: null }); return v } })
    fireEvent.click(await screen.findByRole('button', { name: 'Do not use it' }))
    await waitFor(() => expect(calls.filter(c => c.method === 'POST').map(c => c.body)).toEqual([{ kind: null }]))
  })
  it('where it cannot be kept to its folder: said, and no start', async () => { show(view({ guard: null })); expect(await screen.findByText(/cannot be kept to its folder on this machine/)).toBeTruthy(); expect(screen.queryByRole('button', { name: /Start/ })).toBeNull() })
})
