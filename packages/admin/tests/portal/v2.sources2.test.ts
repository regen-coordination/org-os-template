import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { parseWallConfig } from '@org-os/portals/shape'
import { wallText } from '@org-os/portals/write'
import { buildWall } from '../../server/portal/v2/wall.ts'
import { buildPortalSite } from '../../server/portal/site.ts'
import { whyOf } from '@org-os/portals/membrane'
import { readAccount } from '@org-os/portals/sources/account'
import { ACCOUNT_READER } from '../../server/portal/v2/accountReader.ts'
import { parseIcs, readCalendar } from '@org-os/portals/sources/calendar'
import { openFunding } from '@org-os/portals/sources/funding'
import { mkdtempSync } from './made.ts'

const M = 'PRIVATE-MARKER'
const PUBLIC = async () => ['93.184.216.34']
const again = (c: ReturnType<typeof parseWallConfig>) => parseWallConfig(wallText(c), c.name)
function fake(routes: Record<string, { status: number; body: unknown }>) {
  const seen: { url: string; auth: string | null }[] = []
  const f = (async (url: string, init?: RequestInit) => {
    seen.push({ url, auth: new Headers(init?.headers).get('authorization') })
    const r = routes[url]
    return r ? new Response(typeof r.body === 'string' ? r.body : JSON.stringify(r.body), { status: r.status }) : new Response('', { status: 404 })
  }) as unknown as typeof fetch
  return { f, seen }
}

describe('the account source', () => {
  const DID = 'did:plc:riverbendaaaaaaaaaaaaaaa'
  const routes = {
    [`https://plc.directory/${DID}`]: { status: 200, body: { id: DID, alsoKnownAs: ['at://riverbend.example'], service: [{ id: '#atproto_pds', type: 'AtprotoPersonalDataServer', serviceEndpoint: 'https://pds.example' }] } },
    [`https://pds.example/xrpc/com.atproto.repo.listRecords?repo=${encodeURIComponent(DID)}&collection=org.orgosnetwork.profile&limit=1`]: { status: 200, body: { records: [{ uri: `at://${DID}/org.orgosnetwork.profile/self`, value: { name: 'Riverbend Seed Library' } }] } },
    [`https://pds.example/xrpc/com.atproto.repo.listRecords?repo=${encodeURIComponent(DID)}&collection=org.orgosnetwork.need&limit=10`]: { status: 200, body: { records: [
      { uri: `at://${DID}/org.orgosnetwork.need/1`, value: { title: 'Cold storage advice', text: 'Our fridge is full.', status: 'open', createdAt: '2026-11-22T10:10:00Z', contact: M } },
      { uri: `at://${DID}/org.orgosnetwork.need/2`, value: { title: 'Old', status: 'closed' } },
    ] } },
  }
  it('reads the collection from the account\'s own PDS, with no credentials, through the membrane', async () => {
    const { f, seen } = fake(routes)
    const items = await readAccount({ did: DID, collection: 'org.orgosnetwork.need', limit: 10 }, { fetch: f, lookup: async () => ['93.184.216.34'], reader: ACCOUNT_READER })
    expect(items).toEqual([{ title: 'need', text: 'Cold storage advice', meta: 'Riverbend Seed Library', date: '2026-11-22' }])
    expect(items.map(whyOf)).toEqual(['on the account'])
    expect(JSON.stringify(items)).not.toContain(M)
    expect(seen.every(s => s.auth === null)).toBe(true)
  })
  it('an account it cannot read stops the build', async () => {
    await expect(readAccount({ did: 'did:plc:nobodyaaaaaaaaaaaaaaaaaa', collection: 'org.orgosnetwork.need', limit: 10 }, { fetch: fake({}).f, lookup: async () => ['93.184.216.34'], reader: ACCOUNT_READER })).rejects.toThrow('plc.directory answered 404')
  })
})

