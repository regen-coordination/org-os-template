/** 0.4.0, GATE.md part 4: one gate where files are written. Every built set is read whole before anything is written: each
 *  file it can decode as text (not a list of endings, condition A), but the package's own shipped assets proven by sha256;
 *  a refused set writes nothing, and a written one lands in one move. Invented names only. */
import { describe, expect, it } from 'vitest'
import { existsSync, mkdirSync, readdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { mkdtempSync } from './made.ts'
import { gateSet, gateSetSync, GateRefusal } from '../../src/gate.ts'
import { writeThroughGate } from '../../src/gateWrite.ts'
import { listFiles } from '../../src/site.ts'
import { pageProblemsOf, peopleOfNames } from '../../src/nameRules.ts'

const utf8 = new TextEncoder()
const people = peopleOfNames('Wren Halvorsen\n@quillon.example\nnever: Tidewater\n')
const check = (text: string, file: string) => { if (pageProblemsOf(people, text).length > 0) throw new Error(`a person's name in ${file}`) }
const sha256 = async (b: Uint8Array) => createHash('sha256').update(b).digest('hex')
const set = (o: Record<string, string | Uint8Array>) => new Map(Object.entries(o).map(([k, v]) => [k, typeof v === 'string' ? utf8.encode(v) : v]))
const clean = () => set({ 'portal.html': '<p>Seed banks</p>', 'index.html': '<p>Seed banks</p>', 'api/portal.json': '{"name":"Seed banks"}', 'assets/a.woff2': new Uint8Array([0, 1, 2, 255]) })
const said = async (p: Promise<unknown>) => { try { await p; return undefined } catch (e) { return (e as Error).message } }

describe('the gate reads every file it can decode as text', () => {
  it('a name in a file that is not html is refused: json, a .txt, a file with no ending, the well-known file', async () => {
    for (const [file, body] of [['api/portal.json', '{"by":"Wren Halvorsen"}'], ['notes.txt', 'wren-halvorsen'], ['_headers', '/x\n  X-By: halvorsen wren'], ['.well-known/site.standard.publication', 'at://quillon.example/x'], ['data.weird', 'the Tidewater group']]) {
      const m = await said(gateSet(set({ ...Object.fromEntries(clean()), [file]: body }), { check, sha256 }))
      expect(m, file).toMatch(new RegExp(`a person's name in ${file.replace(/\./g, '\\.')}`))
      expect(m).not.toMatch(/Wren|Halvorsen|quillon|Tidewater/i)
    }
  })
  it('a file it cannot decode as text (a font, a picture, another encoding) is not read, and counted (p7D, 17 Dec 2026)', async () => {
    const binary = new Uint8Array([...utf8.encode('Wren Halvorsen'), 0, 0xff, 0xfe])
    const utf16 = new Uint8Array([0xff, 0xfe, ...[...'Wren Halvorsen'].flatMap(c => [c.charCodeAt(0), 0])])
    await expect(gateSet(set({ ...Object.fromEntries(clean()), 'assets/x.woff2': binary, 'notes.txt': utf16 }), { check, sha256 })).resolves.toEqual({ notText: 3 })
    await expect(gateSet(set({ 'portal.html': '<p>ok</p>' }), { check, sha256 })).resolves.toEqual({ notText: 0 })
  })
  it('a shipped file that is not text (a font) is skipped by its sha256, never counted as not read; one not shipped is counted (swarm A1 F3)', async () => {
    const font = new Uint8Array([0x77, 0x4f, 0x46, 0x32, 0x00, 0x01, 0xff, 0xfe, 0x80, 0x00])
    const shipped = new Set([await sha256(font)])
    await expect(gateSet(set({ 'assets/fonts/body.woff2': font, 'portal.html': '<p>Seeds</p>' }), { check, sha256, shipped })).resolves.toEqual({ notText: 0 })
    await expect(gateSet(set({ 'assets/fonts/body.woff2': font, 'portal.html': '<p>Seeds</p>' }), { check, sha256 })).resolves.toEqual({ notText: 1 })
  })
  it('a folder listed for the gate that holds a link is refused, naming its path: what a link says is never read (swarm A1 F5)', () => {
    const dir = mkdtempSync(join(tmpdir(), 'gate-link-')), away = mkdtempSync(join(tmpdir(), 'gate-away-'))
    writeFileSync(join(away, 'secret.txt'), 'Wren Halvorsen')
    mkdirSync(join(dir, 'assets'))
    writeFileSync(join(dir, 'portal.html'), '<p>Seeds</p>')
    expect(listFiles(dir)).toEqual(['portal.html'])
    symlinkSync(join(away, 'secret.txt'), join(dir, 'assets', 'note.txt'))
    expect(() => listFiles(dir)).toThrow(GateRefusal)
    expect(() => listFiles(dir)).toThrow(/assets\/note\.txt: a link/)
    expect(() => listFiles(dir)).not.toThrow(/Wren|away/)
  })
  it('gateSetSync, the Hub\'s stage: a path outside the build refused before any is read, a file not text counted, a shipped file skipped by hash (swarm A1 F4)', () => {
    const sync = (b: Uint8Array) => createHash('sha256').update(b).digest('hex')
    const picture = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x00, 0xff, 0xfe])
    for (const bad of ['../outside.html', '/etc/x', 'a/../../b', ''])
      expect(() => gateSetSync(set({ [bad]: '<p>Seeds</p>' }), { check, sha256: sync }), bad).toThrow(/is not a path inside the build/)
    expect(gateSetSync(set({ 'portal.html': '<p>Seeds</p>', 'og.png': picture }), { check, sha256: sync })).toEqual({ notText: 1 })
    expect(gateSetSync(set({ 'portal.html': '<p>Seeds</p>', 'og.png': picture }), { check, sha256: sync, shipped: new Set([sync(picture)]) })).toEqual({ notText: 0 })
    expect(() => gateSetSync(set({ 'portal.html': '<p>Wren Halvorsen</p>' }), { check, sha256: sync })).toThrow(GateRefusal)
  })
  it('the package\'s own shipped asset is skipped only when its sha256 is the one shipped; a byte more and it is read', async () => {
    const sheet = utf8.encode('.tidewater { color: red }')
    const shipped = new Set([await sha256(sheet)])
    await expect(gateSet(set({ 'assets/wall.css': sheet }), { check, sha256, shipped })).resolves.toEqual({ notText: 0 })
    expect(await said(gateSet(set({ 'assets/wall.css': utf8.encode('.tidewater { color: red } ') }), { check, sha256, shipped }))).toMatch(/assets\/wall\.css/)
  })
  it('a refusal is a GateRefusal, saying the file and never the name', async () => {
    const e = await gateSet(set({ 'portal.html': '<p>by Wren Halvorsen</p>' }), { check, sha256 }).catch(x => x)
    expect(e).toBeInstanceOf(GateRefusal)
    expect((e as Error).message).toBe("a person's name in portal.html")
  })
})

