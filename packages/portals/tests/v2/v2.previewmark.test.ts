import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { mkdirSync, writeFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { run, type Io } from '@org-os/portals/cli'
import { mkdtempSync } from './made.ts'

/** 0.3.1, item F (p7D, 16 Dec 2026, from the commons pilot): a preview carries a visible mark on screen, so a council shown
 *  one can tell; the public build's bytes do not change. Everything is invented. */
const WALL = 'portal: 2\nstarter: library\ntheme: linen\ncopy: { title: Tidepool Commons, headline: What the tidepool keeps. }\nboards:\n  - { kind: joining, source: { list: [{ title: Bring a bucket }] } }'
function build(preview: boolean) {
  const r = mkdtempSync(join(tmpdir(), 'portals-mark-')); mkdirSync(join(r, 'portals')); writeFileSync(join(r, 'portals', 'tidepool.yaml'), WALL)
  const err: string[] = [], o: Io = { out: () => {}, err: l => { err.push(l) }, cwd: r, now: () => '2026-12-16T00:00:00.000Z' }
  return run(['build', 'tidepool', '--out', 'out', ...(preview ? ['--preview'] : [])], o).then(code => ({ code, err, site: join(r, 'out', 'site') }))
}
const files = (dir: string, at = ''): string[] => readdirSync(join(dir, at)).flatMap(f => statSync(join(dir, at, f)).isDirectory() ? files(dir, join(at, f)) : [join(at, f)])

describe('a preview is marked on screen (0.3.1, item F)', () => {
  it('the preview\'s page shows the mark before its boards; the public page has none', async () => {
    const pre = await build(true), pub = await build(false)
    expect([pre.code, pub.code], [...pre.err, ...pub.err].join('\n')).toEqual([0, 0])
    const p = readFileSync(join(pre.site, 'portal.html'), 'utf8'), q = readFileSync(join(pub.site, 'portal.html'), 'utf8')
    expect(p).toMatch(/<div class="wall-waits wall-preview-mark" role="note"><b>A preview<\/b><p>Not published: this page is looked at before it is, and may show what a public page leaves out\.<\/p><\/div>/)
    expect(p.indexOf('wall-preview-mark')).toBeLessThan(p.indexOf('class="wall-board"'))
    expect(q).not.toContain('wall-preview-mark')
    expect(q).not.toContain('A preview')
  })
  it('the public build\'s files are the files a build wrote before the mark: the stylesheet and assets are the same', async () => {
    const pre = await build(true), pub = await build(false)
    for (const f of files(pub.site).filter(f => f.startsWith('assets'))) expect(readFileSync(join(pre.site, f)), f).toEqual(readFileSync(join(pub.site, f)))
  })
})
