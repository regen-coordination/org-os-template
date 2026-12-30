// packages/portals/tests/dist.test.ts — the published engine as its dist build writes it (portals 0.1.0, B2 step 4;
// PORTALS-0.1.0-READINESS.md, P4 and P6 as amended). The build runs once, into node_modules/@org-os/portals of a new
// folder under the system's temporary folder, beside the show rule's own dist build and links to the engine's installed
// packages: the way a group's install lays them out. Then: the seam the published engine reaches the show rule through
// exports the same names and values as the source's; nothing built leaves the package or names a '.ts' file; every path
// the package file exports loads, and a strict type check of all of them passes with nothing skipped; the assets, the
// starters and the words are the source's own bytes; and the source package file stays private with .ts exports.
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { withoutComments } from '../src/css.ts'

const HERE = fileURLToPath(new URL('../', import.meta.url))
const ROOT = join(HERE, '..', '..')
const json = (path: string) => JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>
const source = json(join(HERE, 'package.json')) as { private?: boolean, exports: Record<string, string>, dependencies: Record<string, string>, peerDependencies: Record<string, string>, engines: Record<string, string>, bin?: unknown }
const ts = createRequire(join(HERE, 'package.json'))('typescript') as { preProcessFile: (text: string, imports: boolean, js: boolean) => { importedFiles: { fileName: string }[] } }
const specifiers = (text: string) => ts.preProcessFile(text, true, true).importedFiles.map(f => f.fileName)
const filesOf = (dir: string) => readdirSync(dir, { recursive: true }).map(String).filter(f => statSync(join(dir, f)).isFile()).sort()
/** What a module gives, with functions by name only: two loads of one file give equal values but not the same functions. */
/** The source's exports that are code (built), and those that are carried files (a stylesheet), exported as they are. */
const code = Object.entries(source.exports).filter(([, f]) => /\.tsx?$/.test(f))
const carried = Object.entries(source.exports).filter(([, f]) => !/\.tsx?$/.test(f))
const values = (mod: Record<string, unknown>) => Object.fromEntries(Object.entries(mod).map(([k, v]) => [k, typeof v === 'function' ? `function ${v.name}` : v]))

/** Each seam that leaves the engine's folder, with its template beside it: `src/<seam>.ts` and `src/<seam>.dist.ts.in`. */
const SEAMS = readdirSync(join(HERE, 'src')).filter(f => f.endsWith('.dist.ts.in')).map(f => f.replace(/\.dist\.ts\.in$/, '')).sort()
/** A seam's lines: the names each exports, and where from. */
const lines = (text: string) => [...text.matchAll(/^export \{([^}]*)\} from '([^']+)'$/gm)].map(m => ({ names: m[1]!.split(',').map(s => s.trim()).filter(Boolean), from: m[2]! }))
/** The @org-os packages the templates name, as the published package depends on them. */
const OURS = [...new Set(SEAMS.flatMap(s => lines(readFileSync(join(HERE, 'src', `${s}.dist.ts.in`), 'utf8')).map(l => l.from.split('/').slice(0, 2).join('/'))))].sort()
/** A source seam's path into a sibling package (`../../show-rule/src/caveat.mjs`) as the name that package exports it by. */
const named = (path: string) => {
  const m = /^\.\.\/\.\.\/([\w-]+)\/src\/([\w-]+\.mjs)$/.exec(path)
  assert.ok(m, `${path} is a path into a sibling package's src/`)
  const exports = (json(join(HERE, '..', m[1]!, 'package.json')) as { exports: Record<string, string> }).exports
  const part = Object.entries(exports).find(([, f]) => f === `./src/${m[2]}`)?.[0]
  assert.ok(part !== undefined, `${m[1]} exports ${m[2]}`)
  return `@org-os/${m[1]}${part.slice(1)}`
}
const CODE = ['src', 'bin'].filter(d => existsSync(join(HERE, d)))

