import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parseWallConfig } from '@org-os/portals/shape'
import { buildParts, buildWall, type NameCheck, type WallDeps } from '@org-os/portals/wall'
import { drawBoard, drawWall } from '@org-os/portals/page/draw'
import type { AccountReader } from '@org-os/portals/sources/account'
import { WORDS } from '../../src/words.ts'
import { mkdtempSync } from './made.ts'

/** A public page from an account's ordinary profile (0.4.3, Q21; ruled by p7D on 19 Dec 2026, 'THE TWO POINTS RULED'): with no
 *  organisation's profile, the page's own account is named by the display name of its ordinary profile (app.bsky.actor.profile),
 *  read after the two organisation kinds; the organisation's wins whole where both are there. No handle and no description are
 *  read. A display name empty, or of nothing but characters nobody sees, is no name: refused as before, in a sentence saying
 *  what to do. The name passes the names list and the amount rule as every drawn word does. The page and the build say once
 *  that it is named from the ordinary profile. Another account than the page's own stays refused without an organisation's
 *  profile. Every account, host, note and name here is invented; nothing is fetched. */
const DID = `did:plc:${'ordinaryprofile'.padEnd(24, 'a')}`, OTHER = `did:plc:${'anotheraccount'.padEnd(24, 'a')}`, PDS = 'https://pds.example.org'
const KB = 'org.example.seeds.kb'
const note = (id: string) => ({ id, title: `Note ${id}`, public_use: 'reviewed-for-explanation', maturity: 'reviewed', last_reviewed: '2026-11-20', domain: 'soil' })
type Held = Record<string, Record<string, unknown>[]>
const ORG = { 'app.certified.actor.organization': [{ displayName: 'Example Seed Library' }] }
const ordinary = (displayName?: unknown) => ({ 'app.bsky.actor.profile': [{ ...(displayName === undefined ? {} : { displayName }), description: 'A description nobody draws.' }] })
function account(profiles: Held, o: { selfFails?: number; selfAnswer?: { json: unknown } | { text: string } } = {}) {
  const all: Held = { ...profiles, [`${KB}.resource`]: [note('a'), note('b')] }, asked: string[] = []
  const reader: AccountReader = {
    async resolveDid(did) { asked.push(`resolve ${did}`); return did === DID || did === OTHER ? { pds: PDS } : { problem: 'Not read: no such account.' } },
    async json(url) {
      asked.push(url)
      const u = new URL(url), q = u.searchParams, repo = q.get('repo')!
      if (u.pathname.endsWith('describeRepo')) return { json: { did: repo, collections: Object.keys(all) } }
      // one record by its key, as a PDS answers it: the record, or 400 where there is none (p7D: ask for self directly)
      if (u.pathname.endsWith('getRecord')) {
        if (o.selfFails) return { problem: `Not read: pds.example.org answered ${o.selfFails}.`, status: o.selfFails }
        if (o.selfAnswer) return o.selfAnswer
        const c = q.get('collection')!, k = q.get('rkey')!, hit = (all[c] ?? []).find(v => (typeof v.$rkey === 'string' ? v.$rkey : 'self') === k)
        if (!hit) return { problem: 'Not read: pds.example.org answered 400.', status: 400 }
        const { $rkey: _k, ...v } = hit; return { json: { uri: `at://${repo}/${c}/${k}`, value: v } }
      }
      const c = q.get('collection')!, from = Number(q.get('cursor') ?? 0), n = Number(q.get('limit')), rows = all[c] ?? []
      // a profile's record is at rkey self unless the stand-in says another ($rkey), as a stray second record would be
      const key = (value: Record<string, unknown>, i: number) => typeof value.$rkey === 'string' ? value.$rkey : c.endsWith('.profile') || c.endsWith('.organization') ? 'self' : String(i)
      return { json: { records: rows.slice(from, from + n).map((value, i) => { const { $rkey: _k, ...v } = value; return { uri: `at://${repo}/${c}/${key(value, from + i)}`, value: v } }), ...(from + n < rows.length ? { cursor: String(from + n) } : {}) } }
    },
    pageLimit: 100, listMaxBytes: 1024 * 1024,
  }
  return { reader, asked }
}
const noAda: NameCheck = t => !/quillfeather/i.test(t ?? '')
const offline = (() => { throw new Error('fetched') }) as unknown as typeof fetch
const repo = () => mkdtempSync(join(tmpdir(), 'portals-ordinary-'))
const page = (did = DID, about = DID) => parseWallConfig(`portal: 2\nstarter: group\nabout: "${about}"\ntheme: linen\ncopy: { title: From the file, headline: H. }\nboards:\n  - kind: notes\n    heading: Its notes\n    source: { account: { did: "${did}", limit: 10 } }\n`, 'x')
const build = async (profiles: Held, o: Partial<WallDeps> & { config?: ReturnType<typeof page>; selfFails?: number; selfAnswer?: { json: unknown } | { text: string } } = {}) => {
  const { config, selfFails, selfAnswer, ...rest } = o
  const said: string[] = [], { reader, asked } = account(profiles, { ...(selfFails ? { selfFails } : {}), ...(selfAnswer ? { selfAnswer } : {}) })
  const model = await buildWall(repo(), config ?? page(), { fetch: offline, reader, names: () => noAda, say: s => { said.push(s) }, ...rest })
  return { model, said, asked, html: drawWall(model), meta: model.boards.flatMap(b => b.items.map(i => i.meta)) }
}
const LINE = WORDS.en.namedOrdinary

