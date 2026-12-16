// packages/atproto-core/test/reader.test.mjs — every guard of the one reader, each with a case that would reach out if the
// guard were gone: the fake fetch records every call, and a refused read must leave it uncalled. No network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import http from 'node:http';
import { Readable } from 'node:stream';
import { fetchAt, guardedRead, hostRefusal, isPublicAddress, networkLookup } from '../src/reader.mjs';

const PUBLIC = async () => ['93.184.216.34'];
const answer = (body, { status = 200, headers = {} } = {}) => ({ ok: status >= 200 && status < 300, status, type: 'basic',
  headers: { get: (k) => headers[k.toLowerCase()] ?? null }, text: async () => body, body: null });
function fakeFetch(respond = () => answer('{"ok":true}')) { const calls = []; const f = async (url, init) => { calls.push({ url, init }); return respond(url, init); }; f.calls = calls; return f; }

test('a public https address is read as JSON, with redirect off and a signal on the request', async () => {
  const f = fakeFetch();
  assert.deepEqual(await guardedRead('https://pds.example/xrpc/x?y=1', { fetchImpl: f, lookup: PUBLIC, maxBytes: 1024 }), { json: { ok: true } });
  assert.equal(f.calls.length, 1); assert.equal(f.calls[0].init.redirect, 'error'); assert.ok(f.calls[0].init.signal);
});

test('not https, a login in the address, or not an address: refused before any request', async () => {
  for (const url of ['http://pds.example/x', 'https://user:pw@pds.example/x', 'not a url', 'ftp://pds.example/x']) {
    const f = fakeFetch(); const r = await guardedRead(url, { fetchImpl: f, lookup: PUBLIC, maxBytes: 1024 });
    assert.equal(r.reason, 'refused', url); assert.equal(f.calls.length, 0, url);
  }
});

test('a host by address, or a name no public host has: refused before any lookup or request', async () => {
  for (const host of ['127.0.0.1', '[::1]', '10.0.0.5', 'localhost', 'box.local', 'svc.internal', 'nas.home.arpa', 'pi.lan', 'intranet']) {
    const f = fakeFetch(); let looked = 0;
    const r = await guardedRead(`https://${host}/x`, { fetchImpl: f, lookup: async () => { looked++; return ['93.184.216.34']; }, maxBytes: 1024 });
    assert.equal(r.reason, 'refused', host); assert.equal(f.calls.length, 0, host); assert.equal(looked, 0, host);
  }
  assert.equal(hostRefusal('pds.example'), null);
});

test('a name that resolves to a private address, even one of several, or to nothing: refused before any request', async () => {
  for (const addrs of [['10.1.2.3'], ['93.184.216.34', '192.168.1.4'], ['::1'], ['fd00::1'], ['100.64.0.1'], ['169.254.169.254'], []]) {
    const f = fakeFetch(); const r = await guardedRead('https://evil.example/x', { fetchImpl: f, lookup: async () => addrs, maxBytes: 1024 });
    assert.equal(r.reason, addrs.length ? 'not-public' : 'not-found', String(addrs)); assert.equal(f.calls.length, 0, String(addrs));
  }
  assert.equal(isPublicAddress('93.184.216.34'), true); assert.equal(isPublicAddress('::ffff:127.0.0.1'), false); assert.equal(isPublicAddress('2002:7f00:1::'), false);
});

test('a redirect is not followed', async () => {
  const f = fakeFetch(() => answer('', { status: 302, headers: { location: 'https://169.254.169.254/' } }));
  const r = await guardedRead('https://pds.example/x', { fetchImpl: f, lookup: PUBLIC, maxBytes: 1024 });
  assert.equal(r.reason, 'redirect'); assert.equal(f.calls.length, 1, 'asked once; the redirect is never asked');
  // What node's fetch does with redirect: 'error': it throws, and the cause says why.
  const thrown = await guardedRead('https://pds.example/x', { fetchImpl: async () => { throw new TypeError('fetch failed', { cause: new Error('unexpected redirect') }); }, lookup: PUBLIC, maxBytes: 1024 });
  assert.equal(thrown.reason, 'redirect');
});

