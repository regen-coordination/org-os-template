import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { checkTile } from '@org-os/portals/tile/snapshot'
import { CONTAINMENT, parseTileArgs, writeTile } from '../../scripts/portal.ts'
import { mkdtempSync } from './made.ts'
import { buildPortalSite } from '../../server/portal/site.ts'

/** Line e, phase B (16 Dec 2026): `portal tile <build> --out <folder> --name <name>` writes a finished build's tile into
 *  an empty folder and says, each time, that its containment is complete only in Chromium. It publishes nothing and
 *  writes no record to any account. The build here is invented. */
const build = () => {
  const out = mkdtempSync(join(tmpdir(), 'tile-build-')), site = join(out, 'site')
  mkdirSync(join(site, 'assets'), { recursive: true })
  writeFileSync(join(site, 'portal.html'), '<!doctype html><title>Riverbend</title><link rel="stylesheet" href="assets/a.css">')
  writeFileSync(join(site, 'assets', 'a.css'), 'body{}'); writeFileSync(join(site, '.nojekyll'), '')
  return out
}

describe('portal tile', () => {
  it('reads its build, the folder to write in and the tile\'s name; the page it opens on is portal.html unless told', () => {
    expect(parseTileArgs(['/b', '--out', '/t', '--name', 'Riverbend'])).toEqual({ command: 'tile', build: '/b', out: '/t', name: 'Riverbend', entry: 'portal.html' })
    expect(parseTileArgs(['/b', '--out', '/t', '--name', 'R', '--description', 'D.', '--entry', 'index.html'])).toEqual({ command: 'tile', build: '/b', out: '/t', name: 'R', description: 'D.', entry: 'index.html' })
    for (const [argv, why] of [[['--out', '/t', '--name', 'R'], 'a build'], [['/b', '--name', 'R'], '--out'], [['/b', '--out', '/t'], '--name'], [['/b', '--out', '/t', '--name', 'R', '--publish'], 'unknown flag']] as const) expect(() => parseTileArgs([...argv]), why).toThrow(why)
  })

  it('writes the tile of the build\'s site into the empty folder, and says it is complete only in Chromium, each time', async () => {
    const b = build()
    for (const n of [1, 2]) {
      const out = mkdtempSync(join(tmpdir(), `tile-out-${n}-`))
      const said = await writeTile({ command: 'tile', build: b, out, name: 'Riverbend', entry: 'portal.html' }, '2026-12-16T04:00:00.000Z')
      expect(said.at(-1)).toBe(CONTAINMENT)
      expect(CONTAINMENT).toMatch(/complete only in Chromium/)
      expect(said.join('\n')).toMatch(/left out: \.nojekyll/)
      const record = JSON.parse(readFileSync(join(out, 'record.json'), 'utf8'))
      expect(Object.keys(record.tile.resources).sort()).toEqual(['/', '/assets/a.css', '/portal.html'])
      expect(checkTile(record, cid => new Uint8Array(readFileSync(join(out, 'blobs', cid))))).toEqual([])
      expect(readdirSync(join(out, 'blobs')).length).toBe(2)
    }
  })

  it('packs a real build: the Hub\'s static public build of an invented wall, its _headers left out and said', async () => {
    const repo = mkdtempSync(join(tmpdir(), 'tile-real-')), appDist = mkdtempSync(join(tmpdir(), 'tile-app-')), b = join(mkdtempSync(join(tmpdir(), 'tile-built-')), 'o')
    mkdirSync(join(repo, 'portals')); mkdirSync(join(appDist, 'assets'))
    writeFileSync(join(repo, 'portals', 'tidepool.yaml'), 'portal: 2\nstarter: library\ntheme: linen\ncopy: { title: Tidepool Commons, headline: What the tidepool keeps. }\nboards:\n  - { kind: joining, source: { list: [{ title: Bring a bucket }] } }\n')
    writeFileSync(join(appDist, 'index.html'), '<!doctype html><html lang="en"><head><title>x</title></head><body><div id="root"></div></body></html>')
    await buildPortalSite({ repo, name: 'tidepool', audience: 'public', appDist, out: b, static: true, fetch: (() => { throw new Error('no fetch') }) as never })
    expect(readdirSync(join(b, 'site'))).toContain('_headers')
    const out = mkdtempSync(join(tmpdir(), 'tile-out-real-'))
    const said = await writeTile({ command: 'tile', build: b, out, name: 'Tidepool Commons', entry: 'portal.html' }, '2026-12-16T04:00:00.000Z')
    expect(said).toContain('left out: _headers')
    const record = JSON.parse(readFileSync(join(out, 'record.json'), 'utf8'))
    expect(Object.keys(record.tile.resources)).toEqual(expect.arrayContaining(['/', '/portal.html', '/index.html', '/robots.txt', '/assets/wall.css']))
    expect(Object.keys(record.tile.resources)).not.toContain('/_headers')
    expect(checkTile(record, cid => new Uint8Array(readFileSync(join(out, 'blobs', cid))))).toEqual([])
  })

  it('a folder that is not empty is refused, and nothing is said of a tile', async () => {
    const out = mkdtempSync(join(tmpdir(), 'tile-out-')); writeFileSync(join(out, 'x'), '')
    await expect(writeTile({ command: 'tile', build: build(), out, name: 'R', entry: 'portal.html' }, '2026-12-16T04:00:00.000Z')).rejects.toThrow(/not empty/)
  })
})
