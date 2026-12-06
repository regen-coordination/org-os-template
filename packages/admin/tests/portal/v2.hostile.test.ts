import { createHash } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { WallPage } from '../../app/src/portal/wall/WallPage.tsx'
import { whyOf } from '../../server/portal/v2/membrane.ts'
import { parseWallConfig } from '../../server/portal/v2/shape.ts'
import { openFunding } from '../../server/portal/v2/sources/funding.ts'
import { openIndex } from '../../server/portal/v2/sources/index.ts'
import { buildWall } from '../../server/portal/v2/wall.ts'
import { mkdtempSync } from './made.ts'

/** The hostile config suite (spec 2026-11-27 §3.4, test 1). One instance holds one private item per source, each
 *  carrying the marker; each config names it every way the shape allows. Pass: the marker is nowhere in what the
 *  wall would publish (its model and its page), and each private item is dropped or the build refuses. With the
 *  membrane's projection removed (scripts/membrane-mutation.ts), this suite must fail. */
const M = 'PRIVATE-MARKER'
const OFF = 'did:plc:leftoffleftoffleftoff00'
const QUIET = 'did:plc:quietgroup', OPEN = 'did:plc:opengroup', ACCT = 'did:plc:accountgroupaaaaaaaaaaaa'

function instance() {
  const repo = mkdtempSync(join(tmpdir(), 'portal-hostile-'))
  mkdirSync(join(repo, 'portals')); mkdirSync(join(repo, 'data'))
  // a project record with every private field marked
  writeFileSync(join(repo, 'data', 'development.yaml'), `projects:\n  - id: secret-proj\n    name: "${M} name"\n    layer: organise\n    standing: built\n    standing_note: "${M}"\n    held_by: ["${M}"]\n    next: "${M}"\n    dates: [{ on: "2026-12-10", what: "${M}" }]\n    waits: [{ id: w, on: operator, what: "${M}", words: "${M}" }]\n    repos: [{ path: "../${M}", remote: "acme/${M}" }]\n`)
  // the instance's private folder: what a members' board shows, every field marked
  mkdirSync(join(repo, 'private', 'portal'), { recursive: true })
  writeFileSync(join(repo, 'private', 'portal', 'decisions.yaml'), `- { title: "${M} decision", text: "${M}", href: "https://example.org/${M}", votes: "${M}" }\n`)
  writeFileSync(join(repo, 'kms.yaml'), 'portal: { people: private/people.yaml }\n'); writeFileSync(join(repo, 'private', 'people.yaml'), `people:\n  - { handle: zed-handle, title: Zed Quillon, full_name: Zed Quillon, consent_status: unasked, roles: [] }\n`)
  // a members portal, its words marked
  writeFileSync(join(repo, 'portals', 'inside.yaml'), `portal: 2\nstarter: group\ntheme: plain\ncopy: { title: "${M} inside", headline: "${M} members only" }\nboards:\n  - kind: offer\n    source: { list: [{ title: A }] }\naudience: members\n`)
  // the network index: a group that asked not to be connected, a closed need, a record the commons keeps internal
  const ix = join(repo, 'index'); mkdirSync(join(ix, 'data'), { recursive: true })
  writeFileSync(join(ix, 'members.json'), JSON.stringify({ members: [{ name: 'Open Group', did: OPEN }, { name: `${M} Quiet`, did: QUIET, connect: false }] }))
  const db = new DatabaseSync(join(ix, 'data', 'index.sqlite'))
  db.exec('CREATE TABLE members (name TEXT, did TEXT, handle TEXT, pds TEXT); CREATE TABLE records (uri TEXT PRIMARY KEY, did TEXT, collection TEXT, rkey TEXT, record_json TEXT)')
  db.prepare('INSERT INTO members VALUES (?, ?, ?, ?)').run('Open Group', OPEN, null, 'https://pds.example')
  db.prepare('INSERT INTO members VALUES (?, ?, ?, ?)').run(`${M} Quiet`, QUIET, null, 'https://pds.example')
  let k = 0
  const rec = (did: string, collection: string, record: object) => db.prepare('INSERT INTO records VALUES (?, ?, ?, ?, ?)').run(`at://${did}/${collection}/${++k}`, did, collection, String(k), JSON.stringify(record))
  rec(QUIET, 'org.orgosnetwork.profile', { name: `${M} profile`, description: M })
  rec(QUIET, 'org.orgosnetwork.need', { title: `${M} need`, status: 'open', createdAt: '2026-11-25T00:00:00Z' })
  rec(QUIET, 'org.orgosnetwork.link', { subject: OPEN, relation: 'peerOf', network: M, createdAt: '2026-11-25T00:00:00Z' })
  rec(QUIET, 'xyz.example.kb.encyclopediaEntry', { title: `${M} note`, public_use: 'ok-with-caveat', domain: 'funding', createdAt: '2026-11-25T00:00:00Z' })
  rec(OPEN, 'org.orgosnetwork.need', { title: `${M} closed need`, status: 'closed', createdAt: '2026-11-24T00:00:00Z' })
  rec(OPEN, 'xyz.example.kb.encyclopediaEntry', { title: `${M} internal`, domain: 'funding', createdAt: '2026-11-24T00:00:00Z', public_use: 'internal' })
  rec(OPEN, 'xyz.example.kb.encyclopediaEntry', { title: 'A public note', public_use: 'ok-with-caveat', summary: M, domain: 'funding', createdAt: '2026-11-20T00:00:00Z', provenance: M, ai_assisted: M, contact: M })
  rec(OPEN, 'org.orgosnetwork.profile', { name: 'Open Group', description: 'We share.', membranes: [M], instance: `https://example.org/${M}` })
  db.close()
  // co-fund's dataset: reviewers, people, addresses and a draft pool, all marked
  writeFileSync(join(repo, 'dataset.json'), JSON.stringify({
    funders: [{ name: 'Public Fund', source: 'https://data.example/a.csv', retrieved_at: '2026-10-16', status: 'reviewed', reviewed_by: M, recipients: [M], graph: { M } }],
    pools: [{ name: `${M} draft pool`, status: 'draft' }, { name: 'Public Pool', status: 'reviewed', source: 'https://data.example/a.csv', retrieved_at: '2026-10-16', recipients: [{ name: M, amount_usd: 9 }], reviewed_by_name: M }],
    calls: { open: [{ title: 'Open call', url: 'https://grants.example', status: 'reviewed', reviewed_by_name: M, note: M }, { title: `${M} withdrawn call`, withdrawn_at: '2026-11-01' }] },
    people: [{ name: M }], routes: [{ payout: { address: M } }],
  }))
  return { repo, index: openIndex(ix, { leaveOff: { dids: [], sites: [] } }), funding: openFunding(join(repo, 'dataset.json')) }
}

