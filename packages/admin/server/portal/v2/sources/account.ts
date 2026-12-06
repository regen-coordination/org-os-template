/** The `account` source (spec 2026-11-27 §3.3): records an account published, by collection, read from its own PDS
 *  with no credentials. Only the portal's own account (its file's `about`, spec §11.3), only an organisation's, and only
 *  the collections the membrane draws.
 *
 *  It goes from the DID to the PDS as the Hub does, and through the same reader (6 Dec 2026): `resolveDid` checks that
 *  the document is for the DID asked and that its PDS entry is one by id and type, at a public https address; every
 *  read goes through `guardedJson` (a host that resolves only to public addresses, no redirect, 10 s, a size cap before
 *  parsing). A PDS that answers for another repository is not believed. One page, of at most a hundred records. */
import type { Admitted, WallItem } from '../../../../app/src/portal/wall/wall.model.ts'
import { PortalConfigError } from '../../config.ts'
import { guardedJson } from '../../../federation/remote.ts'
import { resolveDid, type ResolveDeps } from '../../../federation/atproto/resolve.ts'
import { LIST_MAX_BYTES, PAGE_LIMIT } from '../../../federation/atproto/read.ts'
import { admit, NETWORK } from '../membrane.ts'

export type AccountDeps = Pick<ResolveDeps, 'lookup' | 'signal'> & { fetch: typeof fetch }

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

export async function readAccount(spec: { did: string; collection: string; limit: number }, deps: AccountDeps): Promise<Admitted<WallItem>[]> {
  const bad = (why: string): never => { throw new PortalConfigError(`account ${spec.did}: ${why}`) }
  const guard = { fetch: deps.fetch as unknown as ResolveDeps['fetch'], ...(deps.lookup ? { lookup: deps.lookup } : {}), ...(deps.signal ? { signal: deps.signal } : {}) }
  const at = await resolveDid(spec.did, guard)
  if ('problem' in at) return bad(at.problem)
  const host = new URL(at.pds).hostname
  const list = async (collection: string, limit: number): Promise<{ uri: string; value: Record<string, unknown> }[]> => {
    const query = new URLSearchParams({ repo: spec.did, collection, limit: String(Math.min(limit, PAGE_LIMIT)) })
    const got = await guardedJson(`${at.pds}/xrpc/com.atproto.repo.listRecords?${query}`, guard, { maxBytes: LIST_MAX_BYTES, signal: deps.signal })
    if ('problem' in got) return bad(got.problem)
    const body = 'json' in got ? got.json : null
    if (!isObj(body) || !Array.isArray(body.records)) return bad(`Not read: ${host} did not answer a list of records.`)
    const prefix = `at://${spec.did}/${collection}/`
    return body.records.map(r => {
      if (!isObj(r) || typeof r.uri !== 'string' || !r.uri.startsWith(prefix) || r.uri.length === prefix.length) return bad(`Not read: ${host} answered for another repository.`)
      return { uri: r.uri, value: isObj(r.value) ? r.value : {} }
    })
  }
  // only an organisation's account, under the name its own record gives: a person's account and any handle stay off the page
  const named = async (collection: string, keys: string[]) => { const v = (await list(collection, 1))[0]?.value; return keys.map(k => v?.[k]).find((x): x is string => typeof x === 'string' && x.trim() !== '')?.trim() }
  const name = await named(`${NETWORK}.profile`, ['name']) ?? await named('app.certified.actor.organization', ['displayName', 'name'])
  if (!name) return bad('it is not an organisation\'s account: it has no profile record that names one')
  const records = await list(spec.collection, spec.limit)
  return records.map(r => admit('on the account', { member: { name, did: spec.did }, collection: spec.collection, uri: r.uri, record: r.value })).filter((x): x is Admitted<WallItem> => x !== null)
}
