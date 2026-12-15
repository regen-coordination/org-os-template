import { writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { whyOf } from '@org-os/portals/membrane'
import { readAccount } from '@org-os/portals/sources/account'
import { ACCOUNT_READER } from '../../server/portal/v2/accountReader.ts'
import { parseIcs, readCalendar } from '@org-os/portals/sources/calendar'
import { openFunding } from '@org-os/portals/sources/funding'
import { mkdtempSync } from './made.ts'

const M = 'PRIVATE-MARKER'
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
    const items = await readCalendar('https://cal.example/a.ics', f, new Date('2026-11-28T00:00:00Z'))
    expect(items).toEqual([{ title: 'Network call', date: '2026-12-02', href: 'https://meet.example/x' }, { title: 'Seed-cleaning day, Hillside', date: '2026-12-06' }])
    expect(JSON.stringify(items)).not.toContain(M)
    expect(seen[0]!.auth).toBeNull()
  })
  it('a calendar that does not answer stops the build', async () =>
    await expect(readCalendar('https://cal.example/private.ics', fake({}).f)).rejects.toThrow('answered 404'))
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