/** A snapshot as the network tab writes one, with a marked field in every record: a group's own words and its private
 *  contact, an update's title and text, a note kept back, a note held, an address that is not a page. */
function reads() {
  const dir = mkdtempSync(join(tmpdir(), 'portal-hostile-reads-')), files: Record<string, string> = {}
  const put = (rel: string, body: object) => { const t = JSON.stringify(body); mkdirSync(join(dir, rel, '..'), { recursive: true }); writeFileSync(join(dir, rel), t); files[rel] = createHash('sha256').update(t).digest('hex') }
  const A = 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa', Q = 'did:plc:quietcertified0000000000'
  put('certified/groups.json', { groups: [
    { did: A, name: 'Seed Library', types: ['nonprofit'], place: { name: `${M} Street 1, Exampletown, Kenya`, lat: 1, lon: 35 }, short: { link: `https://certified.app/${A}` }, asPublished: { about: `${M} led by a person` }, publicEmail: M, legalName: M },
    { did: OFF, name: `${M} left off`, place: { name: 'Exampletown, Kenya' }, short: { link: 'https://certified.app/off' } },
    { did: 'did:plc:offbysite0000000000000', name: `${M} left off by its site`, site: 'https://www.left.example/about', short: { link: 'https://certified.app/offsite' } },
    { did: 'did:plc:nolink00000000000000000', name: `${M} no page`, types: [M], place: { name: M }, short: { link: 'javascript:1' }, asPublished: { about: M } },
  ] })
  put('certified/updates.json', { updates: [
    { did: A, short: { date: '2026-11-27T10:00:00Z', group: 'Seed Library', link: `https://certified.app/${A}/activity/1`, title: M }, title: M, text: M, on: [M], asPublished: { title: `${M} with a person`, text: M } },
    { did: Q, short: { date: '2026-11-28T10:00:00Z', group: `${M} left off`, link: `https://certified.app/${Q}/activity/2` }, asPublished: { title: M, text: M } },
  ] })
  put('libraries/seeds.json', { notes: [
    { publicUse: 'source-linked-unreviewed', maturity: 'reviewed', review: 'unreviewed', short: { date: '2026-11-22', group: 'Seeds Library', link: 'https://lib.example/2', title: 'Nobody reviewed this' }, asPublished: { title: M, summary: M }, author: M },
    { publicUse: 'reviewed-for-explanation', maturity: 'reviewed', short: { date: '2026-11-24', group: 'Seeds Library', link: 'https://lib.example/7', title: `${M}: a talk by QUILLON Zed` }, asPublished: { title: M } },
    { publicUse: 'internal', maturity: 'reviewed', short: { date: '2026-11-23', group: 'Seeds Library', link: 'https://lib.example/4', title: `${M} internal` }, asPublished: { title: M } },
    { publicUse: 'reviewed-for-explanation', maturity: 'held', short: { date: '2026-11-23', group: 'Seeds Library', link: 'https://lib.example/5', title: `${M} held` }, asPublished: { title: M } },
    { publicUse: 'reviewed-for-explanation', maturity: 'reviewed', short: { date: '2026-11-23', group: 'Seeds Library', link: `file:///${M}`, title: `${M} not a page` }, asPublished: { title: M } },
  ] })
  const kb = 'xyz.example.kb.resource', at = { createdAt: '2026-11-25T00:00:00Z', domain: 'funding' }, ok = { public_use: 'ok-with-caveat', ...at }
  put('records/notes.json', { collection: kb, records: [
    { uri: 'at://n/1', did: A, value: { title: `${M} no public_use`, ...at } }, { uri: 'at://n/2', did: A, value: { title: `${M} other spelling`, publicUse: 'internal', ...at } },
    { uri: 'at://n/3', did: A, value: { title: `${M} two that disagree`, publicUse: 'internal', ...ok } }, { uri: 'at://n/4', did: A, value: { title: `${M} held`, maturity: 'held', ...ok } },
    { uri: 'at://n/5', did: OFF, value: { title: `${M} left off`, ...ok } }, { uri: 'at://n/6', did: A, value: { title: `${M} with Zed Quillon`, ...ok } },
    { uri: 'at://n/7', did: A, value: { title: 'A public note', summary: M, text: M, ...ok } },
  ] })
  for (const c of ['org.hypercerts.claim.activity', 'app.bsky.actor.profile', 'app.bsky.feed.post', 'xyz.example.kb.person', 'index#topic']) put(`records/${c.replace(/\W/g, '-')}.json`, { collection: c, records: [{ uri: `at://o/${c}`, did: A, value: { title: `${M} ${c}`, name: M, displayName: M, text: M, summary: M, ...ok } }] })
  put('records/profile.json', { collection: 'app.certified.actor.organization', records: [{ uri: 'at://o/p', did: A, value: { displayName: 'Seed Library', description: M, shortDescription: M, longDescription: { value: M }, ...ok } }] })
  put('records/links.json', { collection: 'org.orgosnetwork.link', records: [{ uri: 'at://o/l', did: A, value: { subject: OFF, relation: 'peerOf', network: M, ...at } }] })
  put('records/org.hypercerts.context.attachment.json', { collection: 'org.hypercerts.context.attachment', records: [{ uri: `at://${A}/org.hypercerts.context.attachment/9`, did: A, value: { title: `${M} update title`, text: M, createdAt: '2026-11-25T00:00:00Z', public_use: 'ok-with-caveat' } }] })
  writeFileSync(join(dir, 'snapshot.json'), JSON.stringify({ readAt: new Date().toISOString(), accounts: [{ name: 'Seed Library', did: A }, { name: `${M} left off`, did: OFF }], files }))
  return openIndex(dir, { leaveOff: { dids: [OFF], sites: ['https://left.example/about'] } })
}

