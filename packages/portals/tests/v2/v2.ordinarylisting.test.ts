import { mkdirSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parseWallConfig } from '@org-os/portals/shape'
import { publicationOf } from '@org-os/portals/discover'
import { run, type Io } from '@org-os/portals/cli'
import { WORDS } from '../../src/words.ts'
import { mkdtempSync } from './made.ts'

/** Explore and a page named from an ordinary profile (0.4.3, Q21 x Explore; ruled by p7D on 19 Dec 2026, 'FOUR POINTS, RULED'
 *  (4) and 'THE TWO POINTS RULED' (e)): the publication record's showInDiscover is true unless the file says listed: false,
 *  as before, for a page of an organisation's account or of no account; for a page named from its account's ordinary
 *  profile it is true only where the file says listed: true. The dry run says which case held and why the page is or is not
 *  listed. Every account, host and name here is invented; nothing is fetched but from the stand-in. */
const DID = `did:plc:${'ordinarylisting'.padEnd(24, 'a')}`
const FILE = (o: { about?: string; listed?: boolean } = {}) => `portal: 2\nstarter: group\n${o.about ? `about: "${o.about}"\n` : ''}theme: linen\ncopy: { title: Tidepool Gardens, headline: What the tidepool keeps. }\npublish: { url: "https://tidepool.example" }\n${o.listed === undefined ? '' : `listed: ${o.listed}\n`}boards:\n  - kind: calls\n    source: { list: [{ title: The next open day }] }\n`
const record = (o: { listed?: boolean }, named?: 'ordinary') => publicationOf(parseWallConfig(FILE(o), 'x'), named)!.preferences.showInDiscover

describe('the record\'s showInDiscover (0.4.3)', () => {
  it('a page of an organisation\'s account, or of none: listed unless the file says listed: false, as before', () => {
    expect([record({}), record({ listed: true }), record({ listed: false })]).toEqual([true, true, false])
  })
  it('a page named from its account\'s ordinary profile: listed only where the file says listed: true', () => {
    expect([record({}, 'ordinary'), record({ listed: true }, 'ordinary'), record({ listed: false }, 'ordinary')]).toEqual([false, true, false])
  })
  it('the record is otherwise the same', () => {
    const w = parseWallConfig(FILE({ listed: true }), 'x')
    expect(publicationOf(w, 'ordinary')).toEqual(publicationOf(w))
  })
})

/** A stand-in account: its DID document and a PDS holding the profiles given. */
const standIn = (profiles: Record<string, object[]>) => ({ lookup: async () => ['93.184.216.34'], fetchImpl: (async (url: string) => {
  const u = new URL(url), json = (v: unknown) => new Response(JSON.stringify(v), { status: 200, headers: { 'content-type': 'application/json' } })
  if (u.hostname === 'plc.directory') return json({ id: DID, service: [{ id: '#atproto_pds', type: 'AtprotoPersonalDataServer', serviceEndpoint: 'https://pds.tidepool.example' }] })
  const c = u.searchParams.get('collection') ?? ''
  // one record by its key: the record at self, or 400 where there is none, as a PDS answers it
  if (u.pathname.endsWith('getRecord')) { const v = (profiles[c] ?? [])[0]; return v ? json({ uri: `at://${DID}/${c}/self`, value: v }) : new Response(JSON.stringify({ error: 'RecordNotFound' }), { status: 400, headers: { 'content-type': 'application/json' } }) }
  return json({ records: (profiles[c] ?? []).map(value => ({ uri: `at://${DID}/${c}/self`, value })) })
}) as never })
const ORDINARY = { 'app.bsky.actor.profile': [{ displayName: 'Tidepool Gardens', description: 'Never drawn.' }] }
const ORG = { 'app.certified.actor.organization': [{ displayName: 'Tidepool Gardens' }] }
function dry(file: string, profiles: Record<string, object[]> | 'none-read', names?: string) {
  const r = mkdtempSync(join(tmpdir(), 'portals-listing-')); mkdirSync(join(r, 'portals')); writeFileSync(join(r, 'portals', 'tidepool.yaml'), file)
  const said = { out: [] as string[], err: [] as string[] }
  const io: Io = { out: l => said.out.push(l), err: l => said.err.push(l), cwd: r, ...(profiles === 'none-read' ? { reader: { fetchImpl: (() => { throw new Error('read an account') }) as never } } : { reader: standIn(profiles) }) }
  if (names !== undefined) writeFileSync(join(r, 'names.txt'), names)
  return run(['publish', 'tidepool', '--dry-run', ...(names !== undefined ? ['--names', 'names.txt'] : [])], io).then(code => ({ code, said, files: readdirSync(r).filter(f => f !== 'names.txt').sort() }))
}
const shown = (out: string[]) => JSON.parse(out.find(l => l.startsWith('{'))!).preferences.showInDiscover

