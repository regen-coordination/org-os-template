/** Cleaning the model before it is published, and refusing when anything private is left (Review Focus 2). */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildPortalModel } from '../../server/portal/build.ts'
import { readPeople, type PeopleFile } from '../../server/portal/people.ts'
import { cleanModel, leaks, sanitise, SanitiseError } from '../../server/portal/sanitise.ts'
import type { PortalModel } from '../../app/src/portal/portal.ts'
import { HANDLES, PORTAL_NOW, makePortalInstance, makeVendor } from './fixture.ts'

const person = (handle: string): PeopleFile['people'][number] => ({ handle, title: 'A person', roles: [], consent_status: 'no' })
const none: PeopleFile = { people: [] }
const asModel = (m: unknown) => m as PortalModel

describe('cleanModel', () => {
  it('drops group documents and keeps open ones', () => {
    const m: any = { documents: [
      { id: 'document/open-doc', url: 'https://o.example', access: 'open' },
      { id: 'document/council-notes', url: 'https://g.example', access: 'group' },
      { id: 'document/no-access-word', access: 'members' },
    ] }
    const stats = cleanModel(m)
    expect(m.documents.map((d: any) => d.id)).toEqual(['document/open-doc'])
    expect(stats.droppedGroup).toEqual([{ id: 'document/council-notes', url: 'https://g.example' }, { id: 'document/no-access-word' }])
    expect(leaks(m, stats, [])).toEqual([])
  })

  it('blanks text sources and keeps URL sources', () => {
    const m: any = { connections: [{ source: 'a meeting title' }, { source: 'https://ok.example' }], x: { sources: ['https://a.example', 'repos/x.md'] } }
    const stats = cleanModel(m)
    expect(m.connections[0].source).toBe('')
    expect(m.connections[1].source).toBe('https://ok.example')
    expect(stats.blankedSources).toBe(1)
    expect(m.x.sources).toEqual(['https://a.example'])
    expect(stats.droppedSources).toBe(1)
  })
})

describe('leaks', () => {
  it('a group entry outside an array is refused', () => {
    const m: any = { documents: { only: { id: 'document/stuck', access: 'group' } } }
    const stats = cleanModel(m)
    expect(leaks(m, stats, [])).toContain('not open: document/stuck')
  })

  it('a dropped group entry still named elsewhere is refused', () => {
    const m: any = { documents: [{ id: 'document/g', url: 'https://g.example', access: 'group' }], note: { href: 'https://g.example' } }
    const stats = cleanModel(m)
    expect(leaks(m, stats, []).some(p => p.startsWith('dropped group entry still named'))).toBe(true)
  })

  it('a problem line never repeats a handle: one in an id or a url is [handle]', () => {
    const m: any = {
      documents: [{ id: 'document/g', url: 'https://github.com/h-q7/notes', access: 'group' }],
      note: { href: 'https://github.com/h-q7/notes' },
      stuck: { only: { id: 'document/h-q7-plan', access: 'group' } },
    }
    const stats = cleanModel(m)
    const problems = leaks(m, stats, ['h-q7'])
    expect(problems).toContain('dropped group entry still named: https://github.com/[handle]/notes')
    expect(problems).toContain('not open: document/[handle]-plan')
    expect(problems.join('\n')).not.toContain('h-q7')
    // case-sensitive, as the hit check: a capitalised word is not the handle
    expect(leaks({ stuck: { id: 'document/H-Q7', access: 'group' } }, { blankedSources: 0, droppedSources: 0, droppedGroup: [] }, ['h-q7'])).toContain('not open: document/H-Q7')
  })

  it('forbidden substrings are refused', () => {
    const m: any = { a: { consent_note: 'x' } }
    expect(leaks(m, cleanModel(m), [])).toContain('forbidden substring consent_note')
  })
})

describe('sanitise', () => {
  it('a handle in free text is refused without repeating it', () => {
    const people: PeopleFile = { people: [person('h-q7')] }
    const model = asModel({ projects: [{ line: 'with h-q7 on it' }] })
    let err: unknown
    try { sanitise(model, people) } catch (e) { err = e }
    expect(err).toBeInstanceOf(SanitiseError)
    expect(String(err)).not.toContain('h-q7')
    expect((err as SanitiseError).message).not.toContain('h-q7')
    expect((err as SanitiseError).problems.join()).not.toContain('h-q7')
    expect((err as SanitiseError).problems).toEqual(['a person handle appears (1 hits)'])
    // bounded by letters or digits: not a hit
    expect(sanitise(asModel({ projects: [{ line: 'with h-q7x on it' }] }), people).json).toContain('h-q7x')
  })

  it('a people file with people and no handles is refused', () => {
    const people: PeopleFile = { people: [person('  ')] }
    expect(() => sanitise(asModel({}), people)).toThrow(/no handles to check against/)
    expect(() => sanitise(asModel({}), none)).not.toThrow()
  })

  describe('the fixture instance', () => {
    let vendor: { dir: string; cleanup: () => void }
    beforeAll(() => { vendor = makeVendor() })
    afterAll(() => vendor.cleanup())
    it("the members model is safe", async () => {
      const inst = makePortalInstance(vendor.dir)
      try {
        const model = (await buildPortalModel(inst.dir, { view: 'members', now: PORTAL_NOW }))!
        const { json } = sanitise(model, readPeople(inst.dir, 'data/private/people.yaml'))
        for (const h of HANDLES) expect(json).not.toContain(h)
      } finally { inst.cleanup() }
    })
  })
})
