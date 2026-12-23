import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { mkdtempSync } from './made.ts'

/** 0.4.7's record lead from the second read of 0.4.6 (READ-0.4.6-record.md, "Second pass", the first should), ruled by p7D
 *  into 0.4.9: the portal's file is written to a temp file beside it and moved into place; a write of that temp file that
 *  fails once it is opened (a full disk, an I/O error) leaves nothing beside the portal's file. The failure is made here by
 *  a stand-in for node:fs's writeFileSync that opens the temp file, writes part of it, and fails; nothing else is changed.
 *  Every name here is invented; nothing is contacted. */
const failing = vi.hoisted(() => ({ on: false }))
vi.mock('node:fs', async (real: () => Promise<typeof import('node:fs')>) => {
  const fs = await real()
  const writeFileSync = ((file: Parameters<typeof fs.writeFileSync>[0], data: Parameters<typeof fs.writeFileSync>[1], o?: Parameters<typeof fs.writeFileSync>[2]) => {
    if (failing.on && typeof file === 'string' && file.endsWith('.tmp')) {
      fs.writeFileSync(file, String(data).slice(0, 8), o)
      throw Object.assign(new Error('EIO: i/o error, write'), { code: 'EIO' })
    }
    if (failing.on && typeof file === 'number') {
      fs.writeSync(file, String(data).slice(0, 8))
      throw Object.assign(new Error('EIO: i/o error, write'), { code: 'EIO' })
    }
    return fs.writeFileSync(file, data, o)
  }) as typeof fs.writeFileSync
  return { ...fs, default: { ...fs, writeFileSync }, writeFileSync }
})
const { keepPublication, withPublication } = await import('../../src/record.ts')

describe('the portal\'s file write leaves no temp file when it fails', () => {
  const URI = `at://did:plc:${'tidepoolrecord'.padEnd(24, 'a')}/site.standard.publication/3lbq2xyzab2cd`
  it('a write that fails once the temp file is opened: the error is thrown, the portal\'s file is as it was, and nothing is left beside it', () => {
    const dir = mkdtempSync(join(tmpdir(), 'portals-recordfile-')), path = join(dir, 'tidepool.yaml'), text = 'portal: 2\nstarter: group\n'
    writeFileSync(path, text)
    failing.on = true
    try { expect(() => keepPublication(path, text, withPublication(text, URI))).toThrow(/EIO/) } finally { failing.on = false }
    expect(readFileSync(path, 'utf8')).toBe(text)
    expect(readdirSync(dir)).toEqual(['tidepool.yaml'])
  })
  it('guard: a write that works keeps the address and leaves nothing beside it', () => {
    const dir = mkdtempSync(join(tmpdir(), 'portals-recordfile-')), path = join(dir, 'tidepool.yaml'), text = 'portal: 2\nstarter: group\n'
    writeFileSync(path, text)
    expect(keepPublication(path, text, withPublication(text, URI))).toBe('kept')
    expect(readFileSync(path, 'utf8')).toBe(withPublication(text, URI))
    expect(readdirSync(dir)).toEqual(['tidepool.yaml'])
  })
})
