// A library just created in the launcher has the knowledge system's packages but nothing installed beside them (track L,
// L1; lf-work-os spec 2026-11-28-library-path-design §3): the Hub still opens it, with the knowledge system it shipped
// with. An instance whose own copy can be loaded keeps being read by its own copy, and a copy that is broken in any
// other way still says so. Everything is made in fresh temp folders.
import { afterEach, describe, expect, it } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { REAL_REPO } from '../../fixtures.ts'
import { scaffold } from '../../../launcher/scaffold.ts'
import { kms, kmsReadSrc, kmsSrc } from '../../../server/knowledge/kms.ts'
import { opById, type Planned } from '../../../server/operations/catalogue.ts'
import { readKnowledge } from '../../../server/knowledge/read.ts'

const made: string[] = []
const temp = () => { const d = realpathSync(mkdtempSync(join(tmpdir(), 'new-library-'))); made.push(d); return d }
afterEach(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }) })

const SHIPPED = join(REAL_REPO, 'packages', 'org-os-kms', 'src')
const answers = { name: 'Alder Commons', type: 'LocalNode', description: 'A cooperative of seed keepers.', language: 'en', license: 'MIT', operatorName: 'Ana Costa', email: 'ana@alder.example' }

/** An instance carrying its own copy of the knowledge system, with `framework` as the text of its one module. */
function ownCopy(framework: string, installed: boolean): string {
  const dir = temp()
  const write = (rel: string, text: string) => { mkdirSync(dirname(join(dir, rel)), { recursive: true }); writeFileSync(join(dir, rel), text) }
  write('kms.yaml', 'instance: own\nadapter: repo-data\ntarget: .\n')
  write('packages/org-os-kms/src/framework.mjs', framework)
  write('packages/toolkit-framework/src/index.mjs', '')
  write('packages/atproto-core/src/reader.mjs', '')
  write('packages/show-rule/src/index.mjs', '') // a library vendors the show rule (L3, KMS_CLOSURE)
  if (installed) {
    write('node_modules/js-yaml/package.json', '{ "name": "js-yaml", "version": "4.1.0", "main": "index.js" }')
    write('node_modules/js-yaml/index.js', 'module.exports = {}')
    write('packages/org-os-federation-map/src/layout.mjs', '')
  }
  return dir
}

describe('a new library', () => {
  it.each(['plain', 'needs-offers', 'places'])('%s: opens before anything is installed in it', async library => {
    const target = join(temp(), 'alder-commons')
    const r = await scaffold({ ...answers, library, folder: target }, target, { git: false }, REAL_REPO)
    expect(r.code, r.log).toBe(0)
    expect(existsSync(join(target, 'packages/org-os-kms/src/framework.mjs'))).toBe(true)
    expect(existsSync(join(target, 'node_modules'))).toBe(false)
    const view = await readKnowledge(target, { now: '2026-11-28T12:00:00Z' })
    expect(view.configured, JSON.stringify(view).slice(0, 400)).toBe(true)
    const rows = view.lanes.flatMap(l => l.rows)
    expect(rows.map(x => `${x.type}/${x.slug}`)).toEqual(['source-system/alder-commons'])
    expect(view.lanes.find(l => l.id === 'published')!.rows).toEqual([])
  })
})

/** What `npm install` leaves in a library, with no download: the one package the knowledge system imports. */
function install(dir: string): void {
  mkdirSync(join(dir, 'node_modules'), { recursive: true })
  symlinkSync(dirname(createRequire(join(SHIPPED, 'map.mjs')).resolve('js-yaml/package.json')), join(dir, 'node_modules', 'js-yaml'), 'dir')
}

describe('a library once its dependencies are installed', () => {
  // The walk of 29 Nov: the fallback hid this until an agent ran npm install, and then the Hub could read nothing.
  it.each(['plain', 'needs-offers', 'places'])('%s: is still read, and by its own copy', async library => {
    const target = join(temp(), 'alder-commons')
    expect((await scaffold({ ...answers, library, folder: target }, target, { git: false }, REAL_REPO)).code).toBe(0)
    install(target)
    expect(kmsReadSrc(target)).toBe(join(target, 'packages', 'org-os-kms', 'src'))
    const view = await readKnowledge(target, { now: '2026-11-28T12:00:00Z' })
    expect(view.configured, view.reason ?? '').toBe(true)
    expect(view.lanes.flatMap(l => l.rows).map(x => x.slug)).toEqual(['alder-commons'])
  })

  it('carries the address its public files will be served at into kms.yaml, and none when none was given', async () => {
    const at = async (address?: string) => {
      const target = join(temp(), 'alder-commons')
      expect((await scaffold({ ...answers, library: 'plain', folder: target, ...(address ? { address } : {}) } as never, target, { git: false }, REAL_REPO)).code).toBe(0)
      return readFileSync(join(target, 'kms.yaml'), 'utf8')
    }
    expect(await at('https://library.alder.example')).toMatch(/base_url: ["']?https:\/\/library\.alder\.example/)
    expect(await at()).not.toMatch(/base_url/)
  })

  it('one made before the choice carried the map package is read with the Hub’s own copy', async () => {
    const target = join(temp(), 'alder-commons')
    expect((await scaffold({ ...answers, library: 'plain', folder: target }, target, { git: false }, REAL_REPO)).code).toBe(0)
    rmSync(join(target, 'packages', 'org-os-federation-map'), { recursive: true, force: true })
    install(target)
    expect(realpathSync(kmsReadSrc(target))).toBe(realpathSync(SHIPPED))
    const view = await readKnowledge(target, { now: '2026-11-28T12:00:00Z' })
    expect(view.configured, view.reason ?? '').toBe(true)
  })
})

describe('whose knowledge system reads an instance', () => {
  it('its own, when what that needs is installed', () => {
    const dir = ownCopy('export {}', true)
    expect(kmsReadSrc(dir)).toBe(join(dir, 'packages', 'org-os-kms', 'src'))
  })

  it('the one this Hub shipped with, when it is not', () => {
    expect(realpathSync(kmsReadSrc(ownCopy('export {}', false)))).toBe(realpathSync(SHIPPED))
  })

  it('reading only: what writes or publishes is still the instance’s own copy, which cannot run until it is installed', async () => {
    const dir = ownCopy('export {}', false)
    const own = join(dir, 'packages', 'org-os-kms', 'src')
    writeFileSync(join(own, 'cli.mjs'), '')
    expect(kmsSrc(dir)).toBe(own)
    const r = { id: 'knowledge', kind: 'knowledge', label: '', facts: {} } as never
    expect((opById('knowledge.publish')!.plan(r, {}, dir) as Planned).args[0]).toBe(join(own, 'cli.mjs'))
    const got = await kms(dir)
    expect(got.ok).toBe(true)
    if (got.ok) expect(() => got.kms.createClient({ pds: 'https://pds.example', fetchImpl: async () => ({}) })).toThrow('packages/org-os-federation-map is missing: update the vendored packages') // a copy made before its packages were all vendored says which (line c)
  })

  it('a copy that is installed but broken is not hidden: its own error is said', async () => {
    const got = await kms(ownCopy('throw new Error("this copy is broken")', true))
    expect(got).toMatchObject({ ok: false, reason: 'the KMS could not be loaded: this copy is broken' })
  })
})
