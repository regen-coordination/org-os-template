// packages/org-os-kms/src/atproto/client.mjs — the XRPC calls the publication plane needs. No SDK.
// Every request has a deadline (a peer's host is somebody else's machine and may hang), and a paged listing stops when
// a host repeats a cursor, sends no list, or never finishes: an endless listing would fill memory before any test timeout.
import { withTimeout, timeoutOf } from '../connectors/hypercerts/timeout.mjs';
import { guardedRead, networkLookup } from '../../../atproto-core/src/reader.mjs';

// The most one answer from a peer's host may hold: the Hub's ceiling on any one answer, kept by the shared core (line c).
export const PEER_ANSWER_MAX_BYTES = 4 * 1024 * 1024;

export const MAX_PAGES = 1000;
export class XrpcError extends Error {
  constructor(status, error, message) { super(`${error}: ${message}`); this.status = status; this.error = error; }
}

/** `guarded`: a peer's host (somebody else's machine). Its reads go through the shared core's one reader: https, no redirect,
 *  every address public, a deadline, a size cap; with no `fetchImpl` it connects to the address the reader checked. A
 *  library's own PDS (writes, login) is called as before, with node's fetch. */
export function createClient({ pds, fetchImpl, timeoutMs, guarded = false, lookup = networkLookup }) {
  if (!pds) throw new Error('atproto: pds not configured');
  const send = fetchImpl ?? globalThis.fetch;
  const base = pds.replace(/\/$/, '');
  let accessJwt = null;

  async function call(nsid, { method = 'GET', query, body } = {}) {
    const url = new URL(`${base}/xrpc/${nsid}`);
    for (const [k, v] of Object.entries(query || {})) if (v !== undefined) url.searchParams.set(k, v);
    if (guarded && method === 'GET') {
      const r = await guardedRead(url.toString(), { fetchImpl, lookup, maxBytes: PEER_ANSWER_MAX_BYTES, ...(timeoutMs ? { timeoutMs } : {}) });
      if ('json' in r) return r.json;
      if (r.reason === 'status') throw new XrpcError(r.status, 'Unknown', r.problem);
      throw new Error(`atproto: ${nsid}: ${r.problem}`);
    }
    if (guarded) throw new Error(`atproto: ${nsid}: a peer's host is only read, never written to`);
    const headers = { 'content-type': 'application/json' };
    if (accessJwt) headers.Authorization = `Bearer ${accessJwt}`;
    const { res, text } = await withTimeout(timeoutOf(timeoutMs), async (signal) => {
      const r = await send(url.toString(), { method, headers, body: body ? JSON.stringify(body) : undefined, signal });
      return { res: r, text: await r.text() };
    });
    const json = text ? JSON.parse(text) : {};
    if (!res.ok) throw new XrpcError(res.status, json.error || 'Unknown', json.message || text);
    return json;
  }

  return {
    async login({ identifier, password }) { const s = await call('com.atproto.server.createSession', { method: 'POST', body: { identifier, password } }); accessJwt = s.accessJwt; return { did: s.did }; },
    putRecord({ repo, collection, rkey, record, swapRecord }) {
      return call('com.atproto.repo.putRecord', { method: 'POST', body: { repo, collection, rkey, record, validate: false, ...(swapRecord ? { swapRecord } : {}) } });
    },
    async deleteRecord({ repo, collection, rkey }) { await call('com.atproto.repo.deleteRecord', { method: 'POST', body: { repo, collection, rkey } }); },
    listRecords({ repo, collection, cursor, limit = 100 }) { return call('com.atproto.repo.listRecords', { query: { repo, collection, cursor, limit } }); },
    async listAllRecords({ repo, collection }) {
      const out = []; let cursor; const seen = new Set();
      for (let n = 0; n < MAX_PAGES; n++) {
        const page = await this.listRecords({ repo, collection, cursor });
        if (!page || !Array.isArray(page.records)) throw new Error(`atproto: listRecords of ${collection} sent no list of records`);
        out.push(...page.records);
        if (!page.cursor) return out;
        if (seen.has(page.cursor)) throw new Error(`atproto: listRecords of ${collection} repeated a cursor; stopping`);
        seen.add(page.cursor); cursor = page.cursor;
      }
      throw new Error(`atproto: listRecords of ${collection} did not finish in ${MAX_PAGES} pages; stopping`);
    },
    getLatestCommit({ did }) { return call('com.atproto.sync.getLatestCommit', { query: { did } }); },
  };
}
