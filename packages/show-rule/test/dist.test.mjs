// packages/show-rule/test/dist.test.mjs — the published show rule as its dist build writes it (portals 0.1.0, B2 step 3).
// The build runs once into a new folder under the system's temporary folder. Its files are the source's, byte for byte,
// except the seam, whose two paths lead to its own copy of the floor's two files; those are toolkit-framework's, byte for
// byte below the one line that names the commit; and what each exported name gives is what the source gives.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = fileURLToPath(new URL('../', import.meta.url));
const TOOLKIT = fileURLToPath(new URL('../../toolkit-framework/src/', import.meta.url));
const source = JSON.parse(readFileSync(join(HERE, 'package.json'), 'utf8'));
const FLOOR = ['floor-lists.mjs', 'record-map.mjs'];
const COMMIT = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: HERE, encoding: 'utf8' }).trim();

let base, out;
before(() => {
  base = mkdtempSync(join(tmpdir(), 'show-rule-dist-'));
  out = join(base, 'dist');
  // HEAD's build: DIST_COMMIT, if the environment has one, is cleared (its own tests are below).
  execFileSync(process.execPath, [join(HERE, 'scripts/build-dist.mjs'), out], { stdio: 'pipe', env: { ...process.env, DIST_COMMIT: '' } });
});
after(() => rmSync(base, { recursive: true, force: true }));

const read = (...p) => readFileSync(join(...p), 'utf8');
/** What a module gives, with functions by name only: two loads of one file give equal values but not the same functions. */
const values = (mod) => Object.fromEntries(Object.entries(mod).map(([k, v]) => [k, typeof v === 'function' ? `function ${v.name}` : v]));

test('dist: the source\'s files, the floor\'s two under floor/, the LICENSE, a README and the package file; nothing else', () => {
  const src = readdirSync(join(HERE, 'src')).filter((f) => /\.(mjs|d\.mts)$/.test(f));
  const want = [...new Set([...src, 'leave-off.d.mts', 'private-fields.d.mts', 'LICENSE', 'README.md', 'package.json'])].sort();
  assert.deepEqual(readdirSync(out).filter((f) => f !== 'floor').sort(), want);
  assert.deepEqual(readdirSync(join(out, 'floor')).sort(), FLOOR);
  for (const f of src.filter((f) => f !== 'floor.mjs')) assert.equal(read(out, f), read(HERE, 'src', f), f);
});

