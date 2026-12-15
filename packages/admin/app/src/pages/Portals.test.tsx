// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { vi } from 'vitest'
import Portals from './Portals.tsx'
import { fetchRoutes } from '../test/fetchRoutes.ts'
import { renderAt } from '../test/render.tsx'
import { baseRoutes, changeView } from '../test/data.ts'

const LIST = {
  portals: [
    { name: 'broken', shape: 2, error: 'portals/broken.yaml: starter "shop" must be one of project, group, network, collection' },
    { name: 'org-os', shape: 2, title: 'org-os', starter: 'project', theme: 'plain', audience: 'public', boards: 6, publish: null },
    { name: 'river', shape: 1 },
  ],
  starters: [
    { id: 'project', sentence: 'A project: what it gives a group.' }, { id: 'group', sentence: 'A group: names no person.' },
    { id: 'network', sentence: 'A network.' }, { id: 'collection', sentence: 'A collection.' },
  ],
}
const PLAN = { folder: '/tmp/x/dry', manifest: { target: 'github-pages', portal: 'org-os', dryRun: true, at: '2026-11-28T05:00:00Z', named: false, repo: '<owner>/<public-repository>', branch: 'gh-pages', url: 'https://<owner>.github.io/<public-repository>/',
  files: [{ path: '.nojekyll', bytes: 0, sha256: 'e3b0c442' }, { path: 'index.html', bytes: 2048, sha256: 'abcdef0123456789' }], leftOut: [{ path: '_headers', why: 'GitHub Pages does not read it' }], total: { files: 2, bytes: 2048 },
  note: 'A dry run: portals/org-os.yaml names no public repository yet.' } }
afterEach(() => { vi.unstubAllGlobals() })

describe('/portals: the instance\'s portals', () => {
  it('lists each portal with what it is; one of the first shape and a broken one are said so', async () => {
    fetchRoutes({ ...baseRoutes(), 'GET /api/walls': LIST })
    renderAt(<Portals />, '/portals')
    expect(await screen.findByRole('heading', { level: 1, name: 'Portals' })).toBeTruthy()
    const table = await screen.findByRole('table', { name: 'The instance’s portals' })
    expect(within(table).getByText('org-os')).toBeTruthy()
    expect(within(table).getByText('project · plain · 6 boards')).toBeTruthy()
    expect(within(table).getByText(/first shape/)).toBeTruthy()
    expect(within(table).getByText(/starter "shop"/)).toBeTruthy()
    expect(within(table).getByRole('link', { name: 'Preview org-os' }).getAttribute('href')).toBe('/api/walls/org-os/preview')
  })
  it('New: the starter\'s file is staged in your change, nothing written yet', async () => {
    const r = fetchRoutes({ ...baseRoutes(), 'GET /api/walls': LIST, 'GET /api/walls/new': { path: 'portals/seed-bank.yaml', text: 'portal: 2\nstarter: group\n' }, 'POST /api/changes/ops': changeView() })
    renderAt(<Portals />, '/portals')
    fireEvent.change(await screen.findByLabelText('Name'), { target: { value: 'seed-bank' } })
    fireEvent.click(screen.getByRole('radio', { name: /^Group/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Stage the new portal' }))
    await waitFor(() => expect(r.calls.some(c => c.method === 'POST' && c.path === '/api/changes/ops')).toBe(true))
    expect(r.calls.find(c => c.path.startsWith('/api/walls/new'))!.path).toBe('/api/walls/new?name=seed-bank&starter=group')
    expect(r.calls.find(c => c.method === 'POST')!.body).toEqual({ ops: [{ op: 'file', path: 'portals/seed-bank.yaml', text: 'portal: 2\nstarter: group\n', base: null }] })
    expect(await screen.findByText(/portals\/seed-bank\.yaml is staged in your change/)).toBeTruthy()
  })
  it('the publish plan: what would leave, and no button that publishes', async () => {
    fetchRoutes({ ...baseRoutes(), 'GET /api/walls': LIST, 'GET /api/walls/org-os/plan': PLAN })
    renderAt(<Portals />, '/portals')
    fireEvent.click(await screen.findByRole('button', { name: 'Plan org-os' }))
    const plan = await screen.findByRole('region', { name: 'Publish plan: org-os' })
    expect(within(plan).getByText('index.html')).toBeTruthy()
    expect(within(plan).getByText(/names no public repository yet/)).toBeTruthy()
    expect(within(plan).getByRole('list', { name: 'Left out' }).textContent).toBe('_headers: GitHub Pages does not read it')
    expect(within(plan).queryByRole('button', { name: /publish/i })).toBeNull()
    expect(within(plan).getByText(/Nothing leaves from here/)).toBeTruthy()
  })
})