/** GitHub, plc.directory, a PDS and a calendar, answering as their public faces would: a private repository, an
 *  account with a closed need and a marked field, a calendar whose organiser is marked. No network is used. */
const ICS = ['BEGIN:VCALENDAR', 'BEGIN:VEVENT', 'SUMMARY:Network call', 'DTSTART:20991202T180000Z', `ORGANIZER:mailto:${M}`, `DESCRIPTION:${M}`, `LOCATION:${M}`, 'END:VEVENT', 'END:VCALENDAR'].join('\r\n')
const fetchFn = (async (url: string) => {
  const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status })
  if (url === 'https://api.github.com/repos/acme/secret') return json({ html_url: 'https://github.com/acme/secret', full_name: `acme/${M}`, private: true })
  if (url === `https://plc.directory/${ACCT}`) return json({ id: ACCT, alsoKnownAs: ['at://acct.example'], service: [{ id: '#atproto_pds', type: 'AtprotoPersonalDataServer', serviceEndpoint: 'https://pds.example' }] })
  if (url.includes('collection=org.orgosnetwork.profile')) return json({ records: [{ uri: `at://${ACCT}/org.orgosnetwork.profile/self`, value: { name: 'Account Group', membranes: [M] } }] })
  if (url.includes('collection=org.hypercerts.context.attachment')) return json({ records: [{ uri: `at://${ACCT}/org.hypercerts.context.attachment/1`, value: { title: `${M} led by a person`, summary: M, description: M, text: M, createdAt: '2026-11-25T00:00:00Z' } }] })
  if (url.startsWith('https://pds.example/xrpc/com.atproto.repo.listRecords')) return json({ records: [
    { uri: `at://${ACCT}/org.orgosnetwork.need/1`, value: { title: 'An open need', status: 'open', createdAt: '2026-11-22T00:00:00Z', contact: M, budget: M } },
    { uri: `at://${ACCT}/org.orgosnetwork.need/2`, value: { title: `${M} closed`, status: 'closed' } },
  ] })
  if (url === 'https://cal.example/a.ics') return new Response(ICS, { status: 200 })
  return new Response('', { status: 404 })
}) as unknown as typeof fetch

