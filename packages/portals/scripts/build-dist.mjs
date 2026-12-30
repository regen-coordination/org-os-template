// packages/portals/scripts/build-dist.mjs — the published @org-os/portals, written into dist/ (portals 0.1.0, B2 step 4;
// PORTALS-0.1.0-READINESS.md, P4 and P6 as amended, and the builder's point 5).
//
// Nothing in the source moves. This package's own file stays private with its exports on src/*.ts, so the Hub reads the
// source and never a built file. The build:
//   1. copies src/ (and bin/, if there is one) into a staging folder inside the engine's node_modules (so TypeScript finds what the engine's own type
//      check finds: its install, and the root's Node types), and puts each template `src/<seam>.dist.ts.in` in place of
//      `src/<seam>.ts`: the source seam names the show rule by path, the published one by name (`@org-os/show-rule/...`);
//   2. builds each `@org-os/*` package a template names (its own dist build) into the staging folder's node_modules, so
//      the published seam is type-checked against what will be published;
//   3. compiles with TypeScript (the engine's tsconfig, emitting JavaScript and declarations, rewriteRelativeImportExtensions:
//      the sources import './x.ts'), into dist/src/ (and dist/bin/, when the engine's command lives in bin/); the
//      declarations' own './x.ts' paths are written as './x.js' too;
//   4. refuses, and says why, if anything built still imports a path leaving the package, a '.ts' file, or a package the
//      published package file does not name;
//   5. copies assets/ (the fonts with their licences; the sheets without their comments, through src/css.ts as built), starters/, samples/ (the sample snapshot), WORDS.md, README.dist.md as the published README (the
//      one written for whoever installed it; this folder's README is for people working inside org-os), the repository's LICENSE (npm
//      does not take it from the root), and writes the published package file: 0.1.0, MIT, files, exports to built
//      JavaScript and types (a carried file, such as a stylesheet, as it is), bin (the source's, when it has one), dependencies by name, engines >=22.13, no publishConfig.
// `npm pack ./dist` or `npm publish ./dist`, never this folder. Run: `npm run build:dist` here (a folder as the one
// argument builds there instead; it must be new or empty).
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

// the engine's version, written in one place, src/version.ts (0.4.5): a public page's generator line carries it too
const VERSION = /export const VERSION = '(\d+\.\d+\.\d+)'/.exec(readFileSync(new URL('../src/version.ts', import.meta.url), 'utf8'))?.[1];
if (!VERSION) throw new Error('portals dist: src/version.ts holds no version');
// each companion at the version the engine asks for it by: the show rule at 0.6.0 since the engine's 0.5.0 (an entry of a people file that nobody can read stops the build; 0.5.0 since 0.4.8, a page may draw a group's galleries, which the Photos board draws since 0.4.9, and
// a group's own posts, which the News board draws; 0.4.0 since 0.4.7, a standard.site document, which the Writing board draws; 0.3.0 since 0.4.4, its leave-off rule reading a host's trailing
// dot as the same host; 0.2.1 since 0.4.2, the amount check without what cannot be seen; 0.2.0 since 0.4.0, the one
// matcher), the core still at its published 0.1.0
const OURS_VERSIONS = { '@org-os/show-rule': '0.6.0', '@org-os/atproto-core': '0.1.0' };
const HERE = fileURLToPath(new URL('../', import.meta.url));
const PACKAGES = join(HERE, '..');
const ROOT = join(PACKAGES, '..');
const DIST = process.argv[2] ? process.argv[2] : join(HERE, 'dist');
const source = JSON.parse(readFileSync(join(HERE, 'package.json'), 'utf8'));
const fail = (why) => { throw new Error(`portals dist: ${why}`); };
/** Every file under `dir`, as paths relative to it. */
const filesOf = (dir) => readdirSync(dir, { recursive: true }).map(String).filter((f) => statSync(join(dir, f)).isFile());
const requireHere = createRequire(join(HERE, 'package.json'));
const ts = requireHere('typescript');
/** Every module specifier a file names (static imports and re-exports, `import type`, dynamic imports, require), as
 *  TypeScript reads them: never a word in a string or a comment. */
const specifiers = (text) => ts.preProcessFile(text, true, true).importedFiles.map((f) => f.fileName);
/** A bare specifier's package: `@scope/name` or `name`. */
const packageOf = (s) => (s.startsWith('@') ? s.split('/').slice(0, 2) : s.split('/').slice(0, 1)).join('/');

