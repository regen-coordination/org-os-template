// NEVER MERGE: the 0.1.1 proof's stand-in hosts, loaded with `node --import` into the installed `portals` command.
// Nothing leaves the runner: node:dns/promises' lookup, node:https' request and the global fetch are replaced in the
// process, so the published core's own connection code (lookup, address check, fetchAt, the guarded read) runs as it does
// on a group's machine up to the socket, and the answers come from here. Three hosts are stood in, all invented or never
// contacted: plc.directory (the invented DID's document), pds.tidepool.example (an invented account with no notes and no
// profile: an empty PDS) and api.github.com (one invented public repository, example-org/tidepool). ANY other host is
// refused, so a build that reaches for the network anywhere else fails. Every answer is logged to STAND_IN_LOG.
import dnsPromises from 'node:dns/promises';
import https from 'node:https';
import { appendFileSync } from 'node:fs';
import { EventEmitter } from 'node:events';
import { syncBuiltinESMExports } from 'node:module';
import { Readable } from 'node:stream';

const DID = process.env.STAND_IN_DID ?? '';
const LOG = process.env.STAND_IN_LOG;
const say = (line) => { if (LOG) appendFileSync(LOG, `${line}\n`); };
const PUBLIC = '93.184.216.34'; // an address the core takes as public; nothing is ever sent to it

/** The stood-in answer for host + path, or null where this host is not stood in. */
function answer(host, path) {
  const json = (status, v) => ({ status, body: JSON.stringify(v) });
  if (host === 'plc.directory') {
    return path === `/${DID}` ? json(200, { id: DID, service: [{ id: '#atproto_pds', type: 'AtprotoPersonalDataServer', serviceEndpoint: 'https://pds.tidepool.example' }] }) : json(404, {});
  }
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
      res.headers = { 'content-type': 'application/json' };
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
  return new Response(a.body, { status: a.status, headers: { 'content-type': 'application/json' } });
};

syncBuiltinESMExports();