describe('the dry run says which case held and why the page is or is not listed (0.4.3)', () => {
  it('an account named by its ordinary profile, the file silent: not listed, and said', async () => {
    const r = await dry(FILE({ about: DID }), ORDINARY, '')
    expect(r.code, r.said.err.join('\n')).toBe(0)
    expect(shown(r.said.out)).toBe(false)
    expect(r.said.out).toContain(WORDS.en.listing(true, false))
    expect(r.said.out.join('\n')).not.toContain('Never drawn.')
  })
  it('the same with listed: true in the file: listed, and said', async () => {
    const r = await dry(FILE({ about: DID, listed: true }), ORDINARY, '')
    expect(shown(r.said.out)).toBe(true)
    expect(r.said.out).toContain(WORDS.en.listing(true, true))
  })
  it('an organisation\'s account: as before, listed unless listed: false, and said', async () => {
    const r = await dry(FILE({ about: DID }), { ...ORG, ...ORDINARY })
    expect(shown(r.said.out)).toBe(true)
    expect(r.said.out).toContain(WORDS.en.listing(false, true))
    const off = await dry(FILE({ about: DID, listed: false }), ORG)
    expect(shown(off.said.out)).toBe(false)
    expect(off.said.out).toContain(WORDS.en.listing(false, false))
  })
  it('a page of no account reads none, and is listed as before', async () => {
    const r = await dry(FILE(), 'none-read')
    expect(r.code, r.said.err.join('\n')).toBe(0)
    expect(shown(r.said.out)).toBe(true)
    expect(r.said.out).toContain(WORDS.en.listing(false, true))
  })
  it('an account with neither profile is refused, as its public build is, and nothing is written', async () => {
    const r = await dry(FILE({ about: DID }), {})
    expect(r.code).toBe(1)
    expect(r.said.err.join('\n')).toContain(WORDS.en.noAccountName)
    expect(r.files).toEqual(['portals'])
  })
  it('a page named from the ordinary profile needs --names, as its public build does; the build\'s refusals are the dry run\'s (p7D\'s lead 2)', async () => {
    const none = await dry(FILE({ about: DID }), ORDINARY)
    expect(none.code).toBe(1)
    expect(none.said.err.join('\n')).toContain(WORDS.en.ordinaryNeedsNames)
    const listed = await dry(FILE({ about: DID }), ORDINARY, 'Tidepool Gardens\n')
    expect(listed.code).toBe(1)
    expect(listed.said.err.join('\n')).toContain(WORDS.en.ordinaryNameHeld)
    expect(listed.said.err.join('\n')).not.toContain('Tidepool Gardens')
    const amount = await dry(FILE({ about: DID }), { 'app.bsky.actor.profile': [{ displayName: 'Seeds fund €5,000' }] }, '')
    expect(amount.code).toBe(1)
    expect(amount.said.err.join('\n')).toContain(WORDS.en.ordinaryNameHeld)
  })
  it('an organisation\'s page needs no --names for its dry run, as before', async () => {
    expect((await dry(FILE({ about: DID }), ORG)).code).toBe(0)
  })
  it('the two sentences say the rule', () => {
    expect(WORDS.en.listing(true, false)).toMatch(/ordinary profile/)
    expect(WORDS.en.listing(true, false)).toMatch(/listed: true/)
    expect(WORDS.en.listing(false, false)).toMatch(/listed: false/)
  })
})
