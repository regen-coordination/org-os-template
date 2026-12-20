// NEVER MERGE: the 0.1.1 proof's stand-in hosts, loaded with `node --import` into the installed `portals` command.
// Nothing leaves the runner: node:dns/promises' lookup, node:https' request and the global fetch are replaced in the
// process, so the published core's own connection code (lookup, address check, fetchAt, the guarded read) runs as it does
// on a group's machine up to the socket, and the answers come from here. The hosts stood in are invented or never
// contacted: plc.directory (the two invented DIDs' documents), pds.tidepool.example (an invented account with no notes and
// no profile: an empty PDS), pds.seeds.example.org (an invented seed library: a profile, notes, datasets), img.seeds.
// example.org (one invented picture) and api.github.com (one invented public repository, example-org/tidepool). ANY other
// host is refused, so a build that reaches for the network anywhere else fails. Every answer is logged to STAND_IN_LOG.
// The browser reader asks globalThis.fetch, so the same answers serve the command's read and the browser entry's.
import dnsPromises from 'node:dns/promises';
import https from 'node:https';
import { appendFileSync } from 'node:fs';
import { EventEmitter } from 'node:events';
import { syncBuiltinESMExports } from 'node:module';
import { Readable } from 'node:stream';

const DID = process.env.STAND_IN_DID ?? '';
/** The invented seed library: what its account holds, by collection (paged as a PDS pages, by cursor and limit). */
export const SEEDS = 'did:plc:seedlibraryproofinventaa';
const KB = 'org.example.seeds.kb';
const note = (id, o = {}) => ({ id, title: `Note ${id}`, public_use: 'reviewed-for-explanation', maturity: 'reviewed', last_reviewed: '2026-11-20', ...o });
const HELD = {
  'app.certified.actor.organization': [{ displayName: 'Example Seed Library' }],
  [`${KB}.resource`]: [note('a', { domain: 'soil' }), note('b', { domain: 'soil', last_reviewed: '2026-12-01' }), note('q', { domain: 'soil', title: 'Ada Quillfeather speaks' }), note('c', { domain: 'seed' })],
  'cx.vmx.matadisco': [
    { $type: 'cx.vmx.matadisco', resource: 'https://data.seeds.example.org/seeds.json', publishedAt: '2026-11-20T09:30:00Z', preview: { mimeType: 'image/png', url: 'https://img.seeds.example.org/seeds.png' } },
    { $type: 'cx.vmx.matadisco', resource: 'https://data.seeds.example.org/soil.json', publishedAt: '2026-03-15T00:00:00Z' },
  ],
};
// -57: a small real PNG (signature, a 1x1 header, one data chunk, its end), not a signature and junk: from 0.4.8 every
// picture a build copies is cleaned of its metadata by its structure, and one that is not a picture is not kept
const be32 = (n) => [n >>> 24, (n >> 16) & 255, (n >> 8) & 255, n & 255];
const chunk = (type, body) => [...be32(body.length), ...Buffer.from(type, 'latin1'), ...body, 0, 0, 0, 0];
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...chunk('IHDR', [...be32(1), ...be32(1), 8, 2, 0, 0, 0]), ...chunk('IDAT', [7, 7, 7]), ...chunk('IEND', [])]);
function seeds(path) {
  const u = new URL(path, 'https://pds.seeds.example.org'), q = u.searchParams;
  if (q.get('repo') !== SEEDS) return { status: 400, body: JSON.stringify({ error: 'InvalidRequest' }) };
  if (u.pathname.endsWith('describeRepo')) return { status: 200, body: JSON.stringify({ did: SEEDS, collections: Object.keys(HELD) }) };
  if (!u.pathname.endsWith('listRecords')) return { status: 400, body: JSON.stringify({ error: 'InvalidRequest' }) };
  const c = q.get('collection'), from = Number(q.get('cursor') ?? 0), n = Number(q.get('limit') ?? 50), rows = HELD[c] ?? [];
  const records = rows.slice(from, from + n).map((value, i) => ({ uri: `at://${SEEDS}/${c}/${from + i}`, cid: 'bafyinvented', value }));
  return { status: 200, body: JSON.stringify({ records, ...(from + n < rows.length ? { cursor: String(from + n) } : {}) }) };
}
const LOG = process.env.STAND_IN_LOG;
const say = (line) => { if (LOG) appendFileSync(LOG, `${line}\n`); };
const PUBLIC = '93.184.216.34'; // an address the core takes as public; nothing is ever sent to it

