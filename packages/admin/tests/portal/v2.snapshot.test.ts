import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { WallPage } from '../../app/src/portal/wall/WallPage.tsx'
import { parseWallConfig } from '../../server/portal/v2/shape.ts'
import { openIndex } from '../../server/portal/v2/sources/index.ts'
import { buildWall } from '../../server/portal/v2/wall.ts'
import { mkdtempSync } from './made.ts'

const M = 'PRIVATE-MARKER'
/** A snapshot folder as the network tab writes one (~/.cache/org-os-network/snapshot): snapshot.json (the accounts,
 *  the reading, a sha256 per file) and records/<collection>.json. */
function snapshot(opts: { firstReading: boolean; tamper?: boolean }) {
  const dir = mkdtempSync(join(tmpdir(), 'portal-snapshot-'))
  mkdirSync(join(dir, 'records'))
  const files: Record<string, string> = {}
  const put = (rel: string, body: object) => { const text = JSON.stringify(body); writeFileSync(join(dir, rel), text); files[rel] = createHash('sha256').update(text).digest('hex') }
  const seen = '2026-11-28T04:22:08.376Z'
  put('records/xyz.example.kb.encyclopediaEntry.json', { collection: 'xyz.example.kb.encyclopediaEntry', records: [
    { uri: 'at://did:plc:aaa/xyz.example.kb.encyclopediaEntry/1', did: 'did:plc:aaa', firstSeen: seen, value: { title: 'Older note', public_use: 'ok-with-caveat', domain: 'funding', last_reviewed: '2026-09-01', provenance: M } },
    { uri: 'at://did:plc:aaa/xyz.example.kb.encyclopediaEntry/2', did: 'did:plc:aaa', firstSeen: seen, value: { title: 'Newer note', public_use: 'ok-with-caveat', domain: 'funding', last_reviewed: '2026-10-01' } },
    { uri: 'at://did:plc:aaa/xyz.example.kb.encyclopediaEntry/3', did: 'did:plc:aaa', firstSeen: seen, value: { title: `${M} internal`, domain: 'funding', last_reviewed: '2026-11-01', public_use: 'internal' } },
  ] })
  put('records/app.certified.actor.organization.json', { collection: 'app.certified.actor.organization', records: [
    { uri: 'at://did:plc:bbb/app.certified.actor.organization/self', did: 'did:plc:bbb', firstSeen: seen, value: { longDescription: { value: `${M} led by a person` }, urls: [{ url: 'https://bbb.example' }], location: M } },
  ] })
  writeFileSync(join(dir, 'snapshot.json'), JSON.stringify({ readAt: seen, firstReading: opts.firstReading, accounts: [
    { name: 'Commons', did: 'did:plc:aaa', records: 3 }, { name: 'Coop', did: 'did:plc:bbb', records: 1 }, { name: 'Not yet', did: null, records: 0 },
  ], files }))
  if (opts.tamper) writeFileSync(join(dir, 'records', 'xyz.example.kb.encyclopediaEntry.json'), readFileSync(join(dir, 'records', 'xyz.example.kb.encyclopediaEntry.json'), 'utf8').replace('Older', 'Edited'))
  return dir
}

describe('the index source, read from a snapshot', () => {
  it('reads the accounts and records through the membrane', () => {
    const read = openIndex(snapshot({ firstReading: true }), { now: Date.parse('2026-11-28T12:00:00Z') })
    expect(read('members', { limit: 10 }).map(i => [i.title, i.text])).toEqual([
      ['Commons', 'publishing · nothing in its own words yet'], ['Coop', undefined], ['Not yet', 'no account yet'],
    ])
    expect(read('notes', { limit: 10, subject: 'funding' }).map(i => i.text)).toEqual(['Newer note', 'Older note'])
    expect(JSON.stringify([read('members', { limit: 10 }), read('notes', { limit: 10 }), read('latest', { limit: 10 })])).not.toContain(M)
    expect(read.reading).toEqual({ readAt: '2026-11-28T04:22:08.376Z', firstReading: true })
  })
  it('refuses a snapshot whose files do not match their sums', () => {
    expect(() => openIndex(snapshot({ firstReading: true, tamper: true }), { now: Date.parse('2026-11-28T12:00:00Z') })).toThrow('does not match')
  })
  it('on a first reading, published lately says it has no order yet', async () => {
    const repo = mkdtempSync(join(tmpdir(), 'portal-snap-wall-'))
    mkdirSync(join(repo, 'private')); writeFileSync(join(repo, 'kms.yaml'), 'portal: { people: private/people.yaml }\n'); writeFileSync(join(repo, 'private', 'people.yaml'), 'people: []\n')
    const cfg = parseWallConfig('portal: 2\nstarter: network\ntheme: plain\ncopy: { title: T, headline: H }\nboards:\n  - kind: latest\n    source: { index: {} }\n', 'net')
    const first = await buildWall(repo, cfg, { fetch, index: openIndex(snapshot({ firstReading: true }), { now: Date.parse('2026-11-28T12:00:00Z') }) })
    expect(first.boards[0]!.lead).toBe('This is the first reading of the network (28 Nov 2026, 04:22 UTC): nothing has an order of publishing yet. Until the next reading, these are the notes by the date each gives itself.')
    expect(renderToString(createElement(WallPage, { model: first }))).toContain('nothing has an order of publishing yet')
    const later = await buildWall(repo, cfg, { fetch, index: openIndex(snapshot({ firstReading: false }), { now: Date.parse('2026-11-28T12:00:00Z') }) })
    expect(later.boards[0]!.lead).toBeUndefined()
  })
})
