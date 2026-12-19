/** The Hub's reader of an account, given to the engine's account source (line d, step 3): the engine reaches no network by
 *  itself. `resolveDid` and `guardedJson` are the Hub's, built on the shared AT Proto core's one reader, with its words. */
import type { AccountReader } from '@org-os/portals/sources/account'
import { guardedBytes, guardedJson } from '../../federation/remote.ts'
import { resolveDid } from '../../federation/atproto/resolve.ts'
import { LIST_MAX_BYTES, PAGE_LIMIT } from '../../federation/atproto/read.ts'

export const ACCOUNT_READER: AccountReader = {
  resolveDid: (did, guard) => resolveDid(did, guard as Parameters<typeof resolveDid>[1]),
  // the status kept on a refusal, so the engine tells a record that is not there (400/404) from a read that failed (0.4.3)
  json: (url, guard, opts) => guardedJson(url, guard as Parameters<typeof guardedJson>[1], { ...opts, keepStatus: true }),
  // a dataset's preview, for a static build only (line e, phase B): the same guards, the bytes as they came
  bytes: (url, guard, opts) => guardedBytes(url, guard as Parameters<typeof guardedBytes>[1], opts),
  pageLimit: PAGE_LIMIT,
  listMaxBytes: LIST_MAX_BYTES,
}
