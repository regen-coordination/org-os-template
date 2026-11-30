// The member's window (GET /api/federation/window): the network as one member organisation sees it from inside its own
// Hub, for the Network page (/network). Read-only: it reads federation.yaml, kms.yaml, the link states the Federation
// page already uses (link-state.ts: the local folders and the caches, never fetched), and the network index
// (network-index/read.ts, read-only). It writes nothing anywhere and publishes nothing.
//
// The sections it fills, each empty when nothing real exists for it (the network's Q24):
//   self     - who the org speaks as: its DID, handle and PDS, its Certified profile, whether its network profile is out;
//   links    - one row per public peer with its link state; private and address-less peers only counted (R3, R24);
//   matches  - its own open needs and offers against others' (records in the index; none exist yet);
//   touches  - records in the index whose words meet its own profile words;
//   feed     - the newest records from the accounts of the peers it lists with a DID;
//   draft    - the `org.orgosnetwork.profile` it would publish, and why it can't be published from here.
import type { Hono } from 'hono'
import { join } from 'node:path'
import { readFederation, isDid } from '../../lib/federation/read.mjs'
import { isPublishedPeer } from '../../lib/standards/federation.mjs'
import { planLinks } from '../../lib/federation/links.mjs'
import {
  draftProfile, lately, meeting, profileWords, recordDate, recordKind, recordTitle, termsOf, touching, type IndexRecord,
} from '../../lib/federation/window.mjs'
import { nodePeerIO } from '../federation-io.ts'
import { readYamlObject } from '../resources/util.ts'
import { runCommand } from '../resources/run.ts'
import type { Runner } from '../resources/types.ts'
import { readNetworkIndex, type IndexMember } from '../network-index/read.ts'
import { atprotoCache, ORGANIZATION_NSID } from './atproto/read.ts'
import { byFiles, linkStatesOf, selfAddressesOf } from './link-state.ts'
import { NETWORK } from '../../../show-rule/src/namespace.mjs'

/** Whether orgosnetwork.org publishes the profile's lexicon yet. Until it does, a live account refuses the record, so
 *  the page says so beside its disabled Publish. Flip it when the lexicon is published. */
export const PROFILE_TYPE_PUBLISHED = false

export interface WindowItem {
  uri: string
  kind: string
  title: string
  publisher: string
  date: { at: string; by: 'created' | 'reviewed' | 'reviewed-ai' } | null
  why?: string[]
}
export interface WindowLink { name: string; state: string; atproto: string; did: string | null }
/** Why the drafted profile can't be published from here: no DID yet; the type isn't published yet. */
export type DraftWhy = 'no-did' | 'type-unpublished'
export interface WindowView {
  org: { name: string }
  self: {
    did: string | null; handle: string | null; pds: string | null
    /** The network profile: in the index (or the last check), not there, or not known (no DID, or nothing read). */
    profile: 'published' | 'not-published' | 'unknown'
    /** A Certified organization profile is known for the DID (the index, or the last check). */
    certified: boolean
    /** kms.yaml's atproto.did names another DID than federation.yaml's identity.did. */
    kmsDiffers: boolean
  }
  links: { rows: WindowLink[]; private: number }
  index: { configured: false; problem: string } | { configured: true; rebuiltAt: string | null; records: number }
  matches: { side: 'need' | 'offer'; mine: WindowItem; theirs: WindowItem; why: string[] }[]
  touches: { words: string[]; items: WindowItem[] }
  feed: WindowItem[]
  draft: { record: Record<string, unknown>; why: DraftWhy[] }
}

export interface WindowDeps {
  repo: string
  /** The index file, or null when none is set (`networkIndexPath`). */
  indexPath: string | null
  /** The list in force of who asked not to be shown (a path; null: none), asked at each reading: the portals' own
   *  (portal/v2/leaveOffList.ts). Not given, the one the environment names. */
  leaveOff?: () => string | null
  run?: Runner
  now?: () => Date
}

const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() !== '' ? v.trim() : null)
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {})

