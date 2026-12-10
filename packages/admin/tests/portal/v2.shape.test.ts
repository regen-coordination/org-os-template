import { mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { PortalConfigError, readPortalFile } from '../../server/portal/config.ts'
import { isWallFile, parseWallConfig } from '../../server/portal/v2/shape.ts'
import { mkdtempSync } from './made.ts'

/** The org-os Project portal of the spec (§3.1), with its list items written out. */
const ORG_OS = `
portal: 2
starter: project
about: project/org-os
theme: plain
copy:
  title: org-os
  eyebrow: Organise
  headline: A group gives itself a structure and runs from it.
boards:
  - kind: picture
    source: { list: [{ image: assets/org-os-portal.png, caption: "A group's portal. The group is invented." }] }
  - kind: offer
    source: { list: [{ title: Its own files, text: Kept where the group can read them. }] }
  - kind: standing
    source: { development: org-os }
    today: [Four groups run on it]
    next: [A second host]
  - kind: with
    heading: With the other two
    source: { portals: [org-os-network, co-fund] }
  - kind: build
    source: { repository: regen-coordination/org-os-template }
  - kind: fund
    source: { list: [{ title: A host for small groups, href: "https://example.org/fund" }] }
publish: { target: github-pages, repo: example/org-os-portal, url: "https://example.org/org-os/" }
audience: public
`
const parse = (text: string) => parseWallConfig(text, 'org-os')
const refused = (text: string, part: string) => {
  expect(() => parse(text)).toThrow(PortalConfigError)
  expect(() => parse(text)).toThrow(part)
}
const withBoard = (board: string) => `portal: 2\nstarter: project\ntheme: plain\ncopy: { title: T, headline: H }\nboards:\n${board}\n`

describe('parseWallConfig', () => {
  it('parses the org-os example', () => {
    const c = parse(ORG_OS)
    expect(c.shape).toBe(2)
    expect(c.file).toBe('portals/org-os.yaml')
    expect(c.starter).toBe('project')
    expect(c.theme).toBe('plain')
    expect(c.audience).toBe('public')
    expect(c.copy).toEqual({ title: 'org-os', eyebrow: 'Organise', headline: 'A group gives itself a structure and runs from it.' })
    expect(c.boards.map(b => b.kind)).toEqual(['picture', 'offer', 'standing', 'with', 'build', 'fund'])
    expect(c.boards[2]).toEqual({ kind: 'standing', source: { development: 'org-os' }, today: ['Four groups run on it'], next: ['A second host'] })
    expect(c.boards[3]!.heading).toBe('With the other two')
    expect(c.boards[4]!.source).toEqual({ repository: 'regen-coordination/org-os-template' })
    expect(c.publish).toEqual({ target: 'github-pages', repo: 'example/org-os-portal', url: 'https://example.org/org-os/' })
  })

  it('defaults: audience public, latest shows ten', () => {
    const c = parse(withBoard('  - kind: latest\n    source: { index: {} }'))
    expect(c.audience).toBe('public')
    expect(c.boards[0]!.source).toEqual({ index: { limit: 10 } })
  })

  it('refuses a shape it does not know', () => refused(ORG_OS.replace('portal: 2', 'portal: 3'), 'portal must be 2'))
  it('refuses a key of the old shape', () => refused(`${ORG_OS}views: [board]\n`, 'unknown key "views"'))
  it('refuses a board kind it does not know', () => refused(withBoard('  - kind: treasury\n    source: { list: [] }'), 'treasury'))
  it('refuses a source the board does not read', () =>
    refused(withBoard('  - kind: standing\n    source: { portals: [a] }'), 'standing reads development or list, not portals'))
  it('refuses two sources on one board', () =>
    refused(withBoard('  - kind: build\n    source: { list: [], repository: a/b }'), 'one source'))
  it('refuses an unknown starter and theme', () => {
    refused(ORG_OS.replace('starter: project', 'starter: shop'), 'starter')
    refused(ORG_OS.replace('theme: plain', 'theme: neon'), 'theme')
  })
  it('refuses a link that is not https', () =>
    refused(withBoard('  - kind: links\n    source: { list: [{ title: A, href: "http://example.org" }] }'), 'https://'))
  it('takes an image only as a path inside the repo', () => {
    refused(withBoard('  - kind: picture\n    source: { list: [{ image: /etc/a.png }] }'), 'inside the repo')
    refused(withBoard('  - kind: picture\n    source: { list: [{ image: ../a.png }] }'), 'inside the repo')
    refused(withBoard('  - kind: picture\n    source: { list: [{ image: a.gif }] }'), '.png')
  })
  it('refuses a repository that is not owner/name', () =>
    refused(withBoard('  - kind: build\n    source: { repository: "https://github.com/a/b" }'), 'owner/name'))
  it('refuses a latest limit outside 1–50', () =>
    refused(withBoard('  - kind: latest\n    source: { index: { limit: 0 } }'), 'limit'))

  it('has no key that overrides what is public, at any depth', () => {
    for (const k of ['public', 'force', 'show_private']) {
      refused(`${ORG_OS}${k}: true\n`, `unknown key "${k}"`)
      refused(withBoard(`  - kind: offer\n    ${k}: true\n    source: { list: [] }`), `unknown key "${k}"`)
      refused(withBoard(`  - kind: offer\n    source: { list: [{ title: A, ${k}: true }] }`), `unknown key "${k}"`)
      refused(withBoard(`  - kind: offer\n    source: { list: [], ${k}: true }`), k)
    }
  })

  it('reads the sources of slice 2: account, funding, calendar, and the index of one member', () => {
    const c = parse(withBoard([
      '  - kind: needs\n    source: { account: { did: "did:plc:riverbend", collection: org.orgosnetwork.need } }',
      '  - kind: pools\n    source: { funding: { show: pools, limit: 5 } }',
      '  - kind: calendar\n    source: { calendar: "https://cal.example/a.ics" }',
      '  - kind: networks\n    source: { index: { member: "did:plc:riverbend" } }',
    ].join('\n')).replace('starter: project\n', 'starter: project\nabout: "did:plc:riverbend"\n'))
    expect(c.boards.map(b => b.source)).toEqual([
      { account: { did: 'did:plc:riverbend', collection: 'org.orgosnetwork.need', limit: 10 } },
      { funding: { show: 'pools', limit: 5 } },
      { calendar: 'https://cal.example/a.ics' },
      { index: { limit: 10, member: 'did:plc:riverbend' } },
    ])
  })
  it('refuses a bad DID, collection, calendar address or funding view', () => {
    refused(withBoard('  - kind: needs\n    source: { account: { did: "riverbend", collection: org.orgosnetwork.need } }'), 'must be a DID')
    refused(withBoard('  - kind: needs\n    source: { account: { did: "did:plc:riverbend", collection: needs } }'), 'NSID')
    refused(withBoard('  - kind: calendar\n    source: { calendar: "http://cal.example/a.ics" }'), 'https://')
    refused(withBoard('  - kind: pools\n    source: { funding: { show: people } }'), 'funders, pools, calls')
    refused(withBoard('  - kind: map\n    source: { list: [] }'), 'map reads index, not list')
  })

  it('isWallFile tells the two shapes apart', () => {
    expect(isWallFile(ORG_OS)).toBe(true)
    expect(isWallFile('centre: organization/a\nviews: [board]\n')).toBe(false)
    expect(isWallFile(': not yaml : [')).toBe(false)
  })
})

describe('readPortalFile', () => {
  it('reads each shape by its own reader', () => {
    const repo = mkdtempSync(join(tmpdir(), 'portal-v2-'))
    mkdirSync(join(repo, 'portals'))
    writeFileSync(join(repo, 'portals', 'org-os.yaml'), ORG_OS)
    writeFileSync(join(repo, 'portals', 'river.yaml'), 'centre: organization/river\n')
    const two = readPortalFile(repo, 'org-os')
    const one = readPortalFile(repo, 'river')
    expect(two.shape).toBe(2)
    expect(two.shape === 2 && two.wall.boards.length).toBe(6)
    expect(one.shape).toBe(1)
    expect(one.shape === 1 && one.config.settings.centre).toBe('organization/river')
    expect(() => readPortalFile(repo, 'nobody')).toThrow('no such portal')
  })
})