// The folder.
if (process.argv[2]) { if (existsSync(DIST) && readdirSync(DIST).length > 0) fail(`${DIST} is not empty`); }
else rmSync(DIST, { recursive: true, force: true });
mkdirSync(DIST, { recursive: true });

const installed = join(HERE, 'node_modules');
if (!existsSync(installed)) fail('packages/portals has no install: npm ci here first');
/** The folders of code the package publishes: src/, and bin/ when the engine's command lives there. */
const CODE = ['src', 'bin'].filter((d) => existsSync(join(HERE, d)));
/** The @org-os packages the published seams name: built into the staging folder, and dependencies of the published one. */
let ours = [];
const stage = mkdtempSync(join(installed, '.dist-stage-'));
try {
  writeFileSync(join(stage, 'package.json'), '{ "type": "module", "private": true }\n');
  // 1. The staged source: the code as it is, each template in place of its seam, the templates themselves left out.
  for (const d of CODE) cpSync(join(HERE, d), join(stage, d), { recursive: true });
  const templates = CODE.flatMap((d) => filesOf(join(HERE, d)).map((f) => join(d, f))).filter((f) => f.endsWith('.dist.ts.in'));
  if (templates.length === 0) fail('no template src/*.dist.ts.in: the published seam would name a path');
  for (const t of templates) {
    const seam = t.replace(/\.dist\.ts\.in$/, '.ts');
    if (!existsSync(join(HERE, seam))) fail(`${t} has no seam ${seam} beside it`);
    cpSync(join(HERE, t), join(stage, seam));
    rmSync(join(stage, t));
  }

  // 2. The staging folder's own node_modules: the @org-os packages the templates name, each built by its own dist build.
  const nm = join(stage, 'node_modules');
  ours = [...new Set(templates.flatMap((t) => specifiers(readFileSync(join(HERE, t), 'utf8'))).filter((s) => s.startsWith('@org-os/')).map(packageOf))].sort();
  for (const name of ours) {
    const script = join(PACKAGES, name.slice('@org-os/'.length), 'scripts', 'build-dist.mjs');
    if (!existsSync(script)) fail(`${name} has no dist build (${relative(ROOT, script)})`);
    execFileSync(process.execPath, [script, join(nm, name)], { stdio: 'pipe' });
  }

  // 3. TypeScript: the engine's own tsconfig, emitting the code's folders into dist/ as they are laid out.
  writeFileSync(join(stage, 'tsconfig.json'), JSON.stringify({
    extends: join(HERE, 'tsconfig.json'),
    compilerOptions: { noEmit: false, declaration: true, rewriteRelativeImportExtensions: true, module: 'nodenext', moduleResolution: 'nodenext', rootDir: '.', outDir: DIST },
    include: CODE,
  }, null, 2));
  const tsc = requireHere.resolve('typescript/bin/tsc');
  try { execFileSync(process.execPath, [tsc, '-p', join(stage, 'tsconfig.json')], { stdio: 'pipe', encoding: 'utf8' }); }
  catch (e) { fail(`tsc refused the staged source:\n${e.stdout ?? ''}${e.stderr ?? ''}`); }
} finally { rmSync(stage, { recursive: true, force: true }); }

