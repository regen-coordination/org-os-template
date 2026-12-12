// packages/show-rule/test/show-rule.test.mjs — S1 and S3 of line c's brief, and S2's one name.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PUBLIC_USE, PRIVATE_FIELDS, NETWORK } from '../src/index.mjs';
import * as floor from '../../toolkit-framework/src/publishable.mjs';

const SRC = fileURLToPath(new URL('../src/', import.meta.url));
const sources = () => readdirSync(SRC).filter((f) => /\.m?[jt]s$/.test(f)).map((f) => [f, readFileSync(join(SRC, f), 'utf8')]);

test('S1: the public uses and private fields are the floor\'s own lists, not copies', () => {
  assert.equal(PUBLIC_USE, floor.PUBLISHABLE_PUBLIC_USE);
  assert.equal(PRIVATE_FIELDS, floor.PRIVATE_FIELDS);
});

test('S1: no source of the show rule spells a review value or a private field as a string', () => {
  for (const [f, text] of sources()) {
    for (const v of [...floor.PUBLISHABLE_PUBLIC_USE, ...floor.PRIVATE_FIELDS]) {
      assert.equal(new RegExp(`['"\`]${v}['"\`]`).test(text), false, `${f} spells '${v}'`);
    }
  }
});

test('S3: the show rule makes no network call: no fetch, no http(s), net or dns', () => {
  for (const [f, text] of sources()) {
    assert.equal(/\bfetch\s*\(/.test(text), false, `${f} calls fetch`);
    assert.equal(/from\s+['"](node:)?(https?|net|dns|dns\/promises|tls|undici)['"]/.test(text), false, `${f} imports a network module`);
  }
});

test('S2: NETWORK is one name, with today\'s value', () => {
  assert.equal(NETWORK, 'org.orgosnetwork');
  const spelled = sources().filter(([f, text]) => f !== 'namespace.mjs' && f !== 'namespace.d.mts' && /orgosnetwork/.test(text));
  assert.deepEqual(spelled.map(([f]) => f), [], 'only namespace.mjs holds the value');
});
