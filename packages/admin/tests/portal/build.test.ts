/** The portal model, built from a temp instance carrying the network-map pack: the public view (kms's selection, then
 *  confirmedOnly), the members' preview (everything, labelled), the two maps, and the routes. Review Focus 2 and 3. */
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { Hono } from 'hono'
import { parse, stringify } from 'yaml'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { buildPortalModel, portalWarnings } from '../../server/portal/build.ts'
import { mountPortal, PUBLIC_FAILURE } from '../../server/portal/routes.ts'
import { withRequest } from '../../server/request.ts'
import { publicReads } from '../../server/visibility/gate.ts'
import { confirmedOnly, type PortalModel, type PortalProject } from '../../app/src/portal/portal.ts'
import { HANDLES, PORTAL_NOW, RC_PEOPLE_WORDS, makeDaoInstance, makePortalInstance, makeRcInstance, makeVendor, type PortalInstance } from './fixture.ts'

let vendor: { dir: string; cleanup: () => void }
let instance: PortalInstance | null = null
beforeAll(() => { vendor = makeVendor() })
afterAll(() => vendor.cleanup())
afterEach(() => { instance?.cleanup(); instance = null })

const fresh = () => (instance = makePortalInstance(vendor.dir))
const REVIEWED = `    maturity: reviewed\n    last_reviewed: '2026-11-05'\n    public_use: ok-with-caveat\n    source_lineage: repos/test-src/projects.md\n`
const build = async (view: 'public' | 'members', dir = fresh().dir) => (await buildPortalModel(dir, { view, now: PORTAL_NOW }))!
const project = (m: PortalModel, slug: string): PortalProject | undefined => m.projects?.find(p => p.slug === slug)
const slugs = (m: PortalModel) => (m.projects ?? []).map(p => p.slug)
const editYaml = (dir: string, rel: string, edit: (doc: any) => void) => {
  const doc = parse(readFileSync(join(dir, rel), 'utf8'))
  edit(doc)
  // As YAML 1.1, which kms reads: a bare `yes` there is a boolean, so 'yes' must stay quoted.
  writeFileSync(join(dir, rel), stringify(doc, { version: '1.1' }))
}

