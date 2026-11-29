// packages/admin/lib/zip.mjs
//
// A zip of files held in memory: names as given (UTF-8, forward slashes), deflated, in the order given, with no extra fields and
// one fixed date, so the same files always make the same zip. Enough for a folder of public files; nothing here reads a disk.
import { crc32, deflateRawSync } from 'node:zlib'

const DOS_DATE = (46 << 9) | (1 << 5) | 1 // 1 Jan 2026
const UTF8 = 0x0800

/** @param {{ name: string, data: Uint8Array }[]} files @returns {Buffer} */
export function zip(files) {
  if (files.length > 0xffff) throw new Error('Too many files for one zip.')
  /** @type {Buffer[]} */ const parts = []
  /** @type {Buffer[]} */ const central = []
  let at = 0
  for (const { name, data } of files) {
    const bytes = Buffer.from(name, 'utf8')
    const raw = Buffer.from(data)
    const small = deflateRawSync(raw)
    const method = small.length < raw.length ? 8 : 0
    const body = method === 8 ? small : raw
    const shared = Buffer.alloc(26)
    shared.writeUInt16LE(20, 0); shared.writeUInt16LE(UTF8, 2); shared.writeUInt16LE(method, 4); shared.writeUInt16LE(0, 6); shared.writeUInt16LE(DOS_DATE, 8)
    shared.writeUInt32LE(crc32(raw) >>> 0, 10); shared.writeUInt32LE(body.length, 14); shared.writeUInt32LE(raw.length, 18)
    shared.writeUInt16LE(bytes.length, 22); shared.writeUInt16LE(0, 24)
    const local = Buffer.concat([Buffer.from('504b0304', 'hex'), shared, bytes, body])
    const entry = Buffer.alloc(14)
    entry.writeUInt32LE(0o100644 * 0x10000, 6); entry.writeUInt32LE(at, 10)
    // version made by (3: unix), then what the local header says, then comment, disk, attributes and where it is.
    central.push(Buffer.concat([Buffer.from('504b0102', 'hex'), Buffer.from([20, 3]), shared, entry, bytes]))
    parts.push(local); at += local.length
  }
  const dir = Buffer.concat(central)
  if (at + dir.length > 0xffffffff) throw new Error('Too large for one zip.')
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(dir.length, 12); end.writeUInt32LE(at, 16)
  return Buffer.concat([...parts, dir, end])
}
