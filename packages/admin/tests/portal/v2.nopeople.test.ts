import { mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Hono } from 'hono'
import { describe, expect, it } from 'vitest'
import { HttpError } from '../../server/errors.ts'
import { mountWalls } from '../../server/portal/v2/hubRoutes.ts'
import { dryRunWall } from '../../server/portal/v2/publishWall.ts'
import { mkdtempSync } from './made.ts'

/** 0.4.0, p7D's ruling on a Hub with no people file (16 Dec 2026): a preview draws as before and says on screen that nothing
 *  on it was checked for names; anything that leaves the Hub, of a page that draws words people wrote, is refused without
 *  one, in the portals command's sentence; an empty people file is a list. Every repository and note here is invented. */
const REPO = { private: false, html_url: 'https://github.com/example/kiln', full_name: 'example/kiln', description: 'A kiln for the commons', license: { spdx_id: 'MIT', name: 'MIT License' } }
const offline = (async (url: string) => {
  if (url === 'https://api.github.com/repos/example/kiln') return new Response(JSON.stringify(REPO), { status: 200 })
  return new Response('{}', { status: 404 })
}) as unknown as typeof fetch
const WALL = 'portal: 2\nstarter: project\ntheme: linen\npublish: { target: github-pages, repo: example/kiln-portal, url: "https://example.github.io/kiln-portal" }\ncopy: { title: Kiln, headline: "What the kiln makes." }\nboards:\n  - kind: build\n    heading: Its code\n    source: { repository: example/kiln }\n'
function instance(people?: string) {
  const repo = mkdtempSync(join(tmpdir(), 'portal-nopeople-'))
  mkdirSync(join(repo, 'portals'))
  writeFileSync(join(repo, 'portals', 'kiln.yaml'), WALL)
  if (people !== undefined) { writeFileSync(join(repo, 'kms.yaml'), 'portal:\n  people: people.yaml\n'); writeFileSync(join(repo, 'people.yaml'), people) }
  return repo
}
const app = (repo: string) => {
  const a = new Hono()
  a.onError((err, c) => c.json({ error: err.message }, err instanceof HttpError ? err.status as 400 : 500))
  mountWalls(a, { repo, appDist: mkdtempSync(join(tmpdir(), 'portal-app-')), fetch: offline, lookup: async () => ['93.184.216.34'] })
  return a
}
const SAID = 'Nothing on this preview was checked for names: this instance has no people file (kms.yaml portal.people). A build that leaves the Hub is refused until it has one; an empty file is a list.'

describe('a Hub with no people file', () => {
  it('a preview draws as before, and says on screen that nothing on it was checked for names', async () => {
    const html = await (await app(instance()).request('/api/walls/kiln/preview')).text()
    expect(html).toContain('>example/kiln<')
    expect(html).toContain(SAID)
  })
  it('a preview with a people file, even an empty one, says nothing of it', async () => {
    const html = await (await app(instance('people: []\n')).request('/api/walls/kiln/preview')).text()
    expect(html).toContain('>example/kiln<')
    expect(html).not.toContain(SAID)
  })
  it('a build that leaves the Hub is refused, in the portals command\'s sentence, and with an empty people file it is built', async () => {
    const none = instance(), out = mkdtempSync(join(tmpdir(), 'portal-nopeople-out-'))
    await expect(dryRunWall({ repo: none, name: 'kiln', appDist: out, out, fetch: offline, lookup: async () => ['93.184.216.34'] })).rejects.toThrow(/a board here draws notes or records people wrote \(repository\), and this build was given no names list to check them against: nothing is read\. Build with one; an empty list is a list/)
    const empty = instance('people: []\n'), out2 = mkdtempSync(join(tmpdir(), 'portal-nopeople-out-'))
    const staged = await dryRunWall({ repo: empty, name: 'kiln', appDist: out2, out: out2, fetch: offline, lookup: async () => ['93.184.216.34'] })
    expect(staged.total.files).toBeGreaterThan(0)
  })
})

/** 0.4.3, p7D's ruling 3 (19 Dec 2026, "THE GATE'S FAILURE, READ BY ME"): a preview of a page whose own account is named
 *  from its ordinary profile, on an instance with no people file, stays refused, and the refusal is true for every case
 *  and says what to add. With an empty people file it is drawn and named. Every account, host and note here is invented. */
const OWN = `did:plc:${'nopeopleordinary'.padEnd(24, 'a')}`
const ordinaryNet = (async (url: string) => {
  const u = new URL(url), say = (b: unknown) => new Response(JSON.stringify(b), { status: 200 })
  if (u.hostname === 'plc.directory') return say({ id: OWN, service: [{ id: '#atproto_pds', type: 'AtprotoPersonalDataServer', serviceEndpoint: 'https://pds.example.org' }] })
  if (u.pathname.endsWith('describeRepo')) return say({ did: OWN, collections: ['app.bsky.actor.profile', 'org.example.seeds.kb.resource'] })
  if (u.pathname.endsWith('getRecord')) return say({ uri: `at://${OWN}/app.bsky.actor.profile/self`, value: { displayName: 'Tidepool Gardens' } })
  const c = u.searchParams.get('collection') ?? ''
  if (c === 'org.example.seeds.kb.resource') return say({ records: [{ uri: `at://${OWN}/${c}/a`, value: { id: 'a', title: 'Note a', public_use: 'reviewed-for-explanation', maturity: 'reviewed', last_reviewed: '2026-11-20', domain: 'soil' } }] })
  return say({ records: [] })
}) as unknown as typeof fetch
function ordinaryInstance(people?: string) {
  const repo = mkdtempSync(join(tmpdir(), 'portal-nopeople-own-'))
  mkdirSync(join(repo, 'portals'))
  writeFileSync(join(repo, 'portals', 'tide.yaml'), `portal: 2\nstarter: group\nabout: "${OWN}"\ntheme: linen\ncopy: { title: Tide, headline: H. }\nboards:\n  - kind: notes\n    heading: Its notes\n    source: { account: { did: "${OWN}", limit: 5 } }\n`)
  if (people !== undefined) { writeFileSync(join(repo, 'kms.yaml'), 'portal:\n  people: people.yaml\n'); writeFileSync(join(repo, 'people.yaml'), people) }
  const a = new Hono()
  a.onError((err, c) => c.json({ error: err.message }, err instanceof HttpError ? err.status as 400 : 500))
  mountWalls(a, { repo, appDist: mkdtempSync(join(tmpdir(), 'portal-app-')), fetch: ordinaryNet, lookup: async () => ['93.184.216.34'] })
  return a
}
const NO_FILE = "a board here draws words people wrote (notes, or an account's display name), which are checked against this instance's people file (kms.yaml portal.people) before they are drawn, and it cannot be read: add the file; an empty one is a list of nobody."

describe('a preview of a page named from its account\'s ordinary profile, on a Hub with no people file (0.4.3, ruling 3)', () => {
  it('is refused, a 400 in a sentence that is true for it and says what to add, and the name is never said', async () => {
    const r = await ordinaryInstance().request('/api/walls/tide/preview')
    expect(r.status).toBe(400)
    const body = await r.text()
    expect(JSON.parse(body).error).toBe(NO_FILE)
    expect(body).not.toContain('Tidepool')
  })
  it('with an empty people file it is drawn, and named by the display name', async () => {
    const r = await ordinaryInstance('people: []\n').request('/api/walls/tide/preview')
    expect(r.status).toBe(200)
    expect(await r.text()).toContain('Tidepool Gardens')
  })
})