/** The stood-in answer for host + path, or null where this host is not stood in. */
function answer(host, path) {
  const json = (status, v) => ({ status, body: JSON.stringify(v) });
  if (host === 'plc.directory') {
    const pds = { [`/${DID}`]: 'https://pds.tidepool.example', [`/${SEEDS}`]: 'https://pds.seeds.example.org' }[decodeURIComponent(path)];
    return pds ? json(200, { id: decodeURIComponent(path).slice(1), service: [{ id: '#atproto_pds', type: 'AtprotoPersonalDataServer', serviceEndpoint: pds }] }) : json(404, {});
  }
  if (host === 'pds.seeds.example.org') return seeds(path);
  if (host === 'img.seeds.example.org') return path === '/seeds.png' ? { status: 200, body: PNG, type: 'image/png' } : json(404, {});
  // -43: the ask for one record by its key (com.atproto.repo.getRecord) is answered as a PDS does where there is none: 400
  // RecordNotFound (atproto lexicon com.atproto.repo.getRecord errors; packages/pds getRecord.ts throws InvalidRequestError,
  // which xrpc answers 400). Before, it was answered 200 { records: [] }, which 0.4.3 rightly refuses as not the record
  if (host === 'pds.tidepool.example' && path.includes('com.atproto.repo.getRecord')) return json(400, { error: 'RecordNotFound', message: 'Could not locate record' });
  if (host === 'pds.tidepool.example') return path.includes('describeRepo') ? json(200, { did: DID, collections: [] }) : json(200, { records: [] });
  if (host === 'api.github.com') {
    return path === '/repos/example-org/tidepool'
      ? json(200, { private: false, html_url: 'https://github.com/example-org/tidepool', full_name: 'example-org/tidepool', license: { spdx_id: 'MIT' } })
      : json(404, {});
  }
  return null;
}
const stood = (host) => answer(host, '/') !== null;

dnsPromises.lookup = async (host, options) => {
  if (!stood(host)) throw Object.assign(new Error(`stand-in: ${host} is not stood in, and nothing here reaches the network`), { code: 'ENOTFOUND' });
  say(`dns ${host}`);
  return options?.all ? [{ address: PUBLIC, family: 4 }] : { address: PUBLIC, family: 4 };
};

https.request = (options, callback) => {
  const req = new EventEmitter();
  req.setTimeout = () => req;
  req.destroy = () => req;
  req.write = () => true;
  req.end = () => {
    process.nextTick(() => {
      const a = answer(options.hostname, options.path);
      if (!a) { req.emit('error', new Error(`stand-in: ${options.hostname} is not stood in`)); return; }
      say(`https ${options.method ?? 'GET'} ${options.hostname}${options.path} ${a.status}`);
      const res = Readable.from([Buffer.from(a.body)]);
      res.statusCode = a.status;
      res.headers = { 'content-type': a.type ?? 'application/json', 'content-length': String(Buffer.byteLength(a.body)) };
      callback(res);
    });
    return req;
  };
  return req;
};

globalThis.fetch = async (url) => {
  const u = new URL(String(url));
  const a = answer(u.hostname, `${u.pathname}${u.search}`);
  if (!a) throw new TypeError(`stand-in: ${u.hostname} is not stood in, and nothing here reaches the network`);
  say(`fetch ${u.hostname}${u.pathname} ${a.status}`);
  return new Response(a.body, { status: a.status, headers: { 'content-type': a.type ?? 'application/json', 'content-length': String(Buffer.byteLength(a.body)) } });
};

syncBuiltinESMExports();
