// packages/atproto-core/src/reader.mjs — the shared AT Proto core's one guarded reader (line c, commit 5; brief §4b).
// Made from the two that were: kms's (src/atproto/resolve.mjs, client.mjs) and the Hub's (server/federation/remote.ts).
// It keeps the stronger guard of each: https only, no login in the address, no redirect followed (redirect: 'error', and a
// 3xx refused should a fetch hand one back); a host by address or by
// a name no public host has is refused before anything is asked (kms's list); every address the host's name resolves to
// must be public (the Hub's), and the connection goes to the addresses checked, never to a second answer of the name
// (DNS rebinding); a deadline over the whole read and the caller's signal; a size cap on the bytes before any
// parsing. It never throws for a host's fault: it answers { json } | { text } | { problem, reason }, and each caller says
// the reason in its own words. It throws only where a test reached for the network ("no network in tests").
import { isIP } from 'node:net';
import { lookup as dnsLookup } from 'node:dns/promises';
import { request as httpsRequest } from 'node:https';
import { Readable } from 'node:stream';

const PRIVATE_SUFFIXES = ['localhost', 'local', 'internal', 'home.arpa', 'lan'];
export const TIMEOUT_MS = 10_000;

/** Why `host` (a URL's hostname, brackets and all) may not be asked, or null where it may. */
export function hostRefusal(host) {
  const h = String(host).toLowerCase().replace(/\.$/, '');
  if (h === '') return 'it has no host';
  if (h.startsWith('[') || isIP(h) !== 0 || /^[0-9.]+$/.test(h) || (h.includes(':') && /^[0-9a-f:.]+$/.test(h))) return `${host} is an address, not a public name`;
  if (!h.includes('.') || PRIVATE_SUFFIXES.some((s) => h === s || h.endsWith(`.${s}`))) return `${host} is not a public name`;
  return null;
}

/** Whether an IP address (v4 or v6) is one a stranger could reach: not loopback, private, link-local, CGNAT, unique-local,
 *  multicast or unspecified; a v4 address carried in v6 (mapped, compatible, NAT64, 6to4) is judged as that v4 address. */
export function isPublicAddress(address) {
  const kind = isIP(address);
  if (kind === 4) {
    const [a, b, c] = address.split('.').map(Number);
    if (a === 0 || a === 10 || a === 127 || a >= 224) return false;
    if (a === 100 && b >= 64 && b <= 127) return false;
    if (a === 169 && b === 254) return false;
    if (a === 172 && b >= 16 && b <= 31) return false;
    if (a === 192 && b === 168) return false;
    if (a === 192 && b === 0 && (c === 0 || c === 2)) return false;
    if (a === 198 && (b === 18 || b === 19)) return false;
    return true;
  }
  if (kind === 6) {
    const g = expandV6(address);
    if (g === null) return false;
    const v4 = (hi, lo) => `${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`;
    if (g.slice(0, 5).every((x) => x === 0) && (g[5] === 0xffff || g[5] === 0)) {
      if (g.slice(0, 6).every((x) => x === 0) && g[6] === 0 && g[7] <= 1) return false;
      return isPublicAddress(v4(g[6], g[7]));
    }
    if (g[0] === 0x64 && g[1] === 0xff9b && (g[2] === 1 || g.slice(2, 6).every((x) => x === 0))) return isPublicAddress(v4(g[6], g[7]));
    if (g[0] === 0x2002) return isPublicAddress(v4(g[1], g[2]));
    if ((g[0] & 0xfe00) === 0xfc00) return false;
    if ((g[0] & 0xffc0) === 0xfe80) return false;
    if ((g[0] & 0xffc0) === 0xfec0) return false;
    if ((g[0] & 0xff00) === 0xff00) return false;
    return true;
  }
  return false;
}

function expandV6(address) {
  let a = address.split('%')[0].toLowerCase();
  const tail = /(\d+\.\d+\.\d+\.\d+)$/.exec(a);
  if (tail) {
    const p = tail[1].split('.').map(Number);
    if (p.length !== 4 || p.some((n) => !(n >= 0 && n <= 255))) return null;
    a = `${a.slice(0, -tail[1].length)}${((p[0] << 8) | p[1]).toString(16)}:${((p[2] << 8) | p[3]).toString(16)}`;
  }
  const halves = a.split('::');
  if (halves.length > 2) return null;
  const head = halves[0] === '' ? [] : halves[0].split(':');
  const rest = halves.length === 2 ? (halves[1] === '' ? [] : halves[1].split(':')) : [];
  const fill = halves.length === 2 ? 8 - head.length - rest.length : 0;
  if (fill < 0 || (halves.length === 1 && head.length !== 8)) return null;
  const out = [...head, ...Array(fill).fill('0'), ...rest].map((x) => (/^[0-9a-f]{1,4}$/.test(x) ? parseInt(x, 16) : NaN));
  return out.length === 8 && out.every((n) => Number.isFinite(n)) ? out : null;
}

