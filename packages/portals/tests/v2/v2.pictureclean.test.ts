import { describe, expect, it } from 'vitest'
import { cleanPicture } from '../../src/pictureClean.ts'

/** p7D, "NEWS, p7C's READ RULED" S3 (0.4.8): a picture is written to a built page only with its metadata removed (EXIF, GPS,
 *  XMP, comments, embedded thumbnails), by a remover that understands its kind; a kind it cannot clean is not copied. Every
 *  picture here is made in the test, byte by byte. */
const b = (...parts: (number[] | Uint8Array | string)[]) => Uint8Array.from(parts.flatMap(p => (typeof p === 'string' ? [...p].map(c => c.charCodeAt(0)) : [...p])))
const has = (hay: Uint8Array, needle: string) => Buffer.from(hay).includes(Buffer.from(needle, 'latin1'))
const be16 = (n: number) => [n >> 8, n & 255], be32 = (n: number) => [n >>> 24, (n >> 16) & 255, (n >> 8) & 255, n & 255], le32 = (n: number) => [n & 255, (n >> 8) & 255, (n >> 16) & 255, n >>> 24]
const seg = (marker: number, body: Uint8Array) => b([0xff, marker], be16(body.length + 2), body)

// a JPEG: SOI, JFIF APP0, an EXIF APP1 holding a GPS IFD and a thumbnail, XMP, a comment, then the image's own segments
const JFIF = seg(0xe0, b('JFIF\0', [1, 1, 0, 0, 1, 0, 1, 0, 0]))
const EXIF = seg(0xe1, b('Exif\0\0', 'MM\0*', [0, 0, 0, 8], 'GPSLatitude 41.3874 N GPSLongitude 2.1686 E', [0xff, 0xd8, 0xff, 0xd9]))
const XMP = seg(0xe1, b('http://ns.adobe.com/xap/1.0/\0', '<x:xmpmeta>exif:GPSLatitude</x:xmpmeta>'))
const COM = seg(0xfe, b('taken at the harbour office'))
const IMAGE = b(seg(0xdb, b([0], new Array(64).fill(1))), seg(0xc0, b([8], be16(1), be16(1), [1, 1, 0x11, 0])), seg(0xc4, b([0], new Array(16).fill(0), [])), seg(0xda, b([1, 1, 0, 0, 0x3f, 0])), [0x12, 0x34, 0xff, 0x00, 0x56], [0xff, 0xd9])
const JPEG = b([0xff, 0xd8], JFIF, EXIF, XMP, COM, IMAGE)

describe('S3: a JPEG comes out without its metadata', () => {
  it('the EXIF segment with its GPS tags and thumbnail, the XMP and the comment are gone; the image is kept byte for byte', () => {
    const out = cleanPicture(JPEG, 'image/jpeg')!
    expect(out).toBeDefined()
    for (const s of ['Exif', 'GPS', 'xmpmeta', 'harbour office']) expect(has(out, s), s).toBe(false)
    expect(Buffer.from(out).equals(Buffer.from(b([0xff, 0xd8], JFIF, IMAGE)))).toBe(true)
  })
  it('a JFIF header that carries a thumbnail is dropped too', () => {
    const thumbed = seg(0xe0, b('JFIF\0', [1, 1, 0, 0, 1, 0, 1, 1, 1], [9, 9, 9]))
    const out = cleanPicture(b([0xff, 0xd8], thumbed, IMAGE), 'image/jpeg')!
    expect(Buffer.from(out).equals(Buffer.from(b([0xff, 0xd8], IMAGE)))).toBe(true)
  })
  it('a JPEG that ends before its image, or whose segment runs past its end, is not kept', () => {
    expect(cleanPicture(b([0xff, 0xd8], JFIF), 'image/jpeg')).toBeUndefined()
    expect(cleanPicture(b([0xff, 0xd8], [0xff, 0xe1, 0x40, 0x00], 'Exif'), 'image/jpeg')).toBeUndefined()
  })
})

// a PNG: its signature, IHDR, text chunks, an eXIf chunk and a time chunk, its data and IEND (CRCs are not read: kept as given)
const chunk = (type: string, data: Uint8Array) => b(be32(data.length), type, data, [0, 0, 0, 0])
const SIG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
const IHDR = chunk('IHDR', b(be32(1), be32(1), [8, 2, 0, 0, 0])), IDAT = chunk('IDAT', b([1, 2, 3])), IEND = chunk('IEND', b())
describe('S3: a PNG comes out without its metadata', () => {
  it('tEXt, zTXt, iTXt, eXIf and tIME are gone; the image chunks are kept byte for byte', () => {
    const png = b(SIG, IHDR, chunk('tEXt', b('Author\0Someone')), chunk('eXIf', b('MM\0*GPS')), chunk('iTXt', b('XML:com.adobe.xmp\0\0\0\0\0<x:xmpmeta/>')), chunk('zTXt', b('Comment\0\0x')), chunk('tIME', b([7, 234, 12, 23, 0, 0, 0])), IDAT, IEND)
    const out = cleanPicture(png, 'image/png')!
    expect(Buffer.from(out).equals(Buffer.from(b(SIG, IHDR, IDAT, IEND)))).toBe(true)
  })
  it('an unknown critical chunk, or a PNG with no end, is not kept', () => {
    expect(cleanPicture(b(SIG, IHDR, chunk('ZZZZ', b([1])), IDAT, IEND), 'image/png')).toBeUndefined()
    expect(cleanPicture(b(SIG, IHDR, IDAT), 'image/png')).toBeUndefined()
  })
})