describe('buildPortalModel', () => {
  it('returns null without the pack', async () => {
    const dir = fresh().dir
    editYaml(dir, 'kms.yaml', doc => { delete doc.extensions; delete doc.publish.types_opt_in })
    expect(await buildPortalModel(dir, { view: 'public', now: PORTAL_NOW })).toBeNull()
    const dao = makeDaoInstance()
    try { expect(await buildPortalModel(dao.dir, { view: 'members', now: PORTAL_NOW })).toBeNull() } finally { dao.cleanup() }
  })

  it('public view holds only confirmed and reviewed entries', async () => {
    const m = await build('public')
    expect(m.view).toBe('public')
    expect(slugs(m)).toEqual(['alpha', 'beta', 'delta', 'epsilon', 'iota'])
    expect(m.calls?.map(c => c.id)).toEqual(['call/open-call'])
    expect(m.ideas?.map(i => i.id)).toEqual(['idea/open-idea'])
    expect(m.funding?.map(f => f.id)).toEqual(['opportunity/opp-a'])
    // Organisations need the review only: the unreviewed home is not listed.
    expect(m.organisations?.map(o => o.id)).toEqual(['organization/home-a'])
    expect(m.organisations?.[0]).toMatchObject({
      name: 'Home A', line: 'Home A\'s own line.', wayIn: { label: 'Join', href: 'https://a.example/join' },
      daoUri: 'https://a.example/.well-known/dao.json', projects: ['project/alpha', 'project/delta', 'project/iota'],
    })
    // References to entries not shown are removed, not unlinked (R12): zeta and gamma never appear. A connection is a
    // relationship record, public only when both its ends are (R28): home-b is not reviewed, so alpha's two connections
    // to it (works with, came from) stay in the preview.
    const alpha = project(m, 'alpha')!
    expect(alpha.connections.map(c => [c.kind, c.to.id, c.to.linked])).toEqual([['uses', 'project/beta', true]])
    expect(alpha.cameFrom).toBeUndefined()
    expect(m.funding?.[0]!.fits).toEqual([{ id: 'project/alpha', name: 'Alpha', linked: true }])
    expect(JSON.stringify(m)).not.toMatch(/Zeta|Theta|Gamma|quiet idea|ask call|Opportunity B/)
    // People: confirmed ones named, the unconfirmed and the withdrawn counted.
    expect(alpha.lead).toMatchObject({ name: 'Quinn', role: 'lead', confirmed: true })
    expect(alpha.participants!.map(p => p.name)).toEqual(['Rosa'])
    expect(alpha.othersCount).toBe(2)
    expect(project(m, 'beta')!.lead).toBeNull()
    // The rest of the projects' fields.
    expect(alpha).toMatchObject({
      id: 'project/alpha', name: 'Alpha', line: 'The alpha project.', status: 'active', confirmed: true,
      home: { id: 'organization/home-a', name: 'Home A', linked: true },
      links: [{ label: 'Site', href: 'https://alpha.example' }],
      linear: [{ label: 'KC-1 · alpha', href: 'https://linear.app/test/issue/KC-1' }],
      weave: 'https://weave.example/alpha', lastChecked: '2026-11-05',
      sources: ['https://alpha.example/about', 'https://alpha.example/readme'],
    })
    expect(project(m, 'epsilon')!.home).toEqual({ independent: true, name: 'Independent' })
    // The org, from federation.yaml's identity.
    expect(m.org).toEqual({
      name: 'Test Commons', mark: null, tagline: 'A commons of test projects.', phrase: '', since: '2026',
      description: 'A commons of test projects. It is invented for the portal builder\'s tests.', kind: 'A network',
    })
    // Writing: the plane's published entries, newest first; the portal's own types are drawn in their sections.
    expect(m.writing).toEqual([
      { title: 'A newer note', date: '2026-10-20', href: 'https://commons.example/k/encyclopedia-entry/id-newer.html', mark: 'unreviewed' },
      { title: 'An older note', date: '2026-09-01', href: 'https://commons.example/k/encyclopedia-entry/id-older.html', mark: 'unreviewed' }, // nobody reviewed them (spec §12, 6)
    ])
    expect(m.hats).toEqual([])
    expect(m.decisions).toEqual([])
  })

  it('members view holds every entry, unconfirmed ones flagged', async () => {
    const m = await build('members')
    expect(m.view).toBe('members')
    expect(slugs(m)).toEqual(['alpha', 'beta', 'gamma', 'delta', 'epsilon', 'zeta', 'theta', 'iota'])
    expect(m.projects!.filter(p => !p.confirmed).map(p => p.slug)).toEqual(['zeta'])
    expect(m.calls?.map(c => [c.id, c.confirmed])).toEqual([['call/open-call', true], ['call/ask-call', false]])
    expect(m.calls?.[1]!.join).toEqual({ ask: 'the B forum' })
    expect(m.ideas?.map(i => [i.id, i.confirmed])).toEqual([['idea/open-idea', true], ['idea/quiet-idea', false]])
    expect(m.funding?.map(f => f.id)).toEqual(['opportunity/opp-a', 'opportunity/opp-b'])
    expect(m.organisations?.map(o => o.id)).toEqual(['organization/home-a', 'organization/home-b'])
    const alpha = project(m, 'alpha')!
    expect(alpha.participants!.map(p => [p.name, p.confirmed, p.withdrawn ?? false])).toEqual([
      ['Rosa', true, false], ['Sam', false, false], ['Tove', false, true],
    ])
    expect(alpha.othersCount).toBe(0)
    expect(project(m, 'beta')!.lead).toMatchObject({ name: 'Sam', confirmed: false })
    expect(project(m, 'gamma')!.home).toEqual({ id: 'organization/home-missing', name: 'Home Missing', linked: false })
    expect(m.funding?.[0]!.fits.map(f => f.id)).toEqual(['project/alpha', 'project/gamma', 'project/zeta'])
    // Idea stages: from `stage`, else from the home's word.
    expect(m.ideas?.find(i => i.id === 'idea/open-idea')).toMatchObject({ stage: 'proposal', homeStatus: 'approved', proposer: { name: 'Uma', confirmed: true } })
    expect(m.ideas?.find(i => i.id === 'idea/quiet-idea')).toMatchObject({ stage: 'idea', outcome: 'parked', proposer: { name: 'Vic', confirmed: false } })
    // The people: everyone with something shown, each confirmed flag set, their roles by entry.
    const quinn = m.people!.find(p => p.name === 'Quinn')!
    expect(quinn.confirmed).toBe(true)
    expect(quinn.roles).toEqual([
      { on: 'project/alpha', role: 'lead' }, { on: 'project/delta', role: 'participant' },
      { on: 'proposal/joint-bid', role: 'proposer' }, { on: 'proposal/joint-bid', role: 'contributor' },
    ])
    // a network draws its rim radial: no DAO map and no people map in the model (final review, M1)
    expect(m.map.items).toEqual([])
    expect(m.map.links).toEqual([])
    expect('peopleMap' in m).toBe(false)
  })

  it('no-handle-in-any-output', async () => {
    const dir = fresh().dir
    const both = [await build('public', dir), await build('members', dir)]
    for (const m of both) {
      const json = JSON.stringify(m)
      for (const h of HANDLES) expect(json, `${m.view}: ${h}`).not.toContain(h)
      // Nor anything else the people file or the canon keeps private.
      expect(json).not.toMatch(/Fullname|Affiliation-Q7|PEOPLE-NOTE|CONSENT-NOTE|consent_note|other-os:idea|repos\//)
      expect(json).not.toContain('"handle"')
      const ids = [...(m.people ?? []).map(p => p.id), ...(m.projects ?? []).map(p => p.id)]
      expect(ids.length).toBeGreaterThan(0)
      for (const id of ids) expect(id).toMatch(/^(project\/[a-z0-9-]+|person-\d+)$/)
      for (const p of m.people ?? []) for (const r of p.roles) expect(r.on).toMatch(/^(project|proposal)\/[a-z0-9-]+$/)
    }
    // The public people list names only the confirmed, numbered without a gap.
    expect(both[0]!.people!.map(p => [p.id, p.name])).toEqual([['person-1', 'Quinn'], ['person-2', 'Rosa'], ['person-3', 'Wren']])
    // An unconfirmed lead's own contact never reaches the public view.
    expect(JSON.stringify(both[0])).not.toContain('sam-private-contact')
  })

  it('home-unpublished-or-missing', async () => {
    const pub = await build('public')
    // An unpublished home: its name, as plain text.
    expect(project(pub, 'beta')!.home).toEqual({ id: 'organization/home-b', name: 'Home B', linked: false })
    // A missing home that the entry does not call independent: the project is not public.
    expect(slugs(pub)).not.toContain('gamma')
    expect(project(pub, 'epsilon')!.home).toEqual({ independent: true, name: 'Independent' })
    // An entry with no home at all is treated as missing, not as independent, and does not crash the build.
    const dir = fresh().dir
    editYaml(dir, 'data/kb/project.yaml', doc => { delete doc.entries.delta.home })
    const without = await build('public', dir)
    expect(slugs(without)).toEqual(['alpha', 'beta', 'epsilon', 'iota'])
  })

  it('contact falls back lead → entry → home url', async () => {
    const pub = await build('public')
    expect(project(pub, 'alpha')!.contact).toBe('@quinn on the forum') // its confirmed lead's own
    expect(project(pub, 'beta')!.contact).toBe('the beta channel') // lead unconfirmed: the entry's fallback
    expect(project(pub, 'delta')!.contact).toBe('https://a.example') // neither: the home's url
    expect(project(pub, 'epsilon')!.contact).toBe('') // independent, nothing given
    const members = await build('members')
    expect(project(members, 'beta')!.contact).toBe('sam-private-contact@example.org') // the preview is not public
    // An unpublished home and no fallback: no contact at all, never the unpublished home's url nor the lead's own.
    const dir = fresh().dir
    editYaml(dir, 'data/kb/project.yaml', doc => { delete doc.entries.beta.contact_fallback })
    expect(project(await build('public', dir), 'beta')!.contact).toBe('')
  })

  it('a hatched idea is drawn in its project, not in ideas', async () => {
    for (const view of ['public', 'members'] as const) {
      const m = await build(view)
      expect(project(m, 'alpha')!.hatchedFrom).toEqual({ title: 'The hatched idea' })
      expect(m.ideas?.map(i => i.id)).not.toContain('idea/hatched-idea')
    }
    // Named by its home's record id ("<instance>:<idea-id>") it is found the same way, and the id is never output.
    const dir = fresh().dir
    editYaml(dir, 'data/kb/project.yaml', doc => { doc.entries.alpha.hatched_from = 'other-os:idea-007' })
    const m = await build('public', dir)
    expect(project(m, 'alpha')!.hatchedFrom).toEqual({ title: 'The hatched idea' })
    expect(JSON.stringify(m)).not.toContain('other-os:')
    // An idea that is not shown is never named by the project that hatched from it.
    const dir2 = fresh().dir
    editYaml(dir2, 'data/kb/idea.yaml', doc => { doc.entries['hatched-idea'].maturity = 'draft' })
    expect(project(await build('public', dir2), 'alpha')!.hatchedFrom).toBeUndefined()
  })

  it('public view refuses without publish.gate', async () => {
    const dir = fresh().dir
    editYaml(dir, 'kms.yaml', doc => { delete doc.publish.gate })
    await expect(buildPortalModel(dir, { view: 'public', now: PORTAL_NOW })).rejects.toMatchObject({ status: 409, message: expect.stringContaining('publish.gate) is not set') })
    // The preview needs no gate.
    expect(slugs((await buildPortalModel(dir, { view: 'members', now: PORTAL_NOW }))!)).toContain('zeta')
  })

  it('public view needs the review even if the gate passes', async () => {
    const dir = fresh().dir
    writeFileSync(join(dir, 'kms/portal-gate.mjs'), 'export function isPublishable() { return { ok: true, reason: \'passes all\' } }\n')
    editYaml(dir, 'data/kb/project.yaml', doc => { delete doc.entries.delta.last_reviewed })
    const m = await build('public', dir)
    // theta (a yes, a draft), delta (reviewed, no last_reviewed), opp-b and home-b (drafts): the floor and this gate pass
    // them; the review does not.
    expect(slugs(m)).toEqual(['alpha', 'beta', 'epsilon', 'iota'])
    expect(m.funding?.map(f => f.id)).toEqual(['opportunity/opp-a'])
    expect(m.organisations?.map(o => o.id)).toEqual(['organization/home-a'])
  })

  it('public connection sources are http(s) URLs only', async () => {
    const pub = await build('public')
    const json = JSON.stringify(pub)
    expect(json).not.toContain('lf-work-os data/projects.yaml')
    expect(json).not.toContain('Private Meeting Title')
    expect(project(pub, 'iota')!.connections.map(c => [c.to.id, c.source])).toEqual([['project/alpha', '']])
    expect(project(pub, 'alpha')!.connections[0]!.source).toBe('https://src.example/beta')
    // The preview keeps a text citation (the record's private additional_provenance.source), never a corpus path.
    const members = await build('members')
    expect(project(members, 'iota')!.connections.map(c => c.source)).toEqual([
      'lf-work-os data/projects.yaml#x (note)', 'reach-guild-os 261104 Private Meeting Title', 'https://src.example/n',
    ])
  })

  it('reads connections from relationship records, in their order, as before', async () => {
    const m = await build('members')
    const alpha = project(m, 'alpha')!
    expect(alpha.connections).toEqual([
      { kind: 'uses', to: { id: 'project/beta', name: 'Beta', linked: true }, source: 'https://src.example/beta' },
      { kind: 'part_of', to: { id: 'project/gamma', name: 'Gamma', linked: true }, source: '' }, // a corpus path, never shown
      { kind: 'uses', to: { id: 'project/zeta', name: 'Zeta', linked: true }, source: 'https://src.example/zeta' },
      { kind: 'collaborates_with', to: { id: 'organization/home-b', name: 'Home B', linked: true }, source: 'https://src.example/b' },
      { kind: 'hosted_by', to: { id: 'organization/home-b', name: 'Home B', linked: true }, source: 'https://src.example/old', scope: 'ended:2026-10' },
    ])
    expect(alpha.cameFrom).toEqual({ id: 'organization/home-b', name: 'Home B', linked: true })
    // A project's own `connections` strings are no longer read: the relationship records are the one place.
    const dir = fresh().dir
    editYaml(dir, 'data/kb/project.yaml', doc => { doc.entries.delta.connections = ['uses|alpha|https://src.example/old-string'] })
    editYaml(dir, 'data/kb/relationship-record.yaml', doc => {
      doc.entries['delta--funds--home-a'] = {
        title: 'Delta — funds — Home A', subject: 'project/delta', predicate: 'funds', object: 'organization/home-a',
        evidence: 'https://src.example/fund', scope: '2026', mechanism: 'a pool', direction: 'directed',
        maturity: 'draft', public_use: 'requires-community-consent', source_lineage: 'repos/test-src/projects.md',
      }
    })
    expect(project((await build('members', dir)), 'delta')!.connections).toEqual([
      { kind: 'funds', to: { id: 'organization/home-a', name: 'Home A', linked: true }, source: 'https://src.example/fund', scope: '2026', mechanism: 'a pool' },
    ])
  })

  it('a relationship to an unconsented project never appears in the public model', async () => {
    // Even marked publishable by hand, the gate refuses it: one of its ends is not public. The same for an
    // organisation that is not reviewed, which the builder alone would name as plain text.
    const markPublic = (dir: string) => editYaml(dir, 'data/kb/relationship-record.yaml', doc => {
      for (const key of ['alpha--uses--zeta', 'alpha--collaborates-with--home-b']) {
        Object.assign(doc.entries[key], { maturity: 'reviewed', last_reviewed: '2026-11-05', public_use: 'ok-with-caveat' })
      }
    })
    const dir = fresh().dir
    markPublic(dir)
    const pub = await build('public', dir)
    expect(project(pub, 'alpha')!.connections.map(c => c.to.id)).toEqual(['project/beta'])
    expect(JSON.stringify(pub)).not.toMatch(/project\/zeta|"Zeta"|src\.example\/zeta/)
    // Past a gate that lets everything through (a fresh copy: a gate module is loaded once per path), the builder
    // still removes a reference to a project it does not show (R12); the unreviewed organisation is then plain text.
    const open = makePortalInstance(vendor.dir)
    try {
      markPublic(open.dir)
      writeFileSync(join(open.dir, 'kms/portal-gate.mjs'), 'export function isPublishable() { return { ok: true, reason: \'passes all\' } }\n')
      const m = await build('public', open.dir)
      expect(JSON.stringify(m)).not.toMatch(/project\/zeta/)
      expect(project(m, 'alpha')!.connections.map(c => [c.to.id, c.to.linked])).toEqual([['project/beta', true], ['organization/home-b', false]])
    } finally { open.cleanup() }
  })

  it('came from, in public, once its organisation and the record are reviewed', async () => {
    const dir = fresh().dir
    editYaml(dir, 'data/kb/organization.yaml', doc => { Object.assign(doc.entries['home-b'], { maturity: 'reviewed', last_reviewed: '2026-11-05' }) })
    editYaml(dir, 'data/kb/relationship-record.yaml', doc => {
      Object.assign(doc.entries['alpha--hosted-by--home-b'], { maturity: 'reviewed', last_reviewed: '2026-11-05', public_use: 'ok-with-caveat' })
    })
    const alpha = project((await build('public', dir)), 'alpha')!
    expect(alpha.cameFrom).toEqual({ id: 'organization/home-b', name: 'Home B', linked: true })
    expect(alpha.connections.map(c => [c.kind, c.to.id, c.scope ?? null])).toEqual([
      ['uses', 'project/beta', null], ['hosted_by', 'organization/home-b', 'ended:2026-10'],
    ])
  })

  it('never names publicly an organisation that has no entry', async () => {
    const pub = await build('public')
    expect(JSON.stringify(pub)).not.toContain('no-such-org')
    expect(project(pub, 'iota')!.movingTo).toBeUndefined()
    const members = await build('members')
    expect(project(members, 'iota')!.movingTo).toEqual({ id: 'organization/no-such-org', name: 'no-such-org', linked: false })
    expect(project(members, 'iota')!.connections.map(c => c.to.id)).toContain('organization/no-such-org')
  })

  it('keeps an independent project’s own words for its home', async () => {
    const dir = fresh().dir
    // an independent project whose own home_name says more (co-fund's "Independent, incubated until a host can hold it")
    editYaml(dir, 'data/kb/project.yaml', doc => { doc.entries.epsilon.home_name = 'Independent, incubated until a host can hold it' })
    const m = await build('members', dir)
    expect(project(m, 'epsilon')!.home).toEqual({ independent: true, name: 'Independent, incubated until a host can hold it' })
  })

  it('writes no projects.json or grant-pools.json', async () => {
    const inst = fresh()
    const before = inst.snapshot()
    await build('public', inst.dir)
    await build('members', inst.dir)
    const after = inst.snapshot()
    expect(after).toEqual(before)
    expect(Object.keys(after).filter(f => /projects\.json|grant-pools\.json/.test(f))).toEqual([])
  })
})

describe('buildPortalModel: docs, proposals and joint fundraising (iteration 2)', () => {
  it('builds the documents: kind, link, access and what they are of; in public only the open, reviewed ones', async () => {
    const members = await build('members')
    expect(members.documents).toEqual([
      { id: 'document/handbook', title: 'The handbook', kind: 'doc', url: 'https://docs.example/handbook', access: 'open',
        of: { id: 'project/alpha', name: 'Alpha', linked: true }, line: 'How alpha works.' },
      { id: 'document/group-board', title: 'The group board', kind: 'board', url: 'https://board.example/b', access: 'group',
        of: { id: 'organization/home-a', name: 'Home A', linked: true } },
      { id: 'document/zeta-repo', title: 'The zeta repo', kind: 'repo', url: 'https://code.example/zeta', access: 'open',
        of: { id: 'project/zeta', name: 'Zeta', linked: true } },
      { id: 'document/draft-notes', title: 'The draft notes', kind: 'notes', url: 'https://notes.example/draft', access: 'open' },
    ])
    const pub = await build('public')
    // the group's board never; the draft not without its review; the zeta repo, of nothing (zeta is not public: R12)
    expect(pub.documents).toEqual([
      { id: 'document/handbook', title: 'The handbook', kind: 'doc', url: 'https://docs.example/handbook', access: 'open',
        of: { id: 'project/alpha', name: 'Alpha', linked: true }, line: 'How alpha works.' },
      { id: 'document/zeta-repo', title: 'The zeta repo', kind: 'repo', url: 'https://code.example/zeta', access: 'open' },
    ])
    expect(JSON.stringify(pub)).not.toMatch(/group-board|board\.example|draft-notes|Zeta/)
    // a group-only document is refused even past a gate that lets everything through
    const dir = fresh().dir
    writeFileSync(join(dir, 'kms/portal-gate.mjs'), 'export function isPublishable() { return { ok: true, reason: \'passes all\' } }\n')
    expect((await build('public', dir)).documents?.map(d => d.id)).not.toContain('document/group-board')
  })

  it('builds the proposals: its call, what it is centred on, its partners, its people from the people file', async () => {
    const members = await build('members')
    expect(members.proposals).toEqual([
      {
        id: 'proposal/joint-bid', title: 'The joint bid', line: 'A joint application to Opportunity A.', status: 'drafting',
        opportunity: { id: 'opportunity/opp-a', name: 'Opportunity A', linked: true },
        centredOn: [{ id: 'project/alpha', name: 'Alpha', linked: true }, { id: 'project/zeta', name: 'Zeta', linked: true }],
        partners: [{ id: 'organization/home-a', name: 'Home A', linked: true }, { id: 'organization/home-b', name: 'Home B', linked: true }],
        proposer: { name: 'Quinn', role: 'proposer', contact: '@quinn on the forum', confirmed: true },
        contributors: [
          { name: 'Quinn', role: 'contributor', contact: '@quinn on the forum', confirmed: true },
          { name: 'Rosa', role: 'contributor', confirmed: true },
          { name: 'Sam', role: 'contributor', contact: 'sam-private-contact@example.org', confirmed: false },
          { name: 'Wren', role: 'contributor', confirmed: true },
        ],
        othersCount: 0, confirmed: true,
      },
      {
        id: 'proposal/quiet-bid', title: 'The quiet bid', line: 'An idea for Opportunity B.', status: 'idea',
        opportunity: { id: 'opportunity/opp-b', name: 'Opportunity B', linked: true },
        centredOn: [{ id: 'project/beta', name: 'Beta', linked: true }], partners: [],
        proposer: { name: 'Vic', role: 'proposer', confirmed: false }, contributors: [], othersCount: 0, confirmed: false,
      },
    ])
    const pub = await build('public')
    // only the confirmed proposal; an unshown project and an unnamed contributor go, the contributor counted
    expect(pub.proposals).toEqual([{
      id: 'proposal/joint-bid', title: 'The joint bid', line: 'A joint application to Opportunity A.', status: 'drafting',
      opportunity: { id: 'opportunity/opp-a', name: 'Opportunity A', linked: true },
      centredOn: [{ id: 'project/alpha', name: 'Alpha', linked: true }],
      partners: [{ id: 'organization/home-a', name: 'Home A', linked: true }, { id: 'organization/home-b', name: 'Home B', linked: false }],
      proposer: { name: 'Quinn', role: 'proposer', contact: '@quinn on the forum', confirmed: true },
      contributors: [
        { name: 'Quinn', role: 'contributor', contact: '@quinn on the forum', confirmed: true },
        { name: 'Rosa', role: 'contributor', confirmed: true },
        { name: 'Wren', role: 'contributor', confirmed: true },
      ],
      othersCount: 1, confirmed: true,
    }])
    const json = JSON.stringify(pub)
    expect(json).not.toMatch(/quiet-bid|The quiet bid|CONSENT-NOTE-BID|sam-private-contact|weave\.example\/joint-bid/)
    // the people list joins the named people to the proposal, by their roles, and never to one not shown
    expect(pub.people!.flatMap(p => p.roles.filter(r => r.on.startsWith('proposal/')).map(r => [p.name, r.on, r.role]))).toEqual([
      ['Quinn', 'proposal/joint-bid', 'proposer'], ['Quinn', 'proposal/joint-bid', 'contributor'], ['Rosa', 'proposal/joint-bid', 'contributor'], ['Wren', 'proposal/joint-bid', 'contributor'],
    ])
  })

  it('a proposal whose call is not shown is not public', async () => {
    const dir = fresh().dir
    editYaml(dir, 'data/kb/opportunity.yaml', doc => { doc.entries['opp-a'].maturity = 'draft' })
    const pub = await build('public', dir)
    expect(pub.proposals).toEqual([])
    expect(JSON.stringify(pub)).not.toContain('joint-bid')
  })

  it('builds the joint fundraising frame from the organisation that proposes a container, and each organisation’s part of', async () => {
    for (const view of ['public', 'members'] as const) {
      const m = await build(view)
      expect(m.jointFundraising).toEqual({
        proposedContainer: {
          ref: { id: 'organization/home-b', name: 'Home B', linked: view === 'members' },
          note: 'Proposed at a sync as the shared container for fundraising together; under discussion, not agreed.',
        },
      })
      expect(m.organisations?.find(o => o.id === 'organization/home-a')!.partOf).toEqual({ id: 'organization/home-b', name: 'Home B', linked: view === 'members' })
    }
    // no organisation proposes one (or the one that does is not shown): no frame's container
    const dir = fresh().dir
    editYaml(dir, 'data/kb/organization.yaml', doc => { doc.entries['home-a'].maturity = 'draft' })
    expect((await build('public', dir)).jointFundraising).toEqual({})
  })
})

describe('buildPortalModel: final review 2', () => {
  /** A reviewed organisation, as home-a is (the floor's and the review's fields), with what the test gives it. */
  const org = (title: string, over: Record<string, unknown> = {}) => ({
    title, type: 'organization', url: 'https://org.example', maturity: 'reviewed', last_reviewed: '2026-11-01',
    public_use: 'ok-with-caveat', source_lineage: 'repos/test-src/orgs.md', ...over,
  })

  it('in public, lists only the organisations something shown refers to, or the portal’s own and what it is part of', async () => {
    const dir = fresh().dir
    editYaml(dir, 'data/kb/organization.yaml', doc => {
      doc.entries['home-c'] = org('Home C', { line: 'Referred to by nothing.' })
      doc.entries['home-d'] = org('Home D', { line: 'The home of an unconfirmed project only.' })
      doc.entries['test-commons'] = org('Test Commons', { line: 'The portal’s own home.', part_of: 'home-e' })
      doc.entries['home-e'] = org('Home E', { line: 'What the portal’s own home is part of.' })
      doc.entries['home-f'] = org('Home F', { evidence: 'Hosts the open call; this is its text, and it has no line.' })
    })
    editYaml(dir, 'data/kb/project.yaml', doc => { doc.entries.zeta.home = 'home-d' })
    editYaml(dir, 'data/kb/call.yaml', doc => { doc.entries['open-call'].host = 'home-f' })
    const pub = (await buildPortalModel(dir, { view: 'public', now: PORTAL_NOW }))!
    // home-a: alpha's home and a partner; test-commons: the portal's own; home-e: its part_of; home-f: the call's host
    expect(pub.organisations?.map(o => o.id)).toEqual(['organization/home-a', 'organization/test-commons', 'organization/home-e', 'organization/home-f'])
    expect(JSON.stringify(pub)).not.toMatch(/Home C|Home D|Referred to by nothing|unconfirmed project only/)
    // An organisation with no line reads its own text (Reeds Cooperations's `evidence`), in both views.
    expect(pub.organisations?.find(o => o.id === 'organization/home-f')?.line).toBe('Hosts the open call; this is its text, and it has no line.')
    const members = (await buildPortalModel(dir, { view: 'members', now: PORTAL_NOW }))!
    expect(members.organisations?.map(o => o.id)).toEqual([
      'organization/home-a', 'organization/home-b', 'organization/home-c', 'organization/home-d', 'organization/test-commons',
      'organization/home-e', 'organization/home-f',
    ])
    expect(members.organisations?.find(o => o.id === 'organization/home-f')?.line).toBe('Hosts the open call; this is its text, and it has no line.')
  })

  it('in public, keeps an organisation referred to by a connection, a document, an idea or a proposal partner', async () => {
    const dir = fresh().dir
    editYaml(dir, 'data/kb/organization.yaml', doc => { doc.entries['home-b'] = { ...doc.entries['home-b'], maturity: 'reviewed', last_reviewed: '2026-11-01' } })
    const pub = (await buildPortalModel(dir, { view: 'public', now: PORTAL_NOW }))!
    // home-b, once reviewed: beta's home, joint-bid's partner, home-a's part_of and the container
    expect(pub.organisations?.map(o => o.id)).toEqual(['organization/home-a', 'organization/home-b'])
  })

  it('carries an opportunity’s caveat, in both views', async () => {
    const dir = fresh().dir
    editYaml(dir, 'data/kb/opportunity.yaml', doc => { doc.entries['opp-a'].caveat = 'As heard at a sync; not yet seen at source.' })
    for (const view of ['public', 'members'] as const) {
      const m = (await buildPortalModel(dir, { view, now: PORTAL_NOW }))!
      expect(m.funding?.find(f => f.id === 'opportunity/opp-a')?.caveat, view).toBe('As heard at a sync; not yet seen at source.')
    }
    const m = await build('members')
    expect(m.funding?.find(f => f.id === 'opportunity/opp-b')).not.toHaveProperty('caveat')
  })
})

describe('the portal routes', () => {
  // The app's own middleware, in app.ts's order: who asks, then the one gate for the public.
  const app = (repo: string, hosted = false) => {
    const a = new Hono()
    a.onError((err, c) => c.json({ error: err.message }, ((err as { status?: number }).status ?? 500) as 500))
    a.use('/api/*', withRequest({ repo, hosted, membership: null }))
    a.use('/api/*', publicReads)
    mountPortal(a, { repo, now: () => PORTAL_NOW })
    return a
  }

  it('GET /api/portal answers configured:false on a DAO instance', async () => {
    const dao = makeDaoInstance()
    try {
      for (const path of ['/api/portal', '/api/portal/members']) {
        const res = await app(dao.dir).request(path)
        expect(res.status).toBe(200)
        expect(await res.json()).toEqual({ configured: false })
      }
    } finally { dao.cleanup() }
  })

  it('a pack instance whose kms cannot be read is an error, not configured:false', async () => {
    const dir = fresh().dir
    editYaml(dir, 'kms.yaml', doc => { doc.extensions.push('no-such-pack') })
    await expect(buildPortalModel(dir, { view: 'members', now: PORTAL_NOW })).rejects.toThrow(/no-such-pack/)
    const members = await app(dir).request('/api/portal/members')
    expect(members.status).toBe(500)
    expect((await members.json() as { error: string }).error).toContain('no-such-pack')
    const pub = await app(dir).request('/api/portal')
    expect(pub.status).toBe(500)
    expect(await pub.json()).toEqual({ error: PUBLIC_FAILURE })
    // kms itself failing to load, on an instance that has a canon: an error too.
    const broken = fresh().dir
    rmSync(join(broken, 'packages'))
    mkdirSync(join(broken, 'packages', 'org-os-kms', 'src'), { recursive: true })
    writeFileSync(join(broken, 'packages', 'org-os-kms', 'src', 'framework.mjs'), 'throw new Error(\'kms is broken here\')\n')
    // with what kms imports beside it: an instance with nothing installed is read by the Hub's own kms (new-library.test)
    for (const [rel, text] of [['node_modules/js-yaml/package.json', '{ "name": "js-yaml", "version": "4.1.0", "main": "index.js" }'], ['node_modules/js-yaml/index.js', 'module.exports = {}'], ['packages/toolkit-framework/src/index.mjs', ''], ['packages/atproto-core/src/reader.mjs', ''], ['packages/show-rule/src/index.mjs', ''], ['packages/org-os-federation-map/src/layout.mjs', '']] as const) {
      mkdirSync(dirname(join(broken, rel)), { recursive: true }); writeFileSync(join(broken, rel), text)
    }
    await expect(buildPortalModel(broken, { view: 'members', now: PORTAL_NOW })).rejects.toMatchObject({ status: 500, message: expect.stringContaining('could not be loaded') })
    expect((await app(broken).request('/api/portal')).status).toBe(500)
  })

  it('a failed public build says one generic sentence; the preview says why', async () => {
    const dir = fresh().dir
    writeFileSync(join(dir, 'data/private/people.yaml'), 'people:\n  - handle: h-q7\n    consent_status: yes-ish\n    roles: []\n')
    const pub = await app(dir).request('/api/portal')
    expect(pub.status).toBe(500)
    const text = await pub.text()
    expect(JSON.parse(text)).toEqual({ error: PUBLIC_FAILURE })
    expect(text).not.toMatch(/people|h-q7|title|consent/)
    const members = await app(dir).request('/api/portal/members')
    expect(members.status).toBe(500)
    expect((await members.json() as { error: string }).error).toContain('data/private/people.yaml')
    // A gate that is not set: the public route keeps its status, and still only the sentence.
    const dir2 = fresh().dir
    editYaml(dir2, 'kms.yaml', doc => { delete doc.publish.gate })
    const unset = await app(dir2).request('/api/portal')
    expect(unset.status).toBe(409)
    expect(await unset.json()).toEqual({ error: PUBLIC_FAILURE })
  })

  it('GET /api/portal answers the public model, /api/portal/members the preview', async () => {
    const dir = fresh().dir
    const pub = await (await app(dir).request('/api/portal')).json() as PortalModel
    expect(pub.view).toBe('public')
    expect(slugs(pub)).toEqual(['alpha', 'beta', 'delta', 'epsilon', 'iota'])
    const members = await (await app(dir).request('/api/portal/members')).json() as PortalModel
    expect(members.view).toBe('members')
    expect(slugs(members)).toContain('zeta')
  })

  it('the members\' preview is guarded as /api/knowledge is: the public is refused it, and given the public model', async () => {
    const dir = fresh().dir
    const preview = await app(dir, true).request('/api/portal/members')
    expect(preview.status).toBe(401)
    expect(await preview.json()).toMatchObject({ code: 'SIGN_IN' })
    expect((await app(dir, true).request('/api/knowledge')).status).toBe(401) // the same gate, the same answer
    const pub = await app(dir, true).request('/api/portal')
    expect(pub.status).toBe(200)
    expect((await pub.json() as PortalModel).view).toBe('public')
  })
})

// Iteration 4b: organisation links, people's memberships, the sync's host and the joint fundraising's `for`.
describe('buildPortalModel: the network (iteration 4b)', () => {
  const NEW_HANDLES = ['h-z9', 'h-y8', 'h-x1']
  const org = (title: string, over: Record<string, unknown> = {}) => ({
    title, type: 'organization', url: 'https://org.example', line: `${title}'s line.`, maturity: 'reviewed', last_reviewed: '2026-11-06',
    public_use: 'ok-with-caveat', source_lineage: 'repos/test-src/orgs.md', ...over,
  })
  const link = (subject: string, predicate: string, object: string, over: Record<string, unknown> = {}) => ({
    title: `${subject} — ${predicate} — ${object}`, subject: `organization/${subject}`, predicate, object: `organization/${object}`,
    additional_provenance: { source: 'a citation (a meeting)' }, direction: 'directed', maturity: 'reviewed', last_reviewed: '2026-11-06',
    public_use: 'ok-with-caveat', source_lineage: 'repos/test-src/orgs.md', ...over,
  })
  /** home-c and home-d are reviewed organisations; home-b is the fixture's unreviewed one; home-g only an unnamed person belongs to. */
  const network = (dir: string) => {
    editYaml(dir, 'data/kb/organization.yaml', doc => {
      doc.entries['home-c'] = org('Home C')
      doc.entries['home-d'] = org('Home D')
      doc.entries['home-g'] = org('Home G')
    })
    editYaml(dir, 'data/kb/relationship-record.yaml', doc => {
      Object.assign(doc.entries, {
        'c--member-of--a': link('home-c', 'member_of', 'home-a', { additional_provenance: { source: 'a citation (a meeting)', through: ['project/alpha', 'project/zeta', 'organization/home-d'] } }),
        'a--collaborates-with--d': link('home-a', 'collaborates_with', 'home-d'),
        'd--part-of--c': link('home-d', 'part_of', 'home-c', { maturity: 'draft', last_reviewed: undefined, public_use: 'requires-community-consent' }),
        'c--uses--b': link('home-c', 'uses', 'home-b'), // home-b is not reviewed: an end that is not public
        'a--uses--alpha': { ...link('home-a', 'uses', 'home-d'), object: 'project/alpha' },
      })
    })
    editYaml(dir, 'data/private/people.yaml', doc => {
      doc.people[0].roles.push({ on: 'organization/home-a', role: 'member' }, { on: 'organization/home-c', role: 'member' }, { on: 'organization/home-b', role: 'member' })
      doc.people[2].roles.push({ on: 'organization/home-g', role: 'member' }) // Sam: no yes
      doc.people.push(
        { handle: 'h-z9', title: 'Zed', roles: [{ on: 'organization/home-c', role: 'member' }], consent_status: 'yes', consent_note: '2026-11-06 by email' },
        { handle: 'h-y8', title: 'Yan', roles: [{ on: 'organization/home-g', role: 'member' }, { on: 'organization/home-d', role: 'member' }], consent_status: 'unasked' },
      )
    })
    return dir
  }

  it('builds organisation links: in the preview all, each marked confirmed or not; the RKC-style part_of stays on the organisation', async () => {
    const m = await build('members', network(fresh().dir))
    expect(m.orgLinks!.map(l => [l.from, l.kind, l.to, l.confirmed])).toEqual([
      ['organization/home-c', 'member_of', 'organization/home-a', true],
      ['organization/home-a', 'collaborates_with', 'organization/home-d', true],
      ['organization/home-d', 'part_of', 'organization/home-c', false],
      ['organization/home-c', 'uses', 'organization/home-b', false],
      ['organization/home-a', 'uses', 'project/alpha', true],
    ])
    expect(m.orgLinks![0]!.through).toEqual(['project/alpha', 'project/zeta', 'organization/home-d'])
    expect(m.orgLinks![1]!.through).toBeUndefined()
    // a record whose subject is an organisation is not a project's connection
    expect(project(m, 'alpha')!.connections.filter(c => c.to.id === 'organization/home-d' || c.to.id === 'organization/home-c')).toEqual([])
    expect(m.organisations!.find(o => o.id === 'organization/home-a')!.partOf).toMatchObject({ id: 'organization/home-b' })
  })

  it('in public, an organisation link is kept only when it is confirmed and both ends are shown; through names only what is shown', async () => {
    const m = await build('public', network(fresh().dir))
    expect(m.orgLinks!.map(l => [l.from, l.kind, l.to])).toEqual([
      ['organization/home-c', 'member_of', 'organization/home-a'],
      ['organization/home-a', 'collaborates_with', 'organization/home-d'],
      ['organization/home-a', 'uses', 'project/alpha'],
    ])
    expect(m.orgLinks!.every(l => l.confirmed)).toBe(true)
    // zeta (no yes) is not named; home-d, a shown organisation, is
    expect(m.orgLinks![0]!.through).toEqual(['project/alpha', 'organization/home-d'])
    expect(JSON.stringify(m.orgLinks)).not.toMatch(/zeta|home-b|citation/)
    // the organisations that carry a link are listed
    expect(m.organisations!.map(o => o.id)).toEqual(expect.arrayContaining(['organization/home-a', 'organization/home-c', 'organization/home-d']))
  })

  it('a link with an unreviewed end, or a record the floor refuses, is not public even when its own fields say so', async () => {
    const dir = network(fresh().dir)
    editYaml(dir, 'data/kb/organization.yaml', doc => { doc.entries['home-d'].maturity = 'draft'; delete doc.entries['home-d'].last_reviewed })
    const m = await build('public', dir)
    expect(m.orgLinks!.map(l => [l.from, l.to])).toEqual([['organization/home-c', 'organization/home-a'], ['organization/home-a', 'project/alpha']])
    expect(m.orgLinks![0]!.through).toEqual(['project/alpha'])
  })

  it('people carry their organisations; in public only the named are in the list and the rest are counted', async () => {
    const dir = network(fresh().dir)
    const members = await build('members', dir)
    const byName = (m: PortalModel, name: string) => m.people!.find(p => p.name === name)
    // preview: everyone with a role on a shown project or proposal, or a membership, each flagged (Uma has only ideas,
    // so she is not here); organisations the canon knows (home-b is in it, unreviewed)
    expect(members.people!.map(p => [p.id, p.name, p.confirmed])).toEqual([
      ['person-1', 'Quinn', true], ['person-2', 'Rosa', true], ['person-3', 'Sam', false], ['person-4', 'Tove', false],
      ['person-5', 'Vic', false], ['person-6', 'Wren', true], ['person-7', 'Zed', true], ['person-8', 'Yan', false],
    ])
    expect(byName(members, 'Quinn')!.memberOf).toEqual(['organization/home-a', 'organization/home-c', 'organization/home-b'])
    expect(byName(members, 'Zed')!.memberOf).toEqual(['organization/home-c'])
    expect(byName(members, 'Zed')!.roles).toEqual([])
    expect(byName(members, 'Quinn')!.roles.map(r => [r.on, r.role])).toEqual([
      ['project/alpha', 'lead'], ['project/delta', 'participant'], ['proposal/joint-bid', 'proposer'], ['proposal/joint-bid', 'contributor'],
    ])

    const pub = await build('public', dir)
    expect(pub.people!.map(p => [p.id, p.name])).toEqual([['person-1', 'Quinn'], ['person-2', 'Rosa'], ['person-3', 'Wren'], ['person-4', 'Zed']])
    // home-b is not shown in public, so it is not named as Quinn's
    expect(byName(pub, 'Quinn')!.memberOf).toEqual(['organization/home-a', 'organization/home-c'])
    // Sam, Tove (withdrawn) and Yan are counted where they belong, not named (Vic's only role is on a project that is not shown:
    // she is not here at all). Sam: alpha and beta (and Home G, not shown); Tove: alpha; Yan: Home D (Home G is not shown).
    expect(pub.othersOn).toEqual({ 'project/alpha': 2, 'project/beta': 1, 'proposal/joint-bid': 1, 'organization/home-d': 1 })
    expect(pub.othersInRkc).toBe(3) // since iteration 4e everyone with something shown is on rim 1: Sam, Tove and Yan
    expect(JSON.stringify(pub)).not.toMatch(/Sam|Tove|Vic|Yan|home-g|Home G/)
    // the people list names only the named, under the list's ids
    expect(pub.people!.map(p => [p.id, p.name]).slice(0, 3)).toEqual([['person-1', 'Quinn'], ['person-2', 'Rosa'], ['person-3', 'Wren']])
  })

  it('a person who brings a project carries it as a role (`brings`), not as its lead or participant; in public only the named', async () => {
    const dir = network(fresh().dir)
    editYaml(dir, 'data/private/people.yaml', doc => {
      doc.people[0].roles.push({ on: 'project/beta', role: 'brings' }) // Quinn, named
      doc.people[2].roles.push({ on: 'project/delta', role: 'brings' }) // Sam, not named
    })
    const members = await build('members', dir)
    const roles = (m: PortalModel, name: string) => m.people!.find(p => p.name === name)?.roles.filter(r => r.role === 'brings').map(r => r.on)
    expect(roles(members, 'Quinn')).toEqual(['project/beta'])
    expect(roles(members, 'Sam')).toEqual(['project/delta'])
    // bringing a project is not leading or taking part in it
    expect(project(members, 'beta')!.participants!.map(p => p.name)).not.toContain('Quinn')
    expect(project(members, 'delta')!.participants!.map(p => p.name)).not.toContain('Sam')
    const pub = await build('public', dir)
    expect(roles(pub, 'Quinn')).toEqual(['project/beta'])
    expect(JSON.stringify(pub)).not.toMatch(/Sam/)
  })

  it('a person is a project’s lead or participant with their organisations, in public only the named ones', async () => {
    const dir = network(fresh().dir)
    const pub = await build('public', dir)
    expect(project(pub, 'alpha')!.lead).toMatchObject({ name: 'Quinn', memberOf: ['organization/home-a', 'organization/home-c'] })
    const members = await build('members', dir)
    expect(project(members, 'beta')!.lead).toMatchObject({ name: 'Sam', confirmed: false, memberOf: ['organization/home-g'] })
  })

  it('an organisation only an unnamed person belongs to is not listed in public', async () => {
    const m = await build('public', network(fresh().dir))
    expect(m.organisations!.map(o => o.id)).not.toContain('organization/home-g')
    const members = await build('members', network(fresh().dir))
    expect(members.organisations!.map(o => o.id)).toContain('organization/home-g')
  })

  it('no handle and no person’s name in a link, in either view; no unnamed name in public', async () => {
    const dir = network(fresh().dir)
    for (const view of ['public', 'members'] as const) {
      const m = await build(view, dir)
      const json = JSON.stringify(m)
      for (const h of [...HANDLES, ...NEW_HANDLES]) expect(json, `${view}: ${h}`).not.toContain(h)
      expect(JSON.stringify(m.orgLinks)).not.toMatch(/Quinn|Zed|Yan|Sam/)
      for (const p of m.people!) expect(p.id).toMatch(/^person-\d+$/)
    }
  })

  it('a call’s host is the organisation that holds it, and the joint fundraising is for one', async () => {
    const dir = fresh().dir
    editYaml(dir, 'data/kb/call.yaml', doc => { doc.entries['open-call'].host = 'home-a' })
    editYaml(dir, 'data/kb/organization.yaml', doc => { doc.entries['home-a'].proposed_container_for = 'home-a' })
    for (const view of ['public', 'members'] as const) {
      const m = await build(view, dir)
      expect(m.calls!.find(c => c.id === 'call/open-call')).toMatchObject({ host: 'Home A', hostId: 'organization/home-a' })
      expect(m.jointFundraising!.for).toEqual({ id: 'organization/home-a', name: 'Home A', linked: true })
      expect(m.jointFundraising!.proposedContainer!.ref.id).toBe('organization/home-b')
    }
    // not shown: no `for` (a public view never names an organisation it does not show)
    editYaml(dir, 'data/kb/organization.yaml', doc => { doc.entries['home-a'].proposed_container_for = 'home-b' })
    expect((await build('public', dir)).jointFundraising!.for).toBeUndefined()
    expect((await build('members', dir)).jointFundraising!.for).toEqual({ id: 'organization/home-b', name: 'Home B', linked: true })
  })

  it('without memberships, links or a `for`, the model is as before', async () => {
    const m = await build('public')
    expect(m.orgLinks).toEqual([])
    expect(m.jointFundraising!.for).toBeUndefined()
    expect(m.people!.every(p => p.memberOf.length === 0)).toBe(true)
  })

  it('counts the unnamed per project and organisation, and in the RKC only those who belong to it (the same in both public paths)', async () => {
    const dir = network(fresh().dir)
    editYaml(dir, 'data/kb/organization.yaml', doc => { doc.entries['reeds-hearthold-commons'] = org('RKC') })
    editYaml(dir, 'data/kb/project.yaml', doc => { doc.entries.delta.home = 'reeds-hearthold-commons' })
    editYaml(dir, 'data/private/people.yaml', doc => {
      doc.people[2].roles.push({ on: 'organization/home-c', role: 'member' }) // Sam: not in the RKC, a member of Home C
      doc.people.push({ handle: 'h-k1', title: 'Kay', roles: [{ on: 'project/delta', role: 'participant' }], consent_status: 'unasked' }) // unnamed, RKC project
      doc.people.push({ handle: 'h-k2', title: 'Kit', roles: [{ on: 'organization/reeds-hearthold-commons', role: 'member' }], consent_status: 'no' }) // unnamed, RKC member
    })
    const pub = await build('public', dir)
    expect(pub.othersInRkc).toBe(5) // one count of everyone unnamed with something shown: Kay, Kit, Sam, Tove and Yan
    expect(pub.othersOn!['organization/reeds-hearthold-commons']).toBe(1)
    expect(pub.othersOn!['project/delta']).toBe(1)
    // an unnamed contributor to a shown proposal is counted on it (an only-proposal person: the pure test)
    const bid = Object.keys(pub.othersOn!).filter(k => k.startsWith('proposal/'))
    expect(bid).toEqual(['proposal/joint-bid']) // Sam, a contributor there (his other roles are counted on their own entries)
    expect(pub.othersOn!['proposal/joint-bid']).toBe(1)
    expect(pub.othersOn!['organization/home-c']).toBe(1)
    expect(Object.keys(pub.othersOn!)).not.toContain('organization/home-g') // not listed in public, so nothing is counted on it
    expect(JSON.stringify(pub)).not.toMatch(/Kay|Kit|h-k1|h-k2|unnamed-/)
    // the pure path, from the preview model, counts the same, given the same projects: a preview project's `confirmed` is
    // its lead's yes alone, while the server also needs the review and the floor (gamma and theta are consented, not
    // public), and on rim 1 the count is of everyone with something shown (Vic, on gamma)
    const members = await build('members', dir)
    const shown = new Set(pub.projects!.map(p => p.id))
    const viaPreview = confirmedOnly({ ...members, projects: members.projects!.filter(p => shown.has(p.id)) })
    expect(viaPreview.othersInRkc).toBe(pub.othersInRkc)
    expect(confirmedOnly(members).othersInRkc).toBe(pub.othersInRkc! + 1)
    // (the preview lists every organisation, so it may count more of them; the ones the public page lists agree)
    for (const [id, n] of Object.entries(pub.othersOn!)) expect(viaPreview.othersOn![id], id).toBe(n)
  })
})

describe('buildPortalModel: iteration 4e — who is active, calls as records, real ways in, our own funds', () => {
  const ACTIVITY = (active: boolean) => ({ syncs_joined: active ? 7 : 1, last_joined: '2026-11-05', window: '2026-08-06..2026-11-05', active })

  it('a person carries `active` from the people file’s private activity, a yes only: never its count, date or window', async () => {
    const dir = fresh().dir
    editYaml(dir, 'data/private/people.yaml', doc => {
      doc.people[0].activity = ACTIVITY(true) // Quinn: named, active
      doc.people[1].activity = ACTIVITY(false) // Rosa: named, not active
      doc.people[2].activity = ACTIVITY(true) // Sam: unnamed, active
    })
    const members = await build('members', dir)
    const pub = await build('public', dir)
    const by = (m: PortalModel, name: string) => m.people!.find(p => p.name === name)
    expect(by(members, 'Quinn')!.active).toBe(true)
    expect(by(members, 'Rosa')!.active).toBeUndefined()
    expect(by(members, 'Sam')!.active).toBe(true)
    expect(by(pub, 'Quinn')!.active).toBe(true)
    expect(by(pub, 'Sam')).toBeUndefined()
    for (const m of [members, pub]) expect(JSON.stringify(m)).not.toMatch(/syncs_joined|last_joined|2026-08-06\.\.|"window"|"activity"/)
  })

  it('a call carries its sources (its http(s) URLs only); an organisation its own way in only, and its site apart', async () => {
    const dir = fresh().dir
    editYaml(dir, 'data/kb/call.yaml', doc => { doc.entries['open-call'].provenance = { origin: 'repos/test-src/calls.md', sources: ['https://calls.example/record'] } })
    editYaml(dir, 'data/kb/organization.yaml', doc => { delete doc.entries['home-a'].way_in })
    const m = await build('members', dir)
    expect(m.calls!.find(c => c.id === 'call/open-call')!.sources).toEqual(['https://calls.example/record'])
    expect(JSON.stringify(m.calls)).not.toContain('repos/')
    const a = m.organisations!.find(o => o.id === 'organization/home-a')!
    expect(a.wayIn).toBeUndefined() // a site is not a way in (ruling R55)
    expect(a.site).toBe('https://a.example')
    const withWay = (await build('members')).organisations!.find(o => o.id === 'organization/home-a')!
    expect(withWay.wayIn).toEqual({ label: 'Join', href: 'https://a.example/join' })
    expect((await build('members')).organisations!.filter(o => o.wayIn).map(o => o.id)).toEqual(['organization/home-a'])
    // a way in not defined yet (iteration 4f): drawn with no link, in both views when the organisation is shown
    const dir2 = fresh().dir
    editYaml(dir2, 'data/kb/organization.yaml', doc => { doc.entries['home-a'].way_in = { status: 'not-defined' } })
    for (const view of ['members', 'public'] as const) {
      expect((await build(view, dir2)).organisations!.find(o => o.id === 'organization/home-a')!.wayIn, view).toEqual({ label: 'not defined yet' })
    }
    // anything else there is no way in
    editYaml(dir2, 'data/kb/organization.yaml', doc => { doc.entries['home-a'].way_in = { status: 'tbd' } })
    expect((await build('members', dir2)).organisations!.find(o => o.id === 'organization/home-a')!.wayIn).toBeUndefined()
  })

  it('builds the funds: in the preview each, flagged; in public only the reviewed ones whose owner is shown; a real address only; signers a count', async () => {
    const members = await build('members')
    expect(members.funds!.map(f => [f.id, f.confirmed])).toEqual([
      ['fund/a-safe', true], ['fund/a-pool', false], ['fund/b-safe', true], ['fund/alpha-vault', true],
    ])
    const safe = members.funds![0]!
    expect(safe).toEqual({
      id: 'fund/a-safe', title: 'Home A\'s Safe', kind: 'safe-multisig', chain: 'Gnosis', address: '0x00000000000000000000000000000000000000a1',
      url: 'https://safe.example/a', of: { id: 'organization/home-a', name: 'Home A', linked: true }, status: 'active', line: 'Home A\'s multisig.',
      signers: 3, sources: ['https://records.example/a/funds'], confirmed: true,
    })
    const vault = members.funds!.find(f => f.id === 'fund/alpha-vault')!
    expect(vault.of).toEqual({ id: 'project/alpha', name: 'Alpha', linked: true })
    expect(vault.address).toBeUndefined() // "TBD" is never carried
    const pub = await build('public')
    // the draft pool stays out; Home B is not reviewed, so its Safe is not public (it would name it)
    expect(pub.funds!.map(f => f.id)).toEqual(['fund/a-safe', 'fund/alpha-vault'])
    expect(JSON.stringify(pub)).not.toMatch(/a-pool|b-safe|Home B's Safe|Drained in full/)
  })
})

/** The base fixture with a tool: `alpha` is marked `tool: true`, and uses the reviewed tool `gardens`. */
const addGardens = (dir: string) => {
  editYaml(dir, 'data/kb/project.yaml', doc => { doc.entries.alpha.tool = true })
  writeFileSync(join(dir, 'data', 'kb', 'tool.yaml'), `entries:\n  gardens:\n    title: Gardens\n    url: https://gardens.test\n${REVIEWED}`)
  editYaml(dir, 'data/kb/relationship-record.yaml', doc => {
    doc.entries['alpha--uses--gardens'] = { title: 'Alpha — uses — Gardens', subject: 'project/alpha', predicate: 'uses', object: 'tool/gardens', evidence: 'https://src.example/g', direction: 'directed', maturity: 'reviewed', last_reviewed: '2026-11-05', public_use: 'ok-with-caveat', source_lineage: 'repos/test-src/projects.md' }
  })
}

describe('buildPortalModel: a people-free portal, the organisation’s own yes, and tools (RC public, spec 2026-11-12 §6.2–§6.4)', () => {
  const rc = () => (instance = makeRcInstance(vendor.dir)).dir
  const rcBuild = async (view: 'public' | 'members', dir = rc()) => (await buildPortalModel(dir, { view, now: PORTAL_NOW, portal: 'rc' }))!
  const noPeopleIn = (m: PortalModel) => {
    const json = JSON.stringify(m)
    for (const w of RC_PEOPLE_WORDS) expect(json, `${m.view}: a people word`).not.toContain(w)
    expect(json).not.toMatch(/ORG-CONSENT|consent_note/)
    for (const p of m.projects ?? []) for (const k of ['lead', 'participants', 'othersCount', 'linear']) expect(p, `${p.id} ${k}`).not.toHaveProperty(k)
    for (const p of m.proposals ?? []) for (const k of ['proposer', 'contributors', 'othersCount']) expect(p, `${p.id} ${k}`).not.toHaveProperty(k)
    for (const i of m.ideas ?? []) expect(i, i.id).not.toHaveProperty('proposer')
    for (const k of ['people', 'othersOn', 'othersInRkc'] as const) expect(m, `${m.view}: ${k}`).not.toHaveProperty(k)
    expect(m.peopleMode).toBe('none')
  }

  it('public + gate consent + people none: the organisation that said yes, its project, the tools they use, no person', async () => {
    const m = await rcBuild('public')
    expect(m.view).toBe('public')
    expect(m.projects!.map(p => p.id)).toEqual(['project/p1'])
    expect(m.projects![0]!.tool).toBe(true)
    expect(m.projects![0]!.contact).toBe('the p1 forum') // never the lead's own
    expect(m.organisations!.map(o => o.id)).toEqual(['organization/x'])
    expect(m.organisations![0]!.consented).toBe(true)
    // the tool built here, then the shared ones a shown project uses; snap (used only by p2, at y) goes with it
    expect(m.tools!.map(t => [t.id, t.builtHere])).toEqual([['project/p1', true], ['tool/gardens', false]])
    expect(m.tools![1]).toEqual({
      id: 'tool/gardens', slug: 'gardens', name: 'Gardens', line: 'Community pools and conviction voting.', href: 'https://gardens.test',
      maker: 'The Gardens makers', builtHere: false, usedBy: [{ id: 'project/p1', name: 'P One', linked: true }], lastChecked: '2026-11-02', confirmed: true,
    })
    expect(m.tools![0]).toMatchObject({ id: 'project/p1', slug: 'p1', name: 'P One', href: 'https://p1.test', maker: 'Org X', usedBy: [], confirmed: true })
    // nothing names y: not its organisation link, not its project
    expect(m.orgLinks).toEqual([])
    expect(JSON.stringify(m)).not.toMatch(/Org Y|organization\/y|P Two|P Three|Snap/)
    noPeopleIn(m)
    expect(m.facts.map(f => `${f.figure} ${f.label}`)).toEqual(['1 organisation', '1 project', '2 tools'])
    expect(m).toMatchObject({ skin: 'rc', links: [{ name: 'Forum', href: 'https://forum.example' }], limits: { lineWarnChars: 160, staleMonths: 6, passMonths: 3 }, builtAt: PORTAL_NOW })
    expect(Object.keys(m).at(-1)).toBe('portal')
  })

  it('with record-row views an organisation carries its type, its own contact channel and its last check (spec §5.6, §6.2)', async () => {
    const m = await rcBuild('public')
    expect(m.organisations![0]).toMatchObject({ id: 'organization/x', type: 'network', contact: 'https://x.test/forum', lastChecked: '2026-11-01' })
    const n = await rcBuild('members')
    // y has none of the three on record: none is set
    const y = n.organisations!.find(o => o.id === 'organization/y')!
    for (const k of ['type', 'contact', 'lastChecked']) expect(y).not.toHaveProperty(k)
  })

  it('members + people none: p2 and y are there, not confirmed; the independent project is not; no lead anywhere', async () => {
    const m = await rcBuild('members')
    expect(m.view).toBe('members')
    expect(m.projects!.map(p => [p.id, p.confirmed])).toEqual([['project/p1', true], ['project/p2', false]])
    expect(m.organisations!.map(o => [o.id, o.consented])).toEqual([['organization/x', true], ['organization/y', false]])
    expect(m.orgLinks!.map(l => [l.from, l.to, l.confirmed])).toEqual([['organization/x', 'organization/y', false]])
    expect(m.tools!.map(t => [t.id, t.usedBy.map(u => u.id)])).toEqual([['project/p1', []], ['tool/gardens', ['project/p1']], ['tool/snap', ['project/p2']]])
    noPeopleIn(m)
    expect(m.facts.map(f => `${f.figure} ${f.label}`)).toEqual(['2 organisations', '2 projects', '3 tools'])
  })

  it('preview: the members\' entries drawn as public, no person, flagged; asked of a people: named config too', async () => {
    const dir = rc()
    const m = (await buildPortalModel(dir, { view: 'public', preview: true, now: PORTAL_NOW, portal: 'rc' }))!
    expect([m.view, m.preview]).toEqual(['public', true])
    expect(m.projects!.map(p => [p.id, p.confirmed])).toEqual([['project/p1', true], ['project/p2', false]])
    expect(m.organisations!.map(o => [o.id, o.consented])).toEqual([['organization/x', true], ['organization/y', false]])
    noPeopleIn(m)
    writeFileSync(join(dir, 'portals', 'rc.yaml'), 'centre: organization/x\nviews: [board, projects, tooling, organisations]\ngate: { organizations: consent }\n')
    const n = (await buildPortalModel(dir, { view: 'public', preview: true, now: PORTAL_NOW, portal: 'rc' }))!
    expect(n.peopleMode).toBe('none')
    for (const k of ['people', 'othersOn', 'othersInRkc'] as const) expect(n).not.toHaveProperty(k)
    expect(JSON.stringify(n)).not.toMatch(/Ana|Brin/)
    expect(await buildPortalModel(dir, { view: 'public', now: PORTAL_NOW, portal: 'rc' })).not.toHaveProperty('preview')
  })
  it('people none: an unconfirmed project says what it waits on (awaiting: lead, organisation or both); a confirmed one, nothing (I2)', async () => {
    const at = async (edit?: (doc: any) => void) => {
      const dir = rc()
      if (edit) editYaml(dir, 'data/kb/project.yaml', edit)
      const m = await rcBuild('members', dir)
      instance?.cleanup(); instance = null
      return Object.fromEntries(m.projects!.map(p => [p.id, [p.confirmed, p.awaiting ?? null]]))
    }
    // p2's lead said yes, its home y did not
    expect(await at()).toEqual({ 'project/p1': [true, null], 'project/p2': [false, 'organisation'] })
    // p1's lead has not said yes, its home x has
    expect((await at(doc => { doc.entries.p1.lead_consent = 'unasked' }))['project/p1']).toEqual([false, 'lead'])
    // neither p2's lead nor its home
    expect((await at(doc => { doc.entries.p2.lead_consent = 'unasked' }))['project/p2']).toEqual([false, 'both'])
    // the built-here tool carries its project's reason
    const dir = rc()
    editYaml(dir, 'data/kb/project.yaml', doc => { doc.entries.p1.lead_consent = 'unasked' })
    expect((await rcBuild('members', dir)).tools!.find(t => t.id === 'project/p1')).toMatchObject({ confirmed: false, awaiting: 'lead' })
  })

  it('builtOn is the build machine\'s local day of the build, beside builtAt (M7)', async () => {
    const tz = process.env.TZ
    process.env.TZ = 'America/Sao_Paulo'
    try {
      const m = (await buildPortalModel(rc(), { view: 'public', now: '2026-11-21T01:30:00Z', portal: 'rc' }))!
      expect([m.builtAt, m.builtOn]).toEqual(['2026-11-21T01:30:00Z', '2026-11-20'])
    } finally { if (tz === undefined) delete process.env.TZ; else process.env.TZ = tz }
  })

  it('people named: no project carries awaiting (RKC unchanged)', async () => {
    for (const view of ['public', 'members'] as const) {
      const m = (await buildPortalModel(fresh().dir, { view, now: PORTAL_NOW }))!
      expect(JSON.stringify(m), view).not.toContain('"awaiting"')
    }
  })

  it('the gate without people none: the organisation’s yes still narrows, and a person with a yes is still named', async () => {
    const dir = rc()
    writeFileSync(join(dir, 'portals', 'rc.yaml'), 'centre: organization/x\nviews: [board, projects, tooling, organisations]\ngate: { organizations: consent }\n')
    const m = await rcBuild('public', dir)
    expect(m.projects!.map(p => p.id)).toEqual(['project/p1', 'project/p3'])
    expect(m.organisations!.map(o => o.id)).toEqual(['organization/x'])
    expect(m.projects![1]!.lead).toMatchObject({ name: 'Ana Example' })
    expect(m.tools!.map(t => [t.id, t.usedBy.map(u => u.id)])).toEqual([['project/p1', []], ['tool/gardens', ['project/p1', 'project/p3']]])
    expect(m).not.toHaveProperty('peopleMode')
    expect(m.facts).toEqual([]) // no rc skin: no facts of its own
  })

  it('under the gate an organisation needs its review date too, and a consent note with its yes', async () => {
    const dir = rc()
    editYaml(dir, 'data/kb/organization.yaml', doc => { delete doc.entries.x.last_reviewed })
    const m = await rcBuild('public', dir)
    expect([m.organisations, m.projects, m.tools]).toEqual([[], [], []])
    const dir2 = rc()
    editYaml(dir2, 'data/kb/organization.yaml', doc => { delete doc.entries.x.consent_note })
    expect((await rcBuild('public', dir2)).organisations).toEqual([])
    expect((await rcBuild('members', dir2)).organisations!.map(o => [o.id, o.consented])).toEqual([['organization/x', false], ['organization/y', false]])
  })

  it('with no people, every organisation is listed, one with no projects too (R14); with people named, only those referred to', async () => {
    const dir = rc()
    editYaml(dir, 'data/kb/organization.yaml', doc => {
      doc.entries.z = { title: 'Org Z', type: 'organization', line: 'Org Z, with no projects.', org_consent: 'yes', consent_note: '2026-11-10 by email', maturity: 'reviewed', last_reviewed: '2026-11-10', public_use: 'ok-with-caveat', source_lineage: 'repos/test-src/rc.md' }
    })
    expect((await rcBuild('public', dir)).organisations!.map(o => o.id)).toEqual(['organization/x', 'organization/z'])
    expect((await rcBuild('members', dir)).organisations!.map(o => o.id)).toEqual(['organization/x', 'organization/y', 'organization/z'])
    // the same canon with people named: the gate still narrows, and z, which nothing refers to, is not listed
    writeFileSync(join(dir, 'portals', 'rc.yaml'), 'centre: organization/x\nviews: [board, projects, tooling, organisations]\ngate: { organizations: consent }\n')
    expect((await rcBuild('public', dir)).organisations!.map(o => o.id)).toEqual(['organization/x'])
  })

  it('tools are in the portal’s scope (R13): include.kinds keeps them with the organisations and projects; exclude.ids drops one', async () => {
    const dir = fresh().dir
    addGardens(dir)
    mkdirSync(join(dir, 'portals'), { recursive: true })
    const views = 'views: [board, projects, tooling, organisations]\n'
    writeFileSync(join(dir, 'portals', 'all.yaml'), `centre: organization/home-a\n${views}`)
    writeFileSync(join(dir, 'portals', 'kinds.yaml'), `centre: organization/home-a\n${views}include: { kinds: [organization, project, tool] }\n`)
    writeFileSync(join(dir, 'portals', 'notool.yaml'), `centre: organization/home-a\n${views}exclude: { ids: [tool/gardens] }\n`)
    const at = async (view: 'public' | 'members', portal: string) => (await buildPortalModel(dir, { view, now: PORTAL_NOW, portal }))!
    for (const view of ['public', 'members'] as const) {
      const all = await at(view, 'all')
      const kinds = await at(view, 'kinds')
      expect(all.tools!.map(t => t.id).slice(0, 3), view).toEqual(['project/alpha', 'tool/gardens', 'project/beta'])
      expect(kinds.tools, view).toEqual(all.tools)
      expect(kinds.organisations, view).toEqual(all.organisations)
      expect(kinds.projects!.map(p => [p.id, p.connections]), view).toEqual(all.projects!.map(p => [p.id, p.connections]))
      expect(kinds.orgLinks, view).toEqual(all.orgLinks)
      for (const k of ['calls', 'ideas', 'proposals', 'funds', 'funding', 'documents'] as const) {
        expect((all[k] ?? []).length, `${view}: the fixture has ${k}`).toBeGreaterThan(0)
        expect(kinds[k], `${view}: ${k}`).toEqual([])
      }
      const without = await at(view, 'notool')
      expect(without.tools!.map(t => t.id), view).toEqual(all.tools!.map(t => t.id).filter(id => id !== 'tool/gardens'))
      expect(JSON.stringify(without), view).not.toContain('Gardens')
    }
  })

  it('a config without the new keys builds the same model as before: no tools, no flags, no consent, built the same twice', async () => {
    const dir = fresh().dir
    // a tool flag and a tool entry in the canon change nothing until a config asks for tooling
    addGardens(dir)
    editYaml(dir, 'data/kb/organization.yaml', doc => { doc.entries['home-a'].org_consent = 'yes' })
    mkdirSync(join(dir, 'portals'), { recursive: true })
    writeFileSync(join(dir, 'portals', 'plain.yaml'), 'centre: organization/home-a\n')
    for (const view of ['public', 'members'] as const) {
      const once = await buildPortalModel(dir, { view, now: PORTAL_NOW, portal: 'plain' })
      const twice = await buildPortalModel(dir, { view, now: PORTAL_NOW, portal: 'plain' })
      expect(JSON.stringify(twice), view).toBe(JSON.stringify(once))
      for (const k of ['tools', 'skin', 'links', 'limits', 'builtAt', 'builtOn', 'peopleMode', 'preview']) expect(once, `${view}: ${k}`).not.toHaveProperty(k)
      expect(JSON.stringify(once), view).not.toMatch(/"(tool|consented)":/)
      for (const o of once!.organisations ?? []) for (const k of ['type', 'contact', 'lastChecked']) expect(o, `${view}: ${o.id} ${k}`).not.toHaveProperty(k)
      expect(once!.people, view).toBeDefined()
    }
  })
})

describe('portalWarnings (R2)', () => {
  const long = (n: number) => 'x'.repeat(n)
  const model = (over: Partial<PortalModel>): PortalModel => ({ projects: [], organisations: [], tools: [], ...over }) as unknown as PortalModel
  const limits = { lineWarnChars: 160 }

  it('names a project, an organisation and a tool line over the limit: <kind>/<slug>: line is N characters (over 160)', () => {
    const m = model({
      projects: [{ id: 'project/alpha', slug: 'alpha', line: long(170) }, { id: 'project/ok', slug: 'ok', line: long(160) }] as any,
      organisations: [{ id: 'organization/home-a', line: long(161) }] as any,
      tools: [{ id: 'tool/gardens', slug: 'gardens', line: long(200) }] as any,
    })
    expect(portalWarnings(m, limits)).toEqual([
      'project/alpha: line is 170 characters (over 160)',
      'organization/home-a: line is 161 characters (over 160)',
      'tool/gardens: line is 200 characters (over 160)',
    ])
  })

  it('counts characters, not bytes, and uses the limit it is given', () => {
    const m = model({ projects: [{ id: 'project/a', slug: 'a', line: 'é'.repeat(100) }] as any })
    expect(portalWarnings(m, limits)).toEqual([])
    expect(portalWarnings(m, { lineWarnChars: 99 })).toEqual(['project/a: line is 100 characters (over 99)'])
  })

  it('a built tool that is a project is named once; a model with no sections gives none', () => {
    const m = model({ projects: [{ id: 'project/p1', slug: 'p1', line: long(170) }] as any, tools: [{ id: 'project/p1', slug: 'p1', line: long(170) }] as any })
    expect(portalWarnings(m, limits)).toEqual(['project/p1: line is 170 characters (over 160)'])
    expect(portalWarnings(model({ projects: undefined, organisations: undefined, tools: undefined }), limits)).toEqual([])
  })

  it('is separate from the model: buildPortalModel returns no warnings and the published JSON has none', async () => {
    const m = await build('public')
    expect('warnings' in m).toBe(false)
    expect(JSON.stringify(m)).not.toContain('characters (over')
  })
})