describe('the calendar source', () => {
  const ICS = ['BEGIN:VCALENDAR', 'BEGIN:VEVENT', 'SUMMARY:Network call', 'DTSTART:20261202T180000Z', 'URL:https://meet.example/x', `ORGANIZER:mailto:${M}`, 'END:VEVENT',
    'BEGIN:VEVENT', 'SUMMARY:Seed-cleaning day\\, Hillside', 'DTSTART;VALUE=DATE:20261206', 'END:VEVENT',
    'BEGIN:VEVENT', 'SUMMARY:Already past', 'DTSTART:20261101T100000Z', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n')
  it('parses events', () => expect(parseIcs(ICS)[1]).toEqual({ summary: 'Seed-cleaning day, Hillside', start: '2026-12-06' }))
  it('reads what is coming, soonest first, with no credentials', async () => {
    const { f, seen } = fake({ 'https://cal.example/a.ics': { status: 200, body: ICS } })
    const items = await readCalendar('https://cal.example/a.ics', ACCOUNT_READER, { fetch: f, lookup: PUBLIC }, new Date('2026-11-28T00:00:00Z'))
    expect(items).toEqual([{ title: 'Network call', date: '2026-12-02', href: 'https://meet.example/x' }, { title: 'Seed-cleaning day, Hillside', date: '2026-12-06' }])
    expect(JSON.stringify(items)).not.toContain(M)
    expect(seen[0]!.auth).toBeNull()
  })
  const FIVE = ['BEGIN:VCALENDAR', ...['20261130', '20261201', '20261203', '20261205', '20261207', '20261209'].flatMap((d, i) => ['BEGIN:VEVENT', `SUMMARY:Event ${i}`, `DTSTART;VALUE=DATE:${d}`, 'END:VEVENT']), 'END:VCALENDAR'].join('\r\n')
  const calWall = (source: string) => parseWallConfig(`portal: 2\nstarter: network\ntheme: plain\ncopy: { title: T, headline: H. }\nboards:\n  - kind: calendar\n    source: ${source}\n`, 'x')
  const calRepo = () => { const r = mkdtempSync(join(tmpdir(), 'portal-cal-')); mkdirSync(join(r, 'portals')); return r }
  const drawn = async (source: string, today?: string) => (await buildWall(calRepo(), calWall(source), { fetch: fake({ 'https://cal.example/a.ics': { status: 200, body: FIVE } }).f, lookup: PUBLIC, ...(today ? { today } : {}) })).boards[0]?.items.map(i => i.title)
  it('a calendar board takes a limit, spelled as every other source spells it; ten stays the default (6.3)', async () => {
    expect(await drawn('{ calendar: { url: "https://cal.example/a.ics", limit: 3 } }', '2026-12-01')).toEqual(['Event 1', 'Event 2', 'Event 3'])
    expect(await drawn('{ calendar: "https://cal.example/a.ics" }', '2026-12-01')).toEqual(['Event 1', 'Event 2', 'Event 3', 'Event 4', 'Event 5'])
    for (const n of [0, 51, 2.5]) expect(() => calWall(`{ calendar: { url: "https://cal.example/a.ics", limit: ${n} } }`), String(n)).toThrow(`boards[0].source.calendar.limit ${n} must be a whole number from 1 to 50`)
    expect(() => calWall('{ calendar: { url: "http://cal.example/a.ics" } }')).toThrow('must be an https:// address of a public calendar')
    // the file's own check says the address by its origin and path too, never a key its query carries (0.6.0)
    expect(() => calWall('{ calendar: "http://cal.example/a.ics?token=SECRETTOKEN" }')).toThrow('source.calendar "http://cal.example/a.ics" must be an https:// address of a public calendar')
    try { calWall('{ calendar: "http://cal.example/a.ics?token=SECRETTOKEN" }') } catch (e) { expect(String(e)).not.toMatch(/SECRET|token=/) }
    expect(() => calWall('{ calendar: { url: "https://cal.example/a.ics", every: 3 } }')).toThrow('every')
    expect(again(calWall('{ calendar: { url: "https://cal.example/a.ics", limit: 3 } }'))).toEqual(calWall('{ calendar: { url: "https://cal.example/a.ics", limit: 3 } }'))
  })
  it('what is coming is counted from the build\'s day, never the machine\'s clock (6.3)', async () => {
    vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2031-06-01T00:00:00Z'))
    try {
      expect(await drawn('{ calendar: "https://cal.example/a.ics" }', '2026-12-03')).toEqual(['Event 2', 'Event 3', 'Event 4', 'Event 5'])
    } finally { vi.useRealTimers() }
  })
  it('the Hub\'s build passes its day too: what is coming is counted from it, never the machine\'s clock (swarm B3)', async () => {
    const r = calRepo()
    writeFileSync(join(r, 'portals', 'x.yaml'), 'portal: 2\nstarter: network\ntheme: linen\ncopy: { title: T, headline: H. }\nboards:\n  - kind: calendar\n    source: { calendar: "https://cal.example/a.ics" }\n')
    writeFileSync(join(r, 'kms.yaml'), 'portal: { people: people.yaml }\n'); writeFileSync(join(r, 'people.yaml'), 'people: []\n')
    const out = join(mkdtempSync(join(tmpdir(), 'portal-cal-out-')), 'o')
    vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2031-06-01T00:00:00Z'))
    try {
      await buildPortalSite({ repo: r, name: 'x', audience: 'public', appDist: mkdtempSync(join(tmpdir(), 'portal-cal-app-')), out, now: '2026-12-03T10:00:00Z', fetch: fake({ 'https://cal.example/a.ics': { status: 200, body: FIVE } }).f, lookup: PUBLIC })
    } finally { vi.useRealTimers() }
    const model = JSON.parse(readFileSync(join(out, 'site', 'api', 'portal.json'), 'utf8')) as { boards: { items: { title: string }[] }[] }
    expect(model.boards[0]!.items.map(i => i.title)).toEqual(['Event 2', 'Event 3', 'Event 4', 'Event 5'])
  })
  it('a calendar\'s refusal says its origin and path, never the query or fragment, which can carry a key (0.6.0, SIDES.md, ruled 17 Dec 2026)', async () => {
    const e = String(await readCalendar('https://cal.example/a.ics?token=SECRETTOKEN#SECRETFRAG', ACCOUNT_READER, { fetch: fake({}).f, lookup: PUBLIC }).catch((x: unknown) => x))
    expect(e).toContain('calendar https://cal.example/a.ics: ')
    expect(e).not.toMatch(/SECRET|token=/)
  })
  it('a calendar that does not answer stops the build', async () =>
    await expect(readCalendar('https://cal.example/private.ics', ACCOUNT_READER, { fetch: fake({}).f, lookup: PUBLIC })).rejects.toThrow('answered 404'))
  it('a calendar is read through the guarded reader: a private host, a redirect and an answer over the bound are refused (0.4.1, item 1)', async () => {
    const at = (body: unknown, status = 200, headers: Record<string, string> = {}) => (async () => new Response(body as BodyInit, { status, headers })) as unknown as typeof fetch
    await expect(readCalendar('https://cal.example/a.ics', ACCOUNT_READER, { fetch: at(ICS), lookup: async () => ['10.0.0.7'] })).rejects.toThrow('calendar https://cal.example/a.ics')
    await expect(readCalendar('https://cal.example/a.ics', ACCOUNT_READER, { fetch: at('', 302, { location: 'https://elsewhere.example/a.ics' }), lookup: PUBLIC })).rejects.toThrow(/redirect|answered 302/)
    await expect(readCalendar('https://cal.example/a.ics', ACCOUNT_READER, { fetch: at('x'.repeat(512 * 1024 + 1)), lookup: PUBLIC })).rejects.toThrow('more than')
  })
})

describe('the funding source', () => {
  const dataset = {
    funders: [{ id: 'f1', kind: 'funder', name: 'Seed Fund', source: 'https://data.example/a.csv', retrieved_at: '2026-10-16', status: 'reviewed', reviewed_by: M, recipients: [M] }],
    pools: [{ id: 'p1', kind: 'pool', name: 'Seed Fund (Dec)', source: 'https://data.example/a.csv', retrieved_at: '2026-10-16', status: 'reviewed', recipients: [{ name: M, amount_usd: 1 }] }, { id: 'p2', name: 'Draft pool', status: 'draft' }],
    calls: { open: [{ id: 'c1', title: 'Wishlists', url: 'https://grants.example', closes: null, source: 'https://grants.example', retrieved_at: '2026-10-16', status: 'reviewed', reviewed_by_name: M }] },
    routes: [{ payout: { address: `0x${'b'.repeat(40)}` } }], people: [{ name: M }],
  }
  const path = join(mkdtempSync(join(tmpdir(), 'portal-fund-')), 'dataset.json')
  writeFileSync(path, JSON.stringify(dataset))
  it('funders, pools and open calls, each read, never a person, a reviewer or an address', () => {
    const read = openFunding(path)
    expect(read({ show: 'funders', limit: 10 })).toEqual([{ title: 'Seed Fund', meta: 'funder · read · from data.example · 2026-10-16' }])
    expect(read({ show: 'pools', limit: 10 }).map(i => i.title)).toEqual(['Seed Fund (Dec)'])
    expect(read({ show: 'calls', limit: 10 })).toEqual([{ title: 'Wishlists', meta: 'open call · read · from grants.example · 2026-10-16', href: 'https://grants.example' }])
    for (const show of ['funders', 'pools', 'calls'] as const) {
      const out = JSON.stringify(read({ show, limit: 10 }))
      expect(out).not.toContain(M); expect(out).not.toMatch(/0x[0-9a-f]{40}/i)
    }
  })
  it('no dataset stops the build', () => expect(() => openFunding('/nowhere/dataset.json')).toThrow('no co-fund dataset'))
})
