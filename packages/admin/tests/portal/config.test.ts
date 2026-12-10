import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { PortalConfigError, listPortals, parsePortalConfig, readPortalConfig } from '../../server/portal/config.ts'
import { mkdtempSync } from './made.ts'

const FULL = `
centre: organization/reeds-hearthold-commons
include: { kinds: [project, call], ids: [project/x], depth: 2 }
exclude: { kinds: [idea], ids: [project/y] }
views: [board, network, funding, docs, participate]
board: { toggles: [docs, calls, funds] }
funding: { matching: [furrow-commons, willow] }
docs: { first: [organization/a, organization/b] }
audiences: { members: { publish: true }, public: { publish: false } }
copy: { title: T, headline: H, short: RHC, confirm: "Be sure.", sections: { fund: F }, leads: { who: L } }
publish: { host: cloudflare-pages, project: river-portal, branch: main, url: https://river-portal.pages.dev }
`

describe('parsePortalConfig', () => {
  it('parses the full shape', () => {
    const c = parsePortalConfig(FULL, 'rhc')
    expect(c.name).toBe('rhc')
    expect(c.settings).toEqual({
      name: 'rhc', centre: 'organization/reeds-hearthold-commons', short: 'RHC', confirm: 'Be sure.',
      views: ['board', 'network', 'funding', 'docs', 'participate'], board: { toggles: ['docs', 'calls', 'funds'] },
      funding: { matching: ['furrow-commons', 'willow'] }, docs: { first: ['organization/a', 'organization/b'] },
    })
    expect(c.scope).toEqual({ include: { kinds: ['project', 'call'], ids: ['project/x'], depth: 2 }, exclude: { kinds: ['idea'], ids: ['project/y'] } })
    expect(c.audiences.members.publish).toBe(true)
    expect(c.audiences.public.publish).toBe(false)
    expect(c.copy).toEqual({ title: 'T', headline: 'H', sections: { fund: 'F' }, leads: { who: 'L' } })
    expect(c.publish).toEqual({ host: 'cloudflare-pages', project: 'river-portal', branch: 'main', url: 'https://river-portal.pages.dev' })
  })

  it('fills defaults', () => {
    const c = parsePortalConfig('centre: organization/a', 'a')
    expect(c.settings.views).toEqual(['board', 'network', 'funding', 'docs', 'participate'])
    expect(c.audiences).toEqual({ members: { publish: false }, public: { publish: false } })
    expect(c.scope).toEqual({})
    expect(c.publish).toBeUndefined()
  })

  it.each([
    ['views: [board, map]', 'map'],
    ['board: { toggles: [people] }', 'people'],
    ['include: { kinds: [person] }', 'person'],
    ['include: { depth: -1 }', '-1'],
    ['centre: project/x', 'project/x'],
    ['colour: blue', 'colour'],
    ['publish: { host: netlify, project: p, branch: main, url: https://x.pages.dev }', 'netlify'],
    ['publish: { host: cloudflare-pages, project: p, branch: main, url: "http://x" }', 'http://x'],
    ['centre: [unclosed', 'YAML'],
    ['include: { ids: [person/x] }', 'person/x'],
    ['exclude: { ids: [project/a, people/y] }', 'people/y'],
    ['views: []', 'at least one view'],
    ['views: [docs, docs]', '"docs" more than once'],
  ])('names the file and the bad value: %s', (extra, bad) => {
    const text = extra.startsWith('centre:') ? extra : `centre: organization/a\n${extra}`
    expect(() => parsePortalConfig(text, 't')).toThrow(PortalConfigError)
    expect(() => parsePortalConfig(text, 't')).toThrow(/^portals\/t\.yaml: /)
    expect(() => parsePortalConfig(text, 't')).toThrow(bad)
  })

  it('takes every section id in copy', () => {
    const c = parsePortalConfig("centre: organization/a\ncopy: { sections: { network: Map }, leads: { network: 'Lead.' } }", 't')
    expect(c.copy.sections?.network).toBe('Map')
    expect(c.copy.leads?.network).toBe('Lead.')
  })

  it('takes copy.phrase, the accented words of the headline', () => {
    expect(parsePortalConfig("centre: organization/a\ncopy: { headline: 'What it knows, open to its peers.', phrase: open to its peers. }", 't').copy.phrase).toBe('open to its peers.')
  })

  it('carries its file label: portals/<name>.yaml, else the one given', () => {
    expect(parsePortalConfig('centre: organization/a', 'a').file).toBe('portals/a.yaml')
    expect(parsePortalConfig('centre: organization/a', 'a', 'elsewhere/a.yaml').file).toBe('elsewhere/a.yaml')
    expect(() => parsePortalConfig('centre: organization/a\nviews: []', 'a', 'elsewhere/a.yaml')).toThrow(/^elsewhere\/a\.yaml: views/)
  })

  it('takes include and exclude ids of every scope kind', () => {
    const ids = ['project', 'call', 'idea', 'opportunity', 'document', 'proposal', 'fund', 'organization'].map(k => `${k}/x`)
    expect(parsePortalConfig(`centre: organization/a\ninclude: { ids: [${ids.join(', ')}] }`, 't').scope.include?.ids).toEqual(ids)
  })

  it('requires a centre and a valid name', () => {
    expect(() => parsePortalConfig('views: [board]', 't')).toThrow(/portals\/t\.yaml: .*centre/)
    expect(() => parsePortalConfig('centre: organization/a', 'Bad Name')).toThrow(/Bad Name/)
  })
})

