/** The `account` source (spec 2026-11-27 §3.3): records an account published, by collection, read from its own PDS
 *  with no credentials (the DID resolved at plc.directory, or its did:web document). Only the portal's own account
 *  (its file's `about`, spec §11.3), only an organisation's, and only the collections the membrane draws. */
import type { Admitted, WallItem } from '../../../../app/src/portal/wall/wall.model.ts'
import { PortalConfigError } from '../../config.ts'
import { admit, NETWORK } from '../membrane.ts'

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
  const list = async (collection: string, limit: number): Promise<{ uri: string; value: Record<string, unknown> }[]> => {
    const body = await get(`${(pds as string).replace(/\/+$/, '')}/xrpc/com.atproto.repo.listRecords?${new URLSearchParams({ repo: spec.did, collection, limit: String(limit) })}`)
    return Array.isArray(body?.records) ? body.records : []
  }
  // only an organisation's account, under the name its own record gives: a person's account and any handle stay off the page
  const named = async (collection: string, keys: string[]) => { const v = (await list(collection, 1))[0]?.value as Record<string, unknown> | undefined; return keys.map(k => v?.[k]).find((x): x is string => typeof x === 'string' && x.trim() !== '')?.trim() }
  const name = await named(`${NETWORK}.profile`, ['name']) ?? await named('app.certified.actor.organization', ['displayName', 'name'])
  if (!name) return bad('it is not an organisation\'s account: it has no profile record that names one')
  const records = await list(spec.collection, spec.limit)
  return records.map(r => admit('on the account', { member: { name, did: spec.did }, collection: spec.collection, uri: r.uri, record: r.value ?? {} })).filter((x): x is Admitted<WallItem> => x !== null)
}
