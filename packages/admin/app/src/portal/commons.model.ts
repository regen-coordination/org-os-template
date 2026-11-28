/** The Commons view's model: a published knowledge commons and the ways into it (KOI, AT Proto, MCP, the JSON API), as
 *  `server/portal/commons.ts` reads them. Public facts only: counts, addresses, identifiers and the config's own copy;
 *  never a local path, never a record's content. A status is never guessed: a node whose /health was not read is a
 *  `snapshot`, never `live`. */

export type KoiStatus = 'live' | 'degraded' | 'starting' | 'snapshot'
/** The AT Proto identity's stage, as the config states it ('unset' when it doesn't): the files can't tell. */
export type AtprotoStage = 'development' | 'production' | 'unset'
/** A peer on the board's right-hand column: `proposed` is drawn dashed. */
export type PeerState = 'proposed' | 'running'

export interface CommonsCount { name: string; count: number }
export interface CommonsPeer { name: string; line: string; state: PeerState }
/** An ask or a next step: the config's copy. `label` is a short tag ("needs the Council"). */
export interface CommonsStep { title: string; text: string; label?: string }

export interface PortalCommons {
  name: string
  /** The commons' site (no trailing slash). */
  site: string
  /** When the build read it (ISO). */
  readAt: string
  /** Every object the node serves (live: its /health; otherwise the build snapshot), the typed ones among them, and the
   *  rest by where they come from (`origins`, not `sources`: the sanitiser keeps only URLs in a `sources` list). */
  total: number
  typed: number
  origins: CommonsCount[]
  /** The API's entries by type: the typed objects as the API and AT Proto carry them. */
  types: CommonsCount[]
  koi: { status: KoiStatus; address: string | null; rid: string | null; admission: string | null; peers: number | null; checkedAt: string | null }
  atproto: { did: string | null; records: number; lexicons: string[]; stage: AtprotoStage }
  mcp: { endpoint: string; tools: string[] }
  /** `readers`, not `access`: the sanitiser drops an object whose `access` isn't 'open'. */
  api: { address: string; readers: string }
  peers: CommonsPeer[]
  asks: CommonsStep[]
  next: CommonsStep[]
}

export const KOI_STATUS_LABEL: Readonly<Record<KoiStatus, string>> = {
  live: 'Live', degraded: 'Degraded', starting: 'Starting', snapshot: 'Snapshot · health not read',
}
export const ATPROTO_STAGE_LABEL: Readonly<Record<AtprotoStage, string>> = {
  development: 'Development identity', production: 'Live identity', unset: 'Stage not set',
}

/** The objects AT Proto and the API carry that the node does not: typed objects with no page (the node serves pages). */
export const apiOnly = (c: Pick<PortalCommons, 'atproto' | 'typed'>) => Math.max(0, c.atproto.records - c.typed)
