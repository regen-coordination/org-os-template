// Reading another instance's public files, guarded (network N2 Task 2).
//
// `guardedJson` is the one reader every network read goes through: another instance's federation.json here, and the
// DID documents, handle answers and XRPC calls of Task 3. Its guards are the same for every caller:
//   - https, no login in the address, a real host name (no IP literal, no localhost or .local/.internal name);
//   - every address the host resolves to must be public (loopback, private, link-local, CGNAT, unique-local, v4 and v6);
//   - `redirect: 'error'`, a 10 s timeout over the whole read, the caller's signal, and a size cap checked on the
//     bytes before anything is parsed.
// It checks the HOST, never `isPublicUrl` on the whole address: an atproto read carries a query string, which
// `isPublicUrl` refuses. It differs from `guardedFetch`/`guardedText` (systems/driver.ts), which allow only the hosts a
// driver declared; an address typed by an operator or found in a peer's file has no declared host, so it is judged by
// what it resolves to instead.
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { isIP } from 'node:net'
import { join } from 'node:path'
import { isPublicUrl } from '../../lib/federation/peers.mjs'
import { readFederation } from '../../lib/federation/read.mjs'
import { stateDir } from '../state.ts'
import { networkLookup, isPublicAddress } from '../net.ts'
import { guardedRead, type Read, type ReadFetch } from '../../../atproto-core/src/reader.mjs'

export { isPublicAddress }
import { readYamlObject } from '../resources/util.ts'
import type { FetchLike } from '../systems/driver.ts'

export const TIMEOUT_MS = 10_000
/** What a federation.json may weigh: 256 KB. */
export const FEDERATION_MAX_BYTES = 256 * 1024
export const FEDERATION_SPEC = 'org-os/federation/1'

export interface GuardDeps {
  fetch: FetchLike
  /** Every address a host resolves to. Default: `networkLookup` (DNS; refuses under a test run). */
  lookup?: (host: string) => Promise<string[]>
}
export interface GuardOptions {
  maxBytes: number
  /** Keep the answer's HTTP status on a refusal that is one (0.4.3: the account reader tells a record that is not there
   *  from a read that failed). Off by default: every other caller's answer is as before. */
  keepStatus?: boolean
  /** The Accept header. Default: application/json (text mode: text/plain). */
  accept?: string
  /** `json` (default) parses the body after the size check; `text` returns it as it came. */
  as?: 'json' | 'text'
  /** The job's signal: aborting it cancels the read. */
  signal?: AbortSignal
}
export type Guarded = { json: unknown } | { text: string } | { problem: string; /** The answer's HTTP status, where the refusal is one (0.4.3). */ status?: number }

const kb = (bytes: number): number => Math.max(1, Math.round(bytes / 1024))

/** Whether an address fails the host rules every guarded call shares: https, no login in it, a real host name (no IP
 *  literal, no localhost or .local/.internal name). The publisher's write guard (atproto/publish.ts) uses it too. */
export function notPublicHttps(u: URL): boolean {
  const host = u.hostname.toLowerCase().replace(/\.$/, '')
  return u.protocol !== 'https:' || u.username !== '' || u.password !== '' || host === '' || isIP(host.replace(/^\[|\]$/g, '')) !== 0
    || !host.includes('.') || host === 'localhost' || /\.(localhost|local|internal)$/.test(host)
}

/** GET `url` under the guards above. Never throws: a refusal is `{ problem }`, a sentence a person reads. Since line c
 *  the read itself is the shared AT Proto core's one reader (packages/atproto-core); this keeps the Hub's words. */
export async function guardedJson(url: string, deps: GuardDeps, opts: GuardOptions): Promise<Guarded> {
  let u: URL
  try { u = new URL(url) } catch { return { problem: 'Not read: that is not an address.' } }
  const host = u.hostname.toLowerCase().replace(/\.$/, '')
  const label = host === '' ? 'that address' : host
  if (notPublicHttps(u)) return { problem: `Not read: ${label} is not a public https address.` }
  // it asks for JSON or text, never bytes: what it is answered is one of those, or a refusal
  const r = await guardedRead(u.href, {
    fetchImpl: deps.fetch as unknown as ReadFetch, lookup: deps.lookup ?? networkLookup, maxBytes: opts.maxBytes,
    timeoutMs: TIMEOUT_MS, signal: opts.signal, accept: opts.accept, as: opts.as ?? 'json',
  }) as Exclude<Read, { bytes: Uint8Array }>
  if ('json' in r) return { json: r.json }
  if ('text' in r) return { text: r.text }
  // the answer's status where the refusal is one, so a record that is not there is told from a read that failed (0.4.3)
  return { problem: refusal(r, label, opts.maxBytes), ...(opts.keepStatus && 'status' in r && typeof r.status === 'number' ? { status: r.status } : {}) }
}

