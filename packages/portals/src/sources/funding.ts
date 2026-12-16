/** The `funding` source (spec 2026-11-27 §3.3): funders, pools and open calls from co-fund's built dataset
 *  (`build/dataset.json`, given to the build as --funding). Each is read from its party's public pages and always
 *  shown as read, with the source's host and the day; the membrane's rule never lets an address, a payout route,
 *  a reviewer or a person through. */
import { existsSync, readFileSync } from 'node:fs'
import type { Admitted, WallItem } from '../model.ts'
import { PortalConfigError } from '../errors.ts'
import { admit } from '../membrane.ts'
import { WORDS, type Words } from '../words.ts'

export type FundingReader = (spec: { show: 'funders' | 'pools' | 'calls'; limit: number }, W?: Words) => Admitted<WallItem>[]

export function openFunding(path: string): FundingReader {
  if (!existsSync(path)) throw new PortalConfigError(`no co-fund dataset at ${path}: a funding board reads co-fund's built dataset.json`)
  let d: any
  try { d = JSON.parse(readFileSync(path, 'utf8')) } catch (e) { throw new PortalConfigError(`${path}: not JSON (${(e as Error).message.split('\n')[0]})`) }
  const list = (v: unknown) => (Array.isArray(v) ? v as Record<string, unknown>[] : [])
  const of = { funders: list(d?.funders), pools: list(d?.pools), calls: list(d?.calls?.open) }
  const kind = { funders: 'funder', pools: 'pool', calls: 'call' } as const
  return (spec, W) => of[spec.show]
    .map(entry => admit('read from public pages', { kind: kind[spec.show], entry }, W ?? WORDS.en))
    .filter((x): x is Admitted<WallItem> => x !== null)
    .slice(0, spec.limit)
}
