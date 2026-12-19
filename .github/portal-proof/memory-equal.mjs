// NEVER MERGE: the page made in memory by the INSTALLED browser entry ('@org-os/portals/browser', buildInMemory over
// browserReader) is the page the INSTALLED command builds, file for file and byte for byte, public and preview. Both
// read the same invented account (the seed library stood in by stand-in.mjs: the command through the core's reader, the
// browser entry through its fetch reader) and check against the same one-name list, whose name one note's title holds.
// The assets are taken through the package's exports (@org-os/portals/assets/...). Run with --conditions=browser and
// stand-in.mjs in NODE_OPTIONS. Usage: node memory-equal.mjs <group folder> <scratch folder>
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { SEEDS } from './stand-in.mjs';

const [group, work] = process.argv.slice(2);
if (!group || !work) throw new Error('usage: memory-equal.mjs <group folder> <scratch folder>');
const require = createRequire(join(group, 'package.json'));
const BIN = join(group, 'node_modules/.bin/portals');
const portals = await import(pathToFileURL(require.resolve('@org-os/portals/browser')).href);
const asset = (path) => readFile(require.resolve(`@org-os/portals/assets/${path}`)).then((b) => new Uint8Array(b));
const sha = (b) => createHash('sha256').update(b).digest('hex');
const walk = (dir, rel = '') => readdirSync(join(dir, rel), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(dir, `${rel}${e.name}/`) : [`${rel}${e.name}`]));
const offline = () => { throw new Error('the engine fetched past its reader'); };

const WALL = `portal: 2
starter: group
about: "${SEEDS}"
theme: meadow
mode: dark
publish: { target: github-pages, repo: example-org/seeds-site, url: "https://seeds.example.org/" }
copy: { title: Example Seed Library, headline: "What the library keeps & shares." }
boards:
  - kind: collections
    heading: What it knows
    page: true
    source: { account: { did: "${SEEDS}", subjects: 1, limit: 1 } }
  - kind: notes
    heading: Its notes
    page: true
    source: { account: { did: "${SEEDS}", limit: 1 } }
  - kind: cards
    heading: Datasets
    source: { account: { did: "${SEEDS}", reads: datasets, limit: 6 } }
  - { kind: joining, source: { list: [{ title: Bring a bucket }] } }
`;
const NAMES = 'Ada Quillfeather\n';
const repo = join(work, 'seeds');
mkdirSync(join(repo, 'portals'), { recursive: true });
writeFileSync(join(repo, 'portals', 'seeds.yaml'), WALL);
writeFileSync(join(repo, 'names.txt'), NAMES);
const people = portals.peopleOfNames(NAMES);

let total = 0;
for (const preview of [false, true]) {
  const out = preview ? 'preview' : 'public';
  // the installed command, as a group runs it (its account read through the core, stood in)
  const cmd = spawnSync(BIN, ['build', 'seeds', '--out', out, '--names', 'names.txt', ...(preview ? ['--preview'] : [])], { cwd: repo, encoding: 'utf8' });
  assert.equal(cmd.status, 0, `the installed command's ${out} build: ${cmd.stderr}`);
  const notes = cmd.stderr.split('\n').filter((l) => l.startsWith('note: ')).map((l) => l.slice('note: '.length));
  const site = join(repo, out, 'site');
  const disk = Object.fromEntries(walk(site).sort().map((f) => [f, sha(readFileSync(join(site, f)))]));
  // the installed browser entry, as a page in a browser runs it
  const mem = await portals.buildInMemory({
    wall: portals.parseWallConfig(WALL, 'seeds'), preview, fetch: offline, reader: portals.browserReader(),
    names: () => portals.titleRuleOf(people), asset,
    check: (html) => { if (portals.pageProblemsOf(people, html).length > 0) throw new Error('a page would name somebody on the names list'); },
  });
  const memory = Object.fromEntries([...mem.files.keys()].sort().map((f) => [f, sha(mem.files.get(f))]));
  console.log(`== ${out}: ${Object.keys(disk).length} files from the installed command, ${Object.keys(memory).length} made in memory`);
  for (const f of Object.keys(disk)) console.log(`   ${disk[f] === memory[f] ? 'same' : 'DIFFERS'}  ${disk[f]}  ${f}`);
  for (const f of Object.keys(memory).filter((f) => !(f in disk))) console.log(`   ONLY IN MEMORY  ${f}`);
  assert.deepEqual(memory, disk, `${out}: the page made in memory is the command's, file for file and byte for byte`);
  if (!preview) {
    for (const f of ['index.html', 'portal.html', 'portal-arrangement.yaml', 'assets/wall.css', '_headers', 'robots.txt']) assert.ok(f in disk, `${out}: ${f}`);
    assert.ok(Object.keys(disk).some((f) => f.startsWith('previews/')), `${out}: the dataset's picture`);
    assert.ok(Object.keys(disk).filter((f) => /^board-\d+\.html$/.test(f)).length >= 2, `${out}: board pages`);
    assert.ok(Object.keys(disk).some((f) => /OFL-.*\.txt$/.test(f)), `${out}: a font's licence`);
  }
  for (const f of Object.keys(disk).filter((f) => f.endsWith('.html'))) assert.ok(!/quillfeather/i.test(readFileSync(join(site, f), 'utf8')), `${out}: ${f} names nobody on the list`);
  console.log(`   the command: ${cmd.stdout.trim().split('\n').join(' | ')}`);
  console.log(`   notes, the command's and in memory (held equal): ${notes.join(' | ') || '(none)'}`);
  assert.deepEqual(mem.warnings, notes, `${out}: the build in memory says what the command says`);
  total += Object.keys(disk).length;
}
console.log(`the page made in memory by the installed browser entry is the installed command's: ${total} files, public and preview, byte for byte`);
// React's browser build keeps a MessageChannel open (its scheduler), which keeps Node running: done, so end.
process.exit(0);