/** GET `url` as bytes under the same guards: a picture (line e, phase B), its bytes as they came and the type its answer
 *  says. Never throws: a refusal is `{ problem }`, in the same sentences as `guardedJson`'s. */
export async function guardedBytes(url: string, deps: GuardDeps, opts: { maxBytes: number; signal?: AbortSignal; accept?: string }): Promise<{ bytes: Uint8Array; type: string | null } | { problem: string }> {
  let u: URL
  try { u = new URL(url) } catch { return { problem: 'Not read: that is not an address.' } }
  const host = u.hostname.toLowerCase().replace(/\.$/, '')
  const label = host === '' ? 'that address' : host
  if (notPublicHttps(u)) return { problem: `Not read: ${label} is not a public https address.` }
  const r = await guardedRead(u.href, {
    fetchImpl: deps.fetch as unknown as ReadFetch, lookup: deps.lookup ?? networkLookup, maxBytes: opts.maxBytes,
    timeoutMs: TIMEOUT_MS, signal: opts.signal, accept: opts.accept, as: 'bytes',
  })
  if ('bytes' in r) return { bytes: r.bytes, type: r.type }
  if ('json' in r || 'text' in r) return { problem: `Not read: ${label} could not be read.` }
  return { problem: refusal(r, label, opts.maxBytes) }
}

/** A refusal of the core's reader in the Hub's sentence. */
function refusal(r: Extract<Read, { reason: string }>, label: string, maxBytes: number): string {
  const said: Record<string, string> = {
    refused: `${label} is not a public https address.`,
    'not-found': `${label} could not be found.`,
    'not-public': `${label} does not resolve to a public address.`,
    timeout: `${label} took longer than ${TIMEOUT_MS / 1000} seconds.`,
    unreachable: `${label} could not be reached.`,
    // The Hub's own fetch hands a redirect back as an answer (said by its status); node's throws (said as unreachable).
    redirect: r.status ? `${label} answered ${r.status}.` : `${label} could not be reached.`,
    status: `${label} answered ${r.status}.`,
    'too-big': `${label} sent more than ${kb(maxBytes)} KB.`,
    unreadable: `${label} could not be read.`,
    'not-json': `${label} did not answer JSON.`,
  }
  return r.reason === 'cancelled' ? 'Not read: it was cancelled.' : `Not read: ${said[r.reason] ?? `${label} could not be read.`}`
}

/** The address a federation.json is read from, or null. `https://host` and a `/.well-known/federation.json` url map to
 *  the host's well-known file; `https://github.com/<o>/<r>` to the raw file at HEAD. */
export function wellKnownUrlOf(address: string): string | null {
  if (typeof address !== 'string') return null
  const t = address.trim()
  if (!isPublicUrl(t)) return null
  const u = new URL(t)
  const path = u.pathname.replace(/\/+$/, '')
  if (u.hostname.toLowerCase() === 'github.com') {
    const m = /^\/([^/]+)\/([^/]+)$/.exec(path)
    if (!m) return null
    return `https://raw.githubusercontent.com/${m[1]}/${m[2].replace(/\.git$/i, '')}/HEAD/.well-known/federation.json`
  }
  if (path === '') return `https://${u.host}/.well-known/federation.json`
  if (path === '/.well-known/federation.json') return `https://${u.host}${path}`
  return null
}

