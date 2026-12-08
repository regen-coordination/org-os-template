import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { WallPage } from '../../app/src/portal/wall/WallPage.tsx'
import { buildPortalSite, builtSite } from '../../server/portal/site.ts'
import { parseWallConfig } from '../../server/portal/v2/shape.ts'
import { buildWall } from '../../server/portal/v2/wall.ts'
import { wallText } from '../../server/portal/v2/write.ts'
import { mkdtempSync } from './made.ts'

/** The For members board reading an AT Proto space (Luiz, 8 Dec 2026: "aligning/allowing now with atproto spaces"; "yes, your
 *  recs to all" to: the portal file may name the space its For members board reads; real reading waits for the experiment on
 *  test accounts). The file names the space; no build ever reads it: a space is read only in a signed-in member's own browser
 *  session, never in a static build and never by the index (SP3, SP9). So a built page, public or members', holds nothing of
 *  it: no record, no member list, not even its address. Every name and DID here is invented. */
const DID = 'did:plc:abcdefghijklmnopqrstuvwx'
const OTHER = 'did:plc:zyxwvutsrqponmlkjihgfedc'
const SKEY = 'members-3kqv'
const ADDRESS = `at:space/${DID}/org.example.members/${SKEY}`
const SENTENCE = 'Needs and offers the group shares with its members. Members sign in with their own accounts: coming.'
const HEAD = (about = DID, theme = 'linen') => `portal: 2\nstarter: group\nabout: "${about}"\ntheme: ${theme}\ncopy: { title: T, headline: H. }\nboards:\n`
const OPEN = '  - kind: links\n    source: { list: [{ title: Public link, href: "https://example.org/1" }] }\n'
const space = (o: { kind?: string; address?: string; collection?: string; limit?: number | string; locked?: boolean; layer?: boolean; extra?: string } = {}) =>
  `  - kind: ${o.kind ?? 'list'}\n${o.layer === false ? '' : '    layer: member\n'}    heading: For members\n${o.locked === false ? '' : `    locked: "${SENTENCE}"\n`}    source:\n      space:\n        address: "${o.address ?? ADDRESS}"\n        collection: ${o.collection ?? 'org.orgosnetwork.need'}\n${o.limit === undefined ? '' : `        limit: ${o.limit}\n`}${o.extra ?? ''}`

/** A fetch that counts: a build that reads a space would have to call it (or the DNS, which a test run refuses). */
function counting() { const calls: string[] = []; const f = (async (u: unknown) => { calls.push(String(u)); throw new Error('no network in a test') }) as unknown as typeof fetch; return { f, calls } }
function repo(file: string) {
  const r = mkdtempSync(join(tmpdir(), 'portal-space-'))
  mkdirSync(join(r, 'portals')); writeFileSync(join(r, 'portals', 'g.yaml'), file)
  writeFileSync(join(r, 'kms.yaml'), 'portal: { people: people.yaml }\n'); writeFileSync(join(r, 'people.yaml'), 'people: []\n')
  return r
}
const dist = () => { const d = mkdtempSync(join(tmpdir(), 'portal-sd-')); writeFileSync(join(d, 'index.html'), '<!doctype html><html lang="en"><head><title>x</title></head><body><div id="root"></div></body></html>'); return d }
const out = () => join(mkdtempSync(join(tmpdir(), 'portal-so-')), 'o')
/** Every file a build wrote, as text. */
const everything = (dir: string): string => readdirSync(dir, { recursive: true, encoding: 'utf8' }).map(p => join(dir, p)).filter(p => statSync(p).isFile()).map(p => readFileSync(p, 'latin1')).join('\n')
/** What of the space could leak: its address, its key, its type, the collection the board draws. */
const TRACES = [ADDRESS, SKEY, 'org.example.members', 'at:space', 'org.orgosnetwork.need']

