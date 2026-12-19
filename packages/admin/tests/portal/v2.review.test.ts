import { createHash } from 'node:crypto'
import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { buildPortalSite } from '../../server/portal/site.ts'
import { admit } from '@org-os/portals/membrane'
import { dryRunWall } from '../../server/portal/v2/publishWall.ts'
import { drawsReadGroups, parseWallConfig } from '@org-os/portals/shape'
import { openIndex } from '@org-os/portals/sources/index'
import { stageGithubPages } from '../../server/portal/v2/targets/githubPages.ts'
import { buildWall } from '../../server/portal/v2/wall.ts'
import { mkdtempSync } from './made.ts'
import { writeStates } from './states.ts'

/** The independent read of 28 Nov 2026 (f7b63abf..300c9d93), each finding as a test. Every name and place is invented. */
const M = 'PRIVATE-MARKER', A = 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa', B = 'did:plc:bbbbbbbbbbbbbbbbbbbbbbbb'
const HEAD = 'portal: 2\nstarter: network\ntheme: plain\ncopy: { title: T, headline: H. }\n', OWN = `${HEAD}about: "${A}"\n`
const LINK = `https://certified.app/${A}`, ASK = 'leave_off: "https://example.org/leave"\n'
const offline = (() => { throw new Error('no fetch') }) as unknown as typeof fetch
const note = (o: object) => ({ title: 'A note', domain: 'soil', createdAt: '2026-11-20T00:00:00Z', public_use: 'reviewed-for-explanation', ...o })
const rec = (collection: string, record: object) => admit('on the account', { member: { name: 'handle.example', did: A }, collection, uri: 'at://x', record })
const KB = 'xyz.example.kb.encyclopediaEntry'
function snap(o: { groups?: any[]; updates?: any[]; records?: Record<string, any[]>; accounts?: any[]; library?: any } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'portal-review-')), files: Record<string, string> = {}
  const put = (r: string, b: object) => { const t = JSON.stringify(b); mkdirSync(join(dir, r, '..'), { recursive: true }); writeFileSync(join(dir, r), t); files[r] = createHash('sha256').update(t).digest('hex') }
  put('certified/groups.json', { groups: o.groups ?? [{ did: A, name: 'Seed Library', place: { name: 'Exampletown, Kenya' }, short: { link: LINK } }, { did: B, name: 'River Group', short: { link: `https://certified.app/${B}` } }] })
  put('certified/updates.json', { updates: o.updates ?? [A, B].map(did => ({ did, short: { date: '2026-11-27T00:00:00Z', group: 'x', link: `https://certified.app/${did}/1` } })) })
  for (const [c, rs] of Object.entries(o.records ?? {})) put(`records/${createHash('sha1').update(c).digest('hex')}.json`, { collection: c, records: rs })
  if (o.library) put('libraries/seeds.json', o.library)
  writeFileSync(join(dir, 'snapshot.json'), JSON.stringify({ readAt: new Date().toISOString(), accounts: o.accounts ?? [], files }))
  return dir
}

