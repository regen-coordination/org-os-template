import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { rawCid } from '../../src/tile/drisl.ts'
import { packTile, type TileRecord } from '../../src/tile/snapshot.ts'
import { writeTile } from '../../src/tile/command.ts'
import { notTextLine } from '../../src/gate.ts'
import { peopleOfNames } from '../../src/nameRules.ts'
import { mkdtempSync } from './made.ts'

/** The tile reads its build once: the gate reads those bytes and the record, and exactly those are written (0.4.1, A2 1). */
const ABOUT = { entry: 'portal.html', about: { name: 'Riverbend' }, createdAt: '2026-12-17T03:00:00.000Z' }
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d, 0xff, 0xfe, 0x00, 0x81])
const build = () => {
  const dir = mkdtempSync(join(tmpdir(), 'portals-tileonce-'))
  writeFileSync(join(dir, 'portal.html'), '<!doctype html><title>Riverbend</title><p>The marsh walk.</p>')
  mkdirSync(join(dir, 'assets'))
  writeFileSync(join(dir, 'assets', 'mark.png'), PNG)
  return dir
}
const out = () => join(mkdtempSync(join(tmpdir(), 'portals-tileonce-out-')), 'tile')

describe('a tile packs what its gate read, read once', () => {
  it('a file changed on disk while the gate reads is packed as the gate read it, never as it is after', async () => {
    const dir = build(), into = out()
    let seen: Map<string, Uint8Array> | undefined
    const { record } = await packTile(dir, into, ABOUT, async set => {
      seen = new Map(set)
      writeFileSync(join(dir, 'portal.html'), '<!doctype html><title>Riverbend</title><p>Changed after the gate read it.</p>')
      return { notText: 0 }
    })
    const page = seen!.get('portal.html')!
    expect(new TextDecoder().decode(page)).toContain('The marsh walk.')
    expect(record.tile.resources['/portal.html']!.src.ref.$link).toBe(rawCid(page))
    expect(readFileSync(join(into, 'blobs', rawCid(page))).equals(Buffer.from(page))).toBe(true)
    const kept = JSON.parse(readFileSync(join(into, 'record.json'), 'utf8')) as TileRecord
    expect(`${JSON.stringify(kept, null, 2)}\n`).toBe(new TextDecoder().decode(seen!.get('record.json')!))
  })
  it('a refusal writes nothing', async () => {
    const dir = build(), into = out()
    await expect(packTile(dir, into, ABOUT, async () => { throw new Error('refused') })).rejects.toThrow('refused')
    expect(() => readFileSync(join(into, 'record.json'))).toThrow()
  })
})

describe('what a tile asks first (swarm I1, named)', () => {
  it('an out folder that is not empty is said before the names refusal, before anything is read, and nothing is written', async () => {
    const dir = build(), into = out(), names = join(dir, '..', `names-order-${Date.now()}.txt`)
    writeFileSync(join(dir, 'portal.html'), '<!doctype html><title>Riverbend</title><p>With Ada Quillfeather.</p>')
    writeFileSync(names, 'Ada Quillfeather\n')
    mkdirSync(into); writeFileSync(join(into, 'theirs.txt'), 'x')
    let read = 0
    await expect(packTile(dir, into, ABOUT, async () => { read++; return { notText: 0 } })).rejects.toThrow('not empty')
    expect(read, 'the gate is not reached').toBe(0)
    await expect(writeTile({ command: 'tile', build: dir, out: into, name: 'Riverbend', entry: 'portal.html', names }, ABOUT.createdAt)).rejects.toThrow(/not empty; a tile is written into an empty folder of its own/)
    expect(readdirSync(into)).toEqual(['theirs.txt'])
  })
  it('with a good out folder, the same build is refused for the name, and nothing is written', async () => {
    const dir = build(), into = out(), names = join(dir, '..', `names-order2-${Date.now()}.txt`)
    writeFileSync(join(dir, 'portal.html'), '<!doctype html><title>Riverbend</title><p>With Ada Quillfeather.</p>')
    writeFileSync(names, 'Ada Quillfeather\n')
    const said = await writeTile({ command: 'tile', build: dir, out: into, name: 'Riverbend', entry: 'portal.html', names }, ABOUT.createdAt).then(() => '', e => (e as Error).message)
    expect(said).toContain('names list'); expect(said).not.toMatch(/quillfeather/i)
    expect(() => readdirSync(into)).toThrow()
  })
})

describe('the tile says how many files the names check did not read (0.4.1, A3 lead 4)', () => {
  it('with a names list, its lines carry the not-read line; with none, no check and no line', async () => {
    const dir = build(), names = join(dir, '..', `names-${Date.now()}.txt`)
    writeFileSync(names, 'Ada Quillfeather\n')
    const said = await writeTile({ command: 'tile', build: dir, out: out(), name: 'Riverbend', entry: 'portal.html', names }, ABOUT.createdAt)
    expect(said).toContain(notTextLine(1))
    const bare = await writeTile({ command: 'tile', build: dir, out: out(), name: 'Riverbend', entry: 'portal.html' }, ABOUT.createdAt, {})
    expect(bare.some(l => l.includes('not read by the names check'))).toBe(false)
    const hub = await writeTile({ command: 'tile', build: dir, out: out(), name: 'Riverbend', entry: 'portal.html' }, ABOUT.createdAt, { people: peopleOfNames('Ada Quillfeather\n') })
    expect(hub).toContain(notTextLine(1))
  })
})
