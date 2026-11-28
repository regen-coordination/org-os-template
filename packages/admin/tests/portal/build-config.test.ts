/** The model built from `portals/<name>.yaml`: scope, copy, settings; and that no scope or copy changes nothing. */
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Hono } from 'hono'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { buildPortalModel } from '../../server/portal/build.ts'
import { mountPortal } from '../../server/portal/routes.ts'
import type { PortalModel } from '../../app/src/portal/portal.ts'
import { HANDLES, PORTAL_NOW, makePortalInstance, makeVendor, type PortalInstance } from './fixture.ts'

let vendor: { dir: string; cleanup: () => void }
let instance: PortalInstance | null = null
beforeAll(() => { vendor = makeVendor() })
afterAll(() => vendor.cleanup())
afterEach(() => { instance?.cleanup(); instance = null })

const fresh = () => (instance = makePortalInstance(vendor.dir))
const writePortal = (dir: string, name: string, body = 'centre: organization/home-a\n') => {
  mkdirSync(join(dir, 'portals'), { recursive: true })
  writeFileSync(join(dir, 'portals', `${name}.yaml`), body)
}
const VIEWS = ['public', 'members'] as const
const build = async (dir: string, view: 'public' | 'members', portal?: string) => {
  const m = (await buildPortalModel(dir, { view, now: PORTAL_NOW, ...(portal ? { portal } : {}) }))!
  expect(JSON.stringify(m)).not.toMatch(new RegExp(HANDLES.join('|')))
  return m
}

