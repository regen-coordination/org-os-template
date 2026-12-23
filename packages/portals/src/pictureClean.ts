// packages/portals/src/pictureClean.ts — the metadata remover for every picture a build copies (0.4.8; p7D, 23 Dec 2026,
// "NEWS, p7C's READ RULED" S3). A picture is written to a built page only with what it says about where, when, how and by
// whom it was made taken out: EXIF (and its GPS tags and thumbnail), XMP, IPTC, comments, text chunks, embedded thumbnails.
// It understands four kinds by their own structure, and copies only what draws the picture; a kind it cannot take apart
// (AVIF, whose metadata sits in nested boxes), or bytes that are not the kind they are said to be, or that end early or run
// past themselves, give nothing: the picture is not copied. Pure: no dependency, reads nothing.

/** The picture without its metadata, or undefined where it cannot be cleaned (then it is not copied). */
export function cleanPicture(bytes: Uint8Array, kind: string): Uint8Array | undefined {
  try {
    if (kind === 'image/jpeg') return jpeg(bytes)
    if (kind === 'image/png') return png(bytes)
    if (kind === 'image/webp') return webp(bytes)
    if (kind === 'image/gif') return gif(bytes)
    return undefined
  } catch { return undefined }
}

const ascii = (b: Uint8Array, at: number, s: string) => at + s.length <= b.length && [...s].every((c, i) => b[at + i] === c.charCodeAt(0))
const join = (parts: Uint8Array[]) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0; for (const p of parts) { out.set(p, at); at += p.length } return out }

/** JPEG: kept are the segments that draw it (tables, frame, scan, restart interval), a JFIF header with no thumbnail, an
 *  ICC profile (colour, nothing of a person) and Adobe's colour marker (CMYK pictures need it); every other APPn (EXIF,
 *  XMP, IPTC, JFXX thumbnails, makers' notes) and every comment is left out. The scan's data is copied as it is, to the end
 *  marker, which must close the file. */
