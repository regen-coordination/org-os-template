import { readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parseWallConfig } from '@org-os/portals/shape'
import { buildWall, type WallDeps } from '@org-os/portals/wall'
import type { AccountReader } from '@org-os/portals/sources/account'
import { mkdtempSync } from './made.ts'

/** 0.3.1, item C (p7D's ruling, 16 Dec 2026): a needs board says `reads: needs`, a word, and the engine maps it to the type
 *  inside, so a group's public file never holds a working type name; a file that already says `collection:` still
 *  reads. Every account and need is invented. */
const DID = `did:plc:${'readsneeds'.padEnd(24, 'a')}`, NEED = 'org.orgosnetwork.need'
function reader(asked: string[]): AccountReader {
  const all: Record<string, Record<string, unknown>[]> = { 'app.certified.actor.organization': [{ displayName: 'Example Kiln Group' }], [NEED]: [{ title: 'A second kiln', status: 'open', createdAt: '2026-12-01T00:00:00Z' }, { title: 'Seed storage', status: 'open', createdAt: '2026-12-02T00:00:00Z' }] }
  return {
    async resolveDid() { return { pds: 'https://pds.example.org' } },
    async json(url) {
      asked.push(url)
      const u = new URL(url), q = u.searchParams
      if (u.pathname.endsWith('describeRepo')) return { json: { did: DID, collections: Object.keys(all) } }
      return { json: { records: (all[q.get('collection')!] ?? []).map((value, i) => ({ uri: `at://${DID}/${q.get('collection')}/${i}`, value })) } }
    },
    pageLimit: 100, listMaxBytes: 1024 * 1024,
  }
}
const wall = (source: string) => parseWallConfig(`portal: 2\nstarter: group\nabout: "${DID}"\ntheme: linen\ncopy: { title: Example, headline: H. }\nboards:\n  - kind: needs\n    source: { account: { did: "${DID}", ${source} } }\n`, 'x')
const deps = (asked: string[]): WallDeps => ({ fetch: (() => { throw new Error('fetched') }) as unknown as typeof fetch, reader: reader(asked), names: () => () => true })

describe('a needs board reads the account\'s needs by a word (0.3.1, item C)', () => {
  it('reads: needs is read, on a needs board only, and draws what collection: would', async () => {
    expect(wall('reads: needs').boards[0]!.source).toEqual({ account: { did: DID, reads: 'needs', limit: 10 } })
    const a: string[] = [], b: string[] = []
    const byWord = await buildWall(mkdtempSync(join(tmpdir(), 'needs-')), wall('reads: needs'), deps(a))
    const byType = await buildWall(mkdtempSync(join(tmpdir(), 'needs-')), wall(`collection: ${NEED}`), deps(b))
    expect(byType.boards[0]!.items.length).toBe(2)
    expect(byWord.boards[0]!.items.map(i => [i.title, i.text])).toEqual(byType.boards[0]!.items.map(i => [i.title, i.text]))
    expect(a.some(u => u.includes(`collection=${NEED}`))).toBe(true)
    expect(() => parseWallConfig(`portal: 2\nstarter: group\nabout: "${DID}"\ntheme: linen\ncopy: { title: E, headline: H. }\nboards:\n  - kind: links\n    source: { account: { did: "${DID}", reads: needs } }\n`, 'x')).toThrow(/reads: needs is read only on a needs board/)
  })
  it('the group starter writes the word, never the type name', () => {
    const text = readFileSync(new URL('../../starters/group-account.yaml', import.meta.url), 'utf8')
    expect(text).not.toContain('orgosnetwork')
    expect(text).toContain('reads: needs')
  })
})