describe('buildPortalModel with a portal config', () => {
  it('a config with no scope or copy builds today\'s model, plus its settings', async () => {
    for (const view of VIEWS) {
      const plain = await build(fresh().dir, view)
      const dir = fresh().dir
      writePortal(dir, 'test')
      const { portal, ...rest } = await build(dir, view, 'test')
      expect(rest, view).toEqual(plain)
      expect(Object.keys(rest), view).toEqual(Object.keys(plain))
      expect(portal).toMatchObject({ name: 'test', centre: 'organization/home-a' })
      expect(Object.keys(await build(dir, view, 'test')).at(-1)).toBe('portal')
      expect(plain).not.toHaveProperty('portal')
    }
  })

  it('the only config is used when none is named; the first of several otherwise', async () => {
    const dir = fresh().dir
    writePortal(dir, 'test')
    expect((await build(dir, 'members')).portal?.name).toBe('test')
    const two = fresh().dir
    writePortal(two, 'b'); writePortal(two, 'a')
    expect((await build(two, 'members')).portal?.name).toBe('a')
  })

  it('a PortalConfig object is used as given', async () => {
    const dir = fresh().dir
    writePortal(dir, 'test')
    const { readPortalConfig } = await import('../../server/portal/config.ts')
    const config = readPortalConfig(dir, 'test')
    const m = (await buildPortalModel(fresh().dir, { view: 'members', now: PORTAL_NOW, portal: config }))!
    expect(m.portal?.name).toBe('test')
  })

  it('scope narrows both views', async () => {
    for (const view of VIEWS) {
      const base = await build(fresh().dir, view)
      expect(base.projects?.some(p => p.id === 'project/alpha'), view).toBe(true)
      const dir = fresh().dir
      writePortal(dir, 'test', 'centre: organization/home-a\nexclude:\n  ids: [project/alpha]\n')
      const m = await build(dir, view, 'test')
      expect(m.projects?.some(p => p.id === 'project/alpha'), view).toBe(false)
      expect(m.projects?.length, view).toBe((base.projects?.length ?? 0) - 1)
      expect(JSON.stringify(m.projects?.flatMap(p => p.connections.map(c => c.to.id)))).not.toContain('project/alpha')
      expect(JSON.stringify(m.funding?.map(f => f.fits))).not.toContain('project/alpha')
      expect(JSON.stringify(m.organisations?.map(o => o.projects))).not.toContain('project/alpha')
    }
  })

  it('a depth of 1 from the centre keeps only what is next to it', async () => {
    for (const view of VIEWS) {
      const dir = fresh().dir
      writePortal(dir, 'test', 'centre: organization/home-a\ninclude:\n  depth: 1\n')
      const m = await build(dir, view, 'test')
      expect(m.projects?.length, view).toBeGreaterThan(0)
      for (const p of m.projects ?? []) expect('independent' in p.home ? 'independent' : p.home.id, `${view} ${p.id}`).toBe('organization/home-a')
    }
  })

  it('copy lands in the model', async () => {
    const dir = fresh().dir
    writePortal(dir, 'test', `centre: organization/home-a
copy:
  title: Test portal
  headline: One line.
  sections: { network: Map }
  leads: { docs: Our docs. }
`)
    const m = await build(dir, 'members', 'test')
    expect(m.org.name).toBe('Test portal')
    expect(m.org.tagline).toBe('One line.')
    expect(m.sectionNames?.network).toBe('Map')
    expect(m.leads?.docs).toBe('Our docs.')
  })

  it('copy.description replaces the federation description; a headline clears the phrase and the kind (RC public, I1)', async () => {
    const plain = await build(fresh().dir, 'members')
    expect(plain.org.description).toMatch(/^A commons of test projects\./)
    expect(plain.org.kind).toBe('A network')
    const dir = fresh().dir
    writePortal(dir, 'test', `centre: organization/home-a
copy:
  headline: Collaborative Pathways to Regeneration
  description: We connect networks and their nodes.
`)
    for (const view of VIEWS) {
      const m = await build(dir, view, 'test')
      expect(m.org.description, view).toBe('We connect networks and their nodes.')
      expect(m.org.tagline, view).toBe('Collaborative Pathways to Regeneration')
      expect(m.org.phrase, view).toBe('')
      expect(m.org, view).not.toHaveProperty('kind')
      expect(JSON.stringify(m), view).not.toContain('A commons of test projects')
    }
    // a description alone keeps the federation's tagline, phrase and kind
    const only = fresh().dir
    writePortal(only, 'test', 'centre: organization/home-a\ncopy: { description: Our own line. }\n')
    const o = await build(only, 'members', 'test')
    expect(o.org).toEqual({ ...plain.org, description: 'Our own line.' })
  })

  it('a centre the canon does not hold is refused, naming the file and the centre', async () => {
    const dir = fresh().dir
    writePortal(dir, 'test', 'centre: organization/nowhere\n')
    for (const view of VIEWS) {
      await expect(buildPortalModel(dir, { view, now: PORTAL_NOW, portal: 'test' })).rejects.toThrow(/portals\/test\.yaml.*organization\/nowhere/)
    }
  })

  it.each([
    ['include.ids', 'include:\n  ids: [project/alpha, project/nowhere]\n', 'project/nowhere'],
    ['exclude.ids', 'exclude:\n  ids: [call/nowhere]\n', 'call/nowhere'],
    ['funding.matching', 'funding:\n  matching: [alpha, nowhere]\n', 'project/nowhere'],
    ['docs.first', 'docs:\n  first: [organization/home-a, organization/nowhere]\n', 'organization/nowhere'],
  ])('an id %s names that the canon does not hold is refused, naming the file, the key and the id', async (key, body, id) => {
    const dir = fresh().dir
    writePortal(dir, 'test', `centre: organization/home-a\n${body}`)
    for (const view of VIEWS) {
      await expect(buildPortalModel(dir, { view, now: PORTAL_NOW, portal: 'test' })).rejects.toThrow(`portals/test.yaml: ${key} names ${id}, which is not in the canon`)
    }
  })

  it('ids the canon holds but the public view does not show are not refused', async () => {
    const dir = fresh().dir
    // every entry of the canon is a name the config may use, whatever the view selects
    writePortal(dir, 'test', 'centre: organization/home-a\ninclude:\n  ids: [project/alpha, project/beta, project/iota]\nfunding:\n  matching: [beta, iota]\ndocs:\n  first: [organization/home-b]\n')
    for (const view of VIEWS) expect((await build(dir, view, 'test')).portal?.name, view).toBe('test')
  })

  it('a config parsed under another label is named by that label at build time', async () => {
    const { parsePortalConfig } = await import('../../server/portal/config.ts')
    const dir = fresh().dir
    const nowhere = parsePortalConfig('centre: organization/nowhere\n', 'test', 'my/own.yaml')
    await expect(buildPortalModel(dir, { view: 'members', now: PORTAL_NOW, portal: nowhere })).rejects.toThrow('my/own.yaml: the centre organization/nowhere is not in the canon')
    const typo = parsePortalConfig('centre: organization/home-a\nexclude: { ids: [project/nowhere] }\n', 'test', 'my/own.yaml')
    await expect(buildPortalModel(dir, { view: 'members', now: PORTAL_NOW, portal: typo })).rejects.toThrow('my/own.yaml: exclude.ids names project/nowhere, which is not in the canon')
  })

  it('an empty ?portal= is no portal named: the first is built', async () => {
    const dir = fresh().dir
    writePortal(dir, 'test')
    const a = new Hono()
    a.onError((err, c) => c.json({ error: err.message }, ((err as { status?: number }).status ?? 500) as 500))
    mountPortal(a, { repo: dir, now: () => PORTAL_NOW })
    for (const path of ['/api/portal/members?portal=', '/api/portal?portal=']) {
      const r = await a.request(path)
      expect(r.status, path).toBe(200)
      expect(((await r.json()) as PortalModel).portal?.name, path).toBe('test')
    }
  })

  it('a portals/ file with a name no portal can have refuses the build', async () => {
    const dir = fresh().dir
    writePortal(dir, 'test')
    writePortal(dir, '_draft')
    await expect(buildPortalModel(dir, { view: 'members', now: PORTAL_NOW })).rejects.toThrow("portals/_draft.yaml: a portal's name must be")
  })

  it('routes take ?portal=', async () => {
    const dir = fresh().dir
    writePortal(dir, 'test')
    const a = new Hono()
    a.onError((err, c) => c.json({ error: err.message }, ((err as { status?: number }).status ?? 500) as 500))
    mountPortal(a, { repo: dir, now: () => PORTAL_NOW })
    const ok = await a.request('/api/portal/members?portal=test')
    expect(ok.status).toBe(200)
    expect(((await ok.json()) as PortalModel).portal?.name).toBe('test')
    const no = await a.request('/api/portal/members?portal=nope')
    expect(no.status).toBe(404)
    expect(((await no.json()) as { error: string }).error).toContain('no such portal')
    const pub = await a.request('/api/portal?portal=nope')
    expect(pub.status).toBe(404)
    expect(((await pub.json()) as { error: string }).error).toBe('the portal could not be built')
  })
})