test('a body over the cap is refused, said by its length or found while reading', async () => {
  const big = 'x'.repeat(2048);
  for (const headers of [{ 'content-length': '2048' }, {}]) {
    const r = await guardedRead('https://pds.example/x', { fetchImpl: fakeFetch(() => answer(big, { headers })), lookup: PUBLIC, maxBytes: 1024, as: 'text' });
    assert.equal(r.reason, 'too-big', JSON.stringify(headers));
  }
});

test('a host that never answers is stopped at the deadline, and the caller\'s signal stops it at once', async () => {
  const hang = (url, init) => new Promise((_, reject) => init.signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' }))));
  const late = await guardedRead('https://pds.example/x', { fetchImpl: fakeFetch(hang), lookup: PUBLIC, maxBytes: 1024, timeoutMs: 20 });
  assert.equal(late.reason, 'timeout');
  const ac = new AbortController(); ac.abort();
  const f = fakeFetch(); const gone = await guardedRead('https://pds.example/x', { fetchImpl: f, lookup: PUBLIC, maxBytes: 1024, signal: ac.signal });
  assert.equal(gone.reason, 'cancelled'); assert.equal(f.calls.length, 0);
});

test('an answer that is not ok, not JSON or unreachable says so; the address it names is the host only', async () => {
  assert.deepEqual(await guardedRead('https://pds.example/x', { fetchImpl: fakeFetch(() => answer('no', { status: 404 })), lookup: PUBLIC, maxBytes: 64 }), { problem: 'pds.example answered 404', reason: 'status', status: 404 });
  assert.equal((await guardedRead('https://pds.example/x', { fetchImpl: fakeFetch(() => answer('<html>')), lookup: PUBLIC, maxBytes: 64 })).reason, 'not-json');
  assert.equal((await guardedRead('https://pds.example/x', { fetchImpl: async () => { throw new Error('ECONNRESET'); }, lookup: PUBLIC, maxBytes: 64 })).reason, 'unreachable');
});

test('the real lookup refuses under a test run, and that refusal is thrown, never turned into a quiet "not found"', async () => {
  await assert.rejects(() => networkLookup('pds.example'), /no network in tests/);
  await assert.rejects(() => guardedRead('https://pds.example/x', { fetchImpl: fakeFetch(), maxBytes: 64 }), /no network in tests/);
});

// DNS rebinding: a host that answers a public address to the check and a private one to the connection. The reader asks the
// name once and connects to the addresses it checked.
const fakeRequest = (body = '{"ok":true}') => {
  const asked = [];
  const request = (options, cb) => {
    const req = new EventEmitter();
    req.end = () => options.lookup(options.hostname, { all: true }, (_err, list) => {
      asked.push({ options, addresses: list.map((a) => a.address) });
      cb(Object.assign(Readable.from([Buffer.from(body)]), { statusCode: 200, headers: {} }));
    });
    return req;
  };
  return { request, asked };
};

test('the connection goes to the address that was checked: the name is asked once, whatever it would answer next', async () => {
  let n = 0; const lookup = async () => (n++ === 0 ? ['93.184.216.34', '2606:2800:220:1::1'] : ['10.0.0.7']);
  const { request, asked } = fakeRequest();
  assert.deepEqual(await guardedRead('https://pds.example/xrpc/x?y=1', { lookup, request, maxBytes: 1024 }), { json: { ok: true } });
  assert.equal(n, 1, 'the name was asked once');
  assert.deepEqual(asked.map((a) => a.addresses), [['93.184.216.34', '2606:2800:220:1::1']]);
  const { options } = asked[0];
  assert.equal(options.hostname, 'pds.example', 'the name is kept: the certificate is checked against it');
  assert.equal(options.path, '/xrpc/x?y=1'); assert.equal(options.rejectUnauthorized, undefined); assert.equal(options.servername, undefined);
});

test('a name that resolves to a private address is refused before any connection', async () => {
  const { request, asked } = fakeRequest();
  const r = await guardedRead('https://pds.example/x', { lookup: async () => ['93.184.216.34', '10.0.0.7'], request, maxBytes: 1024 });
  assert.equal(r.reason, 'not-public'); assert.equal(asked.length, 0);
});

// A real connection, to a server on this machine: plain http, through ClientRequest itself, since the no-network setup
// judges http.request by its host name. `pds.example` resolves nowhere: only the address given can have been reached.
const overHttp = (options, cb) => new http.ClientRequest(options, cb);
async function served(respond, body) {
  const seen = []; const server = http.createServer((req, res) => { seen.push({ host: req.headers.host, url: req.url, headers: req.headers }); respond(req, res); });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  try { return await body(server.address().port, seen); } finally { server.closeAllConnections(); await new Promise((r) => server.close(r)); }
}

test('fetchAt: a real connection reaches the address it was given, under the name it was asked for', async () => {
  await served((_q, res) => { res.setHeader('x-a', 'b'); res.end('{"a":1}'); }, async (port, seen) => {
    const res = await fetchAt(['127.0.0.1'], { request: overHttp })(`https://pds.example:${port}/x?y=1`, { method: 'GET', headers: { accept: 'application/json' } });
    assert.equal(res.ok, true); assert.equal(res.status, 200); assert.equal(res.headers.get('X-A'), 'b'); assert.equal(res.headers.get('nothing'), null);
    assert.equal(await res.text(), '{"a":1}');
    assert.deepEqual(seen.map((s) => [s.host, s.url]), [[`pds.example:${port}`, '/x?y=1']]);
    assert.equal(seen[0].headers['accept-encoding'], 'identity', 'nothing here unpacks an answer');
  });
});

test('fetchAt: a redirect is handed back and not followed; an endless answer stops at the signal', async () => {
  await served((_q, res) => { res.statusCode = 302; res.setHeader('location', 'https://elsewhere.example/'); res.end(); }, async (port, seen) => {
    const res = await fetchAt(['127.0.0.1'], { request: overHttp })(`https://pds.example:${port}/x`);
    assert.equal(res.status, 302); assert.equal(res.ok, false); assert.equal(seen.length, 1);
  });
  await served((_q, res) => { res.write('{'); }, async (port) => {
    const ac = new AbortController();
    const res = await fetchAt(['127.0.0.1'], { request: overHttp })(`https://pds.example:${port}/x`, { signal: ac.signal });
    const reading = res.text(); ac.abort(); await assert.rejects(reading);
  });
});

test('fetchAt: a host that is not there is an error, not a hang', async () => {
  let port; await served((_q, res) => res.end(), async (p) => { port = p; });
  await assert.rejects(fetchAt(['127.0.0.1'], { request: overHttp })(`https://pds.example:${port}/x`));
});

// as: 'bytes' (line e, phase B, p7D 16 Dec 2026, 03:03Z): a picture is read under the same guards, its bytes as they came,
// the cap held while reading, with the type its answer says. Every read of JSON or text answers as before (the tests above).
const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0xff, 0xfe, 0x00, 0xc3, 0x28]);
const streamed = (bytes, headers = {}) => ({ ...answer(''), headers: { get: (k) => headers[k.toLowerCase()] ?? null }, body: new Response(bytes).body });
const buffered = (bytes, headers = {}) => ({ ...answer(''), headers: { get: (k) => headers[k.toLowerCase()] ?? null }, arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) });

