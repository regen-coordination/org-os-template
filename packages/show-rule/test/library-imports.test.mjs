// The library (org-os-kms) asks for the published show rule by name (L4, p7D's 'THE L4 LINE, RULED'). Every name it imports
// from this folder's source must be one the published package exports: from the index, or from a module exported by name
// (package.json exports). Read from the library's own source, so a new import cannot slip past.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = fileURLToPath(new URL('../', import.meta.url));
const KMS = join(HERE, '..', 'org-os-kms', 'src');
const pkg = JSON.parse(readFileSync(join(HERE, 'package.json'), 'utf8'));
const byName = new Map(Object.entries(pkg.exports).filter(([k]) => k !== '.').map(([k, p]) => [p.replace(/^\.\/src\//, ''), k]));

test('every name the library imports from the show rule is exported by the published package', async () => {
  const index = await import(join(HERE, 'src', 'index.mjs'));
  const wanted = [];
  for (const f of readdirSync(KMS, { recursive: true }).map(String).filter((f) => f.endsWith('.mjs'))) {
    for (const m of readFileSync(join(KMS, f), 'utf8').matchAll(/import\s*\{([^}]*)\}\s*from\s*'(?:\.\.\/)+show-rule\/src\/([a-z-]+\.mjs)'/g)) {
      for (const part of m[1].split(',').map((s) => s.trim()).filter(Boolean)) wanted.push({ from: f, file: m[2], name: part.split(/\s+as\s+/)[0] });
    }
  }
  assert.ok(wanted.length > 5, 'the library imports from the show rule');
  const missing = [];
  for (const w of wanted) {
    const own = byName.has(w.file) ? await import(join(HERE, 'src', w.file)) : null;
    if (!(w.name in index) && !(own && w.name in own)) missing.push(`${w.name} (${w.file}, imported by ${w.from})`);
  }
  assert.deepEqual(missing, []);
});