/** Every address `host` resolves to. Under a test run (node's or vitest's) it refuses: a test gives a fake lookup. */
export async function networkLookup(host) {
  if (process.env.NODE_TEST_CONTEXT || process.env.VITEST) throw new Error(`no network in tests: DNS for ${host} (inject a fake lookup)`);
  return (await dnsLookup(host, { all: true })).map((a) => a.address);
}

/**
 * A fetch that connects to `addresses` and to nothing else: the name in the URL is never resolved again, and is still the
 * one the certificate is checked against. https only (`request` is node:https's; a test gives another), no redirect
 * followed (a 3xx comes back as it is), one connection for one read. The caller has checked the addresses.
 */
export function fetchAt(addresses, { request = httpsRequest } = {}) {
  const checked = addresses.map((address) => ({ address, family: isIP(address) }));
  const lookup = (_host, options, cb) => (options?.all ? cb(null, checked) : cb(null, checked[0].address, checked[0].family));
  return (url, { method = 'GET', headers = {}, signal } = {}) => new Promise((resolve, reject) => {
    const u = new URL(url);
    const options = {
      hostname: u.hostname, port: u.port || 443, path: `${u.pathname}${u.search}`, method, lookup, agent: false,
      // Nothing here unpacks an answer, so it asks for a plain one; and some hosts answer 403 to a request that names no client.
      headers: { 'user-agent': 'org-os', 'accept-encoding': 'identity', ...headers },
      ...(signal ? { signal } : {}),
    };
    const req = request(options, (res) => {
      res.on('error', () => {}); // said by whoever reads the body
      const status = res.statusCode ?? 0;
      const body = Readable.toWeb(res);
      resolve({
        ok: status >= 200 && status < 300, status, type: 'basic', body,
        headers: { get: (name) => { const v = res.headers[name.toLowerCase()]; return Array.isArray(v) ? v.join(', ') : v ?? null; } },
        text: () => new Response(body).text(),
      });
    });
    req.on('error', reject);
    req.end();
  });
}

const tested = (err) => /no network in tests/.test(String(err?.message ?? err));
// What node's fetch throws when redirect: 'error' meets a redirect: a TypeError whose cause says so.
const redirected = (err) => /redirect/i.test(String(err?.cause?.message ?? '')) || /redirect/i.test(String(err?.message ?? ''));

/** Read at most `maxBytes` of an answer's body, as it came; null where it holds more. */
async function bytesWithin(res, maxBytes, run) {
  if (res.body && typeof res.body.getReader === 'function') {
    const reader = res.body.getReader(); const parts = []; let n = 0;
    for (;;) {
      const { done, value } = await run(reader.read());
      if (done) break;
      n += value.byteLength;
      if (n > maxBytes) { reader.cancel().catch(() => {}); return null; }
      parts.push(Buffer.from(value));
    }
    return new Uint8Array(Buffer.concat(parts));
  }
  if (typeof res.arrayBuffer !== 'function') throw new Error('no body to read');
  const all = new Uint8Array(await run(res.arrayBuffer()));
  return all.byteLength > maxBytes ? null : all;
}

/** Read at most `maxBytes` of an answer's body; null where it holds more. */
async function bodyWithin(res, maxBytes, run) {
  if (res.body && typeof res.body.getReader === 'function') {
    const reader = res.body.getReader(); const parts = []; let n = 0;
    for (;;) {
      const { done, value } = await run(reader.read());
      if (done) break;
      n += value.byteLength;
      if (n > maxBytes) { reader.cancel().catch(() => {}); return null; }
      parts.push(Buffer.from(value));
    }
    return Buffer.concat(parts).toString('utf8');
  }
  const text = typeof res.text === 'function' ? await run(res.text()) : '';
  return Buffer.byteLength(text, 'utf8') > maxBytes ? null : text;
}

