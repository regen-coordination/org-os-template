// packages/org-os-kms/src/atproto/client.mjs — the XRPC calls the publication plane needs. No SDK.
// Every request has a deadline (a peer's host is somebody else's machine and may hang), and a paged listing stops when
// a host repeats a cursor, sends no list, or never finishes: an endless listing would fill memory before any test timeout.
import { withTimeout, timeoutOf } from '../connectors/hypercerts/timeout.mjs';

export const MAX_PAGES = 1000;
export class XrpcError extends Error {
  constructor(status, error, message) { super(`${error}: ${message}`); this.status = status; this.error = error; }
}

export function createClient({ pds, fetchImpl = globalThis.fetch, timeoutMs }) {
  if (!pds) throw new Error('atproto: pds not configured');
  const base = pds.replace(/\/$/, '');
  let accessJwt = null;

  async function call(nsid, { method = 'GET', query, body } = {}) {
    const url = new URL(`${base}/xrpc/${nsid}`);
    for (const [k, v] of Object.entries(query || {})) if (v !== undefined) url.searchParams.set(k, v);
    const headers = { 'content-type': 'application/json' };
    if (accessJwt) headers.Authorization = `Bearer ${accessJwt}`;
    const { res, text } = await withTimeout(timeoutOf(timeoutMs), async (signal) => {
      const r = await fetchImpl(url.toString(), { method, headers, body: body ? JSON.stringify(body) : undefined, signal });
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