describe('the portal file names the space its For members board reads', () => {
  const bad = (b: string, why: string | RegExp, head = HEAD()) => expect(() => parseWallConfig(head + b, 'g'), b).toThrow(why)
  it('a members\' board takes the space\'s address, the collection it draws and a limit', () => {
    const b = parseWallConfig(HEAD() + space({ limit: 5 }), 'g').boards[0]!
    expect(b.layer).toBe('member')
    expect(b.source).toEqual({ space: { address: ADDRESS, collection: 'org.orgosnetwork.need', limit: 5 } })
    expect(parseWallConfig(HEAD() + space(), 'g').boards[0]!.source).toEqual({ space: { address: ADDRESS, collection: 'org.orgosnetwork.need', limit: 10 } })
  })
  it('is written back as it was read', () => {
    const c = parseWallConfig(HEAD() + OPEN + space({ limit: 7 }), 'g')
    expect(parseWallConfig(wallText(c), 'g')).toEqual(c)
  })
  it('only a members\' board reads a space', () => {
    bad(space({ layer: false, locked: false }), 'only a board with layer: member reads a space')
  })
  it('only a board of things, never of people or groups: list, links or cards', () => {
    for (const kind of ['calls', 'calendar']) bad(space({ kind }), `${kind} reads`)
    for (const kind of ['members', 'map', 'networks']) bad(space({ kind }), /not a kind a members' board may be|reads/)
  })
  it('the space is the portal\'s own account\'s: its authority is the file\'s about', () => {
    bad(space({ address: `at:space/${OTHER}/org.example.members/${SKEY}` }), 'a space under the portal\'s own account')
    bad(space(), 'a space under the portal\'s own account', HEAD('organization/x'))
  })
  it('the address is an at:space address of a space, and nothing more: no record, no author, no other scheme', () => {
    for (const address of [
      `at://${DID}/org.example.members/${SKEY}`, `at:space/${DID}/org.example.members`, `at:space/${DID}/org.example.members/${SKEY}/${OTHER}/org.orgosnetwork.need/3k`,
      `at:space/alice.example/org.example.members/${SKEY}`, `at:space/${DID}/members/${SKEY}`, `at:space/${DID}/org.example.members/..`, `at:space/${DID}/org.example.members/a b`,
      `https://example.org/space`, ` ${ADDRESS}`, `${ADDRESS}?x=1`,
    ]) bad(space({ address }), 'source.space.address', HEAD())
  })
  it('the collection is one a members\' board may draw: needs, offers, notes; never profiles, ties, members or anything else', () => {
    for (const ok of ['org.orgosnetwork.need', 'org.orgosnetwork.offer', 'xyz.regencoordination.kb.encyclopediaEntry']) expect(() => parseWallConfig(HEAD() + space({ collection: ok }), 'g'), ok).not.toThrow()
    for (const no of ['org.orgosnetwork.profile', 'org.orgosnetwork.link', 'app.certified.actor.organization', 'org.atgrp.policy', 'com.atproto.space.member', 'app.bsky.graph.follow', 'app.bsky.feed.post', 'not-an-nsid'])
      bad(space({ collection: no }), 'source.space.collection')
  })
  it('a limit from 1 to 50, and no key it does not know', () => {
    for (const limit of [0, 51, 2.5, '"5"']) bad(space({ limit }), 'source.space.limit')
    bad(space({ extra: '        members: [did:plc:abcdefghijklmnopqrstuvwx]\n' }), 'unknown key "members"')
    bad(space({ extra: '        read: true\n' }), 'unknown key "read"')
  })
  it('a members\' board that reads a space does not wait: it is locked, or left out of a public page', () => {
    bad(space({ extra: '' }).replace('    source:\n', '    waits: { text: Soon. }\n    source:\n'), 'a members\' board does not wait')
  })
})

describe('no build reads a space, and a built page holds nothing of it', () => {
  const t = HEAD() + OPEN + space()
  it('the public model: its heading, its sentence and a lock; nothing read, nothing of the space', async () => {
    const { f, calls } = counting()
    const m = await buildWall(repo(t), parseWallConfig(t, 'g'), { fetch: f, lookup: async () => { throw new Error('no DNS in a test') } })
    expect(calls).toEqual([])
    expect(m.boards.map(b => b.heading)).toEqual(['Links', 'For members'])
    expect(m.boards[1]).toEqual({ kind: 'list', heading: 'For members', variant: expect.any(String), items: [], locked: SENTENCE })
    const h = renderToString(createElement(WallPage, { model: m }))
    for (const x of TRACES) expect(JSON.stringify(m) + h, x).not.toContain(x)
    expect(h).toContain('wall-locked')
  })
  it('without a sentence the board is left out of the public page, its space unread', async () => {
    const t2 = HEAD() + OPEN + space({ locked: false }), { f, calls } = counting()
    const m = await buildWall(repo(t2), parseWallConfig(t2, 'g'), { fetch: f })
    expect(calls).toEqual([]); expect(m.boards.map(b => b.heading)).toEqual(['Links'])
  })
  it('a members\' build does not read it either: a space is read in a member\'s own session, never in a build', async () => {
    const { f, calls } = counting(), said: string[] = []
    const m = await buildWall(repo(t), parseWallConfig(t, 'g'), { fetch: f, audience: 'members', say: s => said.push(s), members: () => { throw new Error('the private folder is not a space') } })
    expect(calls).toEqual([])
    expect(m.boards[1]).toEqual({ kind: 'list', heading: 'For members', variant: expect.any(String), items: [], locked: SENTENCE })
    expect(said.join(' ')).toMatch(/For members.*read only in a member's own session/)
    for (const x of TRACES) expect(JSON.stringify(m), x).not.toContain(x)
  })
  it('the built public site, every file of it, holds no trace of the space and no member list', async () => {
    const o = out(), { f, calls } = counting()
    await buildPortalSite({ repo: repo(t), name: 'g', audience: 'public', appDist: dist(), out: o, fetch: f })
    expect(calls).toEqual([])
    const s = builtSite(o)
    expect(s.page).toContain('wall-locked'); expect(s.page).toContain(SENTENCE)
    const all = everything(o)
    for (const x of [...TRACES, DID]) expect(all, x).not.toContain(x)
  })
})
