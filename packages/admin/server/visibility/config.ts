// packages/admin/server/visibility/config.ts
//
// data/visibility.yaml as the gate reads it (L5 spec §9.2): through `readFullPolicy` (R-L5-2.3), never `readPolicy`, so a
// field meant as a hat or a role that L8 would read as members admits nobody here. Read through the repository's read
// cache (L9 §7.6, server/hosted/readCache.ts): read again only when the file changes, and on every request while it is
// too fresh for the cache to vouch for.

import { join } from 'node:path'
import { parse } from 'yaml'
import { heldByName } from '../../lib/data-validate.mjs'
import { filesUnmatched, readFilesPolicy, readFullPolicy, stricterOf, type FilesPolicy, type VisibilityPolicy } from '../../lib/visibility.mjs'
import { deepFreeze, readCacheFor } from '../hosted/readCache.ts'

export type { FilesPolicy, VisibilityPolicy }

const REL = join('data', 'visibility.yaml')

/** No policy: every collection is members (rule 2), so nothing is public. A file that cannot be read reads the same way,
 *  which fails closed for the public. */
const empty = (): VisibilityPolicy => deepFreeze({ collections: {}, defaults: {} })

/** The policy a text holds; the empty one when it cannot be read. Frozen: every request shares it. */
function policyOf(text: string): VisibilityPolicy {
  try { return deepFreeze(readFullPolicy(parse(text)).policy) } catch { return empty() }
}

/** The repository's visibility policy (a missing file: the empty one). */
export function readConfig(repo: string): VisibilityPolicy {
  try { return readCacheFor(repo).get(join(repo, REL), policyOf) } catch { return empty() }
}

/**
 * The policy a write is judged under (DAO-OS L6 Task 11 review I-4): data/visibility.yaml as it is, or, when the write's
 * own ops edit that file whole, the stricter of it and the text the write leaves (`stricterOf`, field by field). A
 * narrowing in the same change then keeps what it restricts out of git: a move's field stays in the store, and a value
 * typed into a git record is refused. A text that cannot be read leaves the policy as it is (its file op is refused).
 */
export function commitPolicy(repo: string, ops: readonly unknown[]): VisibilityPolicy {
  const now = readConfig(repo)
  const edit = ops.find((o): o is { text: unknown } => typeof o === 'object' && o !== null && (o as { op?: unknown }).op === 'file'
    && (o as { path?: unknown }).path === 'data/visibility.yaml')
  if (!edit || typeof edit.text !== 'string') return now
  let after: VisibilityPolicy
  try { after = readFullPolicy(parse(edit.text)).policy } catch { return now }
  return stricterOf(now, after)
}

/** A `files` section that cannot be read: every data/** path at a level that admits nobody (0.7.2). */
const CLOSED: FilesPolicy = deepFreeze({ default: undefined, paths: {} })

/** The `files` section a text holds, or null when it has none. A text that cannot be read but names a `files` key reads
 *  as CLOSED, so a broken section closes the files and never opens them; one that names none stays 0.7.1's (opt-in). */
function filesOf(text: string): FilesPolicy | null {
  try {
    const files = readFilesPolicy(parse(text))
    return files === null ? null : deepFreeze(files)
  } catch { return /^\s*files\s*:/m.test(text) ? CLOSED : null }
}

/** The repository's `files` section (0.7.2, raw file reads by Role), through the read cache; null: none, or no file. */
export function readFilesConfig(repo: string): FilesPolicy | null {
  try { return readCacheFor(repo).get(join(repo, REL), filesOf) } catch (err) {
    // No file: no section (0.7.1's behaviour). Any other failure to read it (a checkout mid-way, a permission) closes the
    // files for that request rather than opening them (review I8).
    return (err as NodeJS.ErrnoException)?.code === 'ENOENT' ? null : CLOSED
  }
}

/** 0.7.9: what is said of each listed path that keeps no file here (lib/visibility.mjs `filesUnmatched`), at the house's
 *  start and to a Steward by GET /api/visibility: the path in quotes, so a space in it shows, and why. */
export function filesUnmatchedSaid(repo: string): string[] {
  return filesUnmatched(readFilesConfig(repo), heldByName(repo)).map(({ key, message }) => `${JSON.stringify(key)}: ${message}.`)
}
