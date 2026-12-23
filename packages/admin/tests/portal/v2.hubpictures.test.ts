import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { assembleSite } from '../../server/portal/site.ts'
import { mkdtempSync } from './made.ts'

/** p7D, "THE HUB'S OWN PICTURES, RULED" (0.4.8): the older publish's share picture (og_image) goes through the same cleaner
 *  as every picture a build copies; one the cleaner cannot take apart is not carried, the page names no share picture,
 *  and the build says it by its file name. Every name and address here is invented; every picture is made here. */
const be32 = (n: number) => [n >>> 24, (n >> 16) & 255, (n >> 8) & 255, n & 255]
const chunk = (type: string, body: number[]) => [...be32(body.length), ...Buffer.from(type, 'latin1'), ...body, 0, 0, 0, 0]
const HEAD = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...chunk('IHDR', [...be32(1), ...be32(1), 8, 2, 0, 0, 0])], TAIL = [...chunk('IDAT', [4, 5, 6]), ...chunk('IEND', [])]
const SHARE = Buffer.from([...HEAD, ...chunk('tEXt', [...Buffer.from('Comment\0taken at the kiln shed', 'latin1')]), ...TAIL]), CLEAN = Buffer.from([...HEAD, ...TAIL])
const app = () => { const d = mkdtempSync(join(tmpdir(), 'hubpictures-app-')); writeFileSync(join(d, 'index.html'), '<!doctype html><html><head><title>x</title></head><body><div id="root"></div></body></html>'); return d }
const build = (file: string, bytes: Buffer) => {
  const dir = mkdtempSync(join(tmpdir(), 'hubpictures-')); mkdirSync(join(dir, 'in')); writeFileSync(join(dir, 'in', file), bytes)
  const out = join(dir, 'out'), said: string[] = []
  assembleSite({ json: '{}', audience: 'public', appDist: app(), out, realm: 'r', head: { title: 'Kiln', url: 'https://kiln.example', ogImage: join(dir, 'in', file) }, say: (l: string) => said.push(l) })
  return { out, said, page: readFileSync(join(out, 'site', 'portal.html'), 'utf8') }
}

describe('the older publish\'s share picture is cleaned', () => {
  it('a PNG with a text chunk is carried without it', () => {
    const { out, page } = build('share.png', SHARE)
    expect(Buffer.from(readFileSync(join(out, 'site', 'assets', 'og.png'))).equals(CLEAN)).toBe(true)
    expect(page).toContain('og:image')
  })
  it('one the cleaner cannot take apart is not carried, the page names none, the build says it by its file name', () => {
    const { out, said, page } = build('share.png', Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 9, 9]))
    expect(existsSync(join(out, 'site', 'assets', 'og.png'))).toBe(false)
    expect(page).not.toContain('og:image')
    expect(said.join('\n')).toMatch(/share\.png is not carried/)
  })
})
