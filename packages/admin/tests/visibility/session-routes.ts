// Every route under /api/session/, in one of two lists (0.7.10, Ruling 6). The gate lets every path there through
// (publicMayAsk), so each route refuses for itself, and a route in neither list fails gate.test.ts. A new one goes here and,
// when it is the asker's own, into the proofs of own-things.test.ts, which walk the second list.

/** The public's own: who is signed in, signing in and out, and where a sign-in comes back. */
export const PUBLICS_OWN: readonly string[] = [
  'GET /api/session', 'DELETE /api/session',
  'POST /api/session/nonce', 'POST /api/session', // a wallet
  'POST /api/session/email', 'POST /api/session/link', // an emailed link
  'POST /api/session/atproto/start', 'GET /api/session/atproto/callback', // a Bluesky or Certified account
]
/** The asker's own things: refused signed out, and never another person's. */
export const ASKERS_OWN: readonly string[] = [
  'GET /api/session/atproto/links', 'DELETE /api/session/atproto/links/:did',
  'GET /api/session/agents', 'DELETE /api/session/agents/:id',
]
