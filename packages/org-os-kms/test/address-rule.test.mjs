// packages/org-os-kms/test/address-rule.test.mjs
// One address rule: what publish.base_url may be is exactly what the org-os network's reader takes, or a library could write
// files no commons can read. The table is the same file in both repositories, held to one checksum in each.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { siteAddressProblem } from '../src/static/site-address.mjs';

const text = readFileSync(new URL('./fixtures/site-addresses.json', import.meta.url));
const { ok, no } = JSON.parse(text);

test('the table is the one org-os-network has', () => {
  assert.equal(createHash('sha256').update(text).digest('hex'), 'f68129df54457bb33f20463a023cc9efed27a9c93b9e46c1b763911a4490b780');
  assert.ok(ok.length > 10 && no.length > 40);
});
test('what it calls an address is one', () => { for (const a of ok) assert.equal(siteAddressProblem(a), null, a); });
test('what it does not, is not, and the sentence never repeats it', () => {
  for (const a of no) {
    const why = siteAddressProblem(a);
    assert.match(why ?? 'ACCEPTED', /^publish\.base_url /, JSON.stringify(a));
    if (typeof a === 'string' && a.trim().length > 8) assert.ok(!why.includes(a.trim()), a);
  }
});