function jpeg(b: Uint8Array): Uint8Array | undefined {
  if (b[0] !== 0xff || b[1] !== 0xd8) return undefined
  const out: Uint8Array[] = [b.subarray(0, 2)]
  let i = 2
  for (;;) {
    if (i >= b.length || b[i] !== 0xff) return undefined
    while (i < b.length && b[i] === 0xff) i++ // fill bytes before a marker
    if (i >= b.length) return undefined
    const m = b[i]!, at = i - 1
    i++
    if (m === 0xd9) return undefined // the end, with no scan: not a picture
    if (m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { out.push(Uint8Array.of(0xff, m)); continue }
    if (i + 2 > b.length) return undefined
    const len = (b[i]! << 8) | b[i + 1]!
    if (len < 2 || i + len > b.length) return undefined
    const body = b.subarray(i + 2, i + len), whole = b.subarray(at, i + len)
    i += len
    if (m === 0xda) {
      // the scan: its header, then the data to the end (restart markers and later scans inside it are the picture's own;
      // nothing after the end marker is kept)
      const rest = b.subarray(at)
      if (rest.length < 4 || rest[rest.length - 2] !== 0xff || rest[rest.length - 1] !== 0xd9) return undefined
      out.push(rest)
      return join(out)
    }
    if (m >= 0xe0 && m <= 0xef) {
      const jfif = m === 0xe0 && ascii(body, 0, 'JFIF\0') && body.length >= 14 && body[12] === 0 && body[13] === 0
      const icc = m === 0xe2 && ascii(body, 0, 'ICC_PROFILE\0')
      const adobe = m === 0xee && ascii(body, 0, 'Adobe')
      if (jfif) out.push(Uint8Array.of(0xff, 0xe0, 0, 16), body.subarray(0, 14))
      else if (icc || adobe) out.push(whole)
      continue
    }
    if (m === 0xfe) continue // a comment
    out.push(whole)
  }
}

/** PNG: kept are the chunks that draw it (header, palette, data, end, transparency, colour and gamma, physical size, the
 *  frames of an animated PNG); text (tEXt, zTXt, iTXt), EXIF (eXIf), the time it was made (tIME) and any other ancillary
 *  chunk are left out. An unknown critical chunk, a chunk past the end or no end: not cleaned. */
const PNG_SIG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
const PNG_KEEP = new Set(['IHDR', 'PLTE', 'IDAT', 'IEND', 'tRNS', 'gAMA', 'cHRM', 'sRGB', 'iCCP', 'sBIT', 'bKGD', 'pHYs', 'acTL', 'fcTL', 'fdAT'])
function png(b: Uint8Array): Uint8Array | undefined {
  if (!PNG_SIG.every((x, i) => b[i] === x)) return undefined
  const out: Uint8Array[] = [b.subarray(0, 8)]
  let i = 8, first = true
  while (i + 12 <= b.length) {
    const len = ((b[i]! << 24) >>> 0) + (b[i + 1]! << 16) + (b[i + 2]! << 8) + b[i + 3]!
    const type = String.fromCharCode(b[i + 4]!, b[i + 5]!, b[i + 6]!, b[i + 7]!)
    if (!/^[A-Za-z]{4}$/.test(type) || i + 12 + len > b.length) return undefined
    if (first && type !== 'IHDR') return undefined
    first = false
    const whole = b.subarray(i, i + 12 + len)
    i += 12 + len
    if (PNG_KEEP.has(type)) out.push(whole)
    else if (type[0]! >= 'A' && type[0]! <= 'Z') return undefined // a critical chunk this does not know
    if (type === 'IEND') return join(out)
  }
  return undefined
}

/** WebP: kept are the chunks that draw it (VP8, VP8L, VP8X, ALPH, ANIM, ANMF, ICCP); EXIF, XMP and anything else are left
 *  out, the extended header's EXIF and XMP flags cleared, and the container's size written for what is kept. */
const WEBP_KEEP = new Set(['VP8 ', 'VP8L', 'VP8X', 'ALPH', 'ANIM', 'ANMF', 'ICCP'])
function webp(b: Uint8Array): Uint8Array | undefined {
  if (!ascii(b, 0, 'RIFF') || !ascii(b, 8, 'WEBP')) return undefined
  const size = b[4]! + (b[5]! << 8) + (b[6]! << 16) + ((b[7]! << 24) >>> 0)
  if (size + 8 > b.length || size < 4) return undefined
  const end = 8 + size, kept: Uint8Array[] = []
  let i = 12, drawn = false
  while (i < end) {
    if (i + 8 > end) return undefined
    const fourcc = String.fromCharCode(b[i]!, b[i + 1]!, b[i + 2]!, b[i + 3]!)
    const len = b[i + 4]! + (b[i + 5]! << 8) + (b[i + 6]! << 16) + ((b[i + 7]! << 24) >>> 0)
    const padded = len + (len % 2)
    if (i + 8 + len > end) return undefined
    const whole = b.slice(i, Math.min(i + 8 + padded, end))
    i += 8 + padded
    if (!WEBP_KEEP.has(fourcc)) continue
    if (fourcc === 'VP8X') { if (len < 10) return undefined; whole[8] = whole[8]! & ~0x0c } // no EXIF (0x08), no XMP (0x04)
    if (fourcc === 'VP8 ' || fourcc === 'VP8L' || fourcc === 'ANMF') drawn = true
    kept.push(whole)
  }
  if (!drawn) return undefined
  const body = join([Uint8Array.from([0x57, 0x45, 0x42, 0x50]), ...kept]), n = body.length
  return join([Uint8Array.from([0x52, 0x49, 0x46, 0x46, n & 255, (n >> 8) & 255, (n >> 16) & 255, (n >>> 24) & 255]), body])
}

/** GIF: kept are the header, the screen and its colours, each image with its colours and data, the graphic control blocks
 *  and the looping block (NETSCAPE2.0, ANIMEXTS1.0); comments, plain-text blocks and every other application block (XMP
 *  among them) are left out. */
function gif(b: Uint8Array): Uint8Array | undefined {
  if (!ascii(b, 0, 'GIF87a') && !ascii(b, 0, 'GIF89a')) return undefined
  if (b.length < 13) return undefined
  const table = (flags: number) => (flags & 0x80 ? 3 * (1 << ((flags & 7) + 1)) : 0)
  let i = 13 + table(b[10]!)
  if (i > b.length) return undefined
  const out: Uint8Array[] = [b.subarray(0, i)]
  const blocks = (from: number): number | undefined => { let j = from; for (;;) { if (j >= b.length) return undefined; const n = b[j]!; j += 1 + n; if (n === 0) return j } }
  for (;;) {
    if (i >= b.length) return undefined
    const t = b[i]!
    if (t === 0x3b) { out.push(Uint8Array.of(0x3b)); return join(out) }
    if (t === 0x2c) {
      if (i + 10 > b.length) return undefined
      const head = i + 10 + table(b[i + 9]!)
      const end = blocks(head + 1)
      if (end === undefined) return undefined
      out.push(b.subarray(i, end)); i = end; continue
    }
    if (t === 0x21) {
      const label = b[i + 1], end = blocks(i + 2)
      if (label === undefined || end === undefined) return undefined
      const loop = label === 0xff && b[i + 2] === 11 && (ascii(b, i + 3, 'NETSCAPE2.0') || ascii(b, i + 3, 'ANIMEXTS1.0'))
      if (label === 0xf9 || loop) out.push(b.subarray(i, end))
      i = end; continue
    }
    return undefined
  }
}
