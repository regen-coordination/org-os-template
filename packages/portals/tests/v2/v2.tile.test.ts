import { mkdirSync, readFileSync, readdirSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
// new files, not yet in the package's exports (phase A adds no line to an existing file): asked for by their paths
import { drisl, drislCid, Link, parseCid, rawCid } from '../../src/tile/drisl.ts'
import { checkTile, packTile, snapshotOf, TILE_TYPE, type TileRecord } from '../../src/tile/snapshot.ts'
import { mkdtempSync } from './made.ts'

/** Line e2, phase A (16 Dec 2026): a Web Tile dry run. A page's static build packed as one `ing.dasl.masl` record, as
 *  DASL's MASL (2026-11-20) and Web Tiles (2026-11-24) specs say, written to a temp folder and checked. Nothing is
 *  uploaded or published. Every page, name and file here is invented. */
const bytes = (s: string) => new TextEncoder().encode(s)
const hex = (b: Uint8Array) => Buffer.from(b).toString('hex')
const EMPTY = 'bafkreihdwdcefgh4dqkjv67uzcmw7ojee6xedzdetojuzjevtenxquvyku' // the raw CID of no bytes
const SHA_EMPTY = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'

describe('DASL CIDs and DRISL, by known answers', () => {
  it('a raw CID is version 1, raw, SHA-256, in lowercase base32 after a b', () => {
    expect(rawCid(new Uint8Array())).toBe(EMPTY)
    expect(rawCid(bytes('hello'))).toBe('bafkreibm6jg3ux5qumhcn2b3flc3tyu6dmlb4xa7u5bf44yegnrjhc4yeq')
    expect(parseCid(EMPTY)).toEqual({ codec: 'raw', digest: SHA_EMPTY })
    for (const bad of ['', 'Bafkrei', 'bafkreihdwdcefgh4dqkjv67uzcmw7ojee6xedzdetojuzjevtenxquvyk', 'zQmexample', 42]) expect(parseCid(bad), String(bad)).toBeUndefined()
  })

  it('DRISL is CBOR with the shortest heads, keys by length then bytes, and links under tag 42', () => {
    expect(hex(drisl({}))).toBe('a0')
    expect(hex(drisl({ bb: [true, null], a: 1 }))).toBe('a2616101626262' + '82f5f6')
    expect(hex(drisl({ b: 1, aa: 2 }))).toBe('a2616201626161' + '02')
    expect([23, 24, 255, 256, 65536, -1, -25].map(n => hex(drisl(n)))).toEqual(['17', '1818', '18ff', '190100', '1a00010000', '20', '3818'])
    expect(hex(drisl('a'.repeat(24)))).toBe('7818' + '61'.repeat(24))
    expect(hex(drisl('é'))).toBe('62c3a9')
    const link = 'd82a5825' + '00' + '01551220' + SHA_EMPTY
    expect(hex(drisl(new Link(EMPTY)))).toBe(link)
    expect(hex(drisl({ $link: EMPTY })), 'a link as AT writes it in JSON').toBe(link)
    expect(drislCid({})).toBe('bafyreigbtj4x7ip5legnfznufuopl4sg4knzc2cof6duas4b3q2fy6swua')
    expect(drislCid({ bb: [true, null], a: 1 })).toBe('bafyreigvslezjmzwumq6uhhtdy3wj73r6qzsihogifleiqsipvwxktvir4')
    expect(parseCid(drislCid({}))?.codec).toBe('drisl')
  })

  it('what DRISL cannot hold is refused: a fraction, a number past exact, nothing, a date, a link that is not a CID', () => {
    for (const bad of [1.5, Number.NaN, Number.POSITIVE_INFINITY, 2 ** 53, undefined, new Date(0), () => 1, new Link('nonsense'), { $link: 'nonsense' }, [1, undefined]]) expect(() => drisl(bad), String(bad)).toThrow(TypeError)
  })
})

/** The DASL test suite's vectors (github.com/hyphacoop/dasl-testing, fixtures/cbor/, at b8c5d6b6, MIT licence), those an
 *  encoder that writes no byte string but a link's can be held to: each value is made here, written, and must be the
 *  vector's bytes; each "invalid_out" is refused. Left: the empty byte string (no byte string is written), integers past
 *  2^53 and bignums (no number past exact is written), and the "Big DASL CID" (its hash is not SHA-256, which the CID spec
 *  read on 16 Dec asks for). */
describe('DRISL, by the DASL test suite\'s vectors', () => {
  const COMPLEX = '7873d8a7d984d986d8b561f09f94a5f09f918bf09f8fbc5acda7cc91cc93cca4cd9461cc88cc88cc87cd96ccad6ccdaecc92cdab67cc8ccc9acc97cd9a6fcc94cdaecc87cd90cc87cc99f09fa79fe2808de29980efb88fe2808d20f09f8fb3efb88fe2808de29aa7efb88fe794b0e2808b20e2808b'
  const text = (vector: string, head: number) => new TextDecoder().decode(Buffer.from(vector.slice(head * 2), 'hex'))
  it.each([
    ['map_keys: map with string key', { a: 0 }, 'a1616100'],
    ['map_keys: map keys in correct order', { aa: 3, b: 2, a: 1 }, 'a361610161620262616103'],
    ['short_form: small unsigned integer', 1, '01'],
    ['short_form: small negative integer', -1, '20'],
    ['short_form: empty string', '', '60'],
    ['short_form: empty array', [], '80'],
    ['simple: null', null, 'f6'],
    ['integer_range: max safe JS integer, 2^53-1', Number.MAX_SAFE_INTEGER, '1b001fffffffffffff'],
    ['integer_range: min safe JS integer, -(2^53-1)', Number.MIN_SAFE_INTEGER, '3b001ffffffffffffe'],
    ['utf8: complex UTF-8 string', text(COMPLEX, 2), COMPLEX],
    ['utf8: commonly escaped characters', '\r\n\t', '630d0a09'],
    ['utf8: text not in Unicode Normalization Form C', 'e\u0301', '6365cc81'],
    ['cid: valid CID with short tag', new Link('bafkreicysg23kiwv34eg2d7qweipxwosdo2py4ldv42nbauguluen5v6am'), 'd82a582500015512205891b5b522d5df086d0ff0b110fbd9d21bb4fc7163af34d08286a2e846f6be03'],
  ] as const)('%s', (_, value, vector) => expect(hex(drisl(value))).toBe(vector))

  it.each([
    ['simple: undefined', undefined],
    ['tags: tagged object (datetime)', new Date('2025-05-26T16:18:17-04:00')],
    ['integer_range: bignum', 2n ** 64n],
    ['map_keys: map with int key', new Map([[0, 0]])],
  ] as const)('refuses %s', (_, value) => expect(() => drisl(value)).toThrow(TypeError))
})

/** An invented static build: the page, one board's page, its sheet, its globe, a font, and a file a host wants. */
function build(o: { extra?: Record<string, string> } = {}): string {
  const dir = mkdtempSync(join(tmpdir(), 'tile-build-'))
  const put = (path: string, text: string) => { mkdirSync(join(dir, path, '..'), { recursive: true }); writeFileSync(join(dir, path), text) }
  put('portal.html', '<!doctype html><meta charset="utf-8"><title>Riverbend</title><p>An invented page.</p>')
  put('board-seeds.html', '<!doctype html><meta charset="utf-8"><title>Seeds · Riverbend</title><p>An invented board.</p>')
  put('assets/wall.css', 'body { margin: 0 }')
  put('assets/wall-globe.js', 'export const globe = 1')
  put('assets/fonts/a.woff2', 'wOF2-invented')
  put('.nojekyll', '')
  for (const [path, text] of Object.entries(o.extra ?? {})) put(path, text)
  return dir
}
const ABOUT = { name: 'Riverbend', description: 'An invented group\'s page.' }, AT = '2026-12-16T03:00:00.000Z'
/** packTile's gate is required (0.4.1, swarm K1 2): these pack what an empty list would let through, a gate refusing nothing. */
const PASS = async () => ({ notText: 0 })
const listing = (dir: string) => readdirSync(dir, { recursive: true, withFileTypes: true }).filter(e => e.isFile()).map(e => join(e.parentPath, e.name)).sort().map(f => [f, hex(readFileSync(f))])
const load = (out: string) => (cid: string) => { try { return new Uint8Array(readFileSync(join(out, 'blobs', cid))) } catch { return undefined } }
const written = (out: string) => JSON.parse(readFileSync(join(out, 'record.json'), 'utf8')) as TileRecord

describe('a page\'s static build as a Web Tile, written to a temp folder', () => {
  it('is one record: every file at its path, the page at /, each as a blob of its own bytes, the tile\'s CID computed', async () => {
    const dir = build(), out = mkdtempSync(join(tmpdir(), 'tile-out-'))
    const got = await packTile(dir, out, { entry: 'portal.html', about: ABOUT, createdAt: AT }, PASS)
    const record = written(out)
    expect(record).toEqual(got.record)
    expect(record.$type).toBe(TILE_TYPE)
    expect(TILE_TYPE).toBe('ing.dasl.masl')
    expect(record.createdAt).toBe(AT)
    expect(record.tile.name).toBe('Riverbend')
    expect(record.tile.description).toBe('An invented group\'s page.')
    expect(Object.keys(record.tile.resources)).toEqual(['/', '/assets/fonts/a.woff2', '/assets/wall-globe.js', '/assets/wall.css', '/board-seeds.html', '/portal.html'])
    expect(record.tile.resources['/']).toEqual(record.tile.resources['/portal.html'])
    expect(Object.fromEntries(Object.entries(record.tile.resources).map(([p, r]) => [p, r['content-type']]))).toEqual({
      '/': 'text/html; charset=utf-8', '/portal.html': 'text/html; charset=utf-8', '/board-seeds.html': 'text/html; charset=utf-8',
      '/assets/wall.css': 'text/css; charset=utf-8', '/assets/wall-globe.js': 'text/javascript; charset=utf-8', '/assets/fonts/a.woff2': 'font/woff2',
    })
    for (const [path, r] of Object.entries(record.tile.resources)) {
      const file = new Uint8Array(readFileSync(join(dir, path === '/' ? 'portal.html' : path.slice(1))))
      expect(r.src, path).toEqual({ $type: 'blob', ref: { $link: rawCid(file) }, mimeType: 'application/octet-stream', size: file.length })
      expect(hex(load(out)(r.src.ref.$link)!), `${path}: the blob is its bytes`).toBe(hex(file))
    }
    expect(readdirSync(join(out, 'blobs')).sort()).toEqual([...new Set(Object.values(record.tile.resources).map(r => r.src.ref.$link))].sort())
    expect(readdirSync(out).sort()).toEqual(['blobs', 'record.json'])
    expect(got.left, 'a file a host wants, not a page\'s').toEqual(['.nojekyll'])
    expect(record.tile).not.toHaveProperty('version')
    expect(record.tile).not.toHaveProperty('roots')
    expect(checkTile(record, load(out))).toEqual([])
  })

  it('its CID is the DRISL CID of the tile with each blob\'s link as a link, so the same build is the same tile', () => {
    const one = snapshotOf(build(), { entry: 'portal.html', about: ABOUT, createdAt: AT }).record
    const two = snapshotOf(build(), { entry: 'portal.html', about: ABOUT, createdAt: '2026-12-17T00:00:00.000Z' }).record
    expect(two.cid, 'when it was made is the record\'s, not the tile\'s').toBe(one.cid)
    expect(parseCid(one.cid)?.codec).toBe('drisl')
    expect(one.cid).toBe(drislCid(one.tile))
    const changed = snapshotOf(build({ extra: { 'assets/wall.css': 'body { margin: 1px }' } }), { entry: 'portal.html', about: ABOUT, createdAt: AT }).record
    expect(changed.cid).not.toBe(one.cid)
    expect(Object.keys(one.tile.resources).filter(p => JSON.stringify(one.tile.resources[p]) !== JSON.stringify(changed.tile.resources[p]))).toEqual(['/assets/wall.css'])
  })

  it('a tile that replaces an earlier one names it, as a DRISL CID', () => {
    const prev = drislCid({ name: 'an earlier tile' })
    const { record } = snapshotOf(build(), { entry: 'portal.html', about: { ...ABOUT, prev }, createdAt: AT })
    expect(record.tile.prev).toEqual({ $link: prev })
    expect(checkTile(record)).toEqual([])
    expect(() => snapshotOf(build(), { entry: 'portal.html', about: { ...ABOUT, prev: EMPTY }, createdAt: AT })).toThrow(/prev/)
  })

  it('leaves the build as it was, and writes only into an empty folder of its own', async () => {
    const dir = build(), before = listing(dir), out = mkdtempSync(join(tmpdir(), 'tile-out-'))
    await packTile(dir, out, { entry: 'portal.html', about: ABOUT, createdAt: AT }, PASS)
    expect(listing(dir)).toEqual(before)
    await expect(packTile(dir, out, { entry: 'portal.html', about: ABOUT, createdAt: AT }, PASS), 'not empty').rejects.toThrow(/empty/)
    const inside = join(dir, 'tile'); mkdirSync(inside)
    await expect(packTile(dir, inside, { entry: 'portal.html', about: ABOUT, createdAt: AT }, PASS), 'inside the build').rejects.toThrow(/inside/)
  })

  it('refuses a build it cannot carry whole: no page at its entry, a link to elsewhere, a file of no known kind, an address a tile cannot hold', () => {
    const snap = (dir: string, entry = 'portal.html') => () => snapshotOf(dir, { entry, about: ABOUT, createdAt: AT })
    expect(snap(build(), 'index.html')).toThrow(/entry/)
    expect(snap(build(), 'assets/wall.css')).toThrow(/entry/)
    const linked = build(); symlinkSync('/etc/hosts', join(linked, 'hosts.html'))
    expect(snap(linked)).toThrow(/hosts\.html/)
    expect(snap(build({ extra: { 'data.bin': 'x' } }))).toThrow(/data\.bin/)
    expect(snap(build({ extra: { 'my page.html': 'x' } }))).toThrow(/my page\.html/)
  })

  it('a name is 1 to 100 characters and a description at most 300, as the lexicon says; when it was made is a date and time', () => {
    const snap = (about: object, createdAt = AT) => () => snapshotOf(build(), { entry: 'portal.html', about: about as typeof ABOUT, createdAt })
    expect(snap({ name: 'x'.repeat(100) })).not.toThrow()
    expect(snap({ name: '🌱'.repeat(100) }), 'a character, not a byte').not.toThrow()
    for (const about of [{ name: '' }, { name: '  ' }, { name: 'x'.repeat(101) }, { name: 'R', description: 'x'.repeat(301) }]) expect(snap(about), JSON.stringify(about).slice(0, 40)).toThrow(/name|description/)
    expect(snap(ABOUT, 'today')).toThrow(/createdAt/)
  })
})

describe('the check of a tile, against the MASL shape', () => {
  const good = async () => { const dir = build(), out = mkdtempSync(join(tmpdir(), 'tile-out-')); return { record: (await packTile(dir, out, { entry: 'portal.html', about: ABOUT, createdAt: AT }, PASS)).record, out } }
  const bad = async (change: (r: TileRecord) => void) => { const { record, out } = await good(), copy = structuredClone(record); change(copy); return checkTile(copy, load(out)) }

  it('finds a tile with no page at /, a resource whose path is not one, a source that is not a blob, a content-encoding', async () => {
    expect(await bad(r => { delete (r.tile.resources as Record<string, unknown>)['/'] })).not.toEqual([])
    expect(await bad(r => { (r.tile.resources as Record<string, unknown>)['portal.html'] = r.tile.resources['/'] })).not.toEqual([])
    expect(await bad(r => { (r.tile.resources['/'] as unknown as Record<string, unknown>).src = { $link: EMPTY } })).not.toEqual([])
    expect(await bad(r => { (r.tile.resources['/'] as unknown as Record<string, unknown>)['content-encoding'] = 'gzip' })).not.toEqual([])
    expect(await bad(r => { delete (r.tile.resources['/'] as unknown as Record<string, unknown>)['content-type'] })).not.toEqual([])
  })

  it('finds a record whose CID is not its tile\'s, of another type, or with no date', async () => {
    expect(await bad(r => { r.cid = drislCid({}) })).not.toEqual([])
    expect(await bad(r => { (r as unknown as Record<string, unknown>).$type = 'org.example.tile' })).not.toEqual([])
    expect(await bad(r => { (r as unknown as Record<string, unknown>).createdAt = 'today' })).not.toEqual([])
    expect(await bad(r => { r.tile.name = 'x'.repeat(101) })).not.toEqual([])
  })

  it('finds a blob whose size or bytes are not what the tile says', async () => {
    expect(await bad(r => { r.tile.resources['/assets/wall.css']!.src.size += 1 })).not.toEqual([])
    const { record, out } = await good(), css = record.tile.resources['/assets/wall.css']!.src.ref.$link
    writeFileSync(join(out, 'blobs', css), 'body { margin: 9 }')
    expect(checkTile(record, load(out))).not.toEqual([])
  })

  it('finds an icon or a screenshot that is not one of its resources', async () => {
    expect(await bad(r => { (r.tile as unknown as Record<string, unknown>).icons = [{ src: '/nowhere.png' }] })).not.toEqual([])
    expect(await bad(r => { (r.tile as unknown as Record<string, unknown>).screenshots = [{ src: '/nowhere.png' }] })).not.toEqual([])
  })
})
