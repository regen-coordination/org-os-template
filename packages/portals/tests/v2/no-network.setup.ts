// tests/v2/no-network.setup.ts — the engine's vitest setup (line d, step 7), a copy of admin's tests/no-network.setup.ts
// (the packages share no module): no test reaches beyond this machine. A fetch, or an
// http(s) request (default or named import), to any host but this one (localhost, 127.0.0.0/8, ::1) is refused with the
// address named, on stderr at once and in the error thrown; and the test during which it happened fails after it, even
// where the code under test caught the refusal and went on. The servers tests start on 127.0.0.1 are let through, and a
// test that answers for a host stubs fetch itself (vi.stubGlobal), which this does not touch. Not covered: processes a
// test spawns (they do not run this file), and node:net/tls, which the server does not use to reach out.
// The same rule as the kms and framework packages' scripts/no-network-setup.mjs; written after a kms test of 4 Dec
// 2026 asked the real PLC directory for a made-up DID because nothing there said no.
import { afterEach } from 'vitest'
import http from 'node:http'
import https from 'node:https'
import { syncBuiltinESMExports } from 'node:module'

const MARK = Symbol.for('org-os.no-network')
const STATE = Symbol.for('org-os.no-network.state')
type State = { refused: string[] }
const g = globalThis as unknown as Record<symbol, State | undefined>
const state: State = (g[STATE] ??= { refused: [] })

function local(hostname: string | null | undefined): boolean {
  const h = String(hostname ?? '').toLowerCase().replace(/^\[|\]$/g, '')
  return h === 'localhost' || h.endsWith('.localhost') || /^127(\.\d{1,3}){3}$/.test(h) || h === '::1'
}

function refuse(origin: string): Error {
  state.refused.push(origin)
  console.error(`NO-NETWORK: refused ${origin} (a test may not reach beyond this machine)`)
  return new Error(`no network in tests: ${origin}`)
}

if (!(globalThis.fetch as unknown as Record<symbol, unknown>)[MARK]) {
  const realFetch = globalThis.fetch
  const guardedFetch = async function fetch(input: string | URL | Request, init?: RequestInit) {
    const u = new URL(input instanceof Request ? input.url : String(input))
    if (!local(u.hostname)) throw refuse(u.origin)
    return realFetch(input, init)
  }
  ;(guardedFetch as unknown as Record<symbol, unknown>)[MARK] = true
  globalThis.fetch = guardedFetch as typeof fetch

  for (const [mod, protocol] of [[http, 'http:'], [https, 'https:']] as const) {
    for (const name of ['request', 'get'] as const) {
      const real = mod[name] as (...a: unknown[]) => unknown
      ;(mod as unknown as Record<string, unknown>)[name] = function guarded(this: unknown, ...args: unknown[]) {
        const first = args[0]
        let protocolOf: string = protocol
        let hostname: string | undefined
        let port: string | number | undefined
        if (typeof first === 'string' || first instanceof URL) {
          const u = new URL(String(first)); protocolOf = u.protocol; hostname = u.hostname; port = u.port
        } else if (first && typeof first === 'object') {
          const o = first as { socketPath?: string; protocol?: string; hostname?: string; host?: string; port?: string | number }
          if (o.socketPath) return real.apply(this, args)
          protocolOf = o.protocol || protocol
          hostname = o.hostname ?? String(o.host ?? 'localhost').replace(/:\d+$/, '')
          port = o.port
        }
        if (!local(hostname ?? 'localhost')) throw refuse(`${protocolOf}//${hostname}${port ? `:${port}` : ''}`)
        return real.apply(this, args)
      }
    }
  }
  syncBuiltinESMExports()
}

afterEach(() => {
  if (!state.refused.length) return
  const r = [...new Set(state.refused)]
  state.refused.length = 0
  throw new Error(`no network in tests: this test tried to reach ${r.join(', ')}`)
})
