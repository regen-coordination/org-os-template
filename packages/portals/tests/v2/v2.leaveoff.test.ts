import { createHash } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { openIndex } from '@org-os/portals/sources/index'
import { mkdtempSync } from './made.ts'

// Leaving off is by whole address or account, never by host (ruling of 29 Nov 2026; the network's docs/LEAVE-OFF.md, whose words
// these are). Two addresses beside each other on a host have nothing to do with one another. Where one is inside the other it
// can't be told whether the request means this one, so the build stops and says which entry, by its place in the list: never a
// name or an address. `checked` in the same list is the keeper's answer that one is not meant.
const note = (home: string, t: string) => ({ publicUse: 'reviewed-for-explanation', maturity: 'reviewed', review: 'reviewed', short: { title: t, group: t, date: '2026-11-20', dateKind: 'reviewed', link: `${home}/api/claim-evidence/1.json` } })
function index(homes: Record<string, string>, sites: string[], checked?: string[]) {
  const dir = mkdtempSync(join(tmpdir(), 'portal-lo-')), files: Record<string, string> = {}; mkdirSync(join(dir, 'libraries'))
  for (const [name, home] of Object.entries(homes)) { const t = JSON.stringify({ name, home, notes: [note(home, name)] }); writeFileSync(join(dir, 'libraries', `${name}.json`), t); files[`libraries/${name}.json`] = createHash('sha256').update(t).digest('hex') }
  writeFileSync(join(dir, 'snapshot.json'), JSON.stringify({ readAt: new Date().toISOString(), accounts: [], files }))
  const ix = openIndex(dir, { leaveOff: { dids: [], sites, ...(checked ? { checked } : {}) } as never }); return Object.keys(homes).filter(n => ix.library!(n, 10).length > 0)
}
const SHARED = { one: 'https://shared.example/one', two: 'https://shared.example/two', three: 'https://shared.example/one-more' }

describe('a library left off by its DID (0.4.3, the index contract (4): the index writes it, the reader keeps the check)', () => {
  const lib = (did?: string) => {
    const dir = mkdtempSync(join(tmpdir(), 'portal-lo-did-')); mkdirSync(join(dir, 'libraries'))
    const t = JSON.stringify({ name: 'one', home: 'https://one.example', ...(did ? { did } : {}), notes: [note('https://one.example', 'one')] })
    writeFileSync(join(dir, 'libraries', 'one.json'), t)
    writeFileSync(join(dir, 'snapshot.json'), JSON.stringify({ readAt: new Date().toISOString(), accounts: [], files: { 'libraries/one.json': createHash('sha256').update(t).digest('hex') } }))
    return dir
  }
  const D = 'did:plc:onelibraryexample0000000', OTHER = 'did:plc:anotherexample0000000000'
  it('a library whose file carries a DID on the list is left off, notes and count', () => {
    const ix = openIndex(lib(D), { leaveOff: { dids: [D], sites: [] } as never })
    expect(ix.library!('one', 10)).toEqual([])
    expect(ix.counts!(() => true).libraries).toBe(0)
  })
  it('another DID on the list, or a file with no DID, leaves it as it was', () => {
    expect(openIndex(lib(D), { leaveOff: { dids: [OTHER], sites: [] } as never }).library!('one', 10)).toHaveLength(1)
    expect(openIndex(lib(), { leaveOff: { dids: [D], sites: [] } as never }).library!('one', 10)).toHaveLength(1)
  })
})

