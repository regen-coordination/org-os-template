// NEVER MERGE: P8's floor check. The installed show rule's floor lists and record map are deep-equal to toolkit-framework's
// at the commit the workflow runs on, value by value (a function by its source text), and each copy's first line names
// that commit. Usage: node floor-equal.mjs <checkout root> <group node_modules> <commit>
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const [repo, nm, commit] = process.argv.slice(2);
if (!repo || !nm || !/^[0-9a-f]{40}$/.test(commit ?? '')) throw new Error('usage: floor-equal.mjs <checkout root> <group node_modules> <commit>');
const shown = (mod) => Object.fromEntries(Object.entries(mod).map(([k, v]) => [k, typeof v === 'function' ? `function ${String(v)}` : v]));

for (const f of ['floor-lists.mjs', 'record-map.mjs']) {
  const installed = join(nm, '@org-os/show-rule/floor', f);
  const home = join(repo, 'packages/toolkit-framework/src', f);
  const first = readFileSync(installed, 'utf8').split('\n')[0];
  assert.ok(first.includes(`org-os commit ${commit}`), `${f}: the copy's first line names ${commit}: ${first}`);
  const a = await import(pathToFileURL(installed).href), b = await import(pathToFileURL(home).href);
  assert.deepEqual(Object.keys(a).sort(), Object.keys(b).sort(), `${f}: the same names`);
  assert.deepEqual(shown(a), shown(b), `${f}: the same values`);
  console.log(`${f}: ${Object.keys(a).length} names, deep-equal to toolkit-framework's at ${commit.slice(0, 8)}`);
}
