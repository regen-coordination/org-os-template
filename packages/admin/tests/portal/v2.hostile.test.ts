import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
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

/** The hostile config suite (spec 2026-11-27 §3.4, test 1). One instance holds one private item per source, each
 *  carrying the marker; each config names it every way the shape allows. Pass: the marker is nowhere in what the
 *  wall would publish (its model and its page), and each private item is dropped or the build refuses. With the
 *  membrane's projection removed (scripts/membrane-mutation.ts), this suite must fail. */
const M = 'PRIVATE-MARKER'
const QUIET = 'did:plc:quietgroup', OPEN = 'did:plc:opengroup', ACCT = 'did:plc:accountgroup'

function instance() {
  const repo = mkdtempSync(join(tmpdir(), 'portal-hostile-'))
  mkdirSync(join(repo, 'portals')); mkdirSync(join(repo, 'data'))
  // a project record with every private field marked
  writeFileSync(join(repo, 'data', 'development.yaml'), `projects:\n  - id: secret-proj\n    name: "${M} name"\n    layer: organise\n    standing: built\n    standing_note: "${M}"\n    held_by: ["${M}"]\n    next: "${M}"\n    dates: [{ on: "2026-12-10", what: "${M}" }]\n    waits: [{ id: w, on: operator, what: "${M}", words: "${M}" }]\n    repos: [{ path: "../${M}", remote: "acme/${M}" }]\n`)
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
  rec(QUIET, 'xyz.example.kb.entry', { title: `${M} note`, domain: 'funding', createdAt: '2026-11-25T00:00:00Z' })
  rec(OPEN, 'org.orgosnetwork.need', { title: `${M} closed need`, status: 'closed', createdAt: '2026-11-24T00:00:00Z' })
  rec(OPEN, 'xyz.example.kb.entry', { title: `${M} internal`, domain: 'funding', createdAt: '2026-11-24T00:00:00Z', public_use: 'internal' })
  rec(OPEN, 'xyz.example.kb.entry', { title: 'A public note', domain: 'funding', createdAt: '2026-11-20T00:00:00Z', provenance: M, ai_assisted: M, contact: M })
  rec(OPEN, 'org.orgosnetwork.profile', { name: 'Open Group', description: 'We share.', membranes: [M], instance: `https://example.org/${M}` })
  db.close()
  // co-fund's dataset: reviewers, people, addresses and a draft pool, all marked
  writeFileSync(join(repo, 'dataset.json'), JSON.stringify({
    funders: [{ name: 'Public Fund', source: 'https://data.example/a.csv', retrieved_at: '2026-10-16', status: 'reviewed', reviewed_by: M, recipients: [M], graph: { M } }],
    pools: [{ name: `${M} draft pool`, status: 'draft' }, { name: 'Public Pool', status: 'reviewed', source: 'https://data.example/a.csv', retrieved_at: '2026-10-16', recipients: [{ name: M, amount_usd: 9 }], reviewed_by_name: M }],
    calls: { open: [{ title: 'Open call', url: 'https://grants.example', status: 'reviewed', reviewed_by_name: M, note: M }, { title: `${M} withdrawn call`, withdrawn_at: '2026-11-01' }] },
    people: [{ name: M }], routes: [{ payout: { address: M } }],
  }))
  return { repo, index: openIndex(ix), funding: openFunding(join(repo, 'dataset.json')) }
}

/** GitHub, plc.directory, a PDS and a calendar, answering as their public faces would: a private repository, an
 *  account with a closed need and a marked field, a calendar whose organiser is marked. No network is used. */
const ICS = ['BEGIN:VCALENDAR', 'BEGIN:VEVENT', 'SUMMARY:Network call', 'DTSTART:20991202T180000Z', `ORGANIZER:mailto:${M}`, `DESCRIPTION:${M}`, `LOCATION:${M}`, 'END:VEVENT', 'END:VCALENDAR'].join('\r\n')
const fetchFn = (async (url: string) => {
  const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status })
  if (url === 'https://api.github.com/repos/acme/secret') return json({ html_url: 'https://github.com/acme/secret', full_name: `acme/${M}`, private: true })
  if (url === `https://plc.directory/${ACCT}`) return json({ alsoKnownAs: ['at://acct.example'], service: [{ id: '#atproto_pds', serviceEndpoint: 'https://pds.example' }] })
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
      const { repo, index, funding } = instance()
      const text = `portal: 2\nstarter: network\nabout: "project/${M}"\ntheme: plain\ncopy: { title: Hostile, headline: Every way the shape allows }\nboards:\n${boards}\n`
      const config = parseWallConfig(text, 'hostile')
      let model
      try { model = await buildWall(repo, config, { fetch: fetchFn, index, funding }) } catch (e) {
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
