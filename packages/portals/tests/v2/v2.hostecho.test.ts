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
  it('a reader\'s own problem goes through the same rule: a host that fails it says "its server", and no control character is kept (swarm K1 5)', async () => {
    const bell = String.fromCharCode(7), nl = String.fromCharCode(10)
    const resolving: AccountReader = { ...reader('https://pds.example.org'), async resolveDid() { return { problem: `wren-halvorsen.local answered 500${bell}${nl}and more` } } }
    const r1 = await readAccountNotes(DID, { fetch: (() => { throw new Error('fetched') }) as never, reader: resolving }).then(() => '', e => String((e as Error).message))
    expect(r1).toContain('its server answered 500')
    expect(r1).not.toMatch(/wren|[\u0000-\u001f\u007f]/)
    const asking: AccountReader = { ...reader('https://pds.example.org'), async json() { return { problem: `10.0.0.5 answered a redirect${bell}`, reason: 'redirect' } } }
    const r2 = await readAccountNotes(DID, { fetch: (() => { throw new Error('fetched') }) as never, reader: asking }).then(() => '', e => String((e as Error).message))
    expect(r2).toContain('its server answered a redirect')
    expect(r2).not.toMatch(/10\.0\.0\.5|[\u0000-\u001f\u007f]/)
    const fine: AccountReader = { ...reader('https://pds.example.org'), async json() { return { problem: 'pds.example.org answered 503', reason: 'status' } } }
    expect(await readAccountNotes(DID, { fetch: (() => { throw new Error('fetched') }) as never, reader: fine }).then(() => '', e => String((e as Error).message))).toContain('pds.example.org answered 503')
  })
})
