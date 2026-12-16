// packages/atproto-core/test/dist.test.mjs — the published package as the dist build writes it (portals 0.1.0, B2 step 2).
// The build runs into a new folder under the system's temporary folder; the module it writes is the source's, byte for
// byte, and its package file is the published one: 0.1.0, MIT, no dependencies, exports to the module and its types.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = fileURLToPath(new URL('../', import.meta.url));
const source = JSON.parse(readFileSync(join(HERE, 'package.json'), 'utf8'));

test('dist: the build writes the one module and its types as they are, the LICENSE, a README and the published package file', async (t) => {
  const base = mkdtempSync(join(tmpdir(), 'atproto-core-dist-'));
  t.after(() => rmSync(base, { recursive: true, force: true }));
  const out = join(base, 'dist');
  execFileSync(process.execPath, [join(HERE, 'scripts/build-dist.mjs'), out]);

  assert.deepEqual(readdirSync(out).sort(), ['LICENSE', 'README.md', 'package.json', 'reader.d.mts', 'reader.mjs']);
  for (const f of ['reader.mjs', 'reader.d.mts']) assert.equal(readFileSync(join(out, f), 'utf8'), readFileSync(join(HERE, 'src', f), 'utf8'), f);
  assert.match(readFileSync(join(out, 'LICENSE'), 'utf8'), /^MIT License/);

  const pkg = JSON.parse(readFileSync(join(out, 'package.json'), 'utf8'));
  assert.equal(pkg.name, '@org-os/atproto-core');
  assert.equal(pkg.version, '0.1.0');
  assert.equal(pkg.license, 'MIT');
  assert.equal(pkg.type, 'module');
  assert.equal(pkg.private, undefined, 'the published package file is not private');
  assert.equal(pkg.publishConfig, undefined);
  assert.equal(pkg.dependencies, undefined, 'no dependencies');
  assert.deepEqual(pkg.engines, { node: '>=22.13.0' });
  assert.deepEqual(pkg.exports, { '.': { types: './reader.d.mts', default: './reader.mjs' } });
  assert.deepEqual(pkg.files, ['reader.mjs', 'reader.d.mts']);

  const built = await import(join(out, 'reader.mjs'));
  const src = await import('../src/reader.mjs');
  assert.deepEqual(Object.keys(built).sort(), Object.keys(src).sort());
});

test('dist: the source package file stays private, with its export on the source', () => {
  assert.equal(source.private, true);
  assert.deepEqual(source.exports, { '.': './src/reader.mjs' });
});

test('dist: a folder named for the build must be new or empty', (t) => {
  const base = mkdtempSync(join(tmpdir(), 'atproto-core-dist-'));
  t.after(() => rmSync(base, { recursive: true, force: true }));
  execFileSync(process.execPath, [join(HERE, 'scripts/build-dist.mjs'), base]);
  assert.throws(() => execFileSync(process.execPath, [join(HERE, 'scripts/build-dist.mjs'), base], { stdio: 'pipe' }), /not empty/);
});
