// packages/show-rule/src/leave-off.mjs (moved from packages/admin/lib/federation/ with line c: the leave-off list is
// one of the show rule's four parts, STEP-C §3; reading the list's file stays in admin, server/portal/v2/leaveOff.ts)
//
// Who asked to be left off (org-os-network docs/LEAVE-OFF.md §1), the network's own rule: by account or by whole address, never by
// host. Where one address is inside the other it cannot be told whether the request means this one, and the answer is to ask. The
// rule is held to the network's table of cases by tests/network-index/leave-off.test.ts. Pure; no imports.

const DID = /^did:[a-z]+:[A-Za-z0-9._:%-]+$/
const FILES = /\/(index\.html?|\.well-known\/knowledge\.json|api\/[^?]*\.json)$/

/** An address as two people can write it, or null. Scheme, www., a host's trailing dot, case, a last slash, a fragment and kms's
 *  own files don't count.
 *  @param {unknown} s */
function addressOf(s) {
  if (typeof s !== 'string') return null
  /** @type {URL} */ let u
  try { u = new URL(s) } catch { return null }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null
  let path = u.pathname
  try { path = decodeURIComponent(path) } catch { /* as it is */ }
  // A host's trailing dot (the root) names the same host (LIB4 S2); the port stays.
  const host = u.hostname.replace(/\.$/, '').replace(/^www\./, '') + (u.port ? `:${u.port}` : '')
  return { host, path: path.toLowerCase().replace(FILES, '').replace(/\/+$/, ''), query: u.search }
}
/** @typedef {NonNullable<ReturnType<typeof addressOf>>} Address */
const same = (/** @type {Address} */ a, /** @type {Address} */ b) => a.host === b.host && a.path === b.path && a.query === b.query
const inside = (/** @type {string} */ a, /** @type {string} */ b) => a.startsWith(`${b}/`)
/** One is inside the other, by path or by subdomain, or they differ only in what follows the `?`. @param {Address} a @param {Address} b */
const near = (a, b) => (a.host === b.host ? a.path === b.path || inside(a.path, b.path) || inside(b.path, a.path) : a.host.endsWith(`.${b.host}`) || b.host.endsWith(`.${a.host}`))

/** @typedef {{ sites: readonly unknown[], dids: readonly unknown[] }} Thing  everything one group is known by */
/** @typedef {{ answer: (thing: Thing) => 'off' | 'ask' | 'no' }} LeaveOff */

/** A list, judged; null for what is not one. Never read as empty: an empty list shows everybody.
 *  @param {unknown} given @returns {LeaveOff | null} */
export function leaveOffOf(given) {
  if (given === null || typeof given !== 'object' || Array.isArray(given)) return null
  const { dids, sites = [], checked = [], ...rest } = /** @type {Record<string, unknown>} */ (given)
  if (!Object.keys(rest).every(k => k === 'note') || !Array.isArray(dids) || !Array.isArray(sites) || !Array.isArray(checked)) return null
  const whole = (/** @type {unknown} */ v) => { const a = addressOf(v); return a !== null && /^https:/i.test(String(v)) && a.host.includes('.') }
  if (!dids.every(d => typeof d === 'string' && DID.test(d)) || ![...sites, ...checked].every(whole)) return null
  const off = new Set(dids)
  const asked = sites.map(s => /** @type {Address} */ (addressOf(s)))
  const looked = checked.map(s => /** @type {Address} */ (addressOf(s)))
  return {
    answer(thing) {
      if (thing.dids.some(d => off.has(d))) return 'off'
      const here = thing.sites.map(addressOf).filter(a => a !== null)
      if (here.some(b => asked.some(a => same(a, b)))) return 'off'
      const open = here.filter(b => !looked.some(a => same(a, b)))
      return asked.some(a => open.some(b => near(a, b))) ? 'ask' : 'no'
    },
  }
}
