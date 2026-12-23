/** An account reader over one way of reading (0.2.0, item 5): the DID to its PDS, a JSON answer, a picture's bytes, with
 *  the same limits and sentences whichever way reads. The Node entry reads through the shared core's DNS-guarded reader
 *  (reader.ts); a browser through fetch (browserReader.ts). This module reaches nothing of Node. No signature is checked:
 *  a record is trusted as its PDS serves it, as in the Hub. */
import type { AccountReader } from './sources/account.ts'

/** What a DID document may weigh, one list's answer, and the records asked for in one page: the Hub's numbers. */
export const DID_DOC_MAX_BYTES = 64 * 1024
export const LIST_MAX_BYTES = 256 * 1024
export const PAGE_LIMIT = 100
export const PLC_DIRECTORY = 'https://plc.directory'
/** The deadline over one whole read, as the core's. */
export const TIMEOUT_MS = 10_000

/** What one read answers: the core's shapes, a refusal with its reason and a sentence that names the host, never a path. */
export type Read = { json: unknown } | { text: string } | { bytes: Uint8Array; type: string | null } | { problem: string; reason: string; status?: number }
export type ReadOne = (url: string, opts: { maxBytes: number; signal?: AbortSignal; as: 'json' | 'bytes' }) => Promise<Read>

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const RESERVED = new Set(['alt', 'arpa', 'example', 'internal', 'invalid', 'local', 'localhost', 'onion'])

/** Where a DID's document is read: did:plc from the PLC directory, did:web from its host's well-known file. */
export function didDocUrl(did: string): string | null {
  if (/^did:plc:[a-z2-7]{24}$/.test(did)) return `${PLC_DIRECTORY}/${did}`
  const web = /^did:web:([a-z0-9.-]+)$/i.exec(did)
  const host = web?.[1]?.toLowerCase()
  if (!host || !/^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]([a-z0-9-]{0,61}[a-z0-9])?$/.test(host) || RESERVED.has(host.slice(host.lastIndexOf('.') + 1))) return null
  return `https://${host}/.well-known/did.json`
}

/** The account reader over `read`; `publicHttps` says whether a PDS address may be asked. */
export function readerOver(read: ReadOne, publicHttps: (address: string) => boolean): AccountReader {
  const said = (r: Read): { problem: string } => ({ problem: `Not read: ${'problem' in r ? r.problem : 'the answer could not be read'}.` })
  return {
    async resolveDid(did, guard) {
      const url = didDocUrl(did)
      if (url === null) return { problem: `Not read: "${did}" is not a did:plc or did:web identifier this can resolve.` }
      const got = await read(url, { maxBytes: DID_DOC_MAX_BYTES, ...(guard.signal ? { signal: guard.signal } : {}), as: 'json' })
      if (!('json' in got)) return 'problem' in got ? said(got) : { problem: `Not read: what was answered for ${did} is not a DID document.` }
      const doc = got.json
      if (!isObj(doc)) return { problem: `Not read: what was answered for ${did} is not a DID document.` }
      if (doc.id !== did) return { problem: `Not read: the document answered for ${did} is for another DID.` }
      const entry = (Array.isArray(doc.service) ? doc.service : []).find(s => isObj(s) && (s.id === '#atproto_pds' || s.id === `${did}#atproto_pds`) && s.type === 'AtprotoPersonalDataServer')
      if (!isObj(entry) || typeof entry.serviceEndpoint !== 'string') return { problem: `Not read: the DID document of ${did} names no PDS.` }
      const pds = entry.serviceEndpoint.trim()
      if (!publicHttps(pds)) return { problem: `Not read: the PDS of ${did} is not a public https address.` }
      // the names it is also known as, each a string, the handle among them as at://<handle> (0.4.7): read, never trusted alone
      const alsoKnownAs = (Array.isArray(doc.alsoKnownAs) ? doc.alsoKnownAs : []).filter((a): a is string => typeof a === 'string')
      return { pds: pds.replace(/\/+$/, ''), ...(alsoKnownAs.length > 0 ? { alsoKnownAs } : {}) }
    },
    async json(url, _guard, opts) {
      const got = await read(url, { ...opts, as: 'json' })
      if ('json' in got) return { json: got.json }
      if ('text' in got) return { text: got.text }
      // the answer's status where the problem is one, so a record that is not there is told from a read that failed (0.4.3)
      return { ...said(got), ...('status' in got && typeof got.status === 'number' ? { status: got.status } : {}) }
    },
    async bytes(url, _guard, opts) {
      const got = await read(url, { ...opts, as: 'bytes' })
      if ('bytes' in got) return { bytes: got.bytes, type: got.type }
      return said(got)
    },
    pageLimit: PAGE_LIMIT,
    listMaxBytes: LIST_MAX_BYTES,
  }
}
