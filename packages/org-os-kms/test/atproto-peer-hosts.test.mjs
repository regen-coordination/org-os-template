// #16 (draft 015): each peer's host is read from its DID document at each pull, not one host for every peer. Mocked hosts
// only: every request goes to the fetch these cases give, never the network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAtprotoConnector } from '../src/atproto/connector.mjs';
import { createResolver } from '../src/atproto/resolve.mjs';
import { createClient } from '../src/atproto/client.mjs';

const AUTH = 'xyz.regencoordination.kb'; const RES = `${AUTH}.resource`;
const doc = (did, pds) => ({ id: did, service: [{ id: '#atproto_pds', type: 'AtprotoPersonalDataServer', serviceEndpoint: pds }] });
// Line c: the resolver reads through the shared core, which checks every address a host resolves to; these hosts are fakes.
const PUBLIC = async () => ['93.184.216.34'];
const json = (body) => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });

/** A fetch that answers from `routes` (url -> Response or function), and counts what was asked. */
function mockFetch(routes) {
  const asked = [];
  const fetchImpl = async (url, init = {}) => {
    asked.push({ url: String(url), redirect: init.redirect });
    const r = routes[String(url)];
    if (!r) throw new Error(`no route for ${url}`);
    return typeof r === 'function' ? r(init) : r.clone();
  };
  return { asked, fetchImpl };
}
/** A client per host, faked: each host holds the repos it serves. */
function hosts(byHost) {
  const made = [];
  const createClient = ({ pds }) => {
    made.push(pds);
    const repos = byHost[pds] || {};
    return {
      async getLatestCommit({ did }) { if (!repos[did]) throw new Error(`${did} is not on ${pds}`); return { cid: 'c', rev: repos[did].rev }; },
      async listAllRecords({ repo, collection }) { return (repos[repo].records || []).filter((r) => r.uri.includes(`/${collection}/`)); },
    };
  };
  return { made, createClient };
}
const rec = (did, k) => ({ uri: `at://${did}/${RES}/${k}`, cid: 'c', value: { $type: RES, title: k, type: 'resource' } });
const CFG = { self: 'did:plc:me', nsid_authority: AUTH, pds: 'https://own.example' };

test('two peers on two hosts: each read from the host its DID document names (did:plc and did:web)', async () => {
  const { asked, fetchImpl } = mockFetch({
    'https://plc.directory/did:plc:aaa': json(doc('did:plc:aaa', 'https://pds-one.example')),
    'https://garden.example/.well-known/did.json': json(doc('did:web:garden.example', 'https://pds-two.example/')),
  });
  const h = hosts({ 'https://pds-one.example': { 'did:plc:aaa': { rev: 'r1', records: [rec('did:plc:aaa', 'one')] } }, 'https://pds-two.example': { 'did:web:garden.example': { rev: 'r1', records: [rec('did:web:garden.example', 'two')] } } });
  const c = createAtprotoConnector({ createClient: h.createClient, resolver: createResolver({ lookup: PUBLIC, fetchImpl }) });
  const out = await c.pull({ ...CFG, peers: ['did:plc:aaa', 'did:web:garden.example'] }, { cursor: null });
  assert.deepEqual(out.errors, []);
  assert.deepEqual(out.records.map((r) => r.value.title).sort(), ['one', 'two']);
  assert.deepEqual(h.made.sort(), ['https://pds-one.example', 'https://pds-two.example']);
  assert.ok(asked.every((a) => a.redirect === 'error'), 'no redirect is followed'); // the shared core's (line c): the Hub's mechanism, kms's rule
});

test('a declaration that names its host and says not to resolve: that host only, and no DID document is asked for', async () => {
  const { asked, fetchImpl } = mockFetch({});
  const h = hosts({ 'https://own.example': { 'did:plc:aaa': { rev: 'r1', records: [rec('did:plc:aaa', 'one')] } } });
  const c = createAtprotoConnector({ createClient: h.createClient, resolver: createResolver({ lookup: PUBLIC, fetchImpl }) });
  const out = await c.pull({ ...CFG, resolve: false, peers: ['did:plc:aaa'] }, { cursor: null });
  assert.deepEqual(out.errors, []); assert.equal(out.records.length, 1); assert.deepEqual(h.made, ['https://own.example']); assert.deepEqual(asked, []);
});

test('a did:web host that is an IP literal, localhost, or a private or link-local name is refused before any request', async () => {
  const peers = ['did:web:127.0.0.1', 'did:web:10.0.0.5', 'did:web:%5B%3A%3A1%5D', 'did:web:localhost', 'did:web:app.localhost', 'did:web:printer.local', 'did:web:box.internal', 'did:web:nas.home.arpa', 'did:web:router.lan'];
  const { asked, fetchImpl } = mockFetch({});
  const h = hosts({});
  const out = await createAtprotoConnector({ createClient: h.createClient, resolver: createResolver({ lookup: PUBLIC, fetchImpl }) }).pull({ ...CFG, peers }, { cursor: null });
  assert.deepEqual(asked, []); assert.deepEqual(h.made, []);
  assert.deepEqual(out.errors.map((e) => e.did), peers);
  for (const e of out.errors) assert.match(e.error, /^atproto: .*(not a public name|an address)/, e.error);
});

