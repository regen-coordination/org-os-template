import { createHash } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { BoardPage, WallPage } from '@org-os/portals/page/WallPage'
import { admit, caveatRowOf, caveatUnwritten } from '@org-os/portals/membrane'
import { parseWallConfig } from '@org-os/portals/shape'
import { openIndex } from '@org-os/portals/sources/index'
import { WORDS, type Words } from '@org-os/portals/words'
import { ACCOUNT_READER } from '../../server/portal/v2/accountReader.ts'
import { buildParts, buildWall } from '../../server/portal/v2/wall.ts'
import { writeHead } from '../../server/portal/site.ts'
import { CAVEAT_MARK, CAVEAT_UNWRITTEN, CAVEAT_WRITTEN } from '../../../show-rule/src/caveat.mjs'
import { NETWORK } from '../../../show-rule/src/index.mjs'
import { mkdtempSync } from './made.ts'
import { writeStates } from './states.ts'

/** The language step's three conditions (p7D, 16 Dec 2026, 01:53 UTC). The membrane writes a page's words into what it admits,
 *  and the wall and the page read them back: (1) always in the one words object they were written in, never against an English
 *  constant; (2) the English entry's caveat sentences are the show rule's own; (3) a reader of the index made without words is
 *  English, as it was. Every account, host, note and name here is invented, and nothing is sent. */

/** Words in no language: every entry the English one's, visibly changed, handed in whole (not through `lang`, so that a language
 *  the engine has no words in stays refused). A sentence's pieces that are not words (a link, an element) pass as they are. */
function invented(en: Words): Words {
  const say = (v: string) => `⟪${v.toUpperCase()}⟫`
  const out = (r: unknown): unknown => typeof r === 'string' ? say(r) : Array.isArray(r) ? r.map(x => typeof x === 'string' ? say(x) : x) : r
  const each = (v: unknown): unknown => typeof v === 'string' ? say(v) : typeof v === 'function' ? (...a: unknown[]) => out((v as (...a: unknown[]) => unknown)(...a))
    : Array.isArray(v) ? v.map(each) : v !== null && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, each(x)])) : v
  return { ...(each(en) as Words), lang: 'zz' }
}
const X = invented(WORDS.en)
const ENGLISH = [CAVEAT_MARK, CAVEAT_UNWRITTEN, 'notes here are shared with a caveat', 'Skip to the portal', 'unreviewed', 'publishes notes']

describe('the English entry', () => {
  it('has the show rule\'s caveat sentences, not copies of them', () => {
    expect([WORDS.en.caveatMark, WORDS.en.caveatWritten, WORDS.en.caveatUnwritten]).toEqual([CAVEAT_MARK, CAVEAT_WRITTEN, CAVEAT_UNWRITTEN])
    expect(WORDS.en.unwrittenOn(2, 4)).toBe('2 of 4 notes here are shared with a caveat their keepers have not yet written.')
  })
  it('the invented one differs from it in every word', () => {
    expect(X.caveatMark).not.toBe(CAVEAT_MARK); expect(X.unwrittenOn(2, 4)).toMatch(/^⟪.*⟫$/); expect(X.headings.collections).toBe('⟪COLLECTIONS⟫')
  })
})

describe('what admit writes in the words it is given, and reads back in the same', () => {
  const plain = (o: object = {}) => ({ public_use: 'ok-with-caveat', review: 'reviewed', maturity: 'reviewed', last_reviewed: '2026-11-01', short: { link: 'https://lib.example/n/1', group: 'Alder', title: 'A note', date: '2026-11-01', dateKind: 'reviewed' }, ...o })
  it('a note with a caveat nobody wrote: its row\'s mark is the words\', and it is counted', () => {
    const it = admit('published as plain files', plain(), X)!
    expect(caveatRowOf(it)).toBe(X.caveatMark); expect(caveatUnwritten(it)).toBe(true)
    expect(caveatRowOf(admit('published as plain files', plain())!)).toBe(CAVEAT_MARK)
  })
  it('a note with its own caveat: its row says its keepers\' words once, untranslated, and nothing is added to it', () => {
    const it = admit('published as plain files', plain({ caveat: 'Read from one farm only.' }), X)!
    expect(it.meta!.split(' · ')).toEqual(['Alder', 'Read from one farm only.']); expect(caveatRowOf(it)).toBeUndefined(); expect(caveatUnwritten(it)).toBe(false)
  })
  it('a note nobody reviewed says so in the words', () => {
    expect(admit('published as plain files', plain({ public_use: 'reviewed-for-explanation', review: 'unreviewed' }), X)!.meta).toBe(`Alder · ${X.unreviewed}`)
  })
})