describe('A2, A4, B7: what a record may be', () => {
  it('a collection that is not on the list gives nothing', () => {
    for (const c of ['org.hypercerts.claim.activity', 'app.bsky.actor.profile', 'app.bsky.feed.post', 'org.hypercerts.collection', 'xyz.example.kb.person', 'xyz.example.kb.contributionRecord', 'xyz.example.note', 'org.orgosnetwork.other', 'index#member', 'constructor', '__proto__']) expect(rec(c, note({ title: M, summary: M, displayName: M, name: M })), c).toBeNull()
  })
  it('a note gives its title and no summary, and only with a public_use in the gate\'s four words', () => {
    expect(rec(KB, note({ summary: M, caveat: M }))).toEqual({ title: 'encyclopedia entry', text: 'A note', meta: 'handle.example · unreviewed', date: '2026-11-20' })
    for (const u of [undefined, null, '', 'ok', 'internal', 7, ['ok-with-caveat']]) expect(rec(KB, note({ public_use: u })), String(u)).toBeNull()
  })
  it('the other spelling of the key is read as strictly, and when the two disagree the note is dropped', () => {
    expect(rec(KB, note({ public_use: undefined, publicUse: 'internal' }))).toBeNull()
    expect(rec(KB, note({ publicUse: 'internal' }))).toBeNull()
    expect(rec(KB, note({ publicUse: 'source-linked-unreviewed' }))).toBeNull()
    expect(rec(KB, note({ public_use: undefined, publicUse: 'source-linked-unreviewed' }))!.meta).toBe('handle.example · unreviewed')
  })
  it('a held, deprecated or archived note gives nothing', () => { for (const m of ['held', 'deprecated', 'archived']) expect(rec(KB, note({ maturity: m })), m).toBeNull() })
  it('a Certified profile gives a name and a site, never the group\'s description', () => {
    const p = rec('app.certified.actor.organization', { displayName: 'Org', description: M, shortDescription: M, longDescription: { value: M }, urls: [{ url: 'https://org.example' }] })
    expect(p).toEqual({ title: 'Org', href: 'https://org.example', meta: 'its Certified profile' })
  })
  it('a need gives its title and not its text', () => { expect(JSON.stringify(rec('org.orgosnetwork.need', { status: 'open', title: 'Seeds', text: M }))).not.toContain(M) })
  it('a snapshot cannot pass a record off as the adapter\'s own', () => {
    const r = openIndex(snap({ accounts: [{ name: 'G', did: A }], records: { 'index#topic': [{ uri: 'at://1', did: A, value: { title: M, text: M, domain: M, createdAt: '2026-11-20T00:00:00Z', public_use: 'ok-with-caveat' } }] } }))
    for (const k of ['members', 'map', 'asks', 'knows', 'notes', 'libraries', 'latest', 'needs', 'networks'] as const) expect(JSON.stringify(r(k, { limit: 50 })), k).not.toContain(M)
  })
})

describe('A3: the account source', () => {
  const net = (profile: object[] = [{ value: { name: 'Seed Library' } }], cert: object[] = []) => (async (u: string) => {
    const j = (b: object) => new Response(JSON.stringify(b), { status: 200 })
    if (u.startsWith('https://plc.directory/')) return j({ id: A, alsoKnownAs: [`at://${M}.example`], service: [{ id: '#atproto_pds', type: 'AtprotoPersonalDataServer', serviceEndpoint: 'https://pds.example' }] })
    if (u.includes('collection=org.orgosnetwork.profile')) return j({ records: profile.map(r => ({ uri: `at://${A}/org.orgosnetwork.profile/self`, ...r })) })
    if (u.includes('collection=app.certified.actor.organization')) return j({ records: cert.map(r => ({ uri: `at://${A}/app.certified.actor.organization/self`, ...r })) })
    // the ordinary profile, read for the page's own account where it has no organisation's (0.4.3, Q21): none here, so
    // its server answers the ask for the record at self with 400, as a PDS does (seat 043b)
    if (u.includes('com.atproto.repo.getRecord')) return new Response(JSON.stringify({ error: 'RecordNotFound' }), { status: 400 })
    if (u.includes('collection=app.bsky.actor.profile')) return j({ records: [] })
    return j({ records: [{ uri: `at://${A}/org.orgosnetwork.need/1`, value: { status: 'open', title: 'Seeds', createdAt: '2026-11-20T00:00:00Z' } }] })
  }) as unknown as typeof fetch
  const board = (did: string, c = 'org.orgosnetwork.need') => `boards:\n  - kind: needs\n    source: { account: { did: "${did}", collection: ${c} } }\n`
  const build = (f: typeof fetch) => buildWall('/nowhere', parseWallConfig(OWN + board(A), 'x'), { fetch: f, lookup: async () => ['93.184.216.34'] })
  it('reads only the portal\'s own account', () => {
    expect(() => parseWallConfig(OWN + board(B), 'x')).toThrow('own account')
    expect(() => parseWallConfig(HEAD + board(A), 'x')).toThrow('own account')
    expect(() => parseWallConfig(`${HEAD}about: organization/x\n${board(A)}`, 'x')).toThrow('own account')
  })
  it('reads only the collections on the list', () => {
    for (const c of ['app.bsky.actor.profile', 'app.bsky.feed.post', 'org.hypercerts.claim.activity', 'xyz.example.kb.person']) expect(() => parseWallConfig(OWN + board(A, c), 'x'), c).toThrow('collection')
    expect(() => parseWallConfig(OWN + board(A), 'x')).not.toThrow()
  })
  it('names the organisation by its profile, never by its handle', async () => {
    const m = await build(net())
    expect(m.boards[0]!.items[0]!.meta).toBe('Seed Library')
    expect(JSON.stringify(m)).not.toContain(M)
  })
  it('an account with no organisation record is refused, its handle not repeated', async () => {
    const said = await build(net([])).then(() => 'built', e => String(e.message))
    // 0.4.3 (Q21): the page's own account with neither profile is refused in a sentence saying what to do, its handle never said
    expect(said).toContain('has no organisation\'s profile, and its ordinary profile has no display name')
    expect(said.includes(M)).toBe(false)
    await expect(build(net([{ value: {} }]))).rejects.toThrow('has no organisation\'s profile, and its ordinary profile has no display name')
    expect((await build(net([], [{ value: { displayName: 'By Certified' } }]))).boards[0]!.items[0]!.meta).toBe('By Certified')
  })
})

