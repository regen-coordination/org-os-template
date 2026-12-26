// The access log when hosted (L9 spec §7.4, Q-L9-7): one JSON line per request, { t, method, route, status, ms }, and
// `limited: true` on a 503 that is a rate limit. The
// route is the path the answering route was registered with (`/api/proposals/:id`, ruling P2a's lookup), `-` when no
// route answered; never the request's own path, its query, a cookie, an address or an actor.
import type { ServerResponse } from 'node:http'
import type { Context, MiddlewareHandler } from 'hono'
import { agentRoute } from '../agents/provider.ts'
import { answeringRoute } from './writes.ts'

/** The status that was sent: an agents' address is answered by the protocol library, past the app (0.7.10). */
const statusOf = (c: Context): number =>
  c.res.headers.has('x-hono-already-sent') ? (c.env as { outgoing: ServerResponse }).outgoing.statusCode : c.res.status

/** Set on a request refused for asking too often whose status does not say so (a 503): the line then has `limited`. */
export const LIMITED = 'limited'

export function accessLog(write: (line: string) => void): MiddlewareHandler {
  return async (c, next) => {
    const started = performance.now()
    try {
      await next()
    } finally {
      const line = { t: new Date().toISOString(), method: c.req.method, route: agentRoute(c.req.path) ?? answeringRoute(c) ?? '-', status: statusOf(c), ms: Math.round(performance.now() - started), ...(c.get(LIMITED) === true ? { limited: true } : {}) }
      try { write(JSON.stringify(line)) } catch { /* a log that fails is not the request's failure */ }
    }
  }
}
