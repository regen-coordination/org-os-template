// The standing test setup (scripts/no-network-setup.mjs, loaded by `npm test` into every test file): no test reaches
// beyond this machine. A fetch or an http(s) request to any other host is refused with the address named, and a file
// whose code swallowed that refusal still fails. Each case checks the guard is in place before it asks for anything, so
// without the setup it fails without a request.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import https, { request as httpsRequest } from 'node:https';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const SETUP = join(here, '..', 'scripts', 'no-network-setup.mjs');
const guarded = () => assert.equal(globalThis.fetch?.[Symbol.for('org-os.no-network')], true, 'the no-network setup is not loaded: nothing was asked');
// The refusals these cases cause on purpose are cleared, so they do not fail this file at its end; any other one does.
const onPurpose = async (fn) => { const r = globalThis[Symbol.for('org-os.no-network.refused')]; const n = r.length; try { await fn(); } finally { r.length = n; } };

test('the package\'s test command loads the no-network setup into every test file', () => {
  const pkg = JSON.parse(readFileSync(join(here, '..', 'package.json'), 'utf8'));
  assert.match(pkg.scripts.test, /--import[= ]\.\/scripts\/no-network-setup\.mjs/);
});

test('a fetch beyond this machine is refused, the address named', async () => {
  guarded();
  await onPurpose(async () => {
    await assert.rejects(fetch('https://plc.directory/did:plc:peer'), /no network in tests: https:\/\/plc\.directory/);
    await assert.rejects(fetch(new URL('http://10.0.0.5:8080/x')), /no network in tests: http:\/\/10\.0\.0\.5:8080/);
    await assert.rejects(fetch(new Request('https://example.org/')), /no network in tests: https:\/\/example\.org/);
  });
});

test('an http(s) request beyond this machine is refused too, however the module was imported', async () => {
  guarded();
  await onPurpose(() => {
    assert.throws(() => httpsRequest('https://example.org/'), /no network in tests: https:\/\/example\.org/);
    assert.throws(() => https.get({ hostname: 'example.org', path: '/' }), /no network in tests: https:\/\/example\.org/);
  });
});

test('this machine is let through: a server a test starts on 127.0.0.1 answers', async () => {
  guarded();
  const server = createServer((_, res) => res.end('here'));
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  try {
    const res = await fetch(`http://127.0.0.1:${server.address().port}/`);
    assert.equal(await res.text(), 'here');
  } finally { await new Promise((ok) => server.close(ok)); }
});

test('a test whose code swallows the refusal still fails its file, loudly, with the address named', () => {
  guarded();
  const dir = mkdtempSync(join(tmpdir(), 'framework-no-network-'));
  const file = join(dir, 'swallows.test.mjs');
  writeFileSync(file, "import { test } from 'node:test';\ntest('swallows', async () => { try { await fetch('https://plc.directory/did:plc:peer'); } catch {} });\n");
  const env = { ...process.env }; delete env.NODE_TEST_CONTEXT; // its own run, not a child of this one
  const run = spawnSync(process.execPath, ['--import', SETUP, '--test', file], { encoding: 'utf8', timeout: 60_000, env });
  assert.notEqual(run.status, 0, `the file passed: ${run.stdout}`);
  assert.match(run.stdout + run.stderr, /NO-NETWORK: refused https:\/\/plc\.directory/);
  assert.match(run.stdout + run.stderr, /this file tried to reach beyond this machine 1 time\(s\): https:\/\/plc\.directory/);
});