describe('B1: the leave-off list', () => {
  // 0.4.2 (one membership rule): the network a link names is an account on the roster, and the links are records the index reads, so it has a state for each
  const full = () => writeStates(snap({ accounts: [{ name: 'Seed Library', did: A }, { name: `${M} River`, did: B }, { name: 'Dogwood Network', did: 'did:plc:dddddddddddddddddddddddd' }], library: { home: 'https://www.left.example/lib', notes: [{ publicUse: 'reviewed-for-explanation', short: { link: 'https://left.example/1', group: M, date: '2026-11-20', title: M }, asPublished: { title: M } }, { publicUse: 'reviewed-for-explanation', short: { link: 'https://elsewhere.example/2', group: M, date: '2026-11-21', title: M }, asPublished: { title: M } }] },
    groups: [{ did: A, name: 'Seed Library', short: { link: LINK } }, { did: B, name: `${M} River`, short: { link: `https://certified.app/${B}` } }, { did: 'did:plc:cccccccccccccccccccccccc', name: `${M} by site`, site: 'https://left.example/about', short: { link: 'https://certified.app/c' } }],
    records: { [KB]: [{ uri: 'at://b/1', did: B, value: note({ title: M }) }], 'org.orgosnetwork.link': [{ uri: `at://${A}/org.orgosnetwork.link/1`, did: A, value: { subject: B, relation: 'peerOf', network: M, createdAt: '2026-11-20T00:00:00Z' } }, { uri: `at://${A}/org.orgosnetwork.link/2`, did: A, value: { subject: B, relation: 'memberOf', network: M, createdAt: '2026-11-20T00:00:00Z' } }, { uri: `at://${A}/org.orgosnetwork.link/3`, did: A, value: { subject: 'did:plc:dddddddddddddddddddddddd', relation: 'memberOf', network: 'A network not on the list', createdAt: '2026-11-20T00:00:00Z' } }] } }))
  const read = () => openIndex(full(), { leaveOff: { dids: [B], sites: ['https://left.example/lib', 'https://left.example/about'] } })
  it('holds everywhere a snapshot is read', () => {
    const r = read()
    for (const k of ['members', 'map', 'asks', 'knows', 'notes', 'libraries', 'latest', 'networks'] as const) expect(JSON.stringify(r(k, { limit: 50 })), k).not.toContain(M)
    for (const s of ['groups', 'updates'] as const) expect(JSON.stringify(r.certified!(s, 50)), s).not.toContain(M)
    expect(r.library!('seeds', 50)).toEqual([])
    expect(r('networks', { limit: 50, member: A }).map(i => i.title)).toEqual(['A network not on the list'])
    expect(r.certified!('groups', 50).map(g => g.title)).toEqual(['Seed Library'])
  })
  it('a note that sits at a site on it is left out of another group\'s library too', () => {
    const n = (link: string, title: string) => ({ publicUse: 'reviewed-for-explanation', short: { link, group: 'L', date: '2026-11-20', title }, asPublished: { title: M } })
    const r = openIndex(snap({ library: { home: 'https://kept.example', notes: [n('https://left.example/x/api/claim-evidence/1.json', M), n('https://kept.example/1', 'Kept')] } }), { leaveOff: { dids: [], sites: ['https://left.example/x'] } })
    expect(r.library!('seeds', 50).map(i => i.title)).toEqual(['Kept'])
    // where it can't be told whether that site is meant, nothing is built (docs/LEAVE-OFF.md of the network)
    expect(() => openIndex(snap({ library: { home: 'https://kept.example', notes: [n('https://sub.left.example/1', M)] } }), { leaveOff: { dids: [], sites: ['https://left.example'] } })).toThrow('entry 1')
  })
  it('a list that is not one is refused, and not repeated', () => {
    for (const bad of [{}, { dids: M, sites: [] }, { dids: [M], sites: [] }, { dids: [], sites: [7] }, [], null]) { let said = ''; try { openIndex(full(), { leaveOff: bad as any }) } catch (e) { said = (e as Error).message } expect(said, JSON.stringify(bad)).toContain('leave-off'); expect(said.includes(M)).toBe(false) }
  })
  it('an update needs a group that is held, by a real DID, and is drawn under that group\'s own name', () => {
    expect(openIndex(snap({ groups: [{ name: 'No did', short: { link: LINK } }, { did: 7, name: 'x', short: { link: LINK } }], updates: [{ short: { date: '2026-11-27', group: M, link: LINK } }, { did: 7, short: { date: '2026-11-27', group: M, link: LINK } }] })).certified!('updates', 9)).toEqual([])
    expect(openIndex(snap({ updates: [{ did: A, short: { date: '2026-11-27', group: `${M} someone`, link: LINK } }] })).certified!('updates', 9).map(u => u.title)).toEqual(['Seed Library'])
  })
})

