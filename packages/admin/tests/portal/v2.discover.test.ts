// Explore (LD-2026-077, as amended 10 Dec 2026): a public portal is a standard.site publication. Its file may say it is
// not listed and which page it began from; its built page says it is a portal, its starter and what it began from, so
// a reader can find it and show "Based on". Nothing here writes to an account: the record is only made, never sent.
// Every name and place is invented; every repository is a throwaway one under the temp directory.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { PortalConfigError } from '../../server/portal/config.ts'
import { buildPortalSite } from '../../server/portal/site.ts'
import { arrangementText } from '@org-os/portals/beginFrom'
import { parseWallConfig } from '@org-os/portals/shape'
import { discoverTags, PUBLICATION_URI, publicationOf, wellKnownPublication } from '@org-os/portals/discover'
import { mkdtempSync } from './made.ts'

const FROM = 'at://did:plc:aaaaaaaaaaaaaaaaaaaaaaaa/site.standard.publication/seed-library'
const file = (top = '', o: { audience?: string; publish?: boolean } = {}) =>
  `portal: 2\nstarter: group\ntheme: plain\ncopy: { title: Lower Valley Seed Circle, headline: "A seed library kept by its neighbours." }\nboards:\n  - kind: links\n    source: { list: [{ title: One, href: "https://example.org/1" }] }\n`
  + (o.publish === false ? '' : 'publish: { target: github-pages, repo: example/seed-circle, url: "https://example.org/seed-circle/" }\n')
  + `audience: ${o.audience ?? 'public'}\n${top}`
const parse = (t: string) => parseWallConfig(t, 'seed-circle')
const refused = (t: string, part: string) => { expect(() => parse(t)).toThrow(PortalConfigError); expect(() => parse(t)).toThrow(part) }

describe('the portal file: listed and began_from', () => {
  it('a portal is listed unless its file says not, and begins from nothing unless its file names a page', () => {
    const w = parse(file())
    expect(w.listed).toBeUndefined()
    expect(w.beganFrom).toBeUndefined()
    expect(parse(file('listed: false\n')).listed).toBe(false)
    expect(parse(file('listed: true\n')).listed).toBe(true)
  })

  it('began_from is a standard.site publication on an account, or an https page', () => {
    expect(parse(file(`began_from: "${FROM}"\n`)).beganFrom).toBe(FROM)
    expect(parse(file('began_from: "https://example.org/a-group/"\n')).beganFrom).toBe('https://example.org/a-group/')
  })

  it('refuses a listed that is not yes or no, and a began_from that is neither', () => {
    refused(file('listed: maybe\n'), 'listed')
    refused(file('began_from: "at://did:plc:aaaaaaaaaaaaaaaaaaaaaaaa/app.bsky.feed.post/1"\n'), 'began_from')
    refused(file('began_from: "http://example.org/a-group/"\n'), 'began_from')
    refused(file('began_from: a seed library\n'), 'began_from')
  })

  it('a portal does not begin from itself', () => {
    refused(file('began_from: "https://example.org/seed-circle/"\n'), 'itself')
  })

  it('a members\' portal is never listed and names nothing it began from: it has no record', () => {
    refused(file('listed: true\n', { audience: 'members' }), 'members')
    refused(file(`began_from: "${FROM}"\n`, { audience: 'members' }), 'members')
  })
})

describe('the portal file: where its own publication is', () => {
  const A = 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa', MINE = `at://${A}/site.standard.publication/3mabcdefghijk`
  it('is kept as its first publish wrote it, and is none until then', () => {
    expect(parse(file()).publication).toBeUndefined()
    expect(parse(file(`publication: "${MINE}"\nabout: "${A}"\n`)).publication).toBe(MINE)
  })
  it('refuses what is no publication, a key that is no TID, another account\'s, and a portal with none to have', () => {
    refused(file(`publication: "at://${A}/app.bsky.feed.post/3mabcdefghijk"\n`), 'publication'); refused(file(`publication: "${FROM}"\n`), 'own record')
    refused(file(`publication: "${MINE}"\nabout: "did:plc:bbbbbbbbbbbbbbbbbbbbbbbb"\n`), 'another account')
    refused(file(`publication: "${MINE}"\n`, { publish: false }), 'needs publish'); refused(file(`publication: "${MINE}"\n`, { audience: 'members' }), 'members')
    refused(file(`publication: "${MINE}"\nbegan_from: "${MINE}"\n`), 'itself')
  })
  it('a portal that begins from this one does not take it', () => {
    expect(arrangementText(parse(file(`publication: "${MINE}"\n`)), 'another').text).not.toContain('3mabcdefghijk')
  })
})