describe('leaving off one library at a host that others share', () => {
  it('takes that library away, and no other', () => { expect(index(SHARED, ['https://shared.example/one'])).toEqual(['two', 'three']) })
  it('however it is written: a slash at the end, capitals in the host', () => { for (const s of ['https://shared.example/one/', 'https://SHARED.example/one']) expect(index(SHARED, [s]), s).toEqual(['two', 'three']) })
  // The engine asks the show rule ^0.3.0 (p7D, 'THE SHOW RULE THE ENGINE ASKS, RULED', 20 Dec 2026): its leave-off rule reads
  // a host's trailing dot (the root) as the same host (LIB4 S2). Under 0.2.1's rule this library would be drawn.
  it('a host\'s trailing dot is the same host, on the list or in the library\'s home', () => {
    expect(index(SHARED, ['https://shared.example./one'])).toEqual(['two', 'three'])
    expect(index({ ...SHARED, one: 'https://shared.example./one' }, ['https://shared.example/one'])).toEqual(['two', 'three'])
  })
  it('a name that begins like another is another', () => { expect(index(SHARED, ['https://shared.example/one-more'])).toEqual(['one', 'two']) })
  it('what is not a difference: http, www, capitals, a last slash, index.html, a fragment, and the library\'s own files', () => {
    for (const a of ['https://www.shared.example/one', 'https://shared.example/one/index.html', 'https://shared.example/one#x', 'https://shared.example/one/.well-known/knowledge.json', 'https://shared.example/one/api/claim-evidence/1.json']) expect(index(SHARED, [a]), a).toEqual(['two', 'three'])
  })
  it.each([['inside it', { ...SHARED, under: 'https://shared.example/one/library' }, 'https://shared.example/one'], ['it is inside', SHARED, 'https://shared.example/one/page'], ['the whole host', SHARED, 'https://shared.example'], ['with a query', SHARED, 'https://shared.example/one?x=1']])('where it can\'t be told (%s), it stops, and says the place in the list and no address', (_n, homes, entry) => {
    let said = ''; try { index(homes as Record<string, string>, ['https://elsewhere.example', entry]) } catch (e) { said = String((e as Error).message) }
    expect(said).toMatch(/leave-off list.*(2|second)/); expect(said).not.toMatch(/example|https?:|\/one|\/two|\bunder\b|\bthree\b/)
  })
  it('the keeper answers in the same list: the one meant in sites, the one not meant in checked', () => {
    const homes = { ...SHARED, under: 'https://shared.example/one/library' }
    expect(index(homes, ['https://shared.example/one'], ['https://shared.example/one/library'])).toEqual(['two', 'three', 'under'])
    expect(index(homes, ['https://shared.example/one', 'https://shared.example/one/library'], [])).toEqual(['two', 'three'])
  })
  it('an entry is https, as the network\'s reading asks; a home read over http is the same address', () => {
    expect(() => index(SHARED, ['http://shared.example/one'])).toThrow('the leave-off list')
    expect(index({ ...SHARED, one: 'http://shared.example/one' }, ['https://shared.example/one'])).toEqual(['two', 'three'])
    expect(index(SHARED, undefined as never)).toEqual(['one', 'two', 'three'])
  })
  it('a list without checked is still a list', () => { expect(index(SHARED, [])).toEqual(['one', 'two', 'three']) })
  // a group's site and a library's home are asked by the same rule; a group's site is what shows the words the rule is about
  const group = (site: string, entry: string) => { const d = mkdtempSync(join(tmpdir(), 'portal-lg-')); mkdirSync(join(d, 'certified')); const g = { did: 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa', name: 'Left', types: ['nonprofit'], place: { name: 'Kenya', lat: 1.1, lon: 2.2 }, site, short: { link: 'https://certified.app/x' } }; const f: Record<string, string> = {}; for (const [n, b] of [['certified/groups.json', { groups: [g] }], ['certified/updates.json', { updates: [] }]] as const) { const t = JSON.stringify(b); writeFileSync(join(d, n), t); f[n] = createHash('sha256').update(t).digest('hex') }; writeFileSync(join(d, 'snapshot.json'), JSON.stringify({ readAt: new Date().toISOString(), accounts: [], files: f })); return openIndex(d, { leaveOff: { dids: [], sites: [entry] } as never }).certified!('groups', 9).length }
  it('http and https are one address, and so are capitals in the path', () => {
    expect(group('http://left.example/about', 'https://left.example/about')).toBe(0)
    expect(group('https://left.example/About', 'https://left.example/about')).toBe(0)
    expect(group('https://left.example/other', 'https://left.example/about')).toBe(1)
  })
  it('a name that is inside another, by subdomain, is asked about: a list entry on either side', () => {
    expect(() => group('https://sub.left.example/', 'https://left.example')).toThrow('entry 1')
    expect(() => group('https://left.example/', 'https://sub.left.example')).toThrow('entry 1')
  })
  it('a list with a key that is not one is not a list', () => {
    expect(() => openIndex(mkdtempSync(join(tmpdir(), 'portal-lk-')), { leaveOff: { dids: [], sites: [], emails: ['x'] } as never })).toThrow('the leave-off list')
  })
  it('it is asked when the reading is opened, of everything in it, before any board reads any of it', () => {
    const dir = mkdtempSync(join(tmpdir(), 'portal-lb-')); mkdirSync(join(dir, 'libraries')); const t = JSON.stringify({ name: 'lib', home: 'https://kept.example/home', notes: [note('https://shared.example/one/library', 'a note elsewhere')] }); writeFileSync(join(dir, 'libraries', 'lib.json'), t)
    writeFileSync(join(dir, 'snapshot.json'), JSON.stringify({ readAt: new Date().toISOString(), accounts: [], files: { 'libraries/lib.json': createHash('sha256').update(t).digest('hex') } }))
    expect(() => openIndex(dir, { leaveOff: { dids: [], sites: ['https://shared.example/one'] } as never })).toThrow('entry 1') // nothing was read from it
    expect(() => openIndex(dir, { leaveOff: { dids: [], sites: ['https://elsewhere.example'] } as never })).not.toThrow()
  })
})
