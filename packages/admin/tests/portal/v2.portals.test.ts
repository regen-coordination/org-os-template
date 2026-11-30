import { mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { whyOf } from '../../server/portal/v2/membrane.ts'
import { readPortals } from '../../server/portal/v2/sources/portals.ts'
import { mkdtempSync } from './made.ts'

const wall = (title: string, headline: string, extra = '') =>
  `portal: 2\nstarter: project\ntheme: plain\ncopy: { title: ${title}, headline: ${headline} }\nboards:\n  - kind: offer\n    source: { list: [{ title: A }] }\n${extra}`
function repo() {
  const r = mkdtempSync(join(tmpdir(), 'portal-portals-'))
  mkdirSync(join(r, 'portals'))
  const put = (n: string, t: string) => writeFileSync(join(r, 'portals', `${n}.yaml`), t)
  put('org-os', wall('org-os', 'A group runs from its files.'))
  put('co-fund', wall('co-fund', 'Funding a group can see.', 'publish: { target: github-pages, repo: a/b, url: "https://example.org/co-fund/" }\n'))
  put('network', wall('the org-os network', 'Groups that read each other.'))
  put('inside', wall('Inside', 'Members only.', 'audience: members\n'))
  put('old', 'centre: organization/river\n')
  return r
}

describe('the portals source', () => {
  it('reads the portals named, in that order, each a title, a line and where it is', () => {
    const items = readPortals(repo(), ['network', 'co-fund'], 'org-os')
    expect(items).toEqual([
      { title: 'the org-os network', text: 'Groups that read each other.', href: '../network/' },
      { title: 'co-fund', text: 'Funding a group can see.', href: 'https://example.org/co-fund/' },
    ])
    expect(items.map(whyOf)).toEqual(['a published portal', 'a published portal'])
  })
  it('a members portal is refused', () => expect(() => readPortals(repo(), ['inside'], 'org-os')).toThrow('portals/inside.yaml is a members portal'))
  it('a missing portal is refused', () => expect(() => readPortals(repo(), ['nobody'], 'org-os')).toThrow('portals/nobody.yaml: no such portal'))
  it('a portal of the old shape is refused', () => expect(() => readPortals(repo(), ['old'], 'org-os')).toThrow('portals/old.yaml is not a portal: 2 file'))
  it('a portal naming itself is refused', () => expect(() => readPortals(repo(), ['org-os'], 'org-os')).toThrow('names itself'))
  it('a portal named twice is refused', () => expect(() => readPortals(repo(), ['co-fund', 'co-fund'], 'org-os')).toThrow('twice'))
})