describe('a public page from an account\'s ordinary profile (0.4.3, Q21)', () => {
  it('with only the ordinary profile, a public page is built and its account is named by the display name', async () => {
    const r = await build(ordinary('Tidepool Gardens'))
    expect(r.meta.length).toBeGreaterThan(0)
    expect(r.meta.every(m => m === 'Tidepool Gardens')).toBe(true)
  })
  it('the build says once, and the page says once, that it is named from the ordinary profile', async () => {
    const r = await build(ordinary('Tidepool Gardens'))
    expect(r.said.filter(s => s === LINE)).toHaveLength(1)
    expect(r.html.split(LINE.replace(/'/g, '&#x27;')).length - 1).toBe(1)
    expect(r.model.namedFrom).toBe('ordinary')
  })
  it('no handle and no description are read: the description is in no drawn byte, and nothing is asked of a handle', async () => {
    const r = await build(ordinary('Tidepool Gardens'))
    expect(r.html).not.toContain('A description nobody draws.')
    expect(JSON.stringify(r.model)).not.toContain('A description nobody draws.')
    expect(r.asked.some(u => /resolveHandle|getProfile/.test(u))).toBe(false)
  })
  it('where both are there the organisation\'s wins whole: its name, no line, and the page byte for byte as without the ordinary one', async () => {
    const both = await build({ ...ORG, ...ordinary('Tidepool Gardens') }), org = await build(ORG)
    expect(both.meta.every(m => m === 'Example Seed Library')).toBe(true)
    expect(both.said).not.toContain(LINE)
    expect(both.model.namedFrom).toBeUndefined()
    expect(both.html).toBe(org.html)
    expect(JSON.stringify(both.model)).toBe(JSON.stringify(org.model))
  })
  it('an organisation\'s page asks nothing of the ordinary profile', async () => {
    const r = await build(ORG)
    expect(r.asked.some(u => u.includes('app.bsky.actor.profile'))).toBe(false)
  })
  for (const [why, name] of [['no display name', undefined], ['an empty one', '   '], ['one of nothing but characters nobody sees', '​⁠‍'], ['one that is not text', 7]] as const) {
    it(`${why}: a public build is refused in a sentence saying what to do; a preview takes the file's name, as before`, async () => {
      await expect(build(ordinary(name))).rejects.toThrow(`account ${DID}: ${WORDS.en.noAccountName}`)
      const p = await build(ordinary(name), { preview: true })
      expect(p.meta.every(m => m === 'From the file')).toBe(true)
      expect(p.said).toContain(WORDS.en.previewNoProfile)
      expect(p.said).not.toContain(LINE)
    })
  }
  it('the refusal says what to do: set a display name on the account, or publish an organisation\'s profile', () => {
    expect(WORDS.en.noAccountName).toMatch(/set a display name on the account/)
    expect(WORDS.en.noAccountName).toMatch(/publish an organisation's profile/)
    expect(WORDS.en.noAccountName).toMatch(/--preview builds the page without it/)
  })
  it('a display name holding a listed name is not used: refused, and the name is in no sentence said', async () => {
    const e = await build(ordinary('Ada Quillfeather')).then(() => '', (x: Error) => x.message)
    expect(e).toBe(`account ${DID}: ${WORDS.en.ordinaryNameHeld}`)
    expect(e).not.toMatch(/quillfeather/i)
  })
  it('a display name stating an amount is not used: refused in the same sentence', async () => {
    await expect(build(ordinary('Seeds fund €5,000'))).rejects.toThrow(`account ${DID}: ${WORDS.en.ordinaryNameHeld}`)
  })
  it('an organisation\'s page draws no line of it', async () => {
    const r = await build(ORG)
    expect(r.html).not.toContain('data-named')
    expect(r.html).not.toContain(LINE.replace(/'/g, '&#x27;'))
  })
  it('a preview with a display name takes it, and says the line', async () => {
    const p = await build(ordinary('Tidepool Gardens'), { preview: true })
    expect(p.meta.every(m => m === 'Tidepool Gardens')).toBe(true)
    expect(p.said).toContain(LINE)
    expect(p.said).not.toContain(WORDS.en.previewNoProfile)
  })
  it('the ordinary profile is the record at rkey self: a stray second record never names the page (p7D\'s lead 1)', async () => {
    const stray = { 'app.bsky.actor.profile': [{ $rkey: '3zzzzzzzzzzzz', displayName: 'A stray name' }, { displayName: 'Tidepool Gardens' }] }
    const r = await build(stray)
    expect(r.meta.every(m => m === 'Tidepool Gardens')).toBe(true)
    expect(JSON.stringify(r.model)).not.toContain('A stray name')
    await expect(build({ 'app.bsky.actor.profile': [{ $rkey: '3zzzzzzzzzzzz', displayName: 'A stray name' }] })).rejects.toThrow(WORDS.en.noAccountName)
  })
  it('a name is drawn without the characters that turn or hide what is around them, joiners kept, an organisation\'s as an ordinary one\'s (p7D\'s lead 3, corrected)', async () => {
    const odd = 'Tide\u200cpool \u202eGardens\u2066'
    for (const profiles of [ordinary(odd), { 'app.certified.actor.organization': [{ displayName: odd }] }]) {
      const r = await build(profiles)
      // a zero-width non-joiner is how some scripts are written: drawn; the override and the isolate are not
      expect(r.meta.every(m => m === 'Tide\u200cpool Gardens')).toBe(true)
      expect(r.html).not.toMatch(/[\u202e\u2066]/)
    }
  })
  it('a name of joiners only is no name, either kind: refused as one with none', async () => {
    await expect(build({ 'app.certified.actor.organization': [{ displayName: '\u200d\u200c' }] })).rejects.toThrow(WORDS.en.noAccountName)
    await expect(build(ordinary('\u200d\u200c'))).rejects.toThrow(WORDS.en.noAccountName)
  })
  it('the ordinary profile is asked for at self directly, so a self record past the first page of a list names the page (p7D, 043 ruling 1)', async () => {
    const strays = Array.from({ length: 150 }, (_, i) => ({ $rkey: `3kstray${i}`, displayName: 'A stray name' }))
    const r = await build({ 'app.bsky.actor.profile': [...strays, { displayName: 'Tidepool Gardens' }] })
    expect(r.meta.every(m => m === 'Tidepool Gardens')).toBe(true)
    expect(r.asked.some(u => u.includes('com.atproto.repo.getRecord') && u.includes('collection=app.bsky.actor.profile') && u.includes('rkey=self'))).toBe(true)
    expect(r.asked.some(u => u.includes('listRecords') && u.includes('collection=app.bsky.actor.profile'))).toBe(false)
  })
  it('a server that fails that ask is refused in its own words, never as an account with no display name', async () => {
    const e = await build(ordinary('Tidepool Gardens'), { selfFails: 500 }).then(() => null, (x: Error) => x.message)
    expect(e).toContain('answered 500'); expect(e).not.toContain(WORDS.en.noAccountName)
  })
  it('a board\'s own page that draws that name says it too, once; an organisation\'s board page does not (p7D, 043 ruling 2)', async () => {
    const one = (did: string) => parseWallConfig(`portal: 2\nstarter: group\nabout: "${DID}"\ntheme: linen\ncopy: { title: From the file, headline: H. }\nboards:\n  - kind: notes\n    heading: Its notes\n    page: true\n    source: { account: { did: "${did}", limit: 1 } }\n`, 'x')
    const parts = async (profiles: Held, config = one(DID)) => {
      const { reader } = account(profiles), deps: WallDeps = { fetch: offline, reader, names: () => noAda }
      const r = repo(), model = await buildWall(r, config, deps)
      return (await buildParts(r, config, model, deps)).map(p => drawBoard({ title: 'From the file', part: p, back: 'portal.html' }))
    }
    const ordinaryPages = await parts(ordinary('Tidepool Gardens'))
    expect(ordinaryPages.length).toBe(1)
    expect(ordinaryPages[0]!.split(LINE.replace(/'/g, '&#x27;')).length - 1).toBe(1)
    expect(ordinaryPages[0]).toContain('data-named="ordinary"')
    const orgPages = await parts(ORG)
    expect(orgPages.length).toBe(1)
    expect(orgPages[0]).not.toContain(LINE.replace(/'/g, '&#x27;')); expect(orgPages[0]).not.toContain('data-named')
  })
  it('a 200 answer that is not the record is refused as the server\'s, never as no display name (seat 043b, ruled)', async () => {
    const self = `at://${DID}/app.bsky.actor.profile/self`
    const answers: ({ json: unknown } | { text: string })[] = [
      { json: {} }, { json: [] }, { json: 'self' }, { text: 'not json' },
      { json: { value: { displayName: 'Tidepool Gardens' } } },
      { json: { uri: 7, value: { displayName: 'Tidepool Gardens' } } },
      { json: { uri: `at://${DID}/app.bsky.actor.profile/other`, value: { displayName: 'Tidepool Gardens' } } },
      { json: { uri: self } }, { json: { uri: self, value: 'Tidepool Gardens' } }, { json: { uri: self, value: [] } },
    ]
    for (const selfAnswer of answers) {
      const e = await build(ordinary('Tidepool Gardens'), { selfAnswer }).then(() => null, (x: Error) => x.message)
      expect(e, JSON.stringify(selfAnswer)).toContain('pds.example.org answered something that is not the record')
      expect(e).not.toContain(WORDS.en.noAccountName); expect(e).not.toContain('Tidepool')
    }
    // the record, with no display name in it: that is no display name, as before
    const none = await build(ordinary(), { selfAnswer: { json: { uri: self, value: { description: 'x' } } } }).then(() => null, (x: Error) => x.message)
    expect(none).toContain(WORDS.en.noAccountName)
  })
  it('no other account is named by it: an account board reads only the page\'s own account, as the file\'s shape already holds', () => {
    expect(() => page(OTHER, DID)).toThrow('reads only the portal\'s own account')
  })
})
