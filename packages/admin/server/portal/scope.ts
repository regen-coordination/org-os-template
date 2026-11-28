// Which canon entries a portal takes in: include / exclude / depth from the centre.
import type { PortalScope } from './config.ts'

export interface ScopedEntry { schema: string; slug: string; o: Record<string, unknown> }

export const SCOPE_KINDS = ['project', 'call', 'idea', 'opportunity', 'document', 'proposal', 'fund', 'tool', 'organization'] as const

const isKind = (k: string): boolean => (SCOPE_KINDS as readonly string[]).includes(k)

export function inScope(entries: readonly ScopedEntry[], scope: PortalScope, centre: string): (schema: string, slug: string) => boolean {
  const inc = scope.include ?? {}
  const exc = scope.exclude ?? {}
  const orgs = new Set(entries.filter((e) => e.schema === 'organization').map((e) => e.slug))

  // a field value is a slug unless it already holds a type/slug id
  const ref = (type: string, v: unknown): string | null => {
    if (typeof v !== 'string' || !v) return null
    return v.includes('/') ? v : `${type}/${v}`
  }
  const refs = (type: string, v: unknown): string[] =>
    (Array.isArray(v) ? v : [v]).map((x) => ref(type, x)).filter((x): x is string => x !== null)

  const adj = new Map<string, Set<string>>()
  const link = (a: string, b: string): void => {
    if (!adj.has(a)) adj.set(a, new Set())
    if (!adj.has(b)) adj.set(b, new Set())
    adj.get(a)!.add(b); adj.get(b)!.add(a)
  }
  for (const { schema, slug, o } of entries) {
    const me = `${schema}/${slug}`
    const to = (type: string, v: unknown): void => { for (const r of refs(type, v)) link(me, r) }
    switch (schema) {
      case 'project':
        to('organization', o.home); to('organization', o.moving_to)
        if (typeof o.hatched_from === 'string' && o.hatched_from.startsWith('idea/')) link(me, o.hatched_from)
        break
      case 'organization': to('organization', o.part_of); to('organization', o.proposed_container); break
      case 'call': to('organization', o.host); break
      case 'idea': to('organization', o.home); break
      case 'document': case 'fund': {
        const v = typeof o.of === 'string' ? o.of : ''
        if (v) link(me, v.includes('/') ? v : orgs.has(v) ? `organization/${v}` : `project/${v}`)
        break
      }
      case 'proposal': to('opportunity', o.opportunity); to('project', o.centred_on); to('organization', o.partners); break
      case 'opportunity': to('project', o.fits); break
      case 'relationship-record': {
        const s = ref('', o.subject), t = ref('', o.object)
        if (s && t) link(s, t)
        break
      }
    }
  }

  const dist = new Map<string, number>([[centre, 0]])
  for (const queue = [centre]; queue.length;) {
    const cur = queue.shift()!
    for (const n of adj.get(cur) ?? []) {
      if (!dist.has(n)) { dist.set(n, dist.get(cur)! + 1); queue.push(n) }
    }
  }

  const idIn = (id: string): boolean => {
    const kind = id.split('/')[0]
    if (!isKind(kind)) return true
    if (exc.ids?.includes(id) || exc.kinds?.includes(kind)) return false
    const listed = inc.ids?.includes(id) ?? false
    if (!(inc.kinds === undefined || inc.kinds.includes(kind) || listed)) return false
    if (inc.depth === undefined || listed) return true
    const d = dist.get(id)
    return d !== undefined && d <= inc.depth
  }

  const records = new Map(entries.filter((e) => e.schema === 'relationship-record').map((e) => [e.slug, e.o]))
  return (schema, slug) => {
    if (schema === 'relationship-record') {
      const o = records.get(slug)
      const s = o && ref('', o.subject), t = o && ref('', o.object)
      return !!s && !!t && idIn(s) && idIn(t)
    }
    return idIn(`${schema}/${slug}`)
  }
}