let base = '', nm = '', out = ''
before(() => {
  base = mkdtempSync(join(tmpdir(), 'portals-dist-'))
  nm = join(base, 'node_modules')
  out = join(nm, '@org-os', 'portals')
  mkdirSync(join(nm, '@types'), { recursive: true })
  writeFileSync(join(base, 'package.json'), '{ "type": "module", "private": true }\n')
  execFileSync(process.execPath, [join(HERE, 'scripts/build-dist.mjs'), out], { stdio: 'pipe' })
  for (const name of OURS) execFileSync(process.execPath, [join(HERE, '..', name.slice('@org-os/'.length), 'scripts/build-dist.mjs'), join(nm, name)], { stdio: 'pipe' })
  for (const p of ['react', 'react-dom', 'yaml']) symlinkSync(join(HERE, 'node_modules', p), join(nm, p), 'dir')
  for (const p of ['react', 'react-dom']) symlinkSync(join(HERE, 'node_modules/@types', p), join(nm, '@types', p), 'dir')
  symlinkSync(join(ROOT, 'node_modules/@types/node'), join(nm, '@types', 'node'), 'dir')
})
after(() => rmSync(base, { recursive: true, force: true }))

test('dist seams: there is the show rule\'s, and each template\'s lines are its seam\'s, one for one, each path turned into the name it is exported by', () => {
  assert.ok(SEAMS.includes('showRule'), 'the show rule\'s seam has its template')
  for (const seam of SEAMS) {
    const src = lines(readFileSync(join(HERE, 'src', `${seam}.ts`), 'utf8'))
    const tpl = lines(readFileSync(join(HERE, 'src', `${seam}.dist.ts.in`), 'utf8'))
    assert.ok(src.length >= 1, `${seam}: the source seam has its lines`)
    assert.deepEqual(tpl.map(l => l.names), src.map(l => l.names), seam)
    assert.deepEqual(tpl.map(l => l.from), src.map(l => named(l.from)), seam)
  }
})

