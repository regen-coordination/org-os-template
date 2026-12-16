// The engine's own check that its tests make their folders through ./made.ts (item 7b's companion, 16 Dec 2026): the twelve tests
// that moved here from admin in line d lost admin's tests/portal/made.test.ts, which asks it of every file beside it. This asks it of
// every test of the engine's, and asks made.ts what admin's asks of its own: that what it made, and only that, is taken away.
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it, vi } from 'vitest'
import { mkdtempSync as made, takeAway } from './made.ts'

// A test takes away the folders it made, when its file ends.
const root = mkdtempSync(join(tmpdir(), 'portals-made-')); afterAll(() => rmSync(root, { recursive: true, force: true }))
const here = new URL('.', import.meta.url).pathname, files = readdirSync(here).filter(f => /\.tsx?$/.test(f) && !/^made\./.test(f))

describe('every test of the engine makes its folders there', () => {
  it('there are files to ask', () => {
    expect(files.filter(f => /\.test\.tsx?$/.test(f)).length).toBeGreaterThanOrEqual(12)
    expect(files.filter(f => /from '\.\/made\.ts'/.test(readFileSync(join(here, f), 'utf8'))).length).toBeGreaterThanOrEqual(5)
  })
  it.each(files.map(f => [f]))('%s', f => {
    const t = readFileSync(join(here, f), 'utf8')
    expect(/import[^\n]*\bmkdtemp(Sync)?\b[^\n]*from '(node:)?fs/.test(t), 'mkdtempSync is taken from ./made.ts').toBe(false)
    expect(t).not.toMatch(/\bfs\.mkdtemp/)
  })
})
describe('what is taken away', () => {
  it('what was made, with all that is in it', () => { const d = made(join(root, 'a-')); mkdirSync(join(d, 'b', 'c'), { recursive: true }); writeFileSync(join(d, 'b', 'c', 'f'), 'x'); takeAway(); expect(existsSync(d)).toBe(false) })
  it('and nothing beside it, older or newer', () => { const before = mkdtempSync(join(root, 'a-')), d = made(join(root, 'a-')), after = mkdtempSync(join(root, 'a-')); takeAway(); expect([before, d, after].map(x => existsSync(x))).toEqual([true, false, true]) })
  it('a link in it goes; what it leads to stays', () => { const out = mkdtempSync(join(root, 'out-')); writeFileSync(join(out, 'f'), 'x'); const d = made(join(root, 'a-')); symlinkSync(out, join(d, 'l')); takeAway(); expect(existsSync(d)).toBe(false); expect(readFileSync(join(out, 'f'), 'utf8')).toBe('x') })
  it('what a test put a link in the place of is left: it is not what was made', () => { const out = mkdtempSync(join(root, 'out-')); writeFileSync(join(out, 'f'), 'x'); const d = made(join(root, 'a-')); rmSync(d, { recursive: true }); symlinkSync(out, d); takeAway(); expect(existsSync(join(out, 'f'))).toBe(true) })
  it('one already gone is no fault, nor one that can’t be taken away; the others still go', () => {
    const gone = made(join(root, 'a-')), shut = made(join(root, 'a-')), d = made(join(root, 'a-')); rmSync(gone, { recursive: true }); mkdirSync(join(shut, 'in')); writeFileSync(join(shut, 'in', 'f'), 'x'); chmodSync(join(shut, 'in'), 0)
    expect(() => takeAway()).not.toThrow(); expect(existsSync(d)).toBe(false); if (existsSync(join(shut, 'in'))) chmodSync(join(shut, 'in'), 0o700)
  })
  it('another folder that a test put in its place is left: it is not what was made', () => { const other = mkdtempSync(join(root, 'o-')), d = made(join(root, 'a-')); renameSync(d, `${d}-aside`); renameSync(other, d); takeAway(); expect(existsSync(d)).toBe(true) })
  it('one that was away when it was asked, and came back, is not taken later', () => { const d = made(join(root, 'a-')); renameSync(d, `${d}-aside`); takeAway(); renameSync(`${d}-aside`, d); takeAway(); expect(existsSync(d)).toBe(true) })
  it('is asked once: a second time there is nothing to take', () => { const d = made(join(root, 'a-')); takeAway(); mkdirSync(d); takeAway(); expect(existsSync(d)).toBe(true) })
  it('it is asked when the file that made them ends, and of itself', async () => {
    const asked: (() => void)[] = []; vi.resetModules(); vi.doMock('vitest', async real => ({ ...await real<typeof import('vitest')>(), afterAll: (f: () => void) => { asked.push(f) } }))
    try { const m = await import('./made.ts'), d = m.mkdtempSync(join(root, 'a-')); expect(asked).toHaveLength(1); expect(existsSync(d)).toBe(true); asked[0]!(); expect(existsSync(d)).toBe(false) } finally { vi.doUnmock('vitest'); vi.resetModules() }
  })
  it('it is made as node makes it', () => { const d = made(join(root, 'pre-')); expect(d.startsWith(join(root, 'pre-'))).toBe(true); expect(readdirSync(d)).toEqual([]); takeAway() })
})
