// packages/show-rule/test/floor-seam.test.mjs — item 9a (p7D, 16 Dec 2026): the show rule reaches the floor through one seam.
// src/floor.mjs is the one file that imports a path leaving packages/show-rule/src, and it re-exports what the show rule uses;
// every other file imports ./floor.mjs. No package name, no link, no lock: when the show rule moves, one line moves with it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = fileURLToPath(new URL('../src/', import.meta.url));
/** Every module specifier a file names: static imports and re-exports, dynamic imports, require. */
const specifiers = (text) => [...text.matchAll(/(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+|\brequire\s*\(\s*)(['"])([^'"]+)\1/g)].map((m) => m[2]);
/** Whether a specifier leaves the folder: a parent path, an absolute path, or a file: address. Node's own modules do not. */
const leaves = (s) => s.startsWith('../') || s.startsWith('/') || s.startsWith('file:');

test('9a: exactly one file under packages/show-rule/src imports a path leaving the folder, and it is floor.mjs', () => {
  const files = readdirSync(SRC).filter((f) => /\.m?[jt]s$|\.d\.mts$/.test(f));
  assert.ok(files.length > 5, 'there are files to ask');
  const out = files.filter((f) => specifiers(readFileSync(join(SRC, f), 'utf8')).some(leaves));
  assert.deepEqual(out, ['floor.mjs']);
});

test('9a: the seam leads only to the floor (toolkit-framework\'s own src), and every name it gives is defined', async () => {
  const text = readFileSync(join(SRC, 'floor.mjs'), 'utf8');
  for (const s of specifiers(text).filter(leaves)) assert.match(s, /^\.\.\/\.\.\/toolkit-framework\/src\/[\w-]+\.mjs$/);
  const seam = await import('../src/floor.mjs');
  assert.ok(Object.keys(seam).length > 0);
  for (const [k, v] of Object.entries(seam)) assert.notEqual(v, undefined, k);
});
