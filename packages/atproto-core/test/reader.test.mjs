// packages/atproto-core/test/reader.test.mjs — every guard of the one reader, each with a case that would reach out if the
// guard were gone: the fake fetch records every call, and a refused read must leave it uncalled. No network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { guardedRead, hostRefusal, isPublicAddress, networkLookup } from '../src/reader.mjs';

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

// p7D, 12 Dec 2026 (reading reader.mjs whole): DNS rebinding. The name is resolved once to check every address is
// public, and again by fetch to connect, so a host that answers differently the second time is reached unchecked.
// Owed, not tonight: connect to the address that was checked.
test('owed: connect to the checked address', { todo: 'DNS rebinding: the name is resolved to check and again to connect (p7D, 12 Dec 2026)' }, () => {});
