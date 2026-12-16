// NEVER MERGE: the proof's floor check. The installed show rule (0.1.1's proof installs 0.1.0's file AS PUBLISHED) carries
// the floor's lists and record map as of the org-os commit its README names. That commit must be one this run's tip
// descends from (a commit a reader can find, on the line this proves), both floor copies' first lines must name it, and
// the copies must be deep-equal to toolkit-framework's AT THE TIP, value by value (a function by its source text): if the
// floor has moved since the show rule was published, this is red and the show rule needs its own release.
// Usage: node floor-equal.mjs <checkout root> <group node_modules> <the tip this proves>
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const [repo, nm, tip] = process.argv.slice(2);
if (!repo || !nm || !/^[0-9a-f]{40}$/.test(tip ?? '')) throw new Error('usage: floor-equal.mjs <checkout root> <group node_modules> <tip>');
const shown = (mod) => Object.fromEntries(Object.entries(mod).map(([k, v]) => [k, typeof v === 'function' ? `function ${String(v)}` : v]));

const readme = readFileSync(join(nm, '@org-os/show-rule/README.md'), 'utf8');
const stamp = readme.match(/built from org-os commit `([0-9a-f]{40})`/)?.[1];
assert.ok(stamp, 'the installed show rule\'s README names the commit it was built from');
try { execFileSync('git', ['-C', repo, 'cat-file', '-e', `${stamp}^{commit}`]); } catch { assert.fail(`the installed show rule names ${stamp}, which this clone does not hold (a shallow clone?): fetch the whole history`); }
try { execFileSync('git', ['-C', repo, 'merge-base', '--is-ancestor', stamp, tip]); } catch { assert.fail(`the installed show rule names ${stamp}, which ${tip} does not descend from`); }
console.log(`the installed show rule was built at ${stamp.slice(0, 8)}, which the tip ${tip.slice(0, 8)} descends from`);

for (const f of ['floor-lists.mjs', 'record-map.mjs']) {
  const installed = join(nm, '@org-os/show-rule/floor', f);
  const home = join(repo, 'packages/toolkit-framework/src', f);
  const first = readFileSync(installed, 'utf8').split('\n')[0];
  assert.ok(first.includes(`org-os commit ${stamp};`), `${f}: the copy's first line names ${stamp}: ${first}`);
  const a = await import(pathToFileURL(installed).href), b = await import(pathToFileURL(home).href);
  assert.deepEqual(Object.keys(a).sort(), Object.keys(b).sort(), `${f}: the same names`);
  assert.deepEqual(shown(a), shown(b), `${f}: the same values`);
  console.log(`${f}: ${Object.keys(a).length} names, deep-equal to toolkit-framework's at the tip ${tip.slice(0, 8)}`);
}