/** Another instance's federation.json: read under the guards, and it must carry `spec: 'org-os/federation/1'`. */
export async function fetchFederationJson(address: string, deps: GuardDeps, signal?: AbortSignal): Promise<{ doc: Record<string, unknown> } | { problem: string }> {
  const url = wellKnownUrlOf(address)
  if (url === null) return { problem: `Not read: "${address}" is not a public https address.` }
  const got = await guardedJson(url, deps, { maxBytes: FEDERATION_MAX_BYTES, signal })
  if ('problem' in got) return got
  const doc = 'json' in got ? got.json : null
  if (typeof doc !== 'object' || doc === null || Array.isArray(doc) || (doc as Record<string, unknown>).spec !== FEDERATION_SPEC) {
    return { problem: `Not read: ${new URL(url).hostname} does not publish ${FEDERATION_SPEC}.` }
  }
  return { doc: doc as Record<string, unknown> }
}

export interface Cached { fetched_at: string; doc: Record<string, unknown> }

/** What was last read from other instances, outside the repository (under `stateDir`), keyed by the sha256 of the
 *  well-known url (`wellKnownUrlOf(address)`), never of the address as typed. */
export function remoteCache(repo: string) {
  const dir = join(stateDir(repo), 'federation', 'remote')
  const file = (url: string) => join(dir, `${createHash('sha256').update(url).digest('hex')}.json`)
  return {
    get(url: string): Cached | null {
      try {
        const v = JSON.parse(readFileSync(file(url), 'utf8')) as Partial<Cached>
        return typeof v.fetched_at === 'string' && typeof v.doc === 'object' && v.doc !== null ? { fetched_at: v.fetched_at, doc: v.doc } : null
      } catch { return null }
    },
    put(url: string, doc: Record<string, unknown>, now: Date = new Date()): void {
      mkdirSync(dir, { recursive: true })
      const tmp = `${file(url)}.${process.pid}.tmp`
      writeFileSync(tmp, JSON.stringify({ url, fetched_at: now.toISOString(), doc }))
      renameSync(tmp, file(url))
    },
  }
}

/** What one part of a check did: its lines for the job's output, how many reads it tried and how many succeeded. */
export interface CheckPart { lines: string[]; attempted: number; read: number }

/** Every peer that has a url and no folder here: its federation.json read and cached. A peer that is private, or whose
 *  url is not a public https address, is counted and never named. */
export async function readPeerFiles(repo: string, deps: GuardDeps, signal: AbortSignal, now: Date = new Date()): Promise<CheckPart> {
  const cache = remoteCache(repo)
  const peers = readFederation(readYamlObject(join(repo, 'federation.yaml'))).peers.filter(p => p.url !== null && p.ref === null)
  const open = peers.filter(p => !p.private && wellKnownUrlOf(p.url as string) !== null)
  const hidden = peers.length - open.length
  const lines: string[] = []
  let read = 0
  for (const p of open) {
    const url = wellKnownUrlOf(p.url as string) as string
    const got = await fetchFederationJson(p.url as string, deps, signal)
    if ('problem' in got) { lines.push(`${p.name}: ${got.problem}`); continue }
    cache.put(url, got.doc, now)
    read += 1
    lines.push(`${p.name}: read.`)
  }
  if (hidden > 0) lines.push(`The federation.json of ${hidden} private ${hidden === 1 ? 'peer was' : 'peers was'} not read (private, or without a public https url).`)
  return { lines, attempted: open.length, read }
}

/** `federation.check-links`, its federation.json part: with `address`, look that one hub up (and fail with the sentence
 *  when it is refused); without, every peer that has a url and no folder here (`readPeerFiles`). Writes only the cache.
 *  The operation itself runs `checkLinksAndRecords` (atproto/read.ts), which adds the atproto reads. */
export async function checkLinks(repo: string, params: Record<string, unknown>, deps: GuardDeps, signal: AbortSignal, now: Date = new Date()): Promise<string> {
  const address = typeof params.address === 'string' && params.address.trim() !== '' ? params.address.trim() : null
  if (address !== null) {
    const got = await fetchFederationJson(address, deps, signal)
    if ('problem' in got) throw new Error(got.problem)
    remoteCache(repo).put(wellKnownUrlOf(address) as string, got.doc, now)
    return `Read ${typeof got.doc.name === 'string' ? got.doc.name : address}.\n`
  }
  const part = await readPeerFiles(repo, deps, signal, now)
  if (part.lines.length === 0) return 'No peer has only a url: nothing to look up.\n'
  if (part.attempted > 0 && part.read === 0) throw new Error(part.lines.join('\n'))
  return `${part.lines.join('\n')}\n`
}
