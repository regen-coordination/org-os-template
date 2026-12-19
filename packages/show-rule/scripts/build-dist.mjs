// packages/show-rule/scripts/build-dist.mjs — the published @org-os/show-rule, written into dist/ (portals 0.1.0, B2 step 3;
// PORTALS-0.1.0-READINESS.md, the second amendment, point 1: three packages, no floor package).
//
// Nothing in the source moves. The floor's two files stay in toolkit-framework, where kms, the Hub's image and every
// library read them; the show rule reaches them through its one seam, src/floor.mjs, by path. Both files import nothing,
// so the published show rule carries them: this build copies them into dist/floor/, each with a first line naming the
// commit it was copied at, and writes dist/floor.mjs with the two paths pointing there. One home in source, and the
// published copy is an output, as a compiled file is. Every other source file goes in as it is, with its types; the two
// files the package exports without a hand-written type file (leave-off, private-fields) get one from their JSDoc,
// written by TypeScript. The build refuses, and says why, when the floor's files import anything, when any other file
// leaves the folder, or when the two files differ from the commit it would name.
//
// The source package file stays private with its exports on src/, so the Hub never sees built files. `npm pack ./dist`
// or `npm publish ./dist`, never this folder. Run: `npm run build:dist` here (a folder as the one argument builds there
// instead; it must be new or empty). DIST_COMMIT in the environment names the commit (see below); else it is HEAD.
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const VERSION = '0.3.0';
const HERE = fileURLToPath(new URL('../', import.meta.url));
const SRC = join(HERE, 'src');
const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const DIST = process.argv[2] ? process.argv[2] : join(HERE, 'dist');
const source = JSON.parse(readFileSync(join(HERE, 'package.json'), 'utf8'));