/**
 * Read `url` under every guard. `maxBytes` is required (a caller states its cap). `as`: 'json' (default), 'text', or
 * 'bytes' (the body as it came, never decoded, with the type its answer says: a picture; line e, phase B).
 * Answers { json } | { text } | { bytes, type } | { problem, reason[, status] }; reason is one of refused, cancelled, not-found, not-public,
 * timeout, unreachable, redirect, status, too-big, unreadable, not-json. The problem names the host, never the path.
 * With no `fetchImpl` the reader connects by itself, to the addresses it checked (`fetchAt`). A caller that gives one
 * answers for where it connects: the Hub's checks the address again as it connects (packages/admin/server/net.ts).
 */
export async function guardedRead(url, { fetchImpl, request, lookup = networkLookup, maxBytes, timeoutMs = TIMEOUT_MS, signal, accept, as = 'json' } = {}) {
  if (!Number.isFinite(maxBytes) || maxBytes <= 0) throw new Error('guardedRead: maxBytes is required');
  let u;
  try { u = new URL(url); } catch { return { problem: 'that is not an address', reason: 'refused' }; }
  const host = u.hostname.toLowerCase().replace(/\.$/, '');
  const label = host || 'that address';
  if (u.protocol !== 'https:' || u.username !== '' || u.password !== '') return { problem: `${label} is not a public https address`, reason: 'refused' };
  const why = hostRefusal(u.hostname);
  if (why) return { problem: why, reason: 'refused' };
  if (signal?.aborted) return { problem: 'it was cancelled', reason: 'cancelled' };

  const ac = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; ac.abort(); }, timeoutMs);
  const onOuter = () => ac.abort();
  signal?.addEventListener('abort', onOuter);
  const stopped = new Promise((_, reject) => { const stop = () => reject(new Error('stopped')); if (ac.signal.aborted) stop(); else ac.signal.addEventListener('abort', stop); });
  stopped.catch(() => {});
  const run = (p) => Promise.race([p, stopped]);
  const interrupted = () => (timedOut ? { problem: `${label} took longer than ${timeoutMs} ms`, reason: 'timeout' } : { problem: 'it was cancelled', reason: 'cancelled' });
  try {
    let addresses;
    try { addresses = await run(lookup(host)); } catch (err) {
      if (tested(err)) throw err;
      if (ac.signal.aborted) return interrupted();
      return { problem: `${label} could not be found`, reason: 'not-found' };
    }
    if (!Array.isArray(addresses) || addresses.length === 0) return { problem: `${label} could not be found`, reason: 'not-found' };
    if (!addresses.every(isPublicAddress)) return { problem: `${label} does not resolve to a public address`, reason: 'not-public' };

    let res;
    const ask = fetchImpl ?? fetchAt(addresses, request ? { request } : {});
    const headers = { accept: accept ?? (as === 'bytes' ? '*/*' : as === 'text' ? 'text/plain, */*' : 'application/json') };
    try { res = await run(ask(u.href, { method: 'GET', headers, redirect: 'error', signal: ac.signal })); } catch (err) {
      if (tested(err)) throw err;
      if (ac.signal.aborted) return interrupted();
      if (redirected(err)) return { problem: `${label} answered a redirect, which is not followed`, reason: 'redirect' };
      return { problem: `${label} could not be reached`, reason: 'unreachable' };
    }
    // An answer whose body is not read is let go, or its connection stays open.
    const letGo = () => { if (typeof res.body?.cancel === 'function') Promise.resolve(res.body.cancel()).catch(() => {}); };
    if ((res.status >= 300 && res.status < 400) || res.type === 'opaqueredirect') { letGo(); return { problem: `${label} answered a redirect, which is not followed`, reason: 'redirect', status: res.status }; }
    if (!res.ok) { letGo(); return { problem: `${label} answered ${res.status}`, reason: 'status', status: res.status }; }
    const said = Number(res.headers?.get?.('content-length'));
    const tooBig = { problem: `${label} sent more than ${maxBytes} bytes`, reason: 'too-big' };
    if (Number.isFinite(said) && said > maxBytes) { letGo(); return tooBig; }
    if (as === 'bytes') {
      let bytes;
      try { bytes = await bytesWithin(res, maxBytes, run); } catch { return ac.signal.aborted ? interrupted() : { problem: `${label} could not be read`, reason: 'unreadable' }; }
      return bytes === null ? tooBig : { bytes, type: res.headers?.get?.('content-type') ?? null };
    }
    let text;
    try { text = await bodyWithin(res, maxBytes, run); } catch { return ac.signal.aborted ? interrupted() : { problem: `${label} could not be read`, reason: 'unreadable' }; }
    if (text === null) return tooBig;
    if (as === 'text') return { text };
    try { return { json: JSON.parse(text) }; } catch { return { problem: `${label} did not answer JSON`, reason: 'not-json' }; }
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onOuter);
  }
}