test('dist seams: each published seam exports exactly the names its source seam does, with the same values', async () => {
  for (const seam of SEAMS) {
    const built = await import(pathToFileURL(join(out, 'src', `${seam}.js`)).href) as Record<string, unknown>
    const src = await import(pathToFileURL(join(HERE, 'src', `${seam}.ts`)).href) as Record<string, unknown>
    assert.ok(Object.keys(src).length > 0, seam)
    assert.deepEqual(Object.keys(built).sort(), Object.keys(src).sort(), seam)
    assert.deepEqual(values(built), values(src), seam)
    assert.doesNotMatch(readFileSync(join(out, 'src', `${seam}.js`), 'utf8'), /\.\.\/\.\.\//, seam)
  }
})

test('dist: nothing built names a \'.ts\' file or a path leaving the package; every package it names is in the package file', () => {
  const pkg = json(join(out, 'package.json')) as { dependencies: Record<string, string>, peerDependencies: Record<string, string> }
  const named = new Set<string>()
  for (const f of CODE.flatMap(d => filesOf(join(out, d)).map(f => join(d, f)))) {
    assert.match(f, /\.(js|d\.ts)$/, f)
    for (const s of specifiers(readFileSync(join(out, f), 'utf8'))) {
      if (s.startsWith('node:')) continue
      if (s.startsWith('.')) {
        assert.doesNotMatch(s, /\.tsx?$/, `${f}: ${s}`)
        assert.ok(!relative(out, join(out, dirname(f), s)).startsWith('..'), `${f}: ${s}`)
        assert.ok(existsSync(join(out, dirname(f), s)), `${f}: ${s} was written`)
      } else named.add(s.startsWith('@') ? s.split('/').slice(0, 2).join('/') : s.split('/')[0]!)
    }
  }
  assert.deepEqual([...named].sort(), [...Object.keys(pkg.dependencies), ...Object.keys(pkg.peerDependencies)].sort())
})

test('dist: the published package file', () => {
  const pkg = json(join(out, 'package.json')) as Record<string, any>
  assert.equal(pkg.name, '@org-os/portals')
  assert.equal(pkg.version, '0.4.9')
  assert.equal(pkg.license, 'MIT')
  assert.equal(pkg.type, 'module')
  assert.equal(pkg.private, undefined)
  assert.equal(pkg.publishConfig, undefined)
  assert.deepEqual(pkg.engines, { node: '>=22.13.0' })
  assert.deepEqual(pkg.files, [...(existsSync(join(HERE, 'bin')) ? ['src/', 'bin/'] : ['src/']), 'assets/', 'starters/', 'samples/', 'WORDS.md'])
  // 0.5.0: the show rule at 0.6.0 (an entry of a people file that nobody can read stops the build); 0.5.0 since 0.4.8 (a page may draw a group's own posts and galleries: the News and Photos boards; 0.4.0 since 0.4.7, a standard.site
  // document: the Writing board; 0.3.0 since 0.4.4, its
  // leave-off rule reading a host's trailing dot as the same host; 0.2.1 since 0.4.2, 0.2.0 since 0.4.0), the core still at 0.1.0
  assert.deepEqual(pkg.dependencies, { ...Object.fromEntries(OURS.map(n => [n, n === '@org-os/show-rule' ? '^0.6.0' : '^0.1.0'])), yaml: source.dependencies.yaml })
  assert.deepEqual(pkg.peerDependencies, source.peerDependencies)
  assert.deepEqual(Object.keys(pkg.exports), Object.keys(source.exports))
  for (const [part, file] of code) {
    const js = file.replace(/\.tsx?$/, '.js')
    assert.deepEqual(pkg.exports[part], { types: js.replace(/\.js$/, '.d.ts'), default: js }, part)
  }
  for (const [part, file] of carried) {
    assert.equal(pkg.exports[part], file, part)
    // a carried sheet ships without its comments (0.4.5); any other carried file is the source's bytes
    if (file.endsWith('.css')) assert.equal(readFileSync(join(out, file), 'utf8'), withoutComments(readFileSync(join(HERE, file), 'utf8')), `${part} is the source's sheet without its comments`)
    else assert.ok(readFileSync(join(out, file)).equals(readFileSync(join(HERE, file))), `${part} is the source's bytes`)
  }
  if (source.bin === undefined) assert.equal(pkg.bin, undefined)
  else for (const p of Object.values(pkg.bin as Record<string, string>)) assert.ok(existsSync(join(out, p)), p)
})

test('dist: every exported path of code loads, by the package\'s name, from a group\'s install', () => {
  const script = `for (const k of ${JSON.stringify(code.map(([k]) => k))}) { const m = await import('@org-os/portals' + k.slice(1)); if (Object.keys(m).length === 0) throw new Error(k + ' gives nothing') }`
  execFileSync(process.execPath, ['--input-type=module', '-e', script], { cwd: base, stdio: 'pipe' })
})

test('dist: a strict type check of every exported path of code, by the package\'s name, with nothing skipped', () => {
  writeFileSync(join(base, 'consumer.ts'), code.map(([k], i) => `import * as m${i} from '@org-os/portals${k.slice(1)}'\nvoid m${i}\n`).join(''))
  const tsc = createRequire(join(HERE, 'package.json')).resolve('typescript/bin/tsc')
  try { execFileSync(process.execPath, [tsc, '--noEmit', '--strict', '--module', 'nodenext', '--moduleResolution', 'nodenext', '--target', 'es2022', '--lib', 'es2022,dom,dom.iterable', 'consumer.ts'], { cwd: base, stdio: 'pipe', encoding: 'utf8' }) }
  catch (e) { assert.fail(String((e as { stdout?: string }).stdout)) }
})

test('dist: assets (the fonts with their licences), starters and WORDS.md are the source\'s bytes, the sheets without their comments; the LICENSE is MIT', () => {
  // the package's own sheets ship as a page ships them, with no comment (0.4.5, p7D 23 Dec 2026: they quote a person,
  // cite a decision and name a pilot); every other carried file is the source's bytes
  for (const d of ['assets', 'starters', 'samples']) {
    assert.deepEqual(filesOf(join(out, d)), filesOf(join(HERE, d)), d)
    for (const f of filesOf(join(HERE, d))) {
      if (f.endsWith('.css')) {
        const shipped = readFileSync(join(out, d, f), 'utf8')
        assert.doesNotMatch(shipped, /\/\*/, `${d}/${f} carries a comment`)
        assert.equal(shipped, withoutComments(readFileSync(join(HERE, d, f), 'utf8')), `${d}/${f}`)
      } else assert.ok(readFileSync(join(out, d, f)).equals(readFileSync(join(HERE, d, f))), `${d}/${f}`)
    }
  }
  for (const f of ['OFL-Allo.txt', 'OFL-PlexMono.txt']) assert.ok(existsSync(join(out, 'assets/fonts', f)), f)
  assert.equal(readFileSync(join(out, 'WORDS.md'), 'utf8'), readFileSync(join(HERE, 'WORDS.md'), 'utf8'))
  assert.match(readFileSync(join(out, 'LICENSE'), 'utf8'), /^MIT License/)
})

test('dist: the README installs the versions this build writes: the engine at its own, the show rule and the core at theirs', () => {
  const pkg = json(join(out, 'package.json')) as { version: string, dependencies: Record<string, string> }
  const readme = readFileSync(join(out, 'README.md'), 'utf8')
  const want: Record<string, string> = { '@org-os/portals': pkg.version }
  for (const [n, range] of Object.entries(pkg.dependencies)) if (n.startsWith('@org-os/')) want[n] = range.replace(/^\^/, '')
  // a file is read from the release of its version: '<package>-v<version>' (the show rule's 0.2.0: show-rule-v0.2.0, p7D
  // 16 Dec 2026), or 'portals-v<version>', where the engine's own files and the companions' 0.1.0 files live
  const installed = [...readme.matchAll(/([a-z-]+)-v(\d+\.\d+\.\d+)\/org-os-([a-z-]+)-(\d+\.\d+\.\d+)\.tgz/g)]
  assert.deepEqual([...new Set(installed.map(m => `@org-os/${m[3]}`))].sort(), Object.keys(want).sort(), 'each of the three is installed')
  for (const [, tag, release, name, version] of installed) {
    assert.equal(version, want[`@org-os/${name}`], `org-os-${name}-${version}.tgz is the version this build names`)
    assert.equal(release, version, `org-os-${name}-${version}.tgz is read from its own release`)
    assert.ok(tag === 'portals' || tag === name, `org-os-${name}-${version}.tgz is read from ${tag}-v${release}, a release of the portals repository or its own`)
  }
  assert.ok(readme.includes(`this package from ${pkg.version}`), 'the quickstart says which release this package is read from')
  const said = [...new Set(readme.match(/\b\d+\.\d+\.\d+\b/g) ?? [])]
  assert.deepEqual(said.filter(v => !Object.values(want).includes(v)), [], 'no other version is named anywhere in it')
})

test('dist: the README says what 0.3.0 adds: a publish with the address alone, and the well-known file a host must serve', () => {
  const readme = readFileSync(join(out, 'README.md'), 'utf8')
  const part = readme.slice(readme.indexOf('## Publishing at your own address'))
  assert.ok(readme.includes('## Publishing at your own address'), 'a section of its own')
  assert.ok(part.includes('publish: { url: https://'), 'an example of the address alone')
  assert.ok(part.includes('nothing is sent anywhere'), 'that a publish of it sends nothing')
  assert.ok(part.includes('/.well-known/site.standard.publication'), 'the well-known file, by its path')
  assert.ok(/when the file keeps its `publication`/i.test(part) && part.includes('never in a preview'), 'when it is written, and when not')
  assert.ok(part.includes('ties the page at that address to the record on the group\'s account'), 'what it is for')
  assert.ok(part.includes('your host must serve it'), 'that the host must serve it')
  assert.ok(part.includes('**At a domain\'s root**') && part.includes('**At an address with a path**'), 'both cases (p7D, 16 Dec 2026)')
  assert.ok(part.includes('https://our-group.example/.well-known/site.standard.publication/commons'), 'the path appended at the domain\'s root')
  assert.ok(part.includes('`.nojekyll`'), 'what GitHub Pages needs to serve a folder that begins with a dot')
  assert.ok(!part.includes('https://our-group.example/ }'), 'the example has no trailing slash')
  assert.ok(part.includes('On GitHub Pages published from a branch, put an empty `.nojekyll` file at the top of the published folder'), 'where .nojekyll goes')
  // the gate (GATE.md part 4): every file is read before any is written, so a refused build leaves nothing
  assert.ok(readme.includes('A refused build writes nothing: every file of it\nis read for the names list before any is written (but the package\'s own, known by their sha256, and a file that is not\ntext, which `portals build` counts on its line), and `<out>` is left as it was.'), 'what a refused build leaves: nothing, the gate\'s two exceptions named (swarm A3)')
  assert.ok(!readme.includes('partly written'), 'the sentence that said a refused build can leave part of a page is gone')
})

test('dist: the README says a listed name is found when a character nobody sees splits it (0.4.1, the matcher folds them)', () => {
  const readme = readFileSync(join(out, 'README.md'), 'utf8')
  assert.ok(readme.includes('percent-encoded, in full-width or other\n  compatibility letters, or split by a character nobody sees, such as a zero-width space, a soft hyphen, a direction mark\n  or a control character; a name is found whether a symbol is read as a gap or as the letters it stands for) is left out'), 'what the matcher folds')
})

test('dist: the README says the folder to host is <out>/site/, where the page lands, and nothing else is written', () => {
  const readme = readFileSync(join(out, 'README.md'), 'utf8')
  assert.ok(readme.includes('`<out>/site/` is the folder to host, here `site/site/`, with `index.html` at\nits top'), 'the folder to host, for the quickstart\'s own line')
  assert.ok(readme.includes('nothing else is written into `<out>/`'), 'nothing beside it')
  assert.ok(readme.includes('Put `<out>/site/` on any static host at that address.'), 'the address-alone section names it too')
  assert.ok(!readme.includes('the page lands there'), 'the old sentence, which put the page in <out>/ itself, is gone')
})

test('dist: the published README is the reader\'s (README.dist.md): no line of this folder\'s tables, no commit, the six looks and the quickstart', async () => {
  const published = readFileSync(join(out, 'README.md'), 'utf8')
  assert.equal(published, readFileSync(join(HERE, 'README.dist.md'), 'utf8'))
  const rows = readFileSync(join(HERE, 'README.md'), 'utf8').split('\n').filter(l => l.startsWith('|'))
  assert.ok(rows.length > 10, 'the source README has its move table')
  for (const row of rows) assert.ok(!published.includes(row), `the published README carries a table line: ${row.slice(0, 80)}`)
  assert.doesNotMatch(published, /\b[0-9a-f]{7,40}\b/, 'it names no commit')
  assert.doesNotMatch(published, /\{\{|\bcommit\b/i)
  const { LOOK_THEMES } = await import('../src/model.ts') as { LOOK_THEMES: readonly string[] }
  for (const look of LOOK_THEMES) assert.ok(published.includes(`\`${look}\``), look)
  for (const line of ['npx portals new our-page --starter group', 'npx portals build our-page --out site --names names.txt --preview', 'Node 22.13 or later', 'MIT']) assert.ok(published.includes(line), line)
})

test('dist: the source package file stays private, its exports on .ts sources (and carried files), so the Hub never sees built files', () => {
  assert.equal(source.private, true)
  for (const [, file] of code) assert.match(file, /^\.\/src\/.+\.tsx?$/)
  for (const [, file] of carried) assert.match(file, /^\.\/(assets|starters)\//)
})

test('dist: the README says which look each starter begins in, as the starters it ships say (the swarm\'s read O)', () => {
  const readme = readFileSync(join(out, 'README.md'), 'utf8').replace(/\s+/g, ' ')
  assert.ok(!readme.includes('Every starter has its own'), 'six starters wear three looks: no starter has its own')
  const look = (starter: string) => /^theme:\s*([a-z]+)/m.exec(readFileSync(join(out, 'starters', `${starter}.yaml`), 'utf8'))?.[1]
  assert.equal(look('group'), 'linen'); assert.equal(look('project'), 'linen'); assert.equal(look('group-account'), 'linen')
  assert.equal(look('library'), 'meadow'); assert.equal(look('collection'), 'meadow'); assert.equal(look('network'), 'atlas')
  assert.ok(readme.includes('`linen` for a group or a project, `meadow` for a library or a collection, `atlas` for a network'), 'the README names them as they are')
  assert.ok(readme.includes('a calendar\'s events, co-fund\'s calls and pools, a repository\'s releases'), 'the sources that need a names list')
  assert.ok(readme.includes('handed in; without either it is refused, before anything is read'), 'a page in a browser needs a names list and a page check')
  // the command opens its own --index and --leave-off files first, and says the left-out count only when any were left
  // out (cli.ts): the README says both as they are (0.3.1, p7D)
  const flat = readme.replace(/\s+/g, ' ')
  assert.ok(flat.includes('without `--names`: refused before any account is read and before any board reads a record; the `--index` and `--leave-off` files given are opened first. An empty list is a list.'), 'what the refusal comes before, and what is opened first, in that order (p7D)')
  assert.ok(!flat.includes('before any account or record is read'), 'the older wording is gone')
  // the leave-off list is applied with or without an index, and a public build that draws read groups needs one (17 Dec 2026)
  assert.ok(flat.includes('with no `--leave-off` list: the list is applied with or without `--index`, and an empty list is a list'), 'the leave-off refusal')
  assert.ok(flat.includes('a leave-off list handed to a page made in memory beside an index opened without it, a preview too'), 'the list beside an index that did not apply it')
  // 0.4.1, the one thing left: the index says which list it applied; a page made in memory opens the index itself
  assert.ok(flat.includes('a leave-off list beside an index opened with another list, a preview too: the index says which list it applied'), 'the list beside an index that applied another')
  assert.ok(flat.includes('A network\'s index is handed in as a way to open it (`openIndex`), never as an index already open'), 'the one way in')
  // 0.4.1, F1 on H: refused on the file alone, the pair said in one sentence, and the browser the same
  assert.ok(flat.includes('public build of it is refused on its file alone, before anything is read or fetched'), 'H refuses first')
  assert.ok(flat.includes('when the page also reads an index the build was not given, the one sentence says both'), 'the pair in one sentence')
  assert.ok(flat.includes('It refuses a public page with no `leave_off` as the command does, before it reads anything.'), 'the browser refuses it too')
  assert.ok(flat.includes('a public build of the group or collection starter as written is refused until `leave_off` is set'), 'the group and collection starters, as written, are a preview only (p89, ruled 17 Dec 2026)')
  // 0.4.1, item I: a snapshot's files, its 14-day rule, and the sample, said as they are (sources/index.ts, indexMade.ts)
  assert.ok(flat.includes('A snapshot older than 14 days is refused, in a preview too'), 'the 14-day rule')
  assert.ok(flat.includes('`snapshot.json` (when the network was read, its accounts, and a sha256 for each other file), `records/`'), 'a snapshot\'s files')
  assert.ok(flat.includes("to see the page before the network's members publish, this package's `samples/snapshot` folder builds a preview (--preview)"), 'the sample, in the refusals\' own words')
  assert.ok(flat.includes('Only this package\'s own file is taken as the sample, known by its sha256: a snapshot marked `sample: true` by hand is held to the 14-day rule like any other, in a preview too.'), 'the exemption is the shipped file only (0.4.1, swarm G1 2)')
  // 0.4.0: one matcher, one gate (LD-2026-084)
  assert.ok(flat.includes('A line `never: <word>` names a word that must never show, anywhere on the page'), 'the never lines')
  assert.ok(flat.includes('Two notes or records drawn one after the other that together make a listed name: the later is left out, and the build line counts it'), 'side by side')
  // 0.4.1 (p7D, THE TILE, RULED: B): the tile always needs --names, and says what it did not read
  assert.ok(flat.includes('It always needs `--names <file>`, an empty file being a list that says nobody is on it, and without one it is refused before anything is read.'), 'the tile always needs a list')
  assert.ok(flat.includes('a file that is not text, a picture or a font, is not read but counted, and its lines say how many, and how many names the pages were checked against'), 'the tile says what it did not read')
  assert.ok(!flat.includes('the tile does not yet say how many'), 'the old tile sentence is gone')
  // 0.3.2 (p7D): a page under a path
  assert.ok(flat.includes('A page is drawn at a domain\'s root and below one alike'), 'the README says a page works below a root')
  assert.ok(flat.includes('The build says how many names it looked for and, when it left any out (a name of one word is not looked for), how many, never which;'), 'the count line as the command says it')
  assert.ok(!flat.includes('without `--names`, before anything is read'), 'the old sentence is gone')
  // swarm W (p7D): what the names refusal covers, where a handle is looked for, and what a browser leaves out
  assert.ok(flat.includes('a page with `opening: reads` (it counts the index), or a file whose own `shelves` hold notes, built without `--names`'), 'the refusal names opening: reads and a file\'s shelves')
  assert.ok(flat.includes('A name and an @handle are looked for in what a note shows and in every file of the build, but two kinds: the package\'s own files (its sheets, fonts and scripts, known by their sha256; in the org-os Hub\'s build, the Hub\'s own app files too) are not read again, and a file that is not text (a picture, a group\'s own font) is not read but counted, and the build\'s line says how many (`portals build`\'s line, the tile\'s, and the Hub\'s build, publishing and screen).'), 'where a name and a handle are looked for, with the gate\'s two exceptions named (swarm A3)')
  assert.ok(!flat.includes('not yet in the rest of the page'), 'the 0.3.1 sentence on handles is gone')
  assert.ok(flat.includes('holds one name or @handle a line that nothing the build writes may show'), 'what a names list keeps out')
  assert.ok(flat.includes('A group with no people file writes it by hand: the names of the people its notes or pages might name who have not said yes to being shown, and their @handles, one a line. An empty file checks against none: it says the list was asked for, not that the page names nobody.'), 'how a group with no people file makes its list, and what an empty one checks (0.4.1, D)')
  assert.ok(flat.includes('A page that draws groups that did not ask to be on it, with no `leave_off`, is built as a preview only (`--preview`): a public build of it is refused on its file alone, before anything is read or fetched, nothing written, and says to give `leave_off` in the file; when the page also reads an index the build was not given, the one sentence says both.'), 'a page with no way to be left off: preview only (0.4.1, H)')
  assert.ok(!flat.includes('still builds: the build warns'), 'the older sentence is gone')
  assert.ok(flat.includes('Whoever the page is meant to name, the group itself included, is left off the list: the file has no line that allows a name. A refused build says which line of the list it met, by its number, never its words; a note\'s caveat that holds a listed name also says the note\'s place (`shelves 1, note 2`).'), 'the wider claim is back: a caveat\'s refusal names its line too (0.4.1)')
  assert.ok(!flat.includes('naming the file only'), 'the narrowed sentence is gone')
  assert.ok(flat.includes('The day each row shows is still the day it was read, never the day published.'), 'a shelf note\'s published day orders a record only (0.4.1, ruled)')
  assert.ok(flat.includes('A label or a slug of nothing but hyphens, underscores and spaces is refused, in the file\'s place.'), 'a separators-only label is refused, not dropped (0.4.1)')
  assert.ok(flat.includes('never a members\' portal, and it reads no org-os folder: a board that reads an instance\'s own files'), 'what a browser leaves out')
})

test('dist: the README says where a library\'s own notes are read from, and which command writes public/api (item J)', () => {
  const readme = readFileSync(join(out, 'README.md'), 'utf8').replace(/\s+/g, ' ')
  assert.ok(readme.includes('`org-os-kms publish --apply` in the instance'), 'the command that writes public/api')
  assert.ok(readme.includes('in `data/kb/` (its own record) and in `public/api/<kind>.json`'), 'both places a note must be')
  assert.ok(readme.includes('A board with `preview: true` is drawn only in a preview'), 'the preview-only board')
})

test('dist: the README says every starter\'s line builds a marked preview, and how the public build is asked for (0.3.1, F and G)', () => {
  const readme = readFileSync(join(out, 'README.md'), 'utf8').replace(/\s+/g, ' ')
  assert.ok(readme.includes('For every starter that line builds a **preview**: its page carries a mark on screen'), 'every starter, a marked preview')
  assert.ok(readme.includes('The public build is the same line without `--preview`.'), 'how the public build is asked for')
})

test('dist: the README says truly what the one form accepts and what it refuses (swarm Q, p7D 16 Dec 2026)', () => {
  const readme = readFileSync(join(out, 'README.md'), 'utf8').replace(/\s+/g, ' ')
  assert.ok(!readme.includes('(host in lowercase, no `:443`, no trailing slash) is refused'), 'the untrue sentence is gone')
  assert.ok(readme.includes('A host in capitals, `:443` and trailing slashes are accepted, and the record keeps the one form'), 'what is accepted')
  assert.ok(readme.includes('an address a browser writes otherwise (an accented path, a host not in ASCII, an empty port) is refused with its one form to write'), 'what is refused')
})

test('dist: the README says a page may be named from an ordinary profile, and that the name is whatever its holder typed, checked (0.4.3, Q21)', () => {
  const readme = readFileSync(join(out, 'README.md'), 'utf8').replace(/\s+/g, ' ')
  assert.ok(readme.includes('or else the display name on the account\'s ordinary profile (`app.bsky.actor.profile`).'), 'the ordinary profile names the page')
  assert.ok(readme.includes('That display name is whatever the account\'s holder typed: it is checked by the names list and the amount rule like every word the page draws'), 'p7D\'s condition: whatever its holder typed, checked')
  assert.ok(readme.includes('no handle and no description of the ordinary profile is read, and only its record at `self`.'), 'name only, the self record only')
  assert.ok(readme.includes('A name, either kind\'s, is drawn without the characters that turn or hide what is around them (joiners kept), and one of nothing seen is no name.'), 'p7D\'s lead 3, corrected')
  assert.ok(readme.includes('Such a page\'s dry run takes `--names <file>`, as its build does, and refuses what its build would.'), 'p7D\'s lead 2')
  assert.ok(!readme.includes('needs the organisation\'s profile record on the account, which org-os publishes.'), 'the old sentence is gone')
  assert.ok(readme.includes('a page named from its account\'s ordinary profile is listed only where its file says `listed: true`, never by default'), 'Explore: listed only by the file\'s word')
})

test('dist: the README says where a subject\'s label is written, and what a preview does without an index (Catalunya 13 and 16)', () => {
  const readme = readFileSync(join(out, 'README.md'), 'utf8').replace(/\s+/g, ' ')
  assert.ok(readme.includes('A subject is drawn by its label where the portal file gives one, on the board\'s source: `library: { own: true, subjects: 12, labels: { baix-llobregat: Baix Llobregat } }`'), 'where a label is written')
  assert.ok(readme.includes('A label no note carries is said by the build, never refused.'), 'an unused label')
  assert.ok(readme.includes('a preview with no `--index` leaves out, and says, the boards that read the network\'s index'), 'a preview without an index')
})
