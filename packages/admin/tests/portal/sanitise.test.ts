/** Cleaning the model before it is published, and refusing when anything private is left (Review Focus 2). */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildPortalModel } from '../../server/portal/build.ts'
import { readPeople, type PeopleFile } from '../../server/portal/people.ts'
import { cleanModel, leaks, pageNameProblems, sanitise, SanitiseError } from '../../server/portal/sanitise.ts'
import type { PortalModel } from '../../app/src/portal/portal.ts'
import { PRIVATE_FIELDS } from '../../../show-rule/src/index.mjs'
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

  it.each([...PRIVATE_FIELDS])('a field the floor keeps home is refused wherever it is: %s', field => {
    const m: any = { projects: [{ name: 'Seed library', more: { [field]: 'SECRET-VALUE' } }] }
    const problems = leaks(m, cleanModel(m), [])
    expect(problems).toContain(`private field ${field}`)
    expect(problems.join('\n')).not.toContain('SECRET-VALUE')
  })

  it('a word a private field is named by is a word: in a title, a kind or an address it is not refused', () => {
    const m: any = { documents: [{ title: 'Release notes, and the tensions and uncertainty in them', kind: 'notes', url: 'https://x.example/notes/interpretation' }] }
    expect(leaks(m, cleanModel(m), [])).toEqual([])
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

describe('a people-free portal refuses any person\'s name', () => {
  const people: PeopleFile = { people: [
    { handle: 'ex-ana', title: 'Ana Example', full_name: 'Ana Example', roles: [], consent_status: 'yes' },
    { handle: 'ex-bo', title: 'Bo', full_name: 'Bo Placeholder', roles: [], consent_status: 'no' },
    { handle: 'ex-zoe', title: 'Zoë', full_name: 'Zoë Ünsample', roles: [], consent_status: 'no' },
  ] }
  const run = (model: unknown, opts?: Parameters<typeof sanitise>[2]) => { try { sanitise(asModel(model), people, opts); return null } catch (e) { return e as Error } }
  const planted = (line: string) => ({ projects: [{ line }], organisations: [{ line: 'plain' }] })

  it('a full name planted in a project line is refused by path, never by name', () => {
    const err = run(planted('Led by Ana Example, with a yes'), { peopleNone: true })
    expect(err).toBeInstanceOf(SanitiseError)
    expect(err!.message).toMatch(/projects\[0\]\.line/)
    expect(err!.message).toContain("a person's name in projects[0].line")
    expect(err!.message).not.toMatch(/Ana|Example|Placeholder/i)
  })

  it('a deny entry in an organisation line is refused and never echoed', () => {
    const err = run({ projects: [], organisations: [{ line: 'a word about Quux Fictional here' }] }, { peopleNone: true, deny: ['Quux Fictional'] })
    expect(err).toBeInstanceOf(SanitiseError)
    expect(err!.message).toMatch(/organisations\[0\]\.line/)
    expect(err!.message).not.toMatch(/Quux|Fictional/i)
  })

  it('an allowed text passes, case-insensitively', () => {
    expect(run(planted('Ana Example'), { peopleNone: true, allow: ['ana example'] })).toBeNull()
  })

  it('without peopleNone, behaviour is today\'s (the name is not checked)', () => {
    expect(run(planted('Led by Ana Example'))).toBeNull()
    expect(run(planted('Led by Ana Example'), { deny: ['Ana Example'] })).toBeNull()
  })

  it('a single word (a first name) planted is no error', () => {
    expect(run(planted('Ana and Bo and Zoë were here'), { peopleNone: true })).toBeNull()
  })

  it('matches whole phrases only, any case', () => {
    expect(run(planted('the ana examples'), { peopleNone: true })).toBeNull()
    expect(run(planted('ANA EXAMPLE.'), { peopleNone: true })).toBeInstanceOf(SanitiseError)
  })

  it('an accented name is matched as a whole phrase, its accents folded on either side (portals 0.4.0: as strict as the title rule, ruled 16 Dec 2026)', () => {
    expect(run(planted('by zoë ünsample'), { peopleNone: true })).toBeInstanceOf(SanitiseError)
    expect(run(planted('by zoe unsample'), { peopleNone: true })).toBeInstanceOf(SanitiseError)
    expect(run(planted('by zoë ünsamplé'), { peopleNone: true })).toBeInstanceOf(SanitiseError)
    expect(run(planted('by zoë ünsamples'), { peopleNone: true })).toBeNull()
  })

  it('finds a name across separators: a hyphen in a URL, an underscore in an id, a double or non-breaking space, joined (I3)', () => {
    const hit = (s: string) => run(planted(s), { peopleNone: true })
    for (const s of ['https://example.test/ana-example/notes', 'id: ana_example', 'Ana  Example', 'Ana Example', 'Ana\u00a0Example', 'Ana\u2009Example', 'see anaexample.test', 'ANAEXAMPLE']) {
      const err = hit(s)
      expect(err, JSON.stringify(s)).toBeInstanceOf(SanitiseError)
      expect(err!.message).toContain("a person's name in projects[0].line")
      expect(err!.message).not.toMatch(/Ana|Example/i)
    }
    // still whole: a longer word is not the name
    for (const s of ['anaexamples', 'the ana-examples', 'banaexample']) expect(hit(s), s).toBeNull()
    // NFC both sides: a decomposed accent is the same letter
    expect(hit('by Zoe\u0308 U\u0308nsample')).toBeInstanceOf(SanitiseError)
    expect(hit('by zoë-ünsample')).toBeInstanceOf(SanitiseError)
    // the allow list clears the separated and joined forms of the text it allows
    expect(run(planted('ana-example'), { peopleNone: true, allow: ['Ana Example'] })).toBeNull()
    // a deny phrase is found the same way
    expect(run({ projects: [], organisations: [{ line: 'quux_fictional' }] }, { peopleNone: true, deny: ['Quux Fictional'] })).toBeInstanceOf(SanitiseError)
  })

  it('a multi-word alias is a name; a one-word alias is not (I3)', () => {
    const withAlias: PeopleFile = { people: [{ handle: 'ex-cy', title: 'Cy', full_name: 'Cy Sample', aliases: ['The Fictional Gardener', 'Cyx'], roles: [], consent_status: 'no' }] }
    const go = (line: string) => { try { sanitise(asModel(planted(line)), withAlias, { peopleNone: true }); return null } catch (e) { return e as Error } }
    expect(go('tended by the fictional gardener')).toBeInstanceOf(SanitiseError)
    expect(go('the-fictional-gardener.test')).toBeInstanceOf(SanitiseError)
    expect(go('Cyx and Cy were here')).toBeNull()
  })
})

describe('the name check over a prerendered page', () => {
  const people: PeopleFile = { people: [{ handle: 'ex-ana', title: 'Ana Example', full_name: 'Ana Example', roles: [], consent_status: 'yes' }] }
  it('reads the text across tags, React\'s comments and entities, and each attribute; never says the name', () => {
    expect(pageNameProblems('<h1>Studio Ana</h1><p>Example of a commons</p>', people)).toEqual(["a person's name in portal.html"])
    expect(pageNameProblems('<span>Ana<!-- --> <!-- -->Example</span>', people)).toEqual(["a person's name in portal.html"])
    expect(pageNameProblems('<p>Ana&#x20;Example</p>', people)).toContain("a person's name in portal.html")
    expect(pageNameProblems('<a aria-label="Led by Ana Example">x</a>', people)).toEqual(["a person's name in portal.html (an attribute)"])
    expect(pageNameProblems('<p>Quux Fictional</p>', people, { deny: ['Quux Fictional'] })).toEqual(["a person's name in portal.html"])
  })
  it('a clean page, or an allowed text, has no problems', () => {
    expect(pageNameProblems('<h1>Ana</h1><p>An example</p>', { people: [] })).toEqual([])
    expect(pageNameProblems('<p>Ana Examples</p>', people)).toEqual([])
    expect(pageNameProblems('<a title="Ana" aria-label="Example">x</a>', people)).toEqual([])
    expect(pageNameProblems('<p>the Ana Example Prize</p>', people, { allow: ['Ana Example'] })).toEqual([])
  })
})

describe('a problem line never names a person or a deny entry', () => {
  it('a deny entry inside a dropped group url is [name]', () => {
    const m2: any = { documents: [{ id: 'document/g', url: 'https://x.example/Quux Fictional', access: 'group' }], note: { href: 'https://x.example/Quux Fictional' } }
    const stats = cleanModel(m2)
    const problems = leaks(m2, stats, [], { phrases: [], deny: ['Quux Fictional'], allow: [] })
    expect(problems.join('\n')).toContain('[name]')
    expect(problems.join('\n')).not.toMatch(/Quux|Fictional/i)
  })
})
