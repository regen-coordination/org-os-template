// packages/show-rule/test/exports.test.mjs — the show rule's exports, widened for portals 0.1.0 (B2 step 1, p7D's ruling
// of 16 Dec 2026, the second amendment to PORTALS-0.1.0-READINESS.md, point 2). The engine's seam (packages/portals/src/
// showRule.ts) takes four files besides the index: caveat, edition, leave-off and private-fields. Each is offered by its
// own name, so the seam written for a published engine names only paths the show rule exports. These tests ask for each
// one by the package's own name (node resolves a package's name from inside it through its exports) and hold that it is
// the file's own module, the same values by identity, and that the index gives the same values wherever it gives them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as index from '@org-os/show-rule';

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const PARTS = { './namespace': 'namespace', './caveat': 'caveat', './edition': 'edition', './leave-off': 'leave-off', './private-fields': 'private-fields' };

test('exports: the index and the five parts, each to its own file under src/, and nothing else', () => {
  const want = { '.': './src/index.mjs', ...Object.fromEntries(Object.entries(PARTS).map(([k, f]) => [k, `./src/${f}.mjs`])) };
  assert.deepEqual(pkg.exports, want);
});

test('exports: the source package stays private and exports source files (the Hub never sees built files)', () => {
  assert.equal(pkg.private, true);
  for (const file of Object.values(pkg.exports)) assert.match(file, /^\.\/src\/[\w-]+\.mjs$/);
});

for (const [part, file] of Object.entries(PARTS)) {
  test(`exports: @org-os/show-rule${part.slice(1)} is src/${file}.mjs itself, every name defined`, async () => {
    const byName = await import(`@org-os/show-rule${part.slice(1)}`);
    const byPath = await import(`../src/${file}.mjs`);
    assert.deepEqual(Object.keys(byName).sort(), Object.keys(byPath).sort());
    assert.ok(Object.keys(byName).length > 0, 'it exports something');
    for (const k of Object.keys(byPath)) {
      assert.notEqual(byName[k], undefined, k);
      assert.equal(byName[k], byPath[k], `${k} is the same value`);
      if (k in index) assert.equal(index[k], byName[k], `${k} from the index is the same value`);
    }
  });
}

test('exports: every name the engine\'s seam takes from the four parts is exported by its part', async () => {
  const seam = readFileSync(new URL('../../portals/src/showRule.ts', import.meta.url), 'utf8');
  const lines = [...seam.matchAll(/export\s*\{([^}]*)\}\s*from\s*'\.\.\/\.\.\/show-rule\/src\/([\w-]+)\.mjs'/g)];
  assert.ok(lines.length >= 5, 'the seam has its lines');
  for (const [, names, file] of lines) {
    const mod = await import(file === 'index' ? '@org-os/show-rule' : `@org-os/show-rule/${file}`);
    for (const n of names.split(',').map((s) => s.trim()).filter(Boolean)) assert.notEqual(mod[n], undefined, `${file}: ${n}`);
  }
});
