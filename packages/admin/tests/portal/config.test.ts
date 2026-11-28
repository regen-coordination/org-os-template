import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { PortalConfigError, listPortals, parsePortalConfig, readPortalConfig } from '../../server/portal/config.ts'

const FULL = `
centre: organization/regen-knowledge-commons
include: { kinds: [project, call], ids: [project/x], depth: 2 }
exclude: { kinds: [idea], ids: [project/y] }
views: [board, network, funding, docs, participate]
board: { toggles: [docs, calls, funds] }
funding: { matching: [funding-commons, weave] }
docs: { first: [organization/a, organization/b] }
audiences: { members: { publish: true }, public: { publish: false } }
copy: { title: T, headline: H, short: RKC, confirm: "Be sure.", sections: { fund: F }, leads: { who: L } }
publish: { host: cloudflare-pages, project: river-portal, branch: main, url: https://river-portal.pages.dev }
`

describe('parsePortalConfig', () => {
  it('parses the full shape', () => {
    const c = parsePortalConfig(FULL, 'rkc')
    expect(c.name).toBe('rkc')
    expect(c.settings).toEqual({
      name: 'rkc', centre: 'organization/regen-knowledge-commons', short: 'RKC', confirm: 'Be sure.',
      views: ['board', 'network', 'funding', 'docs', 'participate'], board: { toggles: ['docs', 'calls', 'funds'] },
      funding: { matching: ['funding-commons', 'weave'] }, docs: { first: ['organization/a', 'organization/b'] },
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

  it.each(['RKC', '_draft'])('a file named %s.yaml is reported, not skipped or taken for the default', bad => {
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
