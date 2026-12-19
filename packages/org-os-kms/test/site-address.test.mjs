// packages/org-os-kms/test/site-address.test.mjs
// A library's public files carry the address they are served at (publish.base_url), and a commons believes it. So it is an
// https address of a real host, set before the files are written: missing, loopback or private, nothing is written and no
// id is minted. (From the walk of 29 Nov.) Every test works in a fresh temp directory; none reaches a network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import yaml from 'js-yaml';
import { OPS } from '../src/ops.mjs';
import { siteAddressProblem } from '../src/static/site-address.mjs';

import { SOLO_PLANE } from './planes/helpers.mjs';
const GOOD = ['https://t.example', 'https://t.example/', 'https://library.example.org/notes'];
const BAD = ['https://example.org:8443', 'https://nas.lan', '', '   ', undefined, null, 5, 'example.org', 'http://example.org', 'ftp://example.org', 'https://', 'https://user:pass@example.org', 'https://example.org?x=1', 'https://example.org#x',
  'http://127.0.0.1:4799', 'https://127.0.0.1', 'https://127.1', 'https://2130706433', 'https://[::1]', 'https://0.0.0.0', 'https://10.0.0.5', 'https://192.168.1.4', 'https://8.8.8.8',
  'https://localhost', 'https://localhost:4799', 'https://x.localhost', 'https://mac.local', 'https://box.internal', 'https://intranet', 'https://LOCALHOST', 'https://localhost.'];

test('an https address of a real host is one; nothing else is', () => {
  for (const url of GOOD) assert.equal(siteAddressProblem(url), null, url);
  for (const url of BAD) assert.match(siteAddressProblem(url) ?? 'ACCEPTED', /^publish\.base_url /, String(url));
});

function library(publish) {
  const dir = mkdtempSync(join(tmpdir(), 'kms-address-'));
  mkdirSync(join(dir, 'data', 'kb'), { recursive: true });
  writeFileSync(join(dir, 'data', 'kb', 'resource.yaml'), yaml.dump({ entries: { a: { title: 'A', type: 'resource', maturity: 'reviewed', public_use: 'reviewed-for-explanation' } } }));
  writeFileSync(join(dir, 'kms.yaml'), yaml.dump({ instance: 't', adapter: 'repo-data', target: '.', planes: SOLO_PLANE, publish }));
  return dir;
}
const publish = (dir, flags = {}) => OPS.publish.run({ dir, flags, deps: { env: {}, createClient: () => { throw new Error('no client'); } } });
const kb = (dir) => readFileSync(join(dir, 'data/kb/resource.yaml'), 'utf8');

for (const base_url of [undefined, 'http://127.0.0.1:4799', 'https://localhost:4799', 'http://example.org']) {
  test(`publish with ${base_url ?? 'no address'}: refused before an id is minted or a file written, and it says what to set`, async () => {
    const dir = library(base_url === undefined ? {} : { base_url });
    const before = kb(dir);
    const r = await publish(dir);
    assert.equal(r.ok, false);
    assert.equal(r.report.static.status, 'failed');
    assert.match(r.report.static.error, /^publish\.base_url .*https address/);
    assert.equal(existsSync(join(dir, 'public')), false);
    assert.equal(kb(dir), before, 'no id was minted');
  });
}

test('a library that writes no public files needs no address; a dry run is refused nothing', async () => {
  assert.equal((await publish(library({ static: false }))).ok, true);
  assert.equal((await publish(library({}), { dry: true })).ok, true);
});

test('with a real address it writes them, as before', async () => {
  const dir = library({ base_url: 'https://t.example' });
  assert.equal((await publish(dir)).ok, true);
  assert.equal(JSON.parse(readFileSync(join(dir, 'public/api/resource.json'), 'utf8'))['@context'], 'https://t.example/api/context.jsonld');
});
