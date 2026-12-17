import { mkdirSync, writeFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { run } from '@org-os/portals/cli'
import { buildInMemory } from '@org-os/portals/browser'
import { parseWallConfig } from '@org-os/portals/shape'
import { drawDraft } from '../../server/portal/v2/screen.ts'
import { mkdtempSync } from './made.ts'

/** Swarm K1, ruled (p7D, 17 Dec 2026): no line a build says prints a board's heading, which is free text and can hold the
 *  listed words: it says 'board N'. One marker word in every heading, through the three that say lines: the command, the
 *  build in memory and the Hub's screen. The boards are the ones whose lines named a heading: drawn only in a preview, one
 *  reading data/development.yaml the folder lacks, one reading a library's own notes (none here, so empty; in memory,
 *  with no folder read). Every name is invented. */
const MARKER = 'Quillmarker'
const FILE = `portal: 2
starter: library
theme: linen
copy: { title: Riverbend, headline: H. }
boards:
  - kind: offer
    heading: ${MARKER} preview
    preview: true
    source: { list: [{ title: Bring a bucket }] }
  - kind: standing
    heading: ${MARKER} plans
    source: { development: riverbend }
  - kind: collections
    heading: ${MARKER} library
    source: { library: { own: true, limit: 3 } }
  - kind: offer
    heading: Join
    source: { list: [{ title: Count the crabs }] }
`
function repo() {
  const r = mkdtempSync(join(tmpdir(), 'heading-marker-')); mkdirSync(join(r, 'portals'))
  writeFileSync(join(r, 'portals', 'x.yaml'), FILE); writeFileSync(join(r, 'names.txt'), '')
  writeFileSync(join(r, 'kms.yaml'), 'portal: { people: people.yaml }\n'); writeFileSync(join(r, 'people.yaml'), 'people: []\n')
  return r
}
const ASSETS = new URL('../../../portals/assets/', import.meta.url)
const asset = (p: string) => readFile(new URL(p, ASSETS)).then(b => new Uint8Array(b))
const offline = (() => { throw new Error('fetched') }) as unknown as typeof fetch

describe('no line a build says names a board by its heading', () => {
  it('the command, the build in memory and the Hub\'s screen each say board N, and never the marker', async () => {
    const r = repo(), said: string[] = []
    const code = await run(['build', 'x', '--repo', r, '--out', join(r, 'out'), '--names', join(r, 'names.txt')], { out: l => said.push(l), err: l => said.push(l), cwd: r })
    expect(code, said.join('\n')).toBe(0)
    const command = said.join('\n')
    const mem = await buildInMemory({ wall: parseWallConfig(FILE, 'x'), preview: false, fetch: offline, reader: {} as never, names: () => () => true, asset, check: () => {} })
    const memory = mem.warnings.join('\n')
    const screen = (await drawDraft(r, parseWallConfig(FILE, 'x'), { fetch: offline })).said.join('\n')
    for (const [where, lines] of [['command', command], ['memory', memory], ['screen', screen]] as const) {
      expect(lines, `${where}: ${lines}`).not.toContain(MARKER)
      expect(lines, `${where}: ${lines}`).toMatch(/board \d/)
    }
    expect(command).toContain('board 1 is drawn only in a preview')
    expect(command).toContain('board 2 reads data/development.yaml')
    expect(command).toContain('board 3 had nothing to show')
    expect(memory).toContain('board 2 reads an org-os folder\'s own files')
  })
})
