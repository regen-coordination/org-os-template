// packages/org-os-kms/src/atproto/connector.mjs — pull peers' repos. Cursor {did: {rev, seen}}: skip unchanged peers; full list + seen-diff for retractions.
// #16 (draft 015): each peer is read from the host its DID document names, resolved once per peer per pull (resolve.mjs);
// a declaration that says `resolve: false` reads every peer from its own `pds`, as before. One peer's failure is its own.
import * as fw from '../framework.mjs';
import { createClient as defaultCreateClient } from './client.mjs';
import { createResolver } from './resolve.mjs';

const originDid = (uri) => uri.split('/')[2];

/** A peer's record in the files' own names, whichever edition of the types it is (record-map.mjs): `{ object, unverified }`.
 *  Null for one that says both; undefined for one that is no record of a type this library knows. */
function readOf(value, config) {
  const schema = value && typeof value === 'object' ? fw.typeForNsid(value.$type, config.nsid_authority) : null;
  if (!schema) return undefined;
  return fw.readRecord(value, schema, { fields: Object.keys(fw.schemaFields(schema)) });
}

/** The hash of every record listed, and of the origin a copy of the second edition names with its own. Nothing a host gives that is no hash. */
function hashesOf(listed) {
  const out = {};
  for (const { value } of listed) if (typeof value?.source?.uri === 'string' && value.source.uri.startsWith('at://') && fw.isCid(value.source.cid)) out[value.source.uri] = value.source.cid;
  for (const { uri, cid } of listed) if (fw.isCid(cid)) out[uri] = cid;
  return out;
}

export function createAtprotoConnector({ createClient = defaultCreateClient, resolver = createResolver() } = {}) {
  return {
    name: 'atproto', protocol: 'AT Protocol (XRPC listRecords)', capabilities: { ingest: true, subscribe: false, publish: false },
    describe(config) { return { title: 'AT Proto peers', type: 'knowledge-garden', steward: 'federation', return_path: (config.peers || []).join(',') || 'none', endpoint: config.resolve === false ? config.pds : 'each peer\'s own host, from its DID document' }; },
    async pull(config, { cursor }) {
      const next = { ...(cursor || {}) };
      const peers = config.peers || [];
      if (!peers.length) return { records: [], cursor: next, retracted: [], errors: [] };
      const fixed = config.resolve === false;
      if (fixed && !config.pds) return { records: [], cursor: next, retracted: [], errors: peers.map((did) => ({ did, error: 'atproto: resolve is false and no pds is named' })) };
      const clients = new Map(); // host -> client, one per host
      const clientFor = (pds) => { if (!clients.has(pds)) clients.set(pds, createClient({ pds, guarded: true })); return clients.get(pds); }; // a peer's host: read through the shared core
      const records = []; const retracted = []; const errors = [];
      for (const did of [...new Set(peers)]) {
        try {
          const client = clientFor(fixed ? config.pds : await resolver.resolvePds(did));
          const { rev } = await client.getLatestCommit({ did });
          const prev = next[did] || { rev: null, seen: [] };
          // An edition-2 library refers to a record by its address and its hash, so it keeps both. A peer read before that is read again once.
          const keepsHashes = config.edition === 2;
          if (prev.rev === rev && (!keepsHashes || prev.hashes)) continue;
          // A host answers for the account asked and the collection asked, nothing else: a record it lists under another
          // account, another collection or no address at all is not taken, and the peer's report counts them (no address
          // of a host's making is repeated).
          const listed = []; let foreign = 0;
          for (const schema of fw.allTypes()) {
            const collection = fw.nsidFor(schema, config.nsid_authority);
            const prefix = `at://${did}/${collection}/`;
            for (const r of await client.listAllRecords({ repo: did, collection })) {
              if (r && typeof r.uri === 'string' && r.uri.startsWith(prefix) && r.uri.length > prefix.length) listed.push(r); else foreign++;
            }
          }
          if (foreign) errors.push({ did, error: `atproto: ${foreign} record${foreign === 1 ? '' : 's'} its host listed under another account, another collection or no address ${foreign === 1 ? 'was' : 'were'} not taken` });
          // Neither is a record that says both editions of the types: nobody can read it. It is still there, so its copy is not taken back.
          const both = listed.filter((r) => readOf(r.value, config) === null).length;
          if (both) errors.push({ did, error: `atproto: ${both} record${both === 1 ? '' : 's'} could not be read: ${both === 1 ? 'it says' : 'they say'} both editions of the types` });
          const seen = listed.map((r) => r.uri);
          for (const u of prev.seen) if (!seen.includes(u)) retracted.push(u);
          records.push(...listed); next[did] = { rev, seen, ...(keepsHashes ? { hashes: hashesOf(listed) } : {}) };
        } catch (e) { errors.push({ did, error: e.message }); }
      }
      return { records, cursor: next, retracted, errors };
    },
    map(record, config) {
      if (!record.value || typeof record.value !== 'object') return [];
      const { uri, value } = record;
      const schema = fw.typeForNsid(value.$type, config.nsid_authority);
      const read = readOf(value, config);
      if (!schema || !read) return [];
      const { id: _theirs, ...rest } = read.object;
      const claimedSourceUri = typeof rest.sourceUri === 'string' ? rest.sourceUri : null;
      const sourceUri = claimedSourceUri || uri;
      if (originDid(sourceUri) === config.self) return [];
      if (claimedSourceUri) {
        const claimedOriginDid = originDid(claimedSourceUri);
        if (claimedOriginDid !== originDid(uri) && (config.peers || []).includes(claimedOriginDid)) return [];
      }
      // Cut as a record going out is: only what the schema declares, less the private fields (the floor, line c).
      // The steward its publisher let out is kept as that publisher's word (F8 is the publisher's floor); the show rule judges it
      // again against a people list (S4).
      // `unverified`: the origin it names came with no hash, so nothing shows the origin holds these words.
      return [{ schema, ...(claimedSourceUri && read.unverified.includes('sourceUri') ? { unverified: true } : {}), object: { ...fw.publicView(rest, { schema, stewards: { named: [rest.steward] } }), sourceUri, viaUri: uri } }];
    },
  };
}
export const atprotoConnector = createAtprotoConnector();