// a group's own account, as accountnotes.test.ts reads one: its PDS answers what it holds, a page at a time
const DID = 'did:plc:abcdefghijklmnopqrstuvwx', PDS = 'https://pds.example.org', KB = 'org.example.seeds.kb'
const note = (id: string, o: object = {}) => ({ id, title: `Note ${id}`, public_use: 'reviewed-for-explanation', maturity: 'reviewed', last_reviewed: '2026-11-20', domain: 'soil', ...o })
function pds(held: Record<string, Record<string, unknown>[]>) {
  const all = { 'app.certified.actor.organization': [{ displayName: 'Riverbend Seed Library' }], ...held }
  const fetch = (async (url: string) => {
    const u = new URL(url), q = u.searchParams, say = (b: unknown) => new Response(JSON.stringify(b), { status: 200 })
    if (u.hostname === 'plc.directory') return say({ id: DID, alsoKnownAs: [], service: [{ id: '#atproto_pds', type: 'AtprotoPersonalDataServer', serviceEndpoint: PDS }] })
    if (u.pathname.endsWith('describeRepo')) return say({ did: DID, collections: Object.keys(all) })
    const c = q.get('collection')!, from = Number(q.get('cursor') ?? 0), n = Number(q.get('limit')), rows = (all as Record<string, unknown[]>)[c] ?? []
    return say({ records: rows.slice(from, from + n).map((value, i) => ({ uri: `at://${DID}/${c}/${from + i}`, value })), ...(from + n < rows.length ? { cursor: String(from + n) } : {}) })
  }) as unknown as typeof globalThis.fetch
  return { fetch, lookup: async () => ['93.184.216.34'], reader: ACCOUNT_READER }
}
const repo = () => {
  const r = mkdtempSync(join(tmpdir(), 'portal-words-')); mkdirSync(join(r, 'private'))
  writeFileSync(join(r, 'kms.yaml'), 'portal: { people: private/people.yaml }\n'); writeFileSync(join(r, 'private', 'people.yaml'), 'people: []\n')
  return r
}
const ACCOUNT = parseWallConfig(`portal: 2\nstarter: group\nabout: "${DID}"\ntheme: linen\ncopy: { title: Riverbend, headline: H. }\nboards:\n  - kind: collections\n    page: true\n    source: { account: { did: "${DID}", subjects: 1, limit: 1 } }\n`, 'x')