test('dist: the seam is the source\'s, its two paths leading to ./floor/, and nothing in dist leaves the folder', () => {
  const seam = read(out, 'floor.mjs');
  const want = read(HERE, 'src/floor.mjs')
    .replace("'../../toolkit-framework/src/floor-lists.mjs'", "'./floor/floor-lists.mjs'")
    .replace("'../../toolkit-framework/src/record-map.mjs'", "'./floor/record-map.mjs'");
  assert.equal(seam.slice(seam.indexOf('\n') + 1), want);
  assert.match(seam.split('\n')[0], new RegExp(`org-os commit ${COMMIT}`));
  for (const f of readdirSync(out).filter((f) => f.endsWith('.mjs'))) {
    for (const m of read(out, f).matchAll(/\bfrom\s*(['"])([^'"]+)\1/g)) assert.match(m[2], /^\.\//, `${f} imports ${m[2]}`);
  }
});

test('dist: the floor\'s two files are toolkit-framework\'s, byte for byte below the line naming the commit, and import nothing', () => {
  for (const f of FLOOR) {
    const text = read(out, 'floor', f);
    const [first, ...rest] = text.split('\n');
    assert.match(first, new RegExp(`^// .*org-os commit ${COMMIT}; its home is packages/toolkit-framework/src/\\.$`));
    assert.equal(rest.join('\n'), read(TOOLKIT, f), f);
    assert.doesNotMatch(rest.join('\n'), /\bfrom\s*['"]|\bimport\s*\(/, `${f} imports nothing`);
  }
});

test('dist: the floor carried is deep-equal to toolkit-framework\'s, value by value', async () => {
  for (const f of FLOOR) {
    const carried = await import(pathToFileURL(join(out, 'floor', f)).href);
    const home = await import(pathToFileURL(join(TOOLKIT, f)).href);
    assert.deepEqual(Object.keys(carried).sort(), Object.keys(home).sort(), f);
    assert.deepEqual(values(carried), values(home), f);
  }
});

test('dist: each exported path gives the names and values the source gives', async () => {
  for (const [part, file] of Object.entries(source.exports)) {
    const built = await import(pathToFileURL(join(out, file.replace(/^\.\/src\//, ''))).href);
    const src = await import(pathToFileURL(join(HERE, file)).href);
    assert.deepEqual(Object.keys(built).sort(), Object.keys(src).sort(), part);
    assert.deepEqual(values(built), values(src), part);
  }
});

test('dist: the published package file: 0.5.0 (a page may draw a group\'s posts, photo galleries, books, reading lists and datasets), MIT, not private, no dependencies, exports to the built files and their types', () => {
  const pkg = JSON.parse(read(out, 'package.json'));
  assert.equal(pkg.name, '@org-os/show-rule');
  assert.equal(pkg.version, '0.5.0');
  assert.equal(pkg.license, 'MIT');
  assert.equal(pkg.type, 'module');
  assert.equal(pkg.private, undefined);
  assert.equal(pkg.publishConfig, undefined);
  assert.equal(pkg.dependencies, undefined);
  assert.deepEqual(pkg.engines, { node: '>=22.13.0' });
  assert.deepEqual(Object.keys(pkg.exports), Object.keys(source.exports));
  for (const [part, file] of Object.entries(source.exports)) {
    const name = file.replace(/^\.\/src\//, '');
    assert.deepEqual(pkg.exports[part], { types: `./${name.replace(/\.mjs$/, '.d.mts')}`, default: `./${name}` }, part);
  }
  assert.match(read(out, 'LICENSE'), /^MIT License/);
  assert.match(read(out, 'README.md'), new RegExp(`built from org-os commit \`${COMMIT}\`[\\s\\S]*generated from toolkit-framework at that commit`));
});

test('dist: the source package file stays private, its exports on src/', () => {
  assert.equal(source.private, true);
  for (const file of Object.values(source.exports)) assert.match(file, /^\.\/src\//);
});

test('dist: the type files check, strictly, with nothing skipped', () => {
  const tsc = createRequire(import.meta.url).resolve('typescript/bin/tsc');
  const types = readdirSync(out).filter((f) => f.endsWith('.d.mts')).map((f) => join(out, f));
  execFileSync(process.execPath, [tsc, '--noEmit', '--strict', '--module', 'nodenext', '--moduleResolution', 'nodenext', '--target', 'es2022', ...types], { stdio: 'pipe' });
});

// DIST_COMMIT: a proof on a never-merge commit above the dist tip builds with the tip's id, the commit a reader can find.
const HELD = ['packages/show-rule/src', 'packages/toolkit-framework/src/floor-lists.mjs', 'packages/toolkit-framework/src/record-map.mjs'];
const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const lastTouching = () => execFileSync('git', ['log', '-1', '--format=%H', '--', ...HELD], { cwd: ROOT, encoding: 'utf8' }).trim();
const buildWith = (commit, into) => execFileSync(process.execPath, [join(HERE, 'scripts/build-dist.mjs'), into], { stdio: 'pipe', env: { ...process.env, DIST_COMMIT: commit } });

test('dist: DIST_COMMIT names the commit, in the README and both floor copies, when it holds this source and the floor as they are', (t) => {
  const commit = lastTouching();
  assert.match(commit, /^[0-9a-f]{40}$/);
  const into = join(base, 'dist-given');
  buildWith(commit, into);
  assert.match(read(into, 'README.md'), new RegExp(`built from org-os commit \`${commit}\``));
  for (const f of FLOOR) assert.match(read(into, 'floor', f).split('\n')[0], new RegExp(`org-os commit ${commit};`));
  assert.match(read(into, 'floor.mjs').split('\n')[0], new RegExp(`org-os commit ${commit}\\.$`));
  for (const f of readdirSync(into).filter((f) => f.endsWith('.mjs') && f !== 'floor.mjs')) assert.equal(read(into, f), read(out, f), f);
});

test('dist: DIST_COMMIT is refused when it is not a whole commit id, or when the source or the floor differ there', () => {
  assert.throws(() => buildWith('f718e242', join(base, 'dist-short')), /whole commit id/);
  const before = execFileSync('git', ['rev-parse', `${lastTouching()}~1`], { cwd: ROOT, encoding: 'utf8' }).trim();
  assert.throws(() => buildWith(before, join(base, 'dist-before')), /differ from DIST_COMMIT/);
});

// p7D, "THE SHOW RULE'S TEXT, RULED" (20 Dec 2026): a name the README promises is a name the file gives. Every name the
// README writes in backticks that some module of the source exports must be importable from the built package (its index,
// or a path its package file exports), in code and in that path's type file, so a name the text promises and the file
// lacks fails here (NOTE_KINDS, missing from 0.3.0's first file).
test('dist: every exported name the README writes can be imported from the built package, in code and in its type file', async () => {
  const readme = read(out, 'README.md');
  const written = new Set([...readme.matchAll(/`([A-Za-z_$][\w$]*)/g)].map((m) => m[1]));
  const exportedSomewhere = new Set();
  for (const f of readdirSync(join(HERE, 'src')).filter((f) => f.endsWith('.mjs'))) {
    for (const k of Object.keys(await import(pathToFileURL(join(HERE, 'src', f)).href))) exportedSomewhere.add(k);
  }
  const promised = [...written].filter((n) => exportedSomewhere.has(n)).sort();
  assert.ok(promised.length >= 10, `the README names ${promised.length} exported names`);
  const pkg = JSON.parse(read(out, 'package.json'));
  const paths = Object.values(pkg.exports).map((e) => ({ code: e.default ?? e.import, types: e.types }));
  assert.ok(paths.length > 0 && paths.every((p) => p.code && p.types), 'each exported path names its code and its types');
  const mods = await Promise.all(paths.map(async (p) => ({ mod: await import(pathToFileURL(join(out, p.code)).href), types: read(out, p.types) })));
  const word = (n) => new RegExp(`\\b${n.replace(/\$/g, '\\$')}\\b`);
  const missing = promised.filter((n) => !mods.some((m) => n in m.mod));
  const untyped = promised.filter((n) => !mods.some((m) => n in m.mod && word(n).test(m.types)));
  assert.deepEqual(missing, [], 'named in the README, not exported by any path of the built package');
  assert.deepEqual(untyped, [], 'named in the README, not in the type file of the path that exports it');
});
