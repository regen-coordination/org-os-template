// packages/atproto-core/scripts/build-dist.mjs — the published @org-os/atproto-core, written into dist/ (portals 0.1.0, B2
// step 2; PORTALS-0.1.0-READINESS.md, P7 as amended: published as it is, one file, read-only, no dependencies).
//
// Nothing in the source moves: this package's own package file stays private with its exports on src/, so the Hub and kms
// keep reading the source. The build copies the one module and its types as they are, writes the published package file,
// and copies the repository's LICENSE in (npm does not take it from the repository's root). `npm pack ./dist` or
// `npm publish ./dist`, never this folder. Run: `npm run build:dist` here (a folder as the one argument builds there instead).
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const VERSION = '0.1.0';
const HERE = fileURLToPath(new URL('../', import.meta.url));
const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const DIST = process.argv[2] ? `${process.argv[2].replace(/\/+$/, '')}/` : `${HERE}dist/`;
const source = JSON.parse(readFileSync(`${HERE}package.json`, 'utf8'));

// Published as it is only while it is one file that imports nothing but node's own modules: anything else would need a
// dependency or a second file, and this build would be wrong without saying so.
const imports = [...readFileSync(`${HERE}src/reader.mjs`, 'utf8').matchAll(/(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)(['"])([^'"]+)\1/g)].map((m) => m[2]);
const foreign = imports.filter((s) => !s.startsWith('node:'));
if (foreign.length > 0) throw new Error(`src/reader.mjs imports ${foreign.join(', ')}: the dist build copies one file and carries no dependency`);

// Only this package's own dist/ is cleared; a folder named as the argument must be new or empty.
if (process.argv[2]) { if (existsSync(DIST) && readdirSync(DIST).length > 0) throw new Error(`${DIST} is not empty`); }
else rmSync(DIST, { recursive: true, force: true });
mkdirSync(DIST, { recursive: true });
for (const f of ['reader.mjs', 'reader.d.mts']) copyFileSync(`${HERE}src/${f}`, `${DIST}${f}`);
copyFileSync(`${HERE}README.md`, `${DIST}README.md`);
copyFileSync(`${ROOT}LICENSE`, `${DIST}LICENSE`);

const pkg = {
  name: source.name,
  version: VERSION,
  description: source.description,
  license: 'MIT',
  type: 'module',
  engines: { node: '>=22.13.0' },
  exports: { '.': { types: './reader.d.mts', default: './reader.mjs' } },
  files: ['reader.mjs', 'reader.d.mts'],
  repository: { type: 'git', url: 'git+https://github.com/regen-coordination/org-os-template.git', directory: 'packages/atproto-core' },
};
writeFileSync(`${DIST}package.json`, `${JSON.stringify(pkg, null, 2)}\n`);
console.log(`dist/: ${pkg.name}@${pkg.version}`);
