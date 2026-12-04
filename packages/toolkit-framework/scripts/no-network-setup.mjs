// scripts/no-network-setup.mjs (not test-*.mjs, which node would run as a test file) — the standing setup of every framework test (`npm test` loads it with --import, and node's test
// runner passes that on to each test file's process). No test reaches beyond this machine: a fetch, or an http(s)
// request, to any host but this one is refused, with the address named, on stderr at once and in the error thrown. A
// file whose code caught the refusal and went on still fails: its process ends with a non-zero code and says what was
// refused. The framework fetches nowhere today; a test that comes to need a host gives a mocked one, or starts a server on 127.0.0.1.
// The same file as packages/org-os-kms/scripts/no-network-setup.mjs (the packages share no module): written after a kms
// test of 4 Dec 2026 asked the real PLC directory for a made-up DID because nothing there said no.
import http from 'node:http';
import https from 'node:https';
import { syncBuiltinESMExports } from 'node:module';

const MARK = Symbol.for('org-os.no-network');
const refused = [];
// The refusals so far, for the setup's own test, which causes some on purpose and clears them; no other test touches it.
globalThis[Symbol.for('org-os.no-network.refused')] ??= refused;

/** This machine: localhost, 127.0.0.0/8, ::1. */
function local(hostname) {
  const h = String(hostname ?? '').toLowerCase().replace(/^\[|\]$/g, '');
  return h === 'localhost' || h.endsWith('.localhost') || /^127(\.\d{1,3}){3}$/.test(h) || h === '::1';
}

function refuse(origin) {
  refused.push(origin);
  console.error(`NO-NETWORK: refused ${origin} (a test may not reach beyond this machine)`);
  return new Error(`no network in tests: ${origin}`);
}

if (!globalThis.fetch?.[MARK]) {
  const realFetch = globalThis.fetch;
  const guardedFetch = async function fetch(input, init) {
    const u = new URL(input instanceof Request ? input.url : String(input));
    if (!local(u.hostname)) throw refuse(u.origin);
    return realFetch(input, init);
  };
  guardedFetch[MARK] = true;
  globalThis.fetch = guardedFetch;

  for (const [mod, protocol] of [[http, 'http:'], [https, 'https:']]) {
    for (const name of ['request', 'get']) {
      const real = mod[name];
      mod[name] = function guarded(...args) {
        const first = args[0];
        let protocolOf = protocol; let hostname; let port;
        if (typeof first === 'string' || first instanceof URL) {
          const u = new URL(String(first)); protocolOf = u.protocol; hostname = u.hostname; port = u.port;
        } else if (first && typeof first === 'object') {
          if (first.socketPath) return real.apply(this, args);
          protocolOf = first.protocol || protocol;
          hostname = first.hostname ?? String(first.host ?? 'localhost').replace(/:\d+$/, '');
          port = first.port;
        }
        if (!local(hostname ?? 'localhost')) throw refuse(`${protocolOf}//${hostname}${port ? `:${port}` : ''}`);
        return real.apply(this, args);
      };
    }
  }
  syncBuiltinESMExports();

  process.on('exit', (code) => {
    if (!refused.length) return;
    console.error(`NO-NETWORK: this file tried to reach beyond this machine ${refused.length} time(s): ${[...new Set(refused)].join(', ')}`);
    if (code === 0) process.exitCode = 1;
  });
}
