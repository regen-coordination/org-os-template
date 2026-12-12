// Where kms is read from (server/knowledge/kms.ts): the instance's own copy when what it imports can be found, and node
// finds it from the real place of a file. An instance whose `packages` is a link to a shared copy has everything that
// copy has; told otherwise, the Hub would read it with its own kms, and the instance's own packs would not be found.
import { cpSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { kmsReadSrc, kmsSrc } from '../../../server/knowledge/kms.ts'
import { LIBRARY_PACKAGES } from '../../../lib/library-packages.mjs'

const PACKAGES = fileURLToPath(new URL('../../../../', import.meta.url))
let root: string
const skip = (src: string) => !/\/(node_modules|test)(\/|$)/.test(src.slice(PACKAGES.length - 1))
/** A folder with kms, the framework and the map package, and js-yaml installed beside them or not. */
function vendor(name: string, installed: boolean) {
  const dir = join(root, name)
  for (const p of LIBRARY_PACKAGES) cpSync(join(PACKAGES, p), join(dir, 'packages', p), { recursive: true, filter: skip })
  if (installed) { mkdirSync(join(dir, 'node_modules')); symlinkSync(dirname(createRequire(join(PACKAGES, 'org-os-kms', 'src', 'map.mjs')).resolve('js-yaml/package.json')), join(dir, 'node_modules', 'js-yaml'), 'dir') }
  return dir
}
const instance = (name: string, at: string) => { const dir = join(root, name); mkdirSync(dir); writeFileSync(join(dir, 'kms.yaml'), 'instance: x\n'); symlinkSync(join(at, 'packages'), join(dir, 'packages'), 'dir'); return dir }
beforeEach(() => { root = realpathSync(mkdtempSync(join(tmpdir(), 'kms-linked-'))) })
afterEach(() => rmSync(root, { recursive: true, force: true }))

describe('where kms is read from, when packages is a link', () => {
  it('the copy it leads to, with what it imports installed there: the instance’s own', () => {
    const i = instance('linked', vendor('shared', true)); expect(kmsReadSrc(i)).toBe(kmsSrc(i))
  })
  it('with nothing installed there: the one this Hub shipped with, as for a folder of its own', () => {
    const i = instance('linked', vendor('bare', false)); expect(kmsReadSrc(i)).not.toBe(kmsSrc(i))
    const own = vendor('own', false); expect(kmsReadSrc(own)).not.toBe(kmsSrc(own))
  })
  it('a folder of its own with everything installed: its own', () => { const own = vendor('own', true); expect(kmsReadSrc(own)).toBe(kmsSrc(own)) })
  it('installed in the instance and not where the link leads is not found by node, so it is not counted', () => {
    const i = instance('linked', vendor('bare', false)); mkdirSync(join(i, 'node_modules')); symlinkSync(dirname(createRequire(join(PACKAGES, 'org-os-kms', 'src', 'map.mjs')).resolve('js-yaml/package.json')), join(i, 'node_modules', 'js-yaml'), 'dir')
    expect(kmsReadSrc(i)).not.toBe(kmsSrc(i))
  })
  // One package may be the link, and not the folder: kms imports what is beside it, and node looks beside its real place.
  const linkKms = (to: string) => { const own = vendor('own', true); rmSync(join(own, 'packages', 'org-os-kms'), { recursive: true }); symlinkSync(join(to, 'packages', 'org-os-kms'), join(own, 'packages', 'org-os-kms'), 'dir'); return own }
  it('kms alone a link, to a copy with everything beside it: the instance’s own', () => {
    const own = linkKms(vendor('shared', true)); expect(kmsReadSrc(own)).toBe(kmsSrc(own))
  })
  it.each(['org-os-federation-map', 'toolkit-framework', 'atproto-core'])('kms alone a link, to a copy with no %s beside it: not its own, whatever the instance has', gone => {
    const shared = vendor('shared', true); rmSync(join(shared, 'packages', gone), { recursive: true })
    const own = linkKms(shared); expect(kmsReadSrc(own)).not.toBe(kmsSrc(own))
  })
})
