// @vitest-environment jsdom
// The member's window (/network): the network as this organisation sees it from inside its own Hub. The api is stubbed
// with fixtures; a section shows only when something real exists for it (the network's Q24), and nothing replaces a
// hidden one, except the one line that says no network index is configured.
import { describe, it, expect, afterEach } from 'vitest'
import { screen, within } from '@testing-library/react'
import Network from './Network.tsx'
import { dateLine, dayWords, draftReasons, linkChip, privateLine } from './networkWords.ts'
import { READ_ONLY } from '../viewAs/ViewAs.tsx'
import { clientWith, statusOf } from '../test/writesOff.ts'
import { fetchRoutes } from '../test/fetchRoutes.ts'
import { renderAt } from '../test/render.tsx'
import { baseRoutes } from '../test/data.ts'
import type { WindowView } from '../api.ts'

afterEach(() => { window.history.replaceState(null, '', '/') })

const SELF = 'did:plc:fixtureorgaaaaaaaaaaaaaa'
const HUB = 'did:plc:meshhubbbbbbbbbbbbbbbbbb'
const NO_INDEX = 'No network index is configured for this Hub, so nothing the network has published is shown here.'
const TOUCHES = 'What the network knows that touches your work'
const FEED = 'From your links, lately'
const MATCHES = 'Needs and offers that meet yours'

const item = (o: Partial<WindowView['feed'][number]> & { uri: string; title: string }) =>
  ({ kind: 'signal', publisher: 'Mesh Hub', date: { at: '2026-09-20', by: 'reviewed' as const }, ...o })

const view = (over: Partial<WindowView> = {}): WindowView => ({
  org: { name: 'Fixture Coop' },
  self: { did: SELF, handle: 'fixture-coop.example.social', pds: 'https://pds.example.com', profile: 'not-published', certified: true, kmsDiffers: false },
  links: {
    rows: [
      { name: 'Mesh Hub', state: 'mutual', atproto: 'lists-us', did: HUB },
      { name: 'River Coop', state: 'unknown', atproto: 'not-on-atproto', did: null },
      { name: 'Valley Hub', state: 'requested', atproto: 'silent', did: 'did:plc:valleyhubbbbbbbbbbbbbbbb' },
    ],
    private: 1,
  },
  index: { configured: true, rebuiltAt: '2026-11-26T01:25:00.000Z', records: 1608 },
  matches: [],
  touches: { words: ['bioregional', 'finance', 'seed'], items: [
    item({ uri: 'at://x/kb.claimEvidence/1', kind: 'claim with evidence', title: 'Bioregional financing facilities', why: ['bioregional', 'finance'] }),
    item({ uri: 'at://x/kb.resource/2', kind: 'resource', title: 'Seed commons across the valley', publisher: 'A stranger', date: null, why: ['seed'] }),
  ] },
  feed: [item({ uri: 'at://x/cert/1', kind: 'Certified update', title: 'Planting finished', date: { at: '2026-11-02T08:00:00.000Z', by: 'created' } })],
  draft: { record: { $type: 'org.orgosnetwork.profile', name: 'Fixture Coop', networks: [], createdAt: '2026-11-26T12:00:00.000Z' }, why: ['type-unpublished'] },
  ...over,
})
const show = (v: WindowView, off = false) => {
  fetchRoutes(baseRoutes({ 'GET /api/federation/window': v, 'GET /api/status': statusOf(off) }))
  return renderAt(<Network />, '/network', { queryClient: clientWith(off) })
}
const region = (name: string) => screen.findByRole('region', { name })
const noRegion = (name: string) => expect(screen.queryByRole('region', { name })).toBeNull()