/** The window, worked out. Never fetches and never writes. */
export async function windowOf(deps: WindowDeps): Promise<WindowView> {
  const { repo } = deps
  const now = (deps.now ?? (() => new Date()))()
  const fed = readFederation(readYamlObject(join(repo, 'federation.yaml')))
  const identity = fed.identity
  const name = str(identity.name) ?? str(identity.slug) ?? 'This organisation'
  const self = await selfAddressesOf(repo, deps.run ?? runCommand)
  const links = linkStatesOf(repo, fed, self)
  const selfDid = links.selfDid
  const reading = selfDid ? atprotoCache(repo).get(selfDid)?.reading ?? null : null
  const kms = obj(readYamlObject(join(repo, 'kms.yaml')).atproto)
  const read = readNetworkIndex(deps.indexPath, { now, ...(deps.leaveOff ? { leaveOff: deps.leaveOff() } : {}) })
  const index = 'index' in read ? read.index : null
  const records: IndexRecord[] = index?.records ?? []
  const members: IndexMember[] = index?.members ?? []

  // Public peers are named by the org's own word for them; anyone else by the index's name, handle, or DID.
  const publicPeers = fed.peers.filter(p => isPublishedPeer(p))
  const publisherOf = (did: string): string => {
    if (did === selfDid) return name
    const peer = publicPeers.find(p => p.did === did)
    if (peer) return peer.name
    const m = members.find(x => x.did === did)
    return m?.name ?? m?.handle ?? did
  }
  const itemOf = (r: IndexRecord, why?: string[]): WindowItem => {
    const publisher = publisherOf(r.did)
    const kind = recordKind(r.collection)
    return { uri: r.uri, kind, title: recordTitle(r.value) ?? `${publisher}: ${kind}`, publisher, date: recordDate(r.value), ...(why ? { why } : {}) }
  }

  const rows: WindowLink[] = publicPeers.map(p => {
    const s = links.peers.get(p.index)
    return { name: p.name, state: s?.state ?? 'unknown', atproto: s?.sources.atproto ?? 'unknown', did: p.did }
  })
  const linkedDids = publicPeers.map(p => p.did).filter((d): d is string => d !== null && d !== selfDid)
  // (A DID a private peer shares with a public one is still never read as the public one's: `lately` takes these only.)

  const own = (collection: string) => (selfDid ? records.find(r => r.uri === `at://${selfDid}/${collection}/self`) ?? null : null)
  const certifiedRecord = own(ORGANIZATION_NSID)
  const indexedProfile = own(`${NETWORK}.profile`)
  const isMember = selfDid !== null && members.some(m => m.did === selfDid)
  const profile: WindowView['self']['profile'] = !selfDid ? 'unknown'
    : indexedProfile || reading?.profile ? 'published'
      : isMember || reading ? 'not-published' : 'unknown'

  const terms = termsOf(profileWords(identity))
  // A private peer's records are left out everywhere: the page never draws its name, even as a record's publisher.
  const privateDids = fed.peers.filter(p => !isPublishedPeer(p) && p.did !== null).map(p => p.did as string)
  const touched = touching(records, terms, { exclude: [...(selfDid ? [selfDid] : []), ...privateDids] })

  // The networks the profile names, as the link planner works them out from the files (it fetches nothing).
  let networks: { hub: string; name: string }[] = []
  try {
    const plan = planLinks({ fed, selfDid, ownRecords: reading?.links ?? [], ownProfile: null, now, where: { base: repo, io: nodePeerIO }, byFiles: byFiles(repo, fed, self) })
    const planned = (plan.profile?.record as { networks?: unknown } | undefined)?.networks
    if (Array.isArray(planned)) networks = planned as { hub: string; name: string }[]
  } catch { /* none */ }
  const certified = certifiedRecord?.cid ? { uri: certifiedRecord.uri, cid: certifiedRecord.cid } : null

  return {
    org: { name },
    self: {
      did: selfDid,
      handle: reading?.handle ?? str(kms.handle) ?? (selfDid ? members.find(m => m.did === selfDid)?.handle ?? null : null),
      pds: reading?.pds ?? str(kms.pds),
      profile,
      certified: certifiedRecord !== null || Boolean(reading?.organization),
      kmsDiffers: isDid(kms.did) && selfDid !== null && kms.did !== selfDid,
    },
    links: { rows, private: fed.peers.length - publicPeers.length },
    index: index ? { configured: true, rebuiltAt: index.rebuiltAt, records: records.length } : { configured: false, problem: 'problem' in read ? read.problem : '' },
    matches: meeting(records, selfDid).map(m => ({ side: m.side, mine: itemOf(m.mine), theirs: itemOf(m.theirs), why: m.why })),
    touches: { words: terms.map(t => t.word), items: touched.map(t => itemOf(t.record, t.why)) },
    feed: lately(records, linkedDids).map(r => itemOf(r)),
    draft: {
      record: draftProfile({ identity, networks, certified: selfDid ? certified : null, now: now.toISOString() }),
      why: [...(selfDid ? [] : ['no-did' as const]), ...(PROFILE_TYPE_PUBLISHED ? [] : ['type-unpublished' as const])],
    },
  }
}

/** GET /api/federation/window: members only (it is not one of the public reads, visibility/gate.ts PUBLIC_READS). */
export function mountWindow(app: Hono, deps: WindowDeps): void {
  app.get('/api/federation/window', async c => c.json(await windowOf(deps)))
}