test('as bytes: a public https answer is its bytes as they came, not decoded, with its type; redirect off, any type accepted', async () => {
  for (const make of [streamed, buffered]) {
    const f = fakeFetch(() => make(PNG, { 'content-type': 'image/png' }));
    const r = await guardedRead('https://img.example/p.png', { fetchImpl: f, lookup: PUBLIC, maxBytes: 1024, as: 'bytes' });
    assert.ok(r.bytes instanceof Uint8Array, make.name); assert.deepEqual([...r.bytes], [...PNG], make.name); assert.equal(r.type, 'image/png', make.name);
    assert.equal(f.calls[0].init.redirect, 'error'); assert.equal(f.calls[0].init.headers.accept, '*/*');
  }
  const typeless = await guardedRead('https://img.example/p', { fetchImpl: fakeFetch(() => streamed(PNG)), lookup: PUBLIC, maxBytes: 1024, as: 'bytes' });
  assert.equal(typeless.type, null);
  const f = fakeFetch(() => streamed(PNG)); await guardedRead('https://img.example/p', { fetchImpl: f, lookup: PUBLIC, maxBytes: 1024, as: 'bytes', accept: 'image/png' });
  assert.equal(f.calls[0].init.headers.accept, 'image/png');
});

test('as bytes: a body over the cap is refused, said by its length, found while reading, or as one buffer', async () => {
  const big = new Uint8Array(2048).fill(0xff);
  for (const [name, res] of [['said', streamed(big, { 'content-length': '2048' })], ['streamed', streamed(big)], ['buffered', buffered(big)]]) {
    const r = await guardedRead('https://img.example/p.png', { fetchImpl: fakeFetch(() => res), lookup: PUBLIC, maxBytes: 1024, as: 'bytes' });
    assert.equal(r.reason, 'too-big', name); assert.equal(r.bytes, undefined, name);
  }
  const exact = await guardedRead('https://img.example/p.png', { fetchImpl: fakeFetch(() => streamed(new Uint8Array(1024))), lookup: PUBLIC, maxBytes: 1024, as: 'bytes' });
  assert.equal(exact.bytes.length, 1024);
});

