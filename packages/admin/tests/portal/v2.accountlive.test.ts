import { mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parseWallConfig } from '@org-os/portals/shape'
import { buildParts, buildWall } from '../../server/portal/v2/wall.ts'
import { mkdtempSync } from './made.ts'

/** Line e, phase B (16 Dec 2026): the Hub's live draw of a Datasets board fetches no picture and shows none, whatever it
 *  is handed: only the static build has pictures. Every host, account and address is invented; fetch and lookup are fakes. */
const DID = 'did:plc:abcdefghijklmnopqrstuvwx', PDS = 'https://pds.example.org'
const held: Record<string, Record<string, unknown>[]> = {
  'app.certified.actor.organization': [{ displayName: 'Riverbend Seed Library' }],
  'cx.vmx.matadisco': [{ resource: 'https://data.example.org/seeds.json', publishedAt: '2026-11-20T00:00:00Z', preview: { url: 'https://data.example.org/seeds.png', mimeType: 'image/png' } }],
}
const asked: string[] = []
const fetch = (async (url: string) => {
  asked.push(url)
  const u = new URL(url), q = u.searchParams, say = (b: unknown) => new Response(JSON.stringify(b), { status: 200 })
  if (u.hostname === 'plc.directory') return say({ id: DID, alsoKnownAs: [], service: [{ id: '#atproto_pds', type: 'AtprotoPersonalDataServer', serviceEndpoint: PDS }] })
  if (u.hostname !== 'pds.example.org') return new Response(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), { status: 200, headers: { 'content-type': 'image/png' } })
  const c = q.get('collection')!, rows = held[c] ?? []
  return say({ records: rows.map((value, i) => ({ uri: `at://${DID}/${c}/${i}`, value })) })
}) as unknown as typeof globalThis.fetch
const repo = () => {
  const r = mkdtempSync(join(tmpdir(), 'portal-live-')); mkdirSync(join(r, 'private'))
  writeFileSync(join(r, 'kms.yaml'), 'portal: { people: private/people.yaml }\n')
  writeFileSync(join(r, 'private', 'people.yaml'), 'people: []\n')
  return r
}
const wall = parseWallConfig(`portal: 2\nstarter: group\nabout: "${DID}"\ntheme: linen\ncopy: { title: Riverbend, headline: H. }\nboards:\n  - kind: cards\n    heading: Datasets\n    source: { account: { did: "${DID}", reads: datasets, limit: 3 } }\n`, 'x')

describe('the Hub\'s live draw of a Datasets board', () => {
  it('asks for no picture, even when handed a way to, and draws none', async () => {
    let pictures = 0
    const r = repo(), deps = { fetch, lookup: async () => ['93.184.216.34'], picture: async () => { pictures++; return `previews/${'d'.repeat(64)}.png` } }
    const m = await buildWall(r, wall, deps), parts = await buildParts(r, wall, m, deps)
    expect(m.boards[0]!.items.map(i => i.title)).toEqual(['data.example.org/seeds.json'])
    expect(JSON.stringify([m, parts])).not.toContain('preview')
    expect(pictures).toBe(0); expect(asked.filter(u => u.includes('seeds.png'))).toEqual([])
  })
})
