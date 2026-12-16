/** The engine's own reader of an account (P1, portals 0.1.0): what the portals command hands the account source, where
 *  the Hub hands its own (admin's v2/accountReader.ts). Both read through the shared AT Proto core's one guarded reader:
 *  a public https host that resolves only to public addresses, no redirect, a size cap before anything is parsed, ten
 *  seconds. On top of it, a DID document must name the DID it was asked for and a PDS at a public https address. No
 *  signature is checked: a record is trusted as its PDS serves it, as in the Hub. */
import type { AccountReader } from './sources/account.ts'
import { guardedRead, hostRefusal, type ReadFetch } from './core.ts'

/** What a DID document may weigh, one list's answer, and the records asked for in one page: the Hub's numbers. */
export const DID_DOC_MAX_BYTES = 64 * 1024
export const LIST_MAX_BYTES = 256 * 1024
export const PAGE_LIMIT = 100
export const PLC_DIRECTORY = 'https://plc.directory'

type Read = { json: unknown } | { text: string } | { bytes: Uint8Array; type: string | null } | { problem: string; reason: string }
/** How the reader connects. Left out, the core connects by itself to the addresses it checked; a test hands both in. */
export interface ReaderDeps { fetchImpl?: ReadFetch; lookup?: (host: string) => Promise<string[]> }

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

/** A PDS address the reader will ask: https, no login, a public host name. */
function publicHttps(v: string): boolean {
  let u: URL
  try { u = new URL(v) } catch { return false }
  return u.protocol === 'https:' && u.username === '' && u.password === '' && hostRefusal(u.hostname) === null
}

/** The engine's reader. Every refusal is a sentence that names the host, never a path. */
export function accountReader(deps: ReaderDeps = {}): AccountReader {
  const read = async (url: string, opts: { maxBytes: number; signal?: AbortSignal; as?: 'json' | 'bytes' }): Promise<Read> =>
    await guardedRead(url, { ...(deps.fetchImpl ? { fetchImpl: deps.fetchImpl } : {}), ...(deps.lookup ? { lookup: deps.lookup } : {}), maxBytes: opts.maxBytes, signal: opts.signal, as: opts.as ?? 'json' }) as Read
  const said = (r: Read): { problem: string } => ({ problem: `Not read: ${'problem' in r ? r.problem : 'the answer could not be read'}.` })
  return {
    async resolveDid(did, guard) {
      const url = didDocUrl(did)
      if (url === null) return { problem: `Not read: "${did}" is not a did:plc or did:web identifier this can resolve.` }
      const got = await read(url, { maxBytes: DID_DOC_MAX_BYTES, ...(guard.signal ? { signal: guard.signal } : {}) })
      if (!('json' in got)) return 'problem' in got ? said(got) : { problem: `Not read: what was answered for ${did} is not a DID document.` }
      const doc = got.json
      if (!isObj(doc)) return { problem: `Not read: what was answered for ${did} is not a DID document.` }
      if (doc.id !== did) return { problem: `Not read: the document answered for ${did} is for another DID.` }
      const entry = (Array.isArray(doc.service) ? doc.service : []).find(s => isObj(s) && (s.id === '#atproto_pds' || s.id === `${did}#atproto_pds`) && s.type === 'AtprotoPersonalDataServer')
      if (!isObj(entry) || typeof entry.serviceEndpoint !== 'string') return { problem: `Not read: the DID document of ${did} names no PDS.` }
      const pds = entry.serviceEndpoint.trim()
      if (!publicHttps(pds)) return { problem: `Not read: the PDS of ${did} is not a public https address.` }
      return { pds: pds.replace(/\/+$/, '') }
    },
    async json(url, _guard, opts) {
      const got = await read(url, opts)
      if ('json' in got) return { json: got.json }
      if ('text' in got) return { text: got.text }
      return said(got)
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