describe('the publication a public portal is', () => {
  it('is made from the file: its address, title and line, listed by default', () => {
    expect(publicationOf(parse(file()))).toEqual({
      $type: 'site.standard.publication',
      // the record keeps no trailing slash (standard.site; p7D, 16 Dec 2026)
      url: 'https://example.org/seed-circle',
      name: 'Lower Valley Seed Circle',
      description: 'A seed library kept by its neighbours.',
      preferences: { showInDiscover: true },
    })
  })

  it('a file that says listed: false makes a publication readers are asked not to show', () => {
    expect(publicationOf(parse(file('listed: false\n')))?.preferences).toEqual({ showInDiscover: false })
  })

  it('there is none without an address to publish at, and none for a members\' portal', () => {
    expect(publicationOf(parse(file('', { publish: false })))).toBeNull()
    expect(publicationOf(parse(file('', { audience: 'members' })))).toBeNull()
  })

  it('the well-known file holds the record\'s address, and only a publication\'s', () => {
    expect(PUBLICATION_URI.test(FROM)).toBe(true)
    expect(wellKnownPublication(FROM)).toBe(FROM)
    expect(() => wellKnownPublication('at://did:plc:aaaaaaaaaaaaaaaaaaaaaaaa/app.bsky.feed.post/1')).toThrow()
    expect(() => wellKnownPublication('https://example.org/')).toThrow()
  })
})

describe('the page says it is a portal', () => {
  it('names portals as its maker and its starter; what it began from only when the file says', () => {
    expect(discoverTags(parse(file()))).toEqual(['<meta name="generator" content="portals 0.4.7" />', '<meta name="portals:starter" content="group" />'])
    expect(discoverTags(parse(file(`began_from: "${FROM}"\n`)))).toContain(`<meta name="portals:began-from" content="${FROM}" />`)
  })

  const offline = (() => { throw new Error('no fetch') }) as unknown as typeof fetch
  function site(t: string) {
    const repo = mkdtempSync(join(tmpdir(), 'portal-dr-')), appDist = mkdtempSync(join(tmpdir(), 'portal-dd-'))
    mkdirSync(join(repo, 'portals')); writeFileSync(join(repo, 'portals', 'seed-circle.yaml'), t)
    writeFileSync(join(appDist, 'index.html'), '<!doctype html><html lang="en"><head><title>x</title></head><body><div id="root"></div></body></html>')
    return { repo, name: 'seed-circle', appDist, out: join(mkdtempSync(join(tmpdir(), 'portal-do-')), 'o'), fetch: offline }
  }
  const head = (out: string) => /<head>([\s\S]*?)<\/head>/.exec(readFileSync(join(out, 'site', 'portal.html'), 'utf8'))![1]!

  it('a public build carries the lines in its head', async () => {
    const o = site(file(`began_from: "${FROM}"\n`)); await buildPortalSite({ ...o, audience: 'public' })
    const h = head(o.out)
    expect(h).toContain('<meta name="generator" content="portals 0.4.7" />')
    expect(h).toContain('<meta name="portals:starter" content="group" />')
    expect(h).toContain(`<meta name="portals:began-from" content="${FROM}" />`)
    expect(h.match(/name="generator"/g)).toHaveLength(1)
  })

  it('a preview carries none of them: it is never listed', async () => {
    const o = site(file()); await buildPortalSite({ ...o, audience: 'public', preview: true })
    expect(head(o.out)).not.toMatch(/generator|portals:/)
  })
})
