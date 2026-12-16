// The engine checks itself from its own folder (portals issue #6): its own type check, at a pinned TypeScript, and its
// own copy of the no-network setup. Nothing its scripts run reaches a path outside this package, so the checks go with
// it when it leaves org-os. Each network case checks the guard is in place before it asks for anything, so without the
// setup it fails without a request.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
const lock = JSON.parse(readFileSync(join(root, 'package-lock.json'), 'utf8'))
const SETUP = join(root, 'scripts', 'no-network-setup.mjs')
const guarded = () => assert.equal((globalThis.fetch as any)?.[Symbol.for('org-os.no-network')], true, 'the no-network setup is not loaded: nothing was asked')
const onPurpose = async (fn: () => unknown) => {
  const r = (globalThis as any)[Symbol.for('org-os.no-network.refused')]
  const n = r.length
  try { await fn() } finally { r.length = n }
}

test('the type check is the package\'s own: tsc on its own tsconfig, from a TypeScript pinned exactly and locked', () => {
  assert.equal(pkg.scripts.typecheck, 'tsc -p tsconfig.json')
  const v = pkg.devDependencies?.typescript
  assert.match(v ?? '', /^\d+\.\d+\.\d+$/, `typescript is pinned to one version, not a range: ${v}`)
  assert.equal(lock.packages?.['node_modules/typescript']?.version, v, 'the lock holds the pinned TypeScript')
  assert.equal(lock.packages?.['']?.devDependencies?.typescript, v, 'the lock was written from this package file')
})

test('no script of the package reaches a path outside its folder', () => {
  for (const [name, line] of Object.entries(pkg.scripts as Record<string, string>)) {
    assert.doesNotMatch(line, /\.\.\//, `script ${name} reaches outside the package: ${line}`)
  }
  assert.match(pkg.scripts.test, /--import[= ]\.\/scripts\/no-network-setup\.mjs/)
  assert.ok(existsSync(SETUP), 'the package has its own copy of the no-network setup')
})

test('the setup is the framework\'s, line for line but its head comment, while the engine lives in org-os', () => {
  const code = (f: string) => readFileSync(f, 'utf8').split('\n').filter((l) => !l.startsWith('//')).join('\n')
  const framework = join(root, '..', 'toolkit-framework', 'scripts', 'no-network-setup.mjs')
  assert.equal(code(SETUP), code(framework), 'the engine\'s copy and the framework\'s setup differ in code: change both, or neither')
})

test('a fetch beyond this machine is refused, the address named', async () => {
  guarded()
  await onPurpose(async () => {
    await assert.rejects(fetch('https://example.org/x'), /no network in tests: https:\/\/example\.org/)
    await assert.rejects(fetch(new URL('http://10.0.0.5:8080/x')), /no network in tests: http:\/\/10\.0\.0\.5:8080/)
  })
})

test('this machine is let through: a server a test starts on 127.0.0.1 answers', async () => {
  guarded()
  const server = createServer((_, res) => res.end('here'))
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok))
  try {
    const port = (server.address() as { port: number }).port
    assert.equal(await (await fetch(`http://127.0.0.1:${port}/`)).text(), 'here')
  } finally { await new Promise((ok) => server.close(ok)) }
})

test('a file whose code swallows the refusal still fails, the address named', () => {
  guarded()
  const dir = mkdtempSync(join(tmpdir(), 'portals-no-network-'))
  const file = join(dir, 'swallows.test.mjs')
  writeFileSync(file, "import { test } from 'node:test';\ntest('swallows', async () => { try { await fetch('https://example.org/'); } catch {} });\n")
  const env = { ...process.env }
  delete env.NODE_TEST_CONTEXT
  const run = spawnSync(process.execPath, ['--import', SETUP, '--test', file], { encoding: 'utf8', timeout: 60_000, env })
  assert.notEqual(run.status, 0, `the file passed: ${run.stdout}`)
  assert.match(run.stdout + run.stderr, /NO-NETWORK: refused https:\/\/example\.org/)
  assert.match(run.stdout + run.stderr, /NO-NETWORK: this file tried to reach beyond this machine 1 time\(s\): https:\/\/example\.org/)
})
