// packages/org-os-kms/src/atproto/resolve.mjs — a peer's PDS, read from its DID document (#16, draft 015). kms's own: it
// cannot import the Hub's server/federation/atproto/resolve.ts. A did:plc from the PLC directory, a did:web from its own
// host's /.well-known/did.json; https only, no redirect followed, a time limit and a size limit on the document. A host
// that is an address or a name no public host can have (localhost, .local, .internal, .home.arpa, .lan) is refused
// before any request, the document's host and its PDS's host alike.

export const PLC_DIRECTORY = 'https://plc.directory';
const PRIVATE_SUFFIXES = ['localhost', 'local', 'internal', 'home.arpa', 'lan'];

/** Why `host` (a URL's hostname, brackets and all) may not be asked, or null where it may. */
export function hostRefusal(host) {
  const h = String(host).toLowerCase().replace(/\.$/, '');
  if (h === '') return 'it has no host';
  if (h.startsWith('[') || /^[0-9.]+$/.test(h) || (h.includes(':') && /^[0-9a-f:.]+$/.test(h))) return `${host} is an address, not a public name`;
  if (!h.includes('.') || PRIVATE_SUFFIXES.some((s) => h === s || h.endsWith(`.${s}`))) return `${host} is not a public name`;
  return null;
}

/** The URL of `did`'s document, or a refusal (`{ refused }`). did:web's colons after the host are its path. */
export function didDocUrl(did, plc = PLC_DIRECTORY) {
  if (/^did:plc:[a-z2-7]{1,64}$/.test(did)) return { url: `${plc}/${did}` };
  const web = /^did:web:([^:]+)((?::[^:]+)*)$/.exec(did);
  if (!web) return { refused: `${did} is not a did:plc or did:web` };
  let host;
  try { host = decodeURIComponent(web[1]); } catch { return { refused: 'its host cannot be read' }; }
  const why = hostRefusal(host.startsWith('[') ? host : host.replace(/:\d+$/, ''));
  if (why) return { refused: why };
  const path = web[2] ? `${web[2].slice(1).split(':').map(encodeURIComponent).join('/')}/did.json` : '.well-known/did.json';
  return { url: `https://${host}/${path}` };
}

/** Read at most `maxBytes` of `res`'s body; more is refused. */
async function bodyOf(res, maxBytes) {
  const said = Number(res.headers.get('content-length'));
  if (Number.isFinite(said) && said > maxBytes) throw new Error(`its DID document is too big (over ${maxBytes} bytes)`);
  if (!res.body) return '';
  const reader = res.body.getReader(); const parts = []; let n = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    n += value.byteLength;
    // Cancelled, not awaited: a stream shared with another reader settles its cancel only when that one cancels too.
    if (n > maxBytes) { reader.cancel().catch(() => {}); throw new Error(`its DID document is too big (over ${maxBytes} bytes)`); }
    parts.push(Buffer.from(value));
  }
  return Buffer.concat(parts).toString('utf8');
}

export function createResolver({ fetchImpl = globalThis.fetch, plc = PLC_DIRECTORY, timeoutMs = 5000, maxBytes = 64 * 1024 } = {}) {
  return {
    /** `did`'s PDS, an https origin; throws, in words that begin "atproto: ", where it cannot be read or may not be asked. */
    async resolvePds(did) {
      const where = didDocUrl(did, plc);
      if (where.refused) throw new Error(`atproto: ${did}: ${where.refused}; nothing was asked`);
      const fail = (why) => new Error(`atproto: ${did}: ${why}`);
      // The time limit covers the answer and its body; a timer of our own, cleared when the read ends.
      const stop = new AbortController();
      const timer = setTimeout(() => stop.abort(Object.assign(new Error('timed out'), { name: 'TimeoutError' })), timeoutMs);
      const late = (e) => e?.name === 'TimeoutError' || e?.name === 'AbortError' || stop.signal.aborted;
      let text;
      try {
        let res;
        try {
          res = await fetchImpl(where.url, { redirect: 'manual', signal: stop.signal, headers: { accept: 'application/did+json, application/json' } });
        } catch (e) {
          throw fail(late(e) ? `its DID document did not come in time (${timeoutMs} ms)` : `its DID document could not be read (${e?.message ?? e})`);
        }
        if ((res.status >= 300 && res.status < 400) || res.type === 'opaqueredirect') throw fail('its DID document answered a redirect, which is not followed');
        if (!res.ok) throw fail(`its DID document answered ${res.status}`);
        try { text = await bodyOf(res, maxBytes); } catch (e) {
          throw fail(late(e) ? `its DID document did not come in time (${timeoutMs} ms)` : e.message);
        }
      } finally { clearTimeout(timer); }
      let doc;
      try { doc = JSON.parse(text); } catch { throw fail('its DID document is not JSON'); }
      if (!doc || doc.id !== did) throw fail('its DID document is of another DID');
      const svc = (Array.isArray(doc.service) ? doc.service : []).find((s) => s && (s.id === '#atproto_pds' || s.id === `${did}#atproto_pds`) && s.type === 'AtprotoPersonalDataServer');
      if (!svc || typeof svc.serviceEndpoint !== 'string') throw fail('its DID document names no PDS');
      let url;
      try { url = new URL(svc.serviceEndpoint); } catch { throw fail('its PDS is not a URL'); }
      if (url.protocol !== 'https:') throw fail(`its PDS ${svc.serviceEndpoint} is not https; nothing was asked of it`);
      const why = hostRefusal(url.hostname);
      if (why) throw fail(`its PDS ${why}; nothing was asked of it`);
      return url.origin;
    },
  };
}
