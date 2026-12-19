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