describe('listPortals / readPortalConfig', () => {
  it('lists and reads from portals/', () => {
    const dir = mkdtempSync(join(tmpdir(), 'portals-'))
    expect(listPortals(dir)).toEqual([])
    mkdirSync(join(dir, 'portals'))
    writeFileSync(join(dir, 'portals/b.yaml'), 'centre: organization/b\n')
    writeFileSync(join(dir, 'portals/a.yaml'), 'centre: organization/a\n')
    expect(listPortals(dir)).toEqual(['a', 'b'])
    expect(readPortalConfig(dir, 'a').settings.centre).toBe('organization/a')
    expect(() => readPortalConfig(dir, 'zzz')).toThrow('no such portal')
  })

  it.each(['RHC', '_draft'])('a file named %s.yaml is reported, not skipped or taken for the default', bad => {
    const dir = mkdtempSync(join(tmpdir(), 'portals-'))
    mkdirSync(join(dir, 'portals'))
    writeFileSync(join(dir, 'portals/a.yaml'), 'centre: organization/a\n')
    writeFileSync(join(dir, `portals/${bad}.yaml`), 'centre: organization/a\n')
    writeFileSync(join(dir, 'portals/notes.txt'), 'not read')
    expect(() => listPortals(dir)).toThrow(PortalConfigError)
    expect(() => listPortals(dir)).toThrow(`portals/${bad}.yaml: a portal's name must be lowercase letters, digits and hyphens`)
    expect(() => readPortalConfig(dir, bad)).toThrow(`portals/${bad}.yaml: a portal's name must be`)
    expect(readPortalConfig(dir, 'a').name).toBe('a')
  })

  it('only .yaml files are portals', () => {
    const dir = mkdtempSync(join(tmpdir(), 'portals-'))
    mkdirSync(join(dir, 'portals'))
    writeFileSync(join(dir, 'portals/a.yaml'), 'centre: organization/a\n')
    writeFileSync(join(dir, 'portals/B.yml'), 'centre: organization/b\n')
    writeFileSync(join(dir, 'portals/README.md'), '# portals\n')
    expect(listPortals(dir)).toEqual(['a'])
  })
})

const RC = `
centre: organization/reeds-cooperations
views: [projects, tooling, organisations]
skin: rc
people: none
gate: { organizations: consent }
deny: [Ada Lovelace, "@ada"]
allow: [{ text: Bloom, reason: a network name }]
links: [{ name: Forum, href: https://forum.example.org }]
mark: brand/orb.svg
limits: { line_warn_chars: 120, stale_months: 9, pass_months: 2 }
`