/** The floor's two files, by the path the seam names them, and where the published package keeps them. */
const FLOOR = { '../../toolkit-framework/src/floor-lists.mjs': 'floor-lists.mjs', '../../toolkit-framework/src/record-map.mjs': 'record-map.mjs' };
/** Every module specifier a file names: static imports and re-exports, dynamic imports, require. */
const specifiers = (text) => [...text.matchAll(/(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+|\brequire\s*\(\s*)(['"])([^'"]+)\1/g)].map((m) => m[2]);
const fail = (why) => { throw new Error(`show-rule dist: ${why}`); };

// 1. What the published JavaScript is made of: the show rule's own files, and the floor's two, which must be leaves.
const own = readdirSync(SRC).filter((f) => f.endsWith('.mjs') || f.endsWith('.d.mts')).sort();
for (const f of own) {
  const away = specifiers(readFileSync(join(SRC, f), 'utf8')).filter((s) => !s.startsWith('./'));
  if (f === 'floor.mjs') { if (away.sort().join() !== Object.keys(FLOOR).sort().join()) fail(`src/floor.mjs names ${away.join(', ')}, not the floor's two files`); }
  else if (away.length > 0) fail(`src/${f} imports ${away.join(', ')}: only floor.mjs may leave the folder`);
}
for (const path of Object.keys(FLOOR)) {
  const names = specifiers(readFileSync(join(SRC, path), 'utf8'));
  if (names.length > 0) fail(`${path.slice(6)} imports ${names.join(', ')}: the floor's files must be leaves to be carried (stop and say)`);
}

// 2. The commit the floor's files are copied at, and nothing changed in them since it.
const git = (...args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' }).trim();
// DIST_COMMIT, when set, names the commit instead of HEAD: a proof that runs on a commit of its own above the one it proves
// (a never-merge branch) builds with the commit it proves, which is the one a reader can find. That commit must hold the
// show rule's source and the floor's two files exactly as this tree has them.
const floorPaths = Object.keys(FLOOR).map((p) => `packages/${p.slice('../../'.length)}`);
const given = process.env.DIST_COMMIT;
let COMMIT;
if (given) {
  if (!/^[0-9a-f]{40}$/.test(given)) fail(`DIST_COMMIT must be a whole commit id (40 hex characters), not ${JSON.stringify(given)}`);
  try { git('cat-file', '-e', `${given}^{commit}`); } catch { fail(`DIST_COMMIT ${given} is not a commit here`); }
  const held = ['packages/show-rule/src', ...floorPaths];
  try { git('diff', '--quiet', given, '--', ...held); } catch { fail(`the show rule's source or the floor's files differ from DIST_COMMIT ${given}: it is not the commit this build carries`); }
  if (git('status', '--porcelain', '--', ...held) !== '') fail(`files under ${held.join(', ')} are not committed: DIST_COMMIT ${given} cannot name them`);
  COMMIT = given;
} else {
  COMMIT = git('rev-parse', 'HEAD');
  if (git('status', '--porcelain', '--', ...floorPaths) !== '') fail(`${floorPaths.join(' and ')} differ from ${COMMIT}: commit them first, so the commit named is what is carried`);
}

// 3. The folder.
if (process.argv[2]) { if (existsSync(DIST) && readdirSync(DIST).length > 0) fail(`${DIST} is not empty`); }
else rmSync(DIST, { recursive: true, force: true });
mkdirSync(join(DIST, 'floor'), { recursive: true });

const stamp = (what) => `// ${what} Copied into @org-os/show-rule ${VERSION} by its dist build from org-os commit ${COMMIT}; its home is packages/toolkit-framework/src/.\n`;
for (const f of own) {
  if (f === 'floor.mjs') continue;
  copyFileSync(join(SRC, f), join(DIST, f));
}
let seam = readFileSync(join(SRC, 'floor.mjs'), 'utf8');
for (const [path, file] of Object.entries(FLOOR)) {
  seam = seam.replace(`'${path}'`, `'./floor/${file}'`);
  writeFileSync(join(DIST, 'floor', file), stamp(`The floor's ${file}, unchanged below this line.`) + readFileSync(join(SRC, path), 'utf8'));
}
writeFileSync(join(DIST, 'floor.mjs'), `// Written by the dist build: the seam's two paths lead to ./floor/, the floor's files as of org-os commit ${COMMIT}.\n${seam}`);

// 4. Types for the exported files that have none written by hand, from their JSDoc.
const exported = Object.values(source.exports).map((p) => p.replace(/^\.\/src\//, ''));
const untyped = exported.filter((f) => !own.includes(f.replace(/\.mjs$/, '.d.mts')));
if (untyped.length > 0) {
  const tsc = createRequire(import.meta.url).resolve('typescript/bin/tsc');
  const out = mkdtempSync(join(tmpdir(), 'show-rule-dts-'));
  try {
    execFileSync(process.execPath, [tsc, '--allowJs', '--declaration', '--emitDeclarationOnly', '--strict', '--skipLibCheck',
      '--module', 'nodenext', '--moduleResolution', 'nodenext', '--target', 'es2022', '--outDir', out, ...untyped.map((f) => join(SRC, f))], { stdio: 'pipe' });
    for (const f of untyped) copyFileSync(join(out, f.replace(/\.mjs$/, '.d.mts')), join(DIST, f.replace(/\.mjs$/, '.d.mts')));
  } finally { rmSync(out, { recursive: true, force: true }); }
}

// 5. The README (the source's, and the commit), the LICENSE, the published package file.
const readme = readFileSync(join(HERE, 'README.md'), 'utf8').replace(/\s*$/, '\n');
writeFileSync(join(DIST, 'README.md'), `${readme}\nThis copy was built from org-os commit \`${COMMIT}\`: the floor's lists and the editions' record map inside it\n(\`floor/floor-lists.mjs\`, \`floor/record-map.mjs\`) are generated from toolkit-framework at that commit.\n`);
copyFileSync(join(ROOT, 'LICENSE'), join(DIST, 'LICENSE'));

const entry = (file) => ({ types: `./${file.replace(/\.mjs$/, '.d.mts')}`, default: `./${file}` });
const pkg = {
  name: source.name,
  version: VERSION,
  description: source.description,
  license: 'MIT',
  type: 'module',
  engines: { node: '>=22.13.0' },
  exports: Object.fromEntries(Object.entries(source.exports).map(([k, p]) => [k, entry(p.replace(/^\.\/src\//, ''))])),
  files: ['*.mjs', '*.d.mts', 'floor/'],
  repository: { type: 'git', url: 'git+https://github.com/regen-coordination/org-os-template.git', directory: 'packages/show-rule' },
};
writeFileSync(join(DIST, 'package.json'), `${JSON.stringify(pkg, null, 2)}\n`);
console.log(`dist/: ${pkg.name}@${pkg.version}, the floor's files as of ${COMMIT.slice(0, 8)}`);