describe('B2, B5: what may be published', () => {
  const b = (kind: string, src: string) => `boards:\n  - kind: ${kind}\n    source: { ${src} }\n`
  const PLAIN = b('links', 'list: [{ title: One, href: "https://example.org/1" }]'), GROUPS = b('record', 'certified: { show: updates }')
  function site(t: string, index = openIndex(snap(), { leaveOff: { dids: [], sites: [] } } as any)) {
    const repo = mkdtempSync(join(tmpdir(), 'portal-rv-')), appDist = mkdtempSync(join(tmpdir(), 'portal-rvd-'))
    // 0.4.0 (p7D, 16 Dec 2026): a build that leaves the Hub needs a people file; an empty one is a list
    writeFileSync(join(repo, 'kms.yaml'), 'portal: { people: people.yaml }\n'); writeFileSync(join(repo, 'people.yaml'), 'people: []\n')
    mkdirSync(join(repo, 'portals')); writeFileSync(join(repo, 'portals', 'net.yaml'), t); writeFileSync(join(appDist, 'index.html'), '<!doctype html><html lang="en"><head><title>x</title></head><body><div id="root"></div></body></html>')
    return { repo, name: 'net', appDist, out: join(mkdtempSync(join(tmpdir(), 'portal-rvo-')), 'o'), fetch: offline, index }
  }
  it('groups the page read are drawn by index, library and certified alike', () => {
    for (const t of [GROUPS, b('members', 'index: {}'), b('knows', 'index: {}'), b('collections', 'library: { name: seeds }')]) expect(drawsReadGroups(parseWallConfig(HEAD + t, 'x')), t).toBe(true)
    expect(drawsReadGroups(parseWallConfig(HEAD + PLAIN, 'x'))).toBe(false)
  })
  it('each of them is refused without a way to be left off', async () => {
    for (const t of [GROUPS, b('members', 'index: {}'), b('collections', 'library: { name: seeds }')]) await expect(dryRunWall(site(HEAD + t)), t).rejects.toThrow('leave_off')
  })
  it('and without a leave-off list given to the build', async () => {
    await expect(dryRunWall(site(HEAD + ASK + GROUPS, openIndex(snap())))).rejects.toThrow('leave-off list')
    expect((await dryRunWall(site(HEAD + ASK + GROUPS))).files.map(f => f.path)).toContain('index.html')
    expect((await dryRunWall(site(HEAD + PLAIN, openIndex(snap())))).files.map(f => f.path)).toContain('index.html')
  })
  it('what was built is checked, not only the file: an older site without the line is refused', async () => {
    const old = site(HEAD + GROUPS); await buildPortalSite({ ...old, audience: 'public' })
    const stage = (s: string) => stageGithubPages({ wall: parseWallConfig(HEAD + ASK + GROUPS, 'net'), site: s, out: join(mkdtempSync(join(tmpdir(), 'portal-rvs-')), 'o') })
    expect(() => stage(join(old.out, 'site'))).toThrow('leave_off')
    const ok = site(HEAD + ASK + GROUPS); await buildPortalSite({ ...ok, audience: 'public' })
    expect(() => stage(join(ok.out, 'site'))).not.toThrow()
    const cut = mkdtempSync(join(tmpdir(), 'portal-rvc-')); cpSync(join(ok.out, 'site'), cut, { recursive: true })
    writeFileSync(join(cut, 'portal.html'), readFileSync(join(cut, 'portal.html'), 'utf8').replaceAll('https://example.org/leave', 'https://example.org/other'))
    expect(() => stage(cut)).toThrow('leave_off')
    expect(() => stageGithubPages({ wall: parseWallConfig(HEAD + ASK + GROUPS, 'other'), site: join(ok.out, 'site'), out: join(mkdtempSync(join(tmpdir(), 'portal-rvn-')), 'o') })).toThrow('another portal')
  })
})