// 3b. The declarations' relative '.ts' and '.tsx' paths, which tsc rewrites in JavaScript only.
const built = CODE.flatMap((d) => filesOf(join(DIST, d)).map((f) => join(d, f)));
for (const f of built.filter((f) => f.endsWith('.d.ts'))) {
  const p = join(DIST, f), text = readFileSync(p, 'utf8');
  const out = text.replace(/((?:\bfrom\s*|\bimport\s*\(\s*)(['"]))(\.\.?\/[^'"]+?)\.tsx?\2/g, '$1$3.js$2');
  if (out !== text) writeFileSync(p, out);
}

// 4. What the built package imports, and the package file's names for it.
const peers = source.peerDependencies ?? {};
const deps = { ...(source.dependencies ?? {}) };
for (const name of ours) { if (!OURS_VERSIONS[name]) fail(`${name}: no version for it in OURS_VERSIONS`); deps[name] = `^${OURS_VERSIONS[name]}`; }
const used = new Set();
for (const f of built) {
  if (!/\.(js|d\.ts)$/.test(f)) fail(`${f}: only JavaScript and declarations are built`);
  for (const s of specifiers(readFileSync(join(DIST, f), 'utf8'))) {
    if (s.startsWith('node:')) continue;
    if (s.startsWith('.')) {
      if (/\.tsx?$/.test(s)) fail(`${f} imports ${s}: a '.ts' path in built output`);
      if (relative(DIST, join(DIST, dirname(f), s)).startsWith('..')) fail(`${f} imports ${s}, a path leaving the package: give its seam a template`);
      continue;
    }
    const pkg = packageOf(s);
    if (!(pkg in deps) && !(pkg in peers)) fail(`${f} imports ${s}: ${pkg} is not a dependency or a peer of the published package`);
    used.add(pkg);
  }
}
for (const name of Object.keys(deps)) if (!used.has(name)) delete deps[name];

// 5. Assets, starters, words, README, LICENSE, and the published package file.
for (const d of ['assets', 'starters', 'samples']) cpSync(join(HERE, d), join(DIST, d), { recursive: true });
// the package's own sheets without their comments (0.4.5, p7D 23 Dec 2026), through the engine's own remover as built
// (src/css.ts imports nothing): what a page ships of a sheet, the package ships too
const { withoutComments } = await import(pathToFileURL(join(DIST, 'src', 'css.js')).href);
for (const f of readdirSync(join(DIST, 'assets'), { recursive: true }).map(String).filter((f) => f.endsWith('.css'))) {
  const p = join(DIST, 'assets', f);
  writeFileSync(p, withoutComments(readFileSync(p, 'utf8')));
}
cpSync(join(HERE, 'WORDS.md'), join(DIST, 'WORDS.md'));
// The published README is the one written for whoever installed the package (README.dist.md), not this folder's, which is
// for people working on the engine inside org-os. It names no commit, so the tarball stays the same from the same content.
cpSync(join(HERE, 'README.dist.md'), join(DIST, 'README.md'));
cpSync(join(ROOT, 'LICENSE'), join(DIST, 'LICENSE'));

/** A source path (`./src/x.ts`, `./src/page/X.tsx`, `./bin/portals.ts`) as the built JavaScript and its declarations. */
const builtOf = (p) => {
  if (!CODE.some((d) => p.startsWith(`./${d}/`)) || !/\.tsx?$/.test(p)) fail(`${p}: only TypeScript under ${CODE.join('/ or ')}/ is published`);
  const js = p.replace(/\.tsx?$/, '.js');
  return { js, types: js.replace(/\.js$/, '.d.ts') };
};
/** What the package file exports for a source path: built JavaScript and its types for code; a carried file (a stylesheet
 *  under assets/) as it is, by the same path. */
const CARRIED = ['assets/', 'starters/', 'samples/'];
const exported = (p) => {
  if (/\.tsx?$/.test(p)) { const b = builtOf(p); return { types: b.types, default: b.js }; }
  if (!CARRIED.some((d) => p.startsWith(`./${d}`))) fail(`${p}: an export that is not code must be a file under ${CARRIED.join(' or ')}`);
  return p;
};
const bin = typeof source.bin === 'string' ? { portals: source.bin } : source.bin;
const pkg = {
  name: source.name,
  version: VERSION,
  description: 'Portals: a group\'s public page, drawn from what it already publishes.',
  license: 'MIT',
  type: 'module',
  engines: source.engines,
  ...(bin ? { bin: Object.fromEntries(Object.entries(bin).map(([k, p]) => [k, builtOf(p).js])) } : {}),
  exports: Object.fromEntries(Object.entries(source.exports).map(([k, p]) => [k, exported(p)])),
  files: [...CODE.map((d) => `${d}/`), 'assets/', 'starters/', 'samples/', 'WORDS.md'],
  dependencies: Object.fromEntries(Object.entries(deps).sort(([a], [b]) => a.localeCompare(b))),
  peerDependencies: peers,
  repository: { type: 'git', url: 'git+https://github.com/regen-coordination/org-os-template.git', directory: 'packages/portals' },
};
for (const p of [...Object.values(pkg.exports).flatMap((e) => (typeof e === 'string' ? [e] : [e.types, e.default])), ...Object.values(pkg.bin ?? {})]) {
  if (!existsSync(join(DIST, p))) fail(`the package file names ${p}, which the build did not write`);
}
writeFileSync(join(DIST, 'package.json'), `${JSON.stringify(pkg, null, 2)}\n`);
console.log(`dist/: ${pkg.name}@${pkg.version}${pkg.bin ? '' : ' (no bin yet: the source package file has none)'}`);