// a WebP: RIFF, VP8X with its EXIF and XMP flags set, the image, EXIF and XMP chunks
const rchunk = (fourcc: string, data: Uint8Array) => b(fourcc, le32(data.length), data, data.length % 2 ? [0] : [])
const riff = (...chunks: Uint8Array[]) => { const body = b('WEBP', ...chunks); return b('RIFF', le32(body.length), body) }
describe('S3: a WebP comes out without its metadata', () => {
  it('EXIF and XMP chunks are gone, their flags cleared, the size made right', () => {
    const vp8x = (flags: number) => rchunk('VP8X', b([flags, 0, 0, 0], [0, 0, 0], [0, 0, 0]))
    const VP8 = rchunk('VP8 ', b([1, 2, 3, 4]))
    const out = cleanPicture(riff(vp8x(0x0c), VP8, rchunk('EXIF', b('MM\0*GPS')), rchunk('XMP ', b('<x:xmpmeta/>'))), 'image/webp')!
    expect(Buffer.from(out).equals(Buffer.from(riff(vp8x(0x00), VP8)))).toBe(true)
  })
})

// a GIF: header, screen, a comment, an XMP application block, the looping block, one image, the trailer
describe('S3: a GIF comes out without its metadata', () => {
  it('comments and application blocks but looping are gone', () => {
    const head = b('GIF89a', [1, 0, 1, 0, 0, 0, 0])
    const comment = b([0x21, 0xfe, 5], 'hello', [0])
    const xmp = b([0x21, 0xff, 11], 'XMP DataXMP', [4], 'GPS!', [0])
    const loop = b([0x21, 0xff, 11], 'NETSCAPE2.0', [3, 1, 0, 0, 0])
    const image = b([0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0], [2, 2, 0x4c, 0x01, 0])
    const out = cleanPicture(b(head, comment, xmp, loop, image, [0x3b]), 'image/gif')!
    expect(Buffer.from(out).equals(Buffer.from(b(head, loop, image, [0x3b])))).toBe(true)
  })
})

describe('S3: a kind it cannot clean is not kept', () => {
  it('an AVIF, whose metadata sits in boxes this remover does not take apart, is not kept', () => {
    expect(cleanPicture(b(be32(24), 'ftypavif', be32(0), 'mif1avif'), 'image/avif')).toBeUndefined()
  })
  it('bytes that are not the kind they are said to be are not kept', () => {
    expect(cleanPicture(JPEG, 'image/png')).toBeUndefined()
  })
})

/** p7D, "0.4.8 AT bee25cbb, p7C's ONE READ RULED" P1: the cleaner copies nothing it has not understood. A JPEG ends at the
 *  first picture's end; inside a scan only entropy-coded data and restart markers are copied; a PNG keeps nothing after its
 *  end and only allow-listed chunks; a WebP only its image chunks inside the size it declares; a GIF no extension but the
 *  loop one, written as the loop and nothing else, and nothing after its trailer. */
