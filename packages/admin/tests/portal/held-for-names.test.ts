/** VALIDATE IS RED ON 230dac2e (p7D): since lead A kms reads names in every string of what goes out, so an entry naming
 *  somebody on the people list is kept back before the portal's model is made. A people-free portal must still refuse its
 *  build for it (site.test.ts holds that); here: the model counts it (heldForNames, not a key: never drawn or written) and
 *  carries none of it. Invented names only. */
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildPortalModel } from '../../server/portal/build.ts'
import { parsePortalConfig } from '../../server/portal/config.ts'
import { makeRcInstance, makeVendor, RC_PORTAL, PORTAL_NOW, type PortalInstance } from './fixture.ts'

let vendor: { dir: string; cleanup: () => void }, instance: PortalInstance
beforeAll(() => { vendor = makeVendor() })
afterAll(() => { instance?.cleanup(); vendor?.cleanup() })

describe('a people-free model and an entry the people list keeps back', () => {
  it('counts it, and neither draws nor carries it', async () => {
    instance = makeRcInstance(vendor.dir)
    const f = join(instance.dir, 'data', 'kb', 'project.yaml')
    writeFileSync(f, readFileSync(f, 'utf8').replace('The first project, a tool built here.', 'Built by Ana Example, with a yes.'))
    const model = await buildPortalModel(instance.dir, { view: 'public', now: PORTAL_NOW, portal: parsePortalConfig(RC_PORTAL, 'rc') })
    expect((model as { heldForNames?: number }).heldForNames).toBe(1)
    const json = JSON.stringify(model)
    expect(json).not.toMatch(/Ana Example|Built by/)
    expect(json).not.toContain('heldForNames')
  })
})

// HELD ENTRIES IN A PORTAL BUILD, RULED (p7D): the portal's names.allow/deny go to the one matcher; what is still held
// refuses every public site build, people-free or not (by path, else by count); nothing held is ever written; the Hub's
// /api/portal says the count.
import { existsSync, mkdirSync } from 'node:fs'
import { mkdtempSync } from './made.ts'
import { tmpdir } from 'node:os'
import { Hono } from 'hono'
import { buildPortalSite } from '../../server/portal/site.ts'
import { mountPortal } from '../../server/portal/routes.ts'
import { SanitiseError } from '../../server/portal/sanitise.ts'

const WITH_PEOPLE = RC_PORTAL.replace('people: none\n', '')
const ALLOW_BOTH = 'allow: [{ text: Ana Example, reason: said yes }, { text: Brin Lead-B2, reason: said yes }]\n'
const rc = (line: string, portal: string, never: string[] = []) => {
  instance?.cleanup(); instance = makeRcInstance(vendor.dir)
  const f = join(instance.dir, 'data', 'kb', 'project.yaml')
  writeFileSync(f, readFileSync(f, 'utf8').replace('The first project, a tool built here.', line))
  writeFileSync(join(instance.dir, 'portals', 'rc.yaml'), portal)
  if (never.length) { const p = join(instance.dir, 'data', 'private', 'people.yaml'); writeFileSync(p, `${readFileSync(p, 'utf8')}never: [${never.join(', ')}]\n`) }
  return instance.dir
}
const fakeApp = () => { const d = mkdtempSync(join(tmpdir(), 'held-app-')); writeFileSync(join(d, 'index.html'), '<html>app<div id="root"></div></html>'); mkdirSync(join(d, 'assets')); writeFileSync(join(d, 'assets', 'a.js'), 'x'); return d }
const site = async (repo: string) => { const out = join(mkdtempSync(join(tmpdir(), 'held-out-')), 'site'); const err = await buildPortalSite({ repo, name: 'rc', audience: 'public', appDist: fakeApp(), out, now: PORTAL_NOW }).then(() => null, e => e as Error); return { err, out } }

describe('held entries in a portal build', () => {
  it('a name the portal allows is not held, and is drawn', async () => {
    const repo = rc('Built by Ana Example, with a yes.', WITH_PEOPLE + ALLOW_BOTH)
    const model = await buildPortalModel(repo, { view: 'public', now: PORTAL_NOW, portal: 'rc' })
    expect((model as { heldForNames?: number }).heldForNames).toBe(0)
    expect(JSON.stringify(model)).toContain('Built by Ana Example')
  })
  it('a portal with people: what the list keeps back refuses the build, and the report names every entry hit', async () => {
    const { err, out } = await site(rc('Built by Ana Example, with a yes.', WITH_PEOPLE))
    expect(err).toBeInstanceOf(Error)
    expect(err!.message).toMatch(/a person's name in .*entries 1 and 2/)
    expect(existsSync(out)).toBe(false)
  })
  it('a portal with people: a word the people file says never shows refuses the build, never a drop', async () => {
    const { err, out } = await site(rc('Near Bluehollow, by the reeds.', WITH_PEOPLE + ALLOW_BOTH, ['Bluehollow']))
    expect(err).toBeInstanceOf(SanitiseError)
    expect(err!.message).not.toMatch(/Bluehollow/)
    expect(existsSync(out)).toBe(false)
  })
  it("the Hub's /api/portal says the held count, and carries no byte of the held entry", async () => {
    const repo = rc('Built by Ana Example, with a yes.', RC_PORTAL)
    const app = new Hono(); mountPortal(app, { repo, now: () => PORTAL_NOW })
    const body = await (await app.request('/api/portal?portal=rc')).text()
    expect(JSON.parse(body).heldForNames).toBe(1)
    expect(body).not.toMatch(/Built by|Ana Example/)
  })
})
