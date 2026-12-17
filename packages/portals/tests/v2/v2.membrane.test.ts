import { describe, expect, it } from 'vitest'
import type { Admitted, WallItem } from '@org-os/portals/model'
import { admit, project, readList, whyOf } from '@org-os/portals/membrane'

describe('the membrane', () => {
  it('readList admits each item of the portal file, in order, saying why', () => {
    const items = readList({ list: [{ title: 'A' }, { title: 'B', href: 'https://example.org' }] })
    expect(items).toEqual([{ title: 'A', written: true }, { title: 'B', href: 'https://example.org', written: true }])
    expect(items.map(whyOf)).toEqual(['in the portal file', 'in the portal file'])
  })

  it('readList copies: a later change to the file object does not reach the page', () => {
    const spec = { list: [{ title: 'A' }] }
    const items = readList(spec)
    spec.list[0]!.title = 'changed'
    expect(items[0]!.title).toBe('A')
  })

  it('an object nobody admitted has no reason', () => {
    expect(whyOf({ title: 'x' })).toBeUndefined()
  })

  it('admit refuses what is not an item', () => {
    expect(() => admit('in the portal file', null)).toThrow('not an item')
    expect(() => admit('in the portal file', [])).toThrow('not an item')
  })

  it('a raw record does not type as admitted (tsc pins this line)', () => {
    // @ts-expect-error a plain object is not Admitted: only admit() makes one
    const raw: Admitted<WallItem> = { title: 'x' }
    expect(whyOf(raw)).toBeUndefined()
  })

  const M = 'PRIVATE-MARKER'
  const member = { name: 'Valley Commons', did: 'did:plc:bbb' }
  const rec = (collection: string, record: Record<string, unknown>, m: typeof member | undefined = member) => ({ member: m, collection, uri: `at://x/${collection}/1`, record })

  it('an index record: display fields only, and only from a member the index reads', () => {
    const r = admit('published to the index', rec('xyz.regencoordination.kb.encyclopediaEntry', { title: 'Local nodes', summary: 'How they start.', last_reviewed: '2026-09-20', public_use: 'reviewed-for-explanation', provenance: M, ai_assisted: true, url: 'https://knowledge.example/a' }))
    expect(r).toEqual({ title: 'entry', text: 'Local nodes', meta: 'Valley Commons · unreviewed', date: '2026-09-20', href: 'https://knowledge.example/a' })
    expect(admit('published to the index', { ...rec('xyz.a.kb.resource', { title: 'x', public_use: 'ok-with-caveat' }), member: undefined })).toBeNull()
    expect(admit('published to the index', rec('xyz.a.kb.resource', { title: 'x', public_use: 'ok-with-caveat' }, { ...member, connect: false } as typeof member))).toBeNull()
    expect(admit('published to the index', rec('xyz.a.kb.resource', { title: 'x', public_use: 'internal-only' }))).toBeNull()
  })
  it('a need or offer shows only while open', () => {
    expect(admit('published to the index', rec('org.orgosnetwork.need', { title: 'Cold storage', status: 'open', createdAt: '2026-11-22T10:10:00.000Z' }))).toMatchObject({ title: 'need', text: 'Cold storage', date: '2026-11-22' })
    expect(admit('published to the index', rec('org.orgosnetwork.offer', { title: 'Facilitation', status: 'closed' }))).toBeNull()
  })
  it('a funding entry is always read, with its source and day, and never an address or a reviewer', () => {
    const r = admit('read from public pages', { kind: 'pool', entry: { name: 'Seed pool', source: 'https://data.example/x.csv', retrieved_at: '2026-10-16', status: 'reviewed', reviewed_by: M, addresses: [`0x${'a'.repeat(40)}`], recipients: [{ name: M }] } })
    expect(r).toEqual({ title: 'Seed pool', meta: 'pool · read · from data.example · 2026-10-16' })
    expect(JSON.stringify(r)).not.toContain(M)
    expect(admit('read from public pages', { kind: 'funder', entry: { name: 'Old', status: 'draft' } })).toBeNull()
  })
  it('a calendar event: its title, day and https link', () => {
    expect(admit('a public calendar', { summary: 'Network call', start: '2026-12-02T18:00:00Z', url: 'https://meet.example/x', organizer: M })).toEqual({ title: 'Network call', date: '2026-12-02', href: 'https://meet.example/x' })
    expect(admit('a public calendar', { summary: 'No day' })).toBeNull()
  })
  it('the projection is the only way out: project returns the rule\'s pick, not the raw read', () => {
    const raw = { title: 'A', secret: M }
    expect(project('in the portal file', raw)).toEqual({ title: 'A', written: true })
  })
})
