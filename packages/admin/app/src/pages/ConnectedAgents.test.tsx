// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import App from '../App.tsx'
import { baseRoutes, refuse } from '../test/data.ts'
import { fetchRoutes } from '../test/fetchRoutes.ts'
import { renderAt } from '../test/render.tsx'

// Connected agents (0.7.10, Ruling 4): a person's own list of the agents they let in, each with End.
const ID = 'example-org:person:example-one'
const PERSON = { mode: 'hosted', signedIn: true, via: 'email', actor: ID, viewer: 'member', expiresAt: '2026-12-29T10:00:00.000Z', agents: true,
  person: { id: ID, name: 'Example One', roles: ['network-member'], nodes: [] }, signIn: null, methods: ['email'], instanceWrites: 'off' }
const GUEST = { mode: 'hosted', signedIn: true, via: 'atproto', guest: { did: 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa', handle: 'one.bsky.social' }, roles: [], viewer: 'public', expiresAt: PERSON.expiresAt, agents: true, signIn: null, methods: ['email', 'atproto'] }
const OUT = { mode: 'hosted', signedIn: false, signIn: null, methods: ['email'], agents: true }
const AGENT = { id: 'conn_AAAAAAAAAAAAAAAAAAAAAAAA', name: 'Example agent', host: 'agent.example.com', resource: 'The library', since: '2025-11-02T10:00:00.000Z', lastUsed: '2025-12-20T10:00:00.000Z', ends: '2026-11-02T10:00:00.000Z' }
const show = (session: object, more: Record<string, unknown> = {}) => { const f = fetchRoutes(baseRoutes({ 'GET /api/session': session, ...more })); return { ...f, ...renderAt(<App />, '/connected-agents') } }
beforeEach(() => { vi.stubGlobal('WebSocket', class { onmessage = null; close() {} }) })

describe('/connected-agents', () => {
  it('each agent in the consent page\'s words, and End, which says beside it what End does not stop', async () => {
    let agents = [AGENT]
    const { calls } = show(PERSON, { 'GET /api/session/agents': () => ({ agents }), [`DELETE /api/session/agents/${AGENT.id}`]: () => { agents = []; return new Response(null, { status: 204 }) } })
    const row = (await screen.findByText(/It says it is “Example agent”/)).closest('li')!
    for (const words of ['agent.example.com', 'The library', '2 Nov 2025', '20 Dec 2025', 'Ends 2 Nov']) expect(row.textContent).toContain(words)
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Connected agents')
    expect(document.body.textContent).toMatch(/can still read for up to 15 minutes/)
    expect(document.body.innerHTML).not.toContain('conn_')
    fireEvent.click(within(row).getByRole('button', { name: 'End Example agent' }))
    await waitFor(() => expect(calls.some(c => c.method === 'DELETE')).toBe(true))
    expect(await screen.findByText(/No agent is connected/)).toBeTruthy()
    expect(document.body.textContent).toMatch(/can still read for up to 15 minutes/)
  })
  it('a failed End says so and the agent stays', async () => {
    show(PERSON, { 'GET /api/session/agents': { agents: [{ ...AGENT, name: '' }] }, [`DELETE /api/session/agents/${AGENT.id}`]: refuse(500, { error: 'The private store did not answer.' }) })
    fireEvent.click(await screen.findByRole('button', { name: 'End the agent at agent.example.com' }))
    expect(await screen.findByText('The private store did not answer.')).toBeTruthy()
    expect(screen.getByText(/It gives no name/)).toBeTruthy()
  })
  it('a list that cannot be read is not told as an empty one', async () => {
    show(PERSON, { 'GET /api/session/agents': refuse(500, { error: 'The private store did not answer.' }) })
    expect(await screen.findByText('The private store did not answer.')).toBeTruthy(); expect(screen.queryByText(/No agent is connected/)).toBeNull()
  })
  it('signed out: sign in, then back to this one address; a Guest is told why not', async () => {
    const { unmount, calls } = show(OUT)
    expect((await screen.findByRole('link', { name: 'Sign in' })).getAttribute('href')).toBe('/sign-in?next=/connected-agents')
    expect(calls.some(c => c.path === '/api/session/agents')).toBe(false); unmount()
    const g = show(GUEST)
    expect(await screen.findByText(/belongs to nobody on this organisation’s records/)).toBeTruthy()
    expect(g.calls.some(c => c.path === '/api/session/agents')).toBe(false)
  })
  it('off: the app\'s not-found, and no menu entry', async () => {
    const { agents: _on, ...off } = PERSON
    show(off); expect((await screen.findByRole('heading', { level: 1 })).textContent).toBe('No page at /connected-agents.')
    fireEvent.click(await screen.findByRole('button', { name: /^Example One/ })); expect(screen.getByRole('menuitem', { name: 'View as…' })).toBeTruthy(); expect(screen.queryByRole('menuitem', { name: 'Connected agents' })).toBeNull()
  })
  it('on: the menu has it for a person, whether or not account sign-in is offered, and not for a Guest', async () => {
    const first = show({ ...PERSON, person: { ...PERSON.person, roles: [] } }, { 'GET /api/session/agents': { agents: [] } })
    fireEvent.click(await screen.findByRole('button', { name: /^Example One/ }))
    expect((await screen.findByRole('menuitem', { name: 'Connected agents' })).getAttribute('href')).toBe('/connected-agents'); first.unmount()
    show(GUEST); fireEvent.click(await screen.findByRole('button', { name: /^one.bsky.social/ })); expect(screen.getByRole('menuitem', { name: 'View as…' })).toBeTruthy(); expect(screen.queryByRole('menuitem', { name: 'Connected agents' })).toBeNull()
  })
})
