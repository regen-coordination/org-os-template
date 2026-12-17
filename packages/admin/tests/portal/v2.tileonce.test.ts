import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { mkdtempSync } from './made.ts'

/** The single read holds through the Hub's tile verb (0.4.1, swarm I1 lead 4, ruled): a file rewritten while the gate
 *  reads is packed as the gate read it. The engine's gate is wrapped to rewrite the file after it was handed the set. */
// the engine's gate module, named by its file (the Hub reaches the engine only by its name: engine.install.test.ts)
const state = vi.hoisted(() => ({ page: '', gate: new URL('../../../portals/src/gate.ts', import.meta.url).pathname }))
vi.mock(state.gate, async orig => {
  const real = await orig<typeof import('@org-os/portals/site')>()
  return { ...real, gateSet: async (set: ReadonlyMap<string, Uint8Array>, o: Parameters<typeof real.gateSet>[1]) => { writeFileSync(state.page, '<!doctype html><title>Kiln</title><p>Rewritten during the gate.</p>'); return real.gateSet(set, o) } }
})
const { hubTile } = await import('../../scripts/portal.ts')

describe('the Hub\'s portal tile reads its build once', () => {
  it('a page rewritten during the gate is packed as the gate read it', async () => {
    const repo = mkdtempSync(join(tmpdir(), 'tile-once-r-')), build = join(mkdtempSync(join(tmpdir(), 'tile-once-b-')), 'b'), out = join(mkdtempSync(join(tmpdir(), 'tile-once-t-')), 't')
    writeFileSync(join(repo, 'kms.yaml'), 'portal: { people: people.yaml }\n'); writeFileSync(join(repo, 'people.yaml'), 'people: []\n')
    mkdirSync(build); state.page = join(build, 'portal.html')
    const before = '<!doctype html><title>Kiln</title><p>The kiln yard.</p>'
    writeFileSync(state.page, before)
    await hubTile({ command: 'tile', build, out, name: 'Kiln', entry: 'portal.html' }, repo, '2026-12-17T03:00:00.000Z')
    expect(readFileSync(state.page, 'utf8')).toContain('Rewritten')
    // the page's blob, as the record names it, holds the bytes as they were read, not as they were rewritten
    const cid = JSON.parse(readFileSync(join(out, 'record.json'), 'utf8')).tile.resources['/portal.html'].src.ref.$link
    expect(readFileSync(join(out, 'blobs', cid), 'utf8')).toBe(before)
  })
})
