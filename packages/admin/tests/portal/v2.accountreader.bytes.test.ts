// The Hub's account reader reads a picture as bytes (line e, phase B, p7D 16 Dec 2026, 03:03Z): the shared core's one
// reader under every guard, for the engine's static build of a dataset's preview. Every host here is invented; the fetch
// is a fake and the lookup answers for it, so nothing is sent.
import { describe, expect, it } from 'vitest'
import { ACCOUNT_READER } from '../../server/portal/v2/accountReader.ts'

const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0xff, 0x00])
const PUBLIC = async () => ['93.184.216.34']
function fake(bytes: Uint8Array, headers: Record<string, string> = { 'content-type': 'image/png' }, status = 200) {
  const calls: string[] = []
  const fetch = (async (url: string) => { calls.push(url); return { ok: status >= 200 && status < 300, status, type: 'basic', headers: { get: (k: string) => headers[k.toLowerCase()] ?? null }, body: new Response(bytes as Uint8Array<ArrayBuffer>).body } }) as unknown as typeof globalThis.fetch
  return { fetch, calls }
}

describe('the Hub\'s account reader reads a picture as bytes', () => {
  it('a public https picture is its bytes as they came, with the type its answer says', async () => {
    const f = fake(PNG)
    const got = await ACCOUNT_READER.bytes!('https://img.example.org/p.png', { fetch: f.fetch, lookup: PUBLIC }, { maxBytes: 1024 })
    expect('bytes' in got && [...got.bytes]).toEqual([...PNG])
    expect('type' in got && got.type).toBe('image/png')
    expect(f.calls).toEqual(['https://img.example.org/p.png'])
  })

  it('a private address, a host by number, not https, a redirect and a picture over the cap are refused, in a sentence', async () => {
    for (const [url, lookup, reason] of [['https://img.example.org/p.png', async () => ['10.0.0.5'], 'not-public'], ['https://127.0.0.1/p.png', PUBLIC, 'refused'], ['http://img.example.org/p.png', PUBLIC, 'refused']] as const) {
      const f = fake(PNG), got = await ACCOUNT_READER.bytes!(url, { fetch: f.fetch, lookup }, { maxBytes: 1024 })
      expect(got, url).toEqual({ problem: expect.stringMatching(/^Not read: /), reason })
      expect(f.calls, url).toEqual([])
    }
    expect(await ACCOUNT_READER.bytes!('https://img.example.org/p.png', { fetch: fake(PNG, {}, 302).fetch, lookup: PUBLIC }, { maxBytes: 1024 })).toEqual({ problem: expect.stringMatching(/^Not read: /), reason: 'redirect' })
    expect(await ACCOUNT_READER.bytes!('https://img.example.org/p.png', { fetch: fake(new Uint8Array(2048)).fetch, lookup: PUBLIC }, { maxBytes: 1024 })).toEqual({ problem: 'Not read: img.example.org sent more than 1 KB.', reason: 'too-big' })
  })
})