describe('the words (pure)', () => {
  it('each link in plain words, with its mark', () => {
    expect(linkChip({ state: 'mutual', atproto: 'lists-us', did: HUB })).toMatchObject({ label: 'Mutual', mark: 'ok' })
    expect(linkChip({ state: 'mutual', atproto: 'silent', did: HUB }).label).toBe('Peers by files')
    expect(linkChip({ state: 'mutual', atproto: 'not-on-atproto', did: null }).line).toContain('no atproto account')
    expect(linkChip({ state: 'requested', atproto: 'silent', did: HUB }).label).toBe('Requested')
    expect(linkChip({ state: 'claimed', atproto: 'silent', did: HUB }).label).toBe('Claimed by you')
    expect(linkChip({ state: 'left', atproto: 'silent', did: HUB }).label).toBe('Left')
    expect(linkChip({ state: 'not-an-instance', atproto: 'unknown', did: null }).label).toBe('Not an instance')
    expect(linkChip({ state: 'unknown', atproto: 'not-on-atproto', did: null }).label).toBe('No account named')
    expect(linkChip({ state: 'unknown', atproto: 'unknown', did: HUB }).label).toBe('Not checked yet')
  })

  it('dates as a day, and what the date is', () => {
    expect(dayWords('2026-09-20')).toBe('20 Sep 2026')
    expect(dayWords('2026-11-02T08:00:00.000Z')).toBe('2 Nov 2026')
    expect(dateLine({ at: '2026-09-20', by: 'reviewed' })).toBe('reviewed 20 Sep 2026')
    expect(dateLine({ at: '2026-09-20', by: 'reviewed-ai' })).toBe('its record says reviewed and drafted with AI, 20 Sep 2026')
    expect(dateLine({ at: '2026-11-02T08:00:00.000Z', by: 'created' })).toBe('published 2 Nov 2026')
    expect(dateLine(null)).toBeNull()
  })

  it('why the profile is not published, read-only last; private peers counted', () => {
    expect(draftReasons(['no-did', 'type-unpublished'], false)).toEqual([
      'No DID yet: this organisation has no atproto account to publish from.',
      "The profile type isn't published under orgosnetwork.org yet, so a live account would refuse it.",
    ])
    expect(draftReasons([], true)).toEqual([READ_ONLY])
    expect(privateLine(0)).toBeNull()
    expect(privateLine(1)).toBe('1 private peer: counted, never named.')
    expect(privateLine(3)).toBe('3 private peers: counted, never named.')
  })
})

describe('/network with a network index', () => {
  it('the heading and who it speaks as: handle, DID, the Certified profile, the network profile', async () => {
    show(view())
    expect(await screen.findByRole('heading', { level: 1, name: 'The network, from Fixture Coop' })).toBeTruthy()
    const strip = screen.getByRole('group', { name: 'Speaks as' })
    expect(within(strip).getByText('fixture-coop.example.social')).toBeTruthy()
    expect(within(strip).getByText(SELF)).toBeTruthy()
    expect(within(strip).getByText('Not published yet')).toBeTruthy()
    expect(within(strip).getByText('Published')).toBeTruthy()
    expect(screen.getByText('Network index rebuilt 26 Nov 2026 · 1,608 records', { exact: false })).toBeTruthy()
    expect(screen.queryByText(NO_INDEX)).toBeNull()
  })

  it('your links: each public peer with its state in words; the private ones counted', async () => {
    show(view())
    const links = await region('Your links')
    expect(within(within(links).getByRole('listitem', { name: 'Mesh Hub' })).getByText('Mutual')).toBeTruthy()
    expect(within(within(links).getByRole('listitem', { name: 'River Coop' })).getByText('No account named')).toBeTruthy()
    expect(within(within(links).getByRole('listitem', { name: 'Valley Hub' })).getByText('Requested')).toBeTruthy()
    expect(within(links).getByText('1 private peer: counted, never named.')).toBeTruthy()
  })

  it('what touches your work: kind, publisher, date and the words that met; the profile words said once', async () => {
    show(view())
    const touches = await region(TOUCHES)
    const first = within(touches).getByRole('listitem', { name: 'Bioregional financing facilities' })
    expect(within(first).getByText('claim with evidence · Mesh Hub · reviewed 20 Sep 2026')).toBeTruthy()
    expect(within(first).getByText('Meets: bioregional, finance')).toBeTruthy()
    expect(within(within(touches).getByRole('listitem', { name: 'Seed commons across the valley' })).getByText('resource · A stranger')).toBeTruthy()
    expect(within(touches).getByText('Matched against the words of your own profile: bioregional, finance, seed.')).toBeTruthy()
  })

  it('from your links, lately: the newest records, Certified updates among them', async () => {
    show(view())
    const feed = await region(FEED)
    expect(within(within(feed).getByRole('listitem', { name: 'Planting finished' })).getByText('Certified update · Mesh Hub · published 2 Nov 2026')).toBeTruthy()
  })

  it('needs and offers: hidden with none; yours beside theirs when they meet', async () => {
    const { unmount } = show(view())
    await region('Your links')
    noRegion(MATCHES)
    unmount()
    show(view({ matches: [{ side: 'need', why: ['seed', 'storage'],
      mine: item({ uri: 'at://s/need/1', kind: 'need', title: 'Seed storage on a small budget', publisher: 'Fixture Coop' }),
      theirs: item({ uri: 'at://h/offer/1', kind: 'offer', title: 'Seed storage advice' }) }] }))
    const matches = await region(MATCHES)
    const pair = within(matches).getByRole('listitem', { name: 'Seed storage on a small budget' })
    expect(within(pair).getByText('Your need')).toBeTruthy()
    expect(within(pair).getByText('Mesh Hub offers')).toBeTruthy()
    expect(within(pair).getByText('Seed storage advice')).toBeTruthy()
    expect(within(pair).getByText('Meets: seed, storage')).toBeTruthy()
  })

  it('ready to publish: the drafted record, and Publish unavailable with the reason in words', async () => {
    show(view())
    const ready = await region('Ready to publish')
    expect(within(ready).getByText(/"\$type": "org.orgosnetwork.profile"/)).toBeTruthy()
    const publish = within(ready).getByRole('button', { name: 'Publish…' })
    expect(publish.getAttribute('aria-disabled')).toBe('true')
    expect(within(ready).getAllByText("The profile type isn't published under orgosnetwork.org yet, so a live account would refuse it.").length).toBeGreaterThan(0)
  })

  it('writes off: the read-only sentence joins the reasons', async () => {
    show(view(), true)
    const ready = await region('Ready to publish')
    expect(within(ready).getAllByText(READ_ONLY).length).toBeGreaterThan(0)
  })
})

