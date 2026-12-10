/** The Commons view's reader (refi-dao-os `docs/agent-plans/2026-11-16-commons-portal.md`, A3): what a published
 *  knowledge commons serves, read from its checkout's public files and its KOI node's /health. A status is never
 *  guessed: a node that can't be read is a snapshot, never live. */
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { readCommons, type CommonsInput } from '../../server/portal/commons.ts'
import { HEALTH, commons } from './commons.fixture.ts'
import { mkdtempSync } from './made.ts'

const NOW = new Date('2026-11-16T12:00:00Z')

const answer = (body: unknown, status = 200) => async () => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
const input = (root: string, over: Partial<CommonsInput> = {}): CommonsInput => ({
  name: 'Test Commons', root, site: 'https://knowledge.example', koiHealth: 'https://koi.example/health', ...over,
})
const read = (root: string, fetchImpl: typeof fetch, over: Partial<CommonsInput> = {}) =>
  readCommons(input(root, over), { fetchImpl, now: () => NOW, timeoutMs: 50 })

describe('readCommons: the KOI node', () => {
  it('is live when /health answers ok, and its numbers win over the build snapshot', async () => {
    const c = await read(commons(), answer(HEALTH))
    expect(c.koi).toEqual({
      status: 'live', address: 'https://koi.example/koi-net', rid: 'orn:koi-net.node:test-commons+abc',
      admission: 'allowlist', peers: 0, checkedAt: NOW.toISOString(),
    })
    expect(c.total).toBe(11)
    expect(c.origins).toEqual([{ name: 'Airtable', count: 3 }, { name: 'Blog', count: 3 }, { name: 'Registry & topics', count: 1 }])
    expect(c.typed).toBe(4)
  })

  it('is a snapshot, never live, when /health cannot be reached: the manifest gives the numbers', async () => {
    const c = await read(commons(), async () => { throw new TypeError('fetch failed') })
    expect(c.koi.status).toBe('snapshot')
    expect(c.koi.checkedAt).toBeNull()
    expect(c.koi.peers).toBeNull()
    expect(c.total).toBe(10)
    expect(c.origins).toEqual([{ name: 'Airtable', count: 3 }, { name: 'Blog', count: 2 }, { name: 'Registry & topics', count: 1 }])
  })

  it('is a snapshot on an HTTP error, a body that is not a health report, or a timeout', async () => {
    expect((await read(commons(), answer({}, 503))).koi.status).toBe('snapshot')
    expect((await read(commons(), answer({ status: 'fine' }))).koi.status).toBe('snapshot')
    const hang: typeof fetch = (_url, init) => new Promise((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(new DOMException('timed out', 'TimeoutError')))
    })
    expect((await read(commons(), hang)).koi.status).toBe('snapshot')
  })

  it('says degraded or starting as the node does', async () => {
    expect((await read(commons(), answer({ ...HEALTH, status: 'degraded' }))).koi.status).toBe('degraded')
    expect((await read(commons(), answer({ ...HEALTH, status: 'starting' }))).koi.status).toBe('starting')
  })

  it('does not fetch without a health address, and only fetches https', async () => {
    const spy = vi.fn(answer(HEALTH))
    expect((await read(commons(), spy, { koiHealth: undefined })).koi.status).toBe('snapshot')
    expect((await read(commons(), spy, { koiHealth: 'http://koi.example/health' })).koi.status).toBe('snapshot')
    expect(spy).not.toHaveBeenCalled()
  })

  it('takes the node RID from the config when the node is not read, and from the node when it is', async () => {
    const down = async () => { throw new TypeError('fetch failed') }
    expect((await read(commons(), down, { koiRid: 'orn:koi-net.node:from-config' })).koi.rid).toBe('orn:koi-net.node:from-config')
    expect((await read(commons(), down)).koi.rid).toBeNull()
    expect((await read(commons(), answer(HEALTH), { koiRid: 'orn:koi-net.node:from-config' })).koi.rid).toBe(HEALTH.node_rid)
  })
})

describe('readCommons: the other ways in', () => {
  it('reads AT Proto from knowledge.json and the API: the DID, the records that carry an at:// URI, the lexicons', async () => {
    const c = await read(commons(), answer(HEALTH))
    expect(c.atproto).toEqual({ did: 'did:plc:test', records: 5, lexicons: ['xyz.example.kb.resource', 'xyz.example.kb.signal'], stage: 'unset' })
    expect((await read(commons(), answer(HEALTH), { atprotoStage: 'development' })).atproto.stage).toBe('development')
  })

  it('counts the API by type, every entry', async () => {
    const c = await read(commons(), answer(HEALTH))
    expect(c.types).toEqual([{ name: 'resource', count: 3 }, { name: 'signal', count: 3 }])
    expect(c.api).toEqual({ address: 'https://knowledge.example/api/index.json', readers: 'Steward login' })
    expect((await read(commons(), answer(HEALTH), { siteReaders: 'Peers login' })).api.readers).toBe('Peers login')
  })

  it('lists the MCP tools from the server source, at the site’s /mcp', async () => {
    const c = await read(commons(), answer(HEALTH))
    expect(c.mcp).toEqual({ endpoint: 'https://knowledge.example/mcp', tools: ['search_commons', 'get_page'] })
  })

  it('carries the config’s peers, asks and next steps, the read time and the names', async () => {
    const peers = [{ name: 'Regen KOI', line: 'their coordinator', state: 'proposed' as const }]
    const asks = [{ title: 'An edge', text: 'Approve our node.' }]
    const next = [{ title: 'Connect', text: 'Once the edge is approved.', label: 'next' }]
    const c = await read(commons(), answer(HEALTH), { peers, asks, next })
    expect(c).toMatchObject({ name: 'Test Commons', site: 'https://knowledge.example', readAt: NOW.toISOString(), peers, asks, next })
    const bare = await read(commons(), answer(HEALTH))
    expect([bare.peers, bare.asks, bare.next]).toEqual([[], [], []])
  })
})

describe('readCommons: what never leaves it', () => {
  it('carries no local path: the checkout’s root stays in the reader', async () => {
    const root = commons()
    const out = JSON.stringify(await read(root, answer(HEALTH)))
    expect(out).not.toContain(root)
    expect(out).not.toContain(tmpdir())
  })

  it('names the missing file by its place in the commons, not by the local path', async () => {
    const root = mkdtempSync(join(tmpdir(), 'commons-empty-'))
    await expect(read(root, answer(HEALTH))).rejects.toThrow('app/public/.well-known/koi-manifest.json')
    await expect(read(root, answer(HEALTH))).rejects.not.toThrow(root)
  })
})