describe('P1: nothing copied that is not understood', () => {
  const CLEAN = b([0xff, 0xd8], JFIF, IMAGE)
  it('a two-picture JPEG whose second picture holds a GPS tag: only the first picture is kept', () => {
    const out = cleanPicture(b(JPEG, JPEG), 'image/jpeg')!
    expect(has(out, 'GPS')).toBe(false)
    expect(Buffer.from(out).equals(Buffer.from(CLEAN))).toBe(true)
  })
  it('bytes after a JPEG\'s end (an appended archive) are dropped', () => {
    const out = cleanPicture(b(JPEG, 'PK\x03\x04GPSLatitude 41.38'), 'image/jpeg')!
    expect(Buffer.from(out).equals(Buffer.from(CLEAN))).toBe(true)
  })
  it('a segment between a scan and the end (EXIF after the scan) is dropped; restart markers inside the scan are kept', () => {
    const scan = b(seg(0xda, b([1, 1, 0, 0, 0x3f, 0])), [0x12, 0xff, 0x00, 0x34], [0xff, 0xd0], [0x56])
    const head = b([0xff, 0xd8], JFIF, seg(0xdb, b([0], new Array(64).fill(1))), seg(0xc0, b([8], be16(1), be16(1), [1, 1, 0x11, 0])))
    const out = cleanPicture(b(head, scan, EXIF, [0xff, 0xd9]), 'image/jpeg')!
    expect(has(out, 'GPS')).toBe(false)
    expect(Buffer.from(out).equals(Buffer.from(b(head, scan, [0xff, 0xd9])))).toBe(true)
  })
  it('a JPEG with a segment it does not know (not a table, frame, scan or known header) is not kept', () => {
    expect(cleanPicture(b([0xff, 0xd8], seg(0xf0, b('anything')), IMAGE), 'image/jpeg')).toBeUndefined()
  })
  it('a JPEG with no frame before its scan is not kept', () => {
    expect(cleanPicture(b([0xff, 0xd8], seg(0xda, b([1, 1, 0, 0, 0x3f, 0])), [1, 2], [0xff, 0xd9]), 'image/jpeg')).toBeUndefined()
  })
  it('bytes after a PNG\'s end are dropped', () => {
    const out = cleanPicture(b(SIG, IHDR, IDAT, IEND, 'GPSLatitude 41.38'), 'image/png')!
    expect(Buffer.from(out).equals(Buffer.from(b(SIG, IHDR, IDAT, IEND)))).toBe(true)
  })
  it('a WebP with EXIF after the image and bytes past its declared size: only the image is kept', () => {
    const VP8 = rchunk('VP8 ', b([1, 2, 3, 4]))
    const out = cleanPicture(b(riff(VP8, rchunk('EXIF', b('MM\0*GPS'))), 'GPS after'), 'image/webp')!
    expect(Buffer.from(out).equals(Buffer.from(riff(VP8)))).toBe(true)
  })
  it('an animated WebP keeps only the image chunks inside each frame', () => {
    const frame = (inner: Uint8Array) => rchunk('ANMF', b(new Array(16).fill(0), inner))
    const VP8 = rchunk('VP8 ', b([1, 2, 3, 4])), anim = rchunk('ANIM', b([0, 0, 0, 0, 0, 0]))
    const vp8x = rchunk('VP8X', b([0x02, 0, 0, 0], [0, 0, 0], [0, 0, 0]))
    const out = cleanPicture(riff(vp8x, anim, frame(b(VP8, rchunk('XYZW', b('GPS!'))))), 'image/webp')!
    expect(Buffer.from(out).equals(Buffer.from(riff(vp8x, anim, frame(VP8))))).toBe(true)
  })
  it('a GIF\'s loop block is written as the loop alone (data hidden in more blocks dropped), and nothing after its trailer', () => {
    const head = b('GIF89a', [1, 0, 1, 0, 0, 0, 0])
    const image = b([0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0], [2, 2, 0x4c, 0x01, 0])
    const loopWithMore = b([0x21, 0xff, 11], 'NETSCAPE2.0', [3, 1, 0, 0], [4], 'GPS!', [0])
    const loop = b([0x21, 0xff, 11], 'NETSCAPE2.0', [3, 1, 0, 0, 0])
    const out = cleanPicture(b(head, loopWithMore, image, [0x3b], 'GPS after'), 'image/gif')!
    expect(Buffer.from(out).equals(Buffer.from(b(head, loop, image, [0x3b])))).toBe(true)
  })
})

/** p7D, "p7C's THREE LEADS ON 0.4.8, RULED": ICC profiles are not copied (they carry a creation date and a device); a
 *  picture is then read as sRGB. */
describe('ICC profiles are not copied', () => {
  const ICC = seg(0xe2, b('ICC_PROFILE\0', [1, 1], 'appl 2026-12-01 a camera maker'))
  it('a JPEG\'s ICC profile is dropped', () => {
    const out = cleanPicture(b([0xff, 0xd8], JFIF, ICC, IMAGE), 'image/jpeg')!
    expect(has(out, 'ICC_PROFILE')).toBe(false)
    expect(Buffer.from(out).equals(Buffer.from(b([0xff, 0xd8], JFIF, IMAGE)))).toBe(true)
  })
  it('a PNG\'s iCCP chunk is dropped', () => {
    const out = cleanPicture(b(SIG, IHDR, chunk('iCCP', b('camera\0\0', [1, 2, 3])), IDAT, IEND), 'image/png')!
    expect(Buffer.from(out).equals(Buffer.from(b(SIG, IHDR, IDAT, IEND)))).toBe(true)
  })
  it('a WebP\'s ICCP chunk is dropped and its flag cleared', () => {
    const vp8x = (flags: number) => rchunk('VP8X', b([flags, 0, 0, 0], [0, 0, 0], [0, 0, 0]))
    const VP8 = rchunk('VP8 ', b([1, 2, 3, 4]))
    const out = cleanPicture(riff(vp8x(0x20), rchunk('ICCP', b('camera')), VP8), 'image/webp')!
    expect(Buffer.from(out).equals(Buffer.from(riff(vp8x(0x00), VP8)))).toBe(true)
  })
})
