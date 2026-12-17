import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { rawCid } from '../../src/tile/drisl.ts'
import { mkdtempSync } from './made.ts'

/** The single read holds through the command's `portals tile` (0.4.1, swarm I1 lead 4, ruled): a file rewritten while the
 *  gate reads is packed as the gate read it. The gate is wrapped to rewrite the file after it was handed the set. */
const state = vi.hoisted(() => ({ page: '' }))
vi.mock('../../src/gate.ts', async orig => {
  const real = await orig<typeof import('../../src/gate.ts')>()
  return { ...real, gateSet: async (set: ReadonlyMap<string, Uint8Array>, o: Parameters<typeof real.gateSet>[1]) => { writeFileSync(state.page, '<!doctype html><title>Riverbend</title><p>Rewritten during the gate.</p>'); return real.gateSet(set, o) } }
})
const { run } = await import('../../src/cli.ts')

describe('portals tile reads its build once', () => {
  it('a page rewritten during the gate is packed as the gate read it', async () => {
    const cwd = mkdtempSync(join(tmpdir(), 'portals-tileonce-cli-')), build = join(cwd, 'b')
    mkdirSync(build); state.page = join(build, 'portal.html')
    const before = '<!doctype html><title>Riverbend</title><p>The marsh walk.</p>'
    writeFileSync(state.page, before); writeFileSync(join(cwd, 'names.txt'), 'Ada Quillfeather\n')
    const said = { out: [] as string[], err: [] as string[] }
    const code = await run(['tile', 'b', '--out', 'tile', '--name', 'Riverbend', '--names', 'names.txt'], { out: (l: string) => said.out.push(l), err: (l: string) => said.err.push(l), cwd, now: () => '2026-12-17T03:00:00.000Z' } as never)
    expect(code, said.err.join('\n')).toBe(0)
    expect(readFileSync(state.page, 'utf8')).toContain('Rewritten')
    const cid = rawCid(new TextEncoder().encode(before))
    expect(readFileSync(join(cwd, 'tile', 'blobs', cid), 'utf8')).toBe(before)
    const rec = JSON.parse(readFileSync(join(cwd, 'tile', 'record.json'), 'utf8'))
    expect(rec.tile.resources['/portal.html'].src.ref.$link).toBe(cid)
  })
})
