// packages/org-os-kms/scripts/build-dist.mjs — the published @org-os/kms, written into dist/ (L4; p7D's 'THE L4 LINE,
// RULED' and "L4's BUILD-DIST, RULED", 19 Dec 2026).
//
// Nothing in the source moves. The library reaches three sibling packages by path in the tree: the toolkit framework, the
// federation map and, at run time, the extension pack org-os-needs-offers. The published library CARRIES them, unchanged,
// under dist/carried/ (the pack under dist/carried/packs/), each with the repository's MIT LICENSE and a CARRIED.md naming
// the commit it was copied at. The show rule and the AT Proto core are ASKED BY NAME at their released versions
// (@org-os/show-rule ^0.3.0, @org-os/atproto-core ^0.1.0), js-yaml by name. Every relative path in the library's own files
// that reaches a sibling is rewritten to where the sibling now lives; the two run-time joins of extensions.mjs are rewritten
// by exact text. Any other pack a kms.yaml names refuses in one sentence.
//
// The build refuses, and says why: when a shipped file names a module outside dist/ other than node:*, js-yaml and the two
// companions; when a relative path reaches a package it does not carry; when a carried file differs from the commit it
// names; when an exact rewrite does not find its text. The source package file stays as it is (its version says 0.2.0);
// the published one is 0.3.0.
//
// Run: `npm run build:dist` here (a folder as the one argument builds there instead; it must be new or empty). DIST_COMMIT
// in the environment names the commit (a proof on a never-merge commit above the one it proves names the proved one), else
// HEAD. `npm pack ./dist`, never this folder.
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, posix, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const VERSION = '0.3.0';
/** What the published library asks for by name, and at which versions. */
export const ASKS = { '@org-os/show-rule': '^0.3.0', '@org-os/atproto-core': '^0.1.0', 'js-yaml': '^4.1.0' };
/** The one pack the published library carries. */
export const PACK = 'org-os-needs-offers';

const HERE = fileURLToPath(new URL('../', import.meta.url));
const PACKAGES = resolve(HERE, '..');
const ROOT = resolve(PACKAGES, '..');
const fail = (why) => { throw new Error(`kms dist: ${why}`); };

/** The repository the file is built from: its package.json names it, and a README link that leaves the package goes there. */
const REPOSITORY = 'https://github.com/regen-coordination/org-os-template';
/** The library's own trees, and the carried ones: source folder (under packages/) → folder in dist/, and what of it goes. */
const OWN = { from: 'org-os-kms', to: '.', trees: ['src', 'profile', 'assets'] };
const CARRIED = [
  { from: 'toolkit-framework', to: 'carried/toolkit-framework', trees: ['src', 'schemas'], pkg: 'minimal' },
  { from: 'org-os-federation-map', to: 'carried/org-os-federation-map', trees: ['src', 'dist/federation-map.iife.js'] }, // its built component, a tracked file
  { from: PACK, to: `carried/packs/${PACK}`, trees: ['lexicons', 'profile', 'schemas', 'src', 'pack.yaml', 'README.md'], pkg: 'whole' },
];
/** A show rule file the library imports by path → the name it asks for it by (its by-name exports; else the index). */
const SHOW_RULE_BY_NAME = { 'leave-off.mjs': '@org-os/show-rule/leave-off', 'private-fields.mjs': '@org-os/show-rule/private-fields' };
const ALLOWED_BARE = (s) => s.startsWith('node:') || s === 'js-yaml' || s === '@org-os/atproto-core' || s === '@org-os/show-rule' || Object.values(SHOW_RULE_BY_NAME).includes(s);

/** Where a file names a module or a path beside itself: statements only (an 'import'/'export' at a line's start, up to
 *  its 'from'), a side-effect import, a dynamic import(), a require(), and new URL(..., import.meta.url). A word 'from' in
 *  a string is none of these. Each gives the specifier's place, so a rewrite touches nothing else. */
