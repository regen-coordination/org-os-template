import { mkdirSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parseWallConfig } from '@org-os/portals/shape'
import { buildWall } from '@org-os/portals/wall'
import { DISK } from '../../src/disk.ts'
import { ownPicturesOver } from '../../src/siteCore.ts'
import { mkdtempSync } from './made.ts'

/** p7D, "0.4.8 AT bee25cbb, p7C's ONE READ RULED" P2: the group's own pictures (a written item's `image`, read from its
 *  folder) go through the same cleaner as every other picture a build copies; a kind it cannot clean is not copied, the
 *  item drawn with its caption, and the build line says it by the file's name, since it is the group's own. Every name,
 *  host and file here is invented; every picture is made here, byte by byte. */
const b = (...parts: (number[] | Uint8Array | string)[]) => Uint8Array.from(parts.flatMap(p => (typeof p === 'string' ? [...p].map(c => c.charCodeAt(0)) : [...p])))
const be16 = (n: number) => [n >> 8, n & 255], be32 = (n: number) => [n >>> 24, (n >> 16) & 255, (n >> 8) & 255, n & 255]
const seg = (marker: number, body: Uint8Array) => b([0xff, marker], be16(body.length + 2), body)
const JFIF = seg(0xe0, b('JFIF\0', [1, 1, 0, 0, 1, 0, 1, 0, 0]))
const EXIF = seg(0xe1, b('Exif\0\0', 'MM\0*', [0, 0, 0, 8], 'GPSLatitude 41.3874 N GPSLongitude 2.1686 E'))
const IMAGE = b(seg(0xdb, b([0], new Array(64).fill(1))), seg(0xc0, b([8], be16(1), be16(1), [1, 1, 0x11, 0])), seg(0xda, b([1, 1, 0, 0, 0x3f, 0])), [0x12, 0x34], [0xff, 0xd9])
const GPS_JPEG = b([0xff, 0xd8], JFIF, EXIF, IMAGE), CLEAN = b([0xff, 0xd8], JFIF, IMAGE)
const AVIF = b(be32(24), 'ftypavif', be32(0), 'mif1avif')
const hash = async (x: Uint8Array) => createHash('sha256').update(x).digest('hex')
const FILE = 'portal: 2\nstarter: network\ntheme: linen\ncopy: { title: Tidepool, headline: H. }\nboards:\n  - kind: networks\n    heading: Near us\n    source: { list: [{ title: Kelp Commons, href: "https://kelp.example", image: pictures/kelp.jpg }, { title: Reed House, href: "https://reed.example", image: pictures/reed.avif }] }\n'

describe('P2: the group\'s own pictures are cleaned too', () => {
  it('a JPEG with a GPS tag is carried without it, named by the hash of the cleaned bytes; an AVIF is not carried, its item drawn, the line names the file', async () => {
    const repo = mkdtempSync(join(tmpdir(), 'ownclean-')); mkdirSync(join(repo, 'pictures'))
    writeFileSync(join(repo, 'pictures', 'kelp.jpg'), GPS_JPEG); writeFileSync(join(repo, 'pictures', 'reed.avif'), AVIF)
    const over = ownPicturesOver(DISK, repo, hash), said: string[] = []
    const model = await buildWall(repo, parseWallConfig(FILE, 'tidepool'), {
      fetch: (async () => { throw new Error('offline') }) as never, reader: {} as never, say: s => said.push(s),
      ownPicture: (rel, at) => over.ownPicture(rel, at),
    })
    expect([...over.files.keys()]).toEqual([`previews/${await hash(CLEAN)}.jpg`])
    expect(Buffer.from([...over.files.values()][0]!).equals(Buffer.from(CLEAN))).toBe(true)
    const shown = JSON.stringify(model)
    expect(shown).toContain('Reed House')
    expect(shown).not.toContain('reed.avif')
    expect(said.join('\n')).toMatch(/pictures\/reed\.avif.*not carried/)
  })
})
