/** The Hub offers 'publish' only where the library is a public plane (LIBRARY.md section 2, L2 item 5). In a private
 *  library and a canon the knowledge place says the sequence in plain words, and no command is offered that would only
 *  end in kms's refusal: the plan, the publication screen and the operations catalogue say the same sentence. */
import { appendFileSync } from 'node:fs'
import { join } from 'node:path'
import { createRequire } from 'node:module'
import { afterEach, describe, expect, it } from 'vitest'
import { publishPlan } from '../../../server/knowledge/gate.ts'
import { opById } from '../../../server/operations/catalogue.ts'
import { offerRole, PRIVATE_SEQUENCE, canonSequence } from '../../../server/knowledge/publish-offer.ts'
import { REAL_REPO } from '../../fixtures.ts'
import { FIXTURE_NOW, makeKmsInstance, withEmptyLeaveOff, type FixtureInstance } from './fixture.ts'

let instance: FixtureInstance | null = null
afterEach(() => { instance?.cleanup(); instance = null })
const R = { id: 'knowledge:commons', kind: 'knowledge' } as never
const op = () => opById('knowledge.publish')!

describe('publish is offered only in a public plane', () => {
  it('a private library: the plan and the operation say the sequence in plain words, and nothing is offered', async () => {
    instance = makeKmsInstance()
    const plan = await publishPlan(instance.dir, { now: FIXTURE_NOW })
    expect(plan.ok).toBe(false)
    expect(plan.refused).toBe(PRIVATE_SEQUENCE)
    expect(op().unavailable(R, instance.dir)).toBe(PRIVATE_SEQUENCE)
    expect(PRIVATE_SEQUENCE).not.toMatch(/`|--/) // plain words: no command to copy
  })

  it('a canon: the same, naming its public plane', async () => {
    instance = makeKmsInstance()
    appendFileSync(join(instance.dir, 'kms.yaml'), 'planes:\n  public:\n    instance: example-dao-public\n')
    const plan = await publishPlan(instance.dir, { now: FIXTURE_NOW })
    expect(plan.ok).toBe(false)
    expect(plan.refused).toBe(canonSequence('example-dao-public'))
    expect(op().unavailable(R, instance.dir)).toBe(canonSequence('example-dao-public'))
    expect(canonSequence('example-dao-public')).not.toMatch(/`|--/)
  })

  it('a public plane: publish is offered', async () => {
    instance = makeKmsInstance()
    appendFileSync(join(instance.dir, 'kms.yaml'), 'planes:\n  role: public\n  canon: example-dao\n  regate: false\n')
    withEmptyLeaveOff(instance.dir) // the fixture holds a peer's record (L3 point 4); the list is not under test
    const plan = await publishPlan(instance.dir, { now: FIXTURE_NOW })
    expect(plan.refused).toBeNull()
    expect(plan.ok).toBe(true)
    expect(op().unavailable(R, instance.dir)).toBeNull()
  })
})

// The catalogue reads the role itself, synchronously; it must say what kms's own planeRole says, over one table.
describe('offerRole agrees with kms planeRole', () => {
  const { planeRole } = createRequire(import.meta.url)(join(REAL_REPO, 'packages/org-os-kms/src/planes/role.mjs')) as { planeRole: (c: unknown) => string | null }
  const table: unknown[] = [
    {}, { planes: null }, { planes: {} }, { planes: { role: 'public' } }, { planes: { role: 'public', canon: 'x' } },
    { planes: { public: { instance: 'p' } } }, { planes: { public: { instance: '' } } }, { planes: { public: {} } },
    { planes: { role: 'public', public: { instance: 'p' } } }, { planes: { role: 'canon' } }, { planes: { role: 'Public' } },
    { planes: 'public' }, { planes: [] },
  ]
  it.each(table.map(c => [JSON.stringify(c), c]))('%s', (_n, c) => {
    // where kms refuses the setting (it throws), the Hub offers nothing either: it throws too
    const read = (f: (c: unknown) => string | null) => { try { return f(c) } catch { return 'throws' } }
    expect(read(offerRole)).toBe(read(planeRole))
  })
})
