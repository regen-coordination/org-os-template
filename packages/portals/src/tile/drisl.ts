/** DASL's content addresses and DRISL (line e2, phase A, 16 Dec 2026), as much as a Web Tile needs and no more, with no
 *  package: read at dasl.ing, CID (last updated 2025-10-02) and DRISL (2026-10-22).
 *
 *  A CID is version 1, a codec (0x55 raw bytes, 0x71 DRISL), SHA-256 (0x12, 32 bytes), in RFC 4648 base32 with a
 *  lowercase alphabet and no padding, after a `b`. DRISL is CBOR with the shortest heads, map keys that are strings in
 *  the order of their encoded bytes (CBOR/c), links under tag 42 as a 0x00 and the CID's bytes, and only true, false and
 *  null of the simple values. It holds no fraction here: a tile has none, and DRISL asks that floats be avoided. */
import { createHash } from 'node:crypto'

const ALPHABET = 'abcdefghijklmnopqrstuvwxyz234567'
const RAW = 0x55, DRISL = 0x71, SHA256 = 0x12, DIGEST = 32

/** A link to content, by its CID: what DRISL writes under tag 42 and AT's JSON as `{ "$link": … }`. */
export class Link { constructor(readonly cid: string) {} }

function base32(b: Uint8Array): string {
  let out = '', bits = 0, value = 0
  for (const byte of b) {
    value = (value << 8) | byte; bits += 8
    while (bits >= 5) { out += ALPHABET[(value >>> (bits - 5)) & 31]; bits -= 5 }
    value &= (1 << bits) - 1
  }
  return bits > 0 ? out + ALPHABET[(value << (5 - bits)) & 31] : out
}
function unbase32(s: string): Uint8Array | undefined {
  const out: number[] = []
  let bits = 0, value = 0
  for (const c of s) {
    const i = ALPHABET.indexOf(c)
    if (i < 0) return undefined
    value = (value << 5) | i; bits += 5
    if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8; value &= (1 << bits) - 1 }
  }
  return value === 0 ? new Uint8Array(out) : undefined
}

const cidOf = (codec: number, bytes: Uint8Array) => `b${base32(new Uint8Array([1, codec, SHA256, DIGEST, ...createHash('sha256').update(bytes).digest()]))}`
/** The CID of raw bytes: what a tile's resource is addressed by. */
export const rawCid = (bytes: Uint8Array): string => cidOf(RAW, bytes)
/** The CID of a value written as DRISL: what a tile is addressed by. */
export const drislCid = (value: unknown): string => cidOf(DRISL, drisl(value))

/** A CID's bytes, where it is a DASL CID written as one is written (so one CID has one spelling). */
function cidBytes(cid: unknown): Uint8Array | undefined {
  if (typeof cid !== 'string' || !cid.startsWith('b')) return undefined
  const b = unbase32(cid.slice(1))
  if (!b || b.length !== 4 + DIGEST || b[0] !== 1 || (b[1] !== RAW && b[1] !== DRISL) || b[2] !== SHA256 || b[3] !== DIGEST) return undefined
  return base32(b) === cid.slice(1) ? b : undefined
}
/** What a CID addresses, raw bytes or DRISL, and its digest; nothing for what is not a DASL CID. */
export function parseCid(cid: unknown): { codec: 'raw' | 'drisl'; digest: string } | undefined {
  const b = cidBytes(cid)
  return b ? { codec: b[1] === RAW ? 'raw' : 'drisl', digest: Buffer.from(b.subarray(4)).toString('hex') } : undefined
}

function head(major: number, n: number, out: number[]): void {
  const m = major << 5
  if (n < 24) out.push(m | n)
  else if (n < 0x100) out.push(m | 24, n)
  else if (n < 0x10000) out.push(m | 25, n >>> 8, n & 255)
  else if (n < 0x100000000) out.push(m | 26, (n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255)
  else { const hi = Math.floor(n / 0x100000000), lo = n >>> 0; out.push(m | 27, (hi >>> 24) & 255, (hi >>> 16) & 255, (hi >>> 8) & 255, hi & 255, (lo >>> 24) & 255, (lo >>> 16) & 255, (lo >>> 8) & 255, lo & 255) }
}
const utf8 = (s: string) => new TextEncoder().encode(s)
const isLink = (v: object): v is { $link: unknown } => Object.keys(v).length === 1 && Object.hasOwn(v, '$link')
const before = (a: number[], b: number[]) => { for (let i = 0; i < Math.min(a.length, b.length); i++) if (a[i] !== b[i]) return a[i]! - b[i]!; return a.length - b.length }

function write(v: unknown, out: number[], at: string): void {
  const no = (what: string): never => { throw new TypeError(`DRISL cannot hold ${what} at ${at || 'the top'}`) }
  if (v === null) { out.push(0xf6); return }
  if (v === true || v === false) { out.push(v ? 0xf5 : 0xf4); return }
  if (typeof v === 'number') {
    if (!Number.isSafeInteger(v)) return no(`the number ${v}`)
    if (v >= 0) head(0, v, out); else head(1, -1 - v, out)
    return
  }
  if (typeof v === 'string') { const b = utf8(v); head(3, b.length, out); for (const x of b) out.push(x); return }
  if (Array.isArray(v)) { head(4, v.length, out); v.forEach((x, i) => write(x, out, `${at}[${i}]`)); return }
  if (v instanceof Link || (typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype && isLink(v))) {
    const b = cidBytes(v instanceof Link ? v.cid : v.$link)
    if (!b) return no('a link that is not a DASL CID')
    out.push(0xd8, 42); head(2, b.length + 1, out); out.push(0); for (const x of b) out.push(x)
    return
  }
  if (typeof v === 'object' && (Object.getPrototypeOf(v) === Object.prototype || Object.getPrototypeOf(v) === null)) {
    const entries = Object.entries(v as Record<string, unknown>).map(([k, x]) => { const key: number[] = []; write(k, key, at); return { k, key, x } }).sort((a, b) => before(a.key, b.key))
    head(5, entries.length, out)
    for (const { k, key, x } of entries) { out.push(...key); write(x, out, `${at}.${k}`) }
    return
  }
  return no(v === undefined ? 'nothing' : typeof v === 'object' ? `a ${Object.getPrototypeOf(v)?.constructor?.name ?? 'thing'}` : `a ${typeof v}`)
}

/** A value written as DRISL. Refused, as a TypeError: what DRISL cannot hold, or holds only as a float. */
export function drisl(value: unknown): Uint8Array {
  const out: number[] = []
  write(value, out, '')
  return new Uint8Array(out)
}
