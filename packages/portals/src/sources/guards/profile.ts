/** The profile check, M1 (Portals 0.4.9; p7D, "NEWS, p7C's READ RULED" M1 and "FOUR RULINGS" (C), 23 Dec 2026): one module,
 *  used by every board that reads an account (Writing, News, Photos, Books), so a cure lands once. An account's profile
 *  (`app.bsky.actor.profile`, rkey `self`) is read by com.atproto.repo.getRecord before anything of the account is drawn:
 *  - a profile carrying the self-label `!no-unauthenticated` asks not to be shown to people who are not signed in: 'hidden';
 *  - a profile whose `labels` are not as their type says (N2, 0.4.9: read as strictly as guards/labelled.ts reads a
 *    record's: none, or an object with a list of labels, each an object with a string value): 'unread';
 *  - only a profile that is not there is no such ask: the read answers 400, and the account, described
 *    (com.atproto.repo.describeRepo), answers a `collections` list of strings without the profile's (a reader does not keep
 *    the error's name, so the account's own list says it): nothing bars;
 *  - the board's minute ran out on either read: 'late', said as the board's minute says it (0.4.9);
 *  - any other answer, or a read that fails: 'unread'.
 *  A board gives nothing of an account that is 'hidden', 'unread' or 'late', and says why in this module's words
 *  (profileBarSaid), the same on every board (p7D, "PHOTOS' SIX AND BOOKS' TWENTY-ONE", 23 Dec 2026). The reads go through
 *  the board's own reader, guard, cache and minute, handed in as `read`. */
import { LATE_SAID, type Late } from './minute.ts'

/** The profile an account keeps, and the self-label on it that asks not to be shown to people who are not signed in. */
export const PROFILE = 'app.bsky.actor.profile', NOT_SIGNED_IN = '!no-unauthenticated'
const GET = 'com.atproto.repo.getRecord', DESCRIBE = 'com.atproto.repo.describeRepo'
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/** Whether an account's description (com.atproto.repo.describeRepo) says it holds no profile: its collections are a list
 *  of strings and the profile's is not among them. Anything else is not that. */
export function noProfileIn(body: unknown): boolean {
  const c = body && typeof body === 'object' ? (body as { collections?: unknown }).collections : undefined
  return Array.isArray(c) && c.every(x => typeof x === 'string') && !c.includes(PROFILE)
}
/** What a profile record's `labels` say (N2; p7D, "0.4.9 AT e7abdc25, p7C's ONE READ RULED", 23 Dec 2026), read as strictly
 *  as guards/labelled.ts reads a record's: none (absent or null) is nothing; an object with a list of labels, each an object
 *  with a string value, is read for the self-label that asks not to be shown to people who are not signed in ('hidden');
 *  any other shape cannot be read ('unread'), and the account is not drawn. */
export function profileLabels(value: unknown): 'hidden' | 'unread' | undefined {
  const labels = isObj(value) ? value.labels : undefined
  if (labels === undefined || labels === null) return undefined
  if (!isObj(labels) || !Array.isArray(labels.values) || !labels.values.every(l => isObj(l) && typeof l.val === 'string')) return 'unread'
  return labels.values.some(l => (l as Record<string, unknown>).val === NOT_SIGNED_IN) ? 'hidden' : undefined
}
/** Whether a profile record carries, as its type says, the self-label that asks not to be shown to people who are not
 *  signed in. */
export const hidesFromLoggedOut = (value: unknown): boolean => profileLabels(value) === 'hidden'

/** One read's answer, as a board's reader gives it: its JSON, or its problem (with the server's status where it answered
 *  one), or LATE where the board's minute ran out. */
export type ProfileRead = { json: unknown } | { problem: string; status?: number } | Late
/** What the profile check found: 'hidden', 'unread', 'late', or nothing that bars. */
export type ProfileBar = 'hidden' | 'unread' | 'late' | undefined

/** The profile check of one account (a DID), its two reads asked through `read` (an XRPC method on the account's own
 *  server and its query). */
export async function profileBars(did: string, read: (method: string, query: Record<string, string>) => Promise<ProfileRead>): Promise<ProfileBar> {
  const asked = async (method: string, query: Record<string, string>): Promise<ProfileRead> => { try { return await read(method, query) } catch { return { problem: 'Not read: its server could not be read.' } } }
  const got = await asked(GET, { repo: did, collection: PROFILE, rkey: 'self' })
  if (typeof got === 'symbol') return 'late'
  if ('problem' in got) {
    if (got.status !== 400) return 'unread'
    const repo = await asked(DESCRIBE, { repo: did })
    if (typeof repo === 'symbol') return 'late'
    return 'problem' in repo || !noProfileIn(repo.json) ? 'unread' : undefined
  }
  // fails closed, never open (p7D, "THE LEFTOVERS RULED" (i)): an answer whose value is not an object, or whose uri is not
  // this account's own profile record (rkey self), cannot be read
  if (!isObj(got.json) || !isObj(got.json.value) || got.json.uri !== `at://${did}/${PROFILE}/self`) return 'unread'
  return profileLabels(got.json.value)
}

/** Why a board gives nothing of an account its profile check barred, as a clause, in one wording on every board: the
 *  profile named as the board's sentence names it (`profile`: 'its profile', "its account's profile", "the account's
 *  profile"); 'late' is said as the board's minute says it, whatever names the profile. */
export function profileBarSaid(bar: Exclude<ProfileBar, undefined>, profile = 'its profile'): string {
  return bar === 'hidden' ? `${profile} asks not to be shown to people who are not signed in` : bar === 'unread' ? `${profile} could not be read` : LATE_SAID
}
