// The Hub checks a snapshot's sums (portals 0.4.4 item 1; the index contract, item 6, gap h): it reads a snapshot folder
// through the engine's own check, so the window never shows a file a portal build refuses. Read at 1294d246: the engine
// checks every listed file against its sum (packages/portals/src/sources/index.ts:82), the Hub listed records/ with readdir
// and checked none (server/network-index/read.ts:81-91).
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { openIndex } from '@org-os/portals/sources/index'
import { readNetworkIndex } from '../../server/network-index/read.ts'

const root = mkdtempSync(join(tmpdir(), 'hub-sums-'))
afterAll(() => rmSync(root, { recursive: true, force: true }))

const RIVER = 'did:plc:riverbendeeeeeeeeeeeeeee'
const CE = 'org.riverbend.kb.claimEvidence'
const RECORD = { uri: `at://${RIVER}/${CE}/3k1`, did: RIVER, cid: 'bafy-3k1', firstSeen: '2026-12-01T06:00:00.000Z', value: { $type: CE, title: 'Recurring funding over one-off grants' } }
const sha = (text: string) => createHash('sha256').update(text).digest('hex')

/** A snapshot folder as the network tab writes one; `listed` false writes the records file without naming it in snapshot.json. */
function folder(o: { tamper?: boolean; listed?: boolean; rel?: string } = {}): string {
  const dir = mkdtempSync(join(root, 's-'))
  const rel = o.rel ?? `records/${CE}.json`
  const text = JSON.stringify({ records: [RECORD] })
  mkdirSync(join(dir, 'records'), { recursive: true })
  writeFileSync(join(dir, `records/${CE}.json`), o.tamper ? text.replace('Recurring', 'Changed') : text)
  const files = o.listed === false ? {} : { [rel]: sha(text) }
  writeFileSync(join(dir, 'snapshot.json'), JSON.stringify({ readAt: new Date().toISOString(), accounts: [{ name: 'Riverbend Commons', did: RIVER, handle: null }], files }))
  return dir
}
const engineRefusal = (dir: string): string | null => { try { openIndex(dir); return null } catch (e) { return (e as Error).message } }

describe('the Hub reads a snapshot through the engine’s sum check', () => {
  it('control: a folder whose files match their sums is read as before', () => {
    const dir = folder()
    expect(engineRefusal(dir)).toBeNull()
    const got = readNetworkIndex(dir)
    if (!('index' in got)) throw new Error(got.problem)
    expect(got.index.records.map(r => r.uri)).toEqual([RECORD.uri])
  })

  it('a record changed after its sum was written is refused, in the engine’s sentence, and nothing of it is shown', () => {
    const dir = folder({ tamper: true })
    const said = engineRefusal(dir)
    expect(said).toMatch(/does not match its sum in snapshot\.json/)
    expect(readNetworkIndex(dir)).toEqual({ problem: said })
  })

  it('a listed path that leaves the folder is refused as the engine refuses it', () => {
    const dir = folder({ rel: '../outside.json' })
    const said = engineRefusal(dir)
    expect(said).toMatch(/is not a file inside it/)
    expect(readNetworkIndex(dir)).toEqual({ problem: said })
  })

  it('a records file snapshot.json does not list is not read, as the engine does not read it', () => {
    const got = readNetworkIndex(folder({ listed: false }))
    if (!('index' in got)) throw new Error(got.problem)
    expect(got.index.records).toEqual([])
    expect(got.index.members.map(m => m.name)).toEqual(['Riverbend Commons'])
  })
})
