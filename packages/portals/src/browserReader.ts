/** The engine's reader of an account for a browser (0.2.0, item 5), over fetch. A browser cannot ask DNS what a host
 *  resolves to, as the core's reader does, so it guards by the address alone: https, no login, a host name (never an
 *  address, nor a name no public host has), no redirect followed, no credentials sent, a deadline over the whole read, and
 *  the size cap read off the stream before anything is parsed. Its limits and sentences are the core's; what it does with
 *  an answer is readerOf.ts's, as for the Node reader. It reaches nothing of Node.
 *  What a browser cannot guard: a public name whose address is a private one (a name that resolves to 127.0.0.1, or to a
 *  machine on the reader's own network) is asked all the same, where the core asks DNS first and refuses it. */
import type { AccountReader } from './sources/account.ts'
import { readerOver, TIMEOUT_MS, type Read } from './readerOf.ts'

/** The suffixes of names no public host has: the core's list. */
const PRIVATE_SUFFIXES = ['localhost', 'local', 'internal', 'home.arpa', 'lan']

/** Why `host` (a URL's hostname, brackets and all) may not be asked, or null where it may: the core's rule and words, with
 *  no Node module to tell an address. */
export function hostRefusal(host: string): string | null {
  const h = String(host).toLowerCase().replace(/\.$/, '')
  if (h === '') return 'it has no host'
  if (h.startsWith('[') || /^[0-9.]+$/.test(h) || (h.includes(':') && /^[0-9a-f:.]+$/.test(h))) return `${host} is an address, not a public name`
  if (!h.includes('.') || PRIVATE_SUFFIXES.some(s => h === s || h.endsWith(`.${s}`))) return `${host} is not a public name`
  return null
}

const publicHttps = (v: string): boolean => {
  let u: URL
  try { u = new URL(v) } catch { return false }
  return u.protocol === 'https:' && u.username === '' && u.password === '' && hostRefusal(u.hostname) === null
}

/** An answer's body, at most `maxBytes` of it read off the stream; null where it holds more. */
async function within(res: Response, maxBytes: number): Promise<Uint8Array | null> {
  if (!res.body) { const all = new Uint8Array(await res.arrayBuffer()); return all.byteLength > maxBytes ? null : all }
  const reader = res.body.getReader(), parts: Uint8Array[] = []
  let n = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    n += value.byteLength
    if (n > maxBytes) { reader.cancel().catch(() => {}); return null }
    parts.push(value)
  }
  const out = new Uint8Array(n)
  let at = 0
  for (const p of parts) { out.set(p, at); at += p.byteLength }
  return out
}

export interface BrowserReaderOptions {
  /** The fetch to ask with: the page's own, unless handed another (a test's). */
  fetch?: typeof fetch
  /** The deadline over one whole read: the core's ten seconds, unless a test hands a shorter one. */
  timeoutMs?: number
}

/** One read under every guard, answering the core's shapes and sentences. */
function readOne(o: BrowserReaderOptions) {
  const ask = o.fetch ?? ((url: string, init: RequestInit) => globalThis.fetch(url, init))
  const timeoutMs = o.timeoutMs ?? TIMEOUT_MS
  return async (url: string, opts: { maxBytes: number; signal?: AbortSignal; as: 'json' | 'bytes' }): Promise<Read> => {
    let u: URL
    try { u = new URL(url) } catch { return { problem: 'that is not an address', reason: 'refused' } }
    const label = u.hostname.toLowerCase().replace(/\.$/, '') || 'that address'
    if (u.protocol !== 'https:' || u.username !== '' || u.password !== '') return { problem: `${label} is not a public https address`, reason: 'refused' }
    const why = hostRefusal(u.hostname)
    if (why) return { problem: why, reason: 'refused' }
    if (opts.signal?.aborted) return { problem: 'it was cancelled', reason: 'cancelled' }
    const ac = new AbortController()
    let timedOut = false
    const timer = setTimeout(() => { timedOut = true; ac.abort() }, timeoutMs)
    const onOuter = () => ac.abort()
    opts.signal?.addEventListener('abort', onOuter)
    const interrupted = (): Read => (timedOut ? { problem: `${label} took longer than ${timeoutMs} ms`, reason: 'timeout' } : { problem: 'it was cancelled', reason: 'cancelled' })
    try {
      let res: Response
      try {
        res = await ask(u.href, { method: 'GET', headers: { accept: opts.as === 'bytes' ? '*/*' : 'application/json' }, redirect: 'error', credentials: 'omit', signal: ac.signal })
      } catch { return ac.signal.aborted ? interrupted() : { problem: `${label} could not be reached`, reason: 'unreachable' } }
      const letGo = () => { res.body?.cancel().catch(() => {}) }
      if ((res.status >= 300 && res.status < 400) || res.type === 'opaqueredirect') { letGo(); return { problem: `${label} answered a redirect, which is not followed`, reason: 'redirect' } }
      if (!res.ok) { letGo(); return { problem: `${label} answered ${res.status}`, reason: 'status', status: res.status } }
      const tooBig: Read = { problem: `${label} sent more than ${opts.maxBytes} bytes`, reason: 'too-big' }
      const said = Number(res.headers.get('content-length'))
      if (Number.isFinite(said) && said > opts.maxBytes) { letGo(); return tooBig }
      let bytes: Uint8Array | null
      // the body read races the abort: a stream that ignores the signal is let go at the deadline all the same (0.4.1, item 2)
      const aborted = new Promise<never>((_, reject) => { if (ac.signal.aborted) reject(new Error('aborted')); else ac.signal.addEventListener('abort', () => reject(new Error('aborted')), { once: true }) })
      aborted.catch(() => {})
      try { bytes = await Promise.race([within(res, opts.maxBytes), aborted]) } catch { letGo(); return ac.signal.aborted ? interrupted() : { problem: `${label} could not be read`, reason: 'unreadable' } }
      if (bytes === null) return tooBig
      if (opts.as === 'bytes') return { bytes, type: res.headers.get('content-type') }
      try { return { json: JSON.parse(new TextDecoder().decode(bytes)) } } catch { return { problem: `${label} did not answer JSON`, reason: 'not-json' } }
    } finally {
      clearTimeout(timer)
      opts.signal?.removeEventListener('abort', onOuter)
    }
  }
}

/** The engine's browser reader: the account source's reader, over the page's fetch. */
export function browserReader(o: BrowserReaderOptions = {}): AccountReader {
  return readerOver(readOne(o), publicHttps)
}
