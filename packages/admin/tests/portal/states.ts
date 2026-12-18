/** A snapshot folder's links/state.json, written as the index writes it (portals index/src/snapshot.mjs): by the index's own
 *  function over each listed account's records, every account read (0.4.2: ties are the index's states, one membership rule). */
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { networkLinks } from '../../../portals/src/sources/link-state.js'

export function writeStates(dir: string): string {
  const meta = JSON.parse(readFileSync(join(dir, 'snapshot.json'), 'utf8')) as { readAt?: string; accounts?: { did?: unknown }[]; files?: Record<string, string> }
  const records = Object.keys(meta.files ?? {}).filter(f => f.startsWith('records/'))
    .flatMap(f => ((JSON.parse(readFileSync(join(dir, f), 'utf8')) as { records?: { uri: string; did: string; value: unknown }[] }).records ?? []))
  const dids = (meta.accounts ?? []).map(a => a.did).filter((d): d is string => typeof d === 'string')
  const readAt = meta.readAt ?? ''
  const t = JSON.stringify({ readAt, links: networkLinks(new Map(dids.map(d => [d, { records: records.filter(r => r.did === d).map(r => ({ uri: r.uri, value: r.value })), readAt }]))) })
  mkdirSync(join(dir, 'links'), { recursive: true }); writeFileSync(join(dir, 'links', 'state.json'), t)
  writeFileSync(join(dir, 'snapshot.json'), JSON.stringify({ ...meta, files: { ...meta.files, 'links/state.json': createHash('sha256').update(t).digest('hex') } }))
  return dir
}