test('a PDS that is not https, or not a public name, is refused before any request to it', async () => {
  const { fetchImpl } = mockFetch({
    'https://plc.directory/did:plc:plain': json(doc('did:plc:plain', 'http://pds.example')),
    'https://plc.directory/did:plc:inner': json(doc('did:plc:inner', 'https://192.168.1.4')),
    'https://plc.directory/did:plc:none': json({ id: 'did:plc:none', service: [] }),
  });
  const h = hosts({});
  const out = await createAtprotoConnector({ createClient: h.createClient, resolver: createResolver({ lookup: PUBLIC, fetchImpl }) }).pull({ ...CFG, peers: ['did:plc:plain', 'did:plc:inner', 'did:plc:none'] }, { cursor: null });
  assert.deepEqual(h.made, []);
  assert.match(out.errors[0].error, /not https/); assert.match(out.errors[1].error, /an address/); assert.match(out.errors[2].error, /names no PDS/);
});

test('a redirect is not followed: the peer is that error, and nothing more is asked', async () => {
  const { asked, fetchImpl } = mockFetch({ 'https://plc.directory/did:plc:moved': new Response(null, { status: 302, headers: { location: 'https://elsewhere.example/doc' } }) });
  const out = await createAtprotoConnector({ createClient: hosts({}).createClient, resolver: createResolver({ lookup: PUBLIC, fetchImpl }) }).pull({ ...CFG, peers: ['did:plc:moved'] }, { cursor: null });
  assert.equal(asked.length, 1); assert.match(out.errors[0].error, /redirect/);
});

test('a document that does not come in time, or is too big, is that peer\'s error', async () => {
  const { fetchImpl } = mockFetch({
    'https://plc.directory/did:plc:slow': (init) => new Promise((_, no) => init.signal.addEventListener('abort', () => no(init.signal.reason))),
    'https://plc.directory/did:plc:huge': json({ ...doc('did:plc:huge', 'https://pds.example'), pad: 'x'.repeat(5000) }),
  });
  const r = createResolver({ lookup: PUBLIC, fetchImpl, timeoutMs: 50, maxBytes: 4096 });
  const out = await createAtprotoConnector({ createClient: hosts({}).createClient, resolver: r }).pull({ ...CFG, peers: ['did:plc:slow', 'did:plc:huge'] }, { cursor: null });
  assert.match(out.errors[0].error, /time/); assert.match(out.errors[1].error, /too big/);
});

test('one resolve per peer per pull, and one client per host', async () => {
  const { asked, fetchImpl } = mockFetch({
    'https://plc.directory/did:plc:aaa': json(doc('did:plc:aaa', 'https://pds-one.example')),
    'https://plc.directory/did:plc:bbb': json(doc('did:plc:bbb', 'https://pds-one.example')),
  });
  const h = hosts({ 'https://pds-one.example': { 'did:plc:aaa': { rev: 'r1' }, 'did:plc:bbb': { rev: 'r1' } } });
  await createAtprotoConnector({ createClient: h.createClient, resolver: createResolver({ lookup: PUBLIC, fetchImpl }) }).pull({ ...CFG, peers: ['did:plc:aaa', 'did:plc:bbb', 'did:plc:aaa'] }, { cursor: null });
  assert.deepEqual(asked.map((a) => a.url).sort(), ['https://plc.directory/did:plc:aaa', 'https://plc.directory/did:plc:bbb']);
  assert.deepEqual(h.made, ['https://pds-one.example']);
});

test('a peer\'s failure never moves another peer\'s result', async () => {
  const { fetchImpl } = mockFetch({ 'https://plc.directory/did:plc:aaa': json(doc('did:plc:aaa', 'https://pds-one.example')), 'https://plc.directory/did:plc:bad': new Response('nope', { status: 500 }) });
  const h = hosts({ 'https://pds-one.example': { 'did:plc:aaa': { rev: 'r2', records: [rec('did:plc:aaa', 'one')] } } });
  const cursor = { 'did:plc:bad': { rev: 'r9', seen: ['at://did:plc:bad/x/1'] } };
  const out = await createAtprotoConnector({ createClient: h.createClient, resolver: createResolver({ lookup: PUBLIC, fetchImpl }) }).pull({ ...CFG, peers: ['did:plc:bad', 'did:plc:aaa'] }, { cursor });
  assert.deepEqual(out.records.map((r) => r.value.title), ['one']); assert.equal(out.cursor['did:plc:aaa'].rev, 'r2');
  assert.deepEqual(out.cursor['did:plc:bad'], cursor['did:plc:bad'], 'the failed peer\'s cursor is kept'); assert.deepEqual(out.retracted, []);
  assert.deepEqual(out.errors.map((e) => e.did), ['did:plc:bad']);
});

// ---- Line c, commit 5: kms reads through the shared core's one reader. ----
test('a DID document\'s host that resolves to a private address is refused before anything is asked of it', async () => {
  const { asked, fetchImpl } = mockFetch({});
  const r = createResolver({ fetchImpl, lookup: async () => ['10.0.0.7'] });
  await assert.rejects(() => r.resolvePds('did:plc:aaa'), /does not resolve to a public address; nothing was asked/);
  assert.equal(asked.length, 0);
});

test('a peer\'s client reads through the core: a private host is refused, and it never writes', async () => {
  const calls = []; const fetchImpl = async (url) => { calls.push(url); return json({ records: [] }); };
  const peer = createClient({ pds: 'https://peer.example', fetchImpl, guarded: true, lookup: async () => ['192.168.0.9'] });
  await assert.rejects(() => peer.listRecords({ repo: 'did:plc:aaa', collection: RES }), /does not resolve to a public address/);
  assert.equal(calls.length, 0);
  const ok = createClient({ pds: 'https://peer.example', fetchImpl, guarded: true, lookup: PUBLIC });
  assert.deepEqual(await ok.listRecords({ repo: 'did:plc:aaa', collection: RES }), { records: [] });
  await assert.rejects(() => ok.putRecord({ repo: 'did:plc:aaa', collection: RES, rkey: 'k', record: {} }), /only read, never written to/);
  assert.equal(calls.length, 1);
});
