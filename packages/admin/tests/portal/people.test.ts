import { mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { membershipsOf, peopleOn, readPeople, type PeopleFile } from '../../server/portal/people.ts'
import { mkdtempSync } from './made.ts'

const person = (over: Record<string, unknown>) => ({
  handle: 'h-x0', title: 'Title', full_name: 'Full Invented Name', affiliation: 'Invented Org', url: null, contact: 'ask@example.org',
  roles: [], consent_status: 'yes', consent_note: '2026-11-01, signal', withdrawn: null, ...over,
}) as PeopleFile['people'][number]

const file: PeopleFile = {
  people: [
    person({ handle: 'h-x1', title: 'Lena', roles: [{ on: 'project/alpha', role: 'lead' }] }),
    person({ handle: 'h-x2', title: 'Omar', contact: undefined, roles: [{ on: 'project/alpha', role: 'participant' }, { on: 'idea/beta', role: 'proposer' }] }),
    person({ handle: 'h-x3', title: 'Pia', roles: [{ on: 'project/alpha', role: 'participant' }], consent_status: 'unasked', consent_note: null }),
    person({ handle: 'h-x4', title: 'Quin', roles: [{ on: 'project/alpha', role: 'participant' }], withdrawn: '2026-11-03' }),
    person({ handle: 'h-x5', title: 'Rae', roles: [{ on: 'project/alpha', role: 'participant' }], consent_note: '' }),
  ],
}

describe('peopleOn', () => {
  it('reads lead, participants and proposer for a ref', () => {
    const a = peopleOn(file, 'project/alpha')
    expect(a.map(p => [p.name, p.role])).toEqual([['Lena', 'lead'], ['Omar', 'participant'], ['Pia', 'participant'], ['Quin', 'participant'], ['Rae', 'participant']])
    expect(a[0]).toMatchObject({ confirmed: true, contact: 'ask@example.org' })
    expect(peopleOn(file, 'idea/beta')).toEqual([{ name: 'Omar', role: 'proposer', confirmed: true }])
    expect(peopleOn(file, 'project/none')).toEqual([])
  })
  it('reads a proposal’s proposer and contributors', () => {
    const f = { people: [person({ handle: 'h-y1', title: 'Ivo', contact: undefined, roles: [{ on: 'proposal/bid', role: 'proposer' }, { on: 'proposal/bid', role: 'contributor' }] })] }
    expect(peopleOn(f, 'proposal/bid')).toEqual([{ name: 'Ivo', role: 'proposer', confirmed: true }, { name: 'Ivo', role: 'contributor', confirmed: true }])
  })
  it('withdrawn-is-unconfirmed', () => {
    const q = peopleOn(file, 'project/alpha').find(p => p.name === 'Quin')!
    expect(q.confirmed).toBe(false)
    expect(q.withdrawn).toBe(true)
  })
  it('half a yes is no yes', () => {
    const out = peopleOn(file, 'project/alpha')
    expect(out.find(p => p.name === 'Rae')!.confirmed).toBe(false)
    expect(out.find(p => p.name === 'Pia')!.confirmed).toBe(false)
    const noNote = peopleOn({ people: [person({ title: 'Sol', consent_note: undefined, roles: [{ on: 'project/z', role: 'lead' }] })] }, 'project/z')
    expect(noNote[0].confirmed).toBe(false)
  })
  it('outputs only the title', () => {
    const json = JSON.stringify(peopleOn(file, 'project/alpha'))
    for (const s of ['Full Invented Name', 'Invented Org', '2026-11-01, signal']) expect(json).not.toContain(s)
  })
  it('returns no handle', () => {
    const out = peopleOn(file, 'project/alpha').concat(peopleOn(file, 'idea/beta'))
    const json = JSON.stringify(out)
    for (const p of file.people) expect(json).not.toContain(p.handle)
    expect(out.every(o => !('handle' in o))).toBe(true)
  })
})

describe('membershipsOf', () => {
  const f: PeopleFile = {
    people: [
      person({ handle: 'h-m1', title: 'Ana', roles: [{ on: 'project/alpha', role: 'lead' }, { on: 'organization/grove', role: 'member' }, { on: 'organization/reach-guild', role: 'member' }] }),
      person({ handle: 'h-m2', title: 'Beto', consent_status: 'unasked', consent_note: null, roles: [{ on: 'organization/grove', role: 'member' }] }),
      person({ handle: 'h-m3', title: 'Caio', withdrawn: '2026-11-03', roles: [{ on: 'organization/brook-cooperative', role: 'member' }] }),
      person({ handle: 'h-m4', title: 'Dani', roles: [{ on: 'project/alpha', role: 'participant' }] }),
    ],
  }
  it('hands each person’s organisations, aligned with the file, under the same consent rule as projects', () => {
    const m = membershipsOf(f)
    expect(m).toEqual([
      { name: 'Ana', confirmed: true, memberOf: ['organization/grove', 'organization/reach-guild'] },
      { name: 'Beto', confirmed: false, memberOf: ['organization/grove'] },
      { name: 'Caio', confirmed: false, withdrawn: true, memberOf: ['organization/brook-cooperative'] },
      { name: 'Dani', confirmed: true, memberOf: [] },
    ])
  })
  it('never carries a handle, a full name, an affiliation or a note', () => {
    const json = JSON.stringify(membershipsOf(f))
    for (const s of ['h-m1', 'h-m2', 'Full Invented Name', 'Invented Org', '2026-11-01, signal', 'ask@example.org']) expect(json).not.toContain(s)
  })
  it('a member role is not a role on a project: peopleOn ignores it, and carries the person’s organisations', () => {
    expect(peopleOn(f, 'organization/grove')).toEqual([])
    expect(peopleOn(f, 'project/alpha')).toEqual([
      { name: 'Ana', role: 'lead', contact: 'ask@example.org', confirmed: true, memberOf: ['organization/grove', 'organization/reach-guild'] },
      { name: 'Dani', role: 'participant', contact: 'ask@example.org', confirmed: true },
    ])
  })
})

describe('readPeople: the member role', () => {
  it('accepts the member role on an organisation and still refuses an unknown role', () => {
    const r = mkdtempSync(join(tmpdir(), 'people-'))
    mkdirSync(join(r, 'data/private'), { recursive: true })
    writeFileSync(join(r, 'data/private/people.yaml'), 'people:\n  - handle: h-a\n    title: A\n    roles: [{on: organization/o, role: member}]\n    consent_status: unasked\n')
    expect(readPeople(r, 'data/private/people.yaml').people[0]!.roles).toEqual([{ on: 'organization/o', role: 'member' }])
    writeFileSync(join(r, 'data/private/people.yaml'), 'people:\n  - handle: h-a\n    title: A\n    roles: [{on: organization/o, role: steward}]\n    consent_status: unasked\n')
    expect(() => readPeople(r, 'data/private/people.yaml')).toThrow(/roles/)
    writeFileSync(join(r, 'data/private/people.yaml'), 'people:\n  - handle: h-a\n    title: A\n    roles: [{on: project/o, role: member}]\n    consent_status: unasked\n')
    expect(() => readPeople(r, 'data/private/people.yaml')).toThrow(/member/)
  })
})

describe('readPeople: the brings role (iteration 4h, R67)', () => {
  it('accepts `brings` on a project, and only there; peopleOn reads it under the same consent rule as the other roles', () => {
    const r = mkdtempSync(join(tmpdir(), 'people-'))
    mkdirSync(join(r, 'data/private'), { recursive: true })
    const write = (roles: string, consent = 'unasked') => writeFileSync(join(r, 'data/private/people.yaml'), `people:\n  - handle: h-a\n    title: A\n    roles: ${roles}\n    consent_status: ${consent}\n`)
    write('[{on: project/o, role: lead}, {on: project/p, role: brings}]')
    const f = readPeople(r, 'data/private/people.yaml')
    expect(f.people[0]!.roles).toEqual([{ on: 'project/o', role: 'lead' }, { on: 'project/p', role: 'brings' }])
    expect(peopleOn(f, 'project/p')).toEqual([{ name: 'A', role: 'brings', confirmed: false }])
    for (const on of ['proposal/q', 'idea/q', 'organization/q']) {
      write(`[{on: ${on}, role: brings}]`)
      expect(() => readPeople(r, 'data/private/people.yaml'), on).toThrow(/brings/)
    }
    const yes = { people: [person({ title: 'B', contact: undefined, roles: [{ on: 'project/p', role: 'brings' }] })] }
    expect(peopleOn(yes, 'project/p')).toEqual([{ name: 'B', role: 'brings', confirmed: true }])
  })
})

describe('readPeople', () => {
  const repo = () => mkdtempSync(join(tmpdir(), 'people-'))
  it('missing file is empty, malformed throws naming the file', () => {
    const r = repo()
    expect(readPeople(r, undefined)).toEqual({ people: [] })
    expect(readPeople(r, 'data/private/people.yaml')).toEqual({ people: [] })
    mkdirSync(join(r, 'data/private'), { recursive: true })
    writeFileSync(join(r, 'data/private/people.yaml'), 'people: [unclosed')
    expect(() => readPeople(r, 'data/private/people.yaml')).toThrow(/data\/private\/people\.yaml/)
    writeFileSync(join(r, 'data/private/people.yaml'), 'people:\n  - handle: h-a\n    title: A\n    roles: nope\n    consent_status: maybe\n')
    expect(() => readPeople(r, 'data/private/people.yaml')).toThrow(/data\/private\/people\.yaml/)
    writeFileSync(join(r, 'data/private/people.yaml'), 'people:\n  - handle: h-a\n    title: A\n    roles: [{on: project/p, role: lead}]\n    consent_status: yes\n    consent_note: n\n')
    expect(readPeople(r, 'data/private/people.yaml').people).toHaveLength(1)
  })
})

describe('who is active (iteration 4e, ruling R54)', () => {
  const activity = (active: boolean) => ({ syncs_joined: 4, last_joined: '2026-11-05', window: '2026-08-06..2026-11-05', active })
  it('membershipsOf hands out `active` as a yes only, never the count, the date or the window', () => {
    const f: PeopleFile = { people: [
      person({ handle: 'h-a1', title: 'Ann', activity: activity(true) }),
      person({ handle: 'h-a2', title: 'Ben', activity: activity(false) }),
      person({ handle: 'h-a3', title: 'Cy' }),
    ] }
    expect(membershipsOf(f).map(m => [m.name, m.active, m.activeBy])).toEqual([['Ann', true, undefined], ['Ben', undefined, undefined], ['Cy', undefined, undefined]])
    // active by an item alone: said so (`via: work`), and an older file without `via` falls back to the count of three
    const work: PeopleFile = { people: [
      person({ handle: 'h-b1', title: 'Dee', activity: { ...activity(true), syncs_joined: 1, via: 'work' } }),
      person({ handle: 'h-b2', title: 'Eli', activity: { ...activity(true), syncs_joined: 1 } }),
      person({ handle: 'h-b3', title: 'Fay', activity: { ...activity(true), via: 'syncs' } }),
    ] }
    expect(membershipsOf(work).map(m => [m.name, m.activeBy])).toEqual([['Dee', 'work'], ['Eli', 'work'], ['Fay', undefined]])
    expect(JSON.stringify([membershipsOf(f), peopleOn(f, 'project/alpha')])).not.toMatch(/syncs_joined|last_joined|window|2026-11-05/)
  })
  it('a malformed activity is an error; none is fine', () => {
    const r = mkdtempSync(join(tmpdir(), 'people-activity-'))
    mkdirSync(join(r, 'data/private'), { recursive: true })
    const one = (activity: string) => `people:\n  - handle: h-a\n    title: A\n    roles: []\n    consent_status: unasked\n${activity}`
    writeFileSync(join(r, 'data/private/people.yaml'), one('    activity: { syncs_joined: 3 }\n'))
    expect(() => readPeople(r, 'data/private/people.yaml')).toThrow(/activity/)
    writeFileSync(join(r, 'data/private/people.yaml'), one("    activity: { syncs_joined: 3, last_joined: '2026-11-05', window: '2026-08-06..2026-11-05', active: true }\n"))
    expect(readPeople(r, 'data/private/people.yaml').people[0]!.activity!.active).toBe(true)
    writeFileSync(join(r, 'data/private/people.yaml'), one(''))
    expect(readPeople(r, 'data/private/people.yaml').people).toHaveLength(1)
  })
})

describe('namesOf (the people-free name check, I3)', () => {
  it('holds each multi-word full name, title and alias, trimmed and once; never a one-word one', async () => {
    const { namesOf } = await import('../../server/portal/people.ts')
    const file: PeopleFile = { people: [
      { handle: 'ex-ana', title: 'Ana Example', full_name: 'Ana Example', aliases: [' The Fictional Gardener ', 'Anex'], roles: [], consent_status: 'yes' },
      { handle: 'ex-bo', title: 'Bo', full_name: 'Bo Placeholder', roles: [], consent_status: 'no' },
    ] }
    expect(namesOf(file)).toEqual(['Ana Example', 'The Fictional Gardener', 'Bo Placeholder'])
  })
})
