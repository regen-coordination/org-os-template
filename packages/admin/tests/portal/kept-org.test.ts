/** LIB5 K3 (p7D, 'LIB5, RULED' and "K3's SHAPE, RULED"): an organisation is named as a home, a host, a part or a
 *  container only when its own record passes the one matcher. One the matcher keeps back (here its title states an
 *  amount) is named nowhere: its projects are drawn with the home { withheld: true }, an idea or a call whose home or
 *  host it is is not drawn, and the build says both counts. The whole model and every drawn page are read for its title
 *  and its slug. Invented names only. */
import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parse, stringify } from 'yaml'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { parsePortalConfig } from '../../server/portal/config.ts'
import { buildPortalModel } from '../../server/portal/build.ts'
import { buildPortalSite } from '../../server/portal/site.ts'
import { mkdtempSync } from './made.ts'
import { makePortalInstance, makeVendor, PORTAL_NOW, type PortalInstance } from './fixture.ts'

let vendor: { dir: string; cleanup: () => void }, instance: PortalInstance | undefined
beforeAll(() => { vendor = makeVendor() })
afterAll(() => { instance?.cleanup(); vendor?.cleanup() })

const CONFIG = parsePortalConfig('centre: organization/home-a\n', 'test')
const editYaml = (dir: string, rel: string, edit: (doc: any) => void) => {
  const doc = parse(readFileSync(join(dir, rel), 'utf8'))
  edit(doc)
  writeFileSync(join(dir, rel), stringify(doc, { version: '1.1' }))
}
/** Home B reviewed, with the idea and the call it is the home and host of made public too: only its title differs. */
const fresh = (amount: boolean) => {
  instance?.cleanup(); instance = makePortalInstance(vendor.dir); const dir = instance.dir
  const ok = { maturity: 'reviewed', last_reviewed: '2026-11-05', public_use: 'ok-with-caveat', consent_note: '2026-11-05 by email' }
  editYaml(dir, 'data/kb/organization.yaml', d => { Object.assign(d.entries['home-b'], ok, { title: amount ? 'Home B raised 5,000 euros' : 'Home B' }) })
  editYaml(dir, 'data/kb/idea.yaml', d => { Object.assign(d.entries['quiet-idea'], ok, { proposer_consent: 'yes' }) })
  editYaml(dir, 'data/kb/call.yaml', d => { Object.assign(d.entries['ask-call'], ok, { host_consent: 'yes' }) })
  return dir
}
const fakeApp = () => { const d = mkdtempSync(join(tmpdir(), 'ko-app-')); writeFileSync(join(d, 'index.html'), '<html>app<div id="root"></div></html>'); mkdirSync(join(d, 'assets')); writeFileSync(join(d, 'assets', 'a.js'), 'x'); return d }
const everyFile = (d: string) => readdirSync(d, { recursive: true }).map(String).filter(f => statSync(join(d, f)).isFile()).map(f => readFileSync(join(d, f), 'utf8')).join('\n')
const site = async (dir: string) => {
  const out = join(mkdtempSync(join(tmpdir(), 'ko-out-')), 'site')
  const r = await buildPortalSite({ repo: dir, config: CONFIG, audience: 'public', appDist: fakeApp(), out, now: PORTAL_NOW })
  return { r, out }
}

describe('an organisation the one matcher keeps back is named nowhere', () => {
  it('the control: Home B passes, and is named as the home, the host, the part and the container', async () => {
    const dir = fresh(false)
    const m = (await buildPortalModel(dir, { view: 'public', now: PORTAL_NOW }))!
    expect(m.projects!.find(p => p.id === 'project/beta')!.home).toEqual({ id: 'organization/home-b', name: 'Home B', linked: true })
    expect(m.ideas?.some(i => i.id === 'idea/quiet-idea')).toBe(true)
    expect(m.calls?.some(c => c.id === 'call/ask-call')).toBe(true)
    const { r, out } = await site(dir)
    expect(everyFile(out)).toContain('Home B')
    expect(r.warnings.join(' ')).not.toMatch(/kept back, so it is named nowhere|not drawn: the organisation/)
  })
  it('kept back for an amount: its title and slug nowhere in the model or in any drawn page; its project drawn without a home; its idea and call not drawn; both counted', async () => {
    const dir = fresh(true)
    const m = (await buildPortalModel(dir, { view: 'public', now: PORTAL_NOW }))!
    expect(m.organisations!.some(o => o.id === 'organization/home-b')).toBe(false)
    expect(m.projects!.find(p => p.id === 'project/beta')!.home).toEqual({ withheld: true })
    expect(m.ideas?.some(i => i.id === 'idea/quiet-idea')).toBe(false)
    expect(m.calls?.some(c => c.id === 'call/ask-call')).toBe(false)
    expect(JSON.stringify(m)).not.toMatch(/Home B|home-b|5,000/)
    const { r, out } = await site(dir)
    expect(everyFile(out)).not.toMatch(/Home B|home-b|5,000/)
    expect(everyFile(out)).toContain('Beta')
    expect(r.warnings).toContain('1 organisation is kept back, so it is named nowhere: its projects are drawn without a home.')
    expect(r.warnings).toContain('2 ideas or calls are not drawn: the organisation they belong to is kept back.')
    expect(r.warnings.join(' ')).not.toMatch(/Home B|home-b/)
  })
})

