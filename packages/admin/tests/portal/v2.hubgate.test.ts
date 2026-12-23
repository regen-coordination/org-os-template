import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { buildPortalSite } from '../../server/portal/site.ts'
import { mkdtempSync } from './made.ts'

/** 0.4.0, GATE.md part 4, in the Hub: every build passes one gate before anything of it is written. It reads every file it
 *  can decode (a page, its model, its headers, the well-known file), but what the packages ship, by hash; a refused build
 *  leaves nothing, and an out folder that is already there and not empty is refused. Every name and address is invented. */
const PEOPLE = 'people:\n  - { handle: wren-h, title: Wren Halvorsen, full_name: Wren Halvorsen, consent_status: unasked, roles: [] }\n'
function instance(top = '') {
  const repo = mkdtempSync(join(tmpdir(), 'portal-hubgate-')); mkdirSync(join(repo, 'portals'))
  writeFileSync(join(repo, 'kms.yaml'), 'portal: { people: people.yaml }\n'); writeFileSync(join(repo, 'people.yaml'), PEOPLE)
  writeFileSync(join(repo, 'portals', 'tide.yaml'), `portal: 2\nstarter: project\ntheme: linen\n${top}copy: { title: Tidepool, headline: "What the tide keeps." }\nboards:\n  - kind: offer\n    source: { list: [{ title: Bring a bucket }] }\n`)
  return repo
}
const appDist = () => mkdtempSync(join(tmpdir(), 'portal-hubgate-app-'))

describe('the Hub\'s builds pass the gate', () => {
  it('a picture the file names is carried into the Hub\'s build by its sha256, counted as not read, the page naming the copy (6.2)', async () => {
    const repo = mkdtempSync(join(tmpdir(), 'portal-hubgate-')); mkdirSync(join(repo, 'portals')); mkdirSync(join(repo, 'pictures'))
    // a real picture (0.4.8, P2): a build carries the group's own picture cleaned of its metadata, named by the hash of the
    // cleaned bytes; here a PNG with a text chunk, which the copy does not keep
    const be32 = (n: number) => [n >>> 24, (n >> 16) & 255, (n >> 8) & 255, n & 255]
    const chunk = (type: string, body: number[]) => [...be32(body.length), ...Buffer.from(type, 'latin1'), ...body, 0, 0, 0, 0]
    const head = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...chunk('IHDR', [...be32(1), ...be32(1), 8, 2, 0, 0, 0])]
    const tail = [...chunk('IDAT', [9, 9, 9]), ...chunk('IEND', [])]
    const PNG = Uint8Array.from([...head, ...chunk('tEXt', [...Buffer.from('Author\0Wren Halvorsen', 'latin1')]), ...tail])
    const CLEAN = Uint8Array.from([...head, ...tail])
    writeFileSync(join(repo, 'pictures', 'beds.png'), PNG)
    writeFileSync(join(repo, 'portals', 'tide.yaml'), 'portal: 2\nstarter: project\ntheme: linen\ncopy: { title: Tidepool, headline: H. }\nboards:\n  - kind: picture\n    source: { list: [{ image: pictures/beds.png, caption: The north beds in spring. }] }\n')
    const out = join(mkdtempSync(join(tmpdir(), 'portal-hubgate-out-')), 'o')
    const r = await buildPortalSite({ repo, name: 'tide', audience: 'public', static: true, appDist: appDist(), out })
    const sha = createHash('sha256').update(CLEAN).digest('hex')
    expect(r.files).toContain(`site/previews/${sha}.png`)
    expect(readFileSync(join(out, 'site', 'index.html'), 'utf8')).toContain(`src="previews/${sha}.png"`)
    expect(r.notText).toBe(1)
    expect(Buffer.from(readFileSync(join(out, 'site', 'previews', `${sha}.png`))).equals(Buffer.from(CLEAN))).toBe(true)
  })
  it('a name in a file that is no page (the well-known file) refuses the build, and nothing is written, the out folder not made', async () => {
    const repo = instance('publication: at://did:web:wren-halvorsen.example/site.standard.publication/3kabcdefghij2\npublish: { url: https://tidepool.example }\n')
    const out = join(mkdtempSync(join(tmpdir(), 'portal-hubgate-out-')), 'o')
    await expect(buildPortalSite({ repo, name: 'tide', audience: 'public', static: true, appDist: appDist(), out })).rejects.toThrow(/\.well-known\/site\.standard\.publication/)
    expect(existsSync(out)).toBe(false)
    expect(readdirSync(join(out, '..'))).toEqual([])
  })
  it('the refusal names the people file\'s entry that holds it by its place in the file, never its words', async () => {
    const repo = instance('publication: at://did:web:wren-halvorsen.example/site.standard.publication/3kabcdefghij2\npublish: { url: https://tidepool.example }\n')
    writeFileSync(join(repo, 'people.yaml'), 'people:\n  - { handle: ada-q, title: Ada Quillfeather, full_name: Ada Quillfeather, consent_status: unasked, roles: [] }\n' + PEOPLE.slice('people:\n'.length))
    const out = join(mkdtempSync(join(tmpdir(), 'portal-hubgate-out-')), 'o')
    const refused = await buildPortalSite({ repo, name: 'tide', audience: 'public', static: true, appDist: appDist(), out }).then(() => undefined, (e: Error) => e.message)
    expect(refused).toMatch(/ \(the people file's entry 2\)/)
    expect(refused).not.toMatch(/Wren|Halvorsen|Quillfeather/)
  })
  it('an out folder that is already there and not empty is refused, and left as it was', async () => {
    const out = mkdtempSync(join(tmpdir(), 'portal-hubgate-out-')); writeFileSync(join(out, 'kept.txt'), 'mine')
    await expect(buildPortalSite({ repo: instance(), name: 'tide', audience: 'public', static: true, appDist: appDist(), out })).rejects.toThrow(/is already there and not empty: a build is written into a folder of its own/)
    expect(readdirSync(out)).toEqual(['kept.txt'])
  })
  it('a build that passes is moved into place whole: an empty out folder given, or none', async () => {
    const given = join(mkdtempSync(join(tmpdir(), 'portal-hubgate-out-')), 'o'), none = join(mkdtempSync(join(tmpdir(), 'portal-hubgate-out-')), 'o')
    mkdirSync(given)
    for (const out of [given, none]) {
      const r = await buildPortalSite({ repo: instance(), name: 'tide', audience: 'public', static: true, appDist: appDist(), out })
      expect(r.out).toBe(out)
      expect(r.files).toContain('site/index.html')
      expect(existsSync(join(out, 'site', 'index.html'))).toBe(true)
      expect(readdirSync(join(out, '..')).filter(n => n.startsWith('.'))).toEqual([])
    }
  })
})
