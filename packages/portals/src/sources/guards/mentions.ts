/** The mentions guard, S1 + S2 (Portals 0.4.9; p7D, "0.4.9 AT e7abdc25, p7C's ONE READ RULED", 23 Dec 2026): the fifth shared
 *  guard, one module used by every board that draws words people wrote with facets in them (News, Photos), so a cure lands
 *  once. News's rule, moved here unchanged:
 *  - more facets than a page reads (FACETS_MAX): the whole post or gallery is left out, counted ('facets'), never drawn
 *    with its tail unread (S1);
 *  - a facet that mentions an account (any feature whose type ends `#mention`), the old `entities` of type mention, or a
 *    link (in a facet, or one the record carries beside them: an outside link card) to another account's profile or post
 *    on bsky.app or to an at:// address of another authority: left out as a mention, counted ('mention') (S2).
 *  A link to the account's own profile, post or address, by its DID or a handle of its own (`own`: the handles its DID
 *  document names whose own file names the DID back, ownNamesOf), is not a mention. */
import { HANDLE } from '../../shape.ts'

/** The most facets read of one post or gallery: past it, the whole thing is left out. */
export const FACETS_MAX = 100
/** A facet's link feature. */
export const LINK = 'app.bsky.richtext.facet#link'
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/** Whether an address leads to another account than `did`: an at:// address of another authority, or a profile or post on
 *  bsky.app named by another DID or handle. `own`: the account's handles, as its DID document names them and their own
 *  files name it back. */
export function elsewhere(uri: string, did: string, own: readonly string[]): boolean {
  const at = /^at:\/\/([^/?#]+)/i.exec(uri)
  // an address that cannot be decoded cannot be told to be the account's own: it is taken for another's (left out, counted)
  const decoded = (x: string) => { try { return decodeURIComponent(x).toLowerCase() } catch { return undefined } }
  if (at) { const who = decoded(at[1]!); return who === undefined || (who !== did.toLowerCase() && !own.includes(who)) }
  let u: URL
  try { u = new URL(uri) } catch { return false }
  if (!/^(www\.)?bsky\.app$/i.test(u.hostname)) return false
  const m = /^\/profile\/([^/]+)/.exec(u.pathname)
  if (!m) return false
  const who = decoded(m[1]!)
  return who === undefined || (who !== did.toLowerCase() && !own.includes(who))
}

/** The account's own names, a link to which is its own: of the handles its DID document names (`alsoKnownAs`, at most
 *  five), those whose own file names the DID back (`didOfHandle`, the board's both-ways proof: a DID document alone can
 *  claim any handle). */
export async function ownNamesOf(did: string, alsoKnownAs: readonly string[] | undefined, didOfHandle: (handle: string) => Promise<string | undefined>): Promise<string[]> {
  const out: string[] = []
  for (const a of (alsoKnownAs ?? []).filter(x => x.startsWith('at://')).slice(0, 5)) {
    const h = a.slice(5).toLowerCase()
    if (HANDLE.test(h) && await didOfHandle(h) === did) out.push(h)
  }
  return out
}

/** A record's facets as a page reads them: at most FACETS_MAX, objects only. */
export const facetsRead = (facets: unknown): Record<string, unknown>[] => (Array.isArray(facets) ? facets : []).slice(0, FACETS_MAX).filter(isObj)
/** A facet's features: objects only. */
export const featuresOf = (f: Record<string, unknown>): Record<string, unknown>[] => (Array.isArray(f.features) ? f.features : []).filter(isObj)

/** What the guard finds of a record of the account `did`: 'facets' where it carries more than FACETS_MAX facets; 'mention'
 *  where a facet mentions an account, an old `entities` entry is a mention, or a link (every link facet's address as
 *  written, https or not, and `links` the record carries beside them) leads to another account; or nothing. */
export function mentionBars(o: { facets: unknown; links?: readonly string[]; entities?: unknown; did: string; own: readonly string[] }): 'facets' | 'mention' | undefined {
  if (Array.isArray(o.facets) && o.facets.length > FACETS_MAX) return 'facets'
  const list = facetsRead(o.facets)
  const linksTo = list.flatMap(f => featuresOf(f).filter(x => x.$type === LINK && typeof x.uri === 'string').map(x => (x.uri as string).trim()))
  if ([...linksTo, ...(o.links ?? [])].some(u => elsewhere(u, o.did, o.own))) return 'mention'
  if (list.some(f => featuresOf(f).some(x => typeof x.$type === 'string' && x.$type.endsWith('#mention')))) return 'mention'
  if (Array.isArray(o.entities) && o.entities.some(e => isObj(e) && e.type === 'mention')) return 'mention'
  return undefined
}
