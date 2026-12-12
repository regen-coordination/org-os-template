// packages/org-os-kms/src/atproto/resolve.mjs — a peer's PDS, read from its DID document (#16, draft 015). Since line c it
// reads through the shared AT Proto core's one reader (packages/atproto-core). A did:plc from the PLC directory, a did:web from its own
// host's /.well-known/did.json; https only, no redirect followed, a time limit and a size limit on the document. A host
// that is an address or a name no public host can have (localhost, .local, .internal, .home.arpa, .lan) is refused
// before any request, the document's host and its PDS's host alike.

import { guardedRead, networkLookup, hostRefusal as coreHostRefusal } from '../../../atproto-core/src/reader.mjs';

export const PLC_DIRECTORY = 'https://plc.directory';
/** Why `host` may not be asked, or null where it may: the shared core's one list (line c). */
export const hostRefusal = coreHostRefusal;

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

// With no `fetchImpl` the shared reader connects by itself, to the address it checked.
export function createResolver({ fetchImpl, lookup = networkLookup, plc = PLC_DIRECTORY, timeoutMs = 5000, maxBytes = 64 * 1024 } = {}) {
  // Its own words, for what the shared core's reader answers (line c, commit 5).
  const words = (r) => ({
    timeout: `its DID document did not come in time (${timeoutMs} ms)`,
    redirect: 'its DID document answered a redirect, which is not followed',
    status: `its DID document answered ${r.status}`,
    'too-big': `its DID document is too big (over ${maxBytes} bytes)`,
    'not-json': 'its DID document is not JSON',
    'not-public': `its DID document's host does not resolve to a public address; nothing was asked of it`,
    'not-found': `its DID document's host could not be found`,
  }[r.reason] ?? `its DID document could not be read (${r.problem})`);
  return {
    /** `did`'s PDS, an https origin; throws, in words that begin "atproto: ", where it cannot be read or may not be asked. */
    async resolvePds(did) {
      const where = didDocUrl(did, plc);
      if (where.refused) throw new Error(`atproto: ${did}: ${where.refused}; nothing was asked`);
      const fail = (why) => new Error(`atproto: ${did}: ${why}`);
      // The shared core's one reader: https, no redirect, every address public, the deadline and the size cap.
      const r = await guardedRead(where.url, { fetchImpl, lookup, maxBytes, timeoutMs, accept: 'application/did+json, application/json' });
      if (!('json' in r)) throw fail(words(r));
      const doc = r.json;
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
