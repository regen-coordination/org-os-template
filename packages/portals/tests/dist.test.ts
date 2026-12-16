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

let base = '', nm = '', out = ''
before(() => {
  base = mkdtempSync(join(tmpdir(), 'portals-dist-'))
  nm = join(base, 'node_modules')
  out = join(nm, '@org-os', 'portals')
  mkdirSync(join(nm, '@types'), { recursive: true })
  writeFileSync(join(base, 'package.json'), '{ "type": "module", "private": true }\n')
  execFileSync(process.execPath, [join(HERE, 'scripts/build-dist.mjs'), out], { stdio: 'pipe' })
  execFileSync(process.execPath, [join(HERE, '../show-rule/scripts/build-dist.mjs'), join(nm, '@org-os', 'show-rule')], { stdio: 'pipe' })
  for (const p of ['react', 'react-dom', 'yaml']) symlinkSync(join(HERE, 'node_modules', p), join(nm, p), 'dir')
  for (const p of ['react', 'react-dom']) symlinkSync(join(HERE, 'node_modules/@types', p), join(nm, '@types', p), 'dir')
  symlinkSync(join(ROOT, 'node_modules/@types/node'), join(nm, '@types', 'node'), 'dir')
})
after(() => rmSync(base, { recursive: true, force: true }))

test('dist seam: the template\'s lines are the source seam\'s, one for one, each path turned into the show rule\'s name for it', () => {
  const lines = (text: string) => [...text.matchAll(/^export \{([^}]*)\} from '([^']+)'$/gm)].map(m => ({ names: m[1]!.split(',').map(s => s.trim()).filter(Boolean), from: m[2]! }))
  const src = lines(readFileSync(join(HERE, 'src/showRule.ts'), 'utf8'))
  const tpl = lines(readFileSync(join(HERE, 'src/showRule.dist.ts.in'), 'utf8'))
  assert.ok(src.length >= 5, 'the source seam has its lines')
  assert.deepEqual(tpl.map(l => l.names), src.map(l => l.names))
  const named = (path: string) => { const f = /^\.\.\/\.\.\/show-rule\/src\/([\w-]+)\.mjs$/.exec(path)?.[1]; return f === 'index' ? '@org-os/show-rule' : `@org-os/show-rule/${f}` }
  assert.deepEqual(tpl.map(l => l.from), src.map(l => named(l.from)))
  const exported = Object.keys((json(join(HERE, '../show-rule/package.json')) as { exports: Record<string, string> }).exports).map(k => `@org-os/show-rule${k.slice(1)}`)
  for (const l of tpl) assert.ok(exported.includes(l.from), `${l.from} is a path the show rule exports`)
})

test('dist seam: the published seam exports exactly the names the source seam does, with the same values', async () => {
  const built = await import(pathToFileURL(join(out, 'src/showRule.js')).href) as Record<string, unknown>
  const src = await import('../src/showRule.ts') as Record<string, unknown>
  assert.deepEqual(Object.keys(built).sort(), Object.keys(src).sort())
  assert.deepEqual(values(built), values(src))
  assert.doesNotMatch(readFileSync(join(out, 'src/showRule.js'), 'utf8'), /\.\.\/\.\.\/show-rule/)
})

test('dist: nothing built names a \'.ts\' file or a path leaving the package; every package it names is in the package file', () => {
  const pkg = json(join(out, 'package.json')) as { dependencies: Record<string, string>, peerDependencies: Record<string, string> }
  const named = new Set<string>()
  for (const f of filesOf(join(out, 'src'))) {
    assert.match(f, /\.(js|d\.ts)$/, f)
    for (const s of specifiers(readFileSync(join(out, 'src', f), 'utf8'))) {
      if (s.startsWith('node:')) continue
      if (s.startsWith('.')) {
        assert.doesNotMatch(s, /\.tsx?$/, `${f}: ${s}`)
        assert.ok(!relative(join(out, 'src'), join(out, 'src', dirname(f), s)).startsWith('..'), `${f}: ${s}`)
        assert.ok(existsSync(join(out, 'src', dirname(f), s)), `${f}: ${s} was written`)
      } else named.add(s.startsWith('@') ? s.split('/').slice(0, 2).join('/') : s.split('/')[0]!)
    }
  }
  assert.deepEqual([...named].sort(), [...Object.keys(pkg.dependencies), ...Object.keys(pkg.peerDependencies)].sort())
})

test('dist: the published package file', () => {
  const pkg = json(join(out, 'package.json')) as Record<string, any>
  assert.equal(pkg.name, '@org-os/portals')
  assert.equal(pkg.version, '0.1.0')
  assert.equal(pkg.license, 'MIT')
  assert.equal(pkg.type, 'module')
  assert.equal(pkg.private, undefined)
  assert.equal(pkg.publishConfig, undefined)
  assert.deepEqual(pkg.engines, { node: '>=22.13.0' })
  assert.deepEqual(pkg.files, [...(existsSync(join(HERE, 'bin')) ? ['src/', 'bin/'] : ['src/']), 'assets/', 'starters/', 'WORDS.md'])
  assert.deepEqual(pkg.dependencies, { '@org-os/show-rule': '^0.1.0', yaml: source.dependencies.yaml })
  assert.deepEqual(pkg.peerDependencies, source.peerDependencies)
  assert.deepEqual(Object.keys(pkg.exports), Object.keys(source.exports))
  for (const [part, file] of code) {
    const js = file.replace(/\.tsx?$/, '.js')
    assert.deepEqual(pkg.exports[part], { types: js.replace(/\.js$/, '.d.ts'), default: js }, part)
  }
  for (const [part, file] of carried) {
    assert.equal(pkg.exports[part], file, part)
    assert.ok(readFileSync(join(out, file)).equals(readFileSync(join(HERE, file))), `${part} is the source's bytes`)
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

test('dist: assets (the fonts with their licences), starters and WORDS.md are the source\'s bytes; the LICENSE is MIT', () => {
  for (const d of ['assets', 'starters']) {
    assert.deepEqual(filesOf(join(out, d)), filesOf(join(HERE, d)), d)
    for (const f of filesOf(join(HERE, d))) assert.ok(readFileSync(join(out, d, f)).equals(readFileSync(join(HERE, d, f))), `${d}/${f}`)
  }
  for (const f of ['OFL-Allo.txt', 'OFL-PlexMono.txt']) assert.ok(existsSync(join(out, 'assets/fonts', f)), f)
  assert.equal(readFileSync(join(out, 'WORDS.md'), 'utf8'), readFileSync(join(HERE, 'WORDS.md'), 'utf8'))
  assert.match(readFileSync(join(out, 'LICENSE'), 'utf8'), /^MIT License/)
})

test('dist: the source package file stays private, its exports on .ts sources (and carried files), so the Hub never sees built files', () => {
  assert.equal(source.private, true)
  for (const [, file] of code) assert.match(file, /^\.\/src\/.+\.tsx?$/)
  for (const [, file] of carried) assert.match(file, /^\.\/assets\//)
})
