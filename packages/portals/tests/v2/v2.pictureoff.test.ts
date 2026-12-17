import { mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parseWallConfig } from '@org-os/portals/shape'
import { buildWall } from '@org-os/portals/wall'
import { DISK } from '../../src/disk.ts'
import { ownPicturesOver } from '../../src/siteCore.ts'
import { mkdtempSync } from './made.ts'
import { run } from '@org-os/portals/cli'
import { listFiles } from '../../src/site.ts'

/** Swarm B4 on 0.4.1's 6.2 (ruled 17 Dec 2026): a written item a group asked to be left off has its picture neither read
 *  nor carried; a picture refusal names the file's place, never the picture's path; a picture that leads out of the
 *  folder by a link is refused when read. Every name, host and file here is invented. */
const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4])
const FILE = 'portal: 2\nstarter: network\ntheme: linen\ncopy: { title: Tidepool, headline: H. }\nleave_off: "https://tide.example/leave-off"\nboards:\n  - kind: networks\n    heading: Near us\n    source: { list: [{ title: Kelp Commons, href: "https://kelp.example", read: "2026-12-01", image: pictures/kelp.png }, { title: Marsh Hall, href: "https://marsh.example", read: "2026-12-01", image: pictures/marsh.png }] }\n'
const hash = async (b: Uint8Array) => createHash('sha256').update(b).digest('hex')

describe('a picture of an item asked to be left off (swarm B4)', () => {
  it('is never read and never carried; the build passes even when that picture is missing', async () => {
    const repo = mkdtempSync(join(tmpdir(), 'pictureoff-')); mkdirSync(join(repo, 'pictures'))
    writeFileSync(join(repo, 'pictures', 'kelp.png'), PNG)
    const asked: string[] = []
    const over = ownPicturesOver(DISK, repo, hash)
    const model = await buildWall(repo, parseWallConfig(FILE, 'tidepool'), {
      fetch: (async () => { throw new Error('offline') }) as never, reader: {} as never,
      index: { off: (h: string) => h === 'https://marsh.example', leftOff: true } as never,
      ownPicture: (rel, at) => { asked.push(rel); return over.ownPicture(rel, at) },
    })
    expect(asked).toEqual(['pictures/kelp.png'])
    expect([...over.files.keys()]).toEqual([`previews/${await hash(PNG)}.png`])
    expect(JSON.stringify(model)).not.toContain('Marsh Hall')
  })
})

describe('a picture refusal (swarm B4)', () => {
  const at = 'portals/tidepool.yaml: boards[0].source.list[0].image'
  it('names the file\'s place and never the picture\'s path, for each of the four', async () => {
    const repo = mkdtempSync(join(tmpdir(), 'pictureref-')), away = mkdtempSync(join(tmpdir(), 'pictureaway-')); mkdirSync(join(repo, 'wren-halvorsen'))
    writeFileSync(join(away, 'x.png'), PNG)
    symlinkSync(join(away, 'x.png'), join(repo, 'wren-halvorsen', 'out.png'))
    writeFileSync(join(repo, 'wren-halvorsen', 'svg.png'), '<svg xmlns="http://www.w3.org/2000/svg"/>')
    const big = new Uint8Array(512 * 1024 + 1); big.set(PNG); writeFileSync(join(repo, 'wren-halvorsen', 'big.png'), big)
    for (const [rel, why] of [['wren-halvorsen/out.png', 'leads out of the folder'], ['wren-halvorsen/none.png', 'cannot be read'], ['wren-halvorsen/big.png', 'is more than'], ['wren-halvorsen/svg.png', 'is not a png']] as const) {
      const said = await ownPicturesOver(DISK, repo, hash).ownPicture(rel, at).then(() => '', e => (e as Error).message)
      expect(said, rel).toContain(at)
      expect(said, rel).toContain(why)
      expect(said, rel).not.toContain('wren')
    }
  })
})

/** p7D's order on the replay (17 Dec 2026): the leave-off list given with no index reaches the picture too. */
describe('a picture of an item on the list given with --leave-off and no --index', () => {
  it('the command neither draws the item nor reads its picture, whose file is not even there', async () => {
    const d = mkdtempSync(join(tmpdir(), 'pictureoff-cli-')); mkdirSync(join(d, 'portals')); mkdirSync(join(d, 'pictures'))
    writeFileSync(join(d, 'portals', 'tidepool.yaml'), FILE); writeFileSync(join(d, 'pictures', 'kelp.png'), PNG)
    writeFileSync(join(d, 'names.txt'), ''); writeFileSync(join(d, 'off.json'), JSON.stringify({ dids: [], sites: ['https://marsh.example'] }))
    const said: string[] = []
    const io = { out: (l: string) => said.push(l), err: (l: string) => said.push(l), cwd: d, now: () => '2026-12-17T00:00:00.000Z' }
    expect(await run(['build', 'tidepool', '--out', 'out', '--names', 'names.txt', '--leave-off', 'off.json'], io), said.join('\n')).toBe(0)
    const files = listFiles(join(d, 'out', 'site'))
    expect(files.filter(f => f.startsWith('previews/'))).toEqual([`previews/${await hash(PNG)}.png`])
    const all = files.map(f => readFileSync(join(d, 'out', 'site', f), 'latin1')).join('\n')
    expect(all).toContain('Kelp Commons')
    expect(all).not.toContain('Marsh Hall')
    expect(all).not.toContain('marsh')
  })
})
