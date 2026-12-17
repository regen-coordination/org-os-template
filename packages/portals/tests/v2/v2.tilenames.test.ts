import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { run } from '../../src/cli.ts'
import { mkdtempSync } from './made.ts'

/** The tile always needs a names list (p7D, 17 Dec 2026, THE TILE, RULED: B): what it packs leaves the machine, and a built
 *  folder does not say which of its pages drew words people wrote, so no list is refused before anything is read; an empty
 *  file is a list and says nobody is on it. Every name and page is invented. */
function made(names?: string) {
  const cwd = mkdtempSync(join(tmpdir(), 'portals-tilenames-')), build = join(cwd, 'b')
  mkdirSync(build); writeFileSync(join(build, 'portal.html'), '<!doctype html><title>Riverbend</title><p>The marsh walk.</p>')
  if (names !== undefined) writeFileSync(join(cwd, 'names.txt'), names)
  return cwd
}
async function tile(cwd: string, more: string[]) {
  const said = { out: [] as string[], err: [] as string[] }
  const code = await run(['tile', 'b', '--out', 'tile', '--name', 'Riverbend', ...more], { out: l => said.out.push(l), err: l => said.err.push(l), cwd, now: () => '2026-12-17T10:00:00Z' })
  return { code, ...said }
}

describe('portals tile always needs --names', () => {
  it('with none: refused before anything is read, one sentence saying an empty list is a list, nothing written', async () => {
    const cwd = made(), r = await tile(cwd, [])
    expect(r.code).toBe(1)
    expect(r.err.join('\n')).toContain('a tile is checked against a names list before it is packed: give --names <file>; an empty file is a list, and says nobody is on it')
    expect(existsSync(join(cwd, 'tile'))).toBe(false)
  })
  it('with none and no build folder: the same refusal, so nothing was read first', async () => {
    const cwd = mkdtempSync(join(tmpdir(), 'portals-tilenames-')), r = await tile(cwd, [])
    expect(r.err.join('\n')).toContain('give --names <file>')
  })
  it('with an empty list: packed, and its line says the pages were checked against 0 names', async () => {
    const cwd = made(''), r = await tile(cwd, ['--names', 'names.txt'])
    expect(r.code, r.err.join('\n')).toBe(0)
    expect(r.out).toContain('pages checked against 0 names from --names')
    expect(existsSync(join(cwd, 'tile', 'record.json'))).toBe(true)
  })
  it('with a list of one name and one handle: its line counts both, and never says them', async () => {
    const cwd = made('Ada Quillfeather\n@wren.example\n'), r = await tile(cwd, ['--names', 'names.txt'])
    expect(r.code, r.err.join('\n')).toBe(0)
    expect(r.out.some(l => /^pages checked against \d+ names? and \d+ handles? from --names$|^pages checked against \d+ names? from --names$/.test(l))).toBe(true)
    expect(r.out.join('\n')).not.toMatch(/quillfeather|wren/i)
  })
})
