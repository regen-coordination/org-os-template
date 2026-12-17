import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { buildPortalSite } from '../../server/portal/site.ts'
import { listFiles } from '@org-os/portals/site'
import { mkdtempSync } from './made.ts'

/** A LEAVE-OFF FAULT (17 Dec 2026), the Hub's side: a public build is given the keeper's list with or without an index,
 *  and a page that draws groups read from their pages is not built for the public without one. Every name is invented. */
const WALL = 'portal: 2\nstarter: network\ntheme: linen\ncopy: { title: Tidepool, headline: H. }\nleave_off: "https://tide.example/leave-off"\nboards:\n  - kind: networks\n    heading: Near us\n    source: { list: [{ title: Kelp Commons, href: "https://kelp.example", read: "2026-12-01" }, { title: Marsh Hall, href: "https://marsh.example", read: "2026-12-01" }] }\n'
function repo() {
  const r = mkdtempSync(join(tmpdir(), 'portal-lo-')); mkdirSync(join(r, 'portals'))
  writeFileSync(join(r, 'kms.yaml'), 'portal: { people: people.yaml }\n'); writeFileSync(join(r, 'people.yaml'), 'people: []\n')
  writeFileSync(join(r, 'portals', 'tide.yaml'), WALL)
  return r
}
const out = () => join(mkdtempSync(join(tmpdir(), 'portal-lo-o-')), 'o')
const app = () => mkdtempSync(join(tmpdir(), 'portal-lo-app-'))

describe('the Hub\'s build and the leave-off list with no index', () => {
  it('a group on the list given is left off: in no file of the build', async () => {
    const o = out()
    await buildPortalSite({ repo: repo(), name: 'tide', audience: 'public', appDist: app(), out: o, leaveOff: { dids: [], sites: ['https://marsh.example'] } })
    const all = listFiles(o).map(f => readFileSync(join(o, f), 'utf8')).join('\n')
    expect(all).toContain('Kelp Commons')
    expect(all).not.toContain('Marsh Hall')
  })
  it('with no list, a public build is refused and writes nothing; an empty list is a list; a preview is built', async () => {
    const r = repo(), o = out()
    await expect(buildPortalSite({ repo: r, name: 'tide', audience: 'public', appDist: app(), out: o })).rejects.toThrow('needs the list of who asked to be left off')
    expect(existsSync(o)).toBe(false)
    await expect(buildPortalSite({ repo: r, name: 'tide', audience: 'public', appDist: app(), out: out(), leaveOff: { dids: [], sites: [] } })).resolves.toBeDefined()
    await expect(buildPortalSite({ repo: r, name: 'tide', audience: 'public', preview: true, appDist: app(), out: out() })).resolves.toBeDefined()
  })
})
