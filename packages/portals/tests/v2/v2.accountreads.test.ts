import { describe, expect, it } from 'vitest'
import { parseWallConfig } from '@org-os/portals/shape'

/** Line e, phase B (16 Dec 2026, p7D's brief of 02:33Z): an account's reading lists on a links board and its datasets on
 *  a cards board, said in the portal file by `reads`. Every account, address, record and name here is invented. */
const DID = 'did:plc:abcdefghijklmnopqrstuvwx'
const file = (board: string) => parseWallConfig(`portal: 2\nstarter: group\nabout: "${DID}"\ntheme: linen\ncopy: { title: Riverbend, headline: H. }\nboards:\n${board}`, 'x')
const board = (kind: string, account: string) => `  - kind: ${kind}\n    heading: H\n    source: { account: { did: "${DID}", ${account} } }\n`

describe('the portal file says what an account board reads', () => {
  it('a links board reads the account\'s reading lists, and a cards board its datasets, with a limit', () => {
    expect(file(board('links', 'reads: reading-lists, limit: 8')).boards[0]!.source).toEqual({ account: { did: DID, reads: 'reading-lists', limit: 8 } })
    expect(file(board('cards', 'reads: datasets, limit: 6')).boards[0]!.source).toEqual({ account: { did: DID, reads: 'datasets', limit: 6 } })
    expect(file(board('cards', 'reads: datasets')).boards[0]!.source).toEqual({ account: { did: DID, reads: 'datasets', limit: 10 } })
  })

  it('reads is one of the two, and never Semble\'s or Matadisco\'s own names', () => {
    for (const reads of ['semble', 'network.cosmik.collection', 'matadisco', 'cx.vmx.matadisco', 'collections', '7']) expect(() => file(board('links', `reads: ${reads}`)), reads).toThrow(/reads/)
  })

  it('reading lists only on a links board, datasets only on a cards board', () => {
    expect(() => file(board('cards', 'reads: reading-lists'))).toThrow(/reading-lists.*links/)
    expect(() => file(board('links', 'reads: datasets'))).toThrow(/datasets.*cards/)
    expect(() => file(board('notes', 'reads: datasets'))).toThrow(/datasets.*cards/)
  })

  it('reads with a collection or subjects on the same source is refused, by name', () => {
    expect(() => file(board('links', 'reads: reading-lists, collection: org.example.thing'))).toThrow(/reads.*collection/)
    expect(() => file(board('cards', 'reads: datasets, subjects: 3'))).toThrow(/subjects/)
  })

  it('a links or cards board reads an account only through reads', () => {
    expect(() => file(board('links', 'limit: 8'))).toThrow(/reads: reading-lists/)
    expect(() => file(board('cards', 'collection: org.orgosnetwork.need'))).toThrow(/reads: datasets/)
  })

  it('the account is still the portal\'s own', () => {
    expect(() => file(board('links', 'reads: reading-lists').replace(DID, 'did:plc:zyxwvutsrqponmlkjihgfedc'))).toThrow(/own account/)
  })

  it('an account board with no reads is read as before', () => {
    expect(file(board('notes', 'limit: 8')).boards[0]!.source).toEqual({ account: { did: DID, limit: 8 } })
  })
})