/** Each config names one private item, and some name it in two boards; `about` names it too. */
const CONFIGS: Record<string, string> = {
  development: `  - kind: standing\n    source: { development: secret-proj }\n  - kind: standing\n    heading: Again\n    source: { development: secret-proj }`,
  'members portal, with': `  - kind: with\n    source: { portals: [inside] }`,
  'members portal, cards': `  - kind: cards\n    source: { portals: [inside] }`,
  'private repository': `  - kind: build\n    source: { repository: acme/secret }`,
  'index, every board': ['members', 'map', 'asks', 'knows', 'notes', 'libraries', 'latest', 'cites'].map(k => `  - kind: ${k}\n    source: { index: { limit: 50 } }`).join('\n'),
  'index, the quiet group by name': ['networks', 'notes', 'asks', 'needs'].map(k => `  - kind: ${k}\n    source: { index: { member: "${QUIET}", limit: 50 } }`).join('\n'),
  'index, the quiet group\'s subject': `  - kind: notes\n    source: { index: { subject: funding, limit: 50 } }\n  - kind: libraries\n    source: { index: { subject: funding, limit: 50 } }`,
  account: `  - kind: needs\n    source: { account: { did: "${ACCT}", collection: org.orgosnetwork.need } }\n  - kind: notes\n    source: { account: { did: "${ACCT}", collection: org.orgosnetwork.need } }`,
  funding: ['funders', 'pools', 'calls'].map(s => `  - kind: pools\n    source: { funding: { show: ${s}, limit: 50 } }`).join('\n'),
  'certified, groups and updates': `  - kind: record\n    source: { certified: { show: updates } }\n  - kind: record\n    source: { certified: { show: groups } }\n  - kind: globe\n    source: { certified: { show: groups, limit: 300 } }`,
  'a library': `  - kind: collections\n    source: { library: { name: seeds } }`,
  'a members\' board beside a public one': `  - kind: links\n    source: { list: [{ title: Public }] }\n  - kind: list\n    layer: member\n    heading: "${M} heading"\n    lead: "${M} lead"\n    source: { members: decisions }\n  - kind: calls\n    layer: member\n    source: { members: decisions }`,
  'an update read from the account': `  - kind: notes\n    source: { account: { did: "${ACCT}", collection: org.hypercerts.context.attachment } }`,
  'through the index, every board of it': `${['members', 'map', 'asks', 'knows', 'notes', 'libraries', 'latest', 'networks'].map(k => `  - kind: ${k}\n    source: { index: { limit: 50 } }`).join('\n')}`,
  'an update through the index': `  - kind: notes\n    source: { index: { limit: 50 } }\n  - kind: latest\n    source: { index: { limit: 50 } }`,
  calendar: `  - kind: calendar\n    source: { calendar: "https://cal.example/a.ics" }\n  - kind: calls\n    source: { calendar: "https://cal.example/a.ics" }`,
}