describe('a page built in words handed in whole', () => {
  const c = { public_use: 'ok-with-caveat' }
  const held = { [`${KB}.resource`]: [note('1', c), note('2', c), note('3', { ...c, caveat: 'Read from one farm only.' }), note('4')] }
  async function built(words?: Words) {
    const p = pds(held), r = repo(), deps = { fetch: p.fetch, lookup: p.lookup, ...(words ? { words } : {}) }
    const m = await buildWall(r, ACCOUNT, deps), part = (await buildParts(r, ACCOUNT, m, deps))[0]!
    return { m, page: renderToString(createElement(WallPage, { model: m, ...(words ? { words } : {}) })), own: renderToString(createElement(BoardPage, { title: 'Riverbend', part, back: 'portal.html', ...(words ? { words } : {}) })) }
  }
  const rows = (html: string, row: RegExp) => [...html.matchAll(row)].map(x => [...x[1]!.matchAll(/<td>([^<]*)<\/td>/g)].at(-1)?.[1] ?? '')

  it('says the unwritten caveats once, counted, in those words', async () => {
    const { m, page } = await built(X)
    expect(m.boards[0]!.caveats).toBe(X.unwrittenOn(2, 4)); expect(page.split(X.unwrittenOn(2, 4)!.replace(/&/g, '&amp;')).length - 1).toBe(1)
    expect(m.boards[0]!.cards!.map(k => k?.caveat).filter(Boolean)).toEqual([X.caveatUnwritten])
  })
  it('each table\'s rows carry the mark once, in those words, and a caveat its keepers wrote is never quoted', async () => {
    const { page, own } = await built(X)
    for (const said of [rows(page, /<tr class="wall-fr[^"]*">([\s\S]*?)<\/tr>/g), rows(own, /<tr>([\s\S]*?)<\/tr>/g).slice(1)]) {
      expect(said).toHaveLength(4)
      expect(said.filter(s => s.split(' · ').includes(X.caveatMark))).toHaveLength(2)
      expect(said.filter(s => s.split(' · ').includes(X.caveatWritten))).toHaveLength(1)
      expect(said.every(s => s.split(' · ').filter(p => p === X.caveatMark || p === X.caveatWritten).length <= 1)).toBe(true)
    }
    expect(page + own).not.toContain('one farm')
  })
  it('and no English word of the engine\'s is on it', async () => {
    const { page, own } = await built(X)
    for (const w of ENGLISH) expect(page + own, w).not.toContain(w)
  })
  it('in English when none are handed in, as it was', async () => {
    const { m, page } = await built()
    expect(m.boards[0]!.caveats).toBe('2 of 4 notes here are shared with a caveat their keepers have not yet written.'); expect(page).toContain(CAVEAT_MARK); expect(m).not.toHaveProperty('lang')
  })
})

// a network's reading, as v2.cards.test.ts writes one
const A = 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa', B = 'did:plc:bbbbbbbbbbbbbbbbbbbbbbbb', C = 'did:plc:cccccccccccccccccccccccc'
function reading(): string {
  const dir = mkdtempSync(join(tmpdir(), 'portal-wr-')), files: Record<string, string> = {}
  const put = (name: string, collection: string, records: { did: string; value: object }[]) => {
    const t = JSON.stringify({ collection, records: records.map((r, i) => ({ uri: `at://${r.did}/${name}/${i}`, ...r })) }); writeFileSync(join(dir, 'records', `${name}.json`), t); files[`records/${name}.json`] = createHash('sha256').update(t).digest('hex')
  }
  mkdirSync(join(dir, 'records'))
  put('n', 'xyz.example.kb.resource', [[A, 'Soil one', 'soil'], [B, 'Soil two', 'soil'], [A, 'Seed one', 'seed']].map(([did, title, domain], i) => ({ did: did!, value: { title, domain, public_use: i ? 'ok-with-caveat' : 'reviewed-for-explanation', createdAt: `2026-11-2${i}T00:00:00Z` } })))
  const at = '2026-11-20T00:00:00Z'
  put(`${NETWORK}.link`, `${NETWORK}.link`, [{ did: A, value: { subject: B, relation: 'peerOf', createdAt: at } }, { did: B, value: { subject: A, relation: 'peerOf', createdAt: at } }, { did: C, value: { subject: A, network: 'Delta', relation: 'memberOf', createdAt: at } }])
  writeFileSync(join(dir, 'snapshot.json'), JSON.stringify({ readAt: new Date().toISOString(), accounts: [{ name: 'Alder', did: A }, { name: 'Birch', did: B }, { name: 'Cedar', did: C }], files }))
  return writeStates(dir)
}
const KINDS = ['latest', 'collections', 'members', 'libraries', 'knows', 'map'] as const
const NET = parseWallConfig(`portal: 2\nstarter: network\ntheme: atlas\ncopy: { title: T, headline: H. }\nboards:\n  - { kind: collections, source: { index: { subjects: 2, limit: 2 } } }\n  - { kind: map, source: { index: {} } }\n  - { kind: members, source: { index: {} } }\n`, 'x')
const people = () => { const r = mkdtempSync(join(tmpdir(), 'portal-wp-')); writeFileSync(join(r, 'kms.yaml'), 'portal: { people: p.yaml }\n'); writeFileSync(join(r, 'p.yaml'), 'people: []\n'); return r }
const leaveOff = { dids: [], sites: [], checked: [] } as never

describe('a reader of the index', () => {
  const dir = reading(), shown = (r: ReturnType<typeof openIndex>) => JSON.stringify(KINDS.map(k => r(k, { limit: 10 })))
  it('made without words reads in English, as it was: the same as made in them, or made again in them', () => {
    const bare = openIndex(dir, { leaveOff })
    expect(shown(openIndex(dir, { leaveOff, words: WORDS.en }))).toBe(shown(bare)); expect(shown(bare.withWords!(WORDS.en))).toBe(shown(bare))
    expect(shown(bare)).toContain('publishes notes')
  })
  it('draws the same page from either', async () => {
    const page = async (index: ReturnType<typeof openIndex>) => renderToString(createElement(WallPage, { model: await buildWall(people(), NET, { fetch: (() => { throw new Error('no fetch') }) as never, index }) }))
    expect(await page(openIndex(dir, { leaveOff, words: WORDS.en }))).toBe(await page(openIndex(dir, { leaveOff })))
  })
  it('made again in other words writes them, keeps the test accounts it was told, and is read back in them', async () => {
    const r = openIndex(dir, { leaveOff }).withTests!([A]).reader.withWords!(X), text = shown(r)
    expect(text).toContain(X.says.notes); expect(text).toContain(X.edge.both); expect(text).toContain(`Alder${X.fromATest}`); expect(text).not.toContain('publishes notes')
    const model = await buildWall(people(), NET, { fetch: (() => { throw new Error('no fetch') }) as never, index: openIndex(dir, { leaveOff }), words: X })
    const html = renderToString(createElement(WallPage, { model, words: X }))
    // each is the page reading back a word the reader wrote: a tie said by both, a group that publishes notes, a card read from the index
    expect(html).toContain(X.tieKey.both); expect(html).toContain(X.tieKey.notes); expect(model.boards[0]!.cards!.every(c => c?.how === X.howIndex && c.read)).toBe(true)
    for (const w of ENGLISH) expect(html, w).not.toContain(w)
  })
})

describe('the page\'s language on its html element', () => {
  const html = '<!doctype html><html lang="en" data-x="1"><head><title>t</title></head><body></body></html>'
  it('is the file\'s, where it names one', () => { expect(writeHead(html, { lang: 'xx' })).toContain('<html data-x="1" lang="xx">') })
  it('is left as it is, where it names none', () => { expect(writeHead(html, {})).toBe(html) })
})
