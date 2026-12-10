// Begin from (LD-2026-077 point 6): a new portal takes another's arrangement (its starter, look, boards in their order
// and their titles) and never its content: no line, item, address, account or words of the other group's. Every name
// and place is invented; every repository is a throwaway one under the temp directory.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parseNewArgs } from '../../scripts/portal.ts'
import { arrangementText, beginFrom } from '../../server/portal/v2/beginFrom.ts'
import { parseWallConfig } from '../../server/portal/v2/shape.ts'
import { mkdtempSync } from './made.ts'

const THEIRS = 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa'
const FROM = `${'at://'}${THEIRS}/site.standard.publication/seed-library`
const SEED = `portal: 2
starter: group
about: "${THEIRS}"
theme: meadow
mode: dark
copy: { title: Lower Valley Seed Library, eyebrow: "A seed library · since 2019", headline: "Seeds kept by the neighbours who grow them." }
boards:
  - kind: collections
    heading: What it keeps
    lead: "Our notes on the valley's beans."
    source: { library: { name: valley-beans, limit: 40 } }
  - kind: needs
    heading: What it needs
    lead: Jars and a fridge.
    source: { index: { member: "${THEIRS}" } }
  - kind: calls
    heading: Come by
    way: Visit on Saturdays
    source:
      list:
        - { title: "Saturday swap at the old mill", date: 2026-12-12, href: "https://example.org/lower-valley/swap" }
  - kind: calendar
    source: { calendar: "https://example.org/lower-valley/days.ics" }
  - kind: facts
    heading: Its own words
    source: { account: { did: "${THEIRS}", collection: app.certified.actor.organization, limit: 5 } }
  - kind: list
    layer: member
    heading: For members
    locked: "Members read the seed ledger here."
    source: { members: members }
publish: { target: github-pages, repo: lower-valley/seed-library, url: "https://example.org/lower-valley/" }
audience: public
leave_off: "https://example.org/lower-valley/leave-off"
test_accounts: ["${THEIRS}"]
`

