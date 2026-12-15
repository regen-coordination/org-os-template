// The engine's vitest setup (tests/v2/no-network.setup.ts, line d, step 7): no test reaches beyond this machine. Each case
// checks the guard is in place before it asks for anything, so without the setup it fails without a request.
import { expect, test } from 'vitest'
import { request as httpsRequest } from 'node:https'
import { readFileSync } from 'node:fs'

const guarded = () => expect((globalThis.fetch as unknown as Record<symbol, unknown>)[Symbol.for('org-os.no-network')], 'the no-network setup is not loaded: nothing was asked').toBe(true)
// The refusals these cases cause on purpose are cleared, so they do not fail the case; any other one does.
const onPurpose = async (fn: () => unknown) => {
  const r = (globalThis as unknown as Record<symbol, { refused: string[] }>)[Symbol.for('org-os.no-network.state')].refused
  const n = r.length
  try { await fn() } finally { r.length = n }
}

test('the engine’s vitest.config.ts loads the no-network setup into every test file', () => {
  expect(readFileSync(new URL('../../vitest.config.ts', import.meta.url), 'utf8')).toMatch(/setupFiles: \[[^\]]*'tests\/v2\/no-network\.setup\.ts'/)
})

test('a fetch or an https request beyond this machine is refused, the address named', async () => {
  guarded()
  await onPurpose(async () => {
    await expect(fetch('https://plc.example/did:plc:invented')).rejects.toThrow(/no network in tests: https:\/\/plc\.example/)
    expect(() => httpsRequest('https://example.org/')).toThrow(/no network in tests: https:\/\/example\.org/)
  })
})
