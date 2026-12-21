// What a library vendors is one list (packages/admin/lib/library-packages.mjs; line c, p7D's ruling of 12 Dec 2026): the
// four places that need it import it, none keeps its own, and a library made before the core joined it gets a sentence.
import { describe, expect, it } from 'vitest'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { KMS_CLOSURE, LIBRARY_PACKAGES, missingPackage } from '../../lib/library-packages.mjs'
import { vendorProblem } from '../../server/knowledge/kms.ts'
import { makeVendor } from '../portal/fixture.ts'

const ADMIN = fileURLToPath(new URL('../../', import.meta.url))
const read = (rel: string) => readFileSync(join(ADMIN, rel), 'utf8')
const FOUR = ['lib/open-instance.mjs', 'server/knowledge/kms.ts', 'tests/portal/fixture.ts', '../../scripts/clone-framework.mjs']

describe('what a library vendors, one list', () => {
  it('kms and what it needs, then the map package: the core is in it', () => {
    expect(KMS_CLOSURE).toEqual(['toolkit-framework', 'org-os-kms', 'atproto-core', 'show-rule'])
    expect(LIBRARY_PACKAGES).toEqual([...KMS_CLOSURE, 'org-os-federation-map'])
  })

  it.each(FOUR)('%s imports the list and spells none of its own', rel => {
    const text = read(rel)
    expect(text).toMatch(/library-packages\.mjs/)
    expect(text).not.toMatch(/\[\s*['"]toolkit-framework['"]\s*,\s*['"]org-os-kms['"]/)
  })

  it('the test vendor lays out every package on the list', () => {
    const v = makeVendor()
    try { for (const p of LIBRARY_PACKAGES) expect(existsSync(join(v.dir, 'packages', p)), p).toBe(true) } finally { v.cleanup() }
  })

  it('a library whose copy lacks the core is told so in a sentence, not a module error', () => {
    const dir = mkdtempSync(join(tmpdir(), 'vendor-gap-'))
    try {
      for (const p of LIBRARY_PACKAGES.filter(p => p !== 'atproto-core')) mkdirSync(join(dir, 'packages', p, 'src'), { recursive: true })
      writeFileSync(join(dir, 'packages', 'org-os-kms', 'src', 'framework.mjs'), '')
      expect(vendorProblem(dir)).toBe(missingPackage('atproto-core'))
      expect(vendorProblem(dir)).toBe('packages/atproto-core is missing: update the vendored packages')
      mkdirSync(join(dir, 'packages', 'atproto-core'))
      expect(vendorProblem(dir)).toBeNull()
    } finally { rmSync(dir, { recursive: true, force: true }) }
  })

  it('a library with no kms of its own has no such problem', () => {
    const dir = mkdtempSync(join(tmpdir(), 'vendor-none-'))
    try { expect(vendorProblem(dir)).toBeNull() } finally { rmSync(dir, { recursive: true, force: true }) }
  })
})