describe('begin from another portal', () => {
  const from = parseWallConfig(SEED, 'seed-library')

  it('keeps the starter, the look and the boards in their order, with their titles', () => {
    const { text } = arrangementText(from, 'river-seeds')
    const w = parseWallConfig(text, 'river-seeds')
    expect(w.starter).toBe('group')
    expect(w.theme).toBe('meadow')
    expect(w.mode).toBe('dark')
    expect(w.boards.map(b => b.kind)).toEqual(['collections', 'needs', 'calls', 'calendar', 'facts', 'list'])
    expect(w.boards.map(b => b.heading)).toEqual(['What it keeps', 'What it needs', 'Come by', undefined, 'Its own words', 'For members'])
    expect(w.boards[5]!.layer).toBe('member')
    expect(w.audience).toBe('public')
  })

  it('takes nothing of theirs: no words, items, addresses or accounts', () => {
    const { text } = arrangementText(from, 'river-seeds')
    for (const theirs of ['Lower Valley', 'since 2019', 'Seeds kept', 'valley-beans', 'beans', 'Jars', 'Saturday', 'old mill', 'example.org/lower-valley', 'days.ics', 'seed ledger', THEIRS, 'lower-valley/seed-library', 'leave-off', 'Visit on'])
      expect(text, theirs).not.toContain(theirs)
    const w = parseWallConfig(text, 'river-seeds')
    expect(w.copy.title).toBe('river-seeds')
    expect(w.about).toBe('did:plc:yourgroupsdid')
    expect(w.publish).toBeUndefined()
    expect(w.leaveOff).toBeUndefined()
    expect(w.testAccounts).toBeUndefined()
    expect(w.boards.every(b => b.lead === undefined && b.way === undefined)).toBe(true)
  })

  it('every source points at the new group, as a starter would', () => {
    const w = parseWallConfig(arrangementText(from, 'river-seeds').text, 'river-seeds')
    const [collections, needs, calls, calendar, facts, members] = w.boards.map(b => b.source)
    expect(collections).toEqual({ library: { own: true, limit: 40 } })
    expect(needs).toMatchObject({ index: { member: 'did:plc:yourgroupsdid' } })
    expect(calls).toEqual({ list: [{ title: 'Your first item', text: 'Say it in your own words.' }] })
    expect(calendar).toEqual({ calendar: 'https://example.org/your-calendar.ics' })
    expect(facts).toEqual({ account: { did: 'did:plc:yourgroupsdid', collection: 'app.certified.actor.organization', limit: 5 } })
    expect(members).toEqual({ members: 'members' })
  })

  it('names the page it began from, when it is given', () => {
    expect(parseWallConfig(arrangementText(from, 'river-seeds', FROM).text, 'river-seeds').beganFrom).toBe(FROM)
    expect(parseWallConfig(arrangementText(from, 'river-seeds').text, 'river-seeds').beganFrom).toBeUndefined()
  })

  it('leaves out a board that reads the other group\'s own space, and says so', () => {
    const spaced = SEED.replace('  - kind: list\n    layer: member', `  - kind: links\n    layer: member\n    heading: Working notes\n    locked: Members only.\n    source: { space: { address: "at:space/${THEIRS}/app.example.space.group/main", collection: org.orgosnetwork.need, limit: 10 } }\n  - kind: list\n    layer: member`)
    const { text, left } = arrangementText(parseWallConfig(spaced, 'seed-library'), 'river-seeds')
    expect(text).not.toContain('at:space')
    expect(parseWallConfig(text, 'river-seeds').boards.map(b => b.heading)).not.toContain('Working notes')
    expect(left).toEqual(['"Working notes" reads the other group\'s own space: left out'])
  })

  it('writes the file once, never over a portal, and only under a name a portal can have', () => {
    const repo = mkdtempSync(join(tmpdir(), 'portal-bf-'))
    const r = beginFrom(repo, 'river-seeds', SEED, 'seed-library', FROM)
    expect(r.path).toBe('portals/river-seeds.yaml')
    expect(readFileSync(join(repo, r.path), 'utf8')).toMatch(/^# Everything in this file is published with the portal/m)
    expect(() => beginFrom(repo, 'river-seeds', SEED, 'seed-library')).toThrow('already there')
    expect(() => beginFrom(repo, 'River Seeds', SEED, 'seed-library')).toThrow('lowercase')
    mkdirSync(join(repo, 'x')); writeFileSync(join(repo, 'x', 'not.yaml'), 'portal: 1\n')
    expect(() => beginFrom(repo, 'other', readFileSync(join(repo, 'x', 'not.yaml'), 'utf8'), 'not')).toThrow()
  })
})

describe('begin from any starter', () => {
  it('a portal begun from each of the five starters reads', () => {
    for (const s of ['project', 'group', 'network', 'shelf', 'library']) {
      const starterFile = readFileSync(new URL(`../../server/portal/v2/starters/${s}.yaml`, import.meta.url), 'utf8').replaceAll('{{name}}', 'theirs')
      const { text } = arrangementText(parseWallConfig(starterFile, 'theirs'), 'mine', FROM)
      const w = parseWallConfig(text, 'mine')
      expect(w.starter, s).toBe(s)
      expect(w.beganFrom, s).toBe(FROM)
    }
  })
})

describe('portal new --from', () => {
  it('takes a portal file to begin from, and the page it began from', () => {
    expect(parseNewArgs(['river-seeds', '--from', 'their.yaml', '--began-from', FROM, '--repo', '/r'])).toEqual({ command: 'new', name: 'river-seeds', from: 'their.yaml', beganFrom: FROM, repo: '/r' })
  })
  it('refuses a starter and a portal to begin from together, and a began-from alone', () => {
    expect(() => parseNewArgs(['x', '--starter', 'group', '--from', 'their.yaml'])).toThrow('either')
    expect(() => parseNewArgs(['x', '--starter', 'group', '--began-from', FROM])).toThrow('--from')
  })
})