const PLACES = [
  { re: /^[ \t]*(?:import|export)\b[^'"`;]*?\bfrom[ \t]*(['"])([^'"\n]+)\1/gm, url: false },
  { re: /^[ \t]*import[ \t]*(['"])([^'"\n]+)\1/gm, url: false },
  { re: /\bimport\s*\(\s*(['"])([^'"\n]+)\1\s*\)/g, url: false },
  { re: /\brequire\s*\(\s*(['"])([^'"\n]+)\1\s*\)/g, url: false },
  { re: /new URL\(\s*(['"])([^'"\n]+)\1\s*,\s*import\.meta\.url\s*\)/g, url: true },
];
const places = (text) => PLACES.flatMap(({ re, url }) => [...text.matchAll(re)].map((m) => {
  const start = m.index + m[0].lastIndexOf(`${m[1]}${m[2]}${m[1]}`) + 1;
  return { start, end: start + m[2].length, spec: m[2], url };
}));
/** Every module a file names, and every path it reads beside itself through new URL(..., import.meta.url). */
export const namesIn = (text) => places(text).map((p) => p.spec);
/** The file with each specifier replaced by what `to` gives for it. */
const rewrite = (text, to) => places(text).sort((a, b) => b.start - a.start).reduce((t, p) => t.slice(0, p.start) + to(p.spec, p.url) + t.slice(p.end), text);

const git = (...args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' }).trim();
const walk = (abs) => (statSync(abs).isDirectory() ? readdirSync(abs, { recursive: true }).map(String).filter((f) => statSync(join(abs, f)).isFile()).map((f) => join(abs, f)) : [abs]);
/** The trees a list names, from the repository's root: one the worktree does not hold is refused, never dropped (LIB6 F4). */
export const treesOf = (list, root = ROOT) => list.flatMap((c) => c.trees.map((t) => `packages/${c.from}/${t}`)).map((p) => (existsSync(join(root, p)) ? p : fail(`${p} is named as a tree the library carries but is not in the worktree: build from a checkout that holds it`)));
const trees = (list) => treesOf(list);
const treeFiles = (pkg, named) => trees([{ from: pkg, trees: named }]).map((p) => join(ROOT, p)).flatMap(walk).filter((f) => !f.split(sep).includes('node_modules'));
/** Every path the build carries (from the repository's root), held to the commit it names. */
export const carriedPathsOf = () => trees(CARRIED).concat(CARRIED.filter((c) => c.pkg).map((c) => `packages/${c.from}/package.json`), ['LICENSE']); // the root LICENSE: every copy of it is the commit's (LIB6 F3)

export function build(dist = join(HERE, 'dist')) {
  // 1. The commit: DIST_COMMIT, held to this tree, or HEAD with nothing it carries left uncommitted.
  // As the show rule's build: the carried packages are always held to the commit named (their copies say so); the
  // library's own files too when DIST_COMMIT names one (a proof), not on a working build from HEAD.
  const carriedPaths = carriedPathsOf();
  const given = process.env.DIST_COMMIT;
  let COMMIT;
  if (given) {
    if (!/^[0-9a-f]{40}$/.test(given)) fail(`DIST_COMMIT must be a whole commit id (40 hex characters), not ${JSON.stringify(given)}`);
    try { git('cat-file', '-e', `${given}^{commit}`); } catch { fail(`DIST_COMMIT ${given} is not a commit here`); }
    COMMIT = given;
  } else COMMIT = git('rev-parse', 'HEAD');
  const hold = (paths, what) => {
    if (git('status', '--porcelain', '--', ...paths) !== '') fail(`${what} has files not committed (${paths.join(', ')}): commit them first, so the commit named is what is shipped`);
    try { git('diff', '--quiet', COMMIT, '--', ...paths); } catch { fail(`${what} differs from ${COMMIT}: it is not the commit this build names`); }
  };
  hold(carriedPaths, 'a carried package');
  /** The repository's LICENSE as the commit holds it, held above with the carried paths: every copy the build writes is this. */
  const LICENSE = execFileSync('git', ['show', `${COMMIT}:LICENSE`], { cwd: ROOT });
  if (given) hold(trees([OWN]), "the library's source");

  // 2. The folder.
  if (dist !== join(HERE, 'dist')) { if (existsSync(dist) && readdirSync(dist).length > 0) fail(`${dist} is not empty`); }
  else rmSync(dist, { recursive: true, force: true });
  mkdirSync(dist, { recursive: true });

  /** Where a file under packages/ lands in dist/, or null when the published library does not carry its package. */
  const landing = (abs) => {
    const rel = relative(PACKAGES, abs).split(sep);
    if (rel[0] === OWN.from) return join(dist, ...rel.slice(1));
    const c = CARRIED.find((x) => x.from === rel[0]);
    return c ? join(dist, c.to, ...rel.slice(1)) : null;
  };
  /** A name a file at `src` (its place in the tree) uses, as the shipped file at `dest` must write it. */
  const rename = (spec, src, dest, isUrl) => {
    if (!spec.startsWith('.')) { if (isUrl || ALLOWED_BARE(spec)) return spec; fail(`${relative(PACKAGES, src)} names ${spec}: only node:*, js-yaml and the two companions are asked by name`); }
    const target = resolve(dirname(src), spec);
    const rel = relative(PACKAGES, target).split(sep);
    if (!isUrl && rel[0] === 'show-rule') return SHOW_RULE_BY_NAME[rel.at(-1)] ?? '@org-os/show-rule';
    if (!isUrl && rel[0] === 'atproto-core' && rel.slice(1).join('/') === 'src/reader.mjs') return '@org-os/atproto-core';
    const to = landing(target);
    if (!to) fail(`${relative(PACKAGES, src)} reaches ${rel.join('/')}: the published library does not carry ${rel[0]}`);
    const r = relative(dirname(dest), to).split(sep).join('/');
    return r.startsWith('.') ? r : `./${r}`;
  };

  // 3. The library's own files: copied, their paths to the siblings rewritten.
  for (const src of treeFiles(OWN.from, OWN.trees)) {
    const dest = landing(src);
    mkdirSync(dirname(dest), { recursive: true });
    if (!src.endsWith('.mjs')) { copyFileSync(src, dest); continue; }
    let text = readFileSync(src, 'utf8');
    text = rewrite(text, (spec, url) => rename(spec, src, dest, url));
    writeFileSync(dest, text);
  }
  // The two run-time joins that find siblings, and the one sentence for a pack the file does not carry: by exact text.
  const ext = join(dist, 'src', 'extensions.mjs');
  let extText = readFileSync(ext, 'utf8');
  const exact = [
    ["export const PACKAGES_DIR = join(here, '..', '..');", "export const PACKAGES_DIR = join(here, '..', 'carried', 'packs'); // dist build: the carried pack"],
    ["versionOf(join(here, '..', '..', 'toolkit-framework'))", "versionOf(join(here, '..', 'carried', 'toolkit-framework'))"],
    ['throw new Error(`extension pack "${name}" not found (expected a sibling package at ${dir})`);',
      `throw new Error(\`extension pack "\${name}" is not carried: the published library carries one pack, ${PACK} (in carried/packs/), and reads no other\`);`],
  ];
  for (const [a, b] of exact) {
    const n = extText.split(a).length - 1;
    if (n !== 1) fail(`src/extensions.mjs: the text to rewrite was found ${n} times, not once: ${a}`);
    extText = extText.replace(a, b);
  }
  writeFileSync(ext, extText);
  // render map html's component, read beside the library in a checkout: the carried copy in the published library.
  const map = join(dist, 'src', 'render-map-html.mjs');
  const mapFrom = "'..', '..', 'org-os-federation-map', 'dist', 'federation-map.iife.js',";
  let mapText = readFileSync(map, 'utf8');
  const m = mapText.split(mapFrom).length - 1;
  if (m !== 1) fail(`src/render-map-html.mjs: the text to rewrite was found ${m} times, not once: ${mapFrom}`);
  writeFileSync(map, mapText.replace(mapFrom, "'..', 'carried', 'org-os-federation-map', 'dist', 'federation-map.iife.js',"));

  // 4. The carried packages: byte for byte as the commit holds them, with the LICENSE and a CARRIED.md.
  for (const c of CARRIED) {
    for (const src of treeFiles(c.from, c.trees)) {
      const dest = landing(src);
      mkdirSync(dirname(dest), { recursive: true });
      const path = relative(ROOT, src).split(sep).join('/');
      const atCommit = execFileSync('git', ['show', `${COMMIT}:${path}`], { cwd: ROOT, maxBuffer: 1 << 28 });
      const here = readFileSync(src);
      if (!here.equals(atCommit)) fail(`${path} differs from ${COMMIT}: a carried file must be the commit's`);
      if (src.endsWith('.mjs')) for (const s of namesIn(here.toString('utf8'))) if (!s.startsWith('.') && !ALLOWED_BARE(s)) fail(`${path} names ${s}: a carried file may ask only node:* and js-yaml by name`);
      writeFileSync(dest, atCommit);
    }
    const own = JSON.parse(readFileSync(join(PACKAGES, c.from, 'package.json'), 'utf8'));
    if (c.pkg === 'minimal') writeFileSync(join(dist, c.to, 'package.json'), `${JSON.stringify({ name: own.name, version: own.version, type: 'module', license: own.license }, null, 2)}\n`);
    if (c.pkg === 'whole') copyFileSync(join(PACKAGES, c.from, 'package.json'), join(dist, c.to, 'package.json'));
    writeFileSync(join(dist, c.to, 'LICENSE'), LICENSE);
    writeFileSync(join(dist, c.to, 'CARRIED.md'), `# ${own.name} ${own.version}, carried\n\nCopied unchanged into @org-os/kms ${VERSION} by its dist build from org-os commit \`${COMMIT}\`, \`packages/${c.from}/\` (${c.trees.join(', ')}). Its home is that folder; it is not published on its own. MIT, LICENSE beside.\n`);
  }

  // 5. Nothing shipped names a module outside dist/ other than node:*, js-yaml and the two companions.
  for (const f of walk(dist).filter((p) => p.endsWith('.mjs'))) {
    for (const s of namesIn(readFileSync(f, 'utf8'))) {
      if (!s.startsWith('.')) { if (!ALLOWED_BARE(s)) fail(`${relative(dist, f)} names ${s}`); continue; }
      const to = resolve(dirname(f), s);
      if (to !== dist && !to.startsWith(dist + sep)) fail(`${relative(dist, f)} reaches ${s}, outside the published folder`);
    }
  }

  // 6. The README (the source's, and what this copy carries), the LICENSE, the published package file.
  // The source README names the tree's first pack, which the published library does not carry: that sentence, by exact text.
  const FIRST_PACK = 'First pack: [`org-os-territory`](../org-os-territory/README.md).';
  let readme = readFileSync(join(HERE, 'README.md'), 'utf8').replace(/\s*$/, '\n');
  if (readme.split(FIRST_PACK).length !== 2) fail(`README.md: the sentence naming the tree's first pack was not found once: ${FIRST_PACK}`);
  readme = readme.replace(FIRST_PACK, `The published library carries one pack, \`${PACK}\` (see "This copy" below).`);
  // A relative link that would leave the package (the source README's docs/, a sibling's page) goes to the repository at
  // the commit this file names; one to a file the package holds stays as it is.
  readme = readme.replace(/\]\(([^)\s]+)\)/g, (whole, target) => {
    if (/^[a-z][a-z0-9+.-]*:/i.test(target) || target.startsWith('#')) return whole;
    const [path, anchor] = target.split('#');
    if (existsSync(join(dist, path)) && resolve(dist, path).startsWith(dist + sep)) return whole;
    const inRepo = posix.normalize(posix.join('packages/org-os-kms', path));
    if (inRepo.startsWith('..')) fail(`README.md: the link ${target} leaves the repository`);
    return `](${REPOSITORY}/blob/${COMMIT}/${inRepo}${anchor !== undefined ? `#${anchor}` : ''})`;
  });
  writeFileSync(join(dist, 'README.md'), `${readme}\n## This copy\n\nBuilt from org-os commit \`${COMMIT}\`. It asks for the show rule (\`@org-os/show-rule\` ${ASKS['@org-os/show-rule']}), the AT Proto core (\`@org-os/atproto-core\` ${ASKS['@org-os/atproto-core']}) and js-yaml by name, and carries, unchanged and under \`carried/\`, the toolkit framework, the federation map and one extension pack, ${PACK} (\`carried/packs/\`): a kms.yaml that names any other pack is refused. Each carried folder has its LICENSE and a CARRIED.md naming that commit.\n`);
  writeFileSync(join(dist, 'LICENSE'), LICENSE);
  const source = JSON.parse(readFileSync(join(HERE, 'package.json'), 'utf8'));
  const pkg = {
    name: source.name,
    version: VERSION,
    description: source.description,
    license: 'MIT',
    type: 'module',
    engines: { node: '>=22.13.0' },
    main: './src/bind.mjs',
    bin: { 'org-os-kms': './src/cli.mjs' },
    dependencies: ASKS,
    files: ['src/', 'profile/', 'assets/', 'carried/'],
    repository: { type: 'git', url: `git+${REPOSITORY}.git`, directory: 'packages/org-os-kms' },
  };
  writeFileSync(join(dist, 'package.json'), `${JSON.stringify(pkg, null, 2)}\n`);
  return { dist, commit: COMMIT, pkg };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { dist, commit, pkg } = build(process.argv[2] ? resolve(process.argv[2]) : undefined);
  console.log(`${relative(process.cwd(), dist) || '.'}: ${pkg.name}@${pkg.version}, carrying the framework, the map and ${PACK} as of ${commit.slice(0, 8)}`);
}
