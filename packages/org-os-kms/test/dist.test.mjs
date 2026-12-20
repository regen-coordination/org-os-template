// packages/org-os-kms/test/dist.test.mjs — the published library as its dist build writes it (L4; p7D's 'THE L4 LINE,
// RULED' and "L4's BUILD-DIST, RULED", 19 Dec 2026). The build runs once into a new folder under the system's temporary
// folder. Its own files are the source's, but for the paths that reached a sibling; the carried packages are the commit's,
// byte for byte, each with its LICENSE and a CARRIED.md; nothing it ships names a module outside it other than node:*,
// js-yaml and the two companions; a pack it does not carry refuses in one sentence; and, run from the built folder with the
// carried pack, a need's contact_route is in no file it writes. Invented names and hosts only.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import yaml from 'js-yaml';
import { ASKS, PACK, VERSION, carriedPathsOf, namesIn } from '../scripts/build-dist.mjs';

const HERE = fileURLToPath(new URL('../', import.meta.url));
const PACKAGES = resolve(HERE, '..');
const ROOT = resolve(PACKAGES, '..');
const COMMIT = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: HERE, encoding: 'utf8' }).trim();
const BUILD = join(HERE, 'scripts', 'build-dist.mjs');

let base, out;
before(() => {
  base = mkdtempSync(join(tmpdir(), 'kms-dist-'));
  out = join(base, 'dist');
  execFileSync(process.execPath, [BUILD, out], { stdio: 'pipe', env: { ...process.env, DIST_COMMIT: '' } });
  // What an install gives the built folder by name, here from the tree: the two companions and js-yaml.
  mkdirSync(join(base, 'node_modules', '@org-os'), { recursive: true });
  symlinkSync(join(PACKAGES, 'show-rule'), join(base, 'node_modules', '@org-os', 'show-rule'));
  symlinkSync(join(PACKAGES, 'atproto-core'), join(base, 'node_modules', '@org-os', 'atproto-core'));
  symlinkSync(dirname(fileURLToPath(import.meta.resolve('js-yaml/package.json'))), join(base, 'node_modules', 'js-yaml'));
});
after(() => rmSync(base, { recursive: true, force: true }));

const files = (dir) => readdirSync(dir, { recursive: true }).map(String).filter((f) => statSync(join(dir, f)).isFile()).sort();
const load = (rel) => import(pathToFileURL(join(out, rel)).href);

test('dist: the published package file: @org-os/kms 0.3.0, MIT, not private, its bin, asking the show rule ^0.3.0, the core ^0.1.0 and js-yaml by name', () => {
  const pkg = JSON.parse(readFileSync(join(out, 'package.json'), 'utf8'));
  assert.equal(pkg.name, '@org-os/kms');
  assert.equal(pkg.version, VERSION);
  assert.equal(VERSION, '0.3.0');
  assert.equal(pkg.license, 'MIT');
  assert.equal(pkg.private, undefined);
  assert.equal(pkg.type, 'module');
  assert.deepEqual(pkg.bin, { 'org-os-kms': './src/cli.mjs' });
  assert.deepEqual(pkg.dependencies, { '@org-os/show-rule': '^0.3.0', '@org-os/atproto-core': '^0.1.0', 'js-yaml': '^4.1.0' });
  assert.deepEqual(pkg.dependencies, ASKS);
  assert.deepEqual(pkg.files, ['src/', 'profile/', 'assets/', 'carried/']);
  assert.ok(readFileSync(join(out, 'LICENSE'), 'utf8').startsWith('MIT License'));
  assert.match(readFileSync(join(out, 'README.md'), 'utf8'), new RegExp(`Built from org-os commit \`${COMMIT}\``));
});

test('dist: nothing it ships names a module outside it, other than node:*, js-yaml and the two companions', () => {
  const allowed = (s) => s.startsWith('node:') || Object.keys(ASKS).includes(s) || s === '@org-os/show-rule/leave-off' || s === '@org-os/show-rule/private-fields';
  const bad = [];
  for (const f of files(out).filter((f) => f.endsWith('.mjs'))) {
    for (const s of namesIn(readFileSync(join(out, f), 'utf8'))) {
      if (!s.startsWith('.')) { if (!allowed(s)) bad.push(`${f}: ${s}`); continue; }
      const to = resolve(dirname(join(out, f)), s);
      if (!to.startsWith(out + sep)) bad.push(`${f}: ${s}`);
      else try { statSync(to); } catch { bad.push(`${f}: ${s} (missing)`); }
    }
  }
  assert.deepEqual(bad, []);
});