describe('B3, B4, B6: the rest', () => {
  const leave = (u: string) => parseWallConfig(`${HEAD}leave_off: "${u}"\nboards:\n  - kind: links\n    source: { list: [{ title: One }] }\n`, 'x').leaveOff
  it('the contact is a page: no message app, no address, no number, nothing to fill in by its link', () => {
    for (const u of ['https://wa.me/15550001111', 'https://api.whatsapp.com/send', 'https://t.me/someone', 'https://signal.me/x', 'https://m.me/x', 'https://example.org/ask?to=x', 'https://example.org/a#x', 'https://u:p@example.org/a', 'https://example.org/someone@example.org', 'https://example.org/someone%40example.org', 'https://example.org/15550001111', 'https://example.org/+1-555-000-1111', 'https://example.org:8443/a', 'https://localhost/a', 'https://10.0.0.1/a', 'https://exa mple.org']) expect(() => leave(u), u).toThrow('leave_off')
    for (const u of ['https://example.org/leave', 'https://forms.example.org/d/e/1FAIpQLSx-Ab2/viewform']) expect(leave(u)).toBe(u)
  })
  it('a group whose place gives no country has no pin', () => {
    const at = (place: object) => (admit('read from Certified', { of: 'group', record: { did: A, name: 'G', place, short: { link: LINK } } }) as any)
    for (const name of ['Example Street', '', undefined, 'Exampletown, Nowhere']) expect(at({ name, lat: 10.1, lon: 20.2 }).at, String(name)).toBeUndefined()
    expect(at({ name: 'Exampletown, Kenya', lat: 10.123, lon: 20.456 }).at).toBeUndefined() // finer than about 10 km: no point (the operator, 29 Nov 2026)
    expect(at({ name: 'Exampletown, Kenya', lat: 10.1, lon: 20.5 }).at).toEqual([10.1, 20.5])
  })
  it('an item that is not one is refused without repeating it', () => {
    for (const bad of [M, [M], [{ title: M }], 7]) { let said = ''; try { admit('published as plain files', bad) } catch (e) { said = (e as Error).message } expect(said, JSON.stringify(bad)).toContain('is not an item'); expect(said.includes(M)).toBe(false) }
  })
})
