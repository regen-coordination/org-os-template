/** The Commons view through the portal's sanitiser (refi-dao-os `docs/agent-plans/2026-11-16-commons-portal.md`, A5):
 *  a commons model passes `cleanModel` unchanged and `leaks` finds nothing, with a people file's handles loaded. The
 *  sanitiser reads two keys by convention: an object whose `access` is not 'open' is a group's own, and `sources`
 *  keeps only URLs. The commons model uses neither for anything else. */
import { describe, expect, it } from 'vitest'
import { cleanModel, leaks } from '../../server/portal/sanitise.ts'
import { readCommons } from '../../server/portal/commons.ts'
import type { PortalCommons } from '../../app/src/portal/commons.model.ts'
import { HEALTH, commons } from './commons.fixture.ts'

const MODEL: PortalCommons = {
  name: 'Test Commons', site: 'https://knowledge.example', readAt: '2026-11-16T12:00:00.000Z', total: 10, typed: 4,
  origins: [{ name: 'Airtable', count: 3 }, { name: 'Blog', count: 2 }],
  types: [{ name: 'resource', count: 3 }],
  koi: { status: 'live', address: 'https://koi.example/koi-net', rid: 'orn:koi-net.node:test+abc', admission: 'allowlist', peers: 0, checkedAt: '2026-11-16T12:00:00.000Z' },
  atproto: { did: 'did:plc:test', records: 5, lexicons: ['xyz.example.kb.resource'], stage: 'development' },
  mcp: { endpoint: 'https://knowledge.example/mcp', tools: ['search_commons'] },
  api: { address: 'https://knowledge.example/api/index.json', readers: 'Steward login' },
  peers: [{ name: 'Regen KOI', line: 'their coordinator', state: 'proposed' }],
  asks: [{ title: 'The coordinator edge', text: 'Its node RID and the handshake URL.' }],
  next: [{ title: 'Connect', text: 'Once the answers are in.', label: 'next' }],
}

describe('a commons model through the sanitiser', () => {
  it('comes out of cleanModel as it went in', () => {
    const model = structuredClone({ commons: MODEL })
    const stats = cleanModel(model)
    expect(model).toEqual({ commons: MODEL })
    expect(stats).toEqual({ blankedSources: 0, droppedSources: 0, droppedGroup: [] })
  })

  it('has nothing leaks() would refuse, with handles loaded', () => {
    const model = structuredClone({ commons: MODEL })
    expect(leaks(model, cleanModel(model), ['kestrel', 'river-k'])).toEqual([])
  })

  it('is still caught when a person’s handle gets into its copy', () => {
    const model = structuredClone({ commons: { ...MODEL, asks: [{ title: 'Ask river-k', text: 'x' }] } })
    expect(leaks(model, cleanModel(model), ['river-k'])).toEqual(['a person handle appears (1 hits)'])
  })

  it('holds for what readCommons builds, live and as a snapshot', async () => {
    for (const fetchImpl of [async () => Response.json(HEALTH), async () => { throw new TypeError('fetch failed') }]) {
      const read = await readCommons({ name: 'Test Commons', root: commons(), site: 'https://knowledge.example', koiHealth: 'https://koi.example/health' }, { fetchImpl })
      const model = structuredClone({ commons: read })
      const stats = cleanModel(model)
      expect(model).toEqual({ commons: read })
      expect(leaks(model, stats, ['kestrel'])).toEqual([])
    }
  })
})