// LIB5 K6 (p7D, 'LIB5, RULED'): the portal's public build says, by reason, how many entries the one matcher keeps back
// for an amount, ask-first, leave-off or not-text: in the build's report and on the Hub's screen (/api/portal). Said, not
// refused; counts only, never a name; never a key of the model.
import { Hono } from 'hono'
import { mountPortal } from '../../server/portal/routes.ts'
const AMOUNT_LINE = 'Kept back from the public site, 1 entry: its title states an amount of money.'
describe('the public build says what the one matcher keeps back, by reason', () => {
  it('in the build report and in /api/portal, by count only; never in the model or a written file', async () => {
    const dir = fresh(true)
    const m = (await buildPortalModel(dir, { view: 'public', now: PORTAL_NOW }))!
    expect(JSON.stringify(m)).not.toMatch(/Kept back from the public site|keptBack/)
    const { r, out } = await site(dir)
    expect(r.warnings).toContain(AMOUNT_LINE)
    expect(everyFile(out)).not.toMatch(/Kept back from the public site/)
    const app = new Hono(); mountPortal(app, { repo: dir, now: () => PORTAL_NOW })
    const body = JSON.parse(await (await app.request('/api/portal')).text())
    expect(body.keptBack).toEqual([AMOUNT_LINE])
  })
  it('nothing kept back: no line, no key', async () => {
    const dir = fresh(false)
    const { r } = await site(dir)
    expect(r.warnings.join(' ')).not.toMatch(/Kept back from the public site/)
    const app = new Hono(); mountPortal(app, { repo: dir, now: () => PORTAL_NOW })
    expect(JSON.parse(await (await app.request('/api/portal')).text()).keptBack).toBeUndefined()
  })
})

// LIB5 K7 as narrowed (p7D accepted): there is one people file, kms.yaml portal.people. A portal's public build that draws
// the library's entries where the library names none refuses (nothing was read for names), nothing written; a preview
// draws; an empty people file named is a list.
import { existsSync } from 'node:fs'
import { parseDocument } from 'yaml'
const noPeople = (dir: string, empty = false) => {
  const k = join(dir, 'kms.yaml'), doc = parseDocument(readFileSync(k, 'utf8'))
  if (empty) { writeFileSync(join(dir, 'data', 'private', 'none.yaml'), 'people: []\n'); doc.setIn(['portal', 'people'], 'data/private/none.yaml') }
  else doc.deleteIn(['portal', 'people'])
  writeFileSync(k, doc.toString())
  return dir
}
describe('a public portal build where the library names no people list', () => {
  it('refuses, nothing written', async () => {
    const dir = noPeople(fresh(false))
    const out = join(mkdtempSync(join(tmpdir(), 'ko-out-')), 'site')
    const err = await buildPortalSite({ repo: dir, config: CONFIG, audience: 'public', appDist: fakeApp(), out, now: PORTAL_NOW }).then(() => null, e => e as Error)
    expect(err?.message).toMatch(/names no people list/)
    expect(existsSync(out)).toBe(false)
  })
  it('a preview draws', async () => {
    const dir = noPeople(fresh(false))
    const out = join(mkdtempSync(join(tmpdir(), 'ko-out-')), 'site')
    const err = await buildPortalSite({ repo: dir, config: CONFIG, audience: 'public', appDist: fakeApp(), out, now: PORTAL_NOW, preview: true }).then(() => null, e => e as Error)
    expect(err).toBeNull()
  })
  it('an empty people file named is a list: it builds', async () => {
    const dir = noPeople(fresh(false), true)
    const { r } = await site(dir)
    expect(r.warnings.join(' ')).not.toMatch(/names no people list/)
  })
})

// LIB5 K8 (p7D: S3 is the PORTAL's preview site, build.ts): the preview stays the steward's view and is not judged (it
// draws what a public build keeps back), and says what a public build would hold back, by reason, counts only.
describe("the portal's preview says what a public build would hold back", () => {
  it('draws the kept organisation, and says the reason by count', async () => {
    const dir = fresh(true)
    const out = join(mkdtempSync(join(tmpdir(), 'ko-out-')), 'site')
    const r = await buildPortalSite({ repo: dir, config: CONFIG, audience: 'public', appDist: fakeApp(), out, now: PORTAL_NOW, preview: true })
    expect(everyFile(out)).toContain('Home B')
    expect(r.warnings).toContain('In a public build: ' + AMOUNT_LINE)
  })
})