test('dist: the library\'s own files are the source\'s, but for the paths that reached a sibling', () => {
  const src = files(join(HERE, 'src'));
  assert.deepEqual(files(join(out, 'src')), src);
  for (const dir of ['profile', 'assets']) for (const f of files(join(HERE, dir))) assert.ok(readFileSync(join(out, dir, f)).equals(readFileSync(join(HERE, dir, f))), `${dir}/${f}`);
  let changed = 0;
  for (const f of src) {
    const a = readFileSync(join(HERE, 'src', f), 'utf8'); const b = readFileSync(join(out, 'src', f), 'utf8');
    if (a === b) continue;
    changed += 1;
    // A changed file differs only where it names a module or a path beside itself (and extensions.mjs's three exact lines).
    const strip = (t) => t.replace(/(['"])[^'"\n]*\1/g, '""');
    if (f !== 'extensions.mjs') assert.equal(strip(b), strip(a), `src/${f} changes only its specifiers`);
  }
  assert.ok(changed >= 10, `the files that reached a sibling were rewritten (${changed})`);
});

test('dist: the carried packages are the commit\'s, byte for byte, each with the LICENSE and a CARRIED.md naming the commit', () => {
  const carried = { 'toolkit-framework': ['src', 'schemas'], 'org-os-federation-map': ['src'], [`packs/${PACK}`]: ['lexicons', 'profile', 'schemas', 'src', 'pack.yaml', 'README.md'] };
  assert.deepEqual(readdirSync(join(out, 'carried')).sort(), ['org-os-federation-map', 'packs', 'toolkit-framework']);
  assert.deepEqual(readdirSync(join(out, 'carried', 'packs')), [PACK], 'one pack, and not org-os-territory');
  for (const [to, trees] of Object.entries(carried)) {
    const from = join(PACKAGES, to.replace(/^packs\//, ''));
    for (const t of trees) {
      const abs = join(from, t);
      for (const f of statSync(abs).isDirectory() ? files(abs).map((f) => join(t, f)) : [t]) {
        const path = relative(ROOT, join(from, f)).split(sep).join('/');
        const atCommit = execFileSync('git', ['show', `${COMMIT}:${path}`], { cwd: ROOT, maxBuffer: 1 << 28 });
        assert.ok(readFileSync(join(out, 'carried', to, f)).equals(atCommit), `${to}/${f}`);
      }
    }
    assert.ok(readFileSync(join(out, 'carried', to, 'LICENSE'), 'utf8').startsWith('MIT License'), `${to}: LICENSE`);
    assert.match(readFileSync(join(out, 'carried', to, 'CARRIED.md'), 'utf8'), new RegExp(`from org-os commit \`${COMMIT}\``), `${to}: CARRIED.md`);
  }
  assert.ok(!readFileSync(join(out, 'README.md'), 'utf8').includes('territory'), 'org-os-territory is not named');
});

// LIB6 F3 (p7D, 'LIB6, RULED'): every LICENSE the build copies, the root's and each carried folder's, is the commit's, held
// like the rest: the root LICENSE is among the paths the build holds, and each copy is the commit's bytes.
test('dist: every LICENSE it copies is held to the commit, the root\'s and each carried folder\'s', () => {
  assert.ok(carriedPathsOf().includes('LICENSE'), 'the root LICENSE is held to the commit with the carried paths');
  const atCommit = execFileSync('git', ['show', `${COMMIT}:LICENSE`], { cwd: ROOT });
  const copies = ['LICENSE', ...['toolkit-framework', 'org-os-federation-map', `packs/${PACK}`].map((c) => `carried/${c}/LICENSE`)];
  for (const c of copies) assert.ok(readFileSync(join(out, c)).equals(atCommit), c);
});

// LIB6 F4 (p7D, 'LIB6, RULED'): a tree the build names, absent from the worktree, is refused in one sentence naming it,
// never dropped (the build filtered named trees by existsSync, so CARRIED.md listed a tree it did not carry).
test('dist: a named tree absent from the worktree is refused in one sentence naming it', async () => {
  const { treesOf } = await import('../scripts/build-dist.mjs');
  const root = mkdtempSync(join(tmpdir(), 'kms-dist-trees-'));
  try {
    mkdirSync(join(root, 'packages', 'a-pack', 'src'), { recursive: true });
    assert.deepEqual(treesOf([{ from: 'a-pack', trees: ['src'] }], root), ['packages/a-pack/src']);
    assert.throws(() => treesOf([{ from: 'a-pack', trees: ['src', 'dist/built.js'] }], root),
      (e) => /packages\/a-pack\/dist\/built\.js/.test(e.message) && /not in the worktree/.test(e.message) && !e.message.includes('\n'));
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('dist: the build refuses a commit its carried files are not', () => {
  // The commit before the carried packages last changed: one of their files differs there, so the build must not name it.
  const last = execFileSync('git', ['log', '-1', '--format=%H', '--', ...carriedPathsOf()], { cwd: ROOT, encoding: 'utf8' }).trim();
  const other = execFileSync('git', ['rev-parse', `${last}^`], { cwd: ROOT, encoding: 'utf8' }).trim();
  const tried = mkdtempSync(join(tmpdir(), 'kms-dist-refused-'));
  try {
    assert.throws(() => execFileSync(process.execPath, [BUILD, join(tried, 'dist')], { stdio: 'pipe', env: { ...process.env, DIST_COMMIT: other } }),
      (e) => String(e.stderr).includes(`a carried package differs from ${other}`));
  } finally { rmSync(tried, { recursive: true, force: true }); }
});

test('dist: the carried pack loads from the file; a pack it does not carry refuses in one sentence', async () => {
  const { loadExtensions } = await load('src/extensions.mjs');
  const [pack] = loadExtensions({ extensions: [PACK] });
  assert.equal(pack.name, PACK);
  assert.throws(() => loadExtensions({ extensions: ['org-os-territory'] }),
    { message: `extension pack "org-os-territory" is not carried: the published library carries one pack, ${PACK} (in carried/packs/), and reads no other` });
});

// The held name (p7D, 'L4 GATE PART (a), RULED', 20 Dec 2026): a release must not print it afresh. The built README, the
// profile and every source file carry neither spelling, but for the one value reports carry, kept as it is for 0.3.0 and
// named here: federate.mjs's NAMESPACE (printed by federate add and check, and in contribute's draft).
const HELD = /\bregen\s?os\b/i;
const KEPT_VALUE = "export const NAMESPACE = 'RegenOS';";
test('dist: the held name is in no text the published file shows, but for the one value it keeps', () => {
  const where = [];
  for (const f of ['README.md', ...files(join(out, 'profile')).map((f) => `profile/${f}`), ...files(join(out, 'src')).filter((f) => f.endsWith('.mjs')).map((f) => `src/${f}`)]) {
    readFileSync(join(out, f), 'utf8').split('\n').forEach((line, i) => { if (HELD.test(line) && line.trim() !== KEPT_VALUE) where.push(`${f}:${i + 1}`); });
  }
  assert.deepEqual(where, []);
  assert.ok(readFileSync(join(out, 'src', 'federate.mjs'), 'utf8').includes(KEPT_VALUE), 'the value reports carry is kept for 0.3.0');
});

// Links (p7D, 'L4 GATE PART (a), RULED' F2): a relative link in the built README points at a file the package holds;
// one that would leave it is a link to the repository at the commit the file names.
test('dist: no relative link in the built README points at a file the package does not hold', () => {
  const readme = readFileSync(join(out, 'README.md'), 'utf8');
  const away = [];
  for (const [, target] of readme.matchAll(/\]\(([^)\s]+)\)/g)) {
    if (/^[a-z][a-z0-9+.-]*:/i.test(target) || target.startsWith('#')) continue;
    const file = resolve(out, target.split('#')[0]);
    if (!file.startsWith(out + sep) || !statSync(file, { throwIfNoEntry: false })?.isFile()) away.push(target);
  }
  assert.deepEqual(away, []);
  assert.ok(readme.includes(`https://github.com/regen-coordination/org-os-template/blob/${COMMIT}/packages/org-os-kms/docs/CONNECTORS.md`), 'a link that left the package goes to the repository at the commit');
});

// Render map (p7D, 'STAGE 7b READ BY ME', 20 Dec 2026): the map's built component, a tracked file at the commit, is carried
// as it is, and the page is drawn from the built folder.
test('dist: render map html runs from the built folder with the carried component', async () => {
  const { renderMapHtml } = await load('src/render-map-html.mjs');
  const dir = mkdtempSync(join(tmpdir(), 'kms-dist-map-'));
  try {
    cpSync(join(HERE, 'test', 'fixtures', 'map', 'full'), dir, { recursive: true });
    renderMapHtml({ dir, now: '2026-12-20T00:00:00Z' });
    const html = readFileSync(join(dir, 'renders', 'federation-map.html'), 'utf8');
    assert.ok(html.includes(readFileSync(join(PACKAGES, 'org-os-federation-map', 'dist', 'federation-map.iife.js'), 'utf8').slice(0, 200)), 'the carried component is inlined');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// Every path the library builds from its own place that climbs two or more folders (p7D: name each, and fail on a new one).
// carried = it reaches a sibling the build carries, rewritten to carried/; inside = it stays in the package; data = it is a
// group's own folder, not the package's.
const CLIMBS = {
  'src/extensions.mjs': ['carried', 'carried'], // the packs folder; the framework's version
  'src/render-map-html.mjs': ['carried'], // the map's built component
  'src/house/fedmap.mjs': ['carried'], // the map's stylesheet (new URL, rewritten with the imports)
  'src/house/fonts.mjs': ['inside'], // assets/fonts
  'src/planes/role.mjs': ['data'], // a plane's canon, two folders up from the plane
};
const climbsIn = (root) => {
  const out = {};
  for (const f of files(join(root, 'src')).filter((f) => f.endsWith('.mjs'))) {
    const text = readFileSync(join(root, 'src', f), 'utf8').split('\n').filter((l) => !/^\s*(\/\/|\*)/.test(l)).join('\n');
    const n = (text.match(/['"]\.\.['"]\s*,\s*['"]\.\.['"]/g) ?? []).length + (text.match(/new URL\(\s*['"](\.\.\/){2,}(?!carried\/)/g) ?? []).length; // a path rewritten into carried/ stays inside
    if (n) out[`src/${f.split(sep).join('/')}`] = n;
  }
  return out;
};
test('dist: every path the library climbs out by is named, and in the built folder only the ones inside it or a group\'s own remain', () => {
  assert.deepEqual(climbsIn(HERE), Object.fromEntries(Object.entries(CLIMBS).map(([f, l]) => [f, l.length])),
    'a new path climbs out of the package: name it in CLIMBS and in build-dist (carried, rewritten) or refuse it');
  const kept = Object.fromEntries(Object.entries(CLIMBS).map(([f, l]) => [f, l.filter((d) => d !== 'carried').length]).filter(([, n]) => n));
  assert.deepEqual(climbsIn(out), kept);
});

// LIB6 F1/F2 (p7D, 'LIB6, RULED'): the carried packages' code is read too. A climb that reaches its own package's root
// (as many '..' as the file sits deep) stays inside the carried copy; one that goes further leaves it and is named or
// refused. Today three reach their own root, and what each reaches is in the copy; none goes further.
const CARRIED_CODE = { 'toolkit-framework': ['src'], 'org-os-federation-map': ['src', 'dist/federation-map.iife.js'], [PACK]: ['src'] };
const carriedAt = (pkg) => (pkg === PACK ? `packs/${PACK}` : pkg);
const CARRIED_CLIMBS = { // each stays inside its own carried package; the value is what it reaches there
  'toolkit-framework/src/index.mjs': 'schemas', // SCHEMA_DIR = join(here, '..', 'schemas')
  'toolkit-framework/src/cli.mjs': 'package.json', // require('../package.json'), the minimal one the build writes
  [`${PACK}/src/shared-map.mjs`]: 'lexicons', // root = join(dirname(...), '..')
};
const carriedClimbsIn = (dirOf) => {
  const found = {};
  for (const [pkg, trees] of Object.entries(CARRIED_CODE)) for (const t of trees) {
    const abs = join(dirOf(pkg), t);
    for (const f of (statSync(abs).isDirectory() ? files(abs).map((f) => join(t, f)) : [t]).filter((f) => /\.(mjs|js)$/.test(f))) {
      const depth = f.split(sep).length - 1;
      const text = readFileSync(join(dirOf(pkg), f), 'utf8').split('\n').filter((l) => !/^\s*(\/\/|\*)/.test(l)).join('\n');
      const ks = [...text.matchAll(/(?<=[(,]\s*)(?:['"]\.\.['"]\s*,\s*)*['"]\.\.['"](?=\s*[,)])/g)].map((m) => m[0].match(/\.\./g).length)
        .concat([...text.matchAll(/['"`]((?:\.\.\/)+)/g)].map((m) => m[1].length / 3));
      const reach = ks.filter((k) => k >= depth).map((k) => (k === depth ? 'inside' : 'out'));
      if (reach.length) found[`${pkg}/${f.split(sep).join('/')}`] = reach;
    }
  }
  return found;
};
test('dist: the carried packages climb only to their own root, the three named, and what each reaches is carried', () => {
  const named = Object.fromEntries(Object.keys(CARRIED_CLIMBS).map((f) => [f, ['inside']]));
  assert.deepEqual(carriedClimbsIn((pkg) => join(PACKAGES, pkg)), named,
    'a carried file climbs to or past its package root in a way not named: name it in CARRIED_CLIMBS, carry what it reaches, or refuse it');
  assert.deepEqual(carriedClimbsIn((pkg) => join(out, 'carried', carriedAt(pkg))), named);
  for (const [f, reached] of Object.entries(CARRIED_CLIMBS)) {
    const pkg = f.split('/')[0];
    assert.ok(statSync(join(out, 'carried', carriedAt(pkg), reached), { throwIfNoEntry: false }), `${f} reaches ${reached}, which the copy holds`);
  }
});

// The install proof's starters step (proof-kms-2, run 50561855481) found it: a public plane's policy (export, validate, the
// re-gate) looked for packs in its own folder's grandparent, not in carried/packs/, and refused the carried pack.
test('dist: a public plane\'s policy reads the carried pack, as the library\'s own loader does', async () => {
  const { loadCommonsPolicy } = await load('src/planes/kms-config.mjs');
  const plane = mkdtempSync(join(tmpdir(), 'kms-dist-plane-'));
  try {
    writeFileSync(join(plane, 'kms.yaml'), `instance: a-plane\nadapter: repo-data\ntarget: .\nextensions: [${PACK}]\npublish:\n  types_opt_in: [need]\n`);
    const { types } = loadCommonsPolicy({ commonsDir: plane });
    assert.ok(types.includes('need'), JSON.stringify(types));
  } finally { rmSync(plane, { recursive: true, force: true }); }
});

test('dist: run from the built folder with the carried pack, a need\'s contact_route is in no file it writes', async () => {
  const { loadKmsConfig } = await load('src/config.mjs');
  const { writeStaticSurface } = await load('src/static/surface.mjs');
  const { planPublish } = await load('src/atproto/publish.mjs');
  const dir = mkdtempSync(join(tmpdir(), 'kms-dist-need-'));
  try {
    mkdirSync(join(dir, 'data', 'kb'), { recursive: true });
    writeFileSync(join(dir, 'federation.yaml'), yaml.dump({ identity: { name: 'dist-need', type: 'PersonalNode' }, peers: [] }));
    writeFileSync(join(dir, 'kms.yaml'), yaml.dump({ instance: 'dist-need', adapter: 'repo-data', target: '.', extensions: [PACK], publish: { base_url: 'https://dist-need.example', types_opt_in: ['need'] } }));
    const ROUTE = 'ask at the Bluehollow market stall';
    const need = { id: 'n1', type: 'need', title: 'A need', public_use: 'ok-with-caveat', maturity: 'reviewed', subject: 'seeds', category: 'materials', text: 'Seeds for the spring.', status: 'open', visibility: 'public', contact_route: ROUTE };
    const items = [{ schema: 'need', ref: 'data/kb/need.yaml#n1', object: need }];
    const config = loadKmsConfig(dir);
    const surface = join(dir, 'surface');
    await writeStaticSurface({ finder: null, dir: surface, items, manifest: { version: 1, objects: {} }, config });
    const written = files(surface);
    assert.ok(written.some((f) => f.endsWith(join('need', 'n1.json'))), `the need was written (${written.join(', ')})`);
    for (const f of written) assert.ok(!readFileSync(join(surface, f), 'utf8').includes(ROUTE), `contact_route in ${f}`);
    const plan = planPublish({ items, manifest: { version: 1, objects: {} }, did: 'did:plc:distneed', authority: 'dist-need.example.kb' });
    assert.equal(plan.ok, true, JSON.stringify(plan.errors));
    assert.ok(!JSON.stringify(plan.create).includes(ROUTE), 'contact_route in the AT record');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
