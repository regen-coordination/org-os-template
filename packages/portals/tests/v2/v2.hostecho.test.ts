import { describe, expect, it } from 'vitest'
import { readAccountNotes } from '../../src/sources/account.ts'
import type { AccountReader } from '../../src/sources/account.ts'

/** D2's echoes, ruled (p7D, 17 Dec 2026): a host read from the network (the account's own server, as its DID document names
 *  it) is printed in a 'Not read' line only once it passed the core's host rule, and never with a control character;
 *  otherwise the line says "its server". Every account and host is invented. */
const DID = `did:plc:${'hostecho'.padEnd(24, 'a')}`
const reader = (pds: string): AccountReader => ({
  async resolveDid() { return { pds } },
  async json() { return { json: { did: 'did:plc:someoneelse', collections: [] } } },
  pageLimit: 100, listMaxBytes: 1024 * 1024,
})
const said = async (pds: string) => {
  try { const r = await readAccountNotes(DID, { fetch: (() => { throw new Error('fetched') }) as never, reader: reader(pds) }); return JSON.stringify(r) } catch (e) { return String((e as Error).message) }
}

describe('a host read from the network is printed only after the host rule', () => {
  it('a public name is printed', async () => {
    expect(await said('https://pds.example.org')).toContain('Not read: pds.example.org did not answer a list of records.')
  })
  for (const [what, pds, hidden] of [['an address', 'https://10.0.0.5', '10.0.0.5'], ['a private name', 'https://wren-halvorsen.local', 'wren-halvorsen'], ['a bare name', 'https://wrenhalvorsen', 'wrenhalvorsen']] as const) {
    it(`${what} is not printed: the line says "its server"`, async () => {
      const m = await said(pds)
      expect(m).toContain('Not read: its server did not answer a list of records.')
      expect(m).not.toContain(hidden)
    })
  }
})
