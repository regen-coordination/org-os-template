// NEVER MERGE: '@org-os/portals/browser', imported from the INSTALLED package as a bundler for the browser resolves it
// (the 'browser' condition and not 'node': browser-hooks.mjs), loads no Node builtin: every module loaded is recorded (browser-loaded.mjs) and none may be a
// `node:` module or a builtin required by CommonJS. Under Node's own conditions what loads is reported, not held.
// Usage: node browser-check.mjs <the group's folder (where the three are installed)> <a scratch folder>
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [group, work] = process.argv.slice(2);
if (!group || !work) throw new Error('usage: browser-check.mjs <group folder> <scratch folder>');
mkdirSync(work, { recursive: true });
const PRELOAD = new URL('./browser-loaded.mjs', import.meta.url).pathname;
const WANT = ['buildInMemory', 'browserReader', 'hostRefusal', 'drawWall', 'drawBoard', 'parseWallConfig', 'isWallFile', 'buildWall', 'buildParts', 'WORDS', 'wordsOf', 'peopleOfNames', 'titleRuleOf', 'pageProblemsOf', 'fillStarter', 'starterFileOf', 'WRITTEN', 'PortalConfigError', 'sha256', 'didDocUrl'];
// React's browser build keeps a MessageChannel open (its scheduler), which keeps Node running though a browser minds it
// not: the child ends itself once the import is done and its exports are said.
const CODE = `const m = await import('@org-os/portals/browser'); console.log(JSON.stringify(Object.keys(m).sort())); process.exit(0);`;

function loaded(conditions) {
  const log = join(work, `loaded-${conditions ? 'browser' : 'node'}.txt`);
  writeFileSync(log, '');
  const out = execFileSync(process.execPath, ['--import', PRELOAD, '--input-type=module', '-e', CODE], { cwd: group, env: { ...process.env, BROWSER_LOG: log, BROWSER_CONDITIONS: conditions ? '1' : '', NODE_OPTIONS: '' }, encoding: 'utf8' });
  const lines = readFileSync(log, 'utf8').split('\n').filter(Boolean);
  const builtins = [...new Set(lines.filter(l => l.startsWith('esm node:') || l.startsWith('cjs-builtin ')).map(l => l.replace(/^esm |^cjs-builtin /, '')))].sort();
  const files = [...new Set(lines.map(l => l.match(/^esm (file:\/\/\S+)/)?.[1] ?? l.match(/^cjs (\S+) from/)?.[1]).filter(Boolean))];
  return { exports: JSON.parse(out.trim().split('\n').at(-1)), builtins, lines, files };
}

const b = loaded(true);
const entry = b.lines.find(l => l.startsWith('esm ') && l.includes('/node_modules/@org-os/portals/') && l.endsWith('/browser.js'));
assert.ok(entry, `the entry was resolved in the installed package (${join(group, 'node_modules/@org-os/portals')})`);
assert.ok(entry.startsWith(`esm file://${join(group, 'node_modules/@org-os/portals/')}`), `the entry is the installed one: ${entry}`);
for (const n of WANT) assert.ok(b.exports.includes(n), `the browser entry exports ${n}`);
const byPackage = {};
for (const l of b.lines.filter(l => l.startsWith('esm file://'))) { const m = l.match(/node_modules\/((?:@[^/]+\/)?[^/]+)\//); if (m) byPackage[m[1]] = (byPackage[m[1]] ?? 0) + 1; }
console.log(`resolved for the browser (the 'browser' condition, not 'node'): the installed entry ${entry.slice(4)}; ${b.exports.length} exports; modules loaded by package: ${JSON.stringify(byPackage)}; CommonJS requires: ${b.lines.filter(l => l.startsWith('cjs ')).length}`);
if (b.builtins.length) { console.log(`NODE BUILTINS LOADED by the browser entry: ${b.builtins.join(', ')}`); for (const l of b.lines) console.log(`  ${l}`); process.exit(1); }
console.log('no Node builtin loaded: not by an import, not by a require');
// Every path the installed package exports resolves to a file it holds: the code, and the assets and starters a website
// takes by their own paths (0.2.0, item 6).
const { createRequire } = await import('node:module');
const { existsSync } = await import('node:fs');
const req = createRequire(join(group, 'package.json'));
const exportsOf = JSON.parse(readFileSync(join(group, 'node_modules/@org-os/portals/package.json'), 'utf8')).exports;
const paths = Object.keys(exportsOf);
for (const k of paths) { const f = req.resolve(`@org-os/portals${k === '.' ? '' : k.slice(1)}`); assert.ok(existsSync(f) && f.startsWith(join(group, 'node_modules/@org-os/portals/')), `${k} resolves in the installed package`); }
const kinds = { assets: paths.filter((k) => k.startsWith('./assets/')).length, starters: paths.filter((k) => k.startsWith('./starters/')).length };
assert.ok(kinds.starters >= 6 && kinds.assets > 0, `the assets and starters are exported: ${JSON.stringify(kinds)}`);
console.log(`every one of the ${paths.length} exported paths resolves to a file of the installed package (assets ${kinds.assets}, starters ${kinds.starters})`);
const n = loaded(false);
console.log(`(reported only) under Node's own conditions the same import loads these builtins: ${n.builtins.join(', ') || 'none'}`);
