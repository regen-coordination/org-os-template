// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import { renderToString } from 'react-dom/server'
import { PortalPage } from './portal/PortalPage.tsx'
import App from './App.tsx'
import { fetchRoutes } from './test/fetchRoutes.ts'
import { renderAt } from './test/render.tsx'
import { baseRoutes, refuse } from './test/data.ts'
import { PORTAL_PUBLIC } from './test/fixtures/house/portal.ts'
import type { PortalModel } from './portal/portal.ts'

const FIXTURE_NOTICE = 'Sample values: this portal is drawn from fixtures. The real one is built from the org’s public records.'
const BANNER = "Members' preview: every entry is shown, and the ones not yet confirmed are labelled. This view is not public."

const named = (name: string): PortalModel => ({ ...PORTAL_PUBLIC, org: { ...PORTAL_PUBLIC.org, name } })
const notice = () => document.querySelector('.portal-notice')?.textContent ?? null

beforeEach(() => {
  vi.stubGlobal('WebSocket', class { onmessage = null; close() {} })
  document.title = ''
})

describe('/portal from the instance', () => {
  it('draws the instance public model when configured', async () => {
    fetchRoutes({ ...baseRoutes(), 'GET /api/portal': named('Instance Network') })
    renderAt(<App />, '/portal')
    await waitFor(() => expect(document.title).toBe('Instance Network'))
    expect(notice()).toBeNull()
  })

  it('draws over a prerendered page: the build\'s markup is replaced by the client\'s, never doubled', async () => {
    // a portal build puts the server render into the root (server/portal/site.ts); main.tsx mounts with createRoot
    const root = document.body.appendChild(document.createElement('div'))
    root.id = 'root'
    root.innerHTML = renderToString(<PortalPage model={named('Built Network')} />)
    expect(root.textContent).toContain('Built Network')
    fetchRoutes({ ...baseRoutes(), 'GET /api/portal': named('Instance Network') })
    renderAt(<App />, '/portal', { container: root })
    await waitFor(() => expect(document.title).toBe('Instance Network'))
    expect(root.querySelectorAll('.portal-page')).toHaveLength(1)
    expect(root.querySelectorAll('h1')).toHaveLength(1)
    expect(root.textContent).toContain('Instance Network')
    expect(root.textContent).not.toContain('Built Network')
    expect(notice()).toBeNull()
  })

  // HELD ENTRIES IN A PORTAL BUILD, RULED (p7D, Q1): the screen's public view says how many entries the people list kept back.
  it('says how many entries were kept back for a name', async () => {
    fetchRoutes({ ...baseRoutes(), 'GET /api/portal': { ...named('Instance Network'), heldForNames: 2 } })
    renderAt(<App />, '/portal')
    await waitFor(() => expect(notice()).toBe('2 entries kept back for a name.'))
  })

  it('falls back to fixtures on configured:false', async () => {
    fetchRoutes({ ...baseRoutes(), 'GET /api/portal': { configured: false } })
    renderAt(<App />, '/portal')
    await waitFor(() => expect(document.title).toBe(PORTAL_PUBLIC.org.name))
    expect(notice()).toBe(FIXTURE_NOTICE)
  })

  it('falls back to fixtures when the API fails', async () => {
    fetchRoutes({ ...baseRoutes(), 'GET /api/portal': refuse(500, { error: 'the portal could not be built' }) })
    renderAt(<App />, '/portal')
    await waitFor(() => expect(notice()).toBe(FIXTURE_NOTICE))
  })

  it('draws the members preview with its banner', async () => {
    const { calls } = fetchRoutes({ ...baseRoutes(), 'GET /api/portal/members': named('Members Network'), 'GET /api/portal': named('Public Network') })
    renderAt(<App />, '/portal?view=members')
    await waitFor(() => expect(document.title).toBe('Members Network'))
    expect(notice()).toBe(BANNER)
    expect(calls.some(c => c.path === '/api/portal')).toBe(false)
  })

  it('falls back to the public model, in one line, when the members route refuses', async () => {
    fetchRoutes({ ...baseRoutes(), 'GET /api/portal/members': refuse(401, { error: 'Sign in to see this.', code: 'SIGN_IN' }), 'GET /api/portal': named('Public Network') })
    renderAt(<App />, '/portal?view=members')
    await waitFor(() => expect(document.title).toBe('Public Network'))
    expect(notice()).toBe('The members’ preview is not open to you here, so this is the public view.')
  })

  it('members view on a Hub without the map shows the public view, no banner', async () => {
    fetchRoutes({ ...baseRoutes(), 'GET /api/portal/members': { configured: false }, 'GET /api/portal': named('Public Network') })
    renderAt(<App />, '/portal?view=members')
    await waitFor(() => expect(document.title).toBe('Public Network'))
    expect(notice()).toBe("This Hub has no members' preview, so this is the public view.")
  })

  it('members refusal with a failing public read shows fixtures only', async () => {
    fetchRoutes({ ...baseRoutes(), 'GET /api/portal/members': refuse(401, { error: 'x', code: 'SIGN_IN' }), 'GET /api/portal': refuse(500, { error: 'x' }) })
    renderAt(<App />, '/portal?view=members')
    await waitFor(() => expect(document.title).toBe(PORTAL_PUBLIC.org.name))
    expect(notice()).toBe(FIXTURE_NOTICE)
    expect(notice()).not.toContain('not public')
  })

  it('forwards ?portal=<name> to the members route', async () => {
    const { calls } = fetchRoutes({ ...baseRoutes(), 'GET /api/portal/members?portal=x': named('Portal X') })
    renderAt(<App />, '/portal?portal=x&view=members')
    await waitFor(() => expect(document.title).toBe('Portal X'))
    expect(calls.map(c => c.path)).toContain('/api/portal/members?portal=x')
  })

  it('forwards ?portal=<name>, encoded, to the public route', async () => {
    const pub = fetchRoutes({ ...baseRoutes(), 'GET /api/portal?portal=a%20b': named('Portal AB') })
    renderAt(<App />, '/portal?portal=a%20b')
    await waitFor(() => expect(document.title).toBe('Portal AB'))
    expect(pub.calls.map(c => c.path)).toContain('/api/portal?portal=a%20b')
  })

  it('an empty ?portal= asks for the first portal', async () => {
    const { calls } = fetchRoutes({ ...baseRoutes(), 'GET /api/portal': named('Instance Network') })
    renderAt(<App />, '/portal?portal=')
    await waitFor(() => expect(document.title).toBe('Instance Network'))
    expect(calls.map(c => c.path)).toContain('/api/portal')
    expect(calls.some(c => c.path.startsWith('/api/portal?'))).toBe(false)
  })

  it('keeps /door redirecting to /portal with its query', async () => {
    fetchRoutes({ ...baseRoutes(), 'GET /api/portal/members': named('Members Network') })
    const { loc } = renderAt(<App />, '/door?view=members')
    await waitFor(() => expect(loc.history.at(-1)).toBe('/portal?view=members'))
    await waitFor(() => expect(notice()).toBe(BANNER))
    expect(screen.queryByRole('navigation', { name: 'Hub' })).toBeNull()
  })
})
