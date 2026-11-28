/** The `account` source (spec 2026-11-27 §3.3): records an account published, by collection, read from its own PDS
 *  with no credentials (the DID resolved at plc.directory, or its did:web document). Public by construction: what
 *  is on an account's repository was published. Each record still goes through the membrane's rule. */
import type { Admitted, WallItem } from '../../../../app/src/portal/wall/wall.model.ts'
import { PortalConfigError } from '../../config.ts'
import { admit } from '../membrane.ts'

const HEADERS = { accept: 'application/json', 'user-agent': 'org-os-portal' }

export async function readAccount(spec: { did: string; collection: string; limit: number }, fetchFn: typeof fetch): Promise<Admitted<WallItem>[]> {
  const bad = (why: string): never => { throw new PortalConfigError(`account ${spec.did}: ${why}`) }
  const get = async (url: string) => {
    let r: Response
    try { r = await fetchFn(url, { headers: HEADERS, credentials: 'omit' }) } catch { return bad('could not reach the network; a build that reads an account needs it') }
    if (r.status !== 200) bad(`${new URL(url).host} answered ${r.status}`)
    return r.json() as Promise<any>
  }
  const docUrl = spec.did.startsWith('did:web:') ? `https://${spec.did.slice(8)}/.well-known/did.json` : `https://plc.directory/${spec.did}`
  const doc = await get(docUrl)
  const pds = (doc?.service as any[] | undefined)?.find(s => s?.id === '#atproto_pds' || s?.type === 'AtprotoPersonalDataServer')?.serviceEndpoint
  if (typeof pds !== 'string' || !/^https:\/\//.test(pds)) bad('its DID document names no https PDS')
  const handle = (doc.alsoKnownAs as string[] | undefined)?.find(a => a.startsWith('at://'))?.slice(5)
  const member = { name: handle ?? spec.did, did: spec.did }
  const q = new URLSearchParams({ repo: spec.did, collection: spec.collection, limit: String(spec.limit) })
  const list = await get(`${pds.replace(/\/+$/, '')}/xrpc/com.atproto.repo.listRecords?${q}`)
  const records = Array.isArray(list?.records) ? list.records as { uri: string; value: Record<string, unknown> }[] : []
  return records.map(r => admit('on the account', { member, collection: spec.collection, uri: r.uri, record: r.value ?? {} })).filter((x): x is Admitted<WallItem> => x !== null)
}
