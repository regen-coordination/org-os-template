import { readdirSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { PREVIEW_BYTES_MAX, pictureKind, picturesOf } from '@org-os/portals/build'
import { mkdtempSync } from './made.ts'
import type { AccountReader } from '@org-os/portals/sources/account'

/** Line e, phase B, section 4 (16 Dec 2026): the static build's copy of a dataset's picture. The reader is a fake that
 *  answers from a table: nothing is sent. Every address here is invented. */
const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3])
const SVG = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>')
const head = (s: string, n = 16) => { const b = new Uint8Array(n); new TextEncoder().encode(s).forEach((c, i) => { b[i] = c }); return b }
type Answer = { bytes: Uint8Array; type: string | null } | { problem: string }
function reader(answers: Record<string, Answer>, bytes = true) {
  const asked: { url: string; maxBytes: number }[] = []
  const r: AccountReader = { pageLimit: 100, listMaxBytes: 1 << 20, resolveDid: async () => ({ problem: 'no' }), json: async () => ({ problem: 'no' }),
    ...(bytes ? { bytes: async (url: string, _g: unknown, o: { maxBytes: number }) => { asked.push({ url, maxBytes: o.maxBytes }); return answers[url] ?? { problem: 'Not read.' } } } : {}) }
  return { r, asked }
}
const guard = { fetch: (() => { throw new Error('no fetch') }) as unknown as typeof fetch }

describe('a picture\'s first bytes', () => {
  it('say png, jpeg, gif, webp or avif, and nothing else: never svg', () => {
    expect(pictureKind(PNG)).toBe('image/png')
    expect(pictureKind(Uint8Array.from([0xff, 0xd8, 0xff, 0xe0]))).toBe('image/jpeg')
    expect(pictureKind(head('GIF89a'))).toBe('image/gif')
    expect(pictureKind(head('RIFF\0\0\0\0WEBP'))).toBe('image/webp')
    expect(pictureKind(head('\0\0\0\x1cftypavif'))).toBe('image/avif')
    for (const b of [SVG, head('\0\0\0\x1cftypisom'), new Uint8Array(0), head('RIFF\0\0\0\0WAVE')]) expect(pictureKind(b)).toBeUndefined()
  })
})

describe('the static build\'s pictures', () => {
  it('one is kept where its answer and its bytes say the same picture, named by its hash, asked once at 512 KB', async () => {
    const { r, asked } = reader({ 'https://img.example.org/a.png': { bytes: PNG, type: 'image/png; charset=binary' } })
    const p = picturesOf(r, guard), sha = createHash('sha256').update(PNG).digest('hex')
    expect(await p.picture!({ url: 'https://img.example.org/a.png' })).toBe(`previews/${sha}.png`)
    expect(await p.picture!({ url: 'https://img.example.org/a.png' })).toBe(`previews/${sha}.png`)
    expect(asked).toEqual([{ url: 'https://img.example.org/a.png', maxBytes: PREVIEW_BYTES_MAX }]); expect(PREVIEW_BYTES_MAX).toBe(512 * 1024)
    const site = mkdtempSync(join(tmpdir(), 'previews-')); p.write(site)
    expect(readdirSync(join(site, 'previews'))).toEqual([`${sha}.png`]); expect([...readFileSync(join(site, 'previews', `${sha}.png`))]).toEqual([...PNG])
    expect(p.left).toBe(0)
  })

  it('an svg, a type and bytes that disagree, no type, a refusal: none kept, each counted, nothing written', async () => {
    const { r } = reader({
      'https://img.example.org/s.svg': { bytes: SVG, type: 'image/svg+xml' },
      'https://img.example.org/lie.png': { bytes: SVG, type: 'image/png' },
      'https://img.example.org/gif.png': { bytes: head('GIF89a'), type: 'image/png' },
      'https://img.example.org/none': { bytes: PNG, type: null },
    })
    const p = picturesOf(r, guard)
    for (const url of ['https://img.example.org/s.svg', 'https://img.example.org/lie.png', 'https://img.example.org/gif.png', 'https://img.example.org/none', 'https://img.example.org/gone.png']) expect(await p.picture!({ url }), url).toBeUndefined()
    expect(p.left).toBe(5)
    const site = mkdtempSync(join(tmpdir(), 'previews-')); p.write(site); expect(readdirSync(site)).toEqual([])
  })

  it('a reader that cannot read bytes gives no way to ask', () => {
    expect(picturesOf(reader({}, false).r, guard).picture).toBeUndefined()
  })
})
