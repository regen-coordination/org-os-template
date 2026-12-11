import { describe, expect, it } from 'vitest'
import { inScope, type ScopedEntry } from '../../server/portal/scope.ts'

const E = (schema: string, slug: string, o: Record<string, unknown> = {}): ScopedEntry => ({ schema, slug, o })
const entries: ScopedEntry[] = [
  E('organization', 'c', { part_of: 'p' }),
  E('organization', 'p'),
  E('organization', 'far'),
  E('project', 'a', { home: 'c' }),
  E('project', 'b', { home: 'p' }),
  E('project', 'z', { home: 'far' }),
  E('call', 'k', { host: 'c' }),
  E('idea', 'i', { home: 'far' }),
  E('relationship-record', 'r', { subject: 'organization/p', object: 'organization/far' }),
]
const C = 'organization/c'
const ids = ['organization/c', 'organization/p', 'organization/far', 'project/a', 'project/b', 'project/z', 'call/k', 'idea/i']
const pick = (scope: Parameters<typeof inScope>[1]) => {
  const f = inScope(entries, scope, C)
  return ids.filter((id) => f(id.split('/')[0], id.split('/')[1]))
}

describe('inScope', () => {
  it('no scope takes in everything', () => {
    expect(pick({})).toEqual(ids)
    expect(inScope(entries, {}, C)('relationship-record', 'r')).toBe(true)
  })
  it('depth counts relation hops from the centre', () => {
    expect(pick({ include: { depth: 1 } })).toEqual(['organization/c', 'organization/p', 'project/a', 'call/k'])
    expect(pick({ include: { depth: 2 } })).toEqual(['organization/c', 'organization/p', 'organization/far', 'project/a', 'project/b', 'call/k'])
  })
  it('kinds narrow; ids add back', () => {
    expect(pick({ include: { kinds: ['project'], ids: ['call/k'] } })).toEqual(['project/a', 'project/b', 'project/z', 'call/k'])
  })
  it('exclude wins', () => {
    expect(pick({ include: { ids: ['project/a'] }, exclude: { ids: ['project/a'] } })).not.toContain('project/a')
    expect(pick({ exclude: { kinds: ['call'] } })).not.toContain('call/k')
  })
  it('a relationship record follows its two ends', () => {
    expect(inScope(entries, {}, C)('relationship-record', 'r')).toBe(true)
    expect(inScope(entries, { include: { depth: 1 } }, C)('relationship-record', 'r')).toBe(false)
  })
  it('document.of resolves to an organization when one exists, else a project; ids may be full', () => {
    const es = [E('organization', 'c'), E('project', 'a', { home: 'organization/c' }), E('document', 'd1', { of: 'a' }), E('document', 'd2', { of: 'c' })]
    const f = inScope(es, { include: { depth: 2 } }, C)
    expect(f('document', 'd1')).toBe(true)
    expect(f('document', 'd2')).toBe(true)
    expect(inScope(es, { include: { depth: 1 } }, C)('document', 'd1')).toBe(false)
  })
})
