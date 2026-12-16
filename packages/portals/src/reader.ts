/** The engine's own reader of an account for Node (P1, portals 0.1.0): what the portals command hands the account source,
 *  where the Hub hands its own (admin's v2/accountReader.ts). Both read through the shared AT Proto core's one guarded
 *  reader: a public https host that resolves only to public addresses, no redirect, a size cap before anything is parsed,
 *  ten seconds. What it does with what it reads is readerOf.ts's, the browser's reader's too (0.2.0). */
import { guardedRead, hostRefusal, type ReadFetch } from './core.ts'
import { readerOver, type Read } from './readerOf.ts'
import type { AccountReader } from './sources/account.ts'

export { DID_DOC_MAX_BYTES, LIST_MAX_BYTES, PAGE_LIMIT, PLC_DIRECTORY, didDocUrl } from './readerOf.ts'

/** How the reader connects. Left out, the core connects by itself to the addresses it checked; a test hands both in. */
export interface ReaderDeps { fetchImpl?: ReadFetch; lookup?: (host: string) => Promise<string[]> }

/** A PDS address the reader will ask: https, no login, a public host name. */
function publicHttps(v: string): boolean {
  let u: URL
  try { u = new URL(v) } catch { return false }
  return u.protocol === 'https:' && u.username === '' && u.password === '' && hostRefusal(u.hostname) === null
}

/** The engine's Node reader. Every refusal is a sentence that names the host, never a path. */
export function accountReader(deps: ReaderDeps = {}): AccountReader {
  return readerOver(async (url, opts) => await guardedRead(url, { ...(deps.fetchImpl ? { fetchImpl: deps.fetchImpl } : {}), ...(deps.lookup ? { lookup: deps.lookup } : {}), maxBytes: opts.maxBytes, signal: opts.signal, as: opts.as }) as Read, publicHttps)
}