describe('parsePortalConfig: people-free branded portal keys', () => {
  it('parses every new key', () => {
    const c = parsePortalConfig(RC, 'rc-public')
    expect(c.settings.views).toEqual(['projects', 'tooling', 'organisations'])
    expect(c.settings.skin).toBe('rc')
    expect(c.settings.people).toBe('none')
    expect(c.settings.gate).toEqual({ organizations: 'consent' })
    expect(c.names).toEqual({ deny: ['Ada Lovelace', '@ada'], allow: [{ text: 'Bloom', reason: 'a network name' }] })
    expect(c.links).toEqual([{ name: 'Forum', href: 'https://forum.example.org' }])
    expect(c.mark).toBe('brand/orb.svg')
    expect(c.limits).toEqual({ lineWarnChars: 120, staleMonths: 9, passMonths: 2 })
  })
  it('defaults: limits 160/6/3, nothing else', () => {
    const c = parsePortalConfig('centre: organization/x', 'x')
    expect(c.limits).toEqual({ lineWarnChars: 160, staleMonths: 6, passMonths: 3 })
    expect(c.names).toEqual({ deny: [], allow: [] })
    expect(c.links).toEqual([])
    expect(c.mark).toBeUndefined()
    expect(c.settings.skin).toBeUndefined()
    expect(c.settings.people).toBeUndefined()
    expect(c.settings.gate).toBeUndefined()
    expect(c.settings.views).toEqual(['board', 'network', 'funding', 'docs', 'participate'])
  })
  const err = (extra: string, re: RegExp) => expect(() => parsePortalConfig(`centre: organization/x\n${extra}`, 'x')).toThrow(re)
  it('refuses bad values', () => {
    expect(() => parsePortalConfig('centre: organization/x\npeople: some', 'x')).toThrow(PortalConfigError)
    err('people: some', /people must be named or none/)
    err('skin: green', /skin/)
    err('links: [{name: Forum, href: "http://x"}]', /https/)
    err('mark: orb.png', /\.svg/)
    err('og_image: banner.gif', /\.jpg/)
    err('og_image: ../banner.jpg', /inside the repo/)
    err('og_image: /banner.jpg', /inside the repo/)
    expect(parsePortalConfig('centre: organization/x\nog_image: brand/banner.PNG', 'x').ogImage).toBe('brand/banner.PNG')
    err('allow: [{text: Bloom}]', /reason/)
    err('gate: { organizations: open }', /gate/)
    err('limits: { stale_months: 0 }', /stale_months/)
  })
  it('copy.description: a non-empty string, kept as written; an empty one is refused', () => {
    expect(parsePortalConfig('centre: organization/x\ncopy: { description: We connect networks. }', 'x').copy).toEqual({ description: 'We connect networks.' })
    err('copy: { description: "" }', /copy\.description must be a non-empty string/)
    err('copy: { description: [a] }', /copy\.description must be a non-empty string/)
  })
  it('the RHC config parses to what it parsed to before, plus the defaults of the new keys', () => {
    const c = parsePortalConfig(readFileSync(join(__dirname, '../fixtures/portal-rkc.yaml'), 'utf8'), 'rhc')
    expect(c).toEqual({
      file: 'portals/rhc.yaml', name: 'rhc',
      settings: {
        name: 'rhc', centre: 'organization/reeds-hearthold-commons', views: ['board', 'network', 'funding', 'docs', 'participate'],
        board: { toggles: ['docs', 'calls', 'funds'] }, funding: { matching: ['furrow-commons', 'willow'] },
        docs: { first: ['organization/reeds-hearthold-commons', 'organization/reeds-cooperations'] },
        short: 'RHC', confirm: 'Dashed = not yet confirmed. If it’s yours, tell whoever keeps this page in the RHC chat (or at the next sync) whether it’s right.',
      },
      scope: {}, audiences: { members: { publish: true }, public: { publish: false } }, copy: {},
      publish: { host: 'cloudflare-pages', project: 'test-commons-portal', branch: 'main', url: 'https://test-commons-portal.pages.dev' },
      names: { deny: [], allow: [] }, links: [], limits: { lineWarnChars: 160, staleMonths: 6, passMonths: 3 },
    })
  })
})