describe('the gate writes in one move, or not at all', () => {
  const listing = (d: string): string[] => existsSync(d) ? readdirSync(d, { recursive: true }).map(String).sort() : []
  it('a clean set lands in <out>/site whole, byte for byte, and nothing else is left in <out>', async () => {
    const out = join(mkdtempSync(join(tmpdir(), 'gate-')), 'out')
    await writeThroughGate(out, clean(), { check, sha256 })
    expect(listing(join(out, 'site'))).toEqual(['api', 'api/portal.json', 'assets', 'assets/a.woff2', 'index.html', 'portal.html'])
    expect(readFileSync(join(out, 'site', 'api/portal.json'), 'utf8')).toBe('{"name":"Seed banks"}')
    expect(readdirSync(out)).toEqual(['site'])
  })
  it('a refused set writes nothing: <out> is as it was, made or not', async () => {
    const base = mkdtempSync(join(tmpdir(), 'gate-'))
    const fresh = join(base, 'fresh')
    expect(await said(writeThroughGate(fresh, set({ 'portal.html': '<p>ok</p>', 'api/portal.json': '{"by":"Wren Halvorsen"}' }), { check, sha256 }))).toMatch(/api\/portal\.json/)
    expect(existsSync(fresh)).toBe(false)
    const held = join(base, 'held'); mkdirSync(held); writeFileSync(join(held, 'mine.txt'), 'kept')
    await said(writeThroughGate(held, set({ 'portal.html': '<p>by Wren Halvorsen</p>' }), { check, sha256 }))
    expect(listing(held)).toEqual(['mine.txt'])
  })
  it('a set holding a path that is absolute or has a .. part is refused before anything is written (p7D, 17 Dec 2026)', async () => {
    for (const bad of ['/tmp/escape.html', '../escape.html', 'boards/../../escape.html', 'boards\\..\\..\\escape.html', 'C:/escape.html', '\\\\host\\escape.html', '']) {
      const base = mkdtempSync(join(tmpdir(), 'gate-')), out = join(base, 'out')
      const refused = await said(writeThroughGate(out, set({ 'portal.html': '<p>ok</p>', [bad]: '<p>ok</p>' }), { check, sha256 }))
      expect(refused, JSON.stringify(bad)).toMatch(/is not a path inside the build/)
      expect(existsSync(out), JSON.stringify(bad)).toBe(false)
      expect(readdirSync(base), JSON.stringify(bad)).toEqual([])
    }
    expect(await said(gateSet(set({ '../x.json': '{}' }), { check, sha256 }))).toMatch(/is not a path inside the build/)
  })
  it('an <out>/site already there is refused, never replaced', async () => {
    const out = mkdtempSync(join(tmpdir(), 'gate-'))
    mkdirSync(join(out, 'site')); writeFileSync(join(out, 'site', 'old.html'), 'old')
    expect(await said(writeThroughGate(out, clean(), { check, sha256 }))).toMatch(/site.*already there/)
    expect(listing(out)).toEqual(['site', 'site/old.html'])
  })
})
