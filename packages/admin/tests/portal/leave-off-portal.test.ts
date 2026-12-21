/** LIB5 K1 (p7D, 'LIB5, RULED'): a portal's public build hands the one matcher the same leave-off list the engine's public
 *  build reads (ORG_OS_NETWORK_LEAVE_OFF first, else publish.leave_off), whatever the library's role. No list and an entry
 *  from elsewhere drawn: the public build refuses, as a plane's publish and the engine's own public build do; a preview
 *  draws and says no list was read. Invented hosts only. */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { parseDocument } from 'yaml'
import { buildPortalSite } from '../../server/portal/site.ts'
import { mkdtempSync } from './made.ts'
import { makeRcInstance, makeVendor, PORTAL_NOW, type PortalInstance } from './fixture.ts'

let vendor: { dir: string; cleanup: () => void }, instance: PortalInstance | undefined
beforeAll(() => { vendor = makeVendor() })
afterAll(() => { instance?.cleanup(); vendor?.cleanup() })

const rc = ({ elsewhere, list }: { elsewhere: boolean; list?: unknown }) => {
  instance?.cleanup(); instance = makeRcInstance(vendor.dir)
  if (elsewhere) {
    const f = join(instance.dir, 'data', 'kb', 'project.yaml')
    writeFileSync(f, readFileSync(f, 'utf8').replace('    line: The first project, a tool built here.\n', '    line: The first project, a tool built here.\n    sourceUri: https://elsewhere.example/n/1\n'))
  }
  if (list !== undefined) {
    writeFileSync(join(instance.dir, 'data', 'private', 'leave-off.json'), JSON.stringify(list))
    const k = join(instance.dir, 'kms.yaml'), doc = parseDocument(readFileSync(k, 'utf8'))
    doc.setIn(['publish', 'leave_off'], 'data/private/leave-off.json'); writeFileSync(k, doc.toString())
  }
  return instance.dir
}
const fakeApp = () => { const d = mkdtempSync(join(tmpdir(), 'lo-app-')); writeFileSync(join(d, 'index.html'), '<html>app<div id="root"></div></html>'); mkdirSync(join(d, 'assets')); writeFileSync(join(d, 'assets', 'a.js'), 'x'); return d }
const site = async (repo: string, preview = false) => {
  const out = join(mkdtempSync(join(tmpdir(), 'lo-out-')), 'site')
  const r = await buildPortalSite({ repo, name: 'rc', audience: 'public', appDist: fakeApp(), out, now: PORTAL_NOW, ...(preview ? { preview } : {}) }).then(v => ({ v, err: null }), e => ({ v: null, err: e as Error }))
  return { ...r, out }
}

describe("a portal's public build and the leave-off list", () => {
  it('an entry from elsewhere and no list: the public build refuses, nothing written', async () => {
    const { err, out } = await site(rc({ elsewhere: true }))
    expect(err?.message).toMatch(/from other groups and names no leave-off list/)
    expect(existsSync(out)).toBe(false)
  })
  it('the same with a list named (an empty list is a list): it builds', async () => {
    const { err } = await site(rc({ elsewhere: true, list: { dids: [], sites: [] } }))
    expect(err).toBeNull()
  })
  it('a preview draws, and says no list was read', async () => {
    const { err, v } = await site(rc({ elsewhere: true }), true)
    expect(err).toBeNull()
    expect((v as { warnings?: string[] }).warnings?.join(' ')).toMatch(/No leave-off list was read/)
  })
  it('nothing from elsewhere and no list: builds as before', async () => {
    const { err } = await site(rc({ elsewhere: false }))
    expect(err).toBeNull()
  })
})

// K3's SHAPE, RULED (p7D), the change to K1: in the Hub's portal build the matcher is handed the UNION of the keeper's
// own list (the one kept on the Hub's screen, read where the engine's public build reads it: leaveOffList.ts listFile) and
// the library's (ORG_OS_NETWORK_LEAVE_OFF, else publish.leave_off); a list was read if either is there.
import { stateDir } from '../../server/state.ts'
import { buildPortalModel } from '../../server/portal/build.ts'
const OFF = 'did:plc:keeperlistedaaaaaaaaaaa'
describe("the Hub's portal build reads the keeper's own list too", () => {
  it('an account on the keeper list only: not drawn, and a list was read (the build goes on)', async () => {
    const repo = rc({ elsewhere: false })
    const f = join(repo, 'data', 'kb', 'project.yaml')
    writeFileSync(f, readFileSync(f, 'utf8').replace('    line: The first project, a tool built here.\n', `    line: The first project, a tool built here.\n    sourceUri: at://${OFF}/org.example.project/1\n`))
    mkdirSync(join(stateDir(repo), 'portals'), { recursive: true })
    writeFileSync(join(stateDir(repo), 'portals', 'leave-off.json'), JSON.stringify({ dids: [OFF], sites: [] }))
    const { err } = await site(repo)
    expect(err).toBeNull()
    const model = await buildPortalModel(repo, { view: 'public', now: PORTAL_NOW, portal: 'rc' })
    expect(JSON.stringify(model)).not.toContain('P One')
  })
})
