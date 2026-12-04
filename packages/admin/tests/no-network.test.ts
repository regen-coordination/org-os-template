// The standing setup (tests/no-network.setup.ts, one of vitest.config.ts's setupFiles): no test reaches beyond this
// machine. A fetch or an http(s) request to any other host is refused with the address named, and a test whose code
// swallowed that refusal still fails. Each case checks the guard is in place before it asks for anything, so without the
// setup it fails without a request. A test that means to answer for a host stubs fetch itself (vi.stubGlobal), as before.
import { expect, test } from 'vitest'
import { createServer } from 'node:http'
import https, { request as httpsRequest } from 'node:https'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { AddressInfo } from 'node:net'

const here = dirname(fileURLToPath(import.meta.url))
const SETUP = join(here, 'no-network.setup.ts')
const guarded = () => expect((globalThis.fetch as unknown as Record<symbol, unknown>)[Symbol.for('org-os.no-network')], 'the no-network setup is not loaded: nothing was asked').toBe(true)
// The refusals these cases cause on purpose are cleared, so they do not fail the case; any other one does.
const onPurpose = async (fn: () => unknown) => {
  const r = (globalThis as unknown as Record<symbol, { refused: string[] }>)[Symbol.for('org-os.no-network.state')].refused
  const n = r.length
  try { await fn() } finally { r.length = n }
}

test('vitest.config.ts loads the no-network setup into every test file', () => {
  expect(readFileSync(join(here, '..', 'vitest.config.ts'), 'utf8')).toMatch(/setupFiles: \[[^\]]*'tests\/no-network\.setup\.ts'/)
})

test('a fetch beyond this machine is refused, the address named', async () => {
  guarded()
  await onPurpose(async () => {
    await expect(fetch('https://plc.directory/did:plc:peer')).rejects.toThrow(/no network in tests: https:\/\/plc\.directory/)
    await expect(fetch(new URL('http://10.0.0.5:8080/x'))).rejects.toThrow(/no network in tests: http:\/\/10\.0\.0\.5:8080/)
    await expect(fetch(new Request('https://example.org/'))).rejects.toThrow(/no network in tests: https:\/\/example\.org/)
  })
})

test('an http(s) request beyond this machine is refused too, however the module was imported', async () => {
  guarded()
  await onPurpose(() => {
    expect(() => httpsRequest('https://example.org/')).toThrow(/no network in tests: https:\/\/example\.org/)
    expect(() => https.get({ hostname: 'example.org', path: '/' })).toThrow(/no network in tests: https:\/\/example\.org/)
  })
})

test('this machine is let through: a server a test starts on 127.0.0.1 answers', async () => {
  guarded()
  const server = createServer((_, res) => res.end('here'))
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok))
  try {
    const res = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/`)
    expect(await res.text()).toBe('here')
  } finally { await new Promise((ok) => server.close(ok)) }
})

test('a test whose code swallows the refusal still fails, with the address named', () => {
  guarded()
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'admin-no-network-'))) // vite reads the real path (/private/var on macOS)
  writeFileSync(join(dir, 'swallows.test.ts'), "test('swallows', async () => { try { await fetch('https://plc.directory/did:plc:peer') } catch {} })\n")
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('VITEST') && k !== 'NODE_ENV')) // its own run
  const vitest = join(here, '..', 'node_modules', 'vitest', 'vitest.mjs')
  writeFileSync(join(dir, 'vitest.config.mjs'), `export default { server: { fs: { allow: [${JSON.stringify(dir)}, ${JSON.stringify(join(here, '..'))}] } }, test: { globals: true, include: ['*.test.ts'], setupFiles: [${JSON.stringify(SETUP)}] } }\n`)
  const run = spawnSync(process.execPath, [vitest, 'run', '--root', dir, '--config', join(dir, 'vitest.config.mjs')], { encoding: 'utf8', timeout: 60_000, env, cwd: join(here, '..') })
  const out = (run.stdout + run.stderr).replace(/\x1b\[[0-9;]*m/g, '')
  expect(run.status, out).not.toBe(0)
  expect(out).toMatch(/NO-NETWORK: refused https:\/\/plc\.directory/)
  expect(out).toMatch(/no network in tests: this test tried to reach https:\/\/plc\.directory/)
})
