/** A group's own library on its own portal (`library: { own: true }`): the notes it published as plain files (public/api)
 *  that are also its own (data/kb), read from this instance and nowhere else. No snapshot and no list: it draws nobody but
 *  the group. Each note goes through the membrane. What a file holds is never repeated in an error. */
import { existsSync, readFileSync, realpathSync } from 'node:fs'
import { join } from 'node:path'
import { parse } from 'yaml'
import type { Admitted, WallItem } from '../../../../app/src/portal/wall/wall.model.ts'
import { PortalConfigError } from '../../config.ts'
import { admit } from '../membrane.ts'

const KINDS = ['encyclopedia-entry', 'claim-evidence', 'concept-lineage', 'resource', 'signal', 'option-entry'] as const

/** A file of this instance, or nothing. One reached through a link to somewhere else is refused: it may be another group's. */
function ownFile(repo: string, ...rel: string[]): string | undefined {
  const file = join(repo, ...rel)
  if (!existsSync(file)) return undefined
  if (realpathSync(file) !== join(realpathSync(repo), ...rel)) throw new PortalConfigError(`${rel.join('/')} is a link to somewhere else: it is not this group's own library`)
  return readFileSync(file, 'utf8')
}
const read = (rel: string, text: string, how: (t: string) => unknown): unknown => { try { return how(text) } catch { throw new PortalConfigError(`${rel} cannot be read: no note of it is drawn`) } }
const listOf = (v: unknown): Record<string, unknown>[] => { const l = Array.isArray(v) ? v : v !== null && typeof v === 'object' ? Object.values(v).find(Array.isArray) : undefined; return ((l ?? []) as unknown[]).filter((x): x is Record<string, unknown> => x !== null && typeof x === 'object' && !Array.isArray(x)) }

export function readOwnLibrary(repo: string, limit: number): Admitted<WallItem>[] {
  const kms = ownFile(repo, 'kms.yaml'), conf = kms === undefined ? {} : read('kms.yaml', kms, parse) as { publish?: { base_url?: unknown } } | null
  const base = typeof conf?.publish?.base_url === 'string' ? conf.publish.base_url.replace(/\/+$/, '') : undefined
  const notes = KINDS.flatMap(kind => {
    const own = ownFile(repo, 'data', 'kb', `${kind}.yaml`), published = ownFile(repo, 'public', 'api', `${kind}.json`)
    if (own === undefined || published === undefined) return []
    const ids = new Set(listOf(read(`data/kb/${kind}.yaml`, own, parse)).map(o => o.id).filter(i => typeof i === 'string'))
    return listOf(read(`public/api/${kind}.json`, published, JSON.parse)).filter(o => typeof o.id === 'string' && ids.has(o.id))
      .map(o => ({ note: o, ...(base ? { href: `${base}/api/${kind}/${encodeURIComponent(o.id as string)}.json` } : {}) }))
  })
  return notes.sort((a, b) => String(b.note.last_reviewed ?? '').localeCompare(String(a.note.last_reviewed ?? '')))
    .map(raw => admit('this group’s own library', raw)).filter((x): x is Admitted<WallItem> => x !== null).slice(0, limit)
}