describe('/network: sections hidden when nothing real exists for them', () => {
  it('no index: says so once; the sections that need it are hidden, nothing in their place', async () => {
    show(view({ index: { configured: false, problem: NO_INDEX }, touches: { words: ['bioregional'], items: [] }, feed: [] }))
    await region('Your links')
    expect(screen.getAllByText(NO_INDEX)).toHaveLength(1)
    noRegion(TOUCHES); noRegion(FEED); noRegion(MATCHES)
    expect(await region('Ready to publish')).toBeTruthy()
    expect(screen.queryByText(/Network index rebuilt/)).toBeNull()
  })

  it('an index with nothing that touches the org and nothing from its links: those sections hidden, no note', async () => {
    show(view({ touches: { words: ['bioregional'], items: [] }, feed: [] }))
    await region('Your links')
    noRegion(TOUCHES); noRegion(FEED)
    expect(screen.queryByText(NO_INDEX)).toBeNull()
  })

  it('no peers at all: no links section; only private peers: the count alone', async () => {
    const { unmount } = show(view({ links: { rows: [], private: 0 } }))
    await region('Ready to publish')
    noRegion('Your links')
    unmount()
    show(view({ links: { rows: [], private: 2 } }))
    const links = await region('Your links')
    expect(within(links).queryAllByRole('listitem')).toHaveLength(0)
    expect(within(links).getByText('2 private peers: counted, never named.')).toBeTruthy()
  })

  it('no DID: says plainly the organisation has no atproto account yet; no DID row', async () => {
    show(view({ self: { did: null, handle: null, pds: null, profile: 'unknown', certified: false, kmsDiffers: false },
      draft: { record: { $type: 'org.orgosnetwork.profile', name: 'Fixture Coop', networks: [], createdAt: '2026-11-26T12:00:00.000Z' }, why: ['no-did', 'type-unpublished'] } }))
    expect(await screen.findByText('Fixture Coop has no atproto account yet, so it does not speak on the network.', { exact: false })).toBeTruthy()
    expect(screen.queryByRole('group', { name: 'Speaks as' })).toBeNull()
    const ready = await region('Ready to publish')
    expect(within(ready).getAllByText('No DID yet: this organisation has no atproto account to publish from.').length).toBeGreaterThan(0)
  })

  it('a route that fails: its sentence, and nothing else', async () => {
    fetchRoutes(baseRoutes({ 'GET /api/federation/window': () => new Response(JSON.stringify({ error: 'Something broke.' }), { status: 500 }) }))
    renderAt(<Network />, '/network')
    expect(await screen.findByText('Something broke.')).toBeTruthy()
    noRegion('Your links')
  })
})