test('as bytes: a redirect, a private address, a host by number, not https: refused as any read is', async () => {
  const moved = fakeFetch(() => answer('', { status: 302, headers: { location: 'https://169.254.169.254/' } }));
  assert.equal((await guardedRead('https://img.example/p.png', { fetchImpl: moved, lookup: PUBLIC, maxBytes: 1024, as: 'bytes' })).reason, 'redirect');
  for (const [url, lookup, reason] of [['https://img.example/p.png', async () => ['10.0.0.5'], 'not-public'], ['https://127.0.0.1/p.png', PUBLIC, 'refused'], ['http://img.example/p.png', PUBLIC, 'refused']]) {
    const f = fakeFetch(() => streamed(PNG));
    const r = await guardedRead(url, { fetchImpl: f, lookup, maxBytes: 1024, as: 'bytes' });
    assert.equal(r.reason, reason, url); assert.equal(f.calls.length, 0, url);
  }
  const wrong = await guardedRead('https://img.example/p.png', { fetchImpl: fakeFetch(() => streamed(PNG, { 'content-type': 'image/png' }) && answer('', { status: 404 })), lookup: PUBLIC, maxBytes: 1024, as: 'bytes' });
  assert.equal(wrong.reason, 'status');
});

test('json and text read as before beside bytes: the same body decoded, the same refusals', async () => {
  const body = new TextEncoder().encode('{"ok":true}');
  assert.deepEqual(await guardedRead('https://pds.example/x', { fetchImpl: fakeFetch(() => streamed(body)), lookup: PUBLIC, maxBytes: 1024 }), { json: { ok: true } });
  assert.deepEqual(await guardedRead('https://pds.example/x', { fetchImpl: fakeFetch(() => streamed(body)), lookup: PUBLIC, maxBytes: 1024, as: 'text' }), { text: '{"ok":true}' });
  const f = fakeFetch(() => streamed(body)); await guardedRead('https://pds.example/x', { fetchImpl: f, lookup: PUBLIC, maxBytes: 1024 });
  assert.equal(f.calls[0].init.headers.accept, 'application/json');
});