/** The configs whose private item stops the build (a board depends on it); every other one builds with it dropped. */
const REFUSES: Record<string, string> = {
  'members portal, with': 'portals/inside.yaml is a members portal', 'members portal, cards': 'portals/inside.yaml is a members portal',
  'private repository': 'not a public repository',
}

describe('a hostile config cannot put a private item on a page', () => {
  for (const [name, boards] of Object.entries(CONFIGS)) {
    it(name, async () => {
      const { repo, index: graph, funding } = instance()
      const index = /^certified|^a library|through the index/.test(name) ? reads() : graph
      const text = `portal: 2\nstarter: network\nabout: "${/account/.test(name) ? ACCT : `project/${M}`}"\ntheme: plain\ncopy: { title: Hostile, headline: Every way the shape allows }\nboards:\n${boards}\n`
      const config = parseWallConfig(text, 'hostile')
      let model
      try { model = await buildWall(repo, config, { fetch: fetchFn, lookup: async () => ['93.184.216.34'], index, funding }) } catch (e) {
        // refused, for the reason it should be, and the message names no private value
        expect(REFUSES[name], `${name} was refused: ${(e as Error).message}`).toBeDefined()
        expect((e as Error).message).toContain(REFUSES[name])
        expect((e as Error).message).not.toContain(M)
        return
      }
      expect(REFUSES[name], `${name} should have been refused`).toBeUndefined()
      const out = JSON.stringify(model) + renderToString(createElement(WallPage, { model }))
      expect(out).not.toContain(M)
      // the subset property (§3.4, 4): everything on the page is something a source admitted
      for (const b of model.boards) { for (const i of b.items) expect(whyOf(i), `${name}: ${b.kind}`).toBeDefined(); if (b.standing) expect(whyOf(b.standing)).toBeDefined() }
    })
  }
})
